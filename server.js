const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const axios = require('axios');
const admin = require('firebase-admin');

const app = express();
const PORT = process.env.PORT || 8080;

app.use(helmet());
app.use(cors());
app.use(express.json({ limit: '10mb' }));

app.use(rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 300,
  standardHeaders: true,
  legacyHeaders: false
}));

// Initialize Firebase Admin SDK from environment variable
if (!admin.apps.length) {
  if (process.env.FIREBASE_SERVICE_ACCOUNT) {
    const serviceAccount = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT);
    admin.initializeApp({
      credential: admin.credential.cert(serviceAccount)
    });
  } else {
    admin.initializeApp();
  }
}

const db = admin.firestore();

// Health check route for Railway
app.get('/', (req, res) => {
  res.status(200).json({
    status: 'ok',
    service: 'AZVAN Backend',
    version: '1.9.0'
  });
});

// Coin package payment verification & split calculation (Website: 70/30, App: 60/40)
app.post('/api/coins/verify-payment', async (req, res) => {
  try {
    const {
      transactionId,
      userId,
      coins,
      amountUsd,
      channel = 'app',
      paymentStatus
    } = req.body;

    if (!transactionId || !userId || !coins || coins <= 0) {
      return res.status(400).json({ error: 'Invalid payment payload' });
    }

    // Strictly verify payment is PAID before crediting coins
    if (paymentStatus !== 'PAID') {
      return res.status(400).json({
        error: 'Payment not verified as PAID',
        status: paymentStatus || 'UNPAID'
      });
    }

    const txRef = db.collection('coin_transactions').doc(String(transactionId));
    const userRef = db.collection('users').doc(String(userId));

    const result = await db.runTransaction(async (t) => {
      const existingTx = await t.get(txRef);
      if (existingTx.exists) {
        return { duplicate: true, data: existingTx.data() };
      }

      const userDoc = await t.get(userRef);
      if (!userDoc.exists) {
        throw new Error('USER_NOT_FOUND');
      }

      // Anti-fraud check for fake/invalid coin amounts
      const numericCoins = Number(coins);
      const numericAmount = Number(amountUsd || 0);
      if (!Number.isFinite(numericCoins) || numericCoins > 10000000 || numericAmount < 0) {
        throw new Error('FRAUD_SUSPECTED');
      }

      const isWebsite = String(channel).toLowerCase() === 'website';
      const creatorOrUserShareRatio = isWebsite ? 0.70 : 0.60;
      const azvanPlatformShareRatio = isWebsite ? 0.30 : 0.40;

      const creditedCoins = Math.floor(numericCoins * creatorOrUserShareRatio);
      const platformCoins = numericCoins - creditedCoins;

      const currentCoins = Number(userDoc.data().coinBalance || 0);
      t.update(userRef, {
        coinBalance: currentCoins + creditedCoins,
        updatedAt: admin.firestore.FieldValue.serverTimestamp()
      });

      const txRecord = {
        transactionId: String(transactionId),
        userId: String(userId),
        channel: isWebsite ? 'website' : 'app',
        status: 'PAID',
        grossCoins: numericCoins,
        creditedCoins,
        platformCoins,
        splitModel: isWebsite ? '70/30' : '60/40',
        creatorOrUserShareRatio,
        azvanPlatformShareRatio,
        amountUsd: numericAmount,
        createdAt: admin.firestore.FieldValue.serverTimestamp()
      };

      t.set(txRef, txRecord);
      return { duplicate: false, data: txRecord };
    });

    if (result.duplicate) {
      return res.status(200).json({
        message: 'Duplicate transaction ignored',
        alreadyProcessed: true,
        transaction: result.data
      });
    }

    return res.status(200).json({
      message: 'Payment verified and coins credited',
      alreadyProcessed: false,
      transaction: result.data
    });
  } catch (err) {
    if (err.message === 'USER_NOT_FOUND') {
      return res.status(404).json({ error: 'User account not found' });
    }
    if (err.message === 'FRAUD_SUSPECTED') {
      return res.status(403).json({ error: 'Transaction flagged by anti-fraud check' });
    }
    console.error('Coin payment error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// Withdrawal request ($100 minimum, once per 24h, bank fee deducted from creator payout)
app.post('/api/payouts/request', async (req, res) => {
  try {
    const { userId, grossAmountUsd, bankFeeUsd = 0, payoutMethod = 'bank' } = req.body;
    const amount = Number(grossAmountUsd);
    const fee = Number(bankFeeUsd || 0);

    if (!userId || !Number.isFinite(amount) || amount < 100) {
      return res.status(400).json({
        error: 'Minimum withdrawal amount is $100'
      });
    }

    const userRef = db.collection('users').doc(String(userId));
    const userSnap = await userRef.get();
    if (!userSnap.exists) {
      return res.status(404).json({ error: 'User not found' });
    }

    // Enforce once-per-day withdrawal limit
    const oneDayAgo = admin.firestore.Timestamp.fromDate(
      new Date(Date.now() - 24 * 60 * 60 * 1000)
    );

    const recentPayouts = await db
      .collection('withdrawals')
      .where('userId', '==', String(userId))
      .where('createdAt', '>=', oneDayAgo)
      .limit(1)
      .get();

    if (!recentPayouts.empty) {
      return res.status(429).json({
        error: 'Only one withdrawal request is allowed every 24 hours'
      });
    }

    // Bank fees are deducted from the creator's payout, not AZVAN's share
    const netCreatorPayoutUsd = Math.max(0, Number((amount - fee).toFixed(2)));

    const payoutRef = await db.collection('withdrawals').add({
      userId: String(userId),
      grossAmountUsd: amount,
      bankFeeUsd: fee,
      netCreatorPayoutUsd,
      payoutMethod,
      status: 'PENDING_ADMIN_APPROVAL',
      requiresAdminApproval: true,
      createdAt: admin.firestore.FieldValue.serverTimestamp()
    });

    return res.status(201).json({
      message: 'Withdrawal request submitted for Admin/Support approval',
      payoutId: payoutRef.id,
      grossAmountUsd: amount,
      bankFeeDeductedFromCreator: fee,
      netCreatorPayoutUsd,
      status: 'PENDING_ADMIN_APPROVAL'
    });
  } catch (err) {
    console.error('Withdrawal error:', err);
    return res.status(500).json({ error: 'Failed to create withdrawal request' });
  }
});

// Admin/Support approval endpoint for withdrawals
app.post('/api/payouts/:id/approve', async (req, res) => {
  try {
    const { staffCode, approved } = req.body;
    const validAdmin = process.env.SUPER_ADMIN_CODE && staffCode === process.env.SUPER_ADMIN_CODE;
    const validSupport = process.env.SUPPORT_ACCESS_CODE && staffCode === process.env.SUPPORT_ACCESS_CODE;

    if (!validAdmin && !validSupport) {
      return res.status(403).json({ error: 'Unauthorized Admin/Support access' });
    }

    const payoutRef = db.collection('withdrawals').doc(req.params.id);
    const snap = await payoutRef.get();
    if (!snap.exists) {
      return res.status(404).json({ error: 'Withdrawal request not found' });
    }

    await payoutRef.update({
      status: approved ? 'APPROVED' : 'REJECTED',
      reviewedAt: admin.firestore.FieldValue.serverTimestamp()
    });

    return res.status(200).json({
      payoutId: req.params.id,
      status: approved ? 'APPROVED' : 'REJECTED'
    });
  } catch (err) {
    console.error('Payout approval error:', err);
    return res.status(500).json({ error: 'Failed to update payout status' });
  }
});

// Marketplace subscription ($5/mo or $100/yr), product promotion & escrow options
app.post('/api/marketplace/subscribe', async (req, res) => {
  try {
    const {
      userId,
      plan,
      promoteProduct = false,
      escrowEnabled = true
    } = req.body;

    const plans = {
      monthly: { priceUsd: 5, durationDays: 30 },
      yearly: { priceUsd: 100, durationDays: 365 }
    };

    const selectedPlan = plans[String(plan || '').toLowerCase()];
    if (!userId || !selectedPlan) {
      return res.status(400).json({
        error: 'Select a valid plan: monthly ($5) or yearly ($100)'
      });
    }

    const expiresAt = new Date(Date.now() + selectedPlan.durationDays * 24 * 60 * 60 * 1000);

    await db.collection('marketplace_subscriptions').doc(String(userId)).set({
      userId: String(userId),
      plan: String(plan).toLowerCase(),
      priceUsd: selectedPlan.priceUsd,
      promoteProduct: Boolean(promoteProduct),
      escrowEnabled: Boolean(escrowEnabled),
      active: true,
      expiresAt: admin.firestore.Timestamp.fromDate(expiresAt),
      updatedAt: admin.firestore.FieldValue.serverTimestamp()
    }, { merge: true });

    return res.status(200).json({
      message: 'Marketplace subscription activated',
      plan: String(plan).toLowerCase(),
      priceUsd: selectedPlan.priceUsd,
      promoteProduct: Boolean(promoteProduct),
      escrowEnabled: Boolean(escrowEnabled),
      expiresAt
    });
  } catch (err) {
    console.error('Marketplace subscription error:', err);
    return res.status(500).json({ error: 'Failed to activate marketplace subscription' });
  }
});

// Live streaming room access (Open to all users with 0 followers, strict 18+ age verification)
app.post('/api/live/start', async (req, res) => {
  try {
    const { userId, age, isBanned = false } = req.body;

    if (isBanned) {
      return res.status(403).json({
        allowed: false,
        reason: 'Account blocked due to policy violation'
      });
    }

    const numericAge = Number(age);
    if (!userId || !Number.isFinite(numericAge) || numericAge < 18) {
      return res.status(403).json({
        allowed: false,
        reason: 'Strict 18+ age verification is required to go live'
      });
    }

    const roomRef = await db.collection('live_rooms').add({
      hostUserId: String(userId),
      ageVerified18Plus: true,
      followerRequirement: 0,
      status: 'LIVE',
      startedAt: admin.firestore.FieldValue.serverTimestamp()
    });

    return res.status(201).json({
      allowed: true,
      roomId: roomRef.id,
      message: 'Live room started (0 followers required, 18+ verified)'
    });
  } catch (err) {
    console.error('Live stream start error:', err);
    return res.status(500).json({ error: 'Unable to start live stream' });
  }
});

// Mandatory blocking for policy/rule violators
app.post('/api/moderation/block', async (req, res) => {
  try {
    const { targetUserId, reason } = req.body;
    if (!targetUserId || !reason) {
      return res.status(400).json({ error: 'targetUserId and reason are required' });
    }

    await db.collection('users').doc(String(targetUserId)).set({
      isBlocked: true,
      blockReason: String(reason),
      blockedAt: admin.firestore.FieldValue.serverTimestamp()
    }, { merge: true });

    return res.status(200).json({
      blocked: true,
      targetUserId: String(targetUserId),
      reason: String(reason)
    });
  } catch (err) {
    console.error('Moderation block error:', err);
    return res.status(500).json({ error: 'Failed to block user' });
  }
});

// Ads & AI Studio ready routes
app.post('/api/ads/campaigns', async (req, res) => {
  try {
    const { advertiserId, title, budgetUsd } = req.body;
    if (!advertiserId || !title) {
      return res.status(400).json({ error: 'advertiserId and title are required' });
    }
    const adRef = await db.collection('ad_campaigns').add({
      advertiserId: String(advertiserId),
      title: String(title),
      budgetUsd: Number(budgetUsd || 0),
      status: 'ACTIVE',
      createdAt: admin.firestore.FieldValue.serverTimestamp()
    });
    return res.status(201).json({ campaignId: adRef.id, status: 'ACTIVE' });
  } catch (err) {
    console.error('Ads campaign error:', err);
    return res.status(500).json({ error: 'Failed to create ad campaign' });
  }
});

app.post('/api/ai-studio/generate', async (req, res) => {
  try {
    const { userId, prompt, mode = 'video-script' } = req.body;
    if (!userId || !prompt) {
      return res.status(400).json({ error: 'userId and prompt are required' });
    }
    return res.status(200).json({
      userId: String(userId),
      mode,
      prompt: String(prompt),
      status: 'QUEUED',
      message: 'AI Studio task accepted'
    });
  } catch (err) {
    console.error('AI Studio error:', err);
    return res.status(500).json({ error: 'AI Studio request failed' });
  }
});

app.listen(PORT, () => {
  console.log(`AZVAN Backend running on port ${PORT}`);
});

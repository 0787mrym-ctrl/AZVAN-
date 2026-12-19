const API = ''; // Capacitor: saka 'https://SUNANKA.up.railway.app'
const $ = s => document.querySelector(s);
let adminTok = null, token = localStorage.getItem('t'), me = null;

const h = (tag, props = {}, ...kids) => {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...kids);
  return e;
};

const svg = (d, fill, n = 28) => {
  const i = h('i');
  i.innerHTML = `<svg viewBox="0 0 24 24" width="${n}" height="${n}" fill="${fill ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>`;
  return i;
};

const P = {
  heart: 'M12 21C5 16 2 12.5 2 8.8 2 6.1 4.1 4 6.8 4c1.9 0 3.8 1 5.2 3 1.4-2 3.3-3 5.2-3C19.9 4 22 6.1 22 8.8 22 12.5 19 16 12 21z',
  chat: 'M4 4h16v12H9l-5 4z',
  mark: 'M6 3h12v18l-6-4-6 4z',
  share: 'M14 4l8 8-8 8v-5c-7 0-10 2-12 6 1-7 5-11 12-12z',
  flip: 'M20 12a8 8 0 11-3-6.2M20 4v5h-5',
  flash: 'M13 2L4 14h7l-1 8 9-12h-7z',
  timer: 'M12 3a9 9 0 100 18 9 9 0 000-18zM12 7v5l3 2',
  fx: 'M12 3l2 5 5 2-5 2-2 5-2-5-5-2 5-2z',
  down: 'M6 9l6 6 6-6'
};

const fmt = n => n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e3 ? (n / 1e3).toFixed(1) + 'K' : String(n || 0);
const coin = () => h('i', { className: 'coin', textContent: 'A' });
const toast = m => {
  const t = $('#toast');
  if (!t) return;
  t.textContent = m;
  t.className = 'show';
  clearTimeout(toast._tm);
  toast._tm = setTimeout(() => { t.className = ''; }, 2500);
};

async function api(path, data) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = 'Bearer ' + token;
  if (adminTok) headers['x-admin'] = adminTok;

  const r = await fetch(API + path, {
    method: data ? 'POST' : 'GET',
    headers,
    body: data ? JSON.stringify(data) : undefined
  });
  const j = await r.json().catch(() => ({}));
  if (r.status === 401) auth();
  if (!r.ok) {
    toast(j.error || 'Something went wrong. Please try again.');
    throw new Error(j.error || 'Request failed');
  }
  return j;
}

const btn = (text, fn, cls = 'w') => h('button', {
  textContent: text,
  className: cls,
  onclick: async () => { try { await fn(); } catch (e) { console.log(e); } }
});

const tile = (icon, top, low, fn) => {
  const b = btn('', fn, 'tile');
  b.append(h('span', { textContent: icon }), h('b', {}, coin(), ' ' + top), h('small', { textContent: low }));
  if (!icon) b.firstChild.remove();
  return b;
};

const input = (ph, type = 'text') => h('input', { placeholder: ph, type });

function sheet(title, ...els) {
  $('#sheet').className = '';
  $('#body').replaceChildren(...(title ? [h('h3', { textContent: title })] : []), ...els);
  $('#sheet').hidden = false;
}
$('#close').onclick = () => { $('#sheet').hidden = true; };

async function refresh() {
  if (!token) return;
  me = await api('/me');
  $('#coins').replaceChildren(coin(), ' ' + (me.coins || 0));
}

function showTerms() {
  sheet('Terms', h('p', { textContent: 'Use AZVAN respectfully. Fake engagement or abuse is not allowed.' }));
}

function staffLogin() {
  const roleSel = h('select', {}, new Option('Super Admin', 'admin'), new Option('Support', 'support'));
  const supNum = input('Support number (1-6)', 'number');
  const code = input('Access code', 'password');
  sheet('Staff Login', roleSel, supNum, code, btn('Log in', async () => {
    if (roleSel.value === 'admin') {
      const j = await api('/admin-login', { code: code.value });
      adminTok = j.token;
      toast('Admin logged in');
      providers();
    } else {
      const j = await api('/support-login', { number: +supNum.value, code: code.value });
      adminTok = j.token;
      toast('Support logged in');
      $('#sheet').hidden = true;
    }
  }));
}

function auth() {
  const n = input('Name (sign up)'), e = input('Email', 'email'), p = input('Phone', 'tel'), w = input('Password (8+)', 'password');
  const tc = h('input', { type: 'checkbox' });
  const go = path => async () => {
    if (path === '/signup' && !tc.checked) return toast('Please accept the Terms');
    const j = await api(path, {
      name: n.value, email: e.value, phone: p.value, password: w.value,
      terms: tc.checked, country: (navigator.language || '').split('-')[1] || ''
    });
    localStorage.setItem('t', token = j.token);
    await refresh();
    $('#sheet').hidden = true;
    load();
  };
  sheet('Welcome to AZVAN', n, e, p, w,
    h('label', { className: 'tc' }, tc, ' I agree to the ', h('a', { textContent: 'Terms', onclick: showTerms })),
    btn('Sign Up', go('/signup')),
    btn('Log in (email or phone)', go('/login')),
    btn('Staff login', staffLogin, '')
  );
}

const watch = new IntersectionObserver(es => es.forEach(x => {
  const v = x.target;
  if (!x.isIntersecting) return v.pause?.();
  v.play?.()?.catch(() => {});
  const k = v.parentNode.dataset.id;
  if (k && !v.dataset.seen) {
    v.dataset.seen = 1;
    fetch(API + '/view', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: k })
    }).catch(() => {});
  }
  const c = v.parentNode, nx = c.nextElementSibling, nv = nx && nx.querySelector('video');
  if (nv) nv.preload = 'auto';
  if (!nx && k) more(k).catch(console.log);
}), { threshold: 0.6 });

let query = '', busy = false;
async function more(before) {
  if (busy) return;
  busy = true;
  try { $('#feed').append(...(await api('/videos?before=' + before + query)).map(card)); }
  finally { busy = false; }
}

async function load(q = '', following = false) {
  $('#following').className = following ? 'on' : '';
  $('#foryou').className = following ? '' : 'on';
  query = '&q=' + encodeURIComponent(q) + (following ? '&following=1' : '');
  const home = !q && !following;
  let shown = null;
  const paint = list => {
    watch.disconnect();
    $('#feed').replaceChildren(...list.map(card));
    const f = $('#feed').querySelector('video');
    if (f) f.preload = 'auto';
    if (!list.length) $('#feed').append(h('p', { textContent: 'No videos yet. Tap + to post the first one.', style: 'padding:40vh 30px;text-align:center' }));
  };
  if (home) try { const c = JSON.parse(localStorage.getItem('feed1')); if (c?.length) { paint(c); shown = c[0]._id; } } catch {}
  let list;
  try { list = await api('/videos?' + query); } catch (e) { if (shown) return; throw e; }
  if (home) try { localStorage.setItem('feed1', JSON.stringify(list)); } catch {}
  if (!shown || list[0]?._id !== shown) paint(list);
}

function card(x) {
  const photo = x.kind === 'photo';
  const v = photo ? h('img', { src: x.url, loading: 'lazy' }) : h('video', { src: x.url, loop: true, muted: true, playsInline: true, preload: 'none' });
  if (!photo && x.url.includes('res.cloudinary.com')) {
    v.poster = x.url.replace('/upload/', '/upload/so_0,w_480,q_auto/').replace(/\.\w+$/, '.jpg');
    v.src = x.url.replace('/upload/', '/upload/f_auto,q_auto,w_720/');
  }
  v.style.filter = x.filter || '';
  v.onclick = photo ? null : () => { if (v.muted) v.muted = false; else v.paused ? v.play() : v.pause(); };
  watch.observe(v);

  const side = (icon, label, fn) => {
    const b = btn('', () => fn(b), '');
    b.append(icon.startsWith('M') ? svg(icon, true, 30) : h('i', { textContent: icon }), h('span', { textContent: label }));
    return b;
  };
  const like = side(P.heart, x.likes, async b => {
    const j = await api('/like', { id: x._id });
    b.classList.toggle('on', j.liked);
    b.lastChild.textContent = j.likes;
  });
  if (x.liked) like.className = 'on';

  const sv = side(P.mark, x.saved ? 'Saved' : 'Save', async b => {
    const j = await api('/save', { id: x._id });
    b.classList.toggle('on', j.saved);
    b.lastChild.textContent = j.saved ? 'Saved' : 'Save';
  });
  if (x.saved) sv.className = 'on';

  const el = h('div', { className: 'v' }, v, ...(x.texts || []).map(t => h('div', { className: 'ov', textContent: t.t, style: `left:${t.x}%;top:${t.y}%` })),
    h('div', { className: 'side' },
      h('div', { className: 'av', textContent: (x.name || '?')[0].toUpperCase(), onclick: () => profile(x.user) },
        h('button', { textContent: '+', onclick: async e => { e.stopPropagation(); toast((await api('/follow', { id: x.user })).following ? 'Following' : 'Unfollowed'); } })
      ),
      like,
      side(P.chat, x.comments, () => comments(x)),
      sv,
      side(P.share, 'Share', async () => {
        const url = location.origin + '/?v=' + x._id;
        navigator.share ? await navigator.share({ url }) : (await navigator.clipboard.writeText(url), toast('Link copied'));
      }),
      side('★', 'Gift', () => gift(x)),
      side('⋯', 'More', () => moreMenu(x))
    ),
    h('div', { className: 'info' }, h('b', { textContent: '@' + x.name }), h('p', { textContent: x.caption }))
  );
  el.dataset.id = x._id;
  return el;
}

async function comments(x) {
  const list = await api('/comments?id=' + x._id), t = input('Add a comment...');
  sheet('Comments',
    ...list.map(c => h('p', { textContent: c.name + ': ' + c.text })),
    t,
    btn('🚩 Report video', async () => { await api('/report', { id: x._id }); toast('Report received. Thank you'); }),
    btn('Send', async () => { await api('/comment', { id: x._id, text: t.value }); comments(x); })
  );
}

function gift(x) {
  sheet('Send a gift to @' + x.name,
    h('div', { className: 'grid' }, ...[['🌹', 10, 'Rose'], ['👑', 50, 'Crown'], ['🚀', 100, 'Rocket']].map(([i, n, t]) => tile(i, n, t, async () => {
      const j = await api('/gift', { video: x._id, coins: n });
      const s = h('div', { className: 'gift', textContent: i });
      document.body.append(s);
      setTimeout(() => s.remove(), 1500);
      $('#sheet').hidden = true;
      toast(j.robot);
      refresh();
    }))),
    btn('Buy Coins', wallet)
  );
}

function withdraw(w) {
  const t = h('select', {}, new Option('Gift earnings (coins)', 'coins'), new Option('Marketplace sales (₦)', 'sales')),
    a = input('Amount', 'number'),
    d = h('textarea', { placeholder: 'Bank name, account number, account name (or PayPal email)' });
  sheet('Withdraw', h('p', { textContent: `1 coin = ₦${w.rate}. Minimum ₦${w.min}. Requests are reviewed by AZVAN staff.` }), t, a, d,
    btn('Request withdrawal', async () => {
      await api('/withdraw', { type: t.value, amount: +a.value, details: d.value });
      toast('Request sent');
      wallet();
    })
  );
}

const PF = {
  flutterwave: [['secret', 'Secret key'], ['hash', 'Webhook hash']],
  paystack: [['secret', 'Secret key']],
  stripe: [['secret', 'Secret key']],
  paypal: [['id', 'Client ID'], ['secret', 'Secret'], ['env', 'Mode: sandbox or live']]
};

async function providers() {
  const l = await api('/admin-providers');
  sheet('Payment providers', ...l.map(p => h('div', { className: 'card' },
    h('b', { textContent: p.label }),
    h('p', { textContent: (p.set ? 'Key set ' + (p.tail || '') : 'Not set') + ' | ' + (p.on ? 'On' : 'Off') + ' | Countries: ' + (p.countries.join(', ') || 'everywhere') }),
    btn('Edit', () => editProvider(p), '')
  )));
}

function editProvider(p) {
  const f = PF[p.id].map(([k, t]) => [k, input(t, k === 'env' ? 'text' : 'password')]);
  const c = input('Countries, e.g. NG,GH,US (empty = everywhere)');
  const code = input('Your super admin code', 'password');
  const on = h('input', { type: 'checkbox', checked: p.on });
  c.value = p.countries.join(',');
  const send = extra => async () => {
    await api('/admin-provider', {
      id: p.id, code: code.value, countries: c.value, on: on.checked,
      ...Object.fromEntries(f.map(([k, i]) => [k, i.value])), ...extra
    });
    toast('Saved');
    providers();
  };
  sheet(p.label, h('p', { textContent: 'Leave a field empty to keep its current value.' }),
    ...f.map(x => x[1]), c, h('label', { className: 'tc' }, on, ' Enabled'), code,
    btn('Save', send({})), btn('Remove saved key', send({ remove: true }))
  );
}

async function withdrawals() {
  const l = await api('/admin-withdrawals');
  const act = (w, status) => async () => { await api('/admin-withdrawal', { id: w._id, status }); withdrawals(); };
  sheet('Withdrawal requests', ...(l.length ? l.map(w => h('div', { className: 'card' },
    h('p', { textContent: `${w.user?.name || '?'} | ${w.type} | ₦${w.ngn} | ${w.details}` }),
    btn('Mark paid', act(w, 'paid'), ''),
    btn('Reject and refund', act(w, 'rejected'), '')
  )) : [h('p', { textContent: 'No pending requests.' })]));
}

async function wallet() {
  const w = await api('/wallet');
  sheet('Wallet',
    h('p', { className: 'big' }, coin(), ' ' + (w.coins || 0)),
    btn('Withdraw earnings', () => withdraw(w)),
    h('p', { textContent: `Earned: ${w.earnCoins || 0} coins from gifts, ₦${w.earnNaira || 0} from sales` }),
    ...(w.withdrawals?.length ? [h('h3', { textContent: 'Withdrawals' }), ...w.withdrawals.map(x => h('p', { textContent: `₦${x.ngn} | ${x.status}${x.note ? ' | ' + x.note : ''}` }))] : []),
    h('h3', { textContent: 'Gifts you received' }),
    ...(w.gifts?.length ? w.gifts.map(g => h('div', { className: 'card' }, h('b', { textContent: '@' + g.fromName }), ` sent you a gift of ${g.coins} coins. You earned ${g.creator}.`)) : [h('p', { textContent: 'No gifts yet.' })])
  );
}

const FILTERS = [
  ['Normal', ''], ['Vivid', 'saturate(1.6) contrast(1.1)'],
  ['Warm', 'sepia(.35) saturate(1.4) hue-rotate(-10deg)'], ['Cool', 'saturate(1.2) hue-rotate(15deg) brightness(1.05)'],
  ['Vintage', 'sepia(.6) contrast(.9) brightness(1.05)'], ['Fade', 'contrast(.85) brightness(1.15) saturate(.8)'],
  ['B&W', 'grayscale(1)'], ['Noir', 'grayscale(1) contrast(1.4)']
];
let C = {};
const strip = pick => {
  const d = h('div', { className: 'strip' });
  FILTERS.forEach(([n, f]) => d.append(h('button', {
    textContent: n,
    className: C.filter === f ? 'on' : '',
    onclick: e => { C.filter = f; pick(f); [...d.children].forEach(b => b.className = ''); e.target.className = 'on'; }
  })));
  return d;
};
const stopCam = () => C.stream && C.stream.getTracks().forEach(t => t.stop());
const closeCam = () => { stopCam(); clearInterval(C.t); C.el && C.el.remove(); };
async function startCam() {
  stopCam();
  try {
    C.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: C.facing, width: { ideal: 720 }, height: { ideal: 1280 } }, audio: true });
    C.v.srcObject = C.stream;
  } catch { toast('Camera unavailable. Use Gallery instead.'); }
  C.v.style.transform = C.facing === 'user' ? 'scaleX(-1)' : '';
}
const cd = (n, cb) => {
  if (!n) return cb();
  const o = h('div', { className: 'cd', textContent: n });
  C.el.append(o);
  const t = setInterval(() => { if (--n > 0) o.textContent = n; else { clearInterval(t); o.remove(); cb(); } }, 1000);
};
function record() { C.rec?.state === 'recording' ? doRecord() : cd(C.delay, doRecord); }
function camera() {
  closeCam();
  C = { facing: 'user', mode: 15, filter: '', delay: 0 };
  const v = C.v = h('video', { className: 'camv', muted: true, playsInline: true, autoplay: true });
  const el = C.el = h('div', { id: 'cam' });
  const ic = (d, fn) => { const b = h('button', { onclick: fn }); b.append(svg(d)); return b; };
  const ring = C.ring = h('div', { className: 'rec' });
  ring.innerHTML = '<svg viewBox="0 0 76 76"><circle cx="38" cy="38" r="34" fill="none" stroke="#fff" stroke-width="3"/><circle id="rg" cx="38" cy="38" r="34" fill="none" stroke="#FE2C55" stroke-width="4" stroke-dasharray="213.6" stroke-dashoffset="213.6" transform="rotate(-90 38 38)"/></svg><i class="dot"></i>';
  ring.onclick = record;
  const g = h('input', { type: 'file', accept: 'video/*,image/*', hidden: true, onchange: () => { const f = g.files[0]; f && review(f, f.type.startsWith('image') ? 'photo' : 'video'); } });
  const chips = h('div', { className: 'strip dur' }, ...[['15s', 15], ['60s', 60], ['3m', 180], ['PHOTO', 'photo']].map(([t, m], i) => h('button', {
    textContent: t, className: i ? '' : 'on', onclick: e => { C.mode = m; [...chips.children].forEach(b => b.className = ''); e.target.className = 'on'; }
  })));
  const fx = strip(f => v.style.filter = f); fx.classList.add('fx');
  const col = h('div', { className: 'cam-side' },
    ic(P.flip, () => { if (C.rec?.state !== 'recording') { C.facing = C.facing === 'user' ? 'environment' : 'user'; startCam(); } }),
    ic(P.flash, () => { const t = C.stream?.getVideoTracks()[0]; C.torch = !C.torch; t?.applyConstraints({ advanced: [{ torch: C.torch }] }).catch(() => toast('Flash is not available on this camera')); }),
    ic(P.timer, () => { C.delay = C.delay === 0 ? 3 : C.delay === 3 ? 10 : 0; toast('Timer: ' + (C.delay ? C.delay + 's' : 'off')); }),
    ic(P.fx, () => { fx.style.display = fx.style.display === 'none' ? '' : 'none'; }),
    ic(P.down, () => sheet('More', btn('AI Studio', studio)))
  );
  const stage = h('div', { className: 'stage' }, v, h('div', { className: 'cam-top' }, h('button', { textContent: '✕', onclick: closeCam })), col, h('div', { className: 'cam-bot' }, chips, h('div', { className: 'ctl' }, h('span', { style: 'flex:1' }), ring, fx)));
  el.append(stage, h('div', { className: 'cam-bar' }, h('button', { textContent: '🖼', onclick: () => g.click() }), h('b', { textContent: 'CAMERA' }), h('span', { style: 'width:44px' }), g));
  document.body.append(el);
  startCam();
}
function doRecord() {
  if (C.mode === 'photo') {
    const cv = h('canvas'); cv.width = C.v.videoWidth; cv.height = C.v.videoHeight;
    if (!cv.width) return toast('Camera not ready');
    cv.getContext('2d').drawImage(C.v, 0, 0);
    return cv.toBlob(b => review(b, 'photo'), 'image/jpeg', 0.85);
  }
  if (C.rec?.state === 'recording') return C.rec.stop();
  if (!C.stream) return toast('Camera unavailable');
  const mime = ['video/webm;codecs=vp9,opus', 'video/webm', 'video/mp4'].find(m => MediaRecorder.isTypeSupported(m));
  const ch = [];
  C.rec = new MediaRecorder(C.stream, { mimeType: mime, videoBitsPerSecond: 2e6 });
  C.rec.ondataavailable = e => ch.push(e.data);
  C.rec.onstop = () => { clearInterval(C.t); C.ring.className = 'rec'; review(new Blob(ch, { type: C.rec.mimeType }), 'video'); };
  C.rec.start();
  C.ring.className = 'rec on';
  const t0 = Date.now(), rg = $('#rg');
  C.t = setInterval(() => {
    const p = (Date.now() - t0) / 1000 / C.mode;
    rg.style.strokeDashoffset = 213.6 * (1 - Math.min(p, 1));
    if (p >= 1) C.rec.stop();
  }, 100);
}
function review(blob, kind) {
  stopCam(); clearInterval(C.t);
  const url = URL.createObjectURL(blob);
  const m = kind === 'photo' ? h('img', { src: url, className: 'camv' }) : h('video', { src: url, className: 'camv', loop: true, autoplay: true, muted: true, playsInline: true });
  m.style.filter = C.filter;
  m.onclick = () => { if (kind !== 'photo') m.paused ? m.play() : m.pause(); };
  const cap = h('textarea', { placeholder: 'Caption...' });
  C.texts = [];
  const ov = h('div', { className: 'camv', style: 'pointer-events:none' });
  const addText = () => {
    const t = input('Text...');
    sheet('Text on video', t, btn('Add', () => {
      if (!t.value.trim()) return;
      const o = { t: t.value.slice(0, 40), x: 20, y: 40 };
      const d = h('div', { className: 'ov drag', textContent: o.t });
      d.style.left = '20%'; d.style.top = '40%';
      d.onpointerdown = e => d.setPointerCapture(e.pointerId);
      d.onpointermove = e => {
        if (!e.buttons) return;
        o.x = Math.min(90, Math.max(0, e.clientX / innerWidth * 100 - 10));
        o.y = Math.min(90, Math.max(0, e.clientY / innerHeight * 100 - 3));
        d.style.left = o.x + '%'; d.style.top = o.y + '%';
      };
      C.texts.push({ o, d });
      ov.append(d);
      $('#sheet').hidden = true;
    }));
  };
  const side2 = h('div', { className: 'cam-side' },
    h('button', { textContent: 'Aa', onclick: addText }),
    h('button', { textContent: '↶', onclick: () => { const l = C.texts.pop(); l && l.d.remove(); } })
  );
  C.el.replaceChildren(m, ov, side2, h('div', { className: 'cam-bot rv' }, strip(f => m

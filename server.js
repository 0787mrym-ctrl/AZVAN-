const express=require('express'),cors=require('cors'),bcrypt=require('bcryptjs'),jwt=require('jsonwebtoken'),crypto=require('crypto');
const {MongoClient,ObjectId}=require('mongodb');
const E=process.env;
if(E.ADMIN_CODE&&E.ADMIN_CODE.length<16)throw Error('ADMIN_CODE must be at least 16 characters');
const SUP=[1,2,3,4,5,6].map(n=>E['SUPPORT_CODE_'+n]);
SUP.forEach((c,i)=>{if(c&&c.length<12)throw Error('SUPPORT_CODE_'+(i+1)+' must be at least 12 characters')});
for(const k of ['MONGO_URL','JWT_SECRET','APP_URL'])if(!E[k])throw Error('Missing '+k);
const app=express();app.set('trust proxy',1);
const hits=new Map();setInterval(()=>hits.clear(),60000).unref();
app.use((q,r,n)=>{const c=(hits.get(q.ip)||0)+1;hits.set(q.ip,c);if(c>600)return r.status(429).json({error:'Too many requests. Please slow down.'});n()});
app.use(require('compression')(),cors(),express.json({limit:'100kb'}));
for(const f of ['index.html','style.css','script.js'])app.get(f==='index.html'?['/','/index.html']:'/'+f,(q,r)=>r.sendFile(__dirname+'/'+f,{maxAge:'5m'}));
const client=new MongoClient(E.MONGO_URL,{maxPoolSize:50});let db;
const C=n=>db.collection(n),id=s=>new ObjectId(String(s)),str=(s,n=300)=>String(s||'').trim().slice(0,n);
const bad=(m,c=400)=>Object.assign(Error(m),{code:c,pub:true});
const rl=new Map();setInterval(()=>rl.clear(),36e5).unref();
const limit=(key,max)=>{const c=(rl.get(key)||0)+1;rl.set(key,c);if(c>max)throw bad('Too many actions. Please wait a while and try again.',429)};
const userOf=q=>{try{return jwt.verify((q.headers.authorization||'').slice(7),E.JWT_SECRET).id}catch{return null}};
const route=(method,path,fn,open)=>app[method](path,async(q,r)=>{try{
  const uid=userOf(q);if(!open&&!uid)throw bad('Please log in first',401);
  if(uid&&BANNED.has(uid))throw bad('Your account is suspended',403);
  const out=await fn(q,uid,r);if(!r.headersSent)r.json(out);
}catch(e){if(!e.pub)console.error(e);r.status(e.pub?e.code:500).json({error:e.pub?e.message:'Server error'})}});
const sign=u=>({token:jwt.sign({id:String(u._id)},E.JWT_SECRET,{expiresIn:'30d'})});
route('post','/signup',async q=>{
  limit('su'+q.ip,10);
  const b=q.body,email=str(b.email).toLowerCase();
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||String(b.password||'').length<8||b.terms!==true)throw bad('Enter a valid email, a password of 8+ characters, and accept the Terms');
  const name=email.split('@')[0].replace(/[^a-z0-9_.]/gi,'').slice(0,20)||'user';
  const u={name,email,country:str(b.country,2).toUpperCase(),pass:await bcrypt.hash(String(b.password),10),coins:0,aiFree:3,aiPaid:0,earnCoins:0,earnNaira:0,following:[]};
  try{await C('users').insertOne(u)}catch(e){if(e.code===11000)throw bad('That email is already registered');throw e}
  return{...sign(u),isNew:true};
},true);
route('post','/login',async q=>{limit('li'+q.ip+str(q.body.email)+str(q.body.phone),10);
  const em=str(q.body.email).toLowerCase(),u=await C('users').findOne(/^\+?\d{10,15}$/.test(em)?{phone:em}:{email:em});
  if(!u||!await bcrypt.compare(String(q.body.password||''),u.pass))throw bad('Incorrect login details');
  if(u.banned)throw bad('Your account is suspended',403);
  return sign(u);
},true);
route('get','/me',async(q,uid)=>{await reconcile(uid);const u=await C('users').findOne({_id:id(uid)},{projection:{pass:0}});return{...u,followers:await C('users').countDocuments({following:uid})}});

route('get','/videos',async(q,uid)=>{
  const s=str(q.query.q,50),rx={$regex:s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),$options:'i'};
  const f=ObjectId.isValid(s)&&s.length===24?{_id:id(s)}:s?{$or:[{caption:rx},{name:rx}]}:{};
  f.hidden={$ne:true};const me=uid&&await C('users').findOne({_id:id(uid)},{projection:{following:1,saved:1,blocked:1}}),saved=me?.saved||[];
  if(q.query.following)f.user={$in:me?.following||[]};else if(me?.blocked?.length)f.user={$nin:me.blocked};
  if(q.query.before)f._id={$lt:id(q.query.before)};
  if(q.query.saved)f._id={$in:saved.filter(ObjectId.isValid).map(id)};
  const list=await C('videos').aggregate([{$match:f},{$sort:{_id:-1}},{$limit:q.query.saved?50:10},{$addFields:{likes:{$ifNull:['$likeCount',0]},saved:{$in:[{$toString:'$_id'},{$literal:saved}]}}},{$project:{likedBy:0}}]).toArray();
  if(uid&&list.length){const ls=new Set((await C('likes').find({user:uid,video:{$in:list.map(v=>String(v._id))}},{projection:{video:1}}).toArray()).map(x=>x.video));list.forEach(v=>v.liked=ls.has(String(v._id)))}
  const us=await C('users').find({_id:{$in:[...new Set(list.map(v=>v.user))].filter(ObjectId.isValid).map(id)}},{projection:{name:1,avatar:1}}).toArray(),um=new Map(us.map(u=>[String(u._id),u]));
  list.forEach(v=>{const u=um.get(v.user);if(u){v.name=u.name;v.avatar=u.avatar||''}});
  return list;
},true);
route('post','/upload-sign',async(q,uid)=>{limit('up'+uid,30);const timestamp=Math.floor(Date.now()/1000);return{timestamp,cloud:E.CLOUDINARY_CLOUD,key:E.CLOUDINARY_KEY,signature:crypto.createHash('sha1').update('timestamp='+timestamp+E.CLOUDINARY_SECRET).digest('hex')}});
route('post','/videos',async(q,uid)=>{
  const url=str(q.body.url,500);if(!url.startsWith(`https://res.cloudinary.com/${E.CLOUDINARY_CLOUD}/`))throw bad('Bidiyo ba daidai ba');
  const u=await C('users').findOne({_id:id(uid)});
  await C('videos').insertOne({user:uid,name:u.name,url,caption:str(q.body.caption),filter:str(q.body.filter,100),kind:q.body.kind=='photo'?'photo':'video',texts:(Array.isArray(q.body.texts)?q.body.texts:[]).slice(0,5).map(t=>({t:str(t.t,40),x:Math.min(90,Math.max(0,+t.x||0)),y:Math.min(90,Math.max(0,+t.y||0))})),likeCount:0,comments:0});return{ok:true};
});
route('post','/like',async(q,uid)=>{
  const vid=str(q.body.id,30);if(!ObjectId.isValid(vid))throw bad('Video not found');
  let liked=true;
  try{await C('likes').insertOne({video:vid,user:uid})}catch(e){if(e.code!==11000)throw e;liked=false;await C('likes').deleteOne({video:vid,user:uid})}
  const v=await C('videos').findOneAndUpdate({_id:id(vid)},{$inc:{likeCount:liked?1:-1}},{returnDocument:'after'});
  if(!v)throw bad('Video not found');
  return{liked,likes:Math.max(0,v.likeCount||0)};
});
route('post','/follow',async(q,uid)=>{
  const t=String(id(q.body.id));if(t===uid)throw bad('That is you');
  limit('fo'+uid,100);const u=await C('users').findOne({_id:id(uid)}),following=!u.following.includes(t);if(following&&u.following.length>=5000)throw bad('Follow limit reached');
  await C('users').updateOne({_id:u._id},following?{$addToSet:{following:t}}:{$pull:{following:t}});if(following)await C('notices').insertOne({to:t,kind:'activity',msg:u.name+' started following you',at:new Date()});return{following};
});
const BAD=/\b(wawa|shege|banza|dan iska|fuck|idiot|stupid|bitch)\b/i;
route('get','/comments',async(q,uid)=>{const b=uid?(await C('users').findOne({_id:id(uid)},{projection:{blocked:1}}))?.blocked||[]:[];return C('comments').find({video:str(q.query.id),uid:{$nin:b}}).sort({_id:-1}).limit(50).toArray()},true);
route('post','/comment',async(q,uid)=>{
  limit('co'+uid,60);const text=str(q.body.text);if(!text)throw bad('Write something');
  if(BAD.test(text))throw bad('Robot: Please keep comments respectful. Comment blocked.');
  const _id=id(q.body.id),u=await C('users').findOne({_id:id(uid)});
  await C('comments').insertOne({video:String(_id),uid,name:u.name,text});await C('videos').updateOne({_id},{$inc:{comments:1}});const ov=await C('videos').findOne({_id},{projection:{user:1}});if(ov&&ov.user!==uid)await C('notices').insertOne({to:ov.user,kind:'activity',msg:u.name+' commented: '+text.slice(0,60),at:new Date()});return{ok:true};
});
route('post','/robot',async q=>{const t=str(q.body.text).toLowerCase();return{reply:/coin/.test(t)?'To buy Coins, tap the coins button at the top right and choose a pack.':/ai/.test(t)?'AI Studio is in the More menu on any video and in your profile menu. You get 3 free uses.':/gift/.test(t)?'Tap the star on the side of a video to send a Gift.':/hello|hi|sannu/.test(t)?'Welcome to AZVAN! How can I help?':'I did not get that. Ask me about Coins, Gifts or AI.'}},true);

route('post','/report',async(q,uid)=>{limit('re'+uid,20);{const v=str(q.body.id,30);await C('reports').updateOne({video:v,by:uid},{$setOnInsert:{at:new Date()}},{upsert:true})}return{ok:true}});
route('post','/delete-account',async(q,uid)=>{
  const u=await C('users').findOne({_id:id(uid)});
  if(!await bcrypt.compare(String(q.body.password||''),u.pass))throw bad('Incorrect password');
  await C('videos').deleteMany({user:uid});await C('items').deleteMany({seller:uid});await C('users').deleteOne({_id:u._id});return{ok:true};
});
route('post','/view',async(q,uid)=>{const v=str(q.body.id,30);if(uid&&ObjectId.isValid(v)){try{await C('views').insertOne({video:v,user:uid,at:new Date()});await C('videos').updateOne({_id:id(v)},{$inc:{views:1}})}catch(e){if(e.code!==11000)throw e}}return{ok:true}},true);
route('post','/profile-edit',async(q,uid)=>{
  const set={},b=q.body;
  if(b.bio!==undefined)set.bio=str(b.bio,80);
  if(b.name){const n=str(b.name,30);if(n.length<2)throw bad('Username must be 2 to 30 characters');set.name=n}
  if(b.phone){const p=str(b.phone,20);if(!/^\+?\d{10,15}$/.test(p))throw bad('Enter a valid phone number');set.phone=p}
  if(b.avatar){const a=str(b.avatar,500);if(!a.startsWith(`https://res.cloudinary.com/${E.CLOUDINARY_CLOUD}/`))throw bad('Invalid photo');set.avatar=a}
  try{await C('users').updateOne({_id:id(uid)},{$set:set})}catch(e){if(e.code===11000)throw bad('That phone number is already in use');throw e}
  return{ok:true};
});
route('post','/save',async(q,uid)=>{const v=str(q.body.id,30);if(!ObjectId.isValid(v))throw bad('Video not found');const u=await C('users').findOne({_id:id(uid)}),saved=!(u.saved||[]).includes(v);await C('users').updateOne({_id:u._id},saved?{$addToSet:{saved:v}}:{$pull:{saved:v}});return{saved}});
route('post','/block',async(q,uid)=>{const t=str(q.body.id,30);if(t===uid||!ObjectId.isValid(t))throw bad('Invalid request');await C('users').updateOne({_id:id(uid)},{$addToSet:{blocked:t},$pull:{following:t}});return{ok:true}});
route('get','/profile',async(q,uid)=>{
  const _id=id(q.query.id),u=await C('users').findOne({_id},{projection:{name:1,bio:1,avatar:1,following:1}});if(!u)throw bad('User not found',404);
  const sid=String(_id),me=uid&&await C('users').findOne({_id:id(uid)},{projection:{following:1}});
  const lk=await C('videos').aggregate([{$match:{user:sid}},{$group:{_id:null,l:{$sum:{$ifNull:['$likeCount',0]}}}}]).toArray();
  return{id:sid,name:u.name,avatar:u.avatar||'',bio:u.bio||'',following:(u.following||[]).length,likes:lk[0]?.l||0,followers:await C('users').countDocuments({following:sid}),isMe:uid===sid,isFollowing:!!me?.following?.includes(sid),posts:await C('videos').find({user:sid,hidden:{$ne:true}},{projection:{url:1,kind:1,filter:1,caption:1,views:1}}).sort({_id:-1}).limit(30).toArray()};
},true);
// GIFT: 70% creator, 30% owner
route('post','/gift',async(q,uid)=>{
  const n=Number(q.body.coins);if(![10,50,100].includes(n))throw bad('Invalid gift');
  const v=await C('videos').findOne({_id:id(q.body.video)});if(!v||v.user===uid)throw bad('You cannot send a gift to this video');
  const share=Math.floor(n*7/10);
  const me=await C('users').findOne({_id:id(uid)});
  await client.withSession(s=>s.withTransaction(async()=>{
    const r=await C('users').updateOne({_id:id(uid),coins:{$gte:n}},{$inc:{coins:-n}},{session:s});
    if(!r.modifiedCount)throw bad('Not enough coins');
    await C('users').updateOne({_id:id(v.user)},{$inc:{earnCoins:share}},{session:s});
    await C('ledger').insertOne({type:'gift',from:uid,fromName:me.name,to:v.user,coins:n,creator:share,owner:n-share,at:new Date()},{session:s});
  }));
  await C('notices').insertOne({to:v.user,kind:'activity',msg:me.name+' sent you a gift of '+n+' coins',at:new Date()});
  return{robot:'Robot: Thank you so much for the Gift! 💜'};
});

route('get','/wallet',async(q,uid)=>{const u=await C('users').findOne({_id:id(uid)});return{rate:COIN_NGN,min:MIN_OUT,coins:u.coins,earnCoins:u.earnCoins,earnNaira:u.earnNaira,withdrawals:await C('withdrawals').find({uid},{projection:{amount:1,type:1,ngn:1,status:1,note:1}}).sort({_id:-1}).limit(10).toArray(),gifts:await C('ledger').find({to:uid},{projection:{fromName:1,coins:1,creator:1}}).sort({_id:-1}).limit(30).toArray()}});

// MODERATION (support admins: role 'support'; super admin: ADMIN_CODE)
const WEAK=['MHHHHHHHHMHHHHHHHH'],BANNED=new Set(),log=(by,action,target)=>C('modlog').insertOne({by,action,target,at:new Date()});
const who=async q=>{if(isAdmin(q))return'super';const t=tok(q);if(t?.sup)return'support-'+t.sup;const uid=userOf(q),u=uid&&await C('users').findOne({_id:id(uid)},{projection:{role:1}});if(u?.role==='support')return uid;throw bad('Not allowed',403)};
const mod=fn=>(q,u,r)=>who(q).then(by=>fn(q,by,r));
route('get','/mod/reports',mod(async()=>{
  const rs=await C('reports').find({status:{$ne:'done'}}).sort({_id:-1}).limit(200).toArray(),cnt={};
  rs.forEach(r=>{const k=r.video||r.item;cnt[k]=(cnt[k]||0)+1});
  const ids=Object.keys(cnt).filter(k=>ObjectId.isValid(k)).map(id),pick=async c=>(await C(c).find({_id:{$in:ids}}).toArray()).map(({likedBy,...x})=>({...x,reports:cnt[x._id]}));
  return{videos:await pick('videos'),items:await pick('items')};
}),true);
route('post','/mod/remove',mod(async(q,by)=>{const k=str(q.body.id,30),c=q.body.item?'items':'videos';await C(c).deleteOne({_id:id(k)});await C('reports').updateMany({$or:[{video:k},{item:k}]},{$set:{status:'done'}});await log(by,'remove-'+c,k);return{ok:true}}),true);
route('post','/mod/dismiss',mod(async(q,by)=>{const k=str(q.body.id,30);await C('reports').updateMany({$or:[{video:k},{item:k}]},{$set:{status:'done'}});await log(by,'dismiss',k);return{ok:true}}),true);
route('post','/mod/warn',mod(async(q,by)=>{const to=str(q.body.user,30),msg=str(q.body.message,200);if(!ObjectId.isValid(to)||!msg)throw bad('Enter a message');await C('notices').insertOne({to,kind:'warning',msg,at:new Date()});await C('users').updateOne({_id:id(to)},{$inc:{warns:1}});await log(by,'warn',to);return{ok:true}}),true);
route('post','/mod/ban',mod(async(q,by)=>{const to=str(q.body.user,30);if(!ObjectId.isValid(to))throw bad('Invalid user');const on=q.body.on!==false;await C('users').updateOne({_id:id(to)},{$set:{banned:on}});await C('videos').updateMany({user:to},{$set:{hidden:on}});on?BANNED.add(to):BANNED.delete(to);await log(by,on?'ban':'unban',to);return{ok:true}}),true);
route('get','/notices',async(q,uid)=>C('notices').find({to:uid}).sort({_id:-1}).limit(20).toArray());
// SUPER ADMIN (ADMIN_CODE yana cikin Railway variables kawai)
const H=s=>crypto.createHash('sha256').update(String(s)).digest(),K=H(E.JWT_SECRET),tries={};
const enc=t=>{const iv=crypto.randomBytes(12),c=crypto.createCipheriv('aes-256-gcm',K,iv),d=Buffer.concat([c.update(t),c.final()]);return Buffer.concat([iv,c.getAuthTag(),d]).toString('base64')};
const dec=b=>{const x=Buffer.from(b,'base64'),d=crypto.createDecipheriv('aes-256-gcm',K,x.subarray(0,12));d.setAuthTag(x.subarray(12,28));return Buffer.concat([d.update(x.subarray(28)),d.final()]).toString()};
const aiKey=async()=>{const s=await C('settings').findOne({_id:'aiKey'});return s?dec(s.v):E.OPENAI_API_KEY};
const isAdmin=q=>{try{return jwt.verify(q.headers['x-admin']||'',E.JWT_SECRET).admin===true}catch{return false}};
const tok=q=>{try{return jwt.verify(q.headers['x-admin']||'',E.JWT_SECRET)}catch{return null}};
const adm=fn=>(q,u,r)=>{if(!isAdmin(q))throw bad('Not allowed',403);return fn(q,u,r)};
route('post','/admin-login',async q=>{
  const t=tries[q.ip]=(tries[q.ip]||[]).filter(x=>Date.now()-x<9e5);
  if(t.length>=5)throw bad('Too many attempts. Wait 15 minutes',429);
  if(!E.ADMIN_CODE||!crypto.timingSafeEqual(H(q.body.code),H(E.ADMIN_CODE))){t.push(Date.now());throw bad('Incorrect code',403)}
  return{token:jwt.sign({admin:true},E.JWT_SECRET,{expiresIn:'2h'})};
},true);
route('post','/support-login',async q=>{
  const t=tries[q.ip]=(tries[q.ip]||[]).filter(x=>Date.now()-x<9e5);
  if(t.length>=5)throw bad('Too many attempts. Wait 15 minutes',429);
  const n=Number(q.body.number),code=SUP[n-1];
  if(!code||!crypto.timingSafeEqual(H(q.body.code),H(code))){t.push(Date.now());throw bad('Incorrect number or code',403)}
  return{token:jwt.sign({sup:n},E.JWT_SECRET,{expiresIn:'8h'})};
},true);
const stat=async(coll,match,by,f)=>{const [r]=await C(coll).aggregate([{$match:match},{$group:{_id:null,n:{$sum:1},sum:{$sum:'$'+f}}}]).toArray();return{count:r?.n||0,total:r?.sum||0,people:(await C(coll).distinct(by,match)).length}};
route('get','/admin-stats',mod(async(q,by)=>{
  const s=await C('settings').findOne({_id:'aiKey'});
  return{super:by==='super',byProvider:await C('payments').aggregate([{$match:{status:'done'}},{$group:{_id:{p:'$provider',c:'$currency'},n:{$sum:1},total:{$sum:'$amount'}}}]).toArray(),weak:by==='super'&&WEAK.includes(E.ADMIN_CODE),users:await C('users').countDocuments(),ai:await stat('payments',{type:'ai',status:'done',currency:{$ne:'USD'}},'uid','amount'),aiUsd:await stat('payments',{type:'ai',status:'done',currency:'USD'},'uid','amount'),coinsUsd:await stat('payments',{type:'coins',status:'done',currency:'USD'},'uid','amount'),market:await stat('orders',{},'buyer','price'),gifts:await stat('ledger',{type:'gift'},'from','coins'),coins:await stat('payments',{type:'coins',status:'done',currency:{$ne:'USD'}},'uid','amount'),aiKey:by==='super'&&s?'...'+dec(s.v).slice(-4):null}
}),true);
route('post','/admin-support',adm(async q=>{const u=await C('users').findOneAndUpdate({$or:[{email:str(q.body.id).toLowerCase()},{phone:str(q.body.id,20)}]},{$set:{role:q.body.on?'support':'user'}});if(!u)throw bad('User not found');await log('super',q.body.on?'add-support':'remove-support',String(u._id));return{ok:true}}),true);
route('get','/admin-providers',adm(async()=>META.map(([id,label,currency])=>({id,label,currency,set:isSet(id),tail:KEYS[id].secret?'...'+String(KEYS[id].secret).slice(-4):null,on:RULES[id]?.on!==false,countries:RULES[id]?.countries||[]}))),true);
route('post','/admin-provider',adm(async q=>{
  const t=tries[q.ip]=(tries[q.ip]||[]).filter(x=>Date.now()-x<9e5);
  if(t.length>=5)throw bad('Too many attempts. Wait 15 minutes',429);
  if(!E.ADMIN_CODE||!crypto.timingSafeEqual(H(q.body.code),H(E.ADMIN_CODE))){t.push(Date.now());throw bad('Incorrect code',403)}
  const pid=str(q.body.id,20),f=CF[pid];if(!f)throw bad('Unknown provider');
  const d=await C('settings').findOne({_id:'providers'}),saved=d?JSON.parse(dec(d.v)):{},rules={...(d?.rules||{})};
  if(q.body.remove)delete saved[pid];else{saved[pid]={...saved[pid]};f.forEach(k=>{const v=str(q.body[k],300);if(v)saved[pid][k]=v});rules[pid]={on:q.body.on!==false,countries:str(q.body.countries,100).toUpperCase().split(/[\s,]+/).filter(x=>/^[A-Z]{2}$/.test(x))}}
  await C('settings').updateOne({_id:'providers'},{$set:{v:enc(JSON.stringify(saved)),rules}},{upsert:true});await C('likes').createIndex({video:1,user:1},{unique:true});await C('views').createIndex({video:1,user:1},{unique:true});await C('views').createIndex({at:1},{expireAfterSeconds:2592000});await loadKeys();
  await log('super','provider-'+(q.body.remove?'remove':'update'),pid);return{ok:true};
}),true);
// WITHDRAWALS: staff pay manually, then mark paid
const COIN_NGN=Number(E.COIN_NGN||10),MIN_OUT=Number(E.MIN_PAYOUT_NGN||5000);
route('post','/withdraw',async(q,uid)=>{
  const type=q.body.type==='sales'?'sales':'coins',n=Number(q.body.amount),field=type==='sales'?'earnNaira':'earnCoins',ngn=type==='sales'?n:n*COIN_NGN,d=str(q.body.details,200);
  if(!(n>0)||(type==='coins'&&!Number.isInteger(n))||ngn<MIN_OUT||d.length<8)throw bad(`Minimum withdrawal is ₦${MIN_OUT}. Enter your bank or PayPal details.`);
  await client.withSession(s=>s.withTransaction(async()=>{
    const r=await C('users').updateOne({_id:id(uid),[field]:{$gte:n}},{$inc:{[field]:-n}},{session:s});
    if(!r.modifiedCount)throw bad('Not enough balance');
    await C('withdrawals').insertOne({uid,type,amount:n,ngn,details:d,status:'pending',at:new Date()},{session:s});
  }));
  return{ok:true};
});
route('get','/admin-withdrawals',adm(async()=>{const l=await C('withdrawals').find({status:'pending'}).sort({_id:1}).limit(50).toArray(),us=await C('users').find({_id:{$in:l.map(x=>id(x.uid))}},{projection:{name:1}}).toArray();return l.map(x=>({...x,user:us.find(u=>String(u._id)===x.uid)}))}),true);
route('post','/admin-withdrawal',adm(async q=>{
  const _id=id(q.body.id),paid=q.body.status==='paid';
  await client.withSession(s=>s.withTransaction(async()=>{
    const w=await C('withdrawals').findOneAndUpdate({_id,status:'pending'},{$set:{status:paid?'paid':'rejected',note:str(q.body.note,200),doneAt:new Date()}},{session:s});
    if(!w)throw bad('Already handled');
    if(!paid)await C('users').updateOne({_id:id(w.uid)},{$inc:{[w.type==='sales'?'earnNaira':'earnCoins']:w.amount}},{session:s});
  }));
  await log('super',paid?'withdraw-paid':'withdraw-reject',String(_id));return{ok:true};
}),true);
route('post','/admin-ai-key',adm(async q=>{const k=str(q.body.key,200);if(k.length<20||/\s/.test(k))throw bad('Invalid key');await C('settings').updateOne({_id:'aiKey'},{$set:{v:enc(k)}},{upsert:true});return{ok:true}}),true);
const WEB=(E.WEB_PAY_COUNTRIES||'').split(',').map(x=>x.trim().toUpperCase()).filter(Boolean);
route('get','/config',async(q,uid)=>({webPay:WEB.includes(str(q.headers['cf-ipcountry'],2).toUpperCase()),providers:providersFor(await countryOf(q,uid)).map(([id,label,currency])=>({id,label,currency})),prices:{100:{NGN:1000,USD:usd(100)},500:{NGN:5000,USD:usd(500)},1000:{NGN:10000,USD:usd(1000)},ai:{NGN:500,USD:aiUsd}}}),true);

// AI: 3 free, then paid
async function ai(type,prompt){
  const paths={caption:'chat/completions',voice:'audio/speech',avatar:'images/generations'};
  const body={caption:{model:E.TEXT_MODEL||'gpt-4o-mini',messages:[{role:'user',content:'Write one short Hausa-English video caption about: '+prompt}]},voice:{model:E.TTS_MODEL||'tts-1',voice:'alloy',input:prompt},avatar:{model:E.IMAGE_MODEL||'gpt-image-1-mini',prompt:'Friendly cartoon avatar, red and black theme: '+prompt,size:'1024x1024'}}[type];
  const r=await fetch('https://api.openai.com/v1/'+paths[type],{method:'POST',headers:{Authorization:'Bearer '+await aiKey(),'Content-Type':'application/json'},body:JSON.stringify(body)});
  if(!r.ok)throw Error('AI '+r.status+' '+await r.text());
  if(type==='voice')return{audio:'data:audio/mpeg;base64,'+Buffer.from(await r.arrayBuffer()).toString('base64')};
  const j=await r.json();return type==='caption'?{text:j.choices[0].message.content}:{image:'data:image/png;base64,'+j.data[0].b64_json};
}
route('post','/use-ai-studio',async(q,uid)=>{
  const type=str(q.body.type),prompt=str(q.body.prompt);
  if(!['caption','voice','avatar'].includes(type)||!prompt)throw bad('Enter a prompt');
  let field;for(const f of ['aiFree','aiPaid'])if((await C('users').updateOne({_id:id(uid),[f]:{$gt:0}},{$inc:{[f]:-1}})).modifiedCount){field=f;break}
  if(!field)throw bad('Pay to continue',402);
  try{const out=await ai(type,prompt),u=await C('users').findOne({_id:id(uid)});return{...out,left:u.aiFree+u.aiPaid}}
  catch(e){await C('users').updateOne({_id:id(uid)},{$inc:{[field]:1}});throw e}
});

// PAYMENTS: Flutterwave (NGN), Stripe cards (USD), PayPal (USD)
const flw=async(path,body)=>(await fetch('https://api.flutterwave.com/v3'+path,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+KEYS.flutterwave.secret,'Content-Type':'application/json'},body:body&&JSON.stringify(body)})).json();
const stripe=async(path,form)=>(await fetch('https://api.stripe.com/v1'+path,{method:form?'POST':'GET',headers:{Authorization:'Bearer '+KEYS.stripe.secret,...(form&&{'Content-Type':'application/x-www-form-urlencoded'})},body:form&&new URLSearchParams(form)})).json();
const PP=()=>KEYS.paypal.env==='live'?'https://api-m.paypal.com':'https://api-m.sandbox.paypal.com';
const ps=async(path,body)=>(await fetch('https://api.paystack.co'+path,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+KEYS.paystack.secret,'Content-Type':'application/json'},body:body&&JSON.stringify(body)})).json();
const paypal=async(path,body)=>{
  const t=await(await fetch(PP()+'/v1/oauth2/token',{method:'POST',headers:{Authorization:'Basic '+Buffer.from(KEYS.paypal.id+':'+KEYS.paypal.secret).toString('base64'),'Content-Type':'application/x-www-form-urlencoded'},body:'grant_type=client_credentials'})).json();
  return(await fetch(PP()+path,{method:'POST',headers:{Authorization:'Bearer '+t.access_token,'Content-Type':'application/json'},body:JSON.stringify(body||{})})).json();
};
const META=[['flutterwave','Flutterwave (₦)','NGN'],['paystack','Paystack (₦)','NGN'],['stripe','Card: Visa / Mastercard ($)','USD'],['paypal','PayPal ($)','USD']];
const KEYS={},RULES={},CF={flutterwave:['secret','hash'],paystack:['secret'],stripe:['secret'],paypal:['id','secret','env']};
const envKeys=()=>({flutterwave:{secret:E.FLW_SECRET_KEY,hash:E.FLW_HASH},paystack:{secret:E.PAYSTACK_SECRET_KEY},stripe:{secret:E.STRIPE_SECRET_KEY},paypal:{id:E.PAYPAL_CLIENT_ID,secret:E.PAYPAL_SECRET,env:E.PAYPAL_ENV||'sandbox'}});
Object.assign(KEYS,envKeys());
async function loadKeys(){const d=await C('settings').findOne({_id:'providers'}),saved=d?JSON.parse(dec(d.v)):{},env=envKeys();for(const p in env)KEYS[p]={...env[p],...(saved[p]||{})};for(const k in RULES)delete RULES[k];Object.assign(RULES,d?.rules||{})}
const isSet=p=>p==='paypal'?!!(KEYS.paypal.id&&KEYS.paypal.secret):!!KEYS[p]?.secret;
const providersFor=country=>META.filter(([id])=>isSet(id)&&RULES[id]?.on!==false&&(!RULES[id]?.countries?.length||RULES[id].countries.includes(country)));
const countryOf=async(q,uid)=>str(q.headers['cf-ipcountry'],2).toUpperCase()||(uid?(await C('users').findOne({_id:id(uid)},{projection:{country:1}}))?.country:'')||'';
const packs=[100,500,1000],usd=n=>+(n/100*Number(E.COIN_USD_PER_100||1)).toFixed(2),aiUsd=Number(E.AI_USD||1);
async function checkout(q,uid,provider,ngn,usdAmt,extra,name){
  const pv=providersFor(await countryOf(q,uid)).find(p=>p[0]===provider);if(!pv)throw bad('Payment method not available');
  const cur=pv[2],amount=cur==='NGN'?ngn:usdAmt;if(!amount)throw bad('This item can only be paid in NGN');
  const u=await C('users').findOne({_id:id(uid)}),_id='az-'+crypto.randomUUID(),ret=`${E.APP_URL}/pay/callback?tx=${_id}`;
  await C('payments').insertOne({_id,uid,amount,currency:cur,provider,status:'pending',at:new Date(),...extra});
  let link,ref;
  if(provider==='flutterwave'){const j=await flw('/payments',{tx_ref:_id,amount,currency:cur,redirect_url:ret,customer:{email:u.email,phonenumber:u.phone,name:u.name}});link=j.data?.link}
  if(provider==='paystack'){const j=await ps('/transaction/initialize',{email:u.email,amount:Math.round(amount*100),currency:'NGN',reference:_id,callback_url:ret});link=j.data?.authorization_url}
  if(provider==='stripe'){const j=await stripe('/checkout/sessions',{mode:'payment',success_url:ret+'&session_id={CHECKOUT_SESSION_ID}',cancel_url:E.APP_URL,client_reference_id:_id,customer_email:u.email,'line_items[0][quantity]':1,'line_items[0][price_data][currency]':'usd','line_items[0][price_data][unit_amount]':Math.round(amount*100),'line_items[0][price_data][product_data][name]':name});link=j.url;ref=j.id}
  if(provider==='paypal'){const j=await paypal('/v2/checkout/orders',{intent:'CAPTURE',purchase_units:[{custom_id:_id,description:name,amount:{currency_code:'USD',value:amount.toFixed(2)}}],payment_source:{paypal:{experience_context:{return_url:ret,cancel_url:E.APP_URL,user_action:'PAY_NOW'}}}});link=j.links?.find(l=>l.rel==='payer-action')?.href;ref=j.id}
  if(!link)throw bad('The payment provider did not respond');
  if(ref)await C('payments').updateOne({_id},{$set:{ref}});
  return{link};
}
route('post','/buy-coins',async(q,uid)=>{
  const n=Number(q.body.coins);if(!packs.includes(n))throw bad('Invalid choice');
  const to=q.body.to?str(q.body.to,30):'';if(to&&(!ObjectId.isValid(to)||!await C('users').findOne({_id:id(to)},{projection:{_id:1}})))throw bad('User not found');
  return checkout(q,uid,str(q.body.provider,20),n*10,usd(n),{type:'coins',coins:n,...(to&&to!==uid?{to}:{})},n+' AZVAN Coins');
});
route('post','/pay-ai',async(q,uid)=>checkout(q,uid,str(q.body.provider,20),500,aiUsd,{type:'ai'},'AZVAN AI Studio (10 uses)'));
route('get','/market',async()=>C('items').find().sort({_id:-1}).limit(50).toArray(),true);
route('post','/market',async(q,uid)=>{
  if(!(await C('users').findOne({_id:id(uid)},{projection:{phone:1}}))?.phone)throw bad('Add your phone number in Edit profile first');
  const title=str(q.body.title,60),desc=str(q.body.desc,500),price=Number(q.body.price),pre=`https://res.cloudinary.com/${E.CLOUDINARY_CLOUD}/`;
  const images=(Array.isArray(q.body.images)?q.body.images:[]).slice(0,3).map(u=>str(u,500)).filter(u=>u.startsWith(pre));
  if(title.length<3||desc.length<20||!images.length||!Number.isInteger(price)||price<100)throw bad('Add a name, an honest description (20+ characters), 1 to 3 photos and a price of ₦100 or more');
  await C('items').insertOne({seller:uid,title,price,desc,images});return{ok:true};
});
route('post','/report-item',async(q,uid)=>{limit('re'+uid,20);{const v=str(q.body.id,30);await C('reports').updateOne({item:v,by:uid},{$setOnInsert:{at:new Date()}},{upsert:true})}return{ok:true}});
route('post','/buy-market',async(q,uid)=>{if(!(await C('users').findOne({_id:id(uid)},{projection:{phone:1}}))?.phone)throw bad('Add your phone number in Edit profile first');const i=await C('items').findOne({_id:id(q.body.id)});if(!i||i.seller===uid)throw bad('You cannot buy this item');return checkout(q,uid,str(q.body.provider,20),i.price,0,{type:'market',seller:i.seller,title:i.title},i.title)});
route('get','/orders',async(q,uid)=>C('orders').find({$or:[{seller:uid},{buyer:uid}]}).sort({_id:-1}).limit(50).toArray());

// Ask the provider if the payment really happened, then credit exactly once
async function confirm(p,q={}){
  if(p.provider==='flutterwave'){
    const j=await flw(q.transaction_id?'/transactions/'+encodeURIComponent(q.transaction_id)+'/verify':'/transactions/verify_by_reference?tx_ref='+encodeURIComponent(p._id)),d=j.data;
    return d?.status==='successful'&&d.tx_ref===p._id?{amount:d.amount,currency:d.currency,ref:String(d.id)}:null;
  }
  if(p.provider==='paystack'){const j=await ps('/transaction/verify/'+encodeURIComponent(p._id)),d=j.data;return d?.status==='success'&&d.reference===p._id?{amount:d.amount/100,currency:d.currency,ref:String(d.id)}:null}
  if(p.provider==='stripe'){
    const j=await stripe('/checkout/sessions/'+encodeURIComponent(p.ref||q.session_id||'x'));
    return j.payment_status==='paid'&&j.client_reference_id===p._id?{amount:j.amount_total/100,currency:String(j.currency).toUpperCase(),ref:j.id}:null;
  }
  if(p.provider==='paypal'&&p.ref){
    const j=await paypal(`/v2/checkout/orders/${encodeURIComponent(p.ref)}/capture`),c=j.purchase_units?.[0]?.payments?.captures?.[0];
    return j.id===p.ref&&j.status==='COMPLETED'&&c?{amount:+c.amount.value,currency:c.amount.currency_code,ref:c.id}:null;
  }
  return null;
}
async function settle(p,q){
  if(p.status==='done')return true;
  const c=await confirm(p,q);
  if(!c||c.currency!==p.currency||c.amount<p.amount)return false;
  return client.withSession(s=>s.withTransaction(async()=>{
    const o={session:s},r=await C('payments').updateOne({_id:p._id,status:'pending'},{$set:{status:'done',txn:c.ref,paidAt:new Date()}},o);
    if(!r.modifiedCount)return true;
    if(p.type==='coins'){await C('users').updateOne({_id:id(p.to||p.uid)},{$inc:{coins:p.coins}},o);if(p.to){const b=await C('users').findOne({_id:id(p.uid)},{projection:{name:1},session:s});await C('notices').insertOne({to:p.to,kind:'activity',msg:(b?.name||'Someone')+' bought you '+p.coins+' coins',at:new Date()},o)}}
    if(p.type==='ai')await C('users').updateOne({_id:id(p.uid)},{$inc:{aiPaid:10}},o);
    if(p.type==='market'){
      const share=Math.floor(p.amount*70)/100,buyer=await C('users').findOne({_id:id(p.uid)},o),seller=await C('users').findOne({_id:id(p.seller)},o);
      await C('users').updateOne({_id:seller._id},{$inc:{earnNaira:share}},o);
      await C('orders').insertOne({buyer:p.uid,seller:p.seller,title:p.title,price:p.amount,sellerShare:share,ownerShare:p.amount-share,buyerPhone:buyer.phone,sellerPhone:seller.phone},o);
    }
    return true;
  }));
}
async function reconcile(uid){
  const list=await C('payments').find({uid,status:'pending',at:{$gt:new Date(Date.now()-864e5)},$or:[{checkedAt:{$exists:false}},{checkedAt:{$lt:new Date(Date.now()-6e4)}}]}).limit(5).toArray();
  for(const p of list){await C('payments').updateOne({_id:p._id},{$set:{checkedAt:new Date()}});try{await settle(p)}catch(e){console.error(e.message)}}
}
route('get','/pay/callback',async(q,uid,r)=>{
  const p=await C('payments').findOne({_id:str(q.query.tx,60)}),ok=p&&await settle(p,{transaction_id:str(q.query.transaction_id,30),session_id:str(q.query.session_id,100)});
  r.send(`<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><body style="background:#121212;color:#fff;text-align:center;font:18px sans-serif;padding-top:30vh">${ok?'Payment successful ✅':'Payment could not be confirmed yet. Reopen the app in a minute.'}<p><a style="color:#FE2C55" href="/">Back to AZVAN</a>`);
},true);
route('post','/flw-webhook',async q=>{if(!KEYS.flutterwave.hash||q.headers['verif-hash']!==KEYS.flutterwave.hash)throw bad('No',401);const p=q.body.data?.tx_ref&&await C('payments').findOne({_id:str(q.body.data.tx_ref,60)});if(p)await settle(p,{transaction_id:String(q.body.data.id)});return{ok:true}},true);

client.connect().then(async()=>{db=client.db('azvan');await C('users').createIndex({email:1},{unique:true});await C('users').createIndex({phone:1},{unique:true,partialFilterExpression:{phone:{$type:'string'}}});for(const [c,k] of [['users',{following:1}],['videos',{user:1,_id:-1}],['comments',{video:1,_id:-1}],['ledger',{to:1,_id:-1}],['orders',{seller:1}],['orders',{buyer:1}],['likes',{user:1,video:1}],['payments',{uid:1,status:1}],['notices',{to:1}],['withdrawals',{uid:1}],['reports',{status:1}]])await C(c).createIndex(k);await loadKeys();if(!META.some(([id])=>isSet(id)))console.warn('No payment provider set yet. Add one in Super Admin.');(await C('users').find({banned:true},{projection:{_id:1}}).toArray()).forEach(u=>BANNED.add(String(u._id)));if(WEAK.includes(E.ADMIN_CODE))console.warn('WARNING: ADMIN_CODE is the placeholder. Change it before launch.');app.listen(E.PORT||3000,()=>console.log('AZVAN running'))});

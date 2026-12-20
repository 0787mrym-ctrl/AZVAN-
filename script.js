const API=''; // Capacitor: saka 'https://SUNANKA.up.railway.app'
const $=s=>document.querySelector(s);
let adminTok=null,token=localStorage.getItem('t'),me=null;
const h=(tag,props={},...kids)=>{const e=Object.assign(document.createElement(tag),props);e.append(...kids);return e};
const svg=(d,fill,n=28)=>{const i=h('i');i.innerHTML=`<svg viewBox="0 0 24 24" width="${n}" height="${n}" fill="${fill?'currentColor':'none'}" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>`;return i};
const P={heart:'M12 21C5 16 2 12.5 2 8.8 2 6.1 4.1 4 6.8 4c1.9 0 3.8 1 5.2 3 1.4-2 3.3-3 5.2-3C19.9 4 22 6.1 22 8.8 22 12.5 19 16 12 21z',chat:'M4 4h16v12H9l-5 4z',mark:'M6 3h12v18l-6-4-6 4z',share:'M14 4l8 8-8 8v-5c-7 0-10 2-12 6 1-7 5-11 12-12z',flip:'M20 12a8 8 0 11-3-6.2M20 4v5h-5',flash:'M13 2L4 14h7l-1 8 9-12h-7z',timer:'M12 3a9 9 0 100 18 9 9 0 000-18zM12 7v5l3 2',fx:'M12 3l2 5 5 2-5 2-2 5-2-5-5-2 5-2z',down:'M6 9l6 6 6-6'};
const fmt=n=>n>=1e6?(n/1e6).toFixed(1)+'M':n>=1e3?(n/1e3).toFixed(1)+'K':String(n||0);
const coin=()=>h('i',{className:'coin',textContent:'A'});
const tile=(icon,top,low,fn)=>{const b=btn('',fn,'tile');b.append(h('span',{textContent:icon}),h('b',{},coin(),' '+top),h('small',{textContent:low}));if(!icon)b.firstChild.remove();return b};
const toast=m=>{const t=$('#toast');t.textContent=m;t.className='show';setTimeout(()=>t.className='',2500)};
async function api(path,data){
  const r=await fetch(API+path,{method:data?'POST':'GET',headers:{'Content-Type':'application/json',...(token&&{Authorization:'Bearer '+token}),...(adminTok&&{'x-admin':adminTok})},body:data&&JSON.stringify(data)});
  const j=await r.json().catch(()=>({}));
  if(r.status==401)auth();
  if(!r.ok){toast(j.error||'Something went wrong. Please try again.');throw Error(j.error)}
  return j;
}
const btn=(text,fn,cls='w')=>h('button',{textContent:text,className:cls,onclick:async()=>{try{await fn()}catch(e){console.log(e)}}});
const input=(ph,type='text')=>h('input',{placeholder:ph,type});
function sheet(title,...els){$('#sheet').className='';$('#body').replaceChildren(...(title?[h('h3',{textContent:title})]:[]),...els);$('#sheet').hidden=false}
$('#close').onclick=()=>$('#sheet').hidden=true;
async function refresh(){if(!token)return;me=await api('/me');$('#coins').replaceChildren(coin(),' '+me.coins)}
const pay=async(path,data)=>{location.href=(await api(path,data)).link};

function auth(){
  const e=input('Email or phone'),w=input('Password (8+ characters)','password'),tc=h('input',{type:'checkbox'});
  const go=path=>async()=>{
    if(path=='/signup'&&!tc.checked)return toast('Please accept the Terms');
    const j=await api(path,{email:e.value,password:w.value,terms:tc.checked,country:(navigator.language||'').split('-')[1]||''});
    localStorage.setItem('t',token=j.token);await refresh();$('#sheet').hidden=true;load();
    if(j.isNew)editProfile({id:me._id,name:me.name,bio:'',avatar:''});
  };
  sheet('Log in or sign up',e,w,h('label',{className:'tc'},tc,' I agree to the ',h('a',{textContent:'Terms',onclick:showTerms})),btn('Sign up',go('/signup')),btn('Log in',go('/login')),btn('Staff login',staffLogin,''));
}
const watch=new IntersectionObserver(es=>es.forEach(x=>{const v=x.target;if(!x.isIntersecting)return v.pause?.();v.play?.()?.catch(()=>{});const k=v.parentNode.dataset.id;if(k&&!v.dataset.seen){v.dataset.seen=1;fetch(API+'/view',{method:'POST',headers:{'Content-Type':'application/json',...(token&&{Authorization:'Bearer '+token})},body:JSON.stringify({id:k})}).catch(()=>{})}const c=v.parentNode,nx=c.nextElementSibling,nv=nx&&nx.querySelector('video');if(nv)nv.preload='auto';if(nx);else more(c.dataset.id).catch(console.log)}),{threshold:.6});
let query='',busy=false;
async function more(before){if(busy)return;busy=true;try{$('#feed').append(...(await api('/videos?before='+before+query)).map(card))}finally{busy=false}}
async function load(q='',following=false){
  $('#following').className=following?'on':'';$('#foryou').className=following?'':'on';
  query='&q='+encodeURIComponent(q)+(following?'&following=1':'');
  const home=!q&&!following;let shown=null;
  const paint=list=>{watch.disconnect();$('#feed').replaceChildren(...list.map(card));const f=$('#feed').querySelector('video');if(f)f.preload='auto';if(!list.length)$('#feed').append(h('p',{textContent:'No videos yet. Tap + to post the first one.',style:'padding:40vh 30px;text-align:center'}))};
  if(home)try{const c=JSON.parse(localStorage.getItem('feed1'));if(c?.length){paint(c);shown=c[0]._id}}catch{}
  let list;try{list=await api('/videos?'+query)}catch(e){if(shown)return;throw e}
  if(home)try{localStorage.setItem('feed1',JSON.stringify(list))}catch{}
  if(!shown||list[0]?._id!==shown)paint(list);
}
function card(x){
  const photo=x.kind=='photo',v=photo?h('img',{src:x.url,loading:'lazy'}):h('video',{src:x.url,loop:true,muted:true,playsInline:true,preload:'none'});
  if(!photo&&x.url.includes('res.cloudinary.com')){v.poster=x.url.replace('/upload/','/upload/so_0,w_480,q_auto/').replace(/\.\w+$/,'.jpg');v.src=x.url.replace('/upload/','/upload/f_auto,'+(localStorage.getItem('ds')?'q_auto:low,w_480':'q_auto,w_720')+'/')}
  v.style.filter=x.filter||'';
  let tap=0;const heart=()=>{const s=h('div',{className:'gift',textContent:'♥'});s.style.color='#FE2C55';el.append(s);setTimeout(()=>s.remove(),900)};
  v.onclick=()=>{const n=Date.now();if(n-tap<300){tap=0;clearTimeout(v._t);if(!like.classList.contains('on'))like.click();heart();return}tap=n;v._t=setTimeout(()=>{if(!photo){if(v.muted)v.muted=false;else v.paused?v.play():v.pause()}},300)};
  watch.observe(v);const bar=h('i');if(!photo)v.ontimeupdate=()=>{bar.style.width=(v.currentTime/(v.duration||1)*100)+'%'};
  const side=(icon,label,fn)=>{const b=btn('',()=>fn(b),'');b.append(icon.startsWith('M')?svg(icon,true,30):h('i',{textContent:icon}),h('span',{textContent:label}));return b};
  const like=side(P.heart,x.likes,async b=>{const j=await api('/like',{id:x._id});b.classList.toggle('on',j.liked);b.lastChild.textContent=j.likes});
  if(x.liked)like.className='on';
  const sv=side(P.mark,x.saved?'Saved':'Save',async b=>{const j=await api('/save',{id:x._id});b.classList.toggle('on',j.saved);b.lastChild.textContent=j.saved?'Saved':'Save'});if(x.saved)sv.className='on';
  const el=h('div',{className:'v'},v,...(x.texts||[]).map(t=>h('div',{className:'ov',textContent:t.t,style:`left:${t.x}%;top:${t.y}%`})),
    h('div',{className:'side'},h('div',{className:'av',onclick:()=>profile(x.user)},x.avatar?h('img',{src:x.avatar.replace('/upload/','/upload/w_96,h_96,c_fill,q_auto/')}):(x.name||'?')[0].toUpperCase(),h('button',{textContent:'+',onclick:async e=>{e.stopPropagation();toast((await api('/follow',{id:x.user})).following?'Following':'Unfollowed')}})),like,side(P.chat,x.comments,()=>comments(x)),sv,
      side(P.share,'Share',async()=>{const url=location.origin+'/?v='+x._id;navigator.share?await navigator.share({url}):(await navigator.clipboard.writeText(url),toast('Link copied'))}),
      side('★','Gift',()=>gift(x)),side('⋯','More',()=>moreMenu(x))),
    h('div',{className:'info'},h('b',{textContent:'@'+x.name}),h('p',{},...String(x.caption||'').split(/(#\w+)/).map(t=>t[0]=='#'?h('a',{textContent:t,className:'tag',onclick:()=>load(t)}):t))),h('div',{className:'bar'},bar));
  el.dataset.id=x._id;return el;
}
async function comments(x){
  const list=await api('/comments?id='+x._id),t=input('Add a comment...');
  sheet('Comments',...list.map(c=>h('p',{textContent:c.name+': '+c.text})),t,btn('🚩 Report video',async()=>{await api('/report',{id:x._id});toast('Report received. Thank you')}),btn('Send',async()=>{await api('/comment',{id:x._id,text:t.value});comments(x)}));
}
function gift(x){
  sheet('Send a gift to @'+x.name,h('div',{className:'grid'},...[['🌹',10,'Rose'],['👑',50,'Crown'],['🚀',100,'Rocket']].map(([i,n,t])=>tile(i,n,t,async()=>{const j=await api('/gift',{video:x._id,coins:n});const s=h('div',{className:'gift',textContent:i});document.body.append(s);setTimeout(()=>s.remove(),1500);$('#sheet').hidden=true;toast(j.robot);refresh()}))),btn('Buy Coins',coins));
}
function withdraw(w){
  const t=h('select',{},new Option('Gift earnings (coins)','coins'),new Option('Marketplace sales (₦)','sales')),a=input('Amount','number'),d=h('textarea',{placeholder:'Bank name, account number, account name (or PayPal email)'});
  sheet('Withdraw',h('p',{textContent:`1 coin = ₦${w.rate}. Minimum ₦${w.min}. Requests are reviewed by AZVAN staff.`}),t,a,d,btn('Request withdrawal',async()=>{await api('/withdraw',{type:t.value,amount:+a.value,details:d.value});toast('Request sent');wallet()}));
}
const PF={flutterwave:[['secret','Secret key'],['hash','Webhook hash']],paystack:[['secret','Secret key']],stripe:[['secret','Secret key']],paypal:[['id','Client ID'],['secret','Secret'],['env','Mode: sandbox or live']]};
async function providers(){
  const l=await api('/admin-providers');
  sheet('Payment providers',...l.map(p=>h('div',{className:'card'},h('b',{textContent:p.label}),h('p',{textContent:(p.set?'Key set '+(p.tail||''):'Not set')+' | '+(p.on?'On':'Off')+' | Countries: '+(p.countries.join(', ')||'everywhere')}),btn('Edit',()=>editProvider(p),''))));
}
function editProvider(p){
  const f=PF[p.id].map(([k,t])=>[k,input(t,k=='env'?'text':'password')]),c=input('Countries, e.g. NG,GH,US (empty = everywhere)'),code=input('Your super admin code','password'),on=h('input',{type:'checkbox',checked:p.on});c.value=p.countries.join(',');
  const send=extra=>async()=>{await api('/admin-provider',{id:p.id,code:code.value,countries:c.value,on:on.checked,...Object.fromEntries(f.map(([k,i])=>[k,i.value])),...extra});toast('Saved');providers()};
  sheet(p.label,h('p',{textContent:'Leave a field empty to keep its current value.'}),...f.map(x=>x[1]),c,h('label',{className:'tc'},on,' Enabled'),code,btn('Save',send({})),btn('Remove saved key',send({remove:true})));
}
async function withdrawals(){
  const l=await api('/admin-withdrawals'),act=(w,status)=>async()=>{await api('/admin-withdrawal',{id:w._id,status});withdrawals()};
  sheet('Withdrawal requests',...(l.length?l.map(w=>h('div',{className:'card'},h('p',{textContent:`${w.user?.name||'?'} | ${w.type} | ₦${w.ngn} | ${w.details}`}),btn('Mark paid',act(w,'paid'),''),btn('Reject and refund',act(w,'rejected'),''))):[h('p',{textContent:'No pending requests.'})]));
}
async function wallet(){
  const w=await api('/wallet');
  sheet('Wallet',h('p',{className:'big'},coin(),' '+w.coins),btn('Buy Coins',coins),btn('Withdraw earnings',()=>withdraw(w)),h('p',{textContent:`Earned: ${w.earnCoins} coins from gifts, ₦${w.earnNaira} from sales`}),...(w.withdrawals.length?[h('h3',{textContent:'Withdrawals'}),...w.withdrawals.map(x=>h('p',{textContent:`₦${x.ngn} | ${x.status}${x.note?' | '+x.note:''}`}))]:[]),h('h3',{textContent:'Gifts you received'}),
    ...(w.gifts.length?w.gifts.map(g=>h('div',{className:'card'},h('b',{textContent:'@'+g.fromName}),` sent you a gift of ${g.coins} coins. You earned ${g.creator}.`)):[h('p',{textContent:'No gifts yet.'})]));
}
const FILTERS=[['Normal',''],['Vivid','saturate(1.6) contrast(1.1)'],['Warm','sepia(.35) saturate(1.4) hue-rotate(-10deg)'],['Cool','saturate(1.2) hue-rotate(15deg) brightness(1.05)'],['Vintage','sepia(.6) contrast(.9) brightness(1.05)'],['Fade','contrast(.85) brightness(1.15) saturate(.8)'],['B&W','grayscale(1)'],['Noir','grayscale(1) contrast(1.4)']];
let C={};
const strip=pick=>{const d=h('div',{className:'strip'});FILTERS.forEach(([n,f])=>d.append(h('button',{textContent:n,className:C.filter===f?'on':'',onclick:e=>{C.filter=f;pick(f);[...d.children].forEach(b=>b.className='');e.target.className='on'}})));return d};
const stopCam=()=>C.stream&&C.stream.getTracks().forEach(t=>t.stop());
const closeCam=()=>{stopCam();clearInterval(C.t);C.el&&C.el.remove()};
async function startCam(){
  stopCam();
  try{C.stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:C.facing,width:{ideal:720},height:{ideal:1280}},audio:true});C.v.srcObject=C.stream}
  catch{toast('Camera unavailable. Use Gallery instead.');if(C.v&&!C.v.previousSibling?.className?.includes('nocam'))C.v.before(h('div',{className:'nocam',textContent:'Camera preview. The live camera opens on your phone in the real app.'}))}
  C.v.style.transform=C.facing=='user'?'scaleX(-1)':'';
}
const cd=(n,cb)=>{if(!n)return cb();const o=h('div',{className:'cd',textContent:n});C.el.append(o);const t=setInterval(()=>{if(--n>0)o.textContent=n;else{clearInterval(t);o.remove();cb()}},1000)};
function record(){C.rec?.state=='recording'?doRecord():cd(C.delay,doRecord)}
function camera(){
  closeCam();C={facing:'user',mode:15,filter:'',delay:0};
  const v=C.v=h('video',{className:'camv',muted:true,playsInline:true,autoplay:true}),el=C.el=h('div',{id:'cam'}),ic=(d,fn)=>{const b=h('button',{onclick:fn});b.append(svg(d));return b};
  const ring=C.ring=h('div',{className:'rec'});ring.innerHTML='<svg viewBox="0 0 76 76"><circle cx="38" cy="38" r="34" fill="none" stroke="#fff" stroke-width="3"/><circle id="rg" cx="38" cy="38" r="34" fill="none" stroke="#FE2C55" stroke-width="4" stroke-dasharray="213.6" stroke-dashoffset="213.6" transform="rotate(-90 38 38)"/></svg><i class="dot"></i>';
  ring.onclick=record;
  const g=h('input',{type:'file',accept:'video/*,image/*',hidden:true,onchange:()=>{const f=g.files[0];f&&review(f,f.type.startsWith('image')?'photo':'video')}});
  const chips=h('div',{className:'strip dur'},...[['15s',15],['60s',60],['3m',180],['PHOTO','photo']].map(([t,m],i)=>h('button',{textContent:t,className:i?'':'on',onclick:e=>{C.mode=m;[...chips.children].forEach(b=>b.className='');e.target.className='on'}})));
  const fx=strip(f=>v.style.filter=f);fx.classList.add('fx');
  const col=h('div',{className:'cam-side'},
    ic(P.flip,()=>{if(C.rec?.state!='recording'){C.facing=C.facing=='user'?'environment':'user';startCam()}}),
    ic(P.flash,()=>{const t=C.stream?.getVideoTracks()[0];C.torch=!C.torch;t?.applyConstraints({advanced:[{torch:C.torch}]}).catch(()=>toast('Flash is not available on this camera'))}),
    ic(P.timer,()=>{C.delay=C.delay==0?3:C.delay==3?10:0;toast('Timer: '+(C.delay?C.delay+'s':'off'))}),
    ic(P.fx,()=>fx.style.display=fx.style.display=='none'?'':'none'),
    ic(P.down,()=>sheet('More',btn('AI Studio',studio),btn('Marketplace',market))));
  const snd=h('input',{type:'file',accept:'audio/*',hidden:true,onchange:()=>{const f=snd.files[0];if(f){C.sound=f;pill.textContent='♪ '+f.name.slice(0,16)}}}),pill=h('button',{className:'pill',textContent:'♪ Add sound',onclick:()=>snd.click()});
  const stage=h('div',{className:'stage'},v,h('div',{className:'cam-top'},h('button',{className:'x',textContent:'✕',onclick:closeCam}),pill,snd),col,h('div',{className:'cam-bot'},chips,h('div',{className:'ctl'},h('span',{style:'flex:1'}),ring,fx)));
  el.append(stage,h('div',{className:'cam-bar'},h('button',{textContent:'🖼',onclick:()=>g.click()}),h('b',{textContent:'CAMERA'}),h('span',{style:'width:44px'}),g));
  document.body.append(el);startCam();
}
function doRecord(){
  if(C.mode=='photo'){const cv=h('canvas');cv.width=C.v.videoWidth;cv.height=C.v.videoHeight;if(!cv.width)return toast('Camera not ready');cv.getContext('2d').drawImage(C.v,0,0);return cv.toBlob(b=>review(b,'photo'),'image/jpeg',.85)}
  if(C.rec?.state=='recording')return C.rec.stop();
  if(!C.stream)return toast('Camera unavailable');
  const mime=['video/webm;codecs=vp9,opus','video/webm','video/mp4'].find(m=>MediaRecorder.isTypeSupported(m)),ch=[];
  let rs=C.stream;
  if(C.sound)try{C.ac=C.ac||new AudioContext();const dest=C.ac.createMediaStreamDestination(),au=C.au=new Audio(URL.createObjectURL(C.sound)),src=C.ac.createMediaElementSource(au);src.connect(dest);src.connect(C.ac.destination);rs=new MediaStream([...C.stream.getVideoTracks(),...dest.stream.getAudioTracks()]);au.play()}catch{toast('Could not use that sound')}
  C.rec=new MediaRecorder(rs,{mimeType:mime,videoBitsPerSecond:2e6});
  C.rec.ondataavailable=e=>ch.push(e.data);
  C.rec.onstop=()=>{clearInterval(C.t);if(C.au)C.au.pause();C.ring.className='rec';review(new Blob(ch,{type:C.rec.mimeType}),'video')};
  C.rec.start();C.ring.className='rec on';const t0=Date.now(),rg=$('#rg');
  C.t=setInterval(()=>{const p=(Date.now()-t0)/1000/C.mode;rg.style.strokeDashoffset=213.6*(1-Math.min(p,1));if(p>=1)C.rec.stop()},100);
}
function review(blob,kind){
  stopCam();clearInterval(C.t);const url=URL.createObjectURL(blob);
  const m=kind=='photo'?h('img',{src:url,className:'camv'}):h('video',{src:url,className:'camv',loop:true,autoplay:true,muted:true,playsInline:true});
  m.style.filter=C.filter;m.onclick=()=>m.paused?m.play():m.pause();
  const cap=h('textarea',{placeholder:'Caption...'});C.texts=[];const ov=h('div',{className:'camv',style:'pointer-events:none'});
  const addText=()=>{const t=input('Text...');sheet('Text on video',t,btn('Add',()=>{if(!t.value.trim())return;const o={t:t.value.slice(0,40),x:20,y:40},d=h('div',{className:'ov drag',textContent:o.t});d.style.left='20%';d.style.top='40%';d.onpointerdown=e=>d.setPointerCapture(e.pointerId);d.onpointermove=e=>{if(!e.buttons)return;o.x=Math.min(90,Math.max(0,e.clientX/innerWidth*100-10));o.y=Math.min(90,Math.max(0,e.clientY/innerHeight*100-3));d.style.left=o.x+'%';d.style.top=o.y+'%'};C.texts.push({o,d});ov.append(d);$('#sheet').hidden=true}))};
  const side2=h('div',{className:'cam-side'},h('button',{textContent:'Aa',onclick:addText}),h('button',{textContent:'↶',onclick:()=>{const l=C.texts.pop();l&&l.d.remove()}}));
  C.el.replaceChildren(m,ov,side2,h('div',{className:'cam-bot rv'},strip(f=>m.style.filter=f),cap,
    btn('✨ AI Caption',async()=>{const j=await api('/use-ai-studio',{type:'caption',prompt:cap.value||'bidiyo na'});cap.value=j.text;toast('You have '+j.left+' left');refresh()}),
    h('div',{className:'ctl'},btn('Retake',camera,''),btn('Post',async()=>{
      toast('Uploading...');
      const s=await api('/upload-sign',{}),d=new FormData();
      d.append('file',blob);d.append('api_key',s.key);d.append('timestamp',s.timestamp);d.append('signature',s.signature);
      const r=await(await fetch(`https://api.cloudinary.com/v1_1/${s.cloud}/${kind=='photo'?'image':'video'}/upload`,{method:'POST',body:d})).json();
      if(!r.secure_url)return toast('Upload failed');
      await api('/videos',{url:r.secure_url,caption:cap.value,filter:C.filter,kind,texts:C.texts.map(x=>x.o)});closeCam();load();toast('Posted ✅')},''))));
}
async function studio(){
  await refresh();
  const left=me.aiFree+me.aiPaid,t=h('textarea',{placeholder:'What do you want?'}),out=h('div');
  const run=type=>btn('AI '+type,async()=>{
    const j=await api('/use-ai-studio',{type:type.toLowerCase(),prompt:t.value});
    out.replaceChildren(j.text?h('p',{textContent:j.text}):j.audio?h('audio',{controls:true,src:j.audio}):h('img',{src:j.image,style:'width:100%'}));
    info.textContent=`You have ${j.left} ${me.aiFree?'free':'uses'} left`;await refresh();
  });
  const info=h('p',{textContent:left?`You have ${left} ${me.aiFree?'free':'uses'} left`:'Pay to continue'});
  sheet('AI Studio',info,t,run('Caption'),run('Voice'),run('Avatar'),btn('Subscribe: 10 uses',async()=>{if(!await webPay())return toast('Buying AI through the store is coming soon');const c=await api('/config');choose(c,{path:'/pay-ai',data:{},price:c.prices.ai})}),out);
}
async function market(){
  const items=await api('/market'),t=input('Product name'),p=input('Price ₦','number'),d=h('textarea',{placeholder:'Describe the item honestly (at least 20 characters)'}),f=h('input',{type:'file',accept:'image/*',multiple:true});
  sheet('Marketplace',...items.map(i=>h('div',{className:'card'},h('div',{className:'imgs'},...(i.images||[]).map(u=>h('img',{src:u.replace('/upload/','/upload/w_480,q_auto/'),loading:'lazy'}))),h('b',{textContent:i.title+' — ₦'+i.price}),h('p',{textContent:i.desc}),btn('Buy',async()=>{const c=await api('/config');choose({providers:c.providers.filter(p=>p.currency=='NGN')},{path:'/buy-market',data:{id:i._id},price:{NGN:i.price}})}),btn('Report',async()=>{await api('/report-item',{id:i._id});toast('Report received')},''))),
    h('h3',{textContent:'Sell an item'}),h('p',{textContent:'Add 1 to 3 real photos. Buyers should receive exactly what your photos and description show.'}),f,t,p,d,
    btn('List item',async()=>{
      const files=[...f.files].slice(0,3);if(!files.length)return toast('Add at least one photo');
      toast('Uploading...');const urls=[];
      for(const file of files){const s=await api('/upload-sign',{}),fd=new FormData();fd.append('file',file);fd.append('api_key',s.key);fd.append('timestamp',s.timestamp);fd.append('signature',s.signature);
        const r=await(await fetch(`https://api.cloudinary.com/v1_1/${s.cloud}/image/upload`,{method:'POST',body:fd})).json();if(!r.secure_url)return toast('Upload failed');urls.push(r.secure_url)}
      await api('/market',{title:t.value,price:+p.value,desc:d.value,images:urls});market()}));
}
const thumb=x=>{const c=x.url.includes('res.cloudinary.com'),p=x.kind=='photo',e=c||p?h('img',{src:p?x.url.replace('/upload/','/upload/w_240,q_auto/'):x.url.replace('/upload/','/upload/so_0,w_240,q_auto/').replace(/\.\w+$/,'.jpg'),loading:'lazy'}):h('video',{src:x.url+'#t=0.1',preload:'metadata',muted:true});e.style.filter=x.filter||'';e.onclick=()=>{$('#sheet').hidden=true;load(x._id)};return h('div',{className:'th'},e,h('small',{textContent:'▷ '+fmt(x.views)}))};
function editProfile(p){
  const n=input('Username (2 to 30 characters)'),i=h('textarea',{placeholder:'Bio (max 80 characters)'}),ph=input('Phone (needed for the marketplace)','tel'),f=h('input',{type:'file',accept:'image/*'});
  n.value=p.name||'';i.value=p.bio||'';ph.value=(me&&me.phone)||'';
  sheet('Edit profile',h('p',{textContent:'Profile photo'}),f,n,i,ph,btn('Save',async()=>{
    let avatar;
    if(f.files[0]){toast('Uploading...');const s=await api('/upload-sign',{}),fd=new FormData();fd.append('file',f.files[0]);fd.append('api_key',s.key);fd.append('timestamp',s.timestamp);fd.append('signature',s.signature);const r=await(await fetch(`https://api.cloudinary.com/v1_1/${s.cloud}/image/upload`,{method:'POST',body:fd})).json();if(!r.secure_url)return toast('Upload failed');avatar=r.secure_url}
    await api('/profile-edit',{name:n.value,bio:i.value,phone:ph.value,avatar});await refresh();profile(p.id)}));
}
async function profile(id){
  const p=await api('/profile?id='+id),grid=h('div',{className:'grid3'},...p.posts.map(thumb));
  sheet('',h('div',{className:'ph'},p.isMe?btn('≡',ownMore,'ham'):'',h('div',{className:'bigav'},p.avatar?h('img',{src:p.avatar.replace('/upload/','/upload/w_200,h_200,c_fill,q_auto/')}):p.name[0].toUpperCase()),h('h3',{textContent:'@'+p.name}),
    h('div',{className:'cnt'},...[[p.following,'Following'],[p.followers,'Followers'],[p.likes,'Likes']].map(([n,t])=>h('div',{},h('b',{textContent:fmt(n)}),h('small',{textContent:t})))),
    h('p',{textContent:p.bio||''}),
    p.isMe?h('div',{className:'row'},btn('Edit profile',()=>editProfile(p),''),btn('Wallet',wallet,'')):h('div',{className:'row'},btn(p.isFollowing?'Following':'Follow',async()=>{await api('/follow',{id:p.id});profile(id)},''),btn('🎁 Buy coins for @'+p.name,()=>coins(p.id),''))),
    p.isMe?h('div',{className:'tabs'},btn('▦ Posts',()=>grid.replaceChildren(...p.posts.map(thumb)),''),btn('🔖 Saved',async()=>grid.replaceChildren(...(await api('/videos?saved=1')).map(thumb)),'')):'',
    grid,...(p.posts.length?[]:[h('p',{className:'empty',textContent:'No posts yet.'})]));
  $('#sheet').className='tall';
}
const moreMenu=x=>sheet('More',btn('Marketplace',market),btn('AI Studio',studio),btn('🚩 Report video',async()=>{await api('/report',{id:x._id});toast('Report received. Thank you')}),btn('🚫 Block @'+x.name,async()=>{await api('/block',{id:x.user});$('#sheet').hidden=true;toast('Blocked @'+x.name);load()}));
const TERMS='AZVAN Terms: Do not post sexual content, anything that harms children, violence, hate, scams, or work you do not own. You are responsible for what you post and for how you use AI-generated content. We remove reported content and may close accounts. Paid Coins and AI purchases are not refundable unless the law requires it.';
const showTerms=()=>sheet('Terms',h('p',{textContent:TERMS}),btn('Back',auth));
const ownMore=()=>sheet('More',...(me.role=='support'?[btn('Support panel',modPanel)]:[]),btn('Wallet',wallet),btn(localStorage.getItem('ds')?'Data saver: On':'Data saver: Off',()=>{localStorage.getItem('ds')?localStorage.removeItem('ds'):localStorage.setItem('ds','1');toast('Data saver '+(localStorage.getItem('ds')?'on':'off')+'. Reload the feed.');ownMore()}),btn('Marketplace',market),btn('AI Studio',studio),btn('Orders',async()=>{const o=await api('/orders');sheet('Orders',...o.map(x=>h('p',{textContent:`${x.title} ₦${x.price} | buyer: ${x.buyerPhone} | seller: ${x.sellerPhone}`})))}),btn('Terms',showTerms),btn('⚙',admin,'w'),btn('Delete Account',()=>{const p=input('Your password','password');sheet('Delete Account',h('p',{textContent:'Your account, videos and marketplace items will be deleted. This cannot be undone.'}),p,btn('Delete my account',async()=>{await api('/delete-account',{password:p.value});localStorage.clear();location.reload()}))}),btn('Logout',()=>{localStorage.clear();location.reload()}));
const webPay=async()=>{if(!window.Capacitor)return true;try{return(await api('/config')).webPay}catch{return false}};
const choose=(c,o)=>sheet('Pay with',...c.providers.map(p=>btn(`${p.label}: ${p.currency=='NGN'?'₦':'$'}${o.price[p.currency]}`,()=>pay(o.path,{...o.data,provider:p.id}))));
async function coins(to){
  if(!await webPay())return sheet('Buy Coins',h('p',{textContent:'Buying Coins in the app is coming soon through Google Play and the App Store. It is not available in your country yet.'}));
  const c=await api('/config');
  sheet('Buy Coins',h('div',{className:'grid'},...[100,500,1000].map(n=>tile('',n,'₦'+c.prices[n].NGN+' / $'+c.prices[n].USD,()=>choose(c,{path:'/buy-coins',data:{coins:n,to:typeof to=='string'?to:undefined},price:c.prices[n]})))));
}
async function admin(){
  const c=input('Super admin code','password');
  sheet('Super Admin',c,btn('Enter',async()=>{adminTok=(await api('/admin-login',{code:c.value})).token;stats()}));
}
async function modPanel(){
  const r=await api('/mod/reports'),card=(x,item)=>{
    const m=item?h('img',{src:(x.images||[])[0]||'',style:'width:100%;max-height:200px;object-fit:contain'}):x.kind=='photo'?h('img',{src:x.url,style:'width:100%;max-height:240px;object-fit:contain'}):h('video',{src:x.url,controls:true,muted:true,playsInline:true,preload:'metadata',style:'width:100%;max-height:240px'});
    const owner=item?x.seller:x.user;
    return h('div',{className:'card'},m,h('p',{textContent:`${x.reports} report(s) | ${item?x.title+': '+x.desc:'@'+x.name+': '+x.caption}`}),
      btn('Remove',async()=>{await api('/mod/remove',{id:x._id,item});modPanel()},''),
      btn('Warn',()=>{const t=input('Warning message');sheet('Warn user',t,btn('Send',async()=>{await api('/mod/warn',{user:owner,message:t.value});toast('Warning sent');modPanel()}))},''),
      btn('Suspend',async()=>{await api('/mod/ban',{user:owner,on:true});toast('User suspended');modPanel()},''),
      btn('Dismiss',async()=>{await api('/mod/dismiss',{id:x._id});modPanel()},''));
  };
  sheet('Support panel',...(r.videos.length+r.items.length?[...r.videos.map(x=>card(x,false)),...r.items.map(x=>card(x,true))]:[h('p',{textContent:'No open reports.'})]));
}
function staffLogin(){
  const n=h('select',{},...[1,2,3,4,5,6].map(i=>new Option('Support '+i,i))),c=input('Your code','password');
  sheet('Staff login',n,c,btn('Enter',async()=>{adminTok=(await api('/support-login',{number:+n.value,code:c.value})).token;stats()}));
}
async function stats(){
  const s=await api('/admin-stats'),row=(n,x)=>h('p',{textContent:`${n}: ${x.people} people, ${x.count} times, total ${x.total}`}),k=input('Enter AI API key','password'),sup=input('User email or phone'),setRole=on=>async()=>{await api('/admin-support',{id:sup.value,on});toast(on?'Support admin added':'Support admin removed')};
  sheet(s.super?'Super Admin':'Support',...(s.weak?[h('p',{textContent:'⚠ The default admin code is in use. Change ADMIN_CODE now.',style:'color:#FE2C55'})]:[]),
    h('p',{textContent:'Registered users: '+s.users}),row('AI Studio (₦)',s.ai),row('Marketplace (₦)',s.market),row('Gifts sent (coins)',s.gifts),row('Coin purchases (₦)',s.coins),row('Coin purchases ($)',s.coinsUsd),row('AI Studio ($)',s.aiUsd),...(s.byProvider||[]).map(b=>h('p',{textContent:`Paid via ${b._id.p||'?'} (${b._id.c}): ${b.n} payments, total ${b.total}`})),
    btn('Open support panel',modPanel),
    ...(s.super?[btn('Payment providers',providers),btn('Withdrawal requests',withdrawals),h('p',{textContent:'AI key: '+(s.aiKey||'not set')}),k,btn('Save AI key',async()=>{await api('/admin-ai-key',{key:k.value});stats()}),h('h3',{textContent:'Support admins'}),sup,btn('Make support admin',setRole(true)),btn('Remove support admin',setRole(false))]:[]));
}
async function inbox(){const n=await api('/notices').catch(()=>[]);
  const t=input('Ask AZVAN Robot...'),out=h('p',{textContent:'Hi, this is AZVAN Robot. How can I help?'});
  sheet('Inbox',...n.map(x=>h('p',x.kind=='warning'?{className:'warn',textContent:'⚠ Warning from AZVAN support: '+x.msg}:{textContent:'• '+x.msg})),btn('🎁 Gifts you received',wallet),out,t,btn('Ask',async()=>out.textContent=(await api('/robot',{text:t.value})).reply));
}
function discover(){const q=input('Search captions or creators');sheet('Discover',q,btn('Search',async()=>{await load(q.value);$('#sheet').hidden=true}))}
$('#live').onclick=()=>toast('Live is coming soon');
$('#foryou').onclick=()=>load().catch(console.log);
$('#following').onclick=()=>token?load('',true).catch(console.log):auth();
const pages={home:()=>{$('#sheet').hidden=true;load()},discover,upload:camera,inbox,profile:async()=>{await refresh();return profile(me._id)},coins};
document.querySelectorAll('[data-go]').forEach(b=>b.onclick=async()=>{if(!token&&['upload','inbox','profile'].includes(b.dataset.go))return auth();if(b.closest('nav'))document.querySelectorAll('nav button:not(.plus)').forEach(x=>x.classList.toggle('on',x===b));try{await pages[b.dataset.go]()}catch(e){console.log(e)}});
const hideSplash=()=>{const e=$('#splash');if(!e)return;e.classList.add('out');setTimeout(()=>e.remove(),450)};
(async()=>{
  const v=new URLSearchParams(location.search).get('v')||'';
  const done=Promise.allSettled([refresh(),load(v)]);
  const res=await Promise.race([done,new Promise(r=>setTimeout(()=>r(null),5000))]);
  if(res&&res[1].status=='rejected')$('#feed').replaceChildren(h('p',{textContent:'Cannot reach the server. Please try again.',style:'padding:40vh 30px;text-align:center'}));
  setTimeout(hideSplash,Math.max(0,1100-performance.now()));
})();

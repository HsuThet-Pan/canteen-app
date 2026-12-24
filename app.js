// Data lives in Neon. This file only shows it and calls /api.
const REWARD=500, KEY='canteen-v3';
const $=id=>document.getElementById(id);
const store=(k,v)=>{try{if(v===undefined)return JSON.parse(localStorage.getItem(k));localStorage.setItem(k,JSON.stringify(v))}catch(e){return null}};
let S={students:{},menu:[],orders:[],log:[]}, token=store(KEY+'-token'), session=null, tab, cart={}, note='', bad=false, stream=null, signup=false, loginAs='student', busy=false;
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const n=v=>v.toLocaleString('en-US');
const say=(t,e)=>{note=t;bad=!!e};
const btn=(label,act,arg,cls,extra)=>`<button type="button" class="${cls||''}" data-a="${act}" data-v="${esc(arg??'')}" ${extra||''}>${label}</button>`;
const total=()=>Object.entries(cart).reduce((s,[i,q])=>s+S.menu[i].price*q,0);
const items=o=>o.items.map(i=>`${i.q} × ${esc(S.menu[i.i].name)}`).join(', ');
const slug=s=>s.toLowerCase().replace(/ /g,'-');
const payload=o=>'CR3'+o.key;
const picture=m=>`<img src="${esc(m.img||'img/'+slug(m.name)+'.svg')}" alt="${esc(m.name)}" style="object-fit:cover">`;
// Crops a chosen photo to 4:3 and shrinks it before upload.
async function shrink(file){
 const url=URL.createObjectURL(file);
 try{
  const img=new Image();img.src=url;await img.decode();
  const c=document.createElement('canvas');c.width=480;c.height=360;
  const k=Math.max(480/img.width,360/img.height),x=c.getContext('2d');
  x.fillStyle='#fff';x.fillRect(0,0,480,360);x.drawImage(img,(480-img.width*k)/2,(360-img.height*k)/2,img.width*k,img.height*k);
  return c.toDataURL('image/jpeg',0.8);
 }finally{URL.revokeObjectURL(url)}
}

function signOut(){token=null;session=null;tab=null;cart={};S={students:{},menu:[],orders:[],log:[]};store(KEY+'-token',null)}
// Sends one action to the server and takes the fresh data it returns.
async function api(action,data){
 if(busy)return false;busy=true;
 try{
  const r=await fetch('/api',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({action,token,...data})});
  const j=await r.json().catch(()=>({error:'The server did not answer. Check that the api folder is deployed.'}));
  if(!r.ok){if(r.status===401)signOut();say(j.error||'Something went wrong.',1);return false}
  if(j.token){token=j.token;store(KEY+'-token',token)}
  session=j.who;S=j.state;say(j.message||'');return true;
 }catch(e){say('No connection. Check your internet and try again.',1);return false}
 finally{busy=false}
}

function authView(){
 const adm=loginAs==='admin', reg=signup&&!adm;
 return `<div class="auth"><div class="toggle" role="group" aria-label="Choose account type">${[['student','Student'],['admin','Admin']].map(([v,l])=>btn(l,'as',v,'',`aria-pressed="${loginAs===v}"`)).join('')}</div>
 <form id="${reg?'register':'login'}" class="panel ${adm?'admin-form':''}"><h2>${adm?'Canteen staff sign in':reg?'Create student account':'Student sign in'}</h2>
 ${reg?'<label>Your name<input id="name" required maxlength="40" autocomplete="name"></label>':''}
 <label>${adm?'Admin username':'Student ID'}<input id="uid" required autocomplete="username" autocapitalize="${adm?'none':'characters'}" placeholder="${adm?'admin':'STU-001'}"></label>
 <label>Password<input id="pw" type="password" required minlength="6" autocomplete="${reg?'new-password':'current-password'}"></label>
 <button class="primary">${adm?'Sign in to dashboard':reg?'Create account':'Sign in'}</button>
 ${adm?'':btn(signup?'I already have an account':'Create a student account','mode','')}</form>
 </div>`;
}
function dashView(){
 const done=S.orders.filter(o=>o.status==='Collected'), waiting=S.orders.filter(o=>o.status==='Waiting');
 const sum=(l,f)=>l.reduce((t,o)=>t+f(o),0), cups=sum(done,o=>o.earned/REWARD);
 const stats=[['Waiting orders',waiting.length],['Plastic cups saved',cups],['Cash sales (MMK)',sum(done.filter(o=>o.pay==='cash'),o=>o.total)],['Points issued',cups*REWARD],['Points redeemed',sum(done.filter(o=>o.pay==='points'),o=>o.total)],['Students',Object.keys(S.students).length]];
 return `<div class="stats">${stats.map(([l,v])=>`<div class="panel"><p class="muted">${l}</p><p class="points">${n(v)}</p></div>`).join('')}</div>
 ${btn('Scan a student QR','tab','Scan','primary wide')}
 <div class="panel"><h2>Waiting orders</h2>${waiting.length?waiting.map(o=>`<div class="row between line"><span>#${o.no} · ${esc(S.students[o.sid].name)}<br><span class="muted">${items(o)}</span></span><b>${n(o.total)}</b></div>`).join(''):'<p class="muted">No orders are waiting.</p>'}</div>
 <div class="panel"><h2>Students</h2>${Object.entries(S.students).map(([id,v])=>`<div class="row between line"><span>${esc(v.name)}<br><span class="muted">${esc(id)}</span></span><b>${n(v.points)} points</b></div>`).join('')}</div>`+history(true);
}
function orderView(){
 const card=(m,i)=>`<div class="panel food">${picture(m)}<div><h3>${esc(m.name)}</h3><p>${n(m.price)} MMK</p>${m.on?`<div class="row">${btn('−','sub',i,'',`aria-label="Remove one ${esc(m.name)}"`)}<span>${cart[i]||0}</span>${btn('+','add',i,'',`aria-label="Add one ${esc(m.name)}"`)}</div>`:'<p class="muted">Sold out</p>'}</div></div>`;
 const group=d=>`<h2>${d?'Drinks':'Snacks'}</h2><div class="grid">${S.menu.map((m,i)=>m.drink===d?card(m,i):'').join('')}</div>`;
 const t=total();
 return group(false)+group(true)+`<div class="panel"><h2>Total ${n(t)} MMK</h2><p class="muted">Bring your own bottle to earn ${REWARD} points per drink.</p>
 <div class="row">${btn('Order, pay at counter','order','cash','primary',t?'':'disabled')}${btn(`Order with ${n(t)} points`,'order','points','',t&&S.students[session].points>=t?'':'disabled')}</div></div>`;
}
function myOrders(){
 const l=S.orders.filter(o=>o.sid===session);
 return l.length?l.map(o=>`<div class="panel"><div class="row between"><h3>Order #${o.no}</h3><span class="muted">${o.status}</span></div><p>${items(o)}<br>${n(o.total)} ${o.pay==='points'?'points (paid)':'MMK (pay at counter)'}</p>
 ${o.status==='Waiting'?`<div class="qr" data-qr="${esc(payload(o))}"></div><p class="muted">Show this QR at the counter. Manual code: <b>${o.key}</b></p><div>${btn('Cancel order','cancel',o.key)}</div>`:`<p class="muted">Earned ${n(o.earned||0)} points</p>`}</div>`).join(''):'<div class="panel"><p>No orders yet. Add items on the Order tab and your QR appears here.</p></div>';
}
const transferView=()=>`<form id="send"><h2>Send points</h2><label>Receiver's student ID<input id="to" required></label><label>Points<input id="amt" type="number" min="1" step="1" required></label><button class="primary">Send points</button></form>`;
function history(all){
 const l=S.log.filter(x=>all||x.id===session);
 return `<div class="panel"><h2>Points history</h2>${l.length?l.map(x=>`<div class="row between"><span>${all?esc(x.id)+' · ':''}${esc(x.text)}<br><span class="muted">${esc(new Date(x.at).toLocaleString())}</span></span><b>${x.delta>0?'+':''}${n(x.delta)}</b></div>`).join(''):'<p class="muted">Nothing yet.</p>'}</div>`;
}
function scanView(){
 const w=S.orders.filter(o=>o.status==='Waiting');
 return `<div class="panel"><h2>Scan student QR</h2><div class="row">${btn('Scan with camera','cam','','primary')}${btn('Stop camera','stop','')}</div><video id="video" playsinline muted hidden></video>
 <label class="muted">Or choose a photo of the QR<br><input id="photo" type="file" accept="image/*"></label></div>
 <form id="scan"><label>Or type the manual code<input id="qrin" required></label><button>Find order</button></form>`+
 (w.length?w.map(o=>{const d=o.items.reduce((s,i)=>s+(S.menu[i.i].drink?i.q:0),0);return `<div class="panel" id="o${o.key}"><h3>#${o.no} · ${esc(S.students[o.sid].name)} (${esc(o.sid)})</h3><p>${items(o)}<br>${o.pay==='points'?'Paid with points':`Collect ${n(o.total)} MMK`}</p>
 <label>Drinks served in own bottle <select id="b${o.key}">${Array.from({length:d+1},(_,i)=>`<option>${i}</option>`).join('')}</select></label><div>${btn('Confirm and hand over','confirm',o.key,'primary')}</div></div>`}).join(''):'<div class="panel"><p>No waiting orders.</p></div>');
}
function menuView(){
 const card=(m,i)=>`<div class="panel food">${picture(m)}<div><h3>${esc(m.name)}</h3><p>${n(m.price)} MMK · ${m.drink?'Drink':'Snack'}</p><p class="muted">${m.on?'Available':'Sold out'}</p>${btn(m.on?'Mark sold out':'Mark available','toggle',i)}<label class="muted">Change photo<input type="file" accept="image/*" data-photo="${i}" style="width:100%"></label></div></div>`;
 return `<form id="additem" class="panel"><h2>Add menu item</h2>
 <label>Item name<input id="iname" required maxlength="40"></label>
 <label>Price (MMK)<input id="iprice" type="number" min="1" step="1" required></label>
 <label>Type<br><select id="itype" style="width:100%"><option value="snack">Snack</option><option value="drink">Drink</option></select></label>
 <label>Photo<input id="newimg" type="file" accept="image/*" required></label>
 <button class="primary">Add item</button></form>
 <h2>Current menu</h2><div class="grid">${S.menu.map(card).join('')}</div>`;
}
function stopCam(){if(stream){stream.getTracks().forEach(t=>t.stop());stream=null}const v=$('video');if(v)v.hidden=true}
function render(){
 stopCam();
 const admin=session==='admin';
 const tabs=!session?[]:admin?['Dashboard','Scan','Menu']:['Order','My QR','Send points','History'];
 if(!tabs.includes(tab))tab=tabs[0];
 $('out').hidden=!session;
 $('theme').textContent=document.documentElement.dataset.theme==='dark'?'Light mode':'Dark mode';
 $('who').innerHTML=session&&!admin?`<div class="panel"><div class="row between"><span>${esc(S.students[session].name)} (${esc(session)})</span><span><span class="points">${n(S.students[session].points)}</span> points</span></div></div>`:admin?'<p><b>Administrator</b></p>':'';
 $('tabs').innerHTML=tabs.map(t=>btn(t,'tab',t,'',`aria-pressed="${tab===t}"`)).join('');
 $('view').innerHTML=!session?authView():{'Order':orderView,'My QR':myOrders,'Send points':transferView,'History':()=>history(false),'Scan':scanView,'Menu':menuView,'Dashboard':dashView}[tab]();
 document.body.classList.toggle('signed-in',!!session);
 $('msg').textContent=note;$('msg').className=bad?'err':'';
 document.querySelectorAll('[data-qr]').forEach(el=>{if(window.QRCode)new QRCode(el,{text:el.dataset.qr,width:440,height:440,colorDark:'#000',colorLight:'#fff',correctLevel:QRCode.CorrectLevel.M});else el.textContent='QR library did not load. Use the manual code.'});
}
async function handle(text){
 const key=text.trim().toUpperCase().replace(/^CR3/,'');
 if(!await api('load'))return render();
 const o=S.orders.find(o=>o.key===key);
 if(!o)say('That code does not match any order.',1);
 else if(o.status!=='Waiting')say(`This QR was already used. Order #${o.no} is ${o.status.toLowerCase()}.`,1);
 else{say(`Found order #${o.no}. Check the bottle, then confirm below.`);render();$('o'+o.key).scrollIntoView();return}
 render();
}
function decode(src,w,h){
 const s=Math.min(1,1000/Math.max(w,h)),c=document.createElement('canvas');c.width=w*s;c.height=h*s;
 const x=c.getContext('2d',{willReadFrequently:true});x.drawImage(src,0,0,c.width,c.height);
 const r=jsQR(x.getImageData(0,0,c.width,c.height).data,c.width,c.height);return r&&r.data;
}
async function startCam(){
 stopCam();
 if(!window.jsQR||!navigator.mediaDevices){say('Camera scanning is not available here. Type the manual code.',1);return render()}
 try{
  const s=await navigator.mediaDevices.getUserMedia({video:{facingMode:'environment'}});
  const v=$('video');if(!v){s.getTracks().forEach(t=>t.stop());return}
  stream=s;v.hidden=false;v.srcObject=s;await v.play();
  (function loop(){if(stream!==s)return;const d=v.videoWidth&&decode(v,v.videoWidth,v.videoHeight);if(d){stopCam();handle(d)}else requestAnimationFrame(loop)})();
 }catch(e){say('Could not open the camera. Allow camera access, or use a photo.',1);render()}
}
document.addEventListener('click',async e=>{
 if(e.target.id==='theme'){const t=document.documentElement.dataset.theme==='dark'?'light':'dark';document.documentElement.dataset.theme=t;store(KEY+'-theme',t);e.target.textContent=t==='dark'?'Light mode':'Dark mode';return}
 if(e.target.id==='out'){signOut();say('');return render()}
 const b=e.target.closest('[data-a]');if(!b)return;const a=b.dataset.a,v=b.dataset.v;
 if(a==='cam')return startCam();
 if(a==='stop')return stopCam();
 say('');
 if(a==='mode')signup=!signup;
 if(a==='as'){loginAs=v;signup=false}
 if(a==='tab'){tab=v;render();await api('load')}
 if(a==='add'&&(cart[v]||0)<99)cart[v]=(cart[v]||0)+1;
 if(a==='sub'&&cart[v])cart[v]--;
 if(a==='toggle'){delete cart[v];await api('toggle',{name:S.menu[v].name})}
 if(a==='order'){const list=Object.entries(cart).filter(([,q])=>q).map(([i,q])=>({i:+i,q}));if(await api('order',{pay:v,items:list})){cart={};tab='My QR'}}
 if(a==='cancel')await api('cancel',{key:v});
 if(a==='confirm')await api('confirm',{key:v,bottles:Number($('b'+v).value)});
 render();
});
const showMsg=()=>{$('msg').textContent=note;$('msg').className=bad?'err':'';$('msg').scrollIntoView({block:'nearest'})};
document.addEventListener('change',async e=>{
 const i=e.target.dataset.photo;
 if(i!==undefined&&e.target.files[0]){
  try{if(await api('setImage',{name:S.menu[i].name,image:await shrink(e.target.files[0])}))render();showMsg()}
  catch(x){say('That file could not be read. Choose a JPG or PNG photo.',1);showMsg()}
  return;
 }
 if(e.target.id!=='photo'||!e.target.files[0])return;
 const img=new Image();img.onload=()=>{const d=window.jsQR&&decode(img,img.width,img.height);URL.revokeObjectURL(img.src);if(d)handle(d);else{say('No QR code found in that photo. Try a closer, sharper one.',1);render()}};
 img.src=URL.createObjectURL(e.target.files[0]);
});
document.addEventListener('submit',async e=>{
 e.preventDefault();const f=e.target.id;say('');
 if(f==='scan')return handle($('qrin').value);
 if(f==='login'||f==='register'){
  if(await api(f,{uid:$('uid').value,pw:$('pw').value,name:$('name')?.value,as:loginAs})){signup=false;tab=null;render()}
  else{$('msg').textContent=note;$('msg').className='err'}
  return;
 }
 if(f==='additem'){
  let image;try{image=await shrink($('newimg').files[0])}catch(x){say('That file could not be read. Choose a JPG or PNG photo.',1);return showMsg()}
  if(await api('addItem',{name:$('iname').value,price:Number($('iprice').value),drink:$('itype').value==='drink',image}))render();
  return showMsg();
 }
 if(f==='send'){await api('send',{to:$('to').value,amount:Number($('amt').value)});render()}
});
// Keeps the staff dashboard current while orders come in.
setInterval(async()=>{if(session==='admin'&&tab==='Dashboard'&&!document.hidden&&await api('load'))if(tab==='Dashboard')render()},10000);
(async()=>{
 document.documentElement.dataset.theme=store(KEY+'-theme')||'light';
 render();
 if(token){await api('load');render()}
})();

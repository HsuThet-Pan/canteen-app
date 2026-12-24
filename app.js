const REWARD=500, KEY='canteen-v2';
const ADMIN={user:'admin',pass:'admin123'}; // demo only: visible to anyone who opens this file
const MENU=[['Dimsum',4000,0],['Hamburger',4500,0],['Fishcake',3500,0],['Tteokbokki',4500,0],['Kimbap',4000,0],['Coffee',3500,1],['Tea',3500,1],['Chocolate cloud',4500,1],['Cheese foam tea',4500,1],['Matcha',4500,1],['Juice',3500,1]];
const $=id=>document.getElementById(id);
const store=(k,v)=>{try{if(v===undefined)return JSON.parse(localStorage.getItem(k));localStorage.setItem(k,JSON.stringify(v))}catch(e){return null}};
async function hash(id,pass){const b=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(id+':'+pass));return [...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,'0')).join('')}
let S, session=store(KEY+'-session'), tab, cart={}, note='', bad=false, stream=null, signup=false, loginAs='student';

async function seed(){
 const students={};
 for(const [id,name,points] of [['STU-001','Aye Aye',5000],['STU-002','Min Thu',1500],['STU-003','Su Su',0]]) students[id]={name,points,pass:await hash(id,'student123')};
 return {students,menu:MENU.map(m=>({name:m[0],price:m[1],drink:!!m[2],on:true})),orders:[],log:[],next:1001};
}
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const n=v=>v.toLocaleString('en-US');
const save=()=>store(KEY,S);
const say=(t,e)=>{note=t;bad=!!e};
const log=(id,delta,text)=>S.log.unshift({id,delta,text,at:new Date().toLocaleString()});
const btn=(label,act,arg,cls,extra)=>`<button type="button" class="${cls||''}" data-a="${act}" data-v="${esc(arg??'')}" ${extra||''}>${label}</button>`;
const total=()=>Object.entries(cart).reduce((s,[i,q])=>s+S.menu[i].price*q,0);
const items=o=>o.items.map(i=>`${i.q} × ${esc(S.menu[i.i].name)}`).join(', ');
const slug=s=>s.toLowerCase().replace(/ /g,'-');
// The QR carries the whole order, so another phone can read it.
const payload=o=>'CR2'+JSON.stringify([o.key,o.sid,o.pay,o.items.map(i=>[i.i,i.q])]);

function authView(){
 const adm=loginAs==='admin', reg=signup&&!adm;
 return `<div class="auth"><div class="toggle" role="group" aria-label="Choose account type">${[['student','Student'],['admin','Admin']].map(([v,l])=>btn(l,'as',v,'',`aria-pressed="${loginAs===v}"`)).join('')}</div>
 <form id="${reg?'register':'login'}" class="panel ${adm?'admin-form':''}"><h2>${adm?'Canteen staff sign in':reg?'Create student account':'Student sign in'}</h2>
 ${reg?'<label>Your name<input id="name" required maxlength="40" autocomplete="name"></label>':''}
 <label>${adm?'Admin username':'Student ID'}<input id="uid" required autocomplete="username" autocapitalize="${adm?'none':'characters'}" placeholder="${adm?'admin':'STU-001'}"></label>
 <label>Password<input id="pw" type="password" required minlength="6" autocomplete="${reg?'new-password':'current-password'}"></label>
 <button class="primary">${adm?'Sign in to dashboard':reg?'Create account':'Sign in'}</button>
 ${adm?'':btn(signup?'I already have an account':'Create a student account','mode','')}</form>
 <p class="muted">Demo login: ${adm?'admin / admin123':'STU-001 / student123'}</p></div>`;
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
 const card=(m,i)=>`<div class="panel food"><img src="img/${slug(m.name)}.svg" alt="${esc(m.name)}"><div><h3>${esc(m.name)}</h3><p>${n(m.price)} MMK</p>${m.on?`<div class="row">${btn('−','sub',i,'',`aria-label="Remove one ${esc(m.name)}"`)}<span>${cart[i]||0}</span>${btn('+','add',i,'',`aria-label="Add one ${esc(m.name)}"`)}</div>`:'<p class="muted">Sold out</p>'}</div></div>`;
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
 return `<div class="panel"><h2>Points history</h2>${l.length?l.map(x=>`<div class="row between"><span>${all?esc(x.id)+' · ':''}${esc(x.text)}<br><span class="muted">${esc(x.at)}</span></span><b>${x.delta>0?'+':''}${n(x.delta)}</b></div>`).join(''):'<p class="muted">Nothing yet.</p>'}</div>`;
}
function scanView(){
 const w=S.orders.filter(o=>o.status==='Waiting');
 return `<div class="panel"><h2>Scan student QR</h2><div class="row">${btn('Scan with camera','cam','','primary')}${btn('Stop camera','stop','')}</div><video id="video" playsinline muted hidden></video>
 <label class="muted">Or choose a photo of the QR<br><input id="photo" type="file" accept="image/*"></label></div>
 <form id="scan"><label>Or type the manual code<input id="qrin" required></label><button>Find order</button></form>`+
 (w.length?w.map(o=>{const d=o.items.reduce((s,i)=>s+(S.menu[i.i].drink?i.q:0),0);return `<div class="panel" id="o${o.key}"><h3>#${o.no} · ${esc(S.students[o.sid].name)} (${esc(o.sid)})</h3><p>${items(o)}<br>${o.pay==='points'?'Paid with points':`Collect ${n(o.total)} MMK`}</p>
 <label>Drinks served in own bottle <select id="b${o.key}">${Array.from({length:d+1},(_,i)=>`<option>${i}</option>`).join('')}</select></label><div>${btn('Confirm and hand over','confirm',o.key,'primary')}</div></div>`}).join(''):'<div class="panel"><p>No waiting orders.</p></div>');
}
const menuView=()=>`<div class="panel"><h2>Menu availability</h2>${S.menu.map((m,i)=>`<div class="row between"><span>${esc(m.name)} · ${n(m.price)} MMK</span>${btn(m.on?'Mark sold out':'Mark available','toggle',i)}</div>`).join('')}</div>`;

function stopCam(){if(stream){stream.getTracks().forEach(t=>t.stop());stream=null}const v=$('video');if(v)v.hidden=true}
function render(){
 stopCam();
 const admin=session===ADMIN.user;
 if(session&&!admin&&!S.students[session])session=null;
 const tabs=!session?[]:admin?['Dashboard','Scan','Menu']:['Order','My QR','Send points','History'];
 if(!tabs.includes(tab))tab=tabs[0];
 $('out').hidden=!session;
 $('theme').textContent=document.documentElement.dataset.theme==='dark'?'Light mode':'Dark mode';
 $('who').innerHTML=session&&!admin?`<div class="panel"><div class="row between"><span>${esc(S.students[session].name)} (${esc(session)})</span><span><span class="points">${n(S.students[session].points)}</span> points</span></div></div>`:admin?'<p><b>Administrator</b></p>':'';
 $('tabs').innerHTML=tabs.map(t=>btn(t,'tab',t,'',`aria-pressed="${tab===t}"`)).join('');
 $('view').innerHTML=!session?authView():{'Order':orderView,'My QR':myOrders,'Send points':transferView,'History':()=>history(false),'Scan':scanView,'Menu':menuView,'Dashboard':dashView}[tab]();
 $('msg').textContent=note;$('msg').className=bad?'err':'';
 document.body.classList.toggle('signed-in',!!session);
 document.querySelectorAll('[data-qr]').forEach(el=>{if(window.QRCode)new QRCode(el,{text:el.dataset.qr,width:440,height:440,colorDark:'#000',colorLight:'#fff',correctLevel:QRCode.CorrectLevel.M});else el.textContent='QR library did not load. Use the manual code.'});
}
// Reads a scanned code; adds the order if this device has not seen it.
function handle(text){
 text=text.trim();
 let o=S.orders.find(o=>o.key===text.toUpperCase());
 if(text.startsWith('CR2')){
  try{
   const [key,sid,pay,list]=JSON.parse(text.slice(3));
   o=S.orders.find(o=>o.key===key);
   if(!o){
    if(!/^[A-Z0-9]{6,12}$/.test(key)||!['cash','points'].includes(pay)||!list.length||!list.every(([i,q])=>S.menu[i]&&Number.isInteger(q)&&q>0&&q<100))throw 0;
    const st=S.students[sid];
    if(!st){say(`Student ${sid} has no account on this device.`,1);return render()}
    const t=list.reduce((s,[i,q])=>s+S.menu[i].price*q,0);
    if(pay==='points'){if(st.points<t){say('This student does not have enough points on this device.',1);return render()}st.points-=t;log(sid,-t,'Paid order with points')}
    o={no:S.next++,key,sid,pay,total:t,status:'Waiting',items:list.map(([i,q])=>({i,q}))};S.orders.unshift(o);save();
   }
  }catch(e){o=null}
 }
 if(!o){say('That code does not match any order.',1);return render()}
 if(o.status!=='Waiting'){say(`This QR was already used. Order #${o.no} is ${o.status.toLowerCase()}.`,1);return render()}
 say(`Found order #${o.no}. Check the bottle, then confirm below.`);render();$('o'+o.key).scrollIntoView();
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
document.addEventListener('click',e=>{
 if(e.target.id==='theme'){const t=document.documentElement.dataset.theme==='dark'?'light':'dark';document.documentElement.dataset.theme=t;store(KEY+'-theme',t);e.target.textContent=t==='dark'?'Light mode':'Dark mode';return}
 if(e.target.id==='out'){session=null;tab=null;cart={};say('');store(KEY+'-session',null);return render()}
 const b=e.target.closest('[data-a]');if(!b)return;const a=b.dataset.a,v=b.dataset.v;
 if(a==='cam')return startCam();
 if(a==='stop')return stopCam();
 say('');
 if(a==='mode')signup=!signup;
 if(a==='as'){loginAs=v;signup=false}
 if(a==='tab')tab=v;
 if(a==='add'&&(cart[v]||0)<99)cart[v]=(cart[v]||0)+1;
 if(a==='sub'&&cart[v])cart[v]--;
 if(a==='toggle'){S.menu[v].on=!S.menu[v].on;delete cart[v]}
 if(a==='order'){const t=total(),st=S.students[session];if(!t||(v==='points'&&st.points<t))return;
  const o={no:S.next++,sid:session,key:Math.random().toString(36).slice(2,10).toUpperCase().padEnd(8,'0'),pay:v,total:t,status:'Waiting',items:Object.entries(cart).filter(([,q])=>q).map(([i,q])=>({i:+i,q}))};
  S.orders.unshift(o);if(v==='points'){st.points-=t;log(session,-t,`Paid order #${o.no}`)}cart={};tab='My QR';say(`Order #${o.no} placed.`)}
 const o=S.orders.find(o=>o.key===v&&o.status==='Waiting');
 if(a==='cancel'&&o){o.status='Cancelled';if(o.pay==='points'){S.students[o.sid].points+=o.total;log(o.sid,o.total,`Refund for order #${o.no}`)}say(`Order #${o.no} cancelled.`)}
 if(a==='confirm'&&o){o.earned=Number($('b'+v).value)*REWARD;o.status='Collected';if(o.earned){S.students[o.sid].points+=o.earned;log(o.sid,o.earned,`Own bottle, order #${o.no}`)}say(`Order #${o.no} handed over. ${n(o.earned)} points added.`)}
 save();render();
});
document.addEventListener('change',e=>{
 if(e.target.id!=='photo'||!e.target.files[0])return;
 const img=new Image();img.onload=()=>{const d=window.jsQR&&decode(img,img.width,img.height);URL.revokeObjectURL(img.src);if(d)handle(d);else{say('No QR code found in that photo. Try a closer, sharper one.',1);render()}};
 img.src=URL.createObjectURL(e.target.files[0]);
});
document.addEventListener('submit',async e=>{
 e.preventDefault();const f=e.target.id;say('');
 if(f==='login'||f==='register'){
  const raw=$('uid').value.trim(),pw=$('pw').value,id=raw.toUpperCase();
  if(f==='register'){
   const name=$('name').value.trim();
   if(!/^STU-\d{3,8}$/.test(id))say('Use a student ID like STU-004.',1);
   else if(S.students[id])say('That student ID already has an account.',1);
   else if(!name)say('Enter your name.',1);
   else{S.students[id]={name,points:0,pass:await hash(id,pw)};session=id;signup=false;save()}
  }else if(loginAs==='admin'){if(raw.toLowerCase()===ADMIN.user&&pw===ADMIN.pass){session=ADMIN.user;tab='Dashboard'}else say('Wrong admin username or password.',1)}
  else if(S.students[id]&&S.students[id].pass===await hash(id,pw))session=id;
  else say('Wrong ID or password.',1);
  if(session)store(KEY+'-session',session);
  return render();
 }
 if(f==='send'){const to=$('to').value.trim().toUpperCase(),amt=Number($('amt').value),me=S.students[session];
  if(!S.students[to])say('No student with that ID.',1);
  else if(to===session)say("Enter another student's ID.",1);
  else if(!Number.isInteger(amt)||amt<1)say('Enter a whole number of points.',1);
  else if(amt>me.points)say('You do not have that many points.',1);
  else{me.points-=amt;S.students[to].points+=amt;log(session,-amt,`Sent to ${to}`);log(to,amt,`Received from ${session}`);say(`Sent ${n(amt)} points to ${S.students[to].name}.`);save()}
  return render();
 }
 if(f==='scan')handle($('qrin').value);
});
(async()=>{
 document.documentElement.dataset.theme=store(KEY+'-theme')||'light';
 S=store(KEY)||await seed();save();render();
})();

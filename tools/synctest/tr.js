const {chromium}=require('/opt/npm-tools/node_modules/playwright');const http=require('http'),crypto=require('crypto');
const PORT=+process.env.PORT,B='http://127.0.0.1:'+PORT;const sha=(s,p)=>crypto.createHash('sha256').update(s+':'+p).digest('hex');
const admin=(op,x)=>new Promise(res=>{const q=http.request(B+'/fs/admin',{method:'POST'},r=>{let s='';r.on('data',c=>s+=c);r.on('end',()=>res(JSON.parse(s)))});q.end(JSON.stringify(Object.assign({op},x||{})))});
let fails=0;const ok=(c,m,x)=>{if(!c)fails++;console.log((c?'  ok  ':'  FAIL')+' '+m+(x!==undefined?'  → '+JSON.stringify(x):''))};
(async()=>{const now=Date.now();const U=(id,role)=>({p:'users/u_'+id,d:{id:'u_'+id,loginId:id,label:id[0].toUpperCase()+id.slice(1),role,allow:['inv','scan'],deny:[],noGuide:true,salt:'s',hash:sha('s','pw')}});
const plan=[];for(let b=146;b<=905;b+=5)plan.push({sku:'SKU '+b,q:10,bin:String(b),by:'',i:plan.length,s:0});
const seed=[U('boss','manager'),U('gagan','picker'),U('govind','picker'),U('vikas','picker'),U('yash','picker'),{p:'meta/appsettings',d:{otp:false}},
 {p:'qim/meta',d:{name:'inv.csv',h:['Sku','Shelf','Available Stock'],sku:0,sh:1,av:2,tt:-1,n:plan.length,ver:'v1',fold:{}}},{p:'qim/inv_v1_0',d:{ver:'v1',n:0,rows:plan.map(p=>[p.sku,p.bin,'500'])}},
 {p:'qim/up_1_a',d:{id:'1_a',file:'list.csv',by:'Boss',at:now,asked:plan.length*10,picked:0,planQ:plan.length*10,plan,errs:[],deltas:[],rev:false,lock:false,mode:'scan',cf:1,v:2,asg:[{uid:'u_gagan',name:'Gagan',from:'146',to:'595'},{uid:'u_govind',name:'Govind',from:'596',to:'902'}]}},
 {p:'qim/pr_1_a__u_gagan',d:{s:{0:10,1:10},t:{},a:now-6e4,z:now-3e4}}];
seed.forEach(x=>x.t=now-9e5);await admin('reset');await admin('seed',{docs:seed});
const br=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox']});
const sess=async(id,phone)=>{const cx=await br.newContext(phone?{viewport:{width:360,height:740},deviceScaleFactor:2,isMobile:true,hasTouch:true,userAgent:'Mozilla/5.0 (Linux; Android 13; Pixel 6) AppleWebKit/537.36 Chrome/120.0 Mobile Safari/537.36 AestmoNexusApp/2.3'}:{viewport:{width:1280,height:900}});await cx.addInitScript('window.__cid="'+id+'"');const p=await cx.newPage();p.errs=[];p.on('pageerror',e=>p.errs.push(e.message.slice(0,200)));
 await p.goto(B+'/');await p.waitForSelector('#lgId',{timeout:40000});await p.waitForTimeout(1200);await p.fill('#lgId',id);await p.fill('#lgPw','pw');await p.click('#lgGo');await p.waitForTimeout(6000);for(let k=0;k<3;k++){await p.evaluate(()=>{const b=[...document.querySelectorAll('button')].find(x=>x.offsetParent&&/^Skip$/.test(x.textContent.trim()));b&&b.click()});await p.waitForTimeout(250)}return p};
const frame=p=>p.frames().find(x=>x!==p.mainFrame()&&x.url().startsWith('about:srcdoc'));
const m=await sess('boss');await m.evaluate(()=>document.querySelector('button[data-tab="qim"]').click());await m.waitForTimeout(3500);const f=frame(m);
await f.evaluate(()=>document.querySelector('#tbody [data-a=acc]').click());await m.waitForTimeout(600);
const tbl=()=>f.evaluate(()=>[...document.querySelectorAll('#pds tbody tr')].map(r=>[r.cells[0].textContent,r.querySelector('[data-f=from]').value,r.querySelector('[data-f=to]').value,r.cells[3].textContent]));
let T=await tbl();console.log('   before:',JSON.stringify(T));ok(T.length===2&&T[0].join()==='Gagan,146,595,90'&&!!(await f.$('#pds select[data-tr]')),'dialog opens with the saved accounts and a "Transfer his bins to" box on each line');
const tr=async(from,to)=>{await f.evaluate(([from,to])=>{const s=document.querySelector('#pds select[data-tr="'+from+'"]');s.value=to;s.dispatchEvent(new Event('change',{bubbles:true}))},[from,to]);await m.waitForTimeout(300)};
const trp=async(from,to,a,b)=>{await f.evaluate(([from,to,a,b])=>{const q=s=>document.querySelector('#pds '+s+'="'+from+'"]');q('input[data-tf').value=a;q('input[data-tt').value=b;const s=q('select[data-tr');s.value=to;s.dispatchEvent(new Event('change',{bubbles:true}))},[from,to,a,b]);await m.waitForTimeout(300)};
// PART only: Gagan 146-595 gives 401-595 to Yash
await trp('u_gagan','u_yash','401','595');T=await tbl();console.log('   part:',JSON.stringify(T),'|',await f.textContent('#pdm'));
ok(T.length===3&&T[0].join()==='Gagan,146,400,51'&&T[1].join()==='Yash,401,595,39'&&T[2].join()==='Govind,596,902,62','PART transfer: Gagan gives only Bin 401–595 to Yash → Gagan keeps 146–400, Govind unchanged');await m.screenshot({path:'/tmp/st/tr.png'});
await trp('u_gagan','u_vikas','200','300');ok(/in the middle/.test(await f.textContent('#pdm'))&&(await tbl())[0].join()==='Gagan,146,400,51','a part from the middle is refused with a clear message');
await trp('u_gagan','u_govind','146','200');ok(/not next to/.test(await f.textContent('#pdm'))&&(await tbl()).length===3,'giving a part to someone whose bins are not next to it is refused');
await trp('u_gagan','u_yash','351','');T=await tbl();console.log('   part to neighbour:',JSON.stringify(T));ok(T[0].join()==='Gagan,146,350,41'&&T[1].join()==='Yash,351,595,49','part to the neighbour already in the list: Yash becomes 351–595, Gagan 146–350');
await trp('u_yash','u_gagan','','');T=await tbl();ok(T.length===2&&T[0].join()==='Gagan,146,595,90','boxes empty = all his bins (Yash → Gagan, back to 146–595)');
await tr('u_gagan','u_vikas');T=await tbl();console.log('   after transfer:',JSON.stringify(T),'|',await f.textContent('#pdm'));
ok(T.length===2&&T[0].join()==='Vikas,146,595,90'&&T[1].join()==='Govind,596,902,62','Gagan → Vikas: Vikas gets 146–595, Govind keeps 596–902');
ok(await f.evaluate(()=>{const c=v=>document.querySelector('#pdu input[value="'+v+'"]').checked;return !c('u_gagan')&&c('u_vikas')&&c('u_govind')}),'ticks follow: Gagan unticked, Vikas ticked');await m.screenshot({path:'/tmp/st/tr.png'});
await f.evaluate(()=>document.getElementById('pdok').click());await m.waitForTimeout(2500);
// pickers
const v=await sess('vikas',true),vf=frame(v);const vt=await vf.evaluate(()=>document.body.innerText.replace(/\s+/g,' ').slice(0,400));console.log('   vikas phone:',vt.slice(0,200));ok(/Bin 146 – 595/.test(vt)&&/20 \/ 900/.test(vt),'saved: Vikas\'s phone now has Bin 146–595, and the 20 pcs Gagan already scanned stay counted');
const g=await sess('gagan',true),gf=frame(g);const gt=await gf.evaluate(()=>document.body.innerText.replace(/\s+/g,' ').slice(0,300));console.log('   gagan phone:',gt.slice(0,160));ok(!/146 ?[–-] ?595/.test(gt),'Gagan no longer has those bins');
// merge into an account already in the list
await f.evaluate(()=>document.querySelector('#tbody [data-a=acc]').click());await m.waitForTimeout(600);await tr('u_vikas','u_govind');const one=await f.evaluate(()=>document.getElementById('pds').innerText.replace(/\s+/g,' '));console.log('   merge:',one.slice(0,90),'|',await f.textContent('#pdm'));
ok(/Govind gets the whole list/.test(one),'Vikas → Govind (already in the list): bins are added to Govind — he has the whole list');
console.log('errs',JSON.stringify(m.errs.concat(v.errs,g.errs)));console.log(fails?fails+' FAILED':'ALL PASSED');await br.close();process.exit(0)})().catch(e=>{console.log('CRASH',e.message.slice(0,600));process.exit(1)});

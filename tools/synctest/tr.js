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
const tbl=()=>f.evaluate(()=>[...document.querySelectorAll('#pds tbody tr')].map(r=>{const a=r.querySelector('[data-f=from]'),b=r.querySelector('[data-f=to]');return [r.cells[0].textContent,a?a.value:'all',b?b.value:'all'].join(' ')}));
let T=await tbl();console.log('   before:',JSON.stringify(T));ok(T.join('|')==='Gagan 146 595|Govind 596 902'&&(await f.$$('#pds button[data-tg]')).length===2,'dialog opens with the saved lines; each line has from – to boxes, a person box and a Give button');
// like a person does it: real typing, real choosing, real click
const give=async(k,to,a,b)=>{const row='#pds tbody tr:nth-child('+(k+1)+') ';await f.fill(row+'input[data-tf]',a);await f.fill(row+'input[data-tt]',b);if(to)await f.selectOption(row+'select[data-tr]',to);await m.waitForTimeout(150);await f.click(row+'button[data-tg]');await m.waitForTimeout(300);return [await tbl(),await f.textContent('#pdm')]};
let r=await give(0,'','401','595');ok(/Choose the person/.test(r[1])&&r[0].length===2,'Give without a person → asks to choose the person, nothing changes');
// choosing the person first and typing after must work too (order does not matter)
await f.selectOption('#pds tbody tr:nth-child(1) select[data-tr]','u_yash');await m.waitForTimeout(200);ok((await tbl()).join('|')==='Gagan 146 595|Govind 596 902','choosing the person alone changes nothing until Give is pressed');
r=await give(0,'u_yash','401','595');console.log('   end part:',JSON.stringify(r[0]),'|',r[1]);ok(r[0].join('|')==='Gagan 146 400|Yash 401 595|Govind 596 902','END part: Gagan gives 401–595 to Yash → Gagan 146–400, Yash 401–595, Govind unchanged');
r=await give(0,'u_vikas','200','300');console.log('   middle part:',JSON.stringify(r[0]),'|',r[1]);ok(r[0].join('|')==='Gagan 146 199|Vikas 200 300|Gagan 301 400|Yash 401 595|Govind 596 902','MIDDLE part 200–300 to Vikas → Gagan keeps 146–199 and 301–400');
r=await give(0,'u_govind','','');console.log('   far account:',JSON.stringify(r[0]),'|',r[1]);ok(r[0].join('|')==='Govind 146 199|Vikas 200 300|Gagan 301 400|Yash 401 595|Govind 596 902','to an account whose bins are NOT next to it: Govind now has 146–199 and 596–902');
r=await give(2,'u_yash','','');ok(r[0].join('|')==='Govind 146 199|Vikas 200 300|Yash 301 595|Govind 596 902','to the neighbour: Yash 401–595 + 301–400 becomes one line 301–595');
r=await give(1,'u_yash','100','250');ok(/must be inside/.test(r[1])&&r[0].length===4,'a part outside his bins is refused with a message');
await m.screenshot({path:'/tmp/st/tr.png'});
ok(await f.evaluate(()=>{const c=v=>document.querySelector('#pdu input[value="'+v+'"]').checked;return !c('u_gagan')&&c('u_vikas')&&c('u_govind')&&c('u_yash')}),'ticks follow the lines (Gagan has none now)');
/* a picker scans while the manager has the box open: the cloud sends the list again */
await admin('seed',{docs:[{p:'qim/pr_1_a__u_govind',d:{s:{95:10},t:{},a:Date.now()-5000,z:Date.now()},t:Date.now()}]});await m.waitForTimeout(3500);
await f.evaluate(()=>document.getElementById('pdok').click());await m.waitForTimeout(2500);
const ph=async id=>{const v=await sess(id,true),vf=frame(v);const t=await vf.evaluate(()=>document.body.innerText.replace(/\s+/g,' ').slice(0,300));await v.context().close();return t};
const tg=await ph('govind'),tv=await ph('vikas'),tga=await ph('gagan');console.log('   govind phone:',tg.slice(0,150),'\n   vikas phone:',tv.slice(0,120),'\n   gagan phone:',tga.slice(0,120));
ok(/Bin 146 – 199, Bin 596 – 902/.test(tg),'saved: Govind\'s phone shows both his runs (Bin 146–199, Bin 596–902)');ok(/Bin 200 – 300/.test(tv),'Vikas\'s phone shows Bin 200–300');ok(!/Bin \d/.test(tga),'Gagan has no bins left');
// reopen: the saved lines come back, and giving everything to one person = whole list
await f.evaluate(()=>document.querySelector('#tbody [data-a=acc]').click());await m.waitForTimeout(600);T=await tbl();ok(T.join('|')==='Govind 146 199|Vikas 200 300|Yash 301 595|Govind 596 902','reopening shows the saved lines');
await give(1,'u_govind','','');r=await give(1,'u_govind','','');console.log('   all to one:',JSON.stringify(r[0]));ok(r[0].join('|')==='Govind all all','giving every line to Govind → he has the whole list');
await f.evaluate(()=>document.querySelector('#pdu input[value="u_yash"]').click());await m.waitForTimeout(300);T=await tbl();ok(T.length===2&&/^Govind 146/.test(T[0])&&/^Yash/.test(T[1]),'ticking a second account still shares the bins out equally',T);
console.log('errs',JSON.stringify(m.errs));console.log(fails?fails+' FAILED':'ALL PASSED');await br.close();process.exit(0)})().catch(e=>{console.log('CRASH',e.message.slice(0,600));process.exit(1)});

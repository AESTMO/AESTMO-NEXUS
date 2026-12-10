const {chromium}=require('/opt/npm-tools/node_modules/playwright');const http=require('http');
const PORT=+process.env.PORT||9600,B='http://127.0.0.1:'+PORT;
const admin=(op,x)=>new Promise(res=>{const q=http.request(B+'/fs/admin',{method:'POST'},r=>{let s='';r.on('data',c=>s+=c);r.on('end',()=>res(JSON.parse(s)))});q.end(JSON.stringify(Object.assign({op},x||{})))});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));let fails=0;
const ok=(c,m,x)=>{if(!c)fails++;console.log((c?'  ok  ':'  FAIL')+' '+m+(x!==undefined?'  → '+JSON.stringify(x):''))};
(async()=>{const br=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox']});
const dev=async(name,opts)=>{opts=opts||{};const cx=await br.newContext();await cx.addInitScript(`window.__cid=${JSON.stringify(name)};try{window.__fsOffline=localStorage.getItem('off')==='1'}catch(e){}`);const p=await cx.newPage();p.on('pageerror',e=>{fails++;console.log('  PAGEERROR',name,e.message.slice(0,200))});
  const d={name,cx,p,url:(opts.pc?'/pc.html':'/t.html'),q:opts.q===undefined?'?sync=delta':opts.q,
   open:async function(q){await p.goto(B+this.url+(q===undefined?this.q:q));await p.waitForFunction('window.ready===true',null,{timeout:30000})},
   info:()=>p.evaluate(()=>window.nxCloudSync.info()),
   get:(path)=>p.evaluate(async path=>{const s=await db.doc(path).get();return s.exists?s.data():null},path),
   has:(path)=>p.evaluate(path=>{const c=path.split('/')[0],id=path.split('/')[1];return db.collection(c).get().then(s=>s.docs.some(d=>d.id===id))},path),
   set:(path,v)=>p.evaluate(([path,v])=>db.doc(path).set(v),[path,v]),del:(path)=>p.evaluate(path=>db.doc(path).delete(),path),
   ls:(k,v)=>p.evaluate(([k,v])=>v===undefined?localStorage.getItem(k):(v===null?localStorage.removeItem(k):localStorage.setItem(k,v)),[k,v]),close:()=>p.goto('about:blank')};return d};
const reads=async n=>((await admin('stats')).reads[n]||0);
const now=Date.now(),old=now-10*864e5,seed=[];
for(let i=0;i<300;i++)seed.push({p:'items/i'+String(i).padStart(3,'0'),d:{n:i,v:'orig'},t:old});
for(let i=0;i<500;i++)seed.push({p:'activity/a'+i,d:{ts:old+i,action:'x'},t:old});
for(let i=0;i<100;i++)seed.push({p:'ledger/l'+i,d:{ts:old+i,sku:'s'+i},t:old});
seed.push({p:'workreports/u_2026-12-01',d:{uid:'u',day:'2026-12-01',ts:old},t:old},{p:'users/u1',d:{id:'u1'},t:old},{p:'zz/last',d:{a:1},t:old},{p:'printhist/k1',d:{list:[1]},t:old});
await admin('reset');await admin('seed',{docs:seed});const CORE=303;

console.log('S1 first time on a device');
const A=await dev('A');await A.open();await sleep(800);let i=await A.info();
ok(i.mode==='delta'&&i.local==='IndexedDB','delta mode with a local copy',{mode:i.mode,local:i.local});
ok(i.by.items===300&&!i.by.activity&&!i.by.ledger&&i.docs===CORE,'only the working data was fetched (no history)',i.by);
let r=await reads('A');ok(r>=CORE&&r<CORE+12,'reads for the first load = working data only',r);
let n=await A.p.evaluate(()=>db.collection('ledger').orderBy('ts','desc').limit(40).get().then(s=>s.size));
ok(n===40,'ledger asked for by a screen → fetched then',n);ok((await reads('A'))-r===100,'…cost 100 reads once',(await reads('A'))-r);
ok(!!(await A.get('workreports/u_2026-12-01')),'one old work report → fetched alone');i=await A.info();ok(i.deep.workreports===false&&i.deep.ledger===true,'workreports still not fully loaded, ledger is',i.deep);
await sleep(1200);await admin('zero');await A.open();await sleep(1500);i=await A.info();r=await reads('A');
ok(i.docs>=CORE+101&&i.by.items===300&&i.by.ledger===100&&r<=8,'second start: everything still here, almost no reads',{docs:i.docs,reads:r});

console.log('S2 two devices live');
const Bd=await dev('B');await Bd.open();await sleep(500);await admin('zero');
await Bd.set('items/new1',{v:'fromB'});await sleep(1500);ok((await A.get('items/new1'))?.v==='fromB','B wrote → A has it');
await Bd.del('items/i005');await sleep(5000);ok((await A.get('items/i005'))===null,'B deleted → gone on A');
ok(!(await admin('dump')).paths.includes('items/i005'),'…and gone in the cloud');r=await reads('A');ok(r<10,'A reads for this',r);

console.log('S3 device was closed while others worked');
await sleep(800);await A.close();await sleep(300);
for(const k of ['010','011','012','013','014'])await Bd.set('items/i'+k,{v:'edited'});
for(const k of ['020','021','022'])await Bd.del('items/i'+k);
await Bd.set('items/n2',{v:2});await Bd.set('items/n3',{v:3});
await Bd.del('items/i030');await sleep(3200);await Bd.set('items/i030',{v:'again'});await sleep(1500);
await admin('zero');await A.open();await sleep(2500);
ok((await A.get('items/i012'))?.v==='edited','edits arrived');ok((await A.get('items/i021'))===null&&(await A.get('items/i020'))===null,'deletions arrived');ok((await A.get('items/n3'))?.v===3,'new records arrived');
ok((await A.get('items/i030'))?.v==='again','deleted then made again → present with the new value');r=await reads('A');ok(r<30,'reads to catch up',r);
let cloud=(await admin('dump')).paths.filter(p=>/^items\//.test(p)).length;i=await A.info();ok(i.by.items===cloud,'A items = cloud items',[i.by.items,cloud]);

console.log('S4 deletion by an old-version device (no dels note)');
await sleep(800);await A.close();await admin('rawdel',{p:'items/i040'});await A.open();await sleep(1500);
ok(!!(await A.get('items/i040')),'still on A before the full check (expected)');
await Bd.set('items/r1',{v:1});await sleep(1200);ok(!!(await A.get('items/r1')),'recent record on A');await admin('rawdel',{p:'items/r1'});await sleep(8500);ok((await A.get('items/r1'))===null,'recent record deleted the old way → A asked the cloud and removed it');
let fr=await A.p.evaluate(()=>window.nxCloudSync.full());await sleep(300);ok(fr===true&&(await A.get('items/i040'))===null,'full check removed it');
ok((await A.p.evaluate(()=>window.nxCloudSync.trash().map(x=>x.p))).includes('items/i040'),'…and kept a copy in the safety bin');
i=await A.info();cloud=(await admin('dump')).paths;const cnt=c=>cloud.filter(p=>p.startsWith(c+'/')).length;ok(i.by.items===cnt('items')&&i.by.ledger===100,'A matches the cloud after the full check',{items:i.by.items,ledger:i.by.ledger});

console.log('S5 PC app coming from the old way');
const C=await dev('C',{pc:true});await C.p.goto(B+'/pc.html?sync=legacy');await C.p.waitForFunction('window.ready===true');await sleep(2500);i=await C.info();
ok(i.mode==='legacy'&&i.by.activity===500,'PC in the old way has everything',{mode:i.mode,docs:i.docs});
await C.p.evaluate(()=>{const d=JSON.parse(localStorage.getItem('pcdb'));d['items/ghost']={v:'ghost'};d['items/i050']={v:'stale'};localStorage.setItem('pcdb',JSON.stringify(d))});
await admin('zero');await C.open();await sleep(6500);i=await C.info();cloud=(await admin('dump')).paths;
ok(i.mode==='delta'&&i.local==='file','PC now in delta mode',i.mode);ok((await C.get('items/ghost'))===null,'a record the cloud does not have was removed');ok((await C.get('items/i050'))?.v==='orig','a stale record was corrected');
ok(i.docs===cloud.length,'PC = cloud',[i.docs,cloud.length]);ok(i.meta&&i.meta.full>0,'full check recorded');
await sleep(800);await admin('zero');await C.open();await sleep(2000);r=await reads('C');ok(r<=30,'PC second start: only what changed in the last 2 hours',r);

console.log('S6 old-way device and new-way device together');
const D=await dev('D',{q:''});await D.open();await sleep(2500);i=await D.info();ok(i.mode==='legacy'&&i.by.activity===500,'D uses the old way by default',i.mode);
await D.del('items/i060');await sleep(5000);ok((await A.get('items/i060'))===null,'old-way device deleted → new-way device removed it');
ok((await admin('dump')).paths.some(p=>p.startsWith('dels/')),'a dels note exists in the cloud');
await A.del('items/i061');await sleep(1500);ok((await D.get('items/i061'))===null,'new-way device deleted → old-way device removed it');
await A.set('items/i062',{v:'A2'});await sleep(1200);ok((await D.get('items/i062'))?.v==='A2','edit new → old');await D.set('items/i063',{v:'D2'});await sleep(1200);ok((await A.get('items/i063'))?.v==='D2','edit old → new');

console.log('S7 device away for more than two weeks');
await sleep(800);await A.close();await A.p.goto(B+'/t.html?x');let m=JSON.parse(await A.ls('nxSyncMeta'));m.seen=Date.now()-20*864e5;await A.ls('nxSyncMeta',JSON.stringify(m));
await admin('rawdel',{p:'items/i070'});await admin('zero');await A.open();await sleep(1500);i=await A.info();r=await reads('A');cloud=(await admin('dump')).paths;
ok((await A.get('items/i070'))===null,'started fresh: old leftovers gone');ok(i.by.items===cloud.filter(p=>p.startsWith('items/')).length&&!i.by.activity&&!i.by.ledger,'fresh copy = working data',i.by);ok(r>250&&r<400,'reads = one load of the working data',r);

console.log('S8 switching everyone from the admin panel');
ok((await D.ls('nxSyncCfg'))===null,'D has no setting yet');await Bd.set('meta/appsettings',{otp:false,sync:'delta'});await sleep(1500);
ok((await D.ls('nxSyncCfg'))==='delta','setting reached the old-way device');await D.open('');await sleep(1500);i=await D.info();ok(i.mode==='delta','after a restart it uses the new way',i.mode);
await Bd.set('meta/appsettings',{otp:false,sync:'legacy'});await sleep(1500);await D.open('');await sleep(2500);i=await D.info();ok(i.mode==='legacy'&&i.by.activity===500,'switched back → old way again, complete',i.mode);

console.log('S9 offline');
await sleep(800);await A.ls('off','1');await A.open();await sleep(700);i=await A.info();ok(i.docs>300,'opens from its own copy with no internet',i.docs);
await A.set('items/off1',{v:'offline'});await sleep(600);await A.open();await sleep(500);ok((await A.get('items/off1'))?.v==='offline','offline change kept over a restart');
ok(!(await admin('dump')).paths.includes('items/off1'),'not in the cloud yet');await A.ls('off',null);await A.open();await sleep(2000);ok((await admin('dump')).paths.includes('items/off1'),'online again → sent to the cloud');

console.log('S9b app files without the newer cloud functions → stays on the old way');
const E2=await dev('E');await E2.cx.addInitScript('window.__noWhere=true');await E2.open();await sleep(2500);i=await E2.info();ok(i.mode==='legacy'&&i.by.items>290,'falls back to the old way and works',{mode:i.mode,items:i.by.items});
console.log('S10 final: every device equals the cloud');
await sleep(1500);const full=(await admin('dumpfull')).docs;
await Bd.p.evaluate(()=>window.nxCloudSync.full());await C.p.evaluate(()=>window.nxCloudSync.full());await sleep(400);
for(const d of [A,Bd,C]){const diff=await d.p.evaluate(async full=>{const bad=[];for(const p in full){const c=p.split('/')[0];if(['activity','ledger','saleslog','workreports','dels','usage'].includes(c))continue;const s=await db.doc(p).get();if(!s.exists||JSON.stringify(s.data())!==JSON.stringify(full[p]))bad.push(p)}const mine=(await Promise.all(['items','users','zz','printhist','meta'].map(c=>db.collection(c).get()))).flatMap((s,k)=>s.docs.map(x=>['items','users','zz','printhist','meta'][k]+'/'+x.id));mine.forEach(p=>{if(!(p in full))bad.push('extra:'+p)});return bad},full);ok(diff.length===0,d.name+' has exactly the cloud\'s working data',diff.slice(0,6))}
console.log(fails?('\n'+fails+' FAILED'):'\nALL PASSED');await br.close();process.exit(0)})().catch(e=>{console.log('CRASH',e.message.slice(0,500));process.exit(1)});

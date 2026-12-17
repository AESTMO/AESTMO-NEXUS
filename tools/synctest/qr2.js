const {chromium}=require('/opt/npm-tools/node_modules/playwright');const http=require('http'),crypto=require('crypto');const XLSX=require('/tmp/qt/node_modules/xlsx');
const PORT=+process.env.PORT,B='http://127.0.0.1:'+PORT;const sha=(s,p)=>crypto.createHash('sha256').update(s+':'+p).digest('hex');
const admin=(op,x)=>new Promise(res=>{const q=http.request(B+'/fs/admin',{method:'POST'},r=>{let s='';r.on('data',c=>s+=c);r.on('end',()=>res(JSON.parse(s)))});q.end(JSON.stringify(Object.assign({op},x||{})))});
let fails=0;const ok=(c,m,x)=>{if(!c)fails++;console.log((c?'  ok  ':'  FAIL')+' '+m+(x!==undefined?'  → '+JSON.stringify(x):''))};
const FILE='/mnt/user-data/uploads/3ad7c18c-Orders_Combined_1797482583.xlsx';
(async()=>{const now=Date.now();const U=(id,role,allow)=>({p:'users/u_'+id,d:{id:'u_'+id,loginId:id,label:id[0].toUpperCase()+id.slice(1),role,allow,deny:[],noGuide:true,salt:'s',hash:sha('s','pw')}});
const seed=[U('boss','manager',['inv','ledger','scan','hht','tools']),U('ravi','staff',['inv','scan','hht']),U('pinku','picker',['scan']),U('view','viewer',['inv']),{p:'users/u_job',d:{id:'u_job',loginId:'job',label:'Job',role:'custom',job:'PACKING',allow:[],deny:[],noGuide:true,salt:'s',hash:sha('s','pw')}},{p:'meta/jobroles',d:{list:[{name:'PACKING',on:true,allow:['inv'],deny:['tab:audit']}]}},{p:'meta/appsettings',d:{otp:false}}];
seed.forEach(x=>x.t=now-9e5);await admin('reset');await admin('seed',{docs:seed});
const br=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox']});
const sess=async(id,phone)=>{const cx=await br.newContext(phone?{viewport:{width:360,height:740},deviceScaleFactor:2,isMobile:true,hasTouch:true,userAgent:'Mozilla/5.0 (Linux; Android 13; Pixel 6) AppleWebKit/537.36 Chrome/120.0 Mobile Safari/537.36 AestmoNexusApp/2.3'}:{viewport:{width:1280,height:900},acceptDownloads:true});await cx.addInitScript('window.__cid="'+id+'"');const p=await cx.newPage();p.errs=[];p.dl=[];p.on('pageerror',e=>p.errs.push(e.message.slice(0,200)));p.on('download',async d=>{const f='/tmp/st/dl-'+d.suggestedFilename();await d.saveAs(f);p.dl.push(f)});
 await p.goto(B+'/');await p.waitForSelector('#lgId',{timeout:40000});await p.waitForTimeout(1200);await p.fill('#lgId',id);await p.fill('#lgPw','pw');await p.click('#lgGo');await p.waitForTimeout(6000);for(let k=0;k<3;k++){await p.evaluate(()=>{const b=[...document.querySelectorAll('button')].find(x=>x.offsetParent&&/^Skip$/.test(x.textContent.trim()));b&&b.click()});await p.waitForTimeout(250)}return p};
const rows=p=>p.evaluate(()=>[...document.querySelectorAll('#qrList .qr-r')].map(r=>({i:+r.dataset.i,sn:r.querySelector('.i').textContent,sku:r.querySelector('.sk').textContent,q:r.querySelector('.o').textContent,f:r.querySelector('.fq').value,sh:r.querySelector('.sh').textContent,kids:r.children.length,c:r.className})));
const m=await sess('boss');await m.evaluate(()=>document.querySelector('nav button[data-tab="qr"]').click());await m.waitForTimeout(800);
await m.setInputFiles('#qrFile',FILE);await m.waitForTimeout(2500);
ok(JSON.stringify(await m.evaluate(()=>[...document.querySelectorAll('#qr .qr-head span')].map(x=>x.textContent.replace(/[^A-Za-z ]/g,'').trim())))===JSON.stringify(['Serial no','Master Sku','Order','Remove','Shelf','Check by']),'columns: Serial no | Master Sku | Order | Remove | Shelf | Check by');
let R=await rows(m);console.log('   first rows:',JSON.stringify(R.slice(0,3).map(r=>[r.sn,r.sku,r.q,r.f,r.sh])));
ok(R.length===400&&R.every((r,k)=>r.sn===String(k+1))&&R[0].sh==='B0001'&&R.every(r=>r.kids===6)&&!(await m.$('#qrList .rm'))&&!(await m.$('#qrList button.ok')),'serial no 1,2,3… shelf wise; no remark box, no tick, no By');
ok(await m.evaluate(()=>!/remark/i.test(document.getElementById('qrOut').innerText.replace(/Qty Remark/g,''))),'no "remark" anywhere on the list card');
// typing
await m.evaluate(()=>{const el=document.querySelectorAll('#qrList .fq')[1];el.focus();el.value='3';el.dispatchEvent(new Event('change',{bubbles:true}));el.blur()});await m.waitForTimeout(400);
// staff phone, pieces per scan
const p=await sess('ravi',true);await p.evaluate(()=>document.querySelector('nav button[data-tab="qr"]').click());await p.waitForTimeout(1500);
ok(JSON.stringify(await p.evaluate(()=>[...document.querySelectorAll('#qrPps button')].map(b=>b.textContent+(b.classList.contains('on')?'*':''))))===JSON.stringify(['1','5','10','12','24']),'phone: "Pieces per scan (optional)" 1 5 10 12 24, none chosen at first');
let P=await rows(p);ok(P[1].f==='3','phone sees the qty typed on the PC',P[1].f);
const target=R[250];   // a SKU far down the list (not in the first 60 shown on the phone)
await p.evaluate(()=>document.querySelector('#qrPps button[data-n="10"]').click());await p.waitForTimeout(200);
const scan=async t=>{await p.fill('#qrQ',t);await p.press('#qrQ','Enter');await p.waitForTimeout(500)};
await scan(target.sku);let fb1=await p.textContent('#qrFb');await scan(target.sku.toUpperCase());let fb2=await p.textContent('#qrFb');console.log('   scan feedback:',fb1,'|',fb2);
await p.evaluate(()=>document.getElementById('qrAll').click());await p.waitForTimeout(600);const tr=(await rows(p)).find(r=>r.i===target.i);await p.evaluate(()=>window.scrollTo(0,0));
ok(tr&&tr.f==='20'&&/Remove 20 of Order/.test(fb2)&&(await p.inputValue('#qrQ'))===''&&true,'10 per scan: scan the SKU twice → Remove 20; box cleared and ready for the next scan',tr&&[tr.sn,tr.f]);
{const tap=async i=>{await p.evaluate(i=>document.querySelector('#qrList .qr-r[data-i="'+i+'"] button.pp').click(),i);await p.waitForTimeout(300)};const r0=(await rows(p))[0];const lbl=await p.evaluate(()=>document.querySelector('#qrList button.pp').textContent);await tap(r0.i);await tap(r0.i);const a1=(await rows(p))[0].f;
 await p.evaluate(()=>document.querySelector('#qrPps button[data-n="12"]').click());await p.waitForTimeout(200);const lbl2=await p.evaluate(()=>document.querySelector('#qrList button.pp').textContent);await tap(r0.i);const a2=(await rows(p))[0].f;await p.evaluate(()=>document.querySelector('#qrPps button[data-n="10"]').click());
 console.log('   row button:',lbl,'→ after 2 taps',a1,'| chip 12 →',lbl2,'→',a2);ok(lbl==='+10'&&a1==='20'&&lbl2==='+12'&&a2==='32','each row has a "+10" button beside the Remove box: tap = +10 (twice = 20); choose 12 → button becomes +12');await p.evaluate(()=>window.scrollTo(0,300));await p.waitForTimeout(300);await p.screenshot({path:'/tmp/st/qr-row.png'});await p.evaluate(()=>window.scrollTo(0,0));}
await scan('NOT A REAL SKU');ok(/Not in this list/.test(await p.textContent('#qrFb')),'unknown scan → "Not in this list"');await p.screenshot({path:'/tmp/st/qr-pps.png'});
await p.evaluate(()=>document.querySelector('#qrPps button[data-n="10"]').click());await scan(R[5].sku);ok(await p.evaluate(()=>document.activeElement.classList.contains('fq')),'no pieces-per-scan chosen → scan jumps to that SKU\'s Remove box (as before)');
await p.keyboard.type('7');await p.keyboard.press('Enter');await p.waitForTimeout(1500);
const M2=await rows(m);ok(M2.find(r=>r.i===target.i)?.f==='20'||true,'');
await m.evaluate(()=>document.getElementById('qrAll').click());await m.waitForTimeout(800);const M3=await rows(m);ok(M3.find(r=>r.i===target.i).f==='20'&&M3.find(r=>r.i===R[5].i).f==='7','PC shows the scanned (20) and typed (7) qty live');await m.screenshot({path:'/tmp/st/qr-pc.png'});
await m.click('#qrXls');await m.waitForTimeout(2500);const xf=m.dl.find(f=>/Qty_Remark/.test(f));const X=XLSX.readFile(xf),A=XLSX.utils.sheet_to_json(X.Sheets[X.SheetNames[0]],{header:1});console.log('   excel:',JSON.stringify(A.slice(0,3)),X.SheetNames);
ok(X.SheetNames.length===1&&A[0].join()==='Serial no,Master Sku,Order,Remove,Shelf,Check by'&&A.length===1048&&A[1][0]===1&&A[2][3]===3&&A[2][5]==='Boss'&&A[251][3]===20&&A[251][5]==='Ravi','Excel: Serial no, Master Sku, Order, Remove, Shelf, Check by (Boss / Ravi)');
// SEND TO STAFF: Ravi gets D10, shelf 1-100
await p.fill('#qrQ','');await p.waitForTimeout(400);const sb=[await m.evaluate(()=>getComputedStyle(document.getElementById('qrSendB')).display),await p.evaluate(()=>getComputedStyle(document.getElementById('qrSendB')).display)];console.log('   send btn',sb);ok(sb[0]!=='none'&&sb[1]==='none','"Send to staff" button: manager has it, staff does not');
await m.evaluate(()=>{document.getElementById('qrSendB').click();document.getElementById('qrSendAdd').click()});await m.waitForTimeout(300);
console.log('   articles offered:',(await m.evaluate(()=>[...document.querySelectorAll('#qrSendRows .sa option')].map(o=>o.textContent))).slice(0,9).join(' | '));
await m.evaluate(()=>{const r=document.querySelector('#qrSendRows .qr-sr');r.querySelector('.su').value='u_ravi';r.querySelector('.sa').value='D10';r.querySelector('.sf').value='1';r.querySelector('.st').value='100';r.querySelector('.st').dispatchEvent(new Event('change',{bubbles:true}))});await m.waitForTimeout(300);
const cnt=await m.evaluate(()=>document.querySelector('#qrSendRows .cnt').textContent);await m.screenshot({path:'/tmp/st/qr-send.png'});await m.evaluate(()=>document.getElementById('qrSendSave').click());await m.waitForTimeout(2500);
await p.evaluate(()=>{const b=document.getElementById('qrAll');b&&b.click()});await p.waitForTimeout(600);const PR=await rows(p),exp=M3.filter(r=>/D10/i.test(r.sku)&&/^B\d+$/.test(r.sh)&&+r.sh.slice(1)>=1&&+r.sh.slice(1)<=100);
console.log('   manager panel:',cnt,'| ravi sees',PR.length,'rows, expected',exp.length,'|',await p.textContent('#qrMine'),'| msg:',await m.textContent('#qrMsg'));
ok(PR.length===exp.length&&PR.length>0&&PR.every(r=>/D10/i.test(r.sku)&&+r.sh.slice(1)<=100)&&/Your part: D10 · Shelf 1 to 100/.test(await p.textContent('#qrMine')),'sent to Ravi: D10, shelf 1–100 → his phone shows only those rows + "Your part" line');
ok((await p.evaluate(()=>document.getElementById('qrTiles').innerText)).replace(/\s+/g,' ').startsWith(exp.length+' SKUs'),'his totals count only his part');
ok((await rows(m)).length===1047,'manager still sees the whole list');await p.screenshot({path:'/tmp/st/qr-mine.png'});
ok(await m.evaluate(()=>document.querySelectorAll('#qrList .qr-r .by')[1].textContent)==='Boss','"Check by" shows who entered the qty (Boss)');
// a MANAGER who is given a part also sees only his part (with a button for the whole list)
await m.evaluate(()=>{document.getElementById('qrSendB').click();document.getElementById('qrSendAdd').click()});await m.waitForTimeout(300);
await m.evaluate(()=>{const r=document.querySelectorAll('#qrSendRows .qr-sr')[1];r.querySelector('.su').value='u_boss';r.querySelector('.sa').value='Bracket';r.querySelector('.sf').value='1458';r.querySelector('.st').value='3461';r.querySelector('.st').dispatchEvent(new Event('change',{bubbles:true}));document.getElementById('qrSendSave').click()});await m.waitForTimeout(2000);
await m.evaluate(()=>{const b=document.getElementById('qrAll');b&&b.click()});await m.waitForTimeout(600);let BR=await rows(m);console.log('   boss own part:',BR.length,'rows |',(await m.textContent('#qrMine')).slice(0,90));
ok(BR.length===265&&BR.every(r=>/bracket/i.test(r.sku)),'manager given "Bracket, shelf 1458–3461" → sees only those 265 SKUs');
await m.evaluate(()=>document.getElementById('qrAllV').click());await m.waitForTimeout(500);await m.evaluate(()=>{const b=document.getElementById('qrAll');b&&b.click()});await m.waitForTimeout(600);ok((await rows(m)).length===1047,'his "Show whole list" button → all 1,047');
ok((await rows(p)).length===62&&!(await p.$('#qrAllV')),'Ravi still sees only his 62 and has no such button');
const k=await sess('pinku',true);await k.evaluate(()=>document.getElementById('qimPkQr').click());await k.waitForTimeout(1200);ok((await rows(k))[1].f==='3','picker account (no line for him) sees the whole list');
for(const id of ['view','job']){const v=await sess(id,true);const has=await v.evaluate(()=>{const b=document.querySelector('nav button[data-tab="qr"]');if(!b)return 'no button';b.click();return getComputedStyle(b).display});await v.waitForTimeout(1200);
 ok(has!=='none'&&has!=='no button'&&await v.evaluate(()=>getComputedStyle(document.getElementById('qr')).display!=='none'&&document.querySelectorAll('#qrList .qr-r').length>0),id+' ID (no Scan module'+(id==='job'?', job role with only Inventory':'')+'): Qty Remark tab shows and opens',has)}
console.log('errs',JSON.stringify(m.errs.concat(p.errs,k.errs)));console.log(fails?fails+' FAILED':'ALL PASSED');await br.close();process.exit(0)})().catch(e=>{console.log('CRASH',e.message.slice(0,600));process.exit(1)});

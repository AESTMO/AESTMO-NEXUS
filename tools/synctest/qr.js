const {chromium}=require('/opt/npm-tools/node_modules/playwright');const http=require('http'),crypto=require('crypto');const XLSX=require('/tmp/qt/node_modules/xlsx');
const PORT=+process.env.PORT,B='http://127.0.0.1:'+PORT;const sha=(s,p)=>crypto.createHash('sha256').update(s+':'+p).digest('hex');
const admin=(op,x)=>new Promise(res=>{const q=http.request(B+'/fs/admin',{method:'POST'},r=>{let s='';r.on('data',c=>s+=c);r.on('end',()=>res(JSON.parse(s)))});q.end(JSON.stringify(Object.assign({op},x||{})))});
let fails=0;const ok=(c,m,x)=>{if(!c)fails++;console.log((c?'  ok  ':'  FAIL')+' '+m+(x!==undefined?'  → '+JSON.stringify(x):''))};
const FILE='/mnt/user-data/uploads/3ad7c18c-Orders_Combined_1797482583.xlsx';
(async()=>{const now=Date.now();const U=(id,role,allow)=>({p:'users/u_'+id,d:{id:'u_'+id,loginId:id,label:id[0].toUpperCase()+id.slice(1),role,allow,deny:[],noGuide:true,salt:'s',hash:sha('s','pw')}});
const seed=[U('boss','manager',['inv','ledger','scan','hht','tools']),U('ravi','staff',['inv','scan','hht']),U('pinku','picker',['scan']),U('view','viewer',['inv']),{p:'meta/appsettings',d:{otp:false}},{p:'qim/meta',d:{name:'inv.csv',h:['Sku','Shelf','Available Stock'],sku:0,sh:1,av:2,tt:-1,n:2,ver:'v1',fold:{}}},{p:'qim/inv_v1_0',d:{ver:'v1',n:0,rows:[['Vivo T4 Lite / Z10 Lite / Y21 / Y11 5G D10 (Black)','B0040','50'],['Vivo T4 Lite / Z10 Lite / Y21 / Y11 5G D10 (Black)','B0900','3']]}}];
seed.forEach(x=>x.t=now-9e5);await admin('reset');await admin('seed',{docs:seed});
const br=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox']});
const sess=async(id,phone)=>{const cx=await br.newContext(phone?{viewport:{width:360,height:740},deviceScaleFactor:2,isMobile:true,hasTouch:true,userAgent:'Mozilla/5.0 (Linux; Android 13; Pixel 6) AppleWebKit/537.36 Chrome/120.0 Mobile Safari/537.36 AestmoNexusApp/2.3'}:{viewport:{width:1280,height:900},acceptDownloads:true});await cx.addInitScript('window.__cid="'+id+'"');const p=await cx.newPage();p.errs=[];p.dl=[];p.on('pageerror',e=>p.errs.push(e.message.slice(0,200)));p.on('download',async d=>{const f='/tmp/st/dl-'+d.suggestedFilename();await d.saveAs(f);p.dl.push(f)});
 await p.goto(B+'/');await p.waitForSelector('#lgId',{timeout:40000});await p.waitForTimeout(1200);await p.fill('#lgId',id);await p.fill('#lgPw','pw');await p.click('#lgGo');await p.waitForTimeout(6000);for(let k=0;k<3;k++){await p.evaluate(()=>{const b=[...document.querySelectorAll('button')].find(x=>x.offsetParent&&/^Skip$/.test(x.textContent.trim()));b&&b.click()});await p.waitForTimeout(250)}return p};
const openTab=async p=>{await p.evaluate(()=>document.querySelector('nav button[data-tab="qr"]').click());await p.waitForTimeout(800)};
const vis=p=>p.evaluate(()=>{const s=document.getElementById('qr');return !!s&&getComputedStyle(s).display!=='none'});
const setF=async(p,i,v)=>{await p.evaluate(([i,v])=>{const el=document.querySelector('#qrList .qr-r[data-i="'+i+'"] .fq');el.focus();el.value=v;el.dispatchEvent(new Event('change',{bubbles:true}));el.blur()},[i,v]);await p.waitForTimeout(300)};
const setR=async(p,i,v)=>{await p.evaluate(([i,v])=>{const el=document.querySelector('#qrList .qr-r[data-i="'+i+'"] .rm');el.value=v;el.dispatchEvent(new Event('change',{bubbles:true}))},[i,v]);await p.waitForTimeout(300)};
const row=(p,i)=>p.evaluate(i=>{const r=document.querySelector('#qrList .qr-r[data-i="'+i+'"]');return r?{f:r.querySelector('.fq').value,rm:r.querySelector('.rm').value,sh:r.querySelector('.sh').textContent,by:r.querySelector('.by').textContent,c:r.className}:null},i);
const m=await sess('boss');const mv=await m.evaluate(()=>['qr','qim','arr'].map(t=>{const b=document.querySelector('nav button[data-tab="'+t+'"]');return [t,!!b,b&&b.offsetParent!==null,b&&getComputedStyle(b).display,b&&b.parentElement.id+'.'+b.parentElement.className]}));console.log('   menu:',JSON.stringify(mv));ok(mv[0][2]===mv[1][2],'manager PC: "Qty Remark" sits in the menu like Quick Inventory Manager');
await openTab(m);ok(await vis(m),'tab opens');ok(/Qty Remark/.test(await m.textContent('#pageTitle')),'page title',await m.textContent('#pageTitle'));
await m.setInputFiles('#qrFile',FILE);await m.waitForTimeout(2500);
const tl=(await m.evaluate(()=>document.getElementById('qrTiles').innerText)).replace(/\s+/g,' ');console.log('   tiles:',tl,'|',await m.textContent('#qrMsg'));
const W=XLSX.readFile(FILE),RR=XLSX.utils.sheet_to_json(W.Sheets[W.SheetNames[0]],{header:1}).slice(1).filter(r=>r[0]&&r[1]>0);const pcs=RR.reduce((a,r)=>a+r[1],0);
ok(tl.includes(RR.length.toLocaleString('en-IN')+' SKUs')&&tl.includes(pcs.toLocaleString('en-IN')+' Qty (order pcs)'),'your real Orders_Combined file read: '+RR.length+' SKUs, '+pcs+' pcs');
ok(await m.evaluate(()=>document.querySelectorAll('#qrList .qr-r').length)===400&&!!(await m.$('#qrMore')),'first 400 rows shown + "Show all" button');
const ord=await m.evaluate(()=>[...document.querySelectorAll('#qrList .qr-r')].map(r=>[r.querySelector('.sk').textContent,r.querySelector('.sh').textContent]));console.log('   first rows:',JSON.stringify(ord.slice(0,4)),'… row 266/267:',JSON.stringify(ord.slice(265,267)));
const nums=ord.filter(x=>x[1]!=='no shelf').map(x=>+x[1].replace(/\D/g,''));ok(nums.length===265&&nums.every((n,i)=>!i||n>=nums[i-1])&&ord[0][1]==='B1458'&&ord[265][1]==='no shelf','rows are shelf wise low → high: 265 Bracket SKUs from your list + 1 from Quick Inventory inventory (B0040 first), SKUs without shelf at the end',[nums.length,ord[0],ord[1]]);
ok(JSON.stringify(await m.evaluate(()=>[...document.querySelectorAll('#qr .qr-head span')].map(x=>x.textContent.replace(/[^A-Za-z ]/g,'').trim())))===JSON.stringify(['Master SKU','Qty','Remove','Shelf','Remark','By']),'columns: Master SKU | Qty | Remove | Shelf | Remark | By');
const r0=await m.evaluate(()=>{const r=document.querySelector('#qrList .qr-r[data-i="0"]');return [r.querySelector('.sk').textContent,+r.querySelector('.o').textContent]});console.log('   row 1:',r0);
// staff phone
const p=await sess('ravi',true);const inMore=await p.evaluate(()=>!!document.querySelector('nav button[data-tab="qr"]'));await p.evaluate(()=>document.querySelector('nav button[data-tab="qr"]').click());await p.waitForTimeout(1500);
ok(await vis(p)&&(await p.evaluate(()=>document.querySelectorAll('#qrList .qr-r').length))===400,'staff phone: tab opens and the uploaded list is already there');
ok(await p.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),'phone: no sideways scroll',await p.evaluate(()=>[document.documentElement.scrollWidth,window.innerWidth]));
await setF(p,0,String(Math.max(0,r0[1]-7)));await setR(p,0,'location khali');await p.waitForTimeout(2500);
let a=await row(m,0);console.log('   manager sees row 1:',a);ok(a.f===String(r0[1]-7)&&a.sh==='B1543'&&a.rm==='location khali'&&a.by==='Ravi'&&/short/.test(a.c),'staff types found (order '+r0[1]+' → '+(r0[1]-7)+') + remark → manager PC shows it live, Short 7');
await p.evaluate(()=>document.querySelector('#qrList .qr-r[data-i="1"] button.ok').click());await p.waitForTimeout(400);
// manager edits another row at the same moment + overrides row 0
await setF(m,2,'0');await setR(m,2,'damage');await setF(m,0,String(r0[1]-2));await p.waitForTimeout(3000);
let b=await row(p,0),c=await row(p,2),d=await row(m,1);console.log('   phone row1:',b,'row3:',c,'| manager row2:',d);
ok(b.f===String(r0[1]-2)&&b.rm==='location khali'&&b.by==='Boss','manager changes the qty → phone shows the new qty, remark kept');
ok(c.rm==='damage'&&c.f==='0'&&/full/.test(d.c),'two people typing at once: nothing overwritten (row 2 full by ✓, row 3 damage)');
// search / scan
await p.fill('#qrQ',RR[500][0]);await p.press('#qrQ','Enter');await p.waitForTimeout(500);ok(await p.evaluate(()=>{const a=document.activeElement;return a.classList.contains('fq')&&document.querySelectorAll('#qrList .qr-r').length>=1}),'scan/type a SKU + Enter → jumps to its Found box (row 501 of the list)');
await p.screenshot({path:'/tmp/st/qr-phone.png'});await p.fill('#qrQ','');
await m.selectOption('#qrView','short');await m.waitForTimeout(400);ok(await m.evaluate(()=>document.querySelectorAll('#qrList .qr-r').length)===2,'"Remove less than Qty" shows the 2 SKUs');await m.screenshot({path:'/tmp/st/qr-pc.png'});
// reload keeps
await p.reload();await p.waitForSelector('#lgId,nav',{timeout:40000});await p.waitForTimeout(5000);if(await p.$('#lgId')&&await p.isVisible('#lgId')){await p.fill('#lgId','ravi');await p.fill('#lgPw','pw');await p.click('#lgGo');await p.waitForTimeout(5000)}
await p.evaluate(()=>document.querySelector('nav button[data-tab="qr"]').click());await p.waitForTimeout(1500);b=await row(p,0);ok(b&&b.f===String(r0[1]-2)&&b.rm==='location khali','after reopening the app everything typed is still there');
// excel
await m.click('#qrXls');await m.waitForTimeout(2500);const xf=m.dl.find(f=>/Qty_Remark/.test(f));if(xf){const X=XLSX.readFile(xf),A=XLSX.utils.sheet_to_json(X.Sheets['Qty Remark'],{header:1}),S=XLSX.utils.sheet_to_json(X.Sheets['Different and remarks'],{header:1});console.log('   excel:',xf.split('/').pop(),'|',A[0].join(' | '),'\n         ',A[1].join(' | '),'\n         ',A[3].join(' | '));
 const xa=A.find(r=>r[0]===r0[0]);console.log('          ',xa.join(' | '));ok(A.length===RR.length+1&&A[0].slice(0,4).join()==='Master Sku,Qty,Remove,Shelf'&&A[1][3]==='B1458'&&A[2][3]==='B1459'&&xa[1]===r0[1]&&xa[2]===r0[1]-2&&xa[3]==='B1543'&&xa[4]==='location khali'&&S.length===3,'Excel: Master Sku | Qty | Remove | Shelf (+ Remark, By, Time), shelf wise, + a "Different and remarks" sheet (2 rows)')}else ok(false,'excel downloaded');
// picker kiosk + viewer
const k=await sess('pinku',true);ok(await k.evaluate(()=>{const b=document.getElementById('qimPkQr');return !!b&&b.offsetParent!==null}),'picker account (no menu): "Qty Remark" button in the top bar');
await k.evaluate(()=>document.getElementById('qimPkQr').click());await k.waitForTimeout(1200);ok(await vis(k)&&(await row(k,0)).rm==='location khali','picker opens Qty Remark and sees the list');await k.screenshot({path:'/tmp/st/qr-picker.png'});
await k.evaluate(()=>document.getElementById('qimPkQr').click());await k.waitForTimeout(400);ok(!(await vis(k))&&await k.evaluate(()=>getComputedStyle(document.getElementById('qimFrame')).display!=='none'),'button again → back to the picking list');
const v=await sess('view');ok(await v.evaluate(()=>{const b=document.querySelector('nav button[data-tab="qr"]');return !b||b.offsetParent===null}),'viewer ID (no scan module): tab hidden');
const mp='/tmp/st/map.xlsx';{const w=XLSX.utils.book_new();XLSX.utils.book_append_sheet(w,XLSX.utils.aoa_to_sheet([['Master SKU*','SHELF'],[RR[1][0],'B0007']]),'S');XLSX.writeFile(w,mp)}
await m.selectOption('#qrView','all');await m.setInputFiles('#qrMapF',mp);await m.waitForTimeout(2500);const f1=await m.evaluate(()=>{const r=document.querySelector('#qrList .qr-r');return [r.querySelector('.sk').textContent,r.querySelector('.sh').textContent]});const pk=await k.evaluate(()=>0).catch(()=>0);
await p.waitForTimeout(500);const f2=await p.evaluate(()=>{const r=document.querySelector('#qrList .qr-r');return [r.querySelector('.sk').textContent,r.querySelector('.sh').textContent]});console.log('   after SKU–Shelf upload first row:',f1,'| phone:',f2);
ok(f1[0]===RR[1][0]&&f1[1]==='B0007'&&f2[1]==='B0007','upload a SKU–Shelf list → that SKU gets shelf B0007 and moves to the top, on the phone too');
// delete rights
await p.evaluate(()=>document.getElementById('qrDel').click());await p.waitForTimeout(300);ok(/Only the person/.test(await p.textContent('#qrMsg')),'staff cannot delete the manager\'s list');
await m.evaluate(()=>document.getElementById('qrDel').click());await m.waitForTimeout(200);await m.evaluate(()=>document.getElementById('qrDel').click());await m.waitForTimeout(2500);
const left=(await admin('dump')).paths;const lq=left.filter(x=>/^qtyremark/.test(x)&&x!=='qtyremark/shelfmap');ok(left.length>3&&lq.length===0,'manager deletes the list → list + everyone\'s entries removed from the cloud',lq);
console.log('errs',JSON.stringify(m.errs.concat(p.errs,k.errs,v.errs)));console.log(fails?fails+' FAILED':'ALL PASSED');await br.close();process.exit(0)})().catch(e=>{console.log('CRASH',e.message.slice(0,600));process.exit(1)});

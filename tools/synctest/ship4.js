const {chromium}=require('/opt/npm-tools/node_modules/playwright');const http=require('http'),crypto=require('crypto'),fs=require('fs');
const PORT=+process.env.PORT,B='http://127.0.0.1:'+PORT;const sha=(s,p)=>crypto.createHash('sha256').update(s+':'+p).digest('hex');
const admin=(op,x)=>new Promise(res=>{const q=http.request(B+'/fs/admin',{method:'POST'},r=>{let s='';r.on('data',c=>s+=c);r.on('end',()=>res(JSON.parse(s)))});q.end(JSON.stringify(Object.assign({op},x||{})))});
const OUT='/tmp/ship/out/',SRC='/mnt/user-data/uploads/b7f1eb82-Bulk_Shipment_Format.csv';
(async()=>{const now=Date.now(),AL=['inv','ledger','scan','hht','reorder','returns','reviews','upload','tools'];
await admin('reset');await admin('seed',{docs:[{p:'users/u_boss',d:{id:'u_boss',loginId:'boss',label:'Boss',role:'owner',allow:AL,deny:[],noGuide:true,salt:'s',hash:sha('s','pw')},t:now-9e5},{p:'meta/appsettings',d:{otp:false},t:now-9e5}]});
const br=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox']});const cx=await br.newContext({viewport:{width:1400,height:900},acceptDownloads:true});await cx.addInitScript('window.__cid="sh"');const p=await cx.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message.slice(0,200)));
await p.goto(B+'/');await p.waitForSelector('#lgId',{timeout:40000});await p.waitForTimeout(1200);await p.fill('#lgId','boss');await p.fill('#lgPw','pw');await p.click('#lgGo');await p.waitForTimeout(5500);
for(let k=0;k<3;k++){await p.evaluate(()=>{const b=[...document.querySelectorAll('button')].find(x=>x.offsetParent&&/^(Skip|Thank you)$/.test(x.textContent.trim()));b&&b.click()});await p.waitForTimeout(250)}
await p.evaluate(()=>document.querySelector('nav button[data-tab="ship"]').click());await p.waitForTimeout(700);
const dl=async(sel,name)=>{const [d]=await Promise.all([p.waitForEvent('download',{timeout:60000}),p.click(sel)]);await d.saveAs(OUT+name);return d.suggestedFilename()};
let ok=true;const chk=(c,m)=>{if(!c){ok=false;console.log('FAIL',m)}};
// 1 the user's own file
await p.setInputFiles('#spFile',SRC);await p.waitForTimeout(800);
const s=await p.evaluate(()=>{const s=NX_SHIP.state();return {n:s.rows.length,pcs:s.rows.reduce((a,r)=>a+r.qty,0),nocode:s.rows.filter(r=>!r.code).length,r0:s.rows[0]}});console.log(JSON.stringify(s));
chk(s.n===12&&s.pcs===200&&!s.nocode,'read own file');
console.log(await dl('#spBulkGo','bulk.csv'),'|',(await p.textContent('#spBulkMsg')).slice(0,120));
const a=fs.readFileSync(OUT+'bulk.csv','utf8').trim().split(/\r?\n/),b=fs.readFileSync(SRC,'utf8').split(/\r?\n/).map(l=>l.replace(/,+$/,'')).filter(Boolean);
chk(JSON.stringify(a)===JSON.stringify(b),'round trip equals the user file');if(JSON.stringify(a)!==JSON.stringify(b))console.log(a.slice(0,3),b.slice(0,3));
// 2 template round trip
console.log(await dl('[data-p="data"] [data-tpl="bulk"]','tpl-bulk.xlsx'));await p.setInputFiles('#spFile',OUT+'tpl-bulk.xlsx');await p.waitForTimeout(700);
chk(await p.evaluate(()=>NX_SHIP.state().rows.length)===2,'template reads');
// 3 box-wise list: listing ids remembered from file 1 -> one csv per box
await p.fill('#spPaste','FSN\tSKU\tQty\tBox\tWarehouse\nACCHM254HNCGW3YG\tAM_Moto Edge 70 Fusion 5G D10 (Black)\t30\tA1\tKR\nACCHP784Z5V7RVER\tAM_Realme_P4R_5G_D10_Black\t10\tA1\tKR\nACCHZAVZ5D9K3PGC\tAM_Moto_G37Power5G_D10_Black\t20\tA2\tKR\nACCH75AEGRMAS8HS\tAM_Redmi_Note11_D10_Black\t5\tA1\tWB');await p.click('#spRead');await p.waitForTimeout(400);
console.log(await dl('#spBulkGo','bulk.zip'),'|',(await p.textContent('#spBulkMsg')).slice(0,260));
require('child_process').execSync('cd '+OUT+' && rm -rf bulkz && mkdir bulkz && cd bulkz && unzip -q ../bulk.zip');
const fl=require('child_process').execSync('cd '+OUT+'bulkz && find . -type f | sort').toString().trim().split('\n');console.log(fl.join(' | '));chk(fl.length===3,'3 box files');
const k1=fs.readFileSync(OUT+'bulkz/'+fl[0],'utf8');console.log(k1.trim());chk(/ACCHM254HNCGW3YG,AM_Moto Edge 70 Fusion 5G D10 \(Black\),30,LSTACCHM254HNCGW3YGDNYUWV,282,100/.test(k1),'listing id remembered');
chk(/no LISTING ID/.test(await p.textContent('#spBulkMsg')),'warns about missing listing id');
console.log(ok?'ALL PASSED':'FAILED','errs',JSON.stringify(errs));await br.close();process.exit(0)})().catch(e=>{console.log('CRASH',e.message.slice(0,600));process.exit(1)});

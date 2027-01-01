const {chromium}=require('/opt/npm-tools/node_modules/playwright');const http=require('http'),crypto=require('crypto'),fs=require('fs'),cp=require('child_process');
const PORT=+process.env.PORT,B='http://127.0.0.1:'+PORT;const sha=(s,p)=>crypto.createHash('sha256').update(s+':'+p).digest('hex');
const admin=(op,x)=>new Promise(res=>{const q=http.request(B+'/fs/admin',{method:'POST'},r=>{let s='';r.on('data',c=>s+=c);r.on('end',()=>res(JSON.parse(s)))});q.end(JSON.stringify(Object.assign({op},x||{})))});
const OUT='/tmp/ship/out/',D='/tmp/ship/in/dec/Aestmo Chat Files Dec 2026/';
(async()=>{const now=Date.now();await admin('reset');await admin('seed',{docs:[{p:'users/u_boss',d:{id:'u_boss',loginId:'boss',label:'Boss',role:'owner',allow:['tools'],deny:[],noGuide:true,salt:'s',hash:sha('s','pw')},t:now-9e5},{p:'meta/appsettings',d:{otp:false},t:now-9e5}]});
const br=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox']});const cx=await br.newContext({viewport:{width:1400,height:900},acceptDownloads:true});await cx.addInitScript('window.__cid="sh"');const p=await cx.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message.slice(0,200)));
await p.goto(B+'/');await p.waitForSelector('#lgId',{timeout:40000});await p.waitForTimeout(1200);await p.fill('#lgId','boss');await p.fill('#lgPw','pw');await p.click('#lgGo');await p.waitForTimeout(5500);
for(let k=0;k<3;k++){await p.evaluate(()=>{const b=[...document.querySelectorAll('button')].find(x=>x.offsetParent&&/^(Skip|Thank you)$/.test(x.textContent.trim()));b&&b.click()});await p.waitForTimeout(250)}
await p.evaluate(()=>document.querySelector('nav button[data-tab="ship"]').click());await p.waitForTimeout(600);
let ok=true;const chk=(c,m)=>{console.log(c?'ok  ':'FAIL',m);if(!c)ok=false};
await p.fill('#spDate','2026-12-26');await p.setInputFiles('#spFile',D+'1 Tracking Excel/Aestmo Tracking 26-12-2026 KR WB HG MH.xlsx');await p.waitForTimeout(1200);
await p.click('#spTabs button[data-sp="fold"]');
let [d]=await Promise.all([p.waitForEvent('download',{timeout:60000}),p.click('#spRtdGo')]);await d.saveAs(OUT+'rtd.zip');console.log(d.suggestedFilename(),'|',await p.textContent('#spFoldMsg'));
cp.execSync('cd '+OUT+' && rm -rf rtdz && mkdir rtdz && cd rtdz && unzip -q ../rtd.zip');const fl=cp.execSync('cd '+OUT+'rtdz && find . -type f | sort').toString().trim().split('\n');chk(fl.length===25,'25 files '+fl.length);
const mine=fs.readFileSync(OUT+'rtdz/RTD CSV 26-12-2026/KR - A1 - 205355863.csv','utf8').replace(/\r/g,''),ref=fs.readFileSync(D+'2 RTD CSV/26-12-2026/KR - A1 - 205355863.csv','utf8').replace(/\r/g,'');chk(mine===ref,'same as the old RTD file');
// one box, changed size -> single csv
await p.click('#spTabs button[data-sp="data"]');await p.fill('#spPaste','FSN\tSKU\tQty\tBox\tWarehouse\tCID\nACCH6S4GUTZAGPYW\tAM_X\t60\tA1\tKR\t205355863');await p.click('#spRead');await p.click('#spTabs button[data-sp="fold"]');await p.fill('#spRW','14');
[d]=await Promise.all([p.waitForEvent('download',{timeout:60000}),p.click('#spRtdGo')]);await d.saveAs(OUT+'rtd1.csv');chk(d.suggestedFilename()==='KR - A1 - 205355863.csv','single file name');chk(/^1,26,17,11,14,20000,ACCH6S4GUTZAGPYW,60,A1$/m.test(fs.readFileSync(OUT+'rtd1.csv','utf8').replace(/\r/g,'')),'weight 14 used');
console.log(ok?'ALL PASSED':'FAILED','errs',JSON.stringify(errs));await br.close();process.exit(0)})().catch(e=>{console.log('CRASH',e.message.slice(0,600));process.exit(1)});

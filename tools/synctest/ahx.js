const {chromium}=require('/opt/npm-tools/node_modules/playwright');const http=require('http'),crypto=require('crypto');
const PORT=+process.env.PORT,B='http://127.0.0.1:'+PORT;const sha=(s,p)=>crypto.createHash('sha256').update(s+':'+p).digest('hex');
const admin=(op,x)=>new Promise(res=>{const q=http.request(B+'/fs/admin',{method:'POST'},r=>{let s='';r.on('data',c=>s+=c);r.on('end',()=>res(JSON.parse(s)))});q.end(JSON.stringify(Object.assign({op},x||{})))});
const OUT='/tmp/ship/out/';
(async()=>{const now=Date.now();await admin('reset');
const H=(id,at,bin,res,lines,m,x,w)=>({p:'audithist/'+id,d:{id,at,uid:'u_g',name:'GAGAN VARSHNEY · Warehouse Manager',bin,ok:0,missing:m,extra:x,wrong:w,res,lines},t:at});
await admin('seed',{docs:[{p:'users/u_boss',d:{id:'u_boss',loginId:'boss',label:'Boss',role:'owner',allow:['tools'],deny:[],noGuide:true,salt:'s',hash:sha('s','pw')},t:now-9e5},{p:'meta/appsettings',d:{otp:false},t:now-9e5},
 H('a1',now-6e5,'150','bad',[['Vivo V50 / V50 Pro Solid (Black)',0,10,'WRONG SHELF'],['Nothing Phone 3A Pro 5G Solid (Black)',180,170,'SHORT']],10,0,1),H('a2',now-5e5,'151','ok',[],0,0,0),H('a3',now-4e5,'152','bad',[['Poco M3 D10 (Black)',20,0,'MISSING']],20,0,0)]});
const br=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox']});const cx=await br.newContext({viewport:{width:1400,height:900},acceptDownloads:true});await cx.addInitScript('window.__cid="ah"');const p=await cx.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message.slice(0,200)));
await p.goto(B+'/');await p.waitForSelector('#lgId',{timeout:40000});await p.waitForTimeout(1200);await p.fill('#lgId','boss');await p.fill('#lgPw','pw');await p.click('#lgGo');await p.waitForTimeout(5500);
for(let k=0;k<3;k++){await p.evaluate(()=>{const b=[...document.querySelectorAll('button')].find(x=>x.offsetParent&&/^(Skip|Thank you)$/.test(x.textContent.trim()));b&&b.click()});await p.waitForTimeout(250)}
await p.evaluate(()=>document.querySelector('nav button[data-tab="audit"]').click());await p.waitForTimeout(2500);
console.log('info:',await p.textContent('#auHInfo'),'| row buttons:',await p.locator('[data-ahx]').count());
const X=require('/tmp/qt/node_modules/xlsx');let ok=true;const chk=(c,m)=>{console.log(c?'ok  ':'FAIL',m);if(!c)ok=false};
let [d]=await Promise.all([p.waitForEvent('download',{timeout:30000}),p.click('#auHXls')]);await d.saveAs(OUT+'ah-all.xlsx');console.log(d.suggestedFilename());
let a=X.utils.sheet_to_json(X.readFile(OUT+'ah-all.xlsx').Sheets.Mismatch,{header:1});console.log(JSON.stringify(a));
chk(a.length===4&&a[1][2]==='150'||a[1][2]===150,'3 lines, shelf 150 first');chk(a[1][3]==='Vivo V50 / V50 Pro Solid (Black)'&&a[1][4]===0&&a[1][5]===10&&a[1][6]===10&&a[1][7]==='WRONG SHELF','wrong shelf line');chk(a[2][6]===-10,'short diff -10');chk(a[3][2]==152||a[3][2]==='152','152 last');
[d]=await Promise.all([p.waitForEvent('download',{timeout:30000}),p.locator('[data-ahx="a3"]').click()]);await d.saveAs(OUT+'ah-one.xlsx');console.log(d.suggestedFilename());
a=X.utils.sheet_to_json(X.readFile(OUT+'ah-one.xlsx').Sheets.Mismatch,{header:1});chk(a.length===2&&a[1][3]==='Poco M3 D10 (Black)'&&a[1][6]===-20,'one shelf file');
chk(!(await p.evaluate(()=>document.querySelector('#auHTbl').textContent.includes('file 20, scanned 0'))),'row button does not open the row');
console.log(ok?'ALL PASSED':'FAILED','errs',JSON.stringify(errs));await br.close();process.exit(0)})().catch(e=>{console.log('CRASH',e.message.slice(0,600));process.exit(1)});

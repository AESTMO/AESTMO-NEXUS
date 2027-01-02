const {chromium}=require('/opt/npm-tools/node_modules/playwright');const http=require('http'),crypto=require('crypto');
const PORT=+process.env.PORT,B='http://127.0.0.1:'+PORT;const sha=(s,p)=>crypto.createHash('sha256').update(s+':'+p).digest('hex');
const admin=(op,x)=>new Promise(res=>{const q=http.request(B+'/fs/admin',{method:'POST'},r=>{let s='';r.on('data',c=>s+=c);r.on('end',()=>res(JSON.parse(s)))});q.end(JSON.stringify(Object.assign({op},x||{})))});
(async()=>{const now=Date.now();await admin('reset');await admin('seed',{docs:[{p:'users/u_boss',d:{id:'u_boss',loginId:'boss',label:'Boss',role:'owner',allow:['tools'],deny:[],noGuide:true,salt:'s',hash:sha('s','pw')},t:now-9e5},{p:'meta/appsettings',d:{otp:false},t:now-9e5}]});
const br=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox']});const cx=await br.newContext({viewport:{width:1400,height:1000}});await cx.addInitScript('window.__cid="ar"');const p=await cx.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message.slice(0,200)));
await p.goto(B+'/');await p.waitForSelector('#lgId',{timeout:40000});await p.waitForTimeout(1200);await p.fill('#lgId','boss');await p.fill('#lgPw','pw');await p.click('#lgGo');await p.waitForTimeout(5500);
for(let k=0;k<3;k++){await p.evaluate(()=>{const b=[...document.querySelectorAll('button')].find(x=>x.offsetParent&&/^(Skip|Thank you)$/.test(x.textContent.trim()));b&&b.click()});await p.waitForTimeout(250)}
await p.evaluate(()=>document.querySelector('button[data-tab="arr"]').click());await p.waitForTimeout(800);
let ok=true;const chk=(c,m)=>{console.log(c?'ok  ':'FAIL',m);if(!c)ok=false};
await p.setInputFiles('#arInv','/tmp/st/ar-inv.csv');await p.waitForTimeout(1200);
const add=async(s,q,a,c)=>{await p.fill('#arTS',s);await p.fill('#arTQ',String(q));await p.fill('#arTA',a||'');await p.fill('#arTC',c||'');await p.click('#arTAdd');await p.waitForTimeout(200)};
await add('Vivo V50 / V50 Pro Solid (Black)',120,'Solid');await p.fill('#arTS','Poco M3 D10 (Black)');await p.fill('#arTQ','30');await p.press('#arTQ','Enter');await p.waitForTimeout(200);
await add('Vivo V50 / V50 Pro Solid (Black)',30,'Solid');
console.log('info:',await p.textContent('#arFileI'),'| chips:',await p.evaluate(()=>[...document.querySelectorAll('#arTList span')].map(x=>x.textContent.replace('×','').trim()).join(' ; ')));
chk(/2 typed SKUs, 180 pcs/.test(await p.textContent('#arFileI')),'2 typed, same SKU merged to 150');
await p.selectOption('#arFloor','all');await p.evaluate(()=>{const b=[...document.querySelectorAll('#arr button')].find(x=>/Assign shelves/.test(x.textContent));b.click()});await p.waitForTimeout(800);
const R=await p.evaluate(()=>[...document.querySelectorAll('#arOut table tbody tr')].map(tr=>[...tr.children].map(td=>td.innerText.trim().replace(/\n/g,' / ')).join(' | ')));R.slice(0,6).forEach(r=>console.log('   ',r));
const txt=R.join('\n');chk(/Vivo V50/.test(txt)&&/Poco M3 D10/.test(txt),'both typed SKUs got shelves');chk(!(await p.evaluate(()=>{const m=document.getElementById('arMsg');return m&&m.style.display!=='none'&&/fee2e2|254, 226, 226/.test(m.style.background)})),'no error message');
// file upload keeps typed; remove chip
await p.setInputFiles('#arFile','/tmp/st/ar-new.csv');await p.waitForTimeout(1200);console.log('info:',await p.textContent('#arFileI'));chk(/\+ 2 typed SKUs/.test(await p.textContent('#arFileI')),'file + typed together');
await p.click('#arTList [data-art]');await p.waitForTimeout(200);chk(/\+ 1 typed SKU,/.test(await p.textContent('#arFileI')),'chip removed');
console.log(ok?'ALL PASSED':'FAILED','errs',JSON.stringify(errs));await br.close();process.exit(0)})().catch(e=>{console.log('CRASH',e.message.slice(0,600));process.exit(1)});

const {chromium}=require('/opt/npm-tools/node_modules/playwright');const http=require('http'),crypto=require('crypto'),fs=require('fs');
const PORT=+process.env.PORT,B='http://127.0.0.1:'+PORT;const sha=(s,p)=>crypto.createHash('sha256').update(s+':'+p).digest('hex');
const admin=(op,x)=>new Promise(res=>{const q=http.request(B+'/fs/admin',{method:'POST'},r=>{let s='';r.on('data',c=>s+=c);r.on('end',()=>res(JSON.parse(s)))});q.end(JSON.stringify(Object.assign({op},x||{})))});
(async()=>{const now=Date.now(),AL=['inv','ledger','scan','hht','reorder','returns','reviews','upload','tools'];
await admin('reset');await admin('seed',{docs:[{p:'users/u_boss',d:{id:'u_boss',loginId:'boss',label:'Boss',role:'owner',allow:AL,deny:[],noGuide:true,salt:'s',hash:sha('s','pw')},t:now-9e5},{p:'meta/appsettings',d:{otp:false},t:now-9e5}]});
fs.writeFileSync('/tmp/st/ar2-new.csv','CTN NO.,Model,Total,Qty in CTN,article\n1,AT_Vivo_V30_D10_Black,900,900,D10\n2,AT_Oppo_A5_D60_Blue,600,600,D60\n3,AT_Realme_C55_D75_Black,500,500,D75\n');
const br=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox']});const cx=await br.newContext({viewport:{width:1400,height:1000}});await cx.addInitScript('window.__cid="ar"');const p=await cx.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message.slice(0,150)));
await p.goto(B+'/');await p.waitForSelector('#lgId',{timeout:40000});await p.waitForTimeout(1200);await p.fill('#lgId','boss');await p.fill('#lgPw','pw');await p.click('#lgGo');await p.waitForTimeout(5500);
for(let k=0;k<3;k++){await p.evaluate(()=>{const b=[...document.querySelectorAll('button')].find(x=>x.offsetParent&&/^Skip$/.test(x.textContent.trim()));b&&b.click()});await p.waitForTimeout(250)}
await p.evaluate(()=>document.querySelector('button[data-tab="arr"]').click());await p.waitForTimeout(800);await p.setInputFiles('#arFile','/tmp/st/ar2-new.csv');await p.waitForTimeout(1500);
console.log('article boxes:',await p.evaluate(()=>[...document.querySelectorAll('#arLimBox input')].map(i=>i.dataset.la+' (empty → '+i.placeholder+')').join(', ')));
const run=async()=>{await p.click('#arGo');await p.waitForTimeout(1000);return p.evaluate(()=>{const by={};[...document.querySelectorAll('#arOut table tbody tr')].forEach(tr=>{const c=[...tr.children].map(td=>td.innerText.trim());const art=c[5],tot=c[6];(by[art]=by[art]||[]).push(c[1]+':'+c[4]+(tot?' ['+tot.replace(/\s+/g,' ')+']':''))});return Object.keys(by).map(a=>a+' → '+by[a].join(', ')).join('  |  ')})};
console.log('no article limits (all 400):',await run());
await p.fill('#arLimBox input[data-la="D60"]','250');await p.fill('#arLimBox input[data-la="D75"]','150');await p.evaluate(()=>document.querySelector('#arLimBox input[data-la="D75"]').dispatchEvent(new Event('change',{bubbles:true})));
console.log('D60=250, D75=150, D10 empty:',await run());await p.screenshot({path:'/tmp/st/arrival-limits.png'});
await p.reload();await p.waitForTimeout(6000);await p.evaluate(()=>document.querySelector('button[data-tab="arr"]').click());await p.waitForTimeout(500);await p.setInputFiles('#arFile','/tmp/st/ar2-new.csv');await p.waitForTimeout(1500);
console.log('after reopening, remembered:',await p.evaluate(()=>[...document.querySelectorAll('#arLimBox input')].map(i=>i.dataset.la+'='+(i.value||'(empty)')).join(', ')));
console.log('errs',JSON.stringify(errs));await br.close();process.exit(0)})().catch(e=>{console.log('CRASH',e.message.slice(0,400));process.exit(1)});

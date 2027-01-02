const {chromium}=require('/opt/npm-tools/node_modules/playwright');const http=require('http'),crypto=require('crypto');
const PORT=+process.env.PORT,B='http://127.0.0.1:'+PORT;const sha=(s,p)=>crypto.createHash('sha256').update(s+':'+p).digest('hex');
const admin=(op,x)=>new Promise(res=>{const q=http.request(B+'/fs/admin',{method:'POST'},r=>{let s='';r.on('data',c=>s+=c);r.on('end',()=>res(JSON.parse(s)))});q.end(JSON.stringify(Object.assign({op},x||{})))});
const OUT='/tmp/ship/out/';
(async()=>{const now=Date.now();await admin('reset');await admin('seed',{docs:[{p:'users/u_boss',d:{id:'u_boss',loginId:'boss',label:'Boss',role:'owner',allow:['tools'],deny:[],noGuide:true,salt:'s',hash:sha('s','pw')},t:now-9e5},{p:'meta/appsettings',d:{otp:false},t:now-9e5}]});
const br=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox']});const cx=await br.newContext({viewport:{width:1400,height:900},acceptDownloads:true});await cx.addInitScript('window.__cid="sh"');const p=await cx.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message.slice(0,200)));
await p.goto(B+'/');await p.waitForSelector('#lgId',{timeout:40000});await p.waitForTimeout(1200);await p.fill('#lgId','boss');await p.fill('#lgPw','pw');await p.click('#lgGo');await p.waitForTimeout(5500);
for(let k=0;k<3;k++){await p.evaluate(()=>{const b=[...document.querySelectorAll('button')].find(x=>x.offsetParent&&/^(Skip|Thank you)$/.test(x.textContent.trim()));b&&b.click()});await p.waitForTimeout(250)}
await p.evaluate(()=>document.querySelector('nav button[data-tab="ship"]').click());await p.waitForTimeout(600);
const dl=async(name)=>{const [d]=await Promise.all([p.waitForEvent('download',{timeout:60000}),p.click('#spBoxPdf')]);await d.saveAs(OUT+name)};
await p.fill('#spCid','KR A1 205377331 12 January 2027\nWB A2 205377340');await p.click('#spRead');await p.click('#spTabs button[data-sp="lab"]');
console.log('name:',await p.inputValue('#spBoxName'));await dl('bn-roll.pdf');
await p.selectOption('#spBoxPaper','a4');await dl('bn-a4.pdf');
await p.selectOption('#spBoxPaper','roll');await p.fill('#spBoxName','');await dl('bn-none.pdf');
await p.click('#spTabs button[data-sp="data"]');await p.selectOption('#spAcct','av');await p.click('#spTabs button[data-sp="lab"]');console.log('av name:',await p.inputValue('#spBoxName'));
console.log('errs',JSON.stringify(errs));await br.close();process.exit(0)})().catch(e=>{console.log('CRASH',e.message.slice(0,600));process.exit(1)});

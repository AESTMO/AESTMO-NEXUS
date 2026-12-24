const {chromium}=require('/opt/npm-tools/node_modules/playwright');const http=require('http'),crypto=require('crypto');
const PORT=+process.env.PORT,B='http://127.0.0.1:'+PORT;const sha=(s,p)=>crypto.createHash('sha256').update(s+':'+p).digest('hex');
const admin=(op,x)=>new Promise(res=>{const q=http.request(B+'/fs/admin',{method:'POST'},r=>{let s='';r.on('data',c=>s+=c);r.on('end',()=>res(JSON.parse(s)))});q.end(JSON.stringify(Object.assign({op},x||{})))});
let fails=0;const ok=(c,m,x)=>{if(!c)fails++;console.log((c?'  ok  ':'  FAIL')+' '+m+(x!==undefined?'  → '+JSON.stringify(x):''))};
(async()=>{const now=Date.now();const arts=['D10','Candy','Syndee','Spyder','Lineing','Frameless','Bracket','Solid','Coffee','Hard TP','Matte','Tom Jerry','Butter Fly','Diamond','Silicone','Batman','Honey Comb','Stand Armor'];
const rows=arts.map((a,i)=>['Vivo V'+i+' 5G '+a+' (Black)',5]);
const seed=[{p:'users/u_boss',d:{id:'u_boss',loginId:'boss',label:'Boss',role:'manager',allow:['inv','scan'],deny:[],noGuide:true,salt:'s',hash:sha('s','pw')}},{p:'users/u_yash',d:{id:'u_yash',loginId:'yash',label:'Yash',role:'staff',allow:['scan'],deny:[],salt:'s',hash:sha('s','pw')}},{p:'meta/appsettings',d:{otp:false}},{p:'qtyremark/L1',d:{kind:'list',name:'Orders',ts:now,by:'Boss',uid:'u_boss',n:rows.length,pcs:90,rows}}];
seed.forEach(x=>x.t=now-9e5);await admin('reset');await admin('seed',{docs:seed});
const br=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox']});const cx=await br.newContext({viewport:{width:1280,height:620}});await cx.addInitScript('window.__cid="b"');const p=await cx.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message.slice(0,200)));
await p.goto(B+'/');await p.waitForSelector('#lgId',{timeout:40000});await p.waitForTimeout(1200);await p.fill('#lgId','boss');await p.fill('#lgPw','pw');await p.click('#lgGo');await p.waitForTimeout(6000);for(let k=0;k<3;k++){await p.evaluate(()=>{const b=[...document.querySelectorAll('button')].find(x=>x.offsetParent&&/^Skip$/.test(x.textContent.trim()));b&&b.click()});await p.waitForTimeout(250)}
await p.evaluate(()=>document.querySelector('nav button[data-tab="qr"]').click());await p.waitForTimeout(1500);await p.click('#qrSendB');await p.click('#qrSendAdd');await p.waitForTimeout(300);
await p.click('#qrSendRows details.sa summary');await p.waitForTimeout(200);
const n=await p.evaluate(()=>document.querySelectorAll('#qrSendRows .sal input').length);
// scroll the article list down and tick one near the bottom, like a person does
await p.evaluate(()=>{const s=document.querySelector('#qrSendRows .sal');s.scrollTop=s.scrollHeight});await p.waitForTimeout(200);
const before=await p.evaluate(()=>[Math.round(document.querySelector('#qrSendRows .sal').scrollTop),Math.round(scrollY)]);
await p.click('#qrSendRows .sal input[value="Honey Comb"]');await p.waitForTimeout(400);
const after=await p.evaluate(()=>{const s=document.querySelector('#qrSendRows details.sa[open] .sal');return s?[Math.round(s.scrollTop),Math.round(scrollY),document.querySelector('#qrSendRows .sal input[value="Honey Comb"]').checked]:null});
console.log('   articles',n,'| list scroll / page scroll before',before,'after',after);
ok(before[0]>50&&after&&after[2]&&Math.abs(after[0]-before[0])<3&&Math.abs(after[1]-before[1])<3,'ticking an article near the bottom: the list stays open at the same place, the page does not move');
await p.click('#qrSendRows .sal input[value="Stand Armor"]');await p.waitForTimeout(300);const a2=await p.evaluate(()=>[Math.round(document.querySelector('#qrSendRows details.sa[open] .sal').scrollTop),document.querySelector('#qrSendRows summary').textContent]);
ok(Math.abs(a2[0]-before[0])<3&&/Honey Comb, Stand Armor|Stand Armor, Honey Comb/.test(a2[1]),'a second tick right after it works without scrolling back',a2);
console.log('errs',JSON.stringify(errs));console.log(fails?fails+' FAILED':'ALL PASSED');await br.close();process.exit(0)})().catch(e=>{console.log('CRASH',e.message.slice(0,500));process.exit(1)});

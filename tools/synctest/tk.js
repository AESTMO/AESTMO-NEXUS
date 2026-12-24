const {chromium}=require('/opt/npm-tools/node_modules/playwright');const http=require('http'),crypto=require('crypto');
const PORT=+process.env.PORT,B='http://127.0.0.1:'+PORT;const sha=(s,p)=>crypto.createHash('sha256').update(s+':'+p).digest('hex');
const admin=(op,x)=>new Promise(res=>{const q=http.request(B+'/fs/admin',{method:'POST'},r=>{let s='';r.on('data',c=>s+=c);r.on('end',()=>res(JSON.parse(s)))});q.end(JSON.stringify(Object.assign({op},x||{})))});
let fails=0;const ok=(c,m,x)=>{if(!c)fails++;console.log((c?'  ok  ':'  FAIL')+' '+m+(x!==undefined?'  → '+JSON.stringify(x):''))};
(async()=>{const now=Date.now();const U=(id,role)=>({p:'users/u_'+id,d:{id:'u_'+id,loginId:id,label:id[0].toUpperCase()+id.slice(1),role,allow:['inv','scan'],deny:[],noGuide:true,salt:'s',hash:sha('s','pw')}});
const rows=[['MR_Vivo_V29_V29Pro5G_D10_Black',1],['MR_Vivo_V29_V29Pro5G_D10_Blue',8],['MR_Vivo_V29E_5G_D10_Blue',7],['Vivo V80 5G Bracket (Black)',83]];
const seed=[U('boss','manager'),U('yash','staff'),{p:'meta/appsettings',d:{otp:false}},{p:'qtyremark/L1',d:{kind:'list',name:'Orders',ts:now,by:'Boss',uid:'u_boss',n:4,pcs:99,rows}}];
seed.forEach(x=>x.t=now-9e5);await admin('reset');await admin('seed',{docs:seed});
const br=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox']});
const sess=async(id,w)=>{const cx=await br.newContext(w?{viewport:{width:w,height:740},deviceScaleFactor:2,isMobile:true,hasTouch:true,userAgent:'Mozilla/5.0 (Linux; Android 13; Pixel 6) AppleWebKit/537.36 Chrome/120.0 Mobile Safari/537.36 AestmoNexusApp/2.3'}:{viewport:{width:1280,height:900}});await cx.addInitScript('window.__cid="'+id+w+'"');const p=await cx.newPage();p.errs=[];p.on('pageerror',e=>p.errs.push(e.message.slice(0,200)));
 await p.goto(B+'/');await p.waitForSelector('#lgId',{timeout:40000});await p.waitForTimeout(1200);await p.fill('#lgId',id);await p.fill('#lgPw','pw');await p.click('#lgGo');await p.waitForTimeout(6000);for(let k=0;k<3;k++){await p.evaluate(()=>{const b=[...document.querySelectorAll('button')].find(x=>x.offsetParent&&/^Skip$/.test(x.textContent.trim()));b&&b.click()});await p.waitForTimeout(250)}
 await p.evaluate(()=>document.querySelector('nav button[data-tab="qr"]').click());await p.waitForTimeout(1500);return p};
const R=p=>p.evaluate(()=>[...document.querySelectorAll('#qrList .qr-r')].map(r=>r.querySelector('.sk').textContent.slice(-12)+' o'+r.querySelector('.o').textContent+' r'+r.querySelector('.fq').value+' '+(r.classList.contains('full')?'GREEN':r.classList.contains('short')?'ORANGE':'-')+' by:'+r.querySelector('.by').textContent+' btns:'+[...r.querySelectorAll('.f button')].map(b=>b.textContent).join('')));
const y=await sess('yash',360),m=await sess('boss');
let a=await R(y);console.log('   phone rows:',JSON.stringify(a));ok(a.every(r=>/btns:−1\+1✓$/.test(r)),'every row has a ✓ tick button beside − [box] +');
const tick=async(p,i)=>{await p.evaluate(i=>document.querySelectorAll('#qrList .qr-r')[i].querySelector('button.ok').click(),i);await p.waitForTimeout(500)};
await tick(y,3);await tick(y,1);await y.waitForTimeout(2000);a=await R(y);const b=await R(m);console.log('   after ticks:',JSON.stringify(a.filter(r=>/GREEN/.test(r))),'| PC:',JSON.stringify(b.filter(r=>/GREEN/.test(r))));
ok(a.filter(r=>/GREEN/.test(r)).length===2&&a.some(r=>/o83 r83 GREEN by:Yash/.test(r))&&a.some(r=>/o8 r8 GREEN by:Yash/.test(r)),'✓ = Remove becomes the Order qty (83 → 83, 8 → 8), row green, Check by filled');
ok(b.some(r=>/o83 r83 GREEN by:Yash/.test(r)),'the PC sees the tick live');
ok(/2 \/ 4/.test(await y.evaluate(()=>document.getElementById('qrTiles').innerText.replace(/\s+/g,' '))),'Filled count goes up (2 / 4)');
for(const w of [360,320]){const p=w===360?y:await sess('yash',320);const fit=await p.evaluate(()=>{const f=document.querySelector('#qrList .qr-r .f').getBoundingClientRect();return [document.documentElement.scrollWidth<=innerWidth+1,Math.round(f.right)<=innerWidth]});ok(fit[0]&&fit[1],'phone '+w+'px: the four controls fit, no sideways scroll',fit);if(w===360)await p.screenshot({path:'/tmp/st/tk.png'})}
console.log('errs',JSON.stringify(y.errs.concat(m.errs)));console.log(fails?fails+' FAILED':'ALL PASSED');await br.close();process.exit(0)})().catch(e=>{console.log('CRASH',e.message.slice(0,500));process.exit(1)});

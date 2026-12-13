const {chromium}=require('/opt/npm-tools/node_modules/playwright');const http=require('http'),crypto=require('crypto');
const PORT=+process.env.PORT,B='http://127.0.0.1:'+PORT;const sha=(s,p)=>crypto.createHash('sha256').update(s+':'+p).digest('hex');
const admin=(op,x)=>new Promise(res=>{const q=http.request(B+'/fs/admin',{method:'POST'},r=>{let s='';r.on('data',c=>s+=c);r.on('end',()=>res(JSON.parse(s)))});q.end(JSON.stringify(Object.assign({op},x||{})))});
let fails=0;const ok=(c,m,x)=>{if(!c)fails++;console.log((c?'  ok  ':'  FAIL')+' '+m+(x!==undefined?'  → '+JSON.stringify(x):''))};
(async()=>{const now=Date.now();const U=(id,role,deny,job)=>({p:'users/u_'+id,d:{id:'u_'+id,loginId:id,label:id,job:job||'',role,allow:['scan','inv'],deny:deny||[],noGuide:true,salt:'s',hash:sha('s','pw')},t:now-9e5});
await admin('reset');await admin('seed',{docs:[U('pushkar','custom'),U('onlypick','custom',['qim:upload']),U('ravi','picker'),U('jobber','custom',[],'PACKING'),{p:'meta/appsettings',d:{otp:false},t:now-9e5},{p:'meta/jobroles',d:{list:[{name:'PACKING',on:true,allow:['scan'],deny:['qim:upload']}]},t:now-9e5}]});
const br=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox']});
const look=async(id,phone)=>{const cx=await br.newContext(phone?{viewport:{width:360,height:740},isMobile:true,hasTouch:true,userAgent:'Mozilla/5.0 (Linux; Android 13; Pixel 6) AppleWebKit/537.36 Chrome/120.0 Mobile Safari/537.36 AestmoNexusApp/2.3'}:{viewport:{width:1280,height:860}});await cx.addInitScript('window.__cid="'+id+'"');const p=await cx.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message.slice(0,150)));
 await p.goto(B+'/');await p.waitForSelector('#lgId',{timeout:40000});await p.waitForTimeout(1200);await p.fill('#lgId',id);await p.fill('#lgPw','pw');await p.click('#lgGo');await p.waitForTimeout(5500);
 for(let k=0;k<3;k++){await p.evaluate(()=>{const b=[...document.querySelectorAll('button')].find(x=>x.offsetParent&&/^Skip$/.test(x.textContent.trim()));b&&b.click()});await p.waitForTimeout(250)}
 await p.evaluate(()=>{const b=document.querySelector('button[data-tab="qim"]');b&&b.click()});await p.waitForTimeout(4000);const f=p.frames().find(x=>x!==p.mainFrame()&&x.url().startsWith('about:srcdoc'));
 const r=f?await f.evaluate(()=>({picker:document.body.classList.contains('picker'),upload:(()=>{const e=document.querySelector('label[for=up],#upb,.upl')||[...document.querySelectorAll('label,button')].find(x=>/Add Quick Inventory Manager Upload File/.test(x.textContent));return !!e&&e.offsetParent!==null})(),sw:getComputedStyle(document.getElementById('pkvT')).display==='none'?'':document.getElementById('pkvT').textContent})):{noframe:true};r.errs=errs.length;await cx.close();return r};
let r=await look('pushkar');ok(!r.picker&&r.upload,'ordinary user ID on PC: manager screen with the upload button',r);
r=await look('pushkar',true);ok(r.picker&&/Manager screen/.test(r.sw),'same ID on phone: picking page, with a "Manager screen" button',r);
r=await look('ravi');ok(r.picker&&!r.upload&&!r.sw,'Picker role on PC: only the picking list',r);
r=await look('onlypick');ok(r.picker&&!r.upload&&!r.sw,'"upload lists" unticked for the person: only the picking list',r);
r=await look('jobber');ok(r.picker&&!r.upload,'"upload lists" unticked for the job role: only the picking list',r);
console.log(fails?fails+' FAILED':'ALL PASSED');await br.close();process.exit(0)})().catch(e=>{console.log('CRASH',e.message.slice(0,400));process.exit(1)});

const {chromium}=require('/opt/npm-tools/node_modules/playwright');const http=require('http'),crypto=require('crypto');
const PORT=+process.env.PORT,B='http://127.0.0.1:'+PORT;const sha=(s,p)=>crypto.createHash('sha256').update(s+':'+p).digest('hex');
const admin=(op,x)=>new Promise(res=>{const q=http.request(B+'/fs/admin',{method:'POST'},r=>{let s='';r.on('data',c=>s+=c);r.on('end',()=>res(JSON.parse(s)))});q.end(JSON.stringify(Object.assign({op},x||{})))});
let fails=0;const ok=(c,m,x)=>{if(!c)fails++;console.log((c?'  ok  ':'  FAIL')+' '+m+(x!==undefined?'  → '+JSON.stringify(x):''))};
(async()=>{const now=Date.now(),AL=['inv','scan'];
const U=(id,email)=>({p:'users/u_'+id,d:{id:'u_'+id,loginId:id,label:id,role:'staff',allow:AL,deny:[],noGuide:true,email:email||'',salt:'s',hash:sha('s','pw')},t:now-9e5});
await admin('reset');await admin('seed',{docs:[U('own','deepak@gmail.com'),U('comp',''),{p:'meta/appsettings',d:{otp:true},t:now-9e5}]});
const br=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox']});
const run=async(name,echo,steps)=>{const cx=await br.newContext({viewport:{width:1100,height:800}});await cx.addInitScript('window.__cid="o"');const p=await cx.newPage();const C={gas:[],ejs:[]};
 await p.route('https://script.google.com/**',r=>{const b=JSON.parse(r.request().postData());C.gas.push(b.to);r.fulfill({status:200,contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:JSON.stringify(echo?{ok:true,to:b.to}:{ok:true})})});
 await p.route('https://api.emailjs.com/**',r=>{C.ejs.push(JSON.parse(r.request().postData()).template_params.to_email);r.fulfill({status:200,headers:{'access-control-allow-origin':'*'},body:'OK'})});
 for(const [id,dbl] of steps){C.gas=[];C.ejs=[];await p.goto(B+'/');await p.waitForSelector('#lgId',{timeout:40000});await p.evaluate(()=>localStorage.removeItem('aestmo_otp_pend'));await p.waitForTimeout(1500);await p.fill('#lgId',id);await p.fill('#lgPw','pw');await p.click('#lgGo');if(dbl){await p.evaluate(()=>{document.getElementById('lgGo').click();document.getElementById('lgGo').click()})}await p.waitForTimeout(3500);
  const lm=await p.evaluate(()=>(document.getElementById('lgMsg')||document.querySelector('#loginOv .err,#loginOv [id*=Err]')||{}).textContent||'');if(lm)console.log('      login message:',lm);const boxes=await p.evaluate(()=>document.querySelectorAll('#otpIn').length);console.log('   ['+name+'] '+id+(dbl?' (Sign in tapped 3×)':'')+': code boxes '+boxes+' | Gmail-sender mails '+JSON.stringify(C.gas)+' | EmailJS mails '+JSON.stringify(C.ejs));
  ok(boxes===1&&C.gas.length+C.ejs.length===1,'exactly ONE mail for this sign-in')}
 await cx.close()};
await run('Gmail sender does not say where it mailed',false,[['own'],['comp'],['own',true],['comp',true]]);
await run('Gmail sender confirms the address',true,[['comp'],['own'],['own',true]]);
console.log(fails?fails+' FAILED':'ALL PASSED');await br.close();process.exit(0)})().catch(e=>{console.log('CRASH',e.message.slice(0,400));process.exit(1)});

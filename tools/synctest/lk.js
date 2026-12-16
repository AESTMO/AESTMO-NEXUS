const {chromium}=require('/opt/npm-tools/node_modules/playwright');const http=require('http'),crypto=require('crypto');
const PORT=+process.env.PORT,B='http://127.0.0.1:'+PORT;const sha=(s,p)=>crypto.createHash('sha256').update(s+':'+p).digest('hex');
const admin=(op,x)=>new Promise(res=>{const q=http.request(B+'/fs/admin',{method:'POST'},r=>{let s='';r.on('data',c=>s+=c);r.on('end',()=>res(JSON.parse(s)))});q.end(JSON.stringify(Object.assign({op},x||{})))});
let fails=0;const ok=(c,m,x)=>{if(!c)fails++;console.log((c?'  ok  ':'  FAIL')+' '+m+(x!==undefined?'  → '+JSON.stringify(x):''))};
(async()=>{const br=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox']});
for(const withInv of [true,false]){const now=Date.now();
 const seed=[{p:'users/u_ravi',d:{id:'u_ravi',loginId:'ravi',label:'Ravi',role:'picker',allow:['scan'],deny:[],noGuide:true,salt:'s',hash:sha('s','pw')}},{p:'meta/appsettings',d:{otp:false}},
  {p:'qim/up_1_a',d:{id:'1_a',file:'list.csv',by:'Ravi',at:now,asked:28,picked:0,planQ:28,plan:[{sku:'SKU A',q:25,bin:'5',by:'',i:0,s:0},{sku:'SKU C',q:3,bin:'7',by:'',i:2,s:0}],errs:[],deltas:[],rev:false,lock:true,mode:'scan',cf:1,v:2,asg:[{uid:'u_ravi',name:'Ravi',from:'1',to:'200'}]}}];
 if(withInv)seed.push({p:'qim/meta',d:{name:'new-inv.csv',h:['Sku','Shelf','Available Stock'],sku:0,sh:1,av:2,tt:-1,n:1,ver:'v2',fold:{}}},{p:'qim/inv_v2_0',d:{ver:'v2',n:0,rows:[['OTHER','9','50']]}});
 seed.forEach(x=>x.t=now-9e5);await admin('reset');await admin('seed',{docs:seed});
 const cx=await br.newContext({viewport:{width:1200,height:860}});await cx.addInitScript('window.__cid="p"');const p=await cx.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message.slice(0,150)));
 await p.goto(B+'/');await p.waitForSelector('#lgId',{timeout:40000});await p.waitForTimeout(1200);await p.fill('#lgId','ravi');await p.fill('#lgPw','pw');await p.click('#lgGo');await p.waitForTimeout(6500);
 p.on('console',m=>{if(m.type()==='error')console.log('   console:',m.text().slice(0,200))});const f=p.frames().find(x=>x!==p.mainFrame()&&x.url().startsWith('about:srcdoc'));console.log('   pkl:',(await f.textContent('#pkl')).replace(/\s+/g,' ').slice(0,160));await f.evaluate(()=>document.querySelector('#pkl [data-a=match]').click());await p.waitForTimeout(900);
 const scan=async c=>{await f.evaluate(c=>{const i=document.getElementById('scan');i.value=c;i.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}))},c);await p.waitForTimeout(450)};
 await scan('5');await scan('SKU A');await scan('SKU A');const fb=await f.textContent('#sfb'),mh=await f.textContent('#mh');
 ok(!/can no longer/.test(fb)&&/20 \/ 28/.test(mh),(withInv?'after a NEW inventory file was uploaded':'after the inventory was removed')+': the list can still be scanned',{fb:fb.slice(0,50),mh});ok(!errs.length,'no errors',errs);await cx.close()}
console.log(fails?fails+' FAILED':'ALL PASSED');await br.close();process.exit(0)})().catch(e=>{console.log('CRASH',e.message.slice(0,400));process.exit(1)});

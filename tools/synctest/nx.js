const {chromium}=require('/opt/npm-tools/node_modules/playwright');const http=require('http'),crypto=require('crypto');
const PORT=+process.env.PORT,B='http://127.0.0.1:'+PORT;const sha=(s,p)=>crypto.createHash('sha256').update(s+':'+p).digest('hex');
const admin=(op,x)=>new Promise(res=>{const q=http.request(B+'/fs/admin',{method:'POST'},r=>{let s='';r.on('data',c=>s+=c);r.on('end',()=>res(JSON.parse(s)))});q.end(JSON.stringify(Object.assign({op},x||{})))});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{const now=Date.now(),old=now-5*864e5,AL=['inv','ledger','scan','hht','reorder','returns','reviews','upload','tools'];
const seed=[{p:'users/u_ravi',d:{id:'u_ravi',loginId:'ravi',label:'Ravi',job:'Picker',role:'picker',allow:['scan'],deny:[],salt:'s1',hash:sha('s1','pw1')}},{p:'users/u_mgr',d:{id:'u_mgr',loginId:'boss',label:'Boss',role:'manager',allow:AL,deny:[],salt:'s3',hash:sha('s3','pw3')}},{p:'meta/appsettings',d:{otp:false}},
 {p:'qim/meta',d:{name:'inv.csv',h:['Sku','Shelf','Available Stock'],sku:0,sh:1,av:2,tt:-1,n:2,ver:'v1',fold:{}}},{p:'qim/inv_v1_0',d:{ver:'v1',n:0,rows:[['SKU A','5','50'],['SKU B','150','50']]}},
 {p:'qim/up_1_a',d:{id:'1_a',file:'list.csv',by:'Ravi',at:now,asked:30,picked:0,planQ:30,plan:[{sku:'SKU A',q:25,bin:'5',by:'',i:0,s:0},{sku:'SKU B',q:5,bin:'150',by:'',i:1,s:0}],errs:[],deltas:[],rev:false,lock:false,mode:'scan',v:2,asg:[{uid:'u_ravi',name:'Ravi',from:'1',to:'200'}]}}];
for(let i=0;i<400;i++)seed.push({p:'activity/a'+i,d:{ts:old+i*1000,uid:'u_mgr',name:'Boss',action:'Did thing '+i,detail:''}});
for(let i=0;i<60;i++)seed.push({p:'ledger/l'+i,d:{ts:old+i*1000,sku:'S'+i,model:'M',type:'in',qty:1}});
seed.forEach(x=>x.t=old);
const br=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox']});
for(const mode of ['legacy','delta']){await admin('reset');await admin('seed',{docs:seed});console.log('=== '+mode+' ===');
 const cx=await br.newContext({viewport:{width:1280,height:860}});await cx.addInitScript('window.__cid="N"');const p=await cx.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message.slice(0,160)));
 const login=async(id,pw,q)=>{const t0=Date.now();await p.goto(B+'/'+(q||''));await p.waitForSelector('#lgId',{timeout:40000});const t=Date.now()-t0;await p.fill('#lgId',id);await p.fill('#lgPw',pw);await p.click('#lgGo');await p.waitForTimeout(5000);return t};
 let t=await login('boss','pw3','?sync='+mode);let i=await p.evaluate(()=>window.nxCloudSync.info());let r=(await admin('stats')).reads.N;
 console.log('first start: login screen after',t,'ms | mode',i.mode,'| docs',i.docs,JSON.stringify(i.by),'| reads',r,'| signed in',await p.evaluate(()=>window.nxWhoId&&window.nxWhoId()));
 await p.evaluate(()=>{const b=document.querySelector('button[data-tab="qim"]');b&&b.click()});await p.waitForTimeout(2500);const f=p.frames().find(x=>x!==p.mainFrame()&&x.url().startsWith('about:srcdoc'));
 console.log('QIM manager table:',f?(await f.textContent('#tbody')).replace(/\s+/g,' ').slice(0,80):'NO FRAME');
 await p.evaluate(()=>{const b=document.querySelector('button[data-tab="apphist"]');b&&b.click()});await p.waitForTimeout(3000);i=await p.evaluate(()=>window.nxCloudSync.info());
 console.log('after opening History: activity here',i.by.activity||0,'ledger',i.by.ledger||0,'| reads',(await admin('stats')).reads.N,'| deep',JSON.stringify(i.deep));
 await p.waitForTimeout(1500);await admin('zero');const t0=Date.now();await p.goto(B+'/');await p.waitForFunction('window.nxWhoId&&window.nxWhoId()',null,{timeout:40000});t=Date.now()-t0;await p.waitForTimeout(4000);i=await p.evaluate(()=>window.nxCloudSync.info());
 console.log('second start: app ready after',t,'ms | docs',i.docs,'| reads',(await admin('stats')).reads.N||0,'| dashboard text',await p.evaluate(()=>document.querySelector('section.on,section[style*=block]')?.innerText.replace(/\s+/g,' ').slice(0,50)));
 await p.goto(B+'/admin/');await p.waitForTimeout(5000);console.log('admin panel opens:',await p.evaluate(()=>document.body.innerText.replace(/\s+/g,' ').slice(0,60)));
 console.log('errs',JSON.stringify(errs.slice(0,4)));await cx.close()}
await br.close();process.exit(0)})().catch(e=>{console.log('CRASH',e.message.slice(0,400));process.exit(1)});

const {chromium}=require('/opt/npm-tools/node_modules/playwright');const http=require('http'),crypto=require('crypto');const XLSX=require('/tmp/qt/node_modules/xlsx');
const PORT=+process.env.PORT,B='http://127.0.0.1:'+PORT;const sha=(s,p)=>crypto.createHash('sha256').update(s+':'+p).digest('hex');
const admin=(op,x)=>new Promise(res=>{const q=http.request(B+'/fs/admin',{method:'POST'},r=>{let s='';r.on('data',c=>s+=c);r.on('end',()=>res(JSON.parse(s)))});q.end(JSON.stringify(Object.assign({op},x||{})))});
let fails=0;const ok=(c,m,x)=>{if(!c)fails++;console.log((c?'  ok  ':'  FAIL')+' '+m+(x!==undefined?'  → '+JSON.stringify(x):''))};
(async()=>{const now=Date.now(),AL=['inv','scan'];
const seed=[{p:'users/u_boss',d:{id:'u_boss',loginId:'boss',label:'Boss',role:'manager',allow:AL,deny:[],noGuide:true,salt:'s',hash:sha('s','pw')}},{p:'users/u_ravi',d:{id:'u_ravi',loginId:'ravi',label:'Ravi',role:'picker',allow:['scan'],deny:[],salt:'s',hash:sha('s','pw')}},{p:'meta/appsettings',d:{otp:false}},
 {p:'qim/meta',d:{name:'inv.csv',h:['Sku','Shelf','Available Stock'],sku:0,sh:1,av:2,tt:-1,n:3,ver:'v1',fold:{}}},{p:'qim/inv_v1_0',d:{ver:'v1',n:0,rows:[['SKU A','5','50'],['SKU B','150','50'],['SKU C','7','20']]}},
 {p:'qim/up_1_a',d:{id:'1_a',file:'old-way.csv',by:'Ravi',at:now-3600e3,asked:33,picked:0,planQ:33,plan:[{sku:'SKU A',q:25,bin:'5',by:'',i:0,s:0},{sku:'SKU C',q:3,bin:'7',by:'',i:2,s:0},{sku:'SKU B',q:5,bin:'150',by:'',i:1,s:0}],errs:[],deltas:[],rev:false,lock:false,mode:'scan',cf:0,v:2,asg:[{uid:'u_ravi',name:'Ravi',from:'1',to:'200'}]}},
 {p:'qim/pr_1_a__u_ravi',d:{s:{0:10},t:{}}}];
seed.forEach(x=>x.t=now-9e5);await admin('reset');await admin('seed',{docs:seed});
const br=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox']});const cx=await br.newContext({viewport:{width:1280,height:900},acceptDownloads:true});await cx.addInitScript('window.__cid="m"');const m=await cx.newPage();const dl=[];m.on('download',async d=>{const f='/tmp/st/dl-'+d.suggestedFilename();await d.saveAs(f);dl.push(f)});const errs=[];m.on('pageerror',e=>errs.push(e.message.slice(0,150)));
await m.goto(B+'/');await m.waitForSelector('#lgId',{timeout:40000});await m.waitForTimeout(1200);await m.fill('#lgId','boss');await m.fill('#lgPw','pw');await m.click('#lgGo');await m.waitForTimeout(5500);
for(let k=0;k<3;k++){await m.evaluate(()=>{const b=[...document.querySelectorAll('button')].find(x=>x.offsetParent&&/^Skip$/.test(x.textContent.trim()));b&&b.click()});await m.waitForTimeout(250)}
await m.evaluate(()=>document.querySelector('button[data-tab="qim"]').click());await m.waitForTimeout(3500);const f=m.frames().find(x=>x!==m.mainFrame()&&x.url().startsWith('about:srcdoc'));
ok(await f.evaluate(()=>getComputedStyle(document.getElementById('scm').closest('label')).display==='none'),'"Minus only when scanned" switch is gone');
const row=(await f.textContent('#tbody')).replace(/\s+/g,' ');console.log('   row:',row.slice(0,230));ok(/Inventory Deducted/.test(row)&&/Checked 10\/33/.test(row),'a list uploaded the old way now shows: Inventory Deducted · Checked 10/33');
const inv=await f.evaluate(()=>document.body.innerText.match(/inv\.csv[^\n]*/)[0]);console.log('   inventory:',inv);ok(/87 pcs available/.test(inv),'stock is down by the FULL list (120 − 33 = 87), not only the scanned pcs');
await f.evaluate(()=>document.querySelector('#tbody [data-a=mx]').click());await m.waitForTimeout(2500);const mf=dl.find(x=>/minus/.test(x));ok(!!mf,'Minus Excel downloaded');
if(mf){const R=XLSX.utils.sheet_to_json(XLSX.readFile(mf).Sheets.Sheet1,{header:1});ok(R.slice(1).map(r=>r[0]+':'+r[1]).join(',')==='SKU A:25,SKU C:3,SKU B:5','Minus Excel has the FULL qty (25, 3, 5) although only 10 pcs were scanned',R.slice(1).map(r=>r[0]+':'+r[1]))}
console.log('errs',JSON.stringify(errs));console.log(fails?fails+' FAILED':'ALL PASSED');await br.close();process.exit(0)})().catch(e=>{console.log('CRASH',e.message.slice(0,400));process.exit(1)});

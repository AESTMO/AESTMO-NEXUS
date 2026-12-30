const {chromium}=require('/opt/npm-tools/node_modules/playwright');const http=require('http'),crypto=require('crypto');
const PORT=+process.env.PORT,B='http://127.0.0.1:'+PORT;const sha=(s,p)=>crypto.createHash('sha256').update(s+':'+p).digest('hex');
const admin=(op,x)=>new Promise(res=>{const q=http.request(B+'/fs/admin',{method:'POST'},r=>{let s='';r.on('data',c=>s+=c);r.on('end',()=>res(JSON.parse(s)))});q.end(JSON.stringify(Object.assign({op},x||{})))});
const OUT='/tmp/ship/out/';
(async()=>{const now=Date.now(),AL=['inv','ledger','scan','hht','reorder','returns','reviews','upload','tools'];
await admin('reset');await admin('seed',{docs:[{p:'users/u_boss',d:{id:'u_boss',loginId:'boss',label:'Boss',role:'owner',allow:AL,deny:[],noGuide:true,salt:'s',hash:sha('s','pw')},t:now-9e5},{p:'meta/appsettings',d:{otp:false},t:now-9e5}]});
const br=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox']});const cx=await br.newContext({viewport:{width:1400,height:900},acceptDownloads:true});await cx.addInitScript('window.__cid="sh"');const p=await cx.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message.slice(0,200)));
await p.goto(B+'/');await p.waitForSelector('#lgId',{timeout:40000});await p.waitForTimeout(1200);await p.fill('#lgId','boss');await p.fill('#lgPw','pw');await p.click('#lgGo');await p.waitForTimeout(5500);
for(let k=0;k<3;k++){await p.evaluate(()=>{const b=[...document.querySelectorAll('button')].find(x=>x.offsetParent&&/^(Skip|Thank you)$/.test(x.textContent.trim()));b&&b.click()});await p.waitForTimeout(250)}
await p.evaluate(()=>document.querySelector('nav button[data-tab="ship"]').click());await p.waitForTimeout(700);
let ok=true;
for(const k of ['plan','box','amz','fsn','cid']){
  const [d]=await Promise.all([p.waitForEvent('download',{timeout:30000}),p.click('[data-p="data"] [data-tpl="'+k+'"]')]);const f=OUT+'tpl-'+k+'.xlsx';await d.saveAs(f);
  if(k==='cid'){console.log(k,d.suggestedFilename());continue}
  await p.setInputFiles('#spFile',f);await p.waitForTimeout(700);
  const s=await p.evaluate(()=>{const s=NX_SHIP.state();return {n:s.rows.length,nocode:s.rows.filter(r=>!r.code).length,nomsku:s.rows.filter(r=>!r.msku).length,boxes:s.boxes.map(b=>[b.wh,b.box,b.cid,b.rows.length,b.pick].join('/'))}});
  console.log(k,d.suggestedFilename(),JSON.stringify(s));if(!s.n||s.nocode||s.nomsku)ok=false;
}
await p.click('#spTabs button[data-sp="sku"]');const [d2]=await Promise.all([p.waitForEvent('download'),p.click('[data-p="sku"] [data-tpl]')]);console.log('sku tab ->',d2.suggestedFilename());
await p.click('#spTabs button[data-sp="fold"]');const [d3]=await Promise.all([p.waitForEvent('download'),p.click('[data-p="fold"] [data-tpl]')]);console.log('fold tab ->',d3.suggestedFilename());
await p.click('#spTabs button[data-sp="lab"]');const [d4]=await Promise.all([p.waitForEvent('download'),p.click('[data-p="lab"] [data-tpl]')]);console.log('lab tab ->',d4.suggestedFilename());
console.log(ok?'ALL PASSED':'FAIL','errs',JSON.stringify(errs));await br.close();process.exit(0)})().catch(e=>{console.log('CRASH',e.message.slice(0,600));process.exit(1)});

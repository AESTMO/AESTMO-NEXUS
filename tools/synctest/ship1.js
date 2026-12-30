const {chromium}=require('/opt/npm-tools/node_modules/playwright');const http=require('http'),crypto=require('crypto'),fs=require('fs');
const PORT=+process.env.PORT,B='http://127.0.0.1:'+PORT;const sha=(s,p)=>crypto.createHash('sha256').update(s+':'+p).digest('hex');
const admin=(op,x)=>new Promise(res=>{const q=http.request(B+'/fs/admin',{method:'POST'},r=>{let s='';r.on('data',c=>s+=c);r.on('end',()=>res(JSON.parse(s)))});q.end(JSON.stringify(Object.assign({op},x||{})))});
const D='/tmp/ship/in/dec/Aestmo Chat Files Dec 2026/',OUT='/tmp/ship/out/';
(async()=>{const now=Date.now(),AL=['inv','ledger','scan','hht','reorder','returns','reviews','upload','tools'];
await admin('reset');await admin('seed',{docs:[{p:'users/u_boss',d:{id:'u_boss',loginId:'boss',label:'Boss',role:'owner',allow:AL,deny:[],noGuide:true,salt:'s',hash:sha('s','pw')},t:now-9e5},{p:'meta/appsettings',d:{otp:false},t:now-9e5}]});
const br=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox']});const cx=await br.newContext({viewport:{width:1400,height:900},acceptDownloads:true});await cx.addInitScript('window.__cid="sh"');const p=await cx.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message.slice(0,200)));p.on('console',m=>{if(m.type()==='error')errs.push('C:'+m.text().slice(0,200))});
await p.goto(B+'/');await p.waitForSelector('#lgId',{timeout:40000});await p.waitForTimeout(1200);await p.fill('#lgId','boss');await p.fill('#lgPw','pw');await p.click('#lgGo');await p.waitForTimeout(5500);
for(let k=0;k<3;k++){await p.evaluate(()=>{const b=[...document.querySelectorAll('button')].find(x=>x.offsetParent&&/^(Skip|Thank you)$/.test(x.textContent.trim()));b&&b.click()});await p.waitForTimeout(250)}
const nav=await p.evaluate(()=>{const b=document.querySelector('nav button[data-tab="ship"]');return b?{vis:!!b.offsetParent,cls:b.className}:null});console.log('nav',JSON.stringify(nav));
await p.evaluate(()=>document.querySelector('nav button[data-tab="ship"]').click());await p.waitForTimeout(700);
console.log('section on',await p.evaluate(()=>document.getElementById('ship').classList.contains('on')));
const dl=async(sel,name,to)=>{const [d]=await Promise.all([p.waitForEvent('download',{timeout:to||120000}),p.click(sel)]);await d.saveAs(OUT+name);return d.suggestedFilename()};
const tab=t=>p.click('#spTabs button[data-sp="'+t+'"]');
await p.fill('#spDate','2026-12-26');
await p.setInputFiles('#spCat',D+'3 Catalog/Aestmo 55 FSN Catalog.xls');await p.waitForTimeout(1500);console.log('cat:',await p.textContent('#spCatN'));
await p.setInputFiles('#spFile',D+'1 Tracking Excel/Aestmo Tracking 26-12-2026 KR WB HG MH.xlsx');await p.waitForTimeout(1500);
console.log('sum:',(await p.textContent('#spSum')).slice(0,160));
const st=await p.evaluate(()=>{const s=NX_SHIP.state();return {n:s.rows.length,b:s.boxes.length,first:s.rows[0],b0:{wh:s.boxes[0].wh,box:s.boxes[0].box,cid:s.boxes[0].cid,n:s.boxes[0].rows.length},nomsku:s.rows.filter(r=>!r.msku).length}});console.log(JSON.stringify(st));
if(process.env.STEP==='sku'||!process.env.STEP){
await tab('sku');await p.waitForTimeout(300);console.log('type',await p.inputValue('#spType'),await p.inputValue('#spPaper'),await p.inputValue('#spMon'));
let t=Date.now();console.log('zip:',await dl('#spSkuZip','sku.zip',300000),Date.now()-t,'ms |',(await p.textContent('#spSkuMsg')).slice(0,300));
console.log('one:',await dl('#spSkuOne','one.pdf'));
}
if(process.env.STEP==='lab'||!process.env.STEP){
await tab('lab');await p.waitForTimeout(300);
console.log('box:',await dl('#spBoxPdf','box-roll.pdf'));await p.selectOption('#spBoxPaper','a4');console.log('box:',await dl('#spBoxPdf','box-a4.pdf'));
await p.setInputFiles('#spCropF',['/tmp/ship/t/label_205355863_1767000000.pdf','/tmp/ship/t/label_205355888_1767000000.pdf','/tmp/ship/t/amazon_ISK3.pdf']);
console.log('crop:',await dl('#spCropGo','crop.zip'),'|',(await p.textContent('#spCropMsg')).slice(0,500));
}
if(process.env.STEP==='fold'||!process.env.STEP){
await tab('fold');await p.waitForTimeout(300);
await p.setInputFiles('#spFoldF',fs.readdirSync('/tmp/ship/t').filter(f=>/^(label_|\d+_eInvoice)/.test(f)).map(f=>'/tmp/ship/t/'+f));
let t=Date.now();console.log('fold:',await dl('#spFoldGo','fold.zip',300000),Date.now()-t,'ms');console.log((await p.textContent('#spFoldMsg')).slice(0,2500));
}
await p.screenshot({path:OUT+'screen.png',fullPage:false});
console.log('errs',JSON.stringify(errs));await br.close();process.exit(0)})().catch(e=>{console.log('CRASH',e.message.slice(0,600));process.exit(1)});

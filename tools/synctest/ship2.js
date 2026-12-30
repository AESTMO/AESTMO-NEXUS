const {chromium}=require('/opt/npm-tools/node_modules/playwright');const http=require('http'),crypto=require('crypto'),fs=require('fs');
const PORT=+process.env.PORT,B='http://127.0.0.1:'+PORT;const sha=(s,p)=>crypto.createHash('sha256').update(s+':'+p).digest('hex');
const admin=(op,x)=>new Promise(res=>{const q=http.request(B+'/fs/admin',{method:'POST'},r=>{let s='';r.on('data',c=>s+=c);r.on('end',()=>res(JSON.parse(s)))});q.end(JSON.stringify(Object.assign({op},x||{})))});
const OUT='/tmp/ship/out/';
(async()=>{const now=Date.now(),AL=['inv','ledger','scan','hht','reorder','returns','reviews','upload','tools'];
await admin('reset');await admin('seed',{docs:[{p:'users/u_boss',d:{id:'u_boss',loginId:'boss',label:'Boss',role:'owner',allow:AL,deny:[],noGuide:true,salt:'s',hash:sha('s','pw')},t:now-9e5},{p:'meta/appsettings',d:{otp:false},t:now-9e5}]});
const br=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox']});const cx=await br.newContext({viewport:{width:1400,height:900},acceptDownloads:true});await cx.addInitScript('window.__cid="sh"');const p=await cx.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message.slice(0,200)));
await p.goto(B+'/');await p.waitForSelector('#lgId',{timeout:40000});await p.waitForTimeout(1200);await p.fill('#lgId','boss');await p.fill('#lgPw','pw');await p.click('#lgGo');await p.waitForTimeout(5500);
for(let k=0;k<3;k++){await p.evaluate(()=>{const b=[...document.querySelectorAll('button')].find(x=>x.offsetParent&&/^(Skip|Thank you)$/.test(x.textContent.trim()));b&&b.click()});await p.waitForTimeout(250)}
await p.evaluate(()=>document.querySelector('nav button[data-tab="ship"]').click());await p.waitForTimeout(700);
const dl=async(sel,name,to)=>{const [d]=await Promise.all([p.waitForEvent('download',{timeout:to||120000}),p.click(sel)]);await d.saveAs(OUT+name);return d.suggestedFilename()};
const tab=t=>p.click('#spTabs button[data-sp="'+t+'"]');const read=async t=>{await tab('data');await p.fill('#spPaste',t);await p.click('#spRead');await p.waitForTimeout(400);return p.evaluate(()=>{const s=NX_SHIP.state();return JSON.stringify({n:s.rows.length,rows:s.rows.slice(0,4),boxes:s.boxes.map(b=>[b.wh,b.box,b.cid,b.rows.length,b.pick].join('/'))})})};
// 1 Amazon template
console.log('AMZ',await read('Channel SKU\tMSKU\tFNSKU\tQty\tCTN\tWarehouse\nAM_Poco_M3_9Power_D10_Black\tPoco M3 / RM 9 Power D10 (Black)\tX002EHZ2AD\t5\tA1\tISK3\nAM_Redmi_13_5G_D10_Black\tMS_Redmi_13_5G_D10_Black\tX00249HLGT\t3\tA1\tISK3\nAM_OnePlus_Nord_6_5G_Bracket_Blue\tOnePlus Nord 6 5G Bracket (Blue)\tX002N4DEXJ\t10\tA2\tISK3'));
await tab('sku');console.log('type',await p.inputValue('#spType'),await p.inputValue('#spPaper'),await p.isChecked('#spNotice'));
console.log(await dl('#spSkuPdf','amz-roll.pdf'));console.log(await dl('#spSkuZip','amz.zip'),(await p.textContent('#spSkuMsg')).slice(0,200));
await p.selectOption('#spPaper','a4');console.log(await dl('#spSkuPdf','amz-a4.pdf'));
// size change remembered
await p.selectOption('#spPaper','roll');await p.fill('#spSz input[data-k="w"]','60');await p.fill('#spSz input[data-k="h"]','40');console.log(await dl('#spSkuPdf','amz-60x40.pdf'));console.log('60x40 sizes',await p.evaluate(()=>[...document.querySelectorAll('#spSz input')].map(i=>i.dataset.k+'='+i.value).join(' ')));await p.click('#spSzReset');
// 2 typed SKU + qty from memory
console.log('TYPED',await read('AM_Poco_M3_9Power_D10_Black 5\nX00249HLGT 2\nOnePlus Nord 6 5G Bracket (Blue) 4'));
// 3 plan sheet + CID list
console.log('PLAN',await read('FSN\tSKU\tMSKU\tKR\tBOX\tWB\tBOX\tMH\tBOX\nACCH6S4GUTZAGPYW\tAM_OnePlus_NordCE3Lite_5G_D10_Black\tMS_OnePlus_NordCE3Lite_5G_D10_Black\t60\tA1\t30\tA1\t\t\nACCH6S4HWAKYYHQV\tAM_OnePlus_NordCE3Lite_5G_D10_Blue\tMS_OnePlus_NordCE3Lite_5G_D10_Blue\t20\tA1\t10\tA2\t20\tA1'));
await tab('data');await p.fill('#spCid','KR A1 205355863\nWB A1 205355888 23 December 2026\nWB / A2 / 205355894\nMH A1 205355906');await p.click('#spRead');await p.waitForTimeout(300);
console.log('CID',await p.evaluate(()=>JSON.stringify(NX_SHIP.state().boxes.map(b=>[b.wh,b.box,b.cid,b.rows.length,b.pick].join('/')))));
// 4 FOLDER blocks
console.log('FOLDER',await read('FOLDER\nID: 205355863\nFSN\tSKU\tQty\tBox\nACCH6S4GUTZAGPYW\tAM_OnePlus_NordCE3Lite_5G_D10_Black\t60\tA1\nACCH6S4HWAKYYHQV\tAM_OnePlus_NordCE3Lite_5G_D10_Blue\t20\tA1\nID: 205355888\nACCH75AEGRMAS8HS\tAM_Redmi_Note11_D10_Black\t20\tA1'));
await tab('fold');await p.setInputFiles('#spFoldF',['/tmp/ship/t/label_205355863_1767000000.pdf','/tmp/ship/t/205355863_eInvoice.pdf','/tmp/ship/t/label_205355888_1767000000.pdf']);
console.log(await dl('#spFoldGo','fold2.zip'));console.log((await p.textContent('#spFoldMsg')).slice(0,600));
// 5 catalog-style totals: FSN list no qty
console.log('LIST',await read('ACCH6S4GUTZAGPYW\nACCH6S4HWAKYYHQV'));
// phone
await p.setViewportSize({width:390,height:800});await p.waitForTimeout(400);await tab('sku');await p.waitForTimeout(300);await p.screenshot({path:OUT+'phone.png'});
const ov=await p.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth);console.log('phone overflow',ov);
console.log('errs',JSON.stringify(errs));await br.close();process.exit(0)})().catch(e=>{console.log('CRASH',e.message.slice(0,600));process.exit(1)});

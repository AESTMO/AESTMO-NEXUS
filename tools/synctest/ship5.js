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
const dl=async(sel,name)=>{const [d]=await Promise.all([p.waitForEvent('download',{timeout:60000}),p.click(sel)]);await d.saveAs(OUT+name);return d.suggestedFilename()};
let ok=true;const chk=(c,m)=>{console.log(c?'ok  ':'FAIL',m);if(!c)ok=false};
console.log(await p.textContent('#spLstN'));chk(/4208 listings built in/.test(await p.textContent('#spLstN')),'built-in count');
// SKU + qty only (AV), one by FSN only, one unknown
await p.fill('#spPaste','AV_Vivo_V70FE_5G_Candy_Purple 20\nACCHMTYYDN6AFFNF 10\nav_oppo_f35pro5g_bracket_black\t5\nAM_Unknown_SKU 3');await p.click('#spRead');await p.waitForTimeout(400);
const r=await p.evaluate(()=>NX_SHIP.state().rows.map(r=>[r.code,r.sku,r.qty].join('|')));console.log(r.join('  '));
chk(r[0]==='ACCHMYAZY42KJCGQ|AV_Vivo_V70FE_5G_Candy_Purple|20','FSN from SKU');chk(r[1]==='ACCHMTYYDN6AFFNF|AV_Infinix_Note60Pro5G_Bracket_Black|10','SKU from FSN');chk(r[2].startsWith('ACCHSKCNTJDH6C5S|'),'case-insensitive SKU');chk(r[3].startsWith('|AM_Unknown'),'unknown stays without FSN');
console.log(await dl('#spBulkGo','bulk5.csv'));const c=fs.readFileSync(OUT+'bulk5.csv','utf8').trim().split(/\r?\n/);console.log(c.join('\n'));
chk(c[1]==='ACCHMYAZY42KJCGQ,AV_Vivo_V70FE_5G_Candy_Purple,20,LSTACCHMYAZY42KJCGQ9YWTK0,189,100','listing id + price 189');chk(c[2].endsWith(',LSTACCHMTYYDN6AFFNF1HVNXU,366,100'),'price 366');chk(c.length===4,'3 rows');
// upload a listing file for AM
fs.writeFileSync(OUT+'am-list.csv','Seller SKU Id,Flipkart Serial Number,Listing ID,Your Selling Price,Title\nAM_Unknown_SKU,ACCHM254HNCGW3YG,LSTACCHM254HNCGW3YGDNYUWV,282,AESTMO\n');
await p.setInputFiles('#spLst',OUT+'am-list.csv');await p.waitForTimeout(2000);console.log(await p.textContent('#spLstN'));
const r2=await p.evaluate(()=>NX_SHIP.state().rows[3]);chk(r2.code==='ACCHM254HNCGW3YG','uploaded listing fills FSN');
await dl('#spBulkGo','bulk6.csv');chk(/ACCHM254HNCGW3YG,AM_Unknown_SKU,3,LSTACCHM254HNCGW3YGDNYUWV,282,100/.test(fs.readFileSync(OUT+'bulk6.csv','utf8')),'uploaded listing in CSV');
// the user's own listing text file uploads too
await p.setInputFiles('#spLst','/mnt/user-data/uploads/20e26c1d-attachment.txt');await p.waitForTimeout(1500);console.log(await p.textContent('#spLstN'));chk(/4209 uploaded|4208 uploaded/.test(await p.textContent('#spLstN')),'text file upload');
console.log(ok?'ALL PASSED':'FAILED','errs',JSON.stringify(errs));await br.close();process.exit(0)})().catch(e=>{console.log('CRASH',e.message.slice(0,600));process.exit(1)});

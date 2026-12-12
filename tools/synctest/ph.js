const {chromium}=require('/opt/npm-tools/node_modules/playwright');const http=require('http'),crypto=require('crypto');
const PORT=+process.env.PORT,B='http://127.0.0.1:'+PORT;const sha=(s,p)=>crypto.createHash('sha256').update(s+':'+p).digest('hex');
const admin=(op,x)=>new Promise(res=>{const q=http.request(B+'/fs/admin',{method:'POST'},r=>{let s='';r.on('data',c=>s+=c);r.on('end',()=>res(JSON.parse(s)))});q.end(JSON.stringify(Object.assign({op},x||{})))});
(async()=>{const now=Date.now(),AL=['inv','ledger','scan','hht','reorder','returns','reviews','upload','tools'];
const seed=[{p:'users/u_boss',d:{id:'u_boss',loginId:'boss',label:'Boss',job:'OWNER',role:'owner',allow:AL,deny:[],noGuide:true,adm:true,salt:'s',hash:sha('s','pw')}},{p:'meta/appsettings',d:{otp:false}}];
seed.forEach(x=>x.t=now-864e5);await admin('reset');await admin('seed',{docs:seed});
const br=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox']});
const W=+process.env.W||360,H=740;
const cx=await br.newContext({viewport:{width:W,height:H},deviceScaleFactor:2,isMobile:true,hasTouch:true,userAgent:'Mozilla/5.0 (Linux; Android 13; Pixel 6) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36 AestmoNexusApp/2.3'});
await cx.addInitScript('window.__cid="ph"');const p=await cx.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message.slice(0,160)));
await p.goto(B+'/');await p.waitForSelector('#lgId',{timeout:40000});await p.screenshot({path:'/tmp/st/ph-login.png'});await p.fill('#lgId','boss');await p.fill('#lgPw','pw');await p.click('#lgGo');await p.waitForTimeout(6000);for(let k=0;k<3;k++){await p.evaluate(()=>{const b=[...document.querySelectorAll('button')].find(x=>x.offsetParent&&/^Skip$/.test(x.textContent.trim()));b&&b.click()});await p.waitForTimeout(400)}
const hdr=await p.evaluate(()=>[...document.querySelector('header.top').children].filter(e=>e.getBoundingClientRect().width).map(e=>(e.id||e.className.split(' ')[0])+':'+Math.round(e.getBoundingClientRect().left)+'-'+Math.round(e.getBoundingClientRect().right)).join(' '));console.log('header:',hdr,'| innerWidth',await p.evaluate(()=>innerWidth));
const tabs=await p.evaluate(()=>[...new Set([...document.querySelectorAll('button[data-tab]')].map(b=>b.dataset.tab))]);
const only=process.env.ONLY?process.env.ONLY.split(','):null;
for(const t of tabs){if(only&&!only.includes(t))continue;
 await p.evaluate(t=>{const b=document.querySelector('nav button[data-tab="'+t+'"]')||document.querySelector('button[data-tab="'+t+'"]');b&&b.click()},t);await p.waitForTimeout(900);
 const r=await p.evaluate(()=>{const vw=Math.min(innerWidth,screen.width),out=[];const sec=[...document.querySelectorAll('.wrap > section')].find(s=>getComputedStyle(s).display!=='none');
  const scrollX=el=>{for(let e=el.parentElement;e&&e!==document.body;e=e.parentElement){const o=getComputedStyle(e).overflowX;if((o==='auto'||o==='scroll')&&e.scrollWidth>e.clientWidth+2)return true}return false};
  const clip=el=>{for(let e=el.parentElement;e&&e!==document.body;e=e.parentElement){const cs=getComputedStyle(e);if((cs.overflowX==='hidden'||cs.overflowX==='clip')){const b=e.getBoundingClientRect(),r=el.getBoundingClientRect();if(r.right>b.right+3||r.left<b.left-3)return true}}return false};
  if(sec)sec.querySelectorAll('button,a.btn,input,select,textarea,label.btn,.btn').forEach(el=>{const r=el.getBoundingClientRect();if(!r.width||!r.height)return;const cs=getComputedStyle(el);if(cs.visibility==='hidden')return;
   const off=r.right>vw+3||r.left<-3;if((off&&!scrollX(el))||clip(el))out.push((el.id?'#'+el.id:el.tagName.toLowerCase())+' "'+((el.innerText||el.placeholder||el.value||'')+'').trim().slice(0,22)+'" x'+Math.round(r.left)+'-'+Math.round(r.right)+(off&&!scrollX(el)?' OFFSCREEN':' CLIPPED'));
   else if(off)out.push('~scroll '+(el.id?'#'+el.id:el.tagName.toLowerCase())+' "'+((el.innerText||'')+'').trim().slice(0,18)+'"')});
  return {sec:sec&&sec.id,pageW:document.documentElement.scrollWidth,vw,h:sec?Math.round(sec.getBoundingClientRect().height):0,out}});
 const hard=r.out.filter(x=>!x.startsWith('~')),soft=r.out.filter(x=>x.startsWith('~'));
 console.log(t.padEnd(11),'sec='+r.sec,'pageW='+r.pageW+(r.pageW>r.vw+2?' !!WIDER THAN SCREEN('+r.vw+')':''),'| hidden:',hard.length,hard.slice(0,6).join(' ; '),soft.length?'| need sideways scroll: '+soft.length+' '+soft.slice(0,3).join(' ; '):'');
 await p.screenshot({path:'/tmp/st/ph-'+(process.env.TAG||'')+t+'.png',fullPage:false})}
console.log('errs',JSON.stringify(errs.slice(0,5)));await br.close();process.exit(0)})().catch(e=>{console.log('CRASH',e.message.slice(0,400));process.exit(1)});

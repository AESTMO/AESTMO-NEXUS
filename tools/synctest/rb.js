const {chromium}=require('/opt/npm-tools/node_modules/playwright');const PORT=+process.env.PORT,B='http://127.0.0.1:'+PORT;
(async()=>{const br=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox']});const p=await br.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message.slice(0,150)));
await p.goto(B+'/');await p.waitForSelector('#lgId',{timeout:40000});
const r=await p.evaluate(async()=>{const out=[];const page=(n)=>'Title: P'+n+'\n10 ratings and\n1\n★\n1\n2\n★\n2\n3\n★\n3\n4\n★\n4\n5\n★\n'+n;const RE=/ratings? and[\s\S]*5\n★\n[\d,]+/;
 let cur=page(1),navAt=0,next=null,lag=600,hang='';
 const mcp={callTool:(s,tool,a)=>{ if(tool===hang) return new Promise(()=>{}); if(tool==='navigate'){ next=a.url; navAt=Date.now(); return Promise.resolve({content:[{type:'text',text:'ok'}]}); } if(next&&Date.now()-navAt>=lag){ cur=next==='same'?cur:page(+next); next=null; } return Promise.resolve({content:[{type:'text',text:cur}]}); }};
 let t=performance.now(),x=await rvBrowse(mcp,'2',RE,0);out.push('new page appears after 0.6 s → got '+x.split('\n')[0]+' in '+Math.round(performance.now()-t)+' ms');
 lag=100;t=performance.now();x=await rvBrowse(mcp,'3',RE,0);out.push('fast page (0.1 s) → got '+x.split('\n')[0]+' in '+Math.round(performance.now()-t)+' ms');
 t=performance.now();x=await rvBrowse(mcp,'same',RE,0);out.push('a different product whose page text is identical → accepted after '+Math.round(performance.now()-t)+' ms');
 hang='get_page_text';t=performance.now();try{await rvBrowse(mcp,'5',RE,0);out.push('HANG NOT CAUGHT')}catch(e){out.push('page that never answers → "'+e.message+'" after '+Math.round((performance.now()-t)/1000)+' s (run carries on)')}
 return out});
console.log(r.join('\n'));console.log('errs',JSON.stringify(errs));await br.close();process.exit(0)})().catch(e=>{console.log('CRASH',e.message.slice(0,300));process.exit(1)});

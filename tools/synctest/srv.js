// tiny stand-in for Firestore: one shared "cloud", listeners by polling, and a count of billed reads per device
const http=require('http'),fs=require('fs');const ROOT='/home/claude/aestmo-nexus';
let DOCS={},VER=0,READS={},WRITES={};
const match=(d,w)=>w.every(([f,op,v])=>{const a=d[f];return op==='<'?a<v:op==='<='?a<=v:op==='>'?a>v:op==='>='?a>=v:a===v});
const CLIENT=`(function(){var CID=sessionStorage.getItem('cid')||('c'+Math.random().toString(36).slice(2,8));sessionStorage.setItem('cid',CID);if(window.__cid)CID=window.__cid;var LID=0,wq=[];
function post(u,b){return fetch(u,{method:'POST',body:JSON.stringify(Object.assign({cid:window.__cid||CID},b))}).then(function(r){return r.json()})}
function pump(){if(window.__fsOffline||!wq.length)return;var w=wq.shift();post(w.u,w.b).then(function(){w.res();pump()},function(){wq.unshift(w)})}
setInterval(pump,150);
function mk(id,data){return {id:id,data:function(){return JSON.parse(JSON.stringify(data))},metadata:{hasPendingWrites:false},exists:function(){return true}}}
function onSnapshot(target,a,b,c){var opts=typeof a==='function'?null:a,cb=opts?b:a,lid=++LID,known={},res={},first=true,stop=false,wasOff=false;
 if(opts&&opts.includeMetadataChanges&&window.__fsCacheFirst!==false)setTimeout(function(){if(stop)return;if(target.kind==='doc')cb({metadata:{fromCache:true},exists:function(){return false},data:function(){return undefined}});else cb({metadata:{fromCache:true},size:0,docs:[],forEach:function(){},docChanges:function(){return []}})},0);
 function tick(){if(stop)return;if(window.__fsOffline){wasOff=true;setTimeout(tick,200);return}
  post('/fs/poll',{lid:lid,target:target,known:known,first:first||wasOff}).then(function(r){if(stop)return;wasOff=false;
   if(target.kind==='doc'){if(first||r.changed){first=false;known=r.known;cb({metadata:{fromCache:false},exists:function(){return r.exists},data:function(){return r.data}})}}
   else{var ch=[];r.docs.forEach(function(d){var t=known[d.id]===undefined?'added':'modified';known[d.id]=d.ver;res[d.id]=d.data;if(d.by!==(window.__cid||CID))ch.push({type:t,doc:mk(d.id,d.data)})});
    r.removed.forEach(function(id){var old=res[id];delete known[id];delete res[id];if(r.removedBy[id]!==(window.__cid||CID))ch.push({type:'removed',doc:mk(id,old)})});
    if(first||r.docs.length||r.removed.length){first=false;var ids=Object.keys(res);cb({metadata:{fromCache:false},size:ids.length,docs:ids.map(function(i){return mk(i,res[i])}),forEach:function(f){ids.forEach(function(i){f(mk(i,res[i]))})},docChanges:function(){return ch}})}}
   setTimeout(tick,200)},function(){setTimeout(tick,500)})}
 setTimeout(tick,30);return function(){stop=true}}
window.nxFirebase={cfg:{},col:'c',initializeApp:function(){return {}},getAuth:function(){return {}},signInWithEmailAndPassword:function(){return Promise.resolve()},signOut:function(){},
 onAuthStateChanged:function(a,cb){setTimeout(function(){cb({uid:'u',isAnonymous:false})},20)},initializeFirestore:function(){return {}},persistentLocalCache:function(){return {}},persistentSingleTabManager:function(){return {}},
 collection:function(){return {kind:'q',w:[]}},doc:function(db,c,id){return {kind:'doc',id:id}},query:function(q){return {kind:'q',w:q.w.concat([].slice.call(arguments,1))}},where:function(f,op,v){return [f,op,v]},
 setDoc:function(ref,data){return new Promise(function(res){wq.push({u:'/fs/set',b:{id:ref.id,data:data},res:res});pump()})},deleteDoc:function(ref){return new Promise(function(res){wq.push({u:'/fs/del',b:{id:ref.id},res:res});pump()})},onSnapshot:onSnapshot};
if(window.__noWhere){delete window.nxFirebase.query;delete window.nxFirebase.where}})();`;
const PAGE=pc=>`<!doctype html><meta charset=utf8><body><script>${pc?`window.nxNative={dbLoad:function(){return localStorage.getItem('pcdb')||'{}'},dbSave:function(s){localStorage.setItem('pcdb',s);return Promise.resolve()},dbSaveSync:function(s){localStorage.setItem('pcdb',s)},getFolder:function(){return Promise.resolve('x')},pickFolder:function(){return Promise.resolve('')},openFolder:function(){return Promise.resolve()},list:function(){return Promise.resolve([])},read:function(){return Promise.resolve(null)},onSaved:function(){},write:function(){return Promise.resolve('f')}};`:''}</script><script src="/vendor/firebase-bundle.js"></script><script src="/desktop-shim.js"></script><script>window.dbp=window.claude.use('db');window.dbp.then(function(d){window.db=d;window.ready=true})</script>`;
const dead={};
http.createServer((q,r)=>{const u=q.url.split('?')[0];let body='';q.on('data',c=>body+=c);q.on('end',()=>{
 if(u==='/t.html'||u==='/pc.html'){r.setHeader('content-type','text/html');r.end(PAGE(u==='/pc.html'));return}
 if(u==='/vendor/firebase-bundle.js'){r.setHeader('content-type','text/javascript');r.end(CLIENT);return}
 if(u==='/desktop-shim.js'){r.setHeader('content-type','text/javascript');r.end(fs.readFileSync(process.env.SHIM||ROOT+'/desktop-shim.js'));return}
 if(!u.startsWith('/fs/')){let f=ROOT+decodeURIComponent(u.endsWith('/')?u+'index.html':u);if(!fs.existsSync(f)||fs.statSync(f).isDirectory()){r.statusCode=404;r.end('');return}r.setHeader('content-type',f.endsWith('.html')?'text/html':f.endsWith('.js')?'text/javascript':f.endsWith('.css')?'text/css':'application/json');r.end(fs.readFileSync(f));return}
 const b=body?JSON.parse(body):{},cid=b.cid||'x';let out={};
 if(u==='/fs/set'){DOCS[b.id]={data:b.data,ver:++VER,by:cid};WRITES[cid]=(WRITES[cid]||0)+1}
 else if(u==='/fs/del'){if(DOCS[b.id]){delete DOCS[b.id];dead[b.id]=cid}WRITES[cid]=(WRITES[cid]||0)+1}
 else if(u==='/fs/poll'){const t=b.target,known=b.known||{};
  if(t.kind==='doc'){const d=DOCS[t.id],v=d?d.ver:0;out={exists:!!d,data:d&&d.data,known:v,changed:known!==v};if(b.first||out.changed)READS[cid]=(READS[cid]||0)+1}
  else{const docs=[],removed=[],removedBy={},seen={};for(const id in DOCS){const d=DOCS[id];if(!match(d.data,t.w))continue;seen[id]=1;if(known[id]!==d.ver)docs.push({id,data:d.data,ver:d.ver,by:b.first?'':d.by})}
   for(const id in known)if(!seen[id]){removed.push(id);removedBy[id]=dead[id]||''}
   READS[cid]=(READS[cid]||0)+Math.max(docs.length,b.first?1:0);out={docs,removed,removedBy}}}
 else if(u==='/fs/admin'){if(b.op==='seed')for(const x of b.docs)DOCS[x.p.split('/').map(encodeURIComponent).join('~')]={data:{p:x.p,d:JSON.stringify(x.d),t:x.t},ver:++VER,by:'seed'};
  else if(b.op==='rawdel'){const id=b.p.split('/').map(encodeURIComponent).join('~');delete DOCS[id];dead[id]='legacy'}
  else if(b.op==='reset'){DOCS={};READS={};WRITES={}}
  else if(b.op==='zero'){READS={};WRITES={}}
  out={reads:READS,writes:WRITES,n:Object.keys(DOCS).length,paths:b.op==='dump'?Object.values(DOCS).map(d=>d.data.p).sort():undefined,docs:b.op==='dumpfull'?Object.fromEntries(Object.values(DOCS).map(d=>[d.data.p,JSON.parse(d.data.d)])):undefined}}
 r.setHeader('content-type','application/json');r.end(JSON.stringify(out))})}).listen(+process.env.PORT||9600);

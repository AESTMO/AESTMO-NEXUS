/* Shipment tab: SKU labels, shipment labels, shipment folder. Everything is made in the browser; nothing goes to the cloud. */
(function(){
'use strict';
var $=function(i){return document.getElementById(i);};
if(!$('ship')) return;
var LS='nx_ship_v1';
var DEF={
  fk_a4:{w:99.1,h:57,cols:2,rows:5,top:6,left:4.65,cg:2.5,rg:0,fs:6.6,bw:76,bh:9.5},
  fk_roll:{w:99.1,h:57,fs:6.6,bw:76,bh:9.5},
  amz_roll:{w:50,h:25,fs:6,bw:42,bh:9},
  amz_a4:{w:64,h:34,cols:3,rows:8,top:12.5,left:6.5,cg:2.5,rg:0,fs:7.5,bw:54,bh:12},
  box_roll:{w:75,h:125,fs:64,fs2:34},
  box_a4:{w:99.1,h:57,cols:2,rows:5,top:6,left:4.65,cg:2.5,rg:0,fs:60,fs2:34}
};
var SZL={w:'Label width',h:'Label height',cols:'Across',rows:'Down',top:'Top margin',left:'Left margin',cg:'Gap across',rg:'Gap down',fs:'Text size (pt)',fs2:'CID size (pt)',bw:'Barcode width',bh:'Barcode height'};
var ACC={
  sm:{name:'Aestmo',seller:'S.M. ENTERPRISES',short:'SM',trk:'AESTMO',brand:'Aestmo',mfr:'S.M Enterprises,',care:'S.M Enterprises',addr:'C-180A,Mayaouri Phase 2, New Delhi-110064 (INDIA)',mail:'aestmo123@gmail.com',phone:'+91 9821263577',mrp:'MRP Rs.999.00 (Inclusive of all Taxes)',dim:'(15.5*7.5*1) cm',gen:'Cases and Covers',net:'1 Unit'},
  av:{name:'AELVOUX',seller:'AERTOXX',short:'Aertoxx',trk:'AERTOXX',brand:'AELVOUX',mfr:'AELVOUX',care:'AELVOUX',addr:'C-180A, 1st Floor, Mayapuri, Phase 2, New Delhi - 110064 (INDIA)',mail:'aertoxx123@gmail.com',phone:'+91 9821263577',mrp:'MRP Rs.999.00 (Inclusive of all Taxes)',dim:'(15.5*7.5*1) cm',gen:'Cases and Covers',net:'1 Unit'}
};
var ACCL={brand:'Brand',mfr:'Manufactured By & Marketed By',care:'Customer Care Details',addr:'Address',mail:'Customer Care Email',phone:'Customer Care No.',mrp:'MRP line',dim:'Dimensions',gen:'Generic Name',net:'Net Quantity',seller:'Seller name (packing slip)'};
var PLACE={KR:'Malur',WB:'Kolkata',MH:'Bhiwandi',HG:'Haringhata'};
var MON=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'], MONF=['January','February','March','April','May','June','July','August','September','October','November','December'];
var ST={acct:'sm',sz:{},acc:{},cat:{},sk:{},rtd:{l:26,b:17,h:11,w:12,v:20000},tp:'Ekart',tc:'Gagan',lid:{},ls:{},bs:282,bc:100,type:'fk',paper:'a4',bp:'roll',paste:'',cid:''};
try{ var o=JSON.parse(localStorage.getItem(LS)||'null'); if(o) for(var k in o) ST[k]=o[k]; }catch(e){}
function save(){ try{ localStorage.setItem(LS,JSON.stringify(ST)); }catch(e){} }
function sz(key){ var d=DEF[key],s=ST.sz[key]||{},o={},k; function ok(k){ var v=parseFloat(s[k]); return isFinite(v)&&(v>0||(v>=0&&/^(top|left|cg|rg)$/.test(k))); }
  for(k in d) o[k]=ok(k)?parseFloat(s[k]):d[k];
  var f=Math.min(o.w/d.w,o.h/d.h); if(Math.abs(f-1)>0.001) ['fs','fs2','bw','bh'].forEach(function(k){ if(k in d&&!ok(k)) o[k]=Math.round(d[k]*f*100)/100; }); /* a changed label size carries the barcode and text with it, unless they were typed too */
  return o; }
function acc(){ var a=ACC[ST.acct]||ACC.sm, s=(ST.acc[ST.acct]||{}), o={}; for(var k in a) o[k]=(s[k]!=null&&s[k]!=='')?s[k]:a[k]; return o; }
function T(s){ return String(s==null?'':s).replace(/\u00a0/g,' ').trim(); }
function num(s){ var v=parseFloat(String(s==null?'':s).replace(/,/g,'')); return isFinite(v)?Math.round(v):0; }
function E(s){ return String(s==null?'':s).replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c];}); }
function say(id,t,bad){ var m=$(id); m.className='sp-msg'+(bad?' bad':''); m.innerHTML=t; }
function tst(m,t){ try{ window.toast(m,t); }catch(e){} }
function fsafe(s){ return String(s).replace(/[\\/:*?"<>|\u0000-\u001f]+/g,'_').trim(); }
function dateStr(){ var v=$('spDate').value, d=v?new Date(v+'T00:00:00'):new Date(); return ('0'+d.getDate()).slice(-2)+'-'+('0'+(d.getMonth()+1)).slice(-2)+'-'+d.getFullYear(); }
function dateObj(){ var v=$('spDate').value; return v?new Date(v+'T00:00:00'):new Date(); }
function isFsn(s){ return /^[A-Z]{3}[A-Z0-9]{13}$/.test(s)&&!isFn(s); }
/* listings: built-in file + any the user uploaded (ST.ls) -> FSN: [sku, listing id, price] */
var LST=null,LSK=null;
function lst(){ if(!LST){ LST={}; try{ var b=JSON.parse(($('shiplist')||{}).textContent||'{}'); for(var f in b) LST[f]=[b[f][0],b[f][1].length<=8?'LST'+f+b[f][1]:b[f][1],b[f][2]]; }catch(e){} for(var g in ST.ls) LST[g]=ST.ls[g]; LSK={}; for(var k in LST) if(LST[k][0]) LSK[LST[k][0].toLowerCase()]=k; } return LST; }
function lidOf(c){ return ST.lid[c]||(lst()[c]||[])[1]||''; }
function priceOf(c){ return (lst()[c]||[])[2]||0; }
function isFn(s){ return /^(X00[A-Z0-9]{7}|B0[A-Z0-9]{8})$/.test(s); }
function isAmz(rows){ return rows.some(function(r){return isFn(r.code);}) && !rows.some(function(r){return isFsn(r.code);}); }

/* ---------- reading the list ---------- */
var ROWS=[], CIDS=[], NOTE=[];
function toAoa(text){
  return String(text).replace(/\r/g,'').split('\n').map(function(l){
    if(l.indexOf('\t')>=0) return l.split('\t').map(T);
    var m=l.trim(); if(!m) return [];
    if(m.indexOf(',')>=0&&!/\s{2,}/.test(m)) return m.split(',').map(T);
    if(/\s{2,}/.test(m)) return m.split(/\s{2,}/).map(T);
    return [m];
  });
}
function headOf(c){
  var s=c.toLowerCase().replace(/[._]/g,' ').replace(/\s+/g,' ').trim();
  if(/^(fsn|fnsku|flipkart serial number|product id)$/.test(s)) return 'code';
  if(/^(listing id|lid)$/.test(s)) return 'lid';
  if(/^selling price$/.test(s)) return 'sp';
  if(/^cost price$/.test(s)) return 'cp';
  if(/msku|master/.test(s)) return 'msku';
  if(/^(sku|seller sku|seller sku id|channel sku|sku id|model number|merchant sku)$/.test(s)) return 'sku';
  if(/^(total qty|total)$/.test(s)) return 'tot';
  if(/^(qty|quantity|unit|units|pcs|sent qty|label qty|labels|no of labels)$/.test(s)) return 'qty';
  if(/^(box|box no|box name|box number|ctn|ctn no|carton)$/.test(s)) return 'box';
  if(/^(warehouse|wh|fc|state)$/.test(s)) return 'wh';
  if(/^(cid|cid id|consignment id|consignment|shipment id|id)$/.test(s)) return 'cid';
  if(/pickup date$/.test(s)&&!/done/.test(s)) return 'pick';
  if(/^[A-Z]{2,4}\d?$/.test(c.trim())) return 'W';
  return '';
}
function parse(aoa){
  var rows=[],H=null,bcid='',last=null,note=[];
  aoa.forEach(function(r){
    var c=r.map(T); if(!c.some(function(x){return x;})) return;
    var j=c.filter(function(x){return x;}).join(' ');
    if(/^folder$/i.test(j)) return;
    var m=j.match(/^(?:consignment\s*)?(?:id|cid)\s*[:\-]\s*([A-Za-z0-9]{6,})$/i); if(m){ bcid=m[1].toUpperCase(); last=null; return; }
    var hs=c.map(headOf), known=hs.filter(function(x){return x&&x!=='W';}).length;
    if(known>=2&&!c.some(function(x){return isFsn(x)||isFn(x);})){
      H={wc:[]}; var lw=null;
      hs.forEach(function(h,i){
        if(h==='W'){ lw={name:c[i].toUpperCase(),q:i,b:null}; H.wc.push(lw); }
        else if(h==='box'&&lw&&lw.b==null&&lw.q===i-1){ lw.b=i; }
        else if(h&&H[h]==null) H[h]=i;
      });
      last=null; return;
    }
    var code='',sku='',msku='',qty=0,box='',wh='',cid='',pick='';
    if(H){
      code=H.code!=null?T(c[H.code]):''; sku=H.sku!=null?T(c[H.sku]):''; msku=H.msku!=null?T(c[H.msku]):'';
      if(!code&&!sku) return;
      if(H.lid!=null&&code&&T(c[H.lid])) ST.lid[code]=T(c[H.lid]);
      if(H.sp!=null&&num(c[H.sp])>0) ST.bs=num(c[H.sp]); if(H.cp!=null&&num(c[H.cp])>0) ST.bc=num(c[H.cp]);
      if(H.wc.length){
        H.wc.forEach(function(w){ var q=num(c[w.q]); if(q>0) rows.push({wh:w.name,box:w.b!=null?T(c[w.b]).toUpperCase():'',cid:'',code:code,sku:sku,msku:msku,qty:q,pick:''}); });
        return;
      }
      qty=H.qty!=null?num(c[H.qty]):(H.tot!=null?num(c[H.tot]):0);
      box=H.box!=null?T(c[H.box]).toUpperCase():''; wh=H.wh!=null?T(c[H.wh]).toUpperCase():''; cid=H.cid!=null?T(c[H.cid]).replace(/\.0$/,''):''; pick=H.pick!=null?T(c[H.pick]):'';
      if(!box&&last&&H.box!=null){ box=last.box; wh=wh||last.wh; cid=cid||last.cid; pick=pick||last.pick; }
      else { if(!wh&&last&&H.wh==null) wh=''; if(!cid) cid=bcid; }
    } else {
      var cells=c.filter(function(x){return x;});
      if(cells.length===1){ var mm=cells[0].match(/^(.*\S)\s+(\d{1,5})$/); if(mm) cells=[mm[1],mm[2]]; }
      var names=[];
      cells.forEach(function(x){
        if(isFsn(x)||isFn(x)){ if(!code) code=x; }
        else if(/^\d{8,12}$/.test(x)||/^FBA[A-Z0-9]{6,}$/.test(x)){ cid=x; }
        else if(/^\d{1,5}(\.0)?$/.test(x)){ if(!qty) qty=num(x); }
        else if(/^[A-Za-z]\d{1,3}$/.test(x)){ box=x.toUpperCase(); }
        else if(/^([A-Z]{2}|[A-Z]{3}\d)$/.test(x)){ wh=x; }
        else names.push(x);
      });
      sku=names[0]||''; msku=names[1]||'';
      if(!code&&!sku) return;
      if(!cid) cid=bcid;
    }
    last={wh:wh,box:box,cid:cid.toUpperCase(),code:code,sku:sku,msku:msku,qty:qty,pick:pick}; rows.push(last);
  });
  return rows;
}
function parseCids(text){
  var out=[];
  String(text||'').split(/\r?\n/).forEach(function(l){
    var m=l.trim().match(/^([A-Za-z]{2,4}\d?)[\s,|\/\-]+([A-Za-z]?\d{1,3})[\s,|\/\-]+(\d{8,12}|FBA[A-Za-z0-9]+)(?:[\s,|\/\-]+(.*))?$/);
    if(m) out.push({wh:m[1].toUpperCase(),box:m[2].toUpperCase(),cid:m[3].toUpperCase(),pick:T(m[4])});
  });
  return out;
}
function fill(rows){
  var bySku={},byCode={}; for(var f in ST.cat){ var v=ST.cat[f]; if(v[0]) bySku[v[0].toLowerCase()]=f; }
  for(var s in ST.sk){ var w=ST.sk[s]; if(w[0]) byCode[w[0]]=s; }
  var nf=0;
  rows.forEach(function(r){
    var key=r.sku.toLowerCase(), mem=ST.sk[key];
    if(!r.code&&isFsn(r.sku.toUpperCase())){ r.code=r.sku.toUpperCase(); r.sku=''; key=''; mem=null; }
    if(!r.code&&isFn(r.sku.toUpperCase())){ r.code=r.sku.toUpperCase(); r.sku=''; key=''; mem=null; }
    if(!r.code){ lst(); if(mem&&mem[0]) r.code=mem[0]; else if(bySku[key]) r.code=bySku[key]; else if(LSK[key]) r.code=LSK[key]; else { /* an MSKU typed as the name */ for(var q in ST.sk){ if(ST.sk[q][1]&&ST.sk[q][1].toLowerCase()===key&&ST.sk[q][0]){ r.code=ST.sk[q][0]; r.msku=ST.sk[q][1]; r.sku=ST.sk[q][2]||q; break; } } } }
    if(!r.sku&&r.code){ if(ST.cat[r.code]) r.sku=ST.cat[r.code][0]; else if(lst()[r.code]) r.sku=lst()[r.code][0]; else if(byCode[r.code]) r.sku=(ST.sk[byCode[r.code]][2])||byCode[r.code]; }
    key=r.sku.toLowerCase(); mem=ST.sk[key];
    if(!r.msku&&mem&&mem[1]) r.msku=mem[1];
    if(r.sku&&(r.code||r.msku)){ var old=ST.sk[key]||['','','']; ST.sk[key]=[r.code||old[0],r.msku||old[1],r.sku]; }
    if(!r.code) nf++;
  });
  return nf;
}
function realPick(p){ return /^not\b/i.test(T(p))?'':T(p); }
function boxes(){
  var map={},list=[];
  function get(wh,box,cid){ var k=wh+'|'+box+'|'+cid; if(!map[k]){ map[k]={wh:wh,box:box,cid:cid,pick:'',rows:[]}; list.push(map[k]); } return map[k]; }
  ROWS.forEach(function(r){ if(!r.box&&!r.cid) return; var b=get(r.wh,r.box,r.cid); b.rows.push(r); if(realPick(r.pick)) b.pick=realPick(r.pick); });
  CIDS.forEach(function(c){ var hit=list.filter(function(b){return b.cid===c.cid||(b.wh===c.wh&&b.box===c.box&&!b.cid);})[0]; if(!hit) hit=get(c.wh,c.box,c.cid); if(realPick(c.pick)) hit.pick=realPick(c.pick); });
  return list;
}
function readAll(aoa){
  ROWS=parse(aoa||toAoa($('spPaste').value)); CIDS=parseCids($('spCid').value); NOTE=[];
  if(CIDS.length){
    ROWS.forEach(function(r){ var c=r.cid?CIDS.filter(function(x){return x.cid===r.cid;}):[]; if(!c.length) c=CIDS.filter(function(x){return x.box===r.box&&(x.wh===r.wh||!r.wh);}); if(c.length===1||(c.length&&r.wh)){ if(!r.cid) r.cid=c[0].cid; if(!r.wh) r.wh=c[0].wh; if(c[0].pick) r.pick=c[0].pick; } });
  }
  /* a consignment ID with no warehouse typed: one row of the same ID may carry it */
  var whOf={}; ROWS.forEach(function(r){ if(r.cid&&r.wh) whOf[r.cid]=r.wh; }); ROWS.forEach(function(r){ if(r.cid&&!r.wh&&whOf[r.cid]) r.wh=whOf[r.cid]; });
  var nf=fill(ROWS); save(); if($('spBS')){ $('spBS').value=ST.bs; $('spBC').value=ST.bc; }
  if(ROWS.length){ var a=isAmz(ROWS); if(a&&ST.type!=='amz'){ ST.type='amz'; ST.paper='roll'; } if(!a&&ROWS.some(function(r){return isFsn(r.code);})&&ST.type!=='fk'){ ST.type='fk'; ST.paper='a4'; } syncSku(); }
  drawSum(nf);
}
function drawSum(nf){
  var h='';
  if(!ROWS.length&&!CIDS.length){ $('spSum').innerHTML=$('spPaste').value.trim()?'<div class="sp-warn">Nothing could be read from the list. Paste it with its heading row (FSN, SKU, Qty, Box&hellip;).</div>':''; return; }
  var pcs=0,sk={}; ROWS.forEach(function(r){ pcs+=r.qty; sk[r.code||r.sku]=1; });
  var bx=boxes(), noCid=bx.filter(function(b){return !b.cid;}).length;
  h+='<div class="sp-msg" style="margin:0 0 10px"><b>'+ROWS.length+'</b> rows &middot; <b>'+Object.keys(sk).length+'</b> SKUs &middot; <b>'+pcs+'</b> pcs'+(bx.length?' &middot; <b>'+bx.length+'</b> boxes':'')+'</div>';
  if(nf) h+='<div class="sp-warn">'+nf+' row'+(nf>1?'s have':' has')+' no FSN / FNSKU &mdash; no label can be made for '+(nf>1?'them':'it')+': '+E(ROWS.filter(function(r){return !r.code;}).slice(0,5).map(function(r){return r.sku;}).join(', '))+(nf>5?' &hellip;':'')+'</div>';
  if(bx.length&&noCid) h+='<div class="sp-warn">'+noCid+' box'+(noCid>1?'es have':' has')+' no CID yet. Labels can still be made; the shipment folder needs the CID (add it in the Warehouse / Box / CID list).</div>';
  if(bx.length){
    h+='<div class="sp-tw"><table class="sp-t"><tr><th>Warehouse</th><th>Box</th><th>CID</th><th>SKUs</th><th>Pcs</th><th>Pickup date</th></tr>';
    bx.forEach(function(b){ var p=0; b.rows.forEach(function(r){p+=r.qty;}); h+='<tr><td>'+E(b.wh)+'</td><td>'+E(b.box)+'</td><td>'+E(b.cid)+'</td><td>'+b.rows.length+'</td><td>'+p+'</td><td>'+E(b.pick)+'</td></tr>'; });
    h+='</table></div>';
  } else {
    h+='<div class="sp-tw"><table class="sp-t"><tr><th>#</th><th>FSN / FNSKU</th><th>SKU</th><th>MSKU</th><th>Qty</th></tr>';
    ROWS.slice(0,300).forEach(function(r,i){ h+='<tr><td>'+(i+1)+'</td><td>'+E(r.code)+'</td><td>'+E(r.sku)+'</td><td>'+E(r.msku)+'</td><td>'+(r.qty||'')+'</td></tr>'; });
    h+='</table></div>';
  }
  $('spSum').innerHTML=h;
}

/* ---------- drawing labels ---------- */
function newDoc(w,h){ var J=window.jspdf&&window.jspdf.jsPDF; if(!J) throw new Error('The PDF library did not load. Check the connection and open the page again.'); return new J({unit:'mm',format:[w,h],orientation:w>h?'l':'p',compress:true}); }
function bars(doc,code,x,y,w,h){
  var ws=window.code128Widths?window.code128Widths(code):c128(code), tot=0,i; for(i=0;i<ws.length;i++) tot+=+ws[i];
  var mw=w/tot,cx=x; doc.setFillColor(0,0,0);
  for(i=0;i<ws.length;i++){ var bw=+ws[i]*mw; if(i%2===0) doc.rect(cx,y,bw,h,'F'); cx+=bw; }
}
function c128(t){ throw new Error('Barcode part is missing — open the page again.'); }
function line(doc,t,cx,y,maxW,want){
  t=String(t); if(!t) return; var tw=doc.getTextWidth(t), hs=Math.min(want||1,maxW/tw);
  doc.text(t,cx-tw*hs/2,y,{horizontalScale:hs});
}
function monthTxt(){ return T($('spMon').value)||nextMon(); }
function nextMon(){ var d=new Date(); d.setDate(1); d.setMonth(d.getMonth()+1); return MON[d.getMonth()]+'- '+d.getFullYear(); }
function fkLines(r,A){
  var c=ST.cat[r.code]||[], col=c[1]||'', bc=c[2]||'';
  if(!col){ var m=r.sku.match(/_(Black|Blue|Red|Green|Pink|Purple|Brown|White|Grey|Gray|TP|Clear)$/i); if(m) col=/^(tp|clear)$/i.test(m[1])?'Transparent':m[1]; }
  return [r.code,'Model Number :- '+r.sku,'MSku :- '+(r.msku||''),'Brand :- '+A.brand,'Color :- '+col,'Brand Color :- '+bc,'Net Quantity :- '+A.net,'Dimensions :- '+A.dim,A.mrp,'Generic Name :- '+A.gen,'Month & Year of Manufacturing :- '+monthTxt(),'Manufactured By & Marketed By :- '+A.mfr,A.addr,'Customer Care Details :- '+A.care,A.addr,'Customer Care Email :- '+A.mail,'Customer Care No.: '+A.phone,'EAN/FSN/LID Barcode :- '+r.code];
}
function drawFk(doc,x,y,S,r,A){
  var top=Math.max(1,2.5*S.h/57), bw=Math.min(S.bw,S.w-4);
  bars(doc,r.code,x+(S.w-bw)/2,y+top,bw,S.bh);
  var L=fkLines(r,A), pitch=Math.min(S.fs*0.3607,(S.h-top-S.bh-0.8)/L.length);
  doc.setFont('helvetica','bold'); doc.setFontSize(Math.min(S.fs,pitch/0.3607*1.02)); doc.setTextColor(0,0,0);
  for(var i=0;i<L.length;i++) line(doc,L[i],x+S.w/2,y+top+S.bh+pitch*(i+1),S.w-4,1.645);
}
function drawAmz(doc,x,y,S,r){
  var bw=Math.min(S.bw,S.w-4), top=Math.max(1,S.h*0.06);
  bars(doc,r.code,x+(S.w-bw)/2,y+top,bw,S.bh);
  var L=[r.code,r.sku,r.msku||'','New'].filter(function(t,i){return t||i<2;}), room=S.h-top-S.bh-0.6, pitch=Math.min(S.fs*0.40,room/L.length);
  doc.setFont('helvetica','bold'); doc.setFontSize(Math.min(S.fs,pitch/0.37)); doc.setTextColor(0,0,0);
  for(var i=0;i<L.length;i++) line(doc,L[i],x+S.w/2,y+top+S.bh+pitch*(i+0.9),S.w-3,1);
}
function drawNote(doc,x,y,S,a,b){
  doc.setTextColor(0,0,0); doc.setFont('helvetica','bold'); doc.setFontSize(Math.min(22,S.h*1.0)); line(doc,a,x+S.w/2,y+S.h*0.45,S.w-4,1);
  if(b){ doc.setFontSize(Math.min(9,S.h*0.36)); line(doc,b,x+S.w/2,y+S.h*0.78,S.w-3,1); }
}
/* items: {t:'L',r} label, {t:'B'} new sheet, {t:'N',a,b} notice label (roll), {t:'E',a,b} end page */
function sheetPdf(items,S,roll,draw,outline){
  var doc=null,slot=0,per=roll?1:S.cols*S.rows,first=true,n=0;
  function page(w,h){ if(first){ doc=newDoc(w,h); first=false; } else doc.addPage([w,h],w>h?'l':'p'); }
  items.forEach(function(it){
    if(roll){
      if(it.t==='B') return;
      page(S.w,S.h);
      if(it.t==='L'){ draw(doc,0,0,S,it.r); n++; } else drawNote(doc,0,0,S,it.a,it.b);
      return;
    }
    if(it.t==='N') return;
    if(it.t==='B'){ if(slot!==0) slot=per; return; }
    if(it.t==='E'){ page(210,297); slot=per; doc.setFont('helvetica','bold'); doc.setTextColor(0,0,0); doc.setFontSize(110); line(doc,it.a,105,130,180,1); doc.setFontSize(80); line(doc,it.b,105,180,180,1); return; }
    if(first||slot>=per){ page(210,297); slot=0; }
    var cx=S.left+(slot%S.cols)*(S.w+S.cg), cy=S.top+Math.floor(slot/S.cols)*(S.h+S.rg);
    if(outline){ doc.setDrawColor(170); doc.setLineWidth(0.1); doc.rect(cx,cy,S.w,S.h); }
    draw(doc,cx,cy,S,it.r); slot++; n++;
  });
  if(!doc){ doc=newDoc(roll?S.w:210,roll?S.h:297); }
  return {doc:doc,n:n};
}
function skuCfg(){
  var type=$('spType').value, roll=$('spPaper').value==='roll', S=sz(type+'_'+(roll?'roll':'a4')), A=acc();
  var draw=type==='amz'?drawAmz:function(d,x,y,s,r){ drawFk(d,x,y,s,r,A); };
  return {type:type,roll:roll,S:S,draw:draw,per:roll?1:S.cols*S.rows,newpg:$('spNewPg').checked,notice:$('spNotice').checked,outline:$('spOutline').checked};
}
function itemsFor(rows,C,useQty){
  var it=[];
  rows.forEach(function(r,i){
    var n=useQty&&r.qty>0?r.qty:(C.roll?1:C.per);
    if(i>0){ if(C.newpg) it.push({t:'B'}); if(C.notice) it.push({t:'N',a:'NEXT SKU',b:r.sku}); }
    for(var k=0;k<n;k++) it.push({t:'L',r:r});
  });
  return it;
}
function uniq(rows){ var seen={},out=[]; rows.forEach(function(r){ if(r.code&&!seen[r.code]){ seen[r.code]=1; out.push(r); } }); return out; }
function goodRows(){ return ROWS.filter(function(r){return r.code;}); }
async function needLibs(zip){ if(zip&&!window.JSZip) await window.csLoadScript('vendor/jszip.min.js'); }
function need(){ if(!ROWS.length){ readAll(); } var g=goodRows(); if(!g.length){ throw new Error('First paste the shipment list in “1 · Shipment list” and press Read list.'); } return g; }
async function out(blob,name){ var r=await window.savePdfBlob(blob,name); return r!=='declined'; }
function catWarn(rows){ var nm=uniq(rows).filter(function(r){return !r.msku;}), w=nm.length?'\n<span style="color:#b42318">'+nm.length+' SKU'+(nm.length>1?'s have':' has')+' no MSKU in the list — the MSku line is blank: '+E(nm.slice(0,4).map(function(r){return r.sku||r.code;}).join(', '))+(nm.length>4?' …':'')+'. Paste the list with an MSKU column once; it is remembered after that.</span>':''; if($('spType').value!=='fk') return w; var m=uniq(rows).filter(function(r){return !(ST.cat[r.code]&&ST.cat[r.code][2]);}); return (m.length?'\n<span style="color:#b42318">'+m.length+' SKU'+(m.length>1?'s are':' is')+' not in the saved catalog — Brand Color is blank on '+(m.length>1?'their labels':'its label')+': '+E(m.slice(0,4).map(function(r){return r.sku||r.code;}).join(', '))+(m.length>4?' …':'')+'. Upload the catalog in “1 · Shipment list”.</span>':'')+w; }
async function skuZip(){
  try{
    var rows=need(), C=skuCfg(); await needLibs(true); say('spSkuMsg','Making labels…');
    var zip=new window.JSZip(), d=dateStr(), root=d+' Label Set/', total=0, files=0, amz=C.type==='amz';
    var bx=boxes().filter(function(b){return b.box&&b.rows.some(function(r){return r.code;});});
    var whs=[]; bx.forEach(function(b){ if(whs.indexOf(b.wh)<0) whs.push(b.wh); });
    var sum=[['Warehouse','Box','CID','SKUs','Labels','File']];
    for(var wi=0;wi<whs.length;wi++){
      var wh=whs[wi], all=[];
      bx.filter(function(b){return b.wh===wh;}).forEach(function(b){
        var rr=b.rows.filter(function(r){return r.code;}), it=itemsFor(rr,C,true);
        if(amz) it.push({t:'E',a:wh||'CTN',b:(wh?'CTN ':'')+b.box});
        if(all.length&&C.newpg) all.push({t:'B'}); all=all.concat(it);
        var p=sheetPdf(it,C.S,C.roll,C.draw,C.outline), nm=(wh?wh+' - ':'')+b.box+(b.cid?' - '+b.cid:'')+'.pdf';
        zip.file(root+(wh?fsafe(wh)+'/':'')+fsafe(nm),p.doc.output('arraybuffer')); total+=p.n; files++;
        sum.push([wh,b.box,b.cid,rr.length,p.n,nm]);
      });
      if(wh){ var pa=sheetPdf(all,C.S,C.roll,C.draw,C.outline); zip.file(root+fsafe(wh)+'/'+fsafe(wh)+' - All.pdf',pa.doc.output('arraybuffer')); files++; }
      await new Promise(function(r){setTimeout(r,0);});
    }
    var u=uniq(rows), one=bx.length?false:true;
    if(!amz||one){
      u.forEach(function(r,i){ var p=sheetPdf(itemsFor([r],C,one),C.S,C.roll,C.draw,C.outline); zip.file(root+'SKU Wise/'+('0'+(i+1)).slice(-2)+' - '+fsafe(r.sku||r.code)+'.pdf',p.doc.output('arraybuffer')); files++; if(one) total+=p.n; });
      var pall=sheetPdf(itemsFor(u,{roll:C.roll,per:C.per,newpg:true,notice:false},one),C.S,C.roll,C.draw,C.outline); zip.file(root+'All Labels '+d+'.pdf',pall.doc.output('arraybuffer')); files++;
    }
    var S1=sz(C.type+'_roll'); zip.file(root+'One Label Each '+d+'.pdf',sheetPdf(u.map(function(r){return {t:'L',r:r};}),S1,true,C.draw,false).doc.output('arraybuffer')); files++;
    if(bx.length) zip.file(root+(amz?'CTN_summary.csv':'Box_summary.csv'),'\ufeff'+sum.map(function(r){return r.map(function(c){return '"'+String(c).replace(/"/g,'""')+'"';}).join(',');}).join('\r\n'));
    var blob=await zip.generateAsync({type:'blob'});
    if(await out(blob,d+' Label Set.zip')) say('spSkuMsg','✓ <b>'+d+' Label Set.zip</b> — '+files+' PDFs, '+total+' labels'+(bx.length?' in '+bx.length+' boxes':'')+' ('+C.S.w+' × '+C.S.h+' mm, '+(C.roll?'roll':'A4 '+C.per+' per sheet')+'). Print at 100% / Actual size.'+catWarn(rows));
    else say('spSkuMsg','Save cancelled.');
  }catch(e){ console.error(e); say('spSkuMsg',E(e.message||e),1); }
}
async function skuPdf(oneEach){
  try{
    var rows=need(), C=skuCfg(); say('spSkuMsg','Making the PDF…'); await new Promise(function(r){setTimeout(r,30);});
    var p, d=dateStr(), name;
    if(oneEach){ p=sheetPdf(uniq(rows).map(function(r){return {t:'L',r:r};}),sz(C.type+'_roll'),true,C.draw,false); name='One Label Each '+d+'.pdf'; }
    else { p=sheetPdf(itemsFor(rows,C,true),C.S,C.roll,C.draw,C.outline); name=(C.type==='amz'?'FNSKU Labels ':'Product Labels ')+d+'.pdf'; }
    if(await out(p.doc.output('blob'),name)) say('spSkuMsg','✓ <b>'+E(name)+'</b> — '+p.n+' labels. Print at 100% / Actual size.'+catWarn(rows)); else say('spSkuMsg','Save cancelled.');
  }catch(e){ console.error(e); say('spSkuMsg',E(e.message||e),1); }
}

/* ---------- plain box labels ---------- */
function boxName(){ var v=(ST.bn||{})[ST.acct]; return v==null?acc().trk:T(v); }
function drawBoxL(doc,x,y,w,h,S,b){ /* landscape cell: "KR | A1", CID below, pickup date under it */
  doc.setTextColor(0,0,0); doc.setFont('helvetica','bold');
  var t=(b.wh?b.wh+' | ':'')+b.box, has=b.pick?1:0, nm=boxName();
  if(nm){ doc.setFontSize(Math.max(9,S.fs2*0.5)); line(doc,nm,x+w/2,y+h*0.16,w-8,1); }
  doc.setFontSize(nm?S.fs*0.8:S.fs); line(doc,t,x+w/2,y+h*(nm?(has?0.47:0.52):(has?0.40:0.46)),w-8,1);
  doc.setFontSize(nm?S.fs2*0.9:S.fs2); line(doc,b.cid,x+w/2,y+h*(nm?(has?0.71:0.82):(has?0.66:0.78)),w-8,1);
  if(has){ doc.setFontSize(Math.max(9,S.fs2*0.5)); line(doc,'Pickup Date: '+b.pick,x+w/2,y+h*0.9,w-8,1); }
}
function vtext(doc,t,x,cy,maxLen){ var tw=doc.getTextWidth(t), hs=Math.min(1,maxLen/tw); doc.text(t,x,cy+tw*hs/2,{angle:90,horizontalScale:hs}); }
function boxPdf(bx){
  var roll=$('spBoxPaper').value==='roll', S=sz(roll?'box_roll':'box_a4'), doc=null;
  if(roll){
    bx.forEach(function(b,i){
      if(i===0) doc=newDoc(S.w,S.h); else doc.addPage([S.w,S.h],S.w>S.h?'l':'p');
      if(S.w>S.h){ drawBoxL(doc,0,0,S.w,S.h,S,b); return; }
      var W=S.w,H=S.h; doc.setDrawColor(0); doc.setLineWidth(0.5); doc.roundedRect(4,4,W-8,H-8,4,4);
      doc.setFont('helvetica','bold'); doc.setTextColor(0,0,0);
      var nm=boxName(), mid=H*0.57, sx=W*(nm?0.60:0.62), cap=S.fs*0.718*0.3528, xl=((nm?W*0.215:W*0.07)+sx)/2+cap/2;
      doc.setLineWidth(0.4); doc.line(xl-cap-1.5,mid,xl+1.5,mid); doc.line(sx,H*0.11,sx,H*0.89);
      if(nm){ doc.setFontSize(Math.max(10,S.fs2*0.62)); vtext(doc,nm,W*0.2,H/2,H-26); }
      doc.setFontSize(S.fs); vtext(doc,b.wh||'',xl,(mid+H*0.89)/2,H*0.89-mid-6); vtext(doc,b.box,xl,(H*0.11+mid)/2,mid-H*0.11-6);
      doc.setFontSize(S.fs2); vtext(doc,b.cid,b.pick?W*(nm?0.765:0.78):W*(nm?0.80:0.82),H/2,H-26);
      if(b.pick){ doc.setFontSize(Math.max(9,S.fs2*0.36)); vtext(doc,'Pickup Date: '+b.pick,W*(nm?0.865:0.875),H/2,H-26); }
    });
  } else {
    var per=S.cols*S.rows;
    bx.forEach(function(b,i){
      var s=i%per; if(i===0) doc=newDoc(210,297); else if(s===0) doc.addPage([210,297],'p');
      drawBoxL(doc,S.left+(s%S.cols)*(S.w+S.cg),S.top+Math.floor(s/S.cols)*(S.h+S.rg),S.w,S.h,S,b);
    });
  }
  return {doc:doc,name:'Box Labels '+dateStr()+(roll?' Roll '+S.w+'x'+S.h:' A4')+'.pdf'};
}
async function boxGo(){
  try{ if(!ROWS.length&&!CIDS.length) readAll(); var bx=boxes().filter(function(b){return b.box;}); if(!bx.length) throw new Error('No boxes in the list. Add them in “1 · Shipment list” (the Warehouse / Box / CID list is enough).');
    var p=boxPdf(bx); if(await out(p.doc.output('blob'),p.name)) say('spBoxMsg','✓ <b>'+E(p.name)+'</b> — '+bx.length+' box labels.'); else say('spBoxMsg','Save cancelled.');
  }catch(e){ console.error(e); say('spBoxMsg',E(e.message||e),1); }
}

/* ---------- cutting labels out of portal PDFs ---------- */
var DPI=300;
async function libs(){ await window.csLibs(); await needLibs(true); }
function readBuf(f){ return new Promise(function(res,rej){ var r=new FileReader(); r.onload=function(){res(r.result);}; r.onerror=function(){rej(new Error('Could not read '+f.name));}; r.readAsArrayBuffer(f); }); }
async function openPdf(buf){ return window.pdfjsLib.getDocument({data:new Uint8Array(buf.slice(0))}).promise; }
async function pgText(pg,scale){ var tc=await pg.getTextContent(), vp=pg.getViewport({scale:scale}); return tc.items.filter(function(i){return i.str&&i.str.trim();}).map(function(i){ var p=vp.convertToViewportPoint(i.transform[4],i.transform[5]); return {s:i.str.trim(),x:p[0],y:p[1],h:Math.abs(i.transform[3])*scale}; }); }
async function pgCanvas(pg,scale){ var vp=pg.getViewport({scale:scale}), cv=document.createElement('canvas'); cv.width=Math.ceil(vp.width); cv.height=Math.ceil(vp.height); var cx=cv.getContext('2d'); cx.fillStyle='#fff'; cx.fillRect(0,0,cv.width,cv.height); await pg.render({canvasContext:cx,viewport:vp}).promise; return cv; }
function rowsInk(cv){ var w=cv.width,h=cv.height,d=cv.getContext('2d').getImageData(0,0,w,h).data, R=new Array(h), X0=new Array(h), X1=new Array(h);
  for(var y=0;y<h;y++){ var a=-1,b=-1,o=y*w*4; for(var x=0;x<w;x++){ var i=o+x*4; if(d[i]<225||d[i+1]<225||d[i+2]<225){ if(a<0) a=x; b=x; } } R[y]=a>=0; X0[y]=a; X1[y]=b; }
  return {R:R,X0:X0,X1:X1,w:w,h:h}; }
function bbox(ink,y0,y1){ var a=1e9,b=-1,t=-1,u=-1; for(var y=Math.max(0,y0);y<Math.min(ink.h,y1);y++){ if(ink.R[y]){ if(t<0) t=y; u=y; if(ink.X0[y]<a) a=ink.X0[y]; if(ink.X1[y]>b) b=ink.X1[y]; } } return t<0?null:{x:a,y:t,w:b-a+1,h:u-t+1}; }
function cut(cv,bb,m){ var c=document.createElement('canvas'); c.width=bb.w+2*m; c.height=bb.h+2*m; var x=c.getContext('2d'); x.fillStyle='#fff'; x.fillRect(0,0,c.width,c.height); x.drawImage(cv,bb.x,bb.y,bb.w,bb.h,m,m,bb.w,bb.h); return c; }
function gaps(ink,min){ var g=[],s=-1; for(var y=0;y<=ink.h;y++){ var blank=y<ink.h&&!ink.R[y]; if(blank){ if(s<0) s=y; } else if(s>=0){ if(y-s>=min&&s>0&&y<ink.h) g.push([s,y]); s=-1; } } return g; }
function pngBlob(cv){ return new Promise(function(res){ cv.toBlob(function(b){res(b);},'image/png'); }); }
/* one page -> list of {kind:'fk'|'fba'|'courier'|'page', cv, cid, box, wh, n} */
async function cutPage(pg){
  var scale=DPI/72, tx=await pgText(pg,scale), all=tx.map(function(t){return t.s;}).join(' '), cv=await pgCanvas(pg,scale), ink=rowsInk(cv), full=bbox(ink,0,ink.h);
  if(!full) return [];
  var m, fk=all.match(/fk_mp_(\d{6,})/);
  if(fk&&/Box\s*Name/i.test(all)){ m=all.match(/Box\s*Name\s*:?\s*([A-Za-z]?\d{1,3})\b/i); return [{kind:'fk',cv:cut(cv,full,20),cid:fk[1],box:m?m[1].toUpperCase():'',wh:whOfText(all),text:all}]; }
  var fba=all.match(/(FBA[A-Z0-9]{9})U0*(\d+)/), isF=fba||/PLEASE LEAVE THIS LABEL UNCOVERED/i.test(all);
  if(isF){
    var bn=all.match(/Box\s+(\d+)\s+of\s+(\d+)/i), n=bn?+bn[1]:(fba?+fba[2]:0), w4=(all.match(/\)\s*-\s*([A-Z]{3}\d)\b/)||all.match(/\b([A-Z]{3}\d)\b/)||[])[1]||'', id=fba?fba[1]:'';
    var tF=tx.filter(function(t){return /^FBA$/.test(t.s)||/^SHIP FROM:?$/i.test(t.s);}).sort(function(a,b){return a.y-b.y;})[0], tP=tx.filter(function(t){return /LEAVE THIS LABEL UNCOVERED/i.test(t.s);})[0], tC=tx.filter(function(t){return /AWB|Ship To:|Shipment Id/i.test(t.s)&&!/^SHIP TO:$/.test(t.s);}).sort(function(a,b){return a.y-b.y;})[0];
    if(tF&&tC){
      var g=gaps(ink,10), sp=null, fTop=tF.y-tF.h*1.3;
      if(tC.y<fTop){ g.forEach(function(q){ if(q[1]<=fTop+6&&q[0]>tC.y) sp=q; }); if(sp){ var a=bbox(ink,0,sp[0]), b=bbox(ink,sp[1],ink.h); if(a&&b) return [{kind:'courier',cv:cut(cv,a,20),cid:id,wh:w4,n:n},{kind:'fba',cv:cut(cv,b,20),cid:id,wh:w4,n:n}]; } }
      else if(tP){ for(var i=0;i<g.length;i++){ if(g[i][0]>=tP.y-2&&g[i][1]<=tC.y+6){ sp=g[i]; break; } } if(sp){ var a2=bbox(ink,0,sp[0]), b2=bbox(ink,sp[1],ink.h); if(a2&&b2) return [{kind:'courier',cv:cut(cv,b2,20),cid:id,wh:w4,n:n},{kind:'fba',cv:cut(cv,a2,20),cid:id,wh:w4,n:n}]; } }
    }
    return [{kind:tF||tP?'fba':'courier',cv:cut(cv,full,20),cid:id,wh:w4,n:n}];
  }
  return [{kind:'page',cv:cut(cv,full,20),text:all}];
}
function whOfText(t){ if(/Haringhata/i.test(t)) return 'HG'; if(/Uluberia|Kolkata|West Bengal/i.test(t)) return 'WB'; if(/Malur|Karnataka/i.test(t)) return 'KR'; if(/Bhiwandi|Maharashtra/i.test(t)) return 'MH'; return ''; }
async function imgPdf(cvs){ /* each picture on its own page, the page the size of the picture */
  var pdf=await window.PDFLib.PDFDocument.create();
  for(var i=0;i<cvs.length;i++){ var c=cvs[i], k=c.pt||72/DPI, bytes=new Uint8Array(await (await pngBlob(c.cv)).arrayBuffer()), im=await pdf.embedPng(bytes), p=pdf.addPage([c.cv.width*k,c.cv.height*k]); p.drawImage(im,{x:0,y:0,width:c.cv.width*k,height:c.cv.height*k}); }
  return pdf.save();
}
async function cropGo(){
  var fs=[].slice.call($('spCropF').files||[]);
  try{
    if(!fs.length) throw new Error('Choose the label PDF files first.');
    say('spCropMsg','Reading '+fs.length+' file'+(fs.length>1?'s':'')+'…'); await libs(); $('spCropPrev').innerHTML='';
    var zip=new window.JSZip(), fkAll=[], amzBy={}, n=0, log=[];
    for(var f=0;f<fs.length;f++){
      var pdf=await openPdf(await readBuf(fs[f]));
      for(var p=1;p<=pdf.numPages;p++){
        say('spCropMsg','Cutting '+E(fs[f].name)+' — page '+p+' of '+pdf.numPages+'…');
        var parts=await cutPage(await pdf.getPage(p));
        for(var i=0;i<parts.length;i++){
          var q=parts[i], name, dir='';
          if(q.kind==='fk'){ name=(q.box||'Box')+' Label - '+q.cid+'.png'; fkAll.push(q); }
          else if(q.kind==='page'){ name=fsafe(fs[f].name.replace(/\.pdf$/i,''))+' - page '+p+'.png'; fkAll.push(q); }
          else { dir=(q.wh?q.wh+'_':'')+(q.cid||fsafe(fs[f].name.replace(/\.pdf$/i,'')))+'/'; name='Box'+(q.n||p)+(q.kind==='fba'?'_FBA':'_Courier')+'.png'; (amzBy[dir]=amzBy[dir]||{id:q.cid||'Labels',list:[]}).list.push(q); }
          zip.file(dir+name,await pngBlob(q.cv)); n++;
          if(n<=8){ var im=new Image(); im.src=q.cv.toDataURL('image/png'); im.title=name; $('spCropPrev').appendChild(im); }
          log.push(dir+name);
        }
      }
    }
    if(!n) throw new Error('No label was found in the PDF.');
    if(fkAll.length) zip.file('Labels Cropped.pdf',await imgPdf(fkAll));
    for(var d in amzBy) zip.file(d+amzBy[d].id+'_Cropped.pdf',await imgPdf(amzBy[d].list));
    var blob=await zip.generateAsync({type:'blob'}), nm='Shipment Labels '+dateStr()+'.zip';
    if(await out(blob,nm)) say('spCropMsg','✓ <b>'+E(nm)+'</b> — '+n+' labels cut:\n'+E(log.slice(0,40).join('\n'))+(log.length>40?'\n…':'')); else say('spCropMsg','Save cancelled.');
  }catch(e){ console.error(e); say('spCropMsg',E(e.message||e),1); }
}

/* ---------- shipment folder ---------- */
function slipCanvas(seller,cid,rows){
  var CW=[185,410,800,193], W=1588, TH=72, RH=42, n=rows.length, H=TH*2+RH*(n+3), cv=document.createElement('canvas'); cv.width=W; cv.height=H;
  var x=cv.getContext('2d'); x.fillStyle='#D9D9D9'; x.fillRect(0,0,W,H); x.strokeStyle='#595959'; x.lineWidth=2; x.textAlign='center'; x.textBaseline='middle';
  var F='Calibri, Carlito, "Segoe UI", Arial, sans-serif';
  function cell(cx,cy,w,h,t,font,col){ x.strokeRect(Math.max(1,cx),Math.max(1,cy),Math.min(w,W-1-Math.max(1,cx)),Math.min(h,H-1-Math.max(1,cy))); if(t===''||t==null) return; x.font=font; x.fillStyle=col||'#000'; var tw=x.measureText(t).width, s=Math.min(1,(w-16)/tw); x.save(); x.translate(cx+w/2,cy+h/2+2); x.scale(s,1); x.fillText(t,0,0); x.restore(); }
  cell(0,0,W,TH,'SELLER NAME: '+seller,'bold 48px '+F); cell(0,TH,W,TH,'PACKING SLIP Consignment ID: '+cid,'bold 48px '+F);
  var y=TH*2, hd=['Box No.','FSN','SKU','Sent Qty'], tot=0;
  function row(vals,bold,cols){ var cx=0; for(var i=0;i<4;i++){ cell(cx,y,CW[i],RH,vals[i],(bold&&bold[i]?'bold ':'')+'27px '+F,cols&&cols[i]); cx+=CW[i]; } y+=RH; }
  row(hd,[1,1,1,1]);
  rows.forEach(function(r){ tot+=r.qty; row([r.box,r.code,r.sku,String(r.qty)],null,[null,'#404040']); });
  row(['','','',String(tot)],[0,0,0,1]); row(['','','','']);
  return cv;
}
async function slipXlsx(seller,cid,rows){
  if(!window.ExcelJS) await window.csLoadScript('vendor/exceljs.min.js');
  var wb=new window.ExcelJS.Workbook(), ws=wb.addWorksheet('Packing Slip'), n=rows.length;
  ws.columns=[{width:10.6},{width:24.6},{width:48.3},{width:11.6}];
  ws.addRow(['SELLER NAME: '+seller]); ws.addRow(['PACKING SLIP Consignment ID: '+cid]); ws.mergeCells('A1:D1'); ws.mergeCells('A2:D2');
  ws.addRow(['Box No.','FSN','SKU','Sent Qty']);
  rows.forEach(function(r){ ws.addRow([r.box,r.code,r.sku,r.qty]); });
  ws.addRow(['','','',{formula:'SUM(D4:D'+(3+n)+')',result:rows.reduce(function(a,r){return a+r.qty;},0)}]); ws.addRow(['','','','']);
  var bd={style:'thin',color:{argb:'FF595959'}};
  ws.eachRow(function(row,ri){ for(var c=1;c<=4;c++){ var cell=row.getCell(c); cell.fill={type:'pattern',pattern:'solid',fgColor:{argb:'FFD9D9D9'}}; cell.border={top:bd,left:bd,bottom:bd,right:bd}; cell.alignment={horizontal:'center',vertical:'middle'};
    cell.font={name:'Calibri',size:ri<=2?20:11,bold:ri<=3||(ri===4+n&&c===4),color:{argb:(c===2&&ri>3&&ri<=3+n)?'FF404040':'FF000000'}}; } });
  return wb.xlsx.writeBuffer();
}
async function trackXlsx(bx,amz){
  if(!window.ExcelJS) await window.csLoadScript('vendor/exceljs.min.js');
  var wb=new window.ExcelJS.Workbook(), ws=wb.addWorksheet(amz?'Amazon Shipment':'Consignments'), A=acc(), d=dateObj();
  ws.columns=(amz?[12,16,42,7,11,12,17,12,12,22,16,11,20,20]:[12,24,44,7,12,12,13,10,12,22,14,11,20,20]).map(function(w){return {width:w};});
  ws.addRow(['ACCOUNT',amz?'FNSKU':'FSN','SKU','Unit','Box Name','Warehouse',amz?'Shipment ID':'CID ID','Pick By','Check By','Pack By','Tracking ID','Month','Pickup Date','Pickup Done Date']);
  var r=2;
  bx.forEach(function(b){
    if(!b.rows.length) return; var s=r;
    b.rows.forEach(function(x,i){ ws.addRow(i?[A.trk,x.code,x.sku,x.qty]:[A.trk,x.code,x.sku,x.qty,b.box,b.wh,/^\d+$/.test(b.cid)?+b.cid:b.cid,T($('spTP').value)||null,T($('spTC').value)||null,null,null,MONF[d.getMonth()],b.pick||(amz?null:'Not Pickup date'),null]); r++; });
    if(r-1>s) for(var c=5;c<=14;c++) ws.mergeCells(s,c,r-1,c);
  });
  var bd={style:'thin',color:{argb:'FF000000'}};
  ws.eachRow(function(row,ri){ for(var c=1;c<=14;c++){ var cell=row.getCell(c); cell.border={top:bd,left:bd,bottom:bd,right:bd}; cell.alignment={horizontal:'center',vertical:'middle'}; cell.font={name:'Arial',size:11,bold:ri===1}; if(ri===1) cell.fill={type:'pattern',pattern:'solid',fgColor:{argb:'FFFFFF00'}}; } });
  ws.views=[{state:'frozen',ySplit:1}];
  return wb.xlsx.writeBuffer();
}
async function slipInvPdf(slipCv,invBuf,keep){
  var P=window.PDFLib, pdf=await P.PDFDocument.create(), pg=pdf.addPage([595.28,841.89]);
  var im=await pdf.embedPng(new Uint8Array(await (await pngBlob(slipCv)).arrayBuffer())), w=520, h=w*slipCv.height/slipCv.width; if(h>770){ h=770; w=h*slipCv.width/slipCv.height; }
  pg.drawImage(im,{x:(595.28-w)/2,y:841.89-36-h,width:w,height:h});
  if(invBuf){ var src=await P.PDFDocument.load(invBuf.slice(0),{ignoreEncryption:true}); for(var k=0;k<3;k++){ var cp=await pdf.copyPages(src,keep); cp.forEach(function(x){pdf.addPage(x);}); } }
  return pdf.save();
}
function rtdCsv(b,boxN){ var R=ST.rtd; return ['BOX NUMBER,LENGTH (cm),BREADTH (cm),HEIGHT (cm),WEIGHT (kg),NOMINAL VALUE (INR),FSN,QUANTITY,BOX NAME'].concat(b.rows.filter(function(r){return r.code;}).map(function(r){return [1,R.l,R.b,R.h,R.w,R.v,r.code,r.qty,boxN].join(',');})).join('\r\n')+'\r\n'; }
function rtdSet(){ ST.rtd={l:+$('spRL').value||26,b:+$('spRB').value||17,h:+$('spRH').value||11,w:+$('spRW').value||12,v:+$('spRV').value||20000}; save(); }
async function rtdGo(){
  try{
    if(!ROWS.length) readAll();
    var bx=boxes().filter(function(b){return b.box&&b.rows.some(function(r){return r.code;});}); if(!bx.length) throw new Error('The list has no boxes. Paste the box-wise list in “1 · Shipment list” (FSN, SKU, Qty, Box, Warehouse, CID) and press Read list.');
    rtdSet(); var d=dateStr(), nm=function(b){ return fsafe((b.wh?b.wh+' - ':'')+b.box+(b.cid?' - '+b.cid:''))+'.csv'; }, noCid=bx.filter(function(b){return !b.cid;}).length, tail=noCid?'\n<span style="color:#b42318">'+noCid+' box'+(noCid>1?'es have':' has')+' no CID — the file name has no CID.</span>':'';
    if(bx.length===1){ if(await out(new Blob([rtdCsv(bx[0],bx[0].box)],{type:'text/csv'}),nm(bx[0]))) say('spFoldMsg','✓ <b>'+E(nm(bx[0]))+'</b>'+tail); else say('spFoldMsg','Save cancelled.'); return; }
    await needLibs(true); var zip=new window.JSZip(); bx.forEach(function(b){ zip.file('RTD CSV '+d+'/'+nm(b),rtdCsv(b,b.box)); });
    var zn='RTD CSV '+d+'.zip'; if(await out(await zip.generateAsync({type:'blob'}),zn)) say('spFoldMsg','✓ <b>'+E(zn)+'</b> — '+bx.length+' RTD files, one per box.'+tail); else say('spFoldMsg','Save cancelled.');
  }catch(e){ console.error(e); say('spFoldMsg',E(e.message||e),1); }
}
async function foldGo(){
  var fs=[].slice.call($('spFoldF').files||[]);
  try{
    if(!ROWS.length) readAll();
    var bx=boxes().filter(function(b){return b.rows.length;}); if(!bx.length) throw new Error('First paste the box-wise list in “1 · Shipment list” (FSN, SKU, Qty, Box and the CID) and press Read list.');
    say('spFoldMsg','Reading the files…'); await libs();
    ST.rtd={l:+$('spRL').value||26,b:+$('spRB').value||17,h:+$('spRH').value||11,w:+$('spRW').value||12,v:+$('spRV').value||20000}; ST.tp=$('spTP').value; ST.tc=$('spTC').value; save();
    var inv={}, lab={}, amzL=[], odd=[], log=[], warn=[], skipped=[];
    for(var f=0;f<fs.length;f++){
      say('spFoldMsg','Reading '+E(fs[f].name)+' ('+(f+1)+' of '+fs.length+')…');
      var buf=await readBuf(fs[f]), pdf=await openPdf(buf), p1=await pdf.getPage(1), t1=(await pgText(p1,1)).map(function(t){return t.s;}).join(' ');
      var m=t1.match(/Consignment Note Number\s*:?\s*(\d{6,})/i);
      if(/Stock Transfer Invoice|Tax Invoice|Consignment Note Number/i.test(t1)&&!/Box\s*Name/i.test(t1)){
        var id=m?m[1]:((t1.match(/fk_mp_(\d{6,})/)||fs[f].name.match(/(\d{8,12})/)||[])[1]||''), keep=[];
        for(var p=1;p<=pdf.numPages;p++){ var tt=(await pgText(await pdf.getPage(p),1)).map(function(t){return t.s;}).join(' ').trim(); if(!(tt.length<60&&/Authori[sz]ed Signatory/i.test(tt))&&!(p>1&&!tt)) keep.push(p-1); }
        if(id) inv[id]={buf:buf,keep:keep,name:fs[f].name}; else odd.push(fs[f].name);
      } else {
        var got=0;
        for(var q=1;q<=pdf.numPages;q++){ var parts=await cutPage(await pdf.getPage(q)); parts.forEach(function(x){ if(x.kind==='fk'){ lab[x.cid]=x; got++; } else if(x.kind==='fba'||x.kind==='courier'){ amzL.push(x); got++; } }); }
        if(!got) odd.push(fs[f].name);
      }
    }
    var zip=new window.JSZip(), d=dateStr(), A=acc(), root=d+' Shipment Folder/', amz=isAmz(ROWS), cnt={}, made=0;
    for(var i=0;i<bx.length;i++){
      var b=bx[i]; if(amz) continue;
      if(!b.cid){ warn.push((b.wh?b.wh+' ':'')+b.box+': no CID — folder not made'); continue; }
      if(fs.length&&!lab[b.cid]&&!inv[b.cid]){ skipped.push((b.wh?b.wh+' ':'')+b.box); continue; }
      say('spFoldMsg','Making folder '+(i+1)+' of '+bx.length+' — '+E(b.cid)+'…');
      var L=lab[b.cid], I=inv[b.cid], wh=b.wh||(L&&L.wh)||'', boxN=b.box||(L&&L.box)||'Box'; b.wh=wh;
      cnt[wh]=(cnt[wh]||0)+1;
      var dir=root+fsafe((wh||'Shipment')+(PLACE[wh]?'_'+PLACE[wh]:'')+'_'+A.short)+'/'+cnt[wh]+'. '+b.cid+'/';
      var rr=b.rows.map(function(r){return {box:boxN,code:r.code,sku:r.sku,qty:r.qty};}), sc=slipCanvas(A.seller,b.cid,rr);
      zip.file(dir+boxN+' Slip.png',await pngBlob(sc));
      zip.file(dir+'Packing_Slip_'+b.cid+'.xlsx',await slipXlsx(A.seller,b.cid,rr));
      if(L){ zip.file(dir+boxN+' Label.png',await pngBlob(L.cv)); zip.file(dir+boxN+' Slip + Label.pdf',await imgPdf([{cv:sc,pt:0.75},{cv:L.cv}])); if(L.box&&b.box&&L.box!==b.box) warn.push(b.cid+': the list says box '+b.box+' but the label says '+L.box); }
      else warn.push(b.cid+' ('+(wh?wh+' ':'')+boxN+'): label PDF not given');
      if(I) zip.file(dir+b.cid+'_eInvoice.pdf',I.buf.slice(0)); else warn.push(b.cid+' ('+(wh?wh+' ':'')+boxN+'): eInvoice not given');
      zip.file(dir+b.cid+'_PackingSlip_Invoice.pdf',await slipInvPdf(sc,I&&I.buf,I?I.keep:[]));
      if($('spFRtd').checked){ var R=ST.rtd, csv=['BOX NUMBER,LENGTH (cm),BREADTH (cm),HEIGHT (cm),WEIGHT (kg),NOMINAL VALUE (INR),FSN,QUANTITY,BOX NAME'].concat(b.rows.map(function(r){return [1,R.l,R.b,R.h,R.w,R.v,r.code,r.qty,boxN].join(',');})).join('\r\n')+'\r\n'; zip.file(root+'RTD CSV/'+fsafe((wh?wh+' - ':'')+boxN+' - '+b.cid)+'.csv',csv); }
      made++; log.push((wh?wh+' ':'')+boxN+' · '+b.cid+' · '+b.rows.length+' SKUs · '+b.rows.reduce(function(a,r){return a+r.qty;},0)+' pcs');
    }
    var aBy={}; amzL.forEach(function(x){ var k=(x.wh?x.wh+'_':'')+(x.cid||'Labels'); (aBy[k]=aBy[k]||{id:x.cid||'Labels',list:[]}).list.push(x); });
    for(var k in aBy){ for(var j=0;j<aBy[k].list.length;j++){ var x=aBy[k].list[j]; zip.file(root+'Amazon_FBA_Labels/'+k+'/Box'+(x.n||j+1)+(x.kind==='fba'?'_FBA':'_Courier')+'.png',await pngBlob(x.cv)); } zip.file(root+'Amazon_FBA_Labels/'+k+'/'+aBy[k].id+'_Cropped.pdf',await imgPdf(aBy[k].list)); log.push('Amazon '+k+' · '+aBy[k].list.length+' labels'); }
    var whs=[]; bx.forEach(function(b){ if(b.wh&&whs.indexOf(b.wh)<0) whs.push(b.wh); });
    if($('spFTrk').checked) zip.file(root+'Tracking/'+(amz?'Amazon Shipment Tracking ':A.name.replace(/ .*/,'')+' Tracking ')+d+(whs.length?' '+whs.join(' '):'')+'.xlsx',await trackXlsx(bx,amz));
    if($('spFBox').checked){ var bl=bx.filter(function(b){return b.box;}); if(bl.length){ var bp=boxPdf(bl); zip.file(root+'Box Labels/'+bp.name,bp.doc.output('arraybuffer')); } }
    Object.keys(inv).forEach(function(id){ if(!bx.some(function(b){return b.cid===id;})) warn.push('eInvoice '+id+' is not in the list'); });
    Object.keys(lab).forEach(function(id){ if(!bx.some(function(b){return b.cid===id;})) warn.push('Label '+id+' is not in the list'); });
    odd.forEach(function(n){ warn.push(n+': not an eInvoice or a box label — left out'); });
    if(skipped.length) warn.push(skipped.length+' box'+(skipped.length>1?'es':'')+' in the list had no label or eInvoice file, so no folder was made for '+(skipped.length>1?'them':'it')+': '+skipped.join(', '));
    if(!fs.length&&!amz) warn.push('No eInvoice / label files were chosen — the folders have only the packing slip.');
    var blob=await zip.generateAsync({type:'blob'}), nm=d+' Shipment Folder.zip';
    if(await out(blob,nm)) say('spFoldMsg','✓ <b>'+E(nm)+'</b> — '+(amz?'Amazon shipment':made+' consignment folder'+(made===1?'':'s'))+':\n'+E(log.join('\n'))+(warn.length?'\n\n<span style="color:#b42318"><b>Check:</b>\n'+E(warn.join('\n'))+'</span>':''));
    else say('spFoldMsg','Save cancelled.');
  }catch(e){ console.error(e); say('spFoldMsg',E(e.message||e),1); }
}

/* ---------- catalog ---------- */
async function catRead(file){
  try{
    var wb=window.XLSX.read(await readBuf(file),{type:'array'}), n=0;
    wb.SheetNames.forEach(function(sn){
      var a=window.XLSX.utils.sheet_to_json(wb.Sheets[sn],{header:1,defval:''}); if(!a.length) return;
      var hr=-1,H={}; for(var i=0;i<Math.min(a.length,6)&&hr<0;i++){ var r=a[i].map(function(x){return T(x).toLowerCase();}); if(r.indexOf('seller sku id')>=0||r.indexOf('flipkart serial number')>=0){ hr=i; r.forEach(function(h,j){H[h]=j;}); } }
      if(hr<0) return; var cf=H['flipkart serial number'],cs=H['seller sku id'],cc=H['color'],cb=H['brand color']; if(cf==null) return;
      for(var k=hr+1;k<a.length;k++){ var f=T(a[k][cf]).toUpperCase(); if(!isFsn(f)) continue; ST.cat[f]=[T(a[k][cs]),cc!=null?T(a[k][cc]):'',cb!=null?T(a[k][cb]):'']; n++; }
    });
    if(!n) throw new Error('No FSN rows found. Use the Flipkart Seller Hub catalog file (cases_covers sheet).');
    save(); catN(); tst(n+' SKUs read from the catalog.'); if(ROWS.length){ fill(ROWS); drawSum(ROWS.filter(function(r){return !r.code;}).length); }
  }catch(e){ tst(e.message||String(e),'error'); }
}
async function lstRead(file){
  try{
    var buf=await readBuf(file), a, n=0;
    if(/\.(txt|tsv|csv)$/i.test(file.name)) a=toAoa(new TextDecoder('utf-8').decode(new Uint8Array(buf)).replace(/^\ufeff/,'')); else { var wb=window.XLSX.read(buf,{type:'array'}); a=[]; wb.SheetNames.forEach(function(sn){ a=a.concat(window.XLSX.utils.sheet_to_json(wb.Sheets[sn],{header:1,defval:''})); }); }
    var H=null;
    a.forEach(function(r){ var c=r.map(T), l=c.map(function(x){return x.toLowerCase();});
      if(l.indexOf('listing id')>=0){ H={f:-1,s:-1,l:l.indexOf('listing id'),p:-1}; l.forEach(function(x,i){ if(/^(flipkart serial number|fsn|product id)$/.test(x)) H.f=i; else if(/^(seller sku id|sku|seller sku)$/.test(x)) H.s=i; else if(/selling price/.test(x)) H.p=i; }); return; }
      if(!H) return; var lid=T(c[H.l]).toUpperCase(), f=H.f>=0?T(c[H.f]).toUpperCase():''; if(!f&&/^LST[A-Z0-9]{22}$/.test(lid)) f=lid.slice(3,19); if(!isFsn(f)||!lid) return;
      ST.ls[f]=[H.s>=0?T(c[H.s]):'',lid,H.p>=0?num(c[H.p]):0]; n++; });
    if(!n) throw new Error('No listings found. The file needs the columns Seller SKU Id, Flipkart Serial Number and Listing ID.');
    LST=null; save(); lstN(); tst(n+' listings read.'); if(ROWS.length){ fill(ROWS); drawSum(ROWS.filter(function(r){return !r.code;}).length); }
  }catch(e){ tst(e.message||String(e),'error'); }
}
function lstN(){ var b=0; try{ b=Object.keys(JSON.parse(($('shiplist')||{}).textContent||'{}')).length; }catch(e){} var u=Object.keys(ST.ls).length; $('spLstN').textContent=b+' listings built in'+(u?' + '+u+' uploaded here':''); }
function catN(){ var n=Object.keys(ST.cat).length; $('spCatN').textContent=n?n+' SKUs saved from the catalog':'No catalog saved yet'; }

/* ---------- Flipkart bulk shipment CSV ---------- */
function q(v){ v=String(v==null?'':v); return /[",\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v; }
function bulkCsv(rows,sp,cp){
  var m={},ord=[]; rows.forEach(function(r){ if(!m[r.code]){ m[r.code]={code:r.code,sku:r.sku,qty:0}; ord.push(m[r.code]); } m[r.code].qty+=r.qty; });
  return ['PRODUCT ID,SKU,QUANTITY,LISTING ID,SELLING PRICE,COST PRICE'].concat(ord.map(function(r){ return [r.code,q(r.sku),r.qty,lidOf(r.code),priceOf(r.code)||sp,cp].join(','); })).join('\r\n')+'\r\n';
}
async function bulkGo(){
  try{
    var rows=need().filter(function(r){return isFsn(r.code)&&r.qty>0;}); if(!rows.length) throw new Error('The list has no Flipkart rows with a quantity.');
    var sp=+$('spBS').value||282, cp=+$('spBC').value||100; ST.bs=sp; ST.bc=cp; save();
    var noL={}; rows.forEach(function(r){ if(!lidOf(r.code)) noL[r.sku||r.code]=1; }); noL=Object.keys(noL);
    var warn=noL.length?'\n<span style="color:#b42318">'+noL.length+' SKU'+(noL.length>1?'s have':' has')+' no LISTING ID — that column is empty for '+(noL.length>1?'them':'it')+': '+E(noL.slice(0,4).join(', '))+(noL.length>4?' …':'')+'. Upload the listing file of that account in the Flipkart listing file box (or a list that has the LISTING ID column); it is remembered after that.</span>':'';
    var bx=boxes().filter(function(b){return b.box&&b.rows.some(function(r){return isFsn(r.code)&&r.qty>0;});}), d=dateStr();
    if(!bx.length){ var nm='Bulk Shipment '+d+'.csv'; if(await out(new Blob([bulkCsv(rows,sp,cp)],{type:'text/csv'}),nm)) say('spBulkMsg','✓ <b>'+E(nm)+'</b> — '+rows.length+' rows.'+warn); else say('spBulkMsg','Save cancelled.'); return; }
    await needLibs(true); var zip=new window.JSZip();
    bx.forEach(function(b){ zip.file('Bulk Shipment '+d+'/'+fsafe('Bulk Shipment - '+(b.wh?b.wh+' - ':'')+b.box)+'.csv',bulkCsv(b.rows.filter(function(r){return isFsn(r.code)&&r.qty>0;}),sp,cp)); });
    var zn='Bulk Shipment '+d+'.zip'; if(await out(await zip.generateAsync({type:'blob'}),zn)) say('spBulkMsg','✓ <b>'+E(zn)+'</b> — '+bx.length+' files, one per box.'+warn); else say('spBulkMsg','Save cancelled.');
  }catch(e){ console.error(e); say('spBulkMsg',E(e.message||e),1); }
}

/* ---------- templates ---------- */
var TPL={
  plan:['Template - Flipkart plan sheet.xlsx',[['FSN','SKU','MSKU','KR','BOX','WB','BOX','MH','BOX'],['ACCH6S4GUTZAGPYW','AM_OnePlus_NordCE3Lite_5G_D10_Black','MS_OnePlus_NordCE3Lite_5G_D10_Black',60,'A1',30,'A1','',''],['ACCH6S4HWAKYYHQV','AM_OnePlus_NordCE3Lite_5G_D10_Blue','MS_OnePlus_NordCE3Lite_5G_D10_Blue',20,'A1',10,'A2',20,'A1']],[20,42,42,7,7,7,7,7,7],'Warehouse columns (KR, WB, MH, HG…) hold the qty; the BOX column right after each one holds that box. Add or remove warehouse + BOX pairs as needed.'],
  box:['Template - Flipkart box-wise list.xlsx',[['FSN','SKU','MSKU','Qty','Box','Warehouse','CID','Pickup Date'],['ACCH6S4GUTZAGPYW','AM_OnePlus_NordCE3Lite_5G_D10_Black','MS_OnePlus_NordCE3Lite_5G_D10_Black',60,'A1','KR',205355863,''],['ACCH6S4HWAKYYHQV','AM_OnePlus_NordCE3Lite_5G_D10_Blue','MS_OnePlus_NordCE3Lite_5G_D10_Blue',20,'A1','KR',205355863,''],['ACCH75AEGRMAS8HS','AM_Redmi_Note11_D10_Black','MS_Redmi_Note_11_11S_D10_Black',20,'A1','WB',205355888,'23 December 2026']],[20,42,42,7,7,11,13,20],'One row per SKU in a box. This one list makes the SKU labels, box labels, shipment folder, RTD CSV and tracking Excel.'],
  amz:['Template - Amazon list.xlsx',[['Channel SKU','MSKU','FNSKU','Qty','CTN','Warehouse','Shipment ID'],['AM_Poco_M3_9Power_D10_Black','Poco M3 / RM 9 Power D10 (Black)','X002EHZ2AD',10,'A1','ISK3','FBA15N2S111K'],['AM_Redmi_13_5G_D10_Black','MS_Redmi_13_5G_D10_Black','X00249HLGT',10,'A1','ISK3','FBA15N2S111K'],['AM_OnePlus_Nord_6_5G_Bracket_Blue','OnePlus Nord 6 5G Bracket (Blue)','X002N4DEXJ',10,'A1','BLR4','FBA15N2S6Q4X']],[40,40,14,7,7,11,16],'Qty = number of labels. CTN, Warehouse and Shipment ID can be left empty when only labels are needed.'],
  bulk:['Bulk Shipment Format.xlsx',[['PRODUCT ID','SKU','QUANTITY','LISTING ID','SELLING PRICE','COST PRICE'],['ACCHM254HNCGW3YG','AM_Moto Edge 70 Fusion 5G D10 (Black)',30,'LSTACCHM254HNCGW3YGDNYUWV',282,100],['ACCHP784Z5V7RVER','AM_Realme_P4R_5G_D10_Black',10,'LSTACCHP784Z5V7RVERD2M71V',282,100]],[20,42,10,30,14,12],'Flipkart\'s own bulk shipment format. PRODUCT ID is the FSN. Add Box, Warehouse, MSKU or CID columns after COST PRICE if you want box-wise files, labels and folders from the same list.'],
  fsn:['Template - FSN list.xlsx',[['FSN','SKU','MSKU','Qty'],['ACCH6S4GUTZAGPYW','AM_OnePlus_NordCE3Lite_5G_D10_Black','MS_OnePlus_NordCE3Lite_5G_D10_Black',''],['ACCH6S4HWAKYYHQV','AM_OnePlus_NordCE3Lite_5G_D10_Blue','MS_OnePlus_NordCE3Lite_5G_D10_Blue',30]],[20,42,42,7],'Qty empty = one A4 sheet of labels for that SKU. For Amazon write the FNSKU in the first column.'],
  cid:['Template - Warehouse Box CID list.xlsx',[['Warehouse','Box','CID','Pickup Date'],['KR','A1',205355863,''],['WB','A1',205355888,'23 December 2026'],['MH','A1',205355906,'']],[12,8,14,20],'Copy the rows (without the heading) into the “Warehouse / Box / CID list” box. Pickup Date is optional.']
};
async function tplGo(k){
  if(k==='sku') k=$('spType').value==='amz'?'amz':'plan';
  var t=TPL[k]; if(!t||!window.XLSX) return;
  var X=window.XLSX, wb=X.utils.book_new(), ws=X.utils.aoa_to_sheet(t[1]); ws['!cols']=t[2].map(function(w){return {wch:w};});
  X.utils.book_append_sheet(wb,ws,'List'); var hs=X.utils.aoa_to_sheet([['How to fill'],[t[3]],['The rows already in the List sheet are examples — replace them with your own.'],['Keep the heading row. Then upload the file in Shipment → 1 · Shipment list, or copy the rows and paste them there, and press Read list.']]); hs['!cols']=[{wch:120}]; X.utils.book_append_sheet(wb,hs,'How to fill');
  await out(new Blob([X.write(wb,{type:'array',bookType:'xlsx'})],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}),t[0]);
}

/* ---------- screen ---------- */
function szDraw(host,key,after){
  var S=sz(key), h='';
  for(var k in DEF[key]) h+='<div><label>'+SZL[k]+'</label><input type="number" step="0.01" data-k="'+k+'" value="'+S[k]+'"></div>';
  host.innerHTML=h; host.oninput=function(e){ var k=e.target.getAttribute('data-k'); if(!k) return; (ST.sz[key]=ST.sz[key]||{})[k]=e.target.value; save(); var N=sz(key); [].forEach.call(host.querySelectorAll('input[data-k]'),function(i){ var q=i.getAttribute('data-k'); if(i!==e.target&&!(ST.sz[key]&&ST.sz[key][q]!=null&&ST.sz[key][q]!=='')) i.value=N[q]; }); if(after) after(); };
}
function syncSku(){
  $('spType').value=ST.type; $('spPaper').value=ST.paper; var key=ST.type+'_'+ST.paper, S=DEF[key];
  szDraw($('spSz'),key);
  $('spSzNote').textContent='Usual: '+S.w+' × '+S.h+' mm'+(ST.paper==='a4'?', '+(S.cols*S.rows)+' on an A4 sheet ('+S.cols+' × '+S.rows+')':', one label per page');
  $('spMonW').style.display=ST.type==='fk'?'':'none'; $('spAccD').style.display=ST.type==='fk'?'':'none';
  $('spNewPg').checked=ST.type==='amz'; $('spNotice').checked=ST.type==='amz'&&ST.paper==='roll';
  accDraw();
}
function accDraw(){
  var A=acc(), h=''; for(var k in ACCL) h+='<div><label>'+ACCL[k]+'</label><input type="text" data-k="'+k+'" value="'+E(A[k])+'" style="width:100%"></div>';
  $('spAccF').innerHTML=h; $('spAccF').oninput=function(e){ var k=e.target.getAttribute('data-k'); if(!k) return; (ST.acc[ST.acct]=ST.acc[ST.acct]||{})[k]=e.target.value; save(); };
}
function boxSync(){ $('spBoxName').value=boxName(); $('spBoxPaper').value=ST.bp; szDraw($('spBoxSz'),ST.bp==='roll'?'box_roll':'box_a4'); }
function init(){
  var d=new Date(); $('spDate').value=d.getFullYear()+'-'+('0'+(d.getMonth()+1)).slice(-2)+'-'+('0'+d.getDate()).slice(-2);
  $('spAcct').value=ST.acct; $('spPaste').value=ST.paste||''; $('spCid').value=ST.cid||''; $('spMon').value=nextMon();
  $('spRL').value=ST.rtd.l; $('spRB').value=ST.rtd.b; $('spRH').value=ST.rtd.h; $('spRW').value=ST.rtd.w; $('spRV').value=ST.rtd.v; $('spTP').value=ST.tp; $('spTC').value=ST.tc;
  syncSku(); boxSync(); catN(); if(ST.paste||ST.cid) readAll();
  $('spTabs').onclick=function(e){ var b=e.target.closest('button[data-sp]'); if(!b) return; [].forEach.call($('spTabs').children,function(x){x.classList.toggle('on',x===b);}); [].forEach.call($('ship').querySelectorAll('.sp-p'),function(p){p.classList.toggle('on',p.getAttribute('data-p')===b.getAttribute('data-sp'));}); };
  $('spAcct').onchange=function(){ ST.acct=this.value; save(); accDraw(); $('spBoxName').value=boxName(); };
  $('spRead').onclick=function(){ ST.paste=$('spPaste').value; ST.cid=$('spCid').value; readAll(); if(ROWS.length||CIDS.length) tst(ROWS.length+' rows read.'); };
  $('spClear').onclick=function(){ $('spPaste').value=''; $('spCid').value=''; ST.paste=''; ST.cid=''; ROWS=[]; CIDS=[]; save(); $('spSum').innerHTML=''; $('spFile').value=''; };
  $('spFile').onchange=async function(){ var f=this.files[0]; if(!f) return; try{ var wb=window.XLSX.read(await readBuf(f),{type:'array'}), best=null, bn=-1; wb.SheetNames.forEach(function(sn){ var a=window.XLSX.utils.sheet_to_json(wb.Sheets[sn],{header:1,defval:'',raw:true}); var n=parse(a.map(function(r){return r.map(function(c){return String(c==null?'':c);});})).filter(function(r){return r.code||r.qty>0;}).length; if(!best||n>bn){ best=a; bn=n; } }); $('spPaste').value=best.map(function(r){return r.map(function(c){return String(c==null?'':c).replace(/[\t\n\r]+/g,' ');}).join('\t');}).join('\n'); ST.paste=$('spPaste').value; ST.cid=$('spCid').value; readAll(); tst(ROWS.length+' rows read from '+f.name+'.'); }catch(e){ tst('Could not read the file: '+(e.message||e),'error'); } };
  $('spCat').onchange=function(){ if(this.files[0]) catRead(this.files[0]); };
  $('spLst').onchange=function(){ if(this.files[0]) lstRead(this.files[0]); }; lstN();
  $('spType').onchange=function(){ ST.type=this.value; ST.paper=ST.type==='amz'?'roll':'a4'; save(); syncSku(); };
  $('spPaper').onchange=function(){ ST.paper=this.value; save(); syncSku(); };
  $('spSzReset').onclick=function(){ delete ST.sz[ST.type+'_'+ST.paper]; save(); syncSku(); };
  $('spBoxName').oninput=function(){ (ST.bn=ST.bn||{})[ST.acct]=this.value; save(); };
  $('spBoxPaper').onchange=function(){ ST.bp=this.value; save(); boxSync(); };
  $('spSkuZip').onclick=skuZip; $('spSkuPdf').onclick=function(){ skuPdf(false); }; $('spSkuOne').onclick=function(){ skuPdf(true); };
  $('ship').addEventListener('click',function(e){ var b=e.target.closest('[data-tpl]'); if(b) tplGo(b.getAttribute('data-tpl')); });
  $('spBS').value=ST.bs; $('spBC').value=ST.bc; $('spBulkGo').onclick=bulkGo;
  $('spBoxPdf').onclick=boxGo; $('spCropGo').onclick=cropGo; $('spFoldGo').onclick=foldGo; $('spRtdGo').onclick=rtdGo;
}
init();
window.NX_SHIP={parse:parse,toAoa:toAoa,parseCids:parseCids,state:function(){return {rows:ROWS,cids:CIDS,boxes:boxes()};}};
})();

/* v201: the 3D form demos on the exercise cards (plan v194-game-3d Part B; design decision "One vendored module: the 3D
   player"). Nothing 3D is in the shell or runs at boot. What is installed comes from the PC: tools/form3d-fetch.py writes
   FORM3D.base + 'data/index.json' ({commit, sex, exercises: {id: {name, muscles, mistakes, files}}, shared, code}),
   fetched once per session (form3dIndex; a failed fetch or a wrong shape = "not installed" until the next launch). An
   exercise card shows a "3D form" button when its exercise maps to a catalogue id (the program's FORM3D_BY_NAME) AND
   that id is installed; every other card renders exactly as before. Tapping the button imports the vendored player
   (vendor/form3d/player/index.js, an ES module, the app's one dynamic import), makes one canvas in the card and plays
   the clip. ONE player at a time: opening another, closing its card, re-rendering the cards, leaving the Workout page
   and the app going to the background all dispose it (iOS caps WebGL contexts and memory); coming back to the
   foreground re-opens it if its card is still open. Any failure (no WebGL, the import, a download, a parse) leaves the
   card as it was plus one muted line "3D demo unavailable: <reason>": the diagram and the video link never go away. */
/* The two things a test replaces (harness P86): the dynamic import, and whether this browser can draw WebGL. */
const FORM3D_ENV={
 import:u=>import(u),
 webgl:()=>{try{const c=document.createElement('canvas');return !!(c&&c.getContext&&(c.getContext('webgl2')||c.getContext('webgl')))}catch(e){return false}}
};
let _f3dIndex=null,_f3dIndexP=null,_f3dMod=null,_f3d=null,_f3dResume=null;

/* The catalogue id an exercise maps to, or null: the program's FORM3D_BY_NAME, else (v203) the custom exercise's own
   `form3d` (dj-user-exercises; a custom exercise never has a program name). */
function form3dId(name){const id=Object.prototype.hasOwnProperty.call(PROGRAM_FORM3D,name)?PROGRAM_FORM3D[name]:(userEx(name)||{}).form3d;
 return typeof id=='string'&&FORM3D_ID_RX.test(id)?id:null}
/* An installed exercise's catalogue entry, or null (not mapped, or not installed on the PC). */
function form3dEntry(name){if(!_f3dIndex)return null;const id=form3dId(name),ex=id?_f3dIndex.exercises[id]:null;return ex?Object.assign({id},ex):null}
function form3dInstalled(){return !!_f3dIndex}
/* index.json's shape: the body this app plays, and per exercise its muscles, mistakes and files. -> the index, or null. */
function form3dIndexOk(ix){
 if(!ix||typeof ix!='object'||ix.sex!==FORM3D.sex||!ix.exercises||typeof ix.exercises!='object'||Array.isArray(ix.exercises))return null;
 const files=f=>Array.isArray(f)&&f.every(x=>Array.isArray(x)&&typeof x[0]=='string'&&/^[A-Za-z0-9._/-]+$/.test(x[0])&&!/(^|\/)\./.test(x[0])&&Number.isInteger(x[1])&&x[1]>=0);
 for(const [id,e] of Object.entries(ix.exercises))
  if(!FORM3D_ID_RX.test(id)||!e||typeof e.name!='string'||!Array.isArray(e.muscles)||!Array.isArray(e.mistakes)||!files(e.files)
   ||!e.muscles.every(m=>m&&typeof m.name=='string'&&typeof m.share=='number')
   ||!e.mistakes.every(m=>m&&typeof m.id=='string'&&typeof m.label=='string'&&typeof m.region=='string'))return null;
 if(!files(ix.shared||[])||!files(ix.code||[]))return null;
 return ix}
/* Take an index (the fetched JSON): validated, then the cards already on screen get their buttons. */
function form3dUseIndex(ix){_f3dIndex=form3dIndexOk(ix);if(_f3dIndex)form3dDecorate();renderForm3dOffline();return !!_f3dIndex}
function form3dIndex(){
 if(!_f3dIndexP)_f3dIndexP=fetch(FORM3D.base+'data/index.json',{cache:'no-cache'})
  .then(r=>r.ok?r.json():null).catch(()=>null).then(ix=>form3dUseIndex(ix));
 return _f3dIndexP}

/* The card's button (exRow puts it right after the diagram). '' when the exercise has no installed demo, so such a
   card's markup is byte-for-byte what it was before v201. */
function form3dBtnHtml(name,cardId){return form3dEntry(name)?`<div class="f3d" id="f3d-${cardId}"><button type="button" class="btn sec f3dbtn" id="f3db-${cardId}" aria-expanded="false" onclick="event.stopPropagation();toggleForm3d('${cardId}')">3D form</button><div class="small f3dmsg" id="f3dm-${cardId}" role="status"></div></div>`:''}
/* The index arrived after the cards rendered: add the same button to each card on screen that now has one, in place
   (before its video link), so nothing typed in another card is lost. */
function form3dDecorate(){const c=$("content");if(!c||!c.querySelectorAll)return;
 Array.from(c.querySelectorAll('.ex[data-n]')).forEach(card=>{const id=card.id.slice(3);
  if(card.querySelector('.f3d'))return;
  const h=form3dBtnHtml(card.dataset.n,id),link=h&&card.querySelector('.exb > .vbtn');if(link)link.insertAdjacentHTML('beforebegin',h)})}

/* The player module, imported once. Its URL is made absolute against the PAGE: a bare relative import() in a classic
   script would resolve against app/form3d.js. A failed import may be tried again on the next tap. */
function form3dModule(){if(!_f3dMod)_f3dMod=Promise.resolve().then(()=>FORM3D_ENV.import(new URL(FORM3D.base+'player/index.js',document.baseURI).href)).catch(e=>{_f3dMod=null;throw e});return _f3dMod}
function form3dSay(cardId,msg){const m=$("f3dm-"+cardId);if(m)m.textContent=msg||''}
function form3dCredit(){const c=FORM3D.credits[0];return '3D: '+c.name+' ('+c.licence+')'}
/* v203: the catalogue entry's mistakes ("Good form" + one chip each: the player's compare) and muscles ("All muscles" +
   one chip each: select). Every chip is a button whose text says what it shows, with aria-pressed (never colour alone). */
function form3dChipsHtml(cardId,ex){const chip=(fn,i,label,on)=>`<button type="button" class="f3dchip" id="f3d${fn==='form3dMistake'?'k':'u'}-${cardId}-${i+1}" aria-pressed="${on}" onclick="event.stopPropagation();${fn}('${cardId}',${i})">${escHtml(label)}</button>`;
 return (ex.mistakes.length?`<div class="f3dchips" role="group" aria-label="The right way and the common mistakes">${chip('form3dMistake',-1,'Good form',true)}${ex.mistakes.map((m,i)=>chip('form3dMistake',i,m.label,false)).join('')}</div>`:'')
  +(ex.muscles.length?`<div class="f3dchips" role="group" aria-label="Muscles it works">${chip('form3dMuscle',-1,'All muscles',true)}${ex.muscles.map((m,i)=>chip('form3dMuscle',i,m.name,false)).join('')}</div>`:'')
  +`<div class="small f3dnow" id="f3dn-${cardId}" role="status"></div>`}
function form3dViewHtml(cardId,ex){return `<div class="f3dv" id="f3dv-${cardId}"><canvas class="f3dcv" id="f3dc-${cardId}" aria-label="3D demo of the exercise: drag to turn it"></canvas>
 <div class="f3dctl"><button type="button" class="efno" id="f3dp-${cardId}" onclick="event.stopPropagation();form3dPause('${cardId}')">Pause</button><button type="button" class="efno" id="f3ds-${cardId}" aria-pressed="false" onclick="event.stopPropagation();form3dSlow('${cardId}')">Half speed</button></div>
 ${ex?form3dChipsHtml(cardId,ex):''}
 <div class="small f3dcr">${escHtml(form3dCredit())}</div></div>`}
function form3dPress(cardId,k,n,i){for(let j=0;j<=n;j++){const b=$("f3d"+k+"-"+cardId+"-"+j);if(b)b.setAttribute('aria-pressed',String(j===i+1))}}
/* Show mistake i of the open demo (-1: good form): the body moves the wrong way and the spot is marked; the line under
   the chips says it in words. */
function form3dMistake(cardId,i){const t=_f3d;if(!t||t.cardId!==cardId||!t.player)return;const m=i>=0?t.ex.mistakes[i]:null;if(i>=0&&!m)return;
 t.player.compare(m?{id:m.id,region:m.region}:null,!!m);form3dPress(cardId,'k',t.ex.mistakes.length,i);
 const n=$("f3dn-"+cardId);if(n)n.textContent=m?'Showing the mistake: '+m.label+' (the spot is marked on the body).':'Showing good form.'}
/* Light one muscle of the open demo (-1: all of them, by their share of the work). Tapping the body picks one too. */
function form3dMuscle(cardId,i){const t=_f3d;if(!t||t.cardId!==cardId||!t.player)return;const m=i>=0?t.ex.muscles[i]:null;if(i>=0&&!m)return;
 t.player.select(i+1);form3dPress(cardId,'u',t.ex.muscles.length,i);
 const n=$("f3dn-"+cardId);if(n)n.textContent=m?'Showing one muscle: '+m.name+'.':'Showing every muscle it works.'}

function toggleForm3d(cardId){return _f3d&&_f3d.cardId===cardId?(closeForm3d(),Promise.resolve(false)):openForm3d(cardId)}
/* Open the demo in card `cardId` (closing any other first). -> a promise of true once the clip plays, false otherwise. */
function openForm3d(cardId){closeForm3d();
 const card=$("ex-"+cardId),box=$("f3d-"+cardId),ex=card&&card.dataset?form3dEntry(card.dataset.n):null;
 if(!box||!ex)return Promise.resolve(false);
 if(!FORM3D_ENV.webgl()){form3dSay(cardId,'3D demo unavailable: this browser cannot draw 3D (no WebGL).');return Promise.resolve(false)}
 box.insertAdjacentHTML('beforeend',form3dViewHtml(cardId,ex));
 const t=_f3d={cardId,id:ex.id,ex,canvas:$("f3dc-"+cardId),player:null,slow:false,paused:false},b=$("f3db-"+cardId);
 if(b){b.setAttribute('aria-expanded','true');b.textContent='Hide 3D'}
 form3dSay(cardId,'Loading the 3D demo…');
 return form3dModule().then(m=>{if(_f3d!==t)return false;
  t.player=new m.ExercisePlayer(t.canvas,{data:FORM3D.base+'data',accent:cssColor('--or'),background:null,
   onMuscle:g=>form3dMuscle(cardId,g>0&&g<=ex.muscles.length?g-1:-1)}); // a tap on the body (not a drag): its muscle, or all
  return Promise.resolve(t.player.load(ex.id,FORM3D.sex,ex.muscles.map(x=>typeof x.share=='number'?x.share:0))).then(ok=>{
   if(_f3d!==t)return false;
   form3dSay(cardId,ok===false?'':'Drag to turn it.');return ok!==false})})
  .catch(e=>{if(_f3d===t){closeForm3d();form3dSay(cardId,'3D demo unavailable: '+String(e&&e.message||e))}return false})}
/* Dispose the open player, if any: its WebGL context is released (iOS allows only a few), its canvas removed. */
function closeForm3d(){const t=_f3d;if(!t)return false;_f3d=null;
 try{if(t.player)t.player.dispose()}catch(e){console.error('3D dispose: '+e)}
 try{const c=t.canvas,gl=c&&c.getContext&&(c.getContext('webgl2')||c.getContext('webgl')),x=gl&&gl.getExtension&&gl.getExtension('WEBGL_lose_context');if(x)x.loseContext()}catch(e){}
 const v=$("f3dv-"+t.cardId);if(v&&v.remove)v.remove();
 const b=$("f3db-"+t.cardId);if(b){b.setAttribute('aria-expanded','false');b.textContent='3D form'}
 form3dSay(t.cardId,'');return true}
function form3dPause(cardId){const t=_f3d;if(!t||t.cardId!==cardId||!t.player)return;t.paused=!t.paused;
 if(t.paused)t.player.pause();else t.player.play();const b=$("f3dp-"+cardId);if(b)b.textContent=t.paused?'Play':'Pause'}
function form3dSlow(cardId){const t=_f3d;if(!t||t.cardId!==cardId||!t.player)return;t.slow=!t.slow;
 t.player.speed=t.slow?0.5:1;const b=$("f3ds-"+cardId);if(b){b.setAttribute('aria-pressed',String(t.slow));b.textContent=t.slow?'Normal speed':'Half speed'}}

/* The lifecycle hooks (called from tog, renderContent / rerenderCard, nav and visibilitychange). */
function form3dCardClosed(cardId){if(_f3d&&_f3d.cardId===cardId)closeForm3d()}
function form3dGone(){if(_f3d&&_f3d.canvas&&_f3d.canvas.isConnected===false)closeForm3d()} // its card was re-rendered
function form3dHidden(){if(_f3d){_f3dResume=_f3d.cardId;closeForm3d()}}
function form3dVisible(){const id=_f3dResume;_f3dResume=null;const card=id&&$("ex-"+id);
 if(card&&card.isConnected!==false&&card.classList&&card.classList.contains('open')&&$("f3d-"+id))return openForm3d(id);return Promise.resolve(false)}
/* v213: Light / Dark was switched in Settings. The player got the muscles' colour (--or) as a number when it opened. */
function form3dRepaint(){form3dHidden();return form3dVisible()}
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')form3dHidden();else if(document.visibilityState==='visible')form3dVisible()});

/* ── v202: the offline pack ("Download this week's demos", Settings) ──────────────────────────────────────────────────
   The phone keeps a week's demos for the gym's bad signal. Nothing is cached until the owner taps the button. The
   files go into ONE Cache Storage cache named from the pinned upstream commit (form3dCacheName: index.json carries
   the commit; sw.js's FORM3D_CACHE is the same name, pinned to vendor/form3d/pin.json by tests/test_sw_registry.py).
   The service worker answers vendor/form3d/ from that cache first and never writes into any cache itself; its
   activate keeps only the shell's VERSION and FORM3D_CACHE, so a new pin's cache replaces the old one. A download
   leaves exactly this week's files in the cache (others are removed), so the cache never holds more than one week
   of demos (at most the whole installed pack). Last, it stores a copy of index.json listing only the exercises it
   saved: with no signal the service worker serves that copy, so only demos that will open offline show a button. */
let _f3dDl=null;
function form3dCacheName(ix){return 'dj-form3d-'+String(ix.commit).slice(0,12)}
const form3dMB=b=>(b/1e6).toFixed(1);
/* The names on this week's day tabs (every section, after picks, swaps and the day's own changes); in a week whose
   epoch lets the owner pick the gym session, every session too (a pick can change at the gym). Data-driven: the week
   is whatever dayObj resolves; no list here. */
function form3dWeekNames(){const names=new Set(),add=D=>{if(D&&D.secs)Object.values(D.secs).forEach(l=>{if(Array.isArray(l))l.forEach(e=>{if(e&&typeof e.n=='string')names.add(e.n)})})};
 DAYS.forEach(d=>add(dayObj(d.k)));
 if(DAYS.some(d=>epochFor(tabDate(d.k)).sessionPicker))GYM_SESSIONS.forEach(add);
 return [...names]}
/* -> {ids: {id: [exercise names]}, files: [[path, bytes, [names needing it]]], bytes} for this week, from the index. */
function form3dWeekPack(ix){ix=ix||_f3dIndex;const ids={},need=new Map();
 const want=(p,b,who)=>{const x=need.get(p);if(x){if(who&&!x[2].includes(who))x[2].push(who)}else need.set(p,[p,b,who?[who]:[]])};
 form3dWeekNames().forEach(n=>{const e=form3dEntry(n);if(e)(ids[e.id]=ids[e.id]||[]).push(n)});
 if(!Object.keys(ids).length)return {ids,files:[],bytes:0};
 (ix.code||[]).forEach(f=>want(f[0],f[1]));(ix.shared||[]).forEach(f=>want(f[0],f[1]));
 Object.keys(ids).sort().forEach(id=>ix.exercises[id].files.forEach(f=>want(f[0],f[1],ids[id][0])));
 const files=[...need.values()];return {ids,files,bytes:files.reduce((s,f)=>s+f[1],0)}}
function form3dOfflineHtml(){const p=form3dWeekPack(),n=Object.keys(p.ids).length;
 return n?`<div class="small">Keeps this week's ${n} 3D demo${n==1?'':'s'} on the phone (${form3dMB(p.bytes)} MB) so they open with no signal. Do it on Wi-Fi.</div>
 <button type="button" class="btn sec" id="f3dDl" onclick="downloadWeekDemos()">Download this week's demos</button>`:`<div class="small">No exercise this week has a 3D demo.</div>`}
function renderForm3dOffline(){const box=$("demos3d"),el=$("demos3dBody");if(!box||!el)return;
 box.hidden=!_f3dIndex;if(_f3dIndex)el.innerHTML=form3dOfflineHtml()}
function form3dStatus(html){const s=$("demos3dStatus");if(s)s.innerHTML=html}
/* The phone's storage line: what this site uses of what the browser allows it. */
function form3dStorageLine(){const st=navigator.storage;if(!st||typeof st.estimate!='function')return Promise.resolve('');
 return st.estimate().then(e=>e&&typeof e.usage=='number'?'This app now uses '+form3dMB(e.usage)+' MB of the phone\'s storage'+(e.quota?' (of '+form3dMB(e.quota)+' MB allowed).':'.'):'').catch(()=>'')}
/* Save this week's demos (one tap at a time; a second tap while it runs gets the same run). Each file is checked
   against the size index.json gives it; a file already saved is not downloaded again. A full phone (QuotaExceededError)
   stops the run with a message; any other file that fails is named, with the exercises that need it, and the rest go
   on. -> a promise of {saved: [ids], failed: [[path, reason, names]], stopped: reason|null, bytes}. */
function downloadWeekDemos(){if(!_f3dDl)_f3dDl=form3dDownload().finally(()=>{_f3dDl=null});return _f3dDl}
async function form3dDownload(){const ix=_f3dIndex,out={saved:[],failed:[],stopped:null,bytes:0},b=$("f3dDl");
 if(!ix){form3dStatus('No 3D demos are installed on the PC.');out.stopped='not installed';return out}
 if(typeof caches=='undefined'||!caches||typeof caches.open!='function'){form3dStatus('This browser cannot keep files for offline use.');out.stopped='no Cache Storage';return out}
 const p=form3dWeekPack(ix);if(!p.files.length){form3dStatus('No exercise this week has a 3D demo.');return out}
 if(b)b.disabled=true;
 const url=f=>new URL(FORM3D.base+f,document.baseURI).href,bad=new Set();let done=0,c;
 try{c=await caches.open(form3dCacheName(ix));
  for(const [path,bytes,names] of p.files){
   form3dStatus('Saving… '+form3dMB(done)+' of '+form3dMB(p.bytes)+' MB');
   try{if(!(await c.match(url(path)))){
     const r=await fetch(url(path),{cache:'no-cache'});if(!r.ok)throw new Error('HTTP '+r.status);
     const blob=await r.blob();if(blob.size!==bytes)throw new Error(blob.size+' bytes, expected '+bytes);
     await c.put(url(path),new Response(blob,{headers:{'Content-Type':r.headers.get('Content-Type')||'application/octet-stream'}}))}
    done+=bytes}
   catch(e){if(e&&e.name==='QuotaExceededError'){out.stopped='full';break}
    out.failed.push([path,String(e&&e.message||e),names]);names.forEach(n=>bad.add(n));if(!names.length)Object.values(p.ids).forEach(l=>bad.add(l[0]))}}
  const keep=new Set(p.files.map(f=>url(f[0])));
  if(!out.stopped){
   out.saved=Object.keys(p.ids).filter(id=>!bad.has(p.ids[id][0])).sort();
   const sub={commit:ix.commit,sex:ix.sex,exercises:{},shared:ix.shared,code:ix.code};out.saved.forEach(id=>{sub.exercises[id]=ix.exercises[id]});
   const iu=url('data/index.json');keep.add(iu);
   await c.put(iu,new Response(JSON.stringify(sub),{headers:{'Content-Type':'application/json'}}));
   for(const k of await c.keys())if(!keep.has(k.url))await c.delete(k)}}
 catch(e){if(e&&e.name==='QuotaExceededError')out.stopped='full';else{out.stopped=String(e&&e.message||e)}}
 out.bytes=done;if(b)b.disabled=false;
 const store=await form3dStorageLine();
 let msg=out.stopped==='full'?'The phone is out of space for offline demos: '+form3dMB(done)+' of '+form3dMB(p.bytes)+' MB saved. Free some space, then tap again (what is saved is kept).'
  :out.stopped?'Could not save the demos: '+escHtml(out.stopped)+'.'
  :'Saved '+out.saved.length+' of '+Object.keys(p.ids).length+' demos for this week ('+form3dMB(done)+' MB): they open with no signal.';
 if(out.failed.length)msg+='<ul class="f3dfail">'+out.failed.map(f=>'<li>'+escHtml(f[2].length?f[2].join(', '):'every demo')+': '+escHtml(f[1])+' ('+escHtml(f[0])+')</li>').join('')+'</ul>';
 form3dStatus(msg+(store?'<div>'+escHtml(store)+'</div>':''));return out}

/* ── v203: a custom exercise's own 3D demo (the new-exercise form and its Edit, app/plan.js) ─────────────────────── */
/* Installed demos whose name has every word of q, best first (name starts with q), at most n. -> [{id, name}]. */
function form3dChoices(q,n){if(!_f3dIndex)return [];const w=String(q||'').toLowerCase().split(/\s+/).filter(Boolean);if(!w.length)return [];
 return Object.entries(_f3dIndex.exercises).map(([id,e])=>({id,name:e.name,l:e.name.toLowerCase()})).filter(x=>w.every(k=>x.l.includes(k)||x.id.includes(k)))
  .sort((a,b)=>(b.l.startsWith(w[0])-a.l.startsWith(w[0]))||a.l.localeCompare(b.l)).slice(0,n||8).map(x=>({id:x.id,name:x.name}))}
/* An id's name in the installed index, else the id itself (installed on another day, or not yet fetched). */
function form3dName(id){const e=_f3dIndex&&_f3dIndex.exercises[id];return e?e.name:id}

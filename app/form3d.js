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

/* The catalogue id an exercise maps to (program data), or null. */
function form3dId(name){const id=PROGRAM_FORM3D[name];return typeof id=='string'&&FORM3D_ID_RX.test(id)?id:null}
/* An installed exercise's catalogue entry, or null (not mapped, or not installed on the PC). */
function form3dEntry(name){const id=form3dId(name),ex=id&&_f3dIndex?_f3dIndex.exercises[id]:null;return ex?Object.assign({id},ex):null}
function form3dInstalled(){return !!_f3dIndex}
/* index.json's shape: the body this app plays, and per exercise its muscles, mistakes and files. -> the index, or null. */
function form3dIndexOk(ix){
 if(!ix||typeof ix!='object'||ix.sex!==FORM3D.sex||!ix.exercises||typeof ix.exercises!='object'||Array.isArray(ix.exercises))return null;
 const files=f=>Array.isArray(f)&&f.every(x=>Array.isArray(x)&&typeof x[0]=='string'&&/^[A-Za-z0-9._/-]+$/.test(x[0])&&!/(^|\/)\./.test(x[0])&&Number.isInteger(x[1])&&x[1]>=0);
 for(const [id,e] of Object.entries(ix.exercises))
  if(!FORM3D_ID_RX.test(id)||!e||typeof e.name!='string'||!Array.isArray(e.muscles)||!Array.isArray(e.mistakes)||!files(e.files))return null;
 if(!files(ix.shared||[])||!files(ix.code||[]))return null;
 return ix}
/* Take an index (the fetched JSON): validated, then the cards already on screen get their buttons. */
function form3dUseIndex(ix){_f3dIndex=form3dIndexOk(ix);if(_f3dIndex)form3dDecorate();return !!_f3dIndex}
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
function form3dCss(n){try{return getComputedStyle(document.documentElement).getPropertyValue(n).trim()||null}catch(e){return null}}
function form3dSay(cardId,msg){const m=$("f3dm-"+cardId);if(m)m.textContent=msg||''}
function form3dCredit(){const c=FORM3D.credits[0];return '3D: '+c.name+' ('+c.licence+')'}
function form3dViewHtml(cardId){return `<div class="f3dv" id="f3dv-${cardId}"><canvas class="f3dcv" id="f3dc-${cardId}" aria-label="3D demo of the exercise: drag to turn it"></canvas>
 <div class="f3dctl"><button type="button" class="efno" id="f3dp-${cardId}" onclick="event.stopPropagation();form3dPause('${cardId}')">Pause</button><button type="button" class="efno" id="f3ds-${cardId}" aria-pressed="false" onclick="event.stopPropagation();form3dSlow('${cardId}')">Half speed</button></div>
 <div class="small f3dcr">${escHtml(form3dCredit())}</div></div>`}

function toggleForm3d(cardId){return _f3d&&_f3d.cardId===cardId?(closeForm3d(),Promise.resolve(false)):openForm3d(cardId)}
/* Open the demo in card `cardId` (closing any other first). -> a promise of true once the clip plays, false otherwise. */
function openForm3d(cardId){closeForm3d();
 const card=$("ex-"+cardId),box=$("f3d-"+cardId),ex=card&&card.dataset?form3dEntry(card.dataset.n):null;
 if(!box||!ex)return Promise.resolve(false);
 if(!FORM3D_ENV.webgl()){form3dSay(cardId,'3D demo unavailable: this browser cannot draw 3D (no WebGL).');return Promise.resolve(false)}
 box.insertAdjacentHTML('beforeend',form3dViewHtml(cardId));
 const t=_f3d={cardId,id:ex.id,canvas:$("f3dc-"+cardId),player:null,slow:false,paused:false},b=$("f3db-"+cardId);
 if(b){b.setAttribute('aria-expanded','true');b.textContent='Hide 3D'}
 form3dSay(cardId,'Loading the 3D demo…');
 return form3dModule().then(m=>{if(_f3d!==t)return false;
  t.player=new m.ExercisePlayer(t.canvas,{data:FORM3D.base+'data',accent:form3dCss('--or'),background:null});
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
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')form3dHidden();else if(document.visibilityState==='visible')form3dVisible()});

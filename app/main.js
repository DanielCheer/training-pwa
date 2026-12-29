/* app/main.js — startup: profile cards, Home renders (incl. its Why/Fuel sections, v141), foreground sync, timeline, rest timer, foreground re-resolve, service-worker registration. Loads last. */
/* Profile cards — the owner's personal Home/Fuel/Meals content comes from PROFILE (data/profile.js),
   so the engine and the markup carry no personal data. Runs before every other render: the goal
   card holds the .js-season span filled just below. */
const FLAG_STY={lo:'background:var(--info-tint);color:var(--info)',ok:'background:var(--gr-tint);color:var(--gr)',hi:'background:var(--or-tint);color:var(--or)'};
function renderProfileCards(){
 const P=PROFILE,set=(id,h)=>{const el=$(id);if(el)el.innerHTML=h};
 document.title=P.title;
 const meta=document.querySelector('meta[name="apple-mobile-web-app-title"]');if(meta)meta.setAttribute('content',P.shortName);
 set("heroEyebrow",P.eyebrow);set("heroTitle",P.title);
 renderGoalCard();
 set("scanCard",`<div class="stitle" style="color:var(--accent)">Starting Stats — Scan ${P.scan.date}</div><div class="grid2">`+
  P.scan.rows.map(([l,v,f])=>`<div class="mini"><div class="l">${l}</div><div class="v">${v}${f?` <span class="flag" style="${FLAG_STY[f[1]]}">${f[0]}</span>`:''}</div></div>`).join('')+
  `</div><div class="small" style="margin-top:9px">${P.scan.note}</div>`);
 set("mealTiming",P.mealTiming);set("aptTitle",P.aptTitle);
 const S=P.sampleDay,tot=sampleDayTotals(S.items);
 set("sampleDayCard",`<div class="stitle" style="color:var(--or)">${S.title}</div><div class="small" style="margin-bottom:10px">${withTargets(S.intro)}</div><div style="display:flex;flex-direction:column;gap:7px">`+
  S.items.map(i=>`<div style="display:flex;justify-content:space-between;align-items:center;gap:10px;padding:9px 12px;background:var(--well);border-radius:9px"><div><b style="font-size:13px">${i.n}</b><div class="small" style="margin-top:1px">${i.d}</div></div><div style="text-align:right;font-size:11.5px;color:var(--mu);white-space:nowrap">${i.kcal} kcal<br>${i.p}g P</div></div>`).join('')+
  `<div style="display:flex;justify-content:space-between;align-items:center;gap:10px;padding:10px 12px;background:var(--or-tint);border:1px solid var(--or-line);border-radius:9px"><b style="font-size:13px;color:var(--or)">Total</b><div style="text-align:right;font-size:12.5px;font-weight:800;color:var(--or)">~${Math.round(tot.kcal)} kcal · ${Math.round(tot.p)}g P · ${Math.round(tot.c)}g C · ${Math.round(tot.f)}g F</div></div></div>`+
  `<div class="small sdv" style="margin-top:9px">vs your targets: ${SAMPLE_MACROS.map(([k,lbl,u])=>{const t=rngTag(tot[k],DAY_TARGETS[k],u);return `${lbl} <b style="color:${t.cls=='in'?'var(--gr)':t.cls=='over'?'var(--or)':'var(--ye)'}">${t.s}</b>`}).join(' · ')}</div>`+
  `<div class="small" style="margin-top:9px">${withTargets(S.note)}</div>`);
 const K=P.shakes;
 set("shakesCard",`<div class="stitle" style="color:var(--gr)">${K.title}</div>`+K.paras.map(t=>`<div class="small" style="margin-bottom:8px">${t}</div>`).join('')+(K.warn?`<div class="why" style="border-color:var(--rd)">${K.warn}</div>`:''));
 const mt=$("mealText");if(mt)mt.placeholder=P.mealPlaceholder;
 const tz=$("tzLabel");if(tz)tz.textContent=P.tz}
/* Fuel sample day — the Total row and the "vs your targets" line are computed from the item rows, and
   the prose names the bands through {kcal}/{p}/{c}/{f} tokens filled from DAY_TARGETS, so a changed
   target can't leave the card claiming a band the numbers no longer hit (it said "3,000–3,100" while
   DAY_TARGETS read 3000–3200). */
const SAMPLE_MACROS=[['kcal','calories',' kcal'],['p','protein','g'],['c','carbs','g'],['f','fat','g']];
function sampleDayTotals(items){return items.reduce((a,i)=>({kcal:a.kcal+i.kcal,p:a.p+i.p,c:a.c+i.c,f:a.f+i.f}),{kcal:0,p:0,c:0,f:0})}
function withTargets(s){return String(s||'').replace(/\{(kcal|p|c|f)\}/g,(m,k)=>DAY_TARGETS[k].map(v=>v.toLocaleString('en-US')).join('–'))}
/* Goal card — three progress bars toward GOAL, derived (never typed in): bodyweight from the LATEST
   weigh-in in dj-bw-log (falls back to the scan until there is one), lean mass and body fat from the
   last scan (PROFILE.scan), each labelled with where its number came from. Progress = the nearer of
   now/goal over the farther one, so it reads right for a gain and a cut alike. Re-rendered by
   renderBW() whenever the weigh-in log changes. */
function latestWeighIn(){return loadBW().filter(e=>e&&DATE_RX.test(e.d)&&typeof e.w=='number'&&isFinite(e.w)&&e.w>0).reduce((b,e)=>!b||e.d>b.d?e:b,null)}
function goalBars(){
 const S=PROFILE.scan,bw=latestWeighIn(),w=bw?bw.w:S.bw,leanGoal=rnd1(GOAL.bw*(1-GOAL.bfPct/100));
 const pct=(a,b)=>Math.round(Math.min(a,b)/Math.max(a,b)*100),scan='scan '+S.date;
 return [{label:'Weight',src:bw?fmtHistDate(bw.d)+' weigh-in':scan,val:w.toFixed(1),rest:' / '+GOAL.bw+' lbs',pct:pct(w,GOAL.bw),col:'var(--or)'},
  {label:'Lean mass',src:scan,val:S.lean.toFixed(1),rest:' / '+leanGoal+' lbs',pct:pct(S.lean,leanGoal),col:'var(--accent)'},
  {label:'Body fat',src:scan,val:S.bfPct.toFixed(1)+'%',rest:' → '+GOAL.bfPct+'%'+(PROFILE.goal.bfNote||''),pct:pct(S.bfPct,GOAL.bfPct),col:'var(--gr)'}]}
function renderGoalCard(){
 const el=$("goalCard");if(!el)return;
 el.innerHTML=`<div class="stitle" style="color:var(--or)">${PROFILE.goal.title}</div>`+
  goalBars().map(b=>`<div class="sb"><div class="sbt"><span style="color:var(--mu)">${b.label}<span class="gsrc"> · ${b.src}</span></span><span><b style="color:${b.col}">${b.val}</b><span style="color:var(--mu)">${b.rest}</span></span></div><div class="sbg"><div class="sbf" style="width:${b.pct}%;background:${b.col}"></div></div></div>`).join('')+
  `<div class="small">${PROFILE.goal.note}</div>`;
 el.querySelectorAll('.js-season').forEach(s=>s.textContent=SEASON_STR)}
renderProfileCards();

/* Why + Fuel render (collapsed sections on Home since v141) */
$("whycontent").innerHTML=whyList().map(w=>`<div class="card"><div class="stitle" style="color:${w.c}">${w.t}</div><div style="font-size:12px;line-height:1.65;color:var(--tx)">${w.b}</div></div>`).join("");
$("stack").innerHTML=STACK.map((s,i)=>`<div style="display:flex;gap:10px;padding:8px 0;${i<STACK.length-1?'border-bottom:1px solid var(--bd)':''}"><span>${s[0]}</span><div><div style="font-size:12px;font-weight:700">${s[1]}</div><div class="small" style="margin-top:1px">${s[2]}</div></div></div>`).join("");
$("apt").innerHTML=APT.map(a=>`<div style="margin-bottom:10px"><div style="font-size:11px;font-weight:800;color:var(--gr)">${a[0]}</div><div style="font-size:11px;color:var(--tx);line-height:1.55;margin-top:2px">${a[1]}</div></div>`).join("");
renderFuelTargets();
$("nutFoot").innerHTML=`Macros + ${NUTRIENTS.map(n=>n.label.toLowerCase()).join(' / ')} (Claude fills those ${NUTRIENTS.length} — you only ever set calories &amp; protein/carb/fat). No vitamins/minerals: this is a hand-built local food list, not a full database.`;
document.querySelectorAll('.js-season').forEach(el=>el.textContent=SEASON_STR);

/* Home week cards — consult dayObj so an active override week shows the swapped focus + a ✈ tag */
function renderWk(){$("wk").innerHTML=DAYS.map(b=>{const d=dayObj(b.k);
 return `<div class="li" style="align-items:center"><b style="color:var(--or);font-size:11px;min-width:34px">${d.l}</b><div style="flex:1"><div style="font-size:12.5px;font-weight:700">${d.focus}${d._ov?' <span style="color:var(--ye)">· ✈ this wk</span>':''}</div><div class="small">${d.time}${d.secs.power.length?" · ⚡ power first":""}</div></div></div>`}).join("")}
renderWk();
/* v141: Home's collapsed sections (details.hsec: fuel, scan, why, sheet) — closed by default; what DJ opened
   or closed is remembered in dj-home-open ({fuel,scan,why,sheet}: booleans). One ontoggle handler writes it,
   startup applies it; a malformed value is ignored (console error), never a crash. */
const HOME_SECS=['records','fuel','scan','why']; // v185: the Sheet sync section is gone; v199: + the game's Records section
function loadHomeOpen(){return readObj('dj-home-open')} // v174: a malformed value is quarantined (app/store.js)
function applyHomeOpen(){const o=loadHomeOpen();HOME_SECS.forEach(k=>{const el=$("hsec-"+k);if(el)el.open=o[k]===true})}
function homeSecToggled(el){const k=el&&el.dataset&&el.dataset.sec;if(!HOME_SECS.includes(k))return;
 const o=loadHomeOpen(),v=!!el.open;if(o[k]===v)return; // applyHomeOpen's own toggles write nothing new
 o[k]=v;lsSet('dj-home-open',JSON.stringify(Object.fromEntries(HOME_SECS.filter(s=>typeof o[s]=='boolean').map(s=>[s,o[s]]))))}
applyHomeOpen();
/* v200: Home's Licences line — each credit from FORM3D.credits in words (always, offline too), and its licence text
   loaded on request from the file that ships with it (FORM3D.base + file). The text is escaped, never markup. */
function licencesHtml(){return FORM3D.credits.map((c,i)=>`<div class="licrow"><div><b>${escHtml(c.name)}</b> — ${escHtml(c.what)}</div>
 <div class="small">${escHtml(c.licence)} licence · © ${escHtml(c.year)} ${escHtml(c.holder)}</div>
 <button type="button" class="efno" aria-expanded="false" id="licb-${i}" onclick="showLicence(${i})">Show the licence text</button><pre class="lictext" id="lict-${i}" hidden></pre></div>`).join('')}
function renderLicences(){const el=$("licenceList");if(el)el.innerHTML=licencesHtml()}
function showLicence(i){const c=FORM3D.credits[i],pre=$("lict-"+i),b=$("licb-"+i);if(!c||!pre)return Promise.resolve(null);
 if(!pre.hidden){pre.hidden=true;if(b)b.setAttribute('aria-expanded','false');return Promise.resolve(null)}
 pre.hidden=false;if(b)b.setAttribute('aria-expanded','true');pre.textContent='Loading…';
 return fetch(FORM3D.base+c.file).then(r=>{if(!r.ok)throw new Error('HTTP '+r.status);return r.text()})
  .then(t=>{pre.textContent=t;return t})
  .catch(e=>{pre.textContent='Could not load the licence text ('+String(e&&e.message||e)+'). It ships as '+FORM3D.base+c.file+'.';return null})}
renderLicences();
form3dIndex(); // v201: which 3D demos the PC installed (once per session; cards on screen get their button when it lands)
migrateSetLoadFields();retireSheetKeys(); // v176: once, before the first render reads the log
renderBW();
renderWorkoutStats();
gameSeenSync(false); // v197: what was earned while the app was closed (the PC's inbox, another device) is merged silently
renderGameCards(); // v195: the Progress card (app/gamecard.js)
renderSummaryCard();
renderMealDayPicker(); // v151: before the first renderFoodLog (its Log button names the picked day)
renderFoodLog();renderMealHistory();renderDayReview();renderCardio();renderShakeChips();
{const el=$("rollHourTxt");if(el)el.textContent=fmtHour(FOOD_DAY_ROLL_HOUR)}
if(HAS_SERVER){
 /* foreground sync: Claude's inbox in, queued meal + car photos up, then the snapshot out (so the PC
    sees the uploaded photo paths), plus the auto-fill status for the strip */
 const fgSync=()=>{syncSharedLog().then(()=>flushPhotoQueue()).then(()=>pushDeviceLogs());
  fetchAutofillState().then(()=>renderFoodLog());
  fetchMoney(); // v128: no-op unless SERVER.money
  fetchCarState().then(()=>awaitCar()); // v150: no-op unless SERVER.car
  fetchSummaryState().then(()=>renderSummaryCard()); // v144: no-op unless SERVER.summary
  refreshDrafts()};
 /* v132: the drafts are what changes while DJ is away (the PC drafts the meal he just logged), so every
    return to the app refetches them — not only when the 60 s full-sync gate opens. */
 const refreshDrafts=()=>fetchDraftState().then(s=>{if(s)applyDrafts(s);renderFoodLog();renderMealHistory();awaitDrafts()});
 fgSync();lastSharedSync=Date.now();
 window.addEventListener('online',()=>{flushPhotoQueue().then(()=>pushNowWithRetry())}); // v132: back online → the PC gets the log now
 document.addEventListener('visibilitychange',()=>{
  if(document.visibilityState==='visible'&&Date.now()-lastSharedSync>60000){
   lastSharedSync=Date.now();
   fgSync()}
  else if(document.visibilityState==='visible')refreshDrafts();
  else if(document.visibilityState==='hidden'&&pushTO!==null&&!pushBlocked){ // v156: a refused install sends nothing
   /* app being backgrounded with a debounced push still pending — flush it now via
      sendBeacon (survives the page being suspended, unlike a fetch we'd never finish) */
   clearTimeout(pushTO);pushTO=null;
   if(navigator.sendBeacon)navigator.sendBeacon('push-logs',new Blob([JSON.stringify(gatherDeviceLogs())],{type:'application/json'}))}})}

/* Timeline render — weeks colored by phase (PHASES[i].bd), current week outlined; plus the
   phase-axis labels, hero date line and countdown. All derived; wkNow/progPhase/Monday-rotation
   were already computed in the state block up top. v166: a function, run at boot and after a day roll (it used to
   render once, so the countdown and the week marker froze on the day the app was opened). */
function renderHero(){let h="",w=0;const nowW=tlWeek();PHW.forEach((n,pi)=>{for(let i=0;i<n;i++){h+=`<div class="tlw ${w==nowW?'now':''}" style="background:${PHASES[pi]?PHASES[pi].bd:'var(--track)'}"></div>`;w++}});$("tl").innerHTML=h;
 $("tlx").innerHTML=PHASES.map((p,i)=>`<span style="flex:${PHW[i]||1};text-align:center">${p.n.replace(' · ',' ')}</span>`).join('');
 $("heroDates").textContent=fmtMD(START)+" → "+fmtMD(SEASON)+", "+SEASON.getFullYear()+" · "+TOTAL_WEEKS+"-week block";
 $("cd").textContent=heroStatus(new Date())}
renderHero();
/* The hero's status line. Before SEASON with the calendar running: the countdown. Once the season has
   started, or while the program HOLDS at a phase, a countdown is meaningless (it would read "0 days to
   tip-off" forever) — say where the program actually is instead. Dates from data/program.js; the words
   for the SEASON date from PROFILE.seasonWords (optional: {to, during}). */
function heroStatus(now){
 const held=HOLD_AT_PHASE!=null&&PHASES[HOLD_AT_PHASE],W=PROFILE.seasonWords||{};
 if(!held&&now<SEASON){const d=Math.ceil((SEASON-now)/864e5);return d+(d===1?" day ":" days ")+(W.to||"to the season")}
 const week=now>=SEASON?(W.during||"in-season")+" · week "+(Math.floor((now-SEASON)/(7*864e5))+1):"week "+(wkNow+1);
 return week+(held?" · holding at "+held.n.split(" · ").pop()+" until "+GOAL_STR:" · block complete")}

/* Rest timer — timestamp-based (not tick-decrement) so it self-corrects after any
   throttling/backgrounding, plus a scheduled Notification as a best-effort background alert.
   iOS fully suspends JS in a backgrounded/closed PWA — there's no way to GUARANTEE the
   notification fires without a push server. This covers the realistic case (screen stays
   on, you switch apps for a minute) and always self-corrects the instant you reopen. */
let tEnd=0,tInt=null,notifyTO=null;
/* Audible rest-timer cue — iOS Safari/PWA supports neither Notification nor navigator.vibrate, so
   the timer was silent on the one device it runs on. A short WebAudio beep works whenever the app
   is foreground with the screen on (the realistic gym case). AudioContext is unlocked on the start
   tap (the required user gesture); the Notification/vibrate below stay as no-op fallbacks. */
let _actx=null;
function unlockAudio(){try{_actx=_actx||new (window.AudioContext||window.webkitAudioContext)();if(_actx.state==='suspended')_actx.resume()}catch(e){}}
function beep(){try{if(!_actx)return;const o=_actx.createOscillator(),g=_actx.createGain();o.type='sine';o.frequency.value=880;o.connect(g);g.connect(_actx.destination);const t=_actx.currentTime;g.gain.setValueAtTime(0.0001,t);g.gain.exponentialRampToValueAtTime(0.35,t+0.02);g.gain.exponentialRampToValueAtTime(0.0001,t+0.5);o.start(t);o.stop(t+0.55)}catch(e){}}
function reqNotifPerm(){if('Notification' in window && Notification.permission==='default')Notification.requestPermission()}
function scheduleNotify(){
 clearTimeout(notifyTO);
 notifyTO=setTimeout(()=>{
  if('Notification' in window && Notification.permission==='granted'){
   try{new Notification('Rest over',{body:'Back to work.',tag:'dj-rest',icon:'icons/icon-192.png'})}catch(e){}}
  if(navigator.vibrate)navigator.vibrate([200,100,200]);
 },Math.max(0,tEnd-Date.now()))}
function tickTimer(){
 const b=$("tmr"),left=Math.ceil((tEnd-Date.now())/1000);
 if(left<=0){clearInterval(tInt);tInt=null;tEnd=0;localStorage.removeItem('dj-timer-end');
  b.classList.remove("run");b.textContent="⏱ GO";setTimeout(()=>{if(!tInt)b.textContent="⏱ "+TDUR+"s"},2500);
  beep();if(navigator.vibrate)navigator.vibrate([200,100,200]);return}
 b.textContent="⏱ "+left}
function timer(){const b=$("tmr");
 if(tInt||tEnd){clearInterval(tInt);tInt=null;tEnd=0;clearTimeout(notifyTO);
  localStorage.removeItem('dj-timer-end');b.classList.remove("run");b.textContent="⏱ "+TDUR+"s";return}
 reqNotifPerm();unlockAudio();
 tEnd=Date.now()+TDUR*1000;lsSet('dj-timer-end',tEnd);
 b.classList.add("run");scheduleNotify();tickTimer();
 tInt=setInterval(tickTimer,250)}
document.addEventListener('visibilitychange',()=>{
 if(document.visibilityState==='visible'&&tEnd){tickTimer();if(!tInt&&Date.now()<tEnd)tInt=setInterval(tickTimer,250)}});
(function(){ // survive a reload/relaunch while a rest period was still running
 const saved=+localStorage.getItem('dj-timer-end');
 if(saved>Date.now()){tEnd=saved;$("tmr").classList.add("run");tickTimer();tInt=setInterval(tickTimer,250);scheduleNotify()}
 else{if(saved)localStorage.removeItem('dj-timer-end');$("tmr").textContent="⏱ "+TDUR+"s"}})();

renderPhaseRow();renderDayRow();renderDay();

/* Re-resolve on foreground: (a) dayRoll() clears yesterday's checks + re-resolves week/phase/
   rotation if the local date changed while the app stayed open; (b) a week-override window that
   started/ended. Re-render only when something actually changed, so a normal foreground can't
   wipe unsaved note-textarea text mid-session. */
const weekSig=()=>DAYS.map(d=>{const dk=tabDate(d.k);return ((activeOverride(dk)||{}).from||'')+'/'+epochFor(dk).from}).join(); // every tab resolves on its own date
let ovSig=weekSig();
/* Everything that depends on the date or the week window, re-rendered after a day roll (dayRoll may have moved the
   Workout tab to today) or an override window change. chk() calls it too when a tap is the first thing after the workout day rolls (WORKOUT_DAY_ROLL_HOUR, v182). */
function renderAfterRoll(){ovSig=weekSig();renderHero();renderPhaseRow();renderWk();renderDayRow();renderDay();
 renderFoodLog();renderMealHistory();renderDayReview();renderCardio();renderGameCards()} // v195: a new week or day moves the streak
function onForeground(){
 if(document.visibilityState!=='visible')return;
 const rolled=dayRoll();
 if(rolled||weekSig()!==ovSig)renderAfterRoll();
 const fd=todayKey(); // v116: the food day rolls at FOOD_DAY_ROLL_HOUR, not midnight — re-render the food cards on THAT boundary too
 if(fd!==foodDaySig){foodDaySig=fd;resetMealDay();renderFoodLog();renderMealHistory();renderDayReview()}} // v151: the day picker's window moves with the food day, back on today
document.addEventListener('visibilitychange',onForeground);
let foodDaySig=todayKey();

/* Offline shell. Only registers over http(s) — file:// silently skips.
   Updates land in ONE launch: sw.js skips waiting + claims, so a new VERSION takes over this page and
   fires `controllerchange`. Right after launch (nothing typed yet) the page just reloads onto the new
   shell; later, or with unsaved text in any field, it offers a reload instead of throwing that text
   away. The very first install also fires controllerchange (no controller → one) — not an update.
   The toast can be dismissed (✕): the new shell is already installed, so the next launch opens on it anyway (v148). */
const BOOT_AT=Date.now(),SW_AUTO_RELOAD_MS=5000;
function hasUnsavedText(){ // a field whose value differs from what it was rendered with = typed, not saved
 return [...document.querySelectorAll('textarea,input')].some(el=>!['file','hidden','checkbox','radio','button','submit'].includes(el.type)&&el.value!==el.defaultValue)}
function showUpdateToast(){
 if($("swToast"))return;
 const t=document.createElement('div');t.id='swToast';t.className='toast glass-thick';t.setAttribute('role','status');
 t.innerHTML='<span>New version ready</span><span class="toastbtns"><button type="button" class="toastgo" onclick="location.reload()">Reload</button><button type="button" class="toastx" aria-label="Dismiss — the update applies next time the app opens" onclick="dismissUpdateToast()">✕</button></span>';
 document.body.appendChild(t)}
function dismissUpdateToast(){const t=$("swToast");if(t)t.remove()} // once per update: controllerchange won't fire again for it
if('serviceWorker' in navigator && location.protocol.startsWith('http')){
 const hadController=!!navigator.serviceWorker.controller;let reloading=false;
 navigator.serviceWorker.addEventListener('controllerchange',()=>{
  if(!hadController||reloading)return;
  if(Date.now()-BOOT_AT<SW_AUTO_RELOAD_MS&&!hasUnsavedText()){reloading=true;location.reload()}
  else showUpdateToast()});
 window.addEventListener('load',()=>{navigator.serviceWorker.register('sw.js').then(reg=>{
  // a PWA resumed from the background isn't a navigation, so the browser won't look for a new sw.js by itself
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')reg.update().catch(()=>{})})}).catch(()=>{})});
}

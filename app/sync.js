/* app/sync.js — the shared-log inbox merge (Claude → phone), server-synced ids, and the device push (phone → PC). */
/* Shared food-log inbox — Claude (running server-side, with disk access but no access to this
   phone's localStorage) drops new entries into shared-log.json. This merges them in, one-way,
   new entries only: editing/deleting always stays local via editFoodLogEntry/delFoodLogEntry.
   dj-shared-imported-ids is authoritative for dedup — a deleted entry never resurrects on re-sync.
   NOTE: this key deliberately does NOT start with "dj-foodlog-" — loadAllFoodLog() scans every
   key with that prefix as a per-day entry list, and a same-prefixed tracking key here previously
   got its content misparsed as food entries (real bug, caught by testing, fixed 2026-07-22). */
(function migrateImportedKey(){ // one-time: old key name would otherwise re-import everything as "new"
 const old=localStorage.getItem('dj-foodlog-imported');
 if(old!==null&&localStorage.getItem(IMPORTED_KEY)===null){
  lsSet(IMPORTED_KEY,old);
  localStorage.removeItem('dj-foodlog-imported')}})();
let lastSharedSync=0;
function syncSharedLog(){
 if(!serverHas('inbox'))return Promise.resolve();
 return fetch('shared-log.json',{cache:'no-store'}).then(r=>r.ok?r.json():null).then(data=>{
  if(!data||!Array.isArray(data.entries))return;
  const t=applySharedEntries(data.entries);
  if(t.touchedToday)renderFoodLog();
  renderMealHistory();
  if(t.touchedWorkout)renderWorkoutStats()
  if(t.touchedCardio)renderCardio()
  if(t.touchedBW)renderBW()
  if(t.touchedSwap)renderDay() // a swap or a custom workout for today re-resolves the cards
  if(t.touchedSummary)renderSummaryCard()
 }).catch(()=>{})}
/* The merge itself — synchronous (v116 split out of syncSharedLog so the harness can drive it). */
function applySharedEntries(entries){
  let imported;try{imported=new Set(JSON.parse(localStorage.getItem(IMPORTED_KEY)||'[]'))}catch(e){imported=new Set()}
  let touchedToday=false,touchedWorkout=false,touchedCardio=false,touchedBW=false,touchedSwap=false,touchedSummary=false;
  for(const e of entries){
   if(!e||typeof e.id!='string'||imported.has(e.id))continue;
   if(e.type!==undefined&&!KNOWN_INBOX_TYPES.includes(e.type)){console.warn('shared-log: unknown type "'+e.type+'" skipped (not imported — a newer app version will apply it): '+e.id);continue} // v119: before this, an unknown type carrying n+macros fell through and became a duplicate MEAL
   if(typeof e.date!='string'||!/^\d{4}-\d{2}-\d{2}$/.test(e.date)){if(e.type!==undefined)console.error('shared-log: '+e.type+' '+e.id+' has no valid date — ignored (every inbox entry must carry date YYYY-MM-DD)');continue}
   if(e.type=='workout'){ // Claude-reported sets (e.g. told in chat) merge into the real workout log
    if(typeof e.exercise!='string')continue;
    imported.add(e.id);
    if(e.wu!==undefined&&typeof e.wu!='boolean'){console.error('shared-log: workout '+e.id+' wu must be true or false — not logged (a set is never guessed to be a warm-up or a working set)');continue}
    const wu=e.wu===true; // v152: a warm-up / hold set — logged, never a working set (isWorkSet)
    const extra={};
    if(e.unit=='lb'||e.unit=='in')extra.unit=e.unit;
    if(typeof e.ld=='string'&&LOAD_TYPES[e.ld])extra.ld=e.ld;
    if(e.plates&&typeof e.plates=='object'&&typeof e.plates.base=='number'&&Array.isArray(e.plates.side)&&e.plates.side.every(n=>typeof n=='number'))extra.plates={base:e.plates.base,side:e.plates.side};
    const timedIn=typeof e.sec=='number'&&isFinite(e.sec)&&e.sec>0;
    if(e.drops!==undefined){const d=validDrops(e.drops); // v136: drops ride on the set; never on a timed one, nor a warm-up (v152)
     if(d&&!timedIn&&!wu)extra.drops=d;else console.error('shared-log: workout '+e.id+' drops '+(!d?'malformed':timedIn?'on a timed set':'on a warm-up set')+' — the set is logged without them')}
    const wlog=loadWorkoutLog();
    wlog.push({id:e.id,date:e.date,day:e.day||'',exercise:e.exercise,
     weight:typeof e.weight=='number'?e.weight:null,
     sets:typeof e.sets=='number'?e.sets:1,
     reps:typeof e.reps=='number'?e.reps:null,
     ...(timedIn?{sec:e.sec}:{}), // a timed hold (v127)
     ...(typeof e.note=='string'&&e.note?{note:e.note}:{}),...(wu?{wu:true}:{}),...extra,src:'c'});
    lsSet('dj-workout-log',JSON.stringify(wlog));
    touchedWorkout=true;continue}
   if(e.type=='workout-update'){ // correct an existing logged set in place, by entry id (weight/reps/unit/ld/note/plates; v152 wu)
    if(typeof e.target!='string'){imported.add(e.id);continue}
    const wlog=loadWorkoutLog();
    const idx=wlog.findIndex(x=>x&&x.id===e.target);
    if(idx<0){console.error('workout-update target not found yet — will retry next sync: '+e.target);continue} // don't mark imported: the set may arrive in a later sync
    imported.add(e.id);
    const tgt=wlog[idx];
    // v152: wu true = make it a warm-up, false / null = a working set again; checked before anything is changed
    if(e.wu!==undefined&&e.wu!==null&&typeof e.wu!='boolean'){console.error('workout-update '+e.id+': wu must be true, false or null — nothing changed');continue}
    if(e.wu===true&&Array.isArray(tgt.drops)&&tgt.drops.length){console.error('workout-update '+e.id+': '+e.target+' has drop sets, and a warm-up never has drops — nothing changed (delete its drops on the phone first)');continue}
    if(e.wu===true)tgt.wu=true; else if(e.wu===false||e.wu===null)delete tgt.wu;
    if(typeof e.exercise=='string')tgt.exercise=e.exercise;
    if(typeof e.weight=='number'&&isFinite(e.weight))tgt.weight=e.weight; else if(e.weight===null)tgt.weight=null;
    if(typeof e.reps=='number'&&isFinite(e.reps))tgt.reps=e.reps; else if(e.reps===null)tgt.reps=null;
    if(typeof e.sec=='number'&&isFinite(e.sec)&&e.sec>0)tgt.sec=e.sec; else if(e.sec===null)delete tgt.sec;
    if(typeof e.unit=='string')tgt.unit=e.unit;
    if(typeof e.ld=='string')tgt.ld=e.ld;
    if(typeof e.note=='string')tgt.note=e.note;
    if(e.plates&&typeof e.plates=='object'&&typeof e.plates.base=='number'&&Array.isArray(e.plates.side)&&e.plates.side.every(n=>typeof n=='number'))tgt.plates={base:e.plates.base,side:e.plates.side};
    lsSet('dj-workout-log',JSON.stringify(wlog));
    touchedWorkout=true;continue}
   if(e.type=='workout-drops'){ // v136: add drop sets to an existing logged set, by entry id (appended to any it has)
    const d=validDrops(e.drops);
    if(typeof e.target!='string'||!d){console.error('workout-drops malformed, ignored: '+e.id);imported.add(e.id);continue}
    const wlog=loadWorkoutLog(),tgt=wlog.find(x=>x&&x.id===e.target);
    if(!tgt){console.error('workout-drops target not found yet — will retry next sync: '+e.target);continue} // don't mark imported: the set may arrive in a later sync
    imported.add(e.id);
    if(!canDrop(tgt)){console.error('workout-drops '+e.id+': '+e.target+' is a '+(isWorkSet(tgt)?'timed':'warm-up')+' set — drops ignored');continue}
    tgt.drops=[...(tgt.drops||[]),...d];
    lsSet('dj-workout-log',JSON.stringify(wlog));
    touchedWorkout=true;continue}
   if(e.type=='swap'){ // v137: swap an exercise on that date, as the card's ⇄ does: {slot, from, to, sess?}
    imported.add(e.id);
    if(typeof e.slot!='string'||!SWAP_SLOT_RX.test(e.slot)||typeof e.from!='string'||typeof e.to!='string'||!exLibrary().has(e.to)||e.from===e.to){console.error('swap malformed or "'+e.to+'" not in the program, ignored: '+e.id);continue}
    const sw=lsJSON(swapKey(e.date)),arr=Array.isArray(sw)?sw:[];
    arr.push({slot:e.slot,from:e.from,to:e.to,sess:typeof e.sess=='string'?e.sess:null,at:new Date().toISOString(),src:'c'});
    lsSet(swapKey(e.date),JSON.stringify(arr));
    touchedWorkout=true;if(e.date===localDayKey())touchedSwap=true;continue}
   if(e.type=='custom-session'){ // v146: a custom workout for that date, as "＋ Custom workout" builds one
    imported.add(e.id); // a malformed one is skipped loudly and never retried
    if(importCustomSession(e)){touchedWorkout=true;if(e.date===localDayKey())touchedSwap=true}continue}
   if(e.type=='day-edit'){ // v147: add exercises to / remove them from a programmed day, as "＋ Add exercise" and ✕ do
    imported.add(e.id); // a malformed one is skipped loudly and never retried
    if(importDayEdit(e)){touchedWorkout=true;if(e.date===localDayKey())touchedSwap=true}continue}
   if(e.type=='workout-summary'){ // v144: the PC's post-workout summary (workout-summary.py) → dj-workout-summaries
    imported.add(e.id); // a malformed one is skipped loudly and never retried
    if(storeWorkoutSummary(e))touchedSummary=true;continue}
   if(e.type=='cardio'){ // stairmaster/sauna minutes reported by Claude
    imported.add(e.id);
    if(typeof e.activity!='string'||typeof e.min!='number'||!isFinite(e.min))continue;
    const clog=loadCardioLog();
    if(!clog.some(x=>x.id===e.id)){clog.push({id:e.id,date:e.date,activity:e.activity,min:e.min});lsSet('dj-cardio-log',JSON.stringify(clog));}
    touchedCardio=true;continue}
   if(e.type=='weigh'){ // Sunday fasted weigh-in reported by Claude (bodyweight log has no other Claude->phone path)
    imported.add(e.id);
    if(typeof e.w!='number'||!isFinite(e.w)||e.w<=0)continue;
    const blog=loadBW();
    if(!blog.some(x=>x.d===e.date)){blog.push({d:e.date,w:e.w});blog.sort((a,b)=>b.d.localeCompare(a.d));lsSet('dj-bw-log',JSON.stringify(blog));} // one weigh-in per day — dedup by date so a manual entry isn't doubled
    touchedBW=true;continue}
   if(e.type=='food-move'){ // v118: re-date a meal logged under the wrong food day (e.g. "this is yday" logged this morning). e.date = destination, e.from = where it sits now; the entry moves whole (id, photo, macros, pending). v151: moveFoodEntry (app/food.js) does it; the meal keeps moved {from, why?} for its row
    if(typeof e.target!='string'||typeof e.from!='string'||!/^\d{4}-\d{2}-\d{2}$/.test(e.from)||e.from===e.date){console.error('food-move malformed, ignored: '+e.id);imported.add(e.id);continue}
    const r=moveFoodEntry(e.target,e.from,e.date,{why:e.why});
    if(r==='missing'){
     if(findFoodEntry(e.target)){console.warn('food-move '+e.id+' superseded: '+e.target+' is no longer on '+e.from+' (re-dated on the phone, which wins)');imported.add(e.id);continue}
     console.error('food-move target not found yet — will retry next sync: '+e.target);continue} // do NOT mark imported: the meal may arrive in a later sync
    if(r==='queued'){console.warn('food-move waits for the photo upload: '+e.target);continue} // the queued photo is filed under the old date until /upload-food succeeds
    if(r==='full')continue; // the store is full (lsSet showed the banner): retried on the next sync
    imported.add(e.id); // 'moved', or 'there': already at the destination — idempotent
    if(r==='moved'&&(e.from==todayKey()||e.date==todayKey()))touchedToday=true;
    continue}
   if(e.type=='food-update'){ // patch an existing meal in place (macros/photo), no duplicate row
    if(typeof e.target!='string'){imported.add(e.id);continue}
    let fk='dj-foodlog-'+e.date,flog;try{flog=JSON.parse(localStorage.getItem(fk)||'[]')}catch(err){flog=[]}
    let idx=flog.findIndex(x=>x&&x.id===e.target);
    if(idx<0){const loc=findFoodEntry(e.target); // v138: a meal re-dated by food-move after the count was written
     if(loc){fk=loc.key;flog=loc.log;idx=loc.idx}}
    if(idx<0){console.error('food-update target not found yet — will retry next sync: '+e.target);continue} // do NOT mark imported: the target meal may arrive in a later sync
    imported.add(e.id);
    const tgt=flog[idx];
    if(typeof e.n=='string')tgt.n=e.n;
    ['kcal','p','c','f',...NUTRIENTS.map(n=>n.k)].forEach(k=>{if(typeof e[k]=='number'&&isFinite(e[k]))tgt[k]=e[k]});
    if(typeof e.photo=='string'&&/^food-photos\/[A-Za-z0-9._-]+$/.test(e.photo))tgt.photo=e.photo;
    if(typeof e.dateNote=='string'&&e.dateNote)tgt.dateNote=e.dateNote.slice(0,200); // v151: the PC refused a day the description stated (the row says why)
    if(['kcal','p','c','f'].every(k=>typeof e[k]=='number'&&isFinite(e[k]))){delete tgt.pending;tgt.countedBy='claude'} // v145: who gave the final numbers (draft-vs-final line) // v116: a full estimate counts the meal; a name/photo-only update leaves it pending
    lsSet(fk,JSON.stringify(flog));
    if(e.date==todayKey()||fk==='dj-foodlog-'+todayKey())touchedToday=true;
    continue}
   if(typeof e.n!='string'||![e.kcal,e.p,e.c,e.f].every(n=>typeof n=='number'&&isFinite(n)))continue;
   imported.add(e.id);
   const key='dj-foodlog-'+e.date;
   let log;try{log=JSON.parse(localStorage.getItem(key)||'[]')}catch(err){log=[]}
   const fentry={id:e.id,n:e.n,kcal:e.kcal,p:e.p,c:e.c,f:e.f,...(typeof e.photo=='string'&&/^food-photos\/[A-Za-z0-9._-]+$/.test(e.photo)?{photo:e.photo}:{}),src:'c'};
   NUTRIENTS.map(n=>n.k).forEach(k=>{if(typeof e[k]=='number'&&isFinite(e[k]))fentry[k]=e[k]});
   log.push(fentry);
   lsSet(key,JSON.stringify(log));
   if(e.date==todayKey())touchedToday=true}
  lsSet(IMPORTED_KEY,JSON.stringify([...imported]));
  return {touchedToday,touchedWorkout,touchedCardio,touchedBW,touchedSwap,touchedSummary}}

/* v146: one custom-session entry {id, date, name?, mode?, exercises:[{n, ld?, region?, regions?, rx?}]} → dj-custom-<date>, plus
   dj-user-exercises for an exercise it defines (a name the library lacks, with ld + region: validUserExercise), plus
   the session pick in replace mode (setCustomMode keeps `was`). Everything is validated before anything is written;
   false = malformed (console error, nothing written). An existing record for the date is merged: its exercises stay
   first and new names are appended; name and mode replace its own when given. */
function importCustomSession(e){
 const bad=why=>{console.error('shared-log: custom-session '+e.id+' ignored: '+why);return false};
 if(!Array.isArray(e.exercises)||!e.exercises.length)return bad('exercises must be a non-empty list');
 if(e.mode!==undefined&&!CUSTOM_MODES.includes(e.mode))return bad('mode must be '+CUSTOM_MODES.join(' or '));
 if(e.name!==undefined&&typeof e.name!='string')return bad('name must be text');
 const def=inboxExercises(e.exercises);if(def.why)return bad(def.why);
 const newEx=def.newEx,names=e.exercises.map(x=>x.n);
 const prev=loadCustom(e.date);
 if(!prev&&localStorage.getItem(customKey(e.date))!==null)return bad(customKey(e.date)+' holds a malformed record (see the error above); nothing merged into it');
 const mode=e.mode||(prev?prev.mode:'replace'),rec=prev?{...prev,ex:prev.ex.slice(),mode}:{v:1,ex:[],mode,at:new Date().toISOString(),src:'c'};
 names.forEach(n=>{if(!rec.ex.includes(n))rec.ex.push(n)});
 if(e.name!==undefined){const nm=e.name.trim();if(nm)rec.name=nm;else delete rec.name}
 const why=validCustomSession(rec);if(why)return bad(why);
 if(!saveUserExercises(newEx))return false;
 if(!saveCustom(e.date,rec))return false;
 return setCustomMode(e.date,mode)}

/* The exercises an inbox entry names, [{n, ld?, region?, regions?, rx?}]: every one needs a name; one the library lacks
   must define itself with ld + region, optionally the other muscles it works (regions, v153; validUserExercise). A
   definition given for a name the library already has is ignored: it never re-tags an exercise (the picker's Edit
   does). -> {newEx: rows for dj-user-exercises} or {why}. Writes nothing. */
function inboxExercises(list){
 const lib=exLibrary(),taken=new Set(lib.keys()),newEx=[];
 for(const x of list){
  if(!x||typeof x!='object'||typeof x.n!='string')return {why:'every exercise needs a name (n)'};
  if(!lib.has(x.n)&&!newEx.some(u=>u.n===x.n)){
   if(x.ld===undefined||x.region===undefined)return {why:'"'+x.n+'" is not an exercise yet: define it with ld and region'};
   const row=userExRow({n:x.n,ld:x.ld,region:x.region,regions:x.regions,rx:x.rx,at:new Date().toISOString()}),why=validUserExercise(row,taken);
   if(why)return {why:'"'+x.n+'": '+why};
   taken.add(x.n);newEx.push(row)}}
 return {newEx}}

/* v147: one day-edit entry {id, date, add?:[{n, sec, ld?, region?, regions?, rx?}], remove?:[{n, slot?}]} → dj-dayedit-<date>
   (plus dj-user-exercises for an exercise it defines). A removal without a slot is found by name in that date's day as
   it resolves now. An exercise already in the day, or a card already removed, is skipped (idempotent). Everything is
   validated before anything is written; false = malformed (console error, nothing written) or nothing new. */
function importDayEdit(e){
 const bad=why=>{console.error('shared-log: day-edit '+e.id+' ignored: '+why);return false};
 const adds=e.add===undefined?[]:e.add,rms=e.remove===undefined?[]:e.remove;
 if(!Array.isArray(adds)||!Array.isArray(rms))return bad('add and remove must be lists');
 if(!adds.length&&!rms.length)return bad('nothing to add or remove');
 if(adds.some(x=>!x||!EDIT_SECS.includes(x.sec)))return bad('every add needs sec, one of '+EDIT_SECS.join(', '));
 const def=inboxExercises(adds);if(def.why)return bad(def.why);
 const prev=loadDayEdit(e.date);
 if(!prev&&localStorage.getItem(dayEditKey(e.date))!==null)return bad(dayEditKey(e.date)+' holds a malformed record (see the error above); nothing merged into it');
 const D=dayObj(wdKeyOf(e.date),e.date),taken=dayNames(D),at=new Date().toISOString(),rec={v:1,add:[],rm:[],...(prev||{})};
 const add=rec.add.slice(),rm=rec.rm.slice();
 const out=swappedOutNames(D),back=adds.find(x=>out.has(x.n));
 if(back)return bad('"'+back.n+'" was swapped out of '+e.date+' (undo that swap instead): the add would be inert');
 for(const x of adds){if(taken.has(x.n))continue;taken.add(x.n);add.push({sec:x.sec,n:x.n,at,src:'c'})}
 for(const x of rms){
  if(!x||typeof x!='object'||typeof x.n!='string')return bad('every removal needs a name (n)');
  let slot=x.slot;
  if(slot!==undefined){
   if(typeof slot!='string'||!SWAP_SLOT_RX.test(slot))return bad('slot '+JSON.stringify(slot)+' is not a section key + index');
   const m=SWAP_SLOT_RX.exec(slot),cur=(D.secs[m[1]]||[])[+m[2]];
   if(!cur||cur.n!==x.n)return bad(e.date+' '+slot+' holds '+(cur?'"'+cur.n+'"':'nothing')+', not "'+x.n+'"')}
  else{slot=null;for(const sk of EDIT_SECS){const i=(D.secs[sk]||[]).findIndex(c=>c&&c.n===x.n);if(i>=0){slot=sk+i;break}}
   if(!slot)return bad('"'+x.n+'" is not in '+e.date+'\'s workout')}
  const m=SWAP_SLOT_RX.exec(slot);
  if(D.secs[m[1]][+m[2]]._rm||rm.some(r=>r.slot===slot))continue; // already removed
  rm.push({slot,n:x.n,sess:D._sess||D.sess||null,at,src:'c'})}
 if(add.length===rec.add.length&&rm.length===rec.rm.length)return false; // nothing new: already applied
 const r={...rec,add,rm},why=validDayEdit(r);if(why)return bad(why);
 if(!saveUserExercises(def.newEx))return false;
 return saveDayEdit(e.date,r)}

/* server-synced.json — Claude's back-channel for "I already sent these ids to the Sheet
   server-side." Union-merged into the phone's synced sets (monotone, so re-merging is
   harmless) purely to keep End Day from re-uploading rows the Sheet would skip anyway;
   the Apps Script's own id-dedup (v3) is what actually guarantees no duplicate rows. */
function syncServerSyncedIds(){
 if(!serverHas('inbox'))return Promise.resolve();
 return fetch('server-synced.json',{cache:'no-store'}).then(r=>r.ok?r.json():null).then(data=>{
  if(!data)return;
  if(Array.isArray(data.workoutIds)&&data.workoutIds.length){
   const s=loadSyncedIds();data.workoutIds.forEach(id=>s.add(id));
   lsSet('dj-workout-log-synced',JSON.stringify([...s]))}
  if(Array.isArray(data.foodIds)&&data.foodIds.length){
   const s=loadFoodSyncedIds();data.foodIds.forEach(id=>s.add(id));
   lsSet('dj-food-synced-ids',JSON.stringify([...s]))}
 }).catch(()=>{})}

/* Device push — the reverse of the shared-log inbox: the phone snapshots every dj-* localStorage
   key (plus session state: checkmarks, day/section, phase) and POSTs it to /push-logs on
   this app's own server, which writes it to device-logs.json on disk where Claude can read it.
   That's what lets Claude answer "what's checked off?" / run exports without a manual End Day.
   Fails silent offline like everything else here. Checkmarks are a snapshot as-of pushedAt;
   they now also persist per-day in dj-done-<localDayKey> (this push is just the live mirror). */
let pushTO=null,pushSeq=+(localStorage.getItem('dj-push-seq')||0);
/* v156: this install's id (DEVICE_ID_KEY), made once. null when it can't be stored (a full store): the push then
   carries no id, so a one-session id can never become the pin and lock the real install out next launch. */
function deviceId(){
 const have=localStorage.getItem(DEVICE_ID_KEY);
 if(typeof have=='string'&&DEVICE_ID_RX.test(have))return have;
 const id=newDeviceId();
 return lsSet(DEVICE_ID_KEY,id)&&localStorage.getItem(DEVICE_ID_KEY)===id?id:null}
function newDeviceId(){
 const a='0123456789abcdefghijklmnopqrstuvwxyz',r=new Uint8Array(24),c=globalThis.crypto;
 if(c&&typeof c.getRandomValues=='function')c.getRandomValues(r);else for(let i=0;i<r.length;i++)r[i]=Math.floor(Math.random()*256);
 return 'd-'+Array.from(r,b=>a[b%36]).join('')}
function gatherDeviceLogs(){
 const device=deviceId(); // first: a new id rides in `ls` too
 const ls={};
 for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i);
  if(k&&k.startsWith('dj-'))ls[k]=localStorage.getItem(k)}
 return {v:PUSH_PAYLOAD_V,pushedAt:new Date().toISOString(),seq:pushSeq+1,...(device?{device}:{}),day,sec,phase,done:{...done},ls}} // v3 (v156): + device; v2 (v122) dropped `tueMode`
/* The server refuses a snapshot older than the one it holds (409 {state:'stale-seq', seq}) — this install's
   counter fell behind (a sendBeacon flush, a lost answer). Adopt max(stored, own) so the retry sends the
   next number, and retry once. v156: 409 {state:'foreign-device'} = the PC's mirror is pinned to another install
   (this is a second browser, or a reinstall): never retried, no adoption, and nothing more is pushed this session
   (pushBlocked), with a banner that stays. A server older than v156 never answers it. */
let pushBlocked=false;
const FOREIGN_DEVICE_MSG='This browser is not the paired device. Nothing was sent to the PC.';
function blockPush(){
 pushBlocked=true;clearTimeout(pushTO);pushTO=null;
 console.error('push refused: '+FOREIGN_DEVICE_MSG);
 appBanner('foreign-device',FOREIGN_DEVICE_MSG,'error')}
function pushDeviceLogs(retried){ // resolves true/false (v116: Count now must know the PC really has the latest log)
 if(!serverHas('push')||pushBlocked)return Promise.resolve(false);
 clearTimeout(pushTO);pushTO=null;
 return fetch('push-logs',{method:'POST',headers:{'Content-Type':'application/json',...CLIENT_HEADERS},body:JSON.stringify(gatherDeviceLogs())})
  .then(r=>{
   if(r.status===409)return r.json().then(d=>{
    if(d&&d.state==='foreign-device'){blockPush();return false}
    if(retried||!(d&&d.state==='stale-seq'&&Number.isInteger(d.seq)&&d.seq>=0))return false;
    pushSeq=Math.max(d.seq,pushSeq);lsSet('dj-push-seq',String(pushSeq));
    return pushDeviceLogs(true)},()=>false);
   if(!r.ok)return false;pushSeq++;lsSet('dj-push-seq',String(pushSeq));
   lsSet('dj-push-last',new Date().toISOString());renderSyncStatus();return true}) // freshness monitor for the phone→PC half
  .catch(()=>false)}
function schedulePush(){if(pushBlocked)return;clearTimeout(pushTO);pushTO=setTimeout(()=>pushDeviceLogs(),4000)}
/* v132: push now (a new meal — the PC can only draft what it has), and if that fails retry after each
   PUSH_RETRY_S delay; the `online` event and the next foreground sync cover anything longer. A newer call
   supersedes an older retry chain (each push sends the whole snapshot, so only the latest matters). */
let _pushRetryGen=0,_pushRetryTO=null;
function pushNowWithRetry(){
 if(!serverHas('push'))return Promise.resolve(false);
 const gen=++_pushRetryGen;clearTimeout(_pushRetryTO);_pushRetryTO=null;
 const attempt=i=>pushDeviceLogs().then(ok=>{
  if(ok||gen!==_pushRetryGen||i>=PUSH_RETRY_S.length)return ok;
  return new Promise(res=>{_pushRetryTO=setTimeout(()=>res(attempt(i+1)),PUSH_RETRY_S[i]*1000)})});
 return attempt(0)}

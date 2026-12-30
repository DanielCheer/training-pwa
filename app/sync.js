/* app/sync.js — the shared-log inbox merge (Claude → phone) and the device push (phone → PC). */
/* Shared food-log inbox — Claude (running server-side, with disk access but no access to this
   phone's localStorage) drops new entries into shared-log.json. This merges them in, one-way,
   new entries only: editing/deleting always stays local via editFoodLogEntry/delFoodLogEntry.
   dj-shared-imported-ids is authoritative for dedup — a deleted entry never resurrects on re-sync.
   NOTE: this key deliberately does NOT start with "dj-foodlog-" — loadAllFoodLog() scans every
   key with that prefix as a per-day entry list, and a same-prefixed tracking key here previously
   got its content misparsed as food entries (real bug, caught by testing, fixed 2026-07-22). */
let lastSharedSync=0;
/* Fetch shared-log.json and merge it. v157: a failure is no longer swallowed. A server error, a malformed file or a
   throw in the merge or its re-renders is logged and recorded under INBOX_SYNC_KEY (not a dj- key: never pushed); the
   Meals tab's status strip shows it until a later sync succeeds. Offline (the fetch itself rejects) is a console
   warning only, and a 404 means nothing has been sent yet: neither is a failure. */
function syncSharedLog(){
 if(!serverHas('inbox'))return Promise.resolve();
 return fetch('shared-log.json',{cache:'no-store'}).then(r=>{
  if(r.ok)return r.json();
  if(r.status>=400&&r.status!==404)throw new Error('HTTP '+r.status);
  return null},err=>{console.warn('shared-log: offline ('+String(err&&err.message||err)+')');return undefined}).then(data=>{
  if(data===undefined)return; // offline: the last outcome stands
  if(data===null){inboxSyncRecord(null);return}
  if(!data||!Array.isArray(data.entries))throw new Error('shared-log.json has no entries list');
  const t=applySharedEntries(data.entries);
  inboxSyncRecord(t.stopped);
  renderAfterInbox(t);
 }).catch(err=>{const why=String(err&&err.message||err);console.error('shared-log sync failed: '+why);inboxSyncRecord(why)})}
/* The re-renders a merge's result T asks for. v179: open cards stay open and typed text stays typed: a swap, a day
   edit or a custom workout for today re-resolves the cards (keepCardState), a set alone refreshes the set lists of the
   cards shown. Before, the first re-rendered the day from scratch and the second never reached an open card. */
function renderAfterInbox(t){
 if(t.touchedToday)renderFoodLog();
 renderMealHistory();
 if(t.touchedWorkout)renderWorkoutStats()
 if(t.touchedCardio)renderCardio()
 if(t.touchedBW)renderBW()
 if(t.touchedSwap)keepCardState(renderDay)
 else if(t.touchedWorkout)refreshSetLists()
 if(t.touchedSummary)renderSummaryCard()
 if(t.touchedForm&&!t.touchedSwap)renderFormChecks() // v204: a result replaces the card's pending line, in place
 gameSeenSync(false);renderGameCards()} // v195: the game is derived from the logs; v197: what the PC added is merged silently (no toast for a set logged elsewhere); v198: always, like the meal history — a counted meal can make a protein day (gameNow is memoised, so an unchanged state costs nothing)
/* Record a failure (shown on the strip), or clear a recorded one after a good sync. Writes nothing when all is well. */
function inboxSyncRecord(error){
 if(error){lsSet(INBOX_SYNC_KEY,JSON.stringify({at:new Date().toISOString(),error}));renderSyncStatus();return}
 if(localStorage.getItem(INBOX_SYNC_KEY)!==null){localStorage.removeItem(INBOX_SYNC_KEY);renderSyncStatus()}}
function loadInboxSync(){const s=readCache(INBOX_SYNC_KEY);return isPlainObj(s)?s:null}

/* v157: the merge, one entry at a time. Root cause it fixes: "already imported" used to be known only from the ledger
   (dj-shared-imported-ids), which was read as empty when it failed to parse, written once at the END, with ids added
   BEFORE their data was written, while most types appended blindly — so a lost ledger, a full store or a throw
   mid-batch re-imported or lost entries. Now:
   - Every type has one handler in INBOX_HANDLERS (KNOWN_INBOX_TYPES is its keys; a plain meal has no type). A handler
     returns {r, why?, t?}: 'applied' (its data is written), 'noop' (already there, or superseded), 'retry' (not yet:
     the target hasn't arrived, a photo is queued, the store is full, the stored list is unreadable) or 'rejected'
     (malformed: logged, never retried). t = what it touched, for the re-renders.
   - Every add is "only if absent": a set by id in the set log, a meal by id across every food day (it may have been
     re-dated), cardio by id, a weigh-in one per date, drops and swaps by the entry id they store (dropsFrom on the set,
     srcId on the swap row; an identical swap row also counts).
   - Commit order per entry: the data write first; the id is recorded and the ledger saved only after it (applied,
     noop, rejected). A retry is never recorded. A ledger that can't be saved stops the pass (the next one finds the
     data already there: noop).
   - Each entry runs in its own try/catch: a throw is 'rejected', logged, shown once in a banner, and the loop goes on.
   - A ledger that exists but does not parse stops the import with a banner: without it a meal deleted on the phone
     would come back. An absent ledger (a new install) is the empty set.
   - A stored list that does not parse is never overwritten by an inbox write (the entry waits, with a banner). */
const INBOX_HANDLERS={
 'workout':inboxWorkout,'workout-update':inboxWorkoutUpdate,'workout-drops':inboxWorkoutDrops,'swap':inboxSwap,
 'custom-session':e=>importCustomSession(e),'day-edit':e=>importDayEdit(e),'cardio':inboxCardio,'weigh':inboxWeigh,
 'food-move':inboxFoodMove,'food-update':inboxFoodUpdate,'workout-summary':inboxWorkoutSummary,
 // v177: corrections (a patch or a delete by target, with an optional expect guard)
 'workout-delete':inboxWorkoutDelete,'food-delete':inboxFoodDelete,'weigh-update':inboxWeighUpdate,
 'cardio-update':e=>inboxCardioPatch(e,false),'cardio-delete':e=>inboxCardioPatch(e,true),'exercise-update':inboxExerciseUpdate,
 'form-check':inboxFormCheck}; // v204: the PC's video form check (form-check.py) → dj-formchecks (app/formcheck.js)
const KNOWN_INBOX_TYPES=Object.keys(INBOX_HANDLERS); // a plain food entry has no type: inboxMeal
const INBOX_TOUCH={today:'touchedToday',workout:'touchedWorkout',cardio:'touchedCardio',bw:'touchedBW',swap:'touchedSwap',summary:'touchedSummary',form:'touchedForm'};
const inApplied=t=>({r:'applied',t:t||{}}),inNoop=why=>({r:'noop',why}),inRetry=why=>({r:'retry',why}),inRejected=why=>({r:'rejected',why});
const inSuperseded=why=>({r:'noop',why,superseded:true}); // v175: nothing written because the phone's own change wins
/* The ledger as a Map id -> the local day it was imported; an absent one is empty; null = it exists but is unreadable
   (quarantined: the import must stop). v175: one from before v175 (a list of ids) converts on first read, each id
   dated today (its real import day is unknown, so it ages from now); m.legacy says it still has to be saved. */
function loadImportedLedger(){
 const v=readShaped(IMPORTED_KEY,x=>Array.isArray(x)||isPlainObj(x),'a list or an object',()=>({}));
 if(isQuarantined(IMPORTED_KEY))return null;
 const m=new Map(),t=localDayKey();
 if(Array.isArray(v)){v.forEach(id=>{if(typeof id=='string')m.set(id,t)});m.legacy=true}
 else for(const id of Object.keys(v))m.set(id,typeof v[id]=='string'&&DATE_RX.test(v[id])?v[id]:t);
 return m}
function saveImportedLedger(m){return lsSet(IMPORTED_KEY,JSON.stringify(Object.fromEntries(m)))}
function importedIds(){const m=loadImportedLedger();return m?[...m.keys()]:[]}
/* v175 compaction: an id is dropped only when its entry is no longer in shared-log.json (inbox.py prunes only what this
   ledger acknowledged) and it was imported more than INBOX_LEDGER_KEEP_DAYS ago. -> how many were dropped. */
function compactLedger(m,entries){const inFile=new Set(entries.map(e=>e&&e.id)),c=new Date();c.setDate(c.getDate()-INBOX_LEDGER_KEEP_DAYS);const cut=fmtDayKey(c);
 let n=0;for(const [id,d] of [...m])if(!inFile.has(id)&&d<cut){m.delete(id);n++}
 return n}
/* v175: the acknowledgement channel. What happened to each entry, by its result: applied (written, or already there),
   superseded (the phone's own change won), waiting (retried next sync: why), rejected (malformed or threw: never
   retried). A row keeps its `at` while its state and why stay the same. Rows whose entry left the inbox are dropped;
   at most INBOX_STATUS_MAX (the newest) are kept. Written once per sync, only when something changed. */
function inboxStatusState(res){return res.r==='retry'?'waiting':res.r==='rejected'?'rejected':res.superseded?'superseded':'applied'}
function saveInboxStatus(rows,entries){
 const old=readObj(INBOX_STATUS_KEY),inFile=new Set(entries.map(e=>e&&e.id)),now=new Date().toISOString(),out={};
 for(const id of Object.keys(old))if(inFile.has(id)&&INBOX_STATES.includes((old[id]||{}).state))out[id]=old[id];
 for(const [id,st,why] of rows){const p=out[id];
  out[id]=p&&p.state===st&&(p.why||'')===(why||'')?p:{state:st,...(why?{why:String(why).slice(0,120)}:{}),at:now}}
 const keep=Object.keys(out).sort((a,b)=>String(out[b].at).localeCompare(String(out[a].at))).slice(0,INBOX_STATUS_MAX);
 const fin={};keep.sort().forEach(id=>{fin[id]=out[id]});
 if(JSON.stringify(fin)===JSON.stringify(Object.fromEntries(Object.keys(old).sort().map(id=>[id,old[id]]))))return true;
 return lsSet(INBOX_STATUS_KEY,JSON.stringify(fin))}
/* A stored list an inbox entry is about to write: [] when absent, null when it holds something that is not a list
   (console error + banner; the caller returns retry, so a corrupt key is never overwritten by the inbox). */
function inboxList(k){const v=readList(k);
 if(!isQuarantined(k))return v;
 console.error('shared-log: '+k+' does not hold a readable list — the inbox writes nothing to it (the entry waits)');
 appBanner('inbox-corrupt','⚠ Stored data for '+k+' could not be read, so updates from the PC for it are waiting. Nothing was overwritten.','error');
 return null}
const inboxSave=(k,v,t)=>lsSet(k,JSON.stringify(v))?inApplied(t):inRetry('store full');
function applySharedEntries(entries){
 const out={touchedToday:false,touchedWorkout:false,touchedCardio:false,touchedBW:false,touchedSwap:false,touchedSummary:false,touchedForm:false,results:[],stopped:null};
 const imported=loadImportedLedger();
 if(!imported){
  console.error('shared-log: '+IMPORTED_KEY+' is unreadable — nothing imported (re-importing without it would bring back deleted entries)');
  appBanner('inbox-ledger','⚠ The record of what the PC already sent ('+IMPORTED_KEY+') could not be read, so nothing new was imported. Nothing was changed.','error');
  out.stopped='ledger unreadable';return out}
 const status=[]; // v175: [id, state, why] for the acknowledgement channel
 /* v176: an entry that must wait for another one in the same file (a set under an exercise a later custom-session
    defines, an update before its target) is tried again in the same sync once something else applied: passes repeat
    while they make progress (each pass applies at least one entry, so at most one per entry). */
 let todo=entries;
 for(let pass=0,progress=true;progress&&todo.length&&!out.stopped;pass++){progress=false;const again=[];
 for(const e of todo){
  if(!e||typeof e.id!='string'||imported.has(e.id))continue;
  if(e.type!==undefined&&!Object.prototype.hasOwnProperty.call(INBOX_HANDLERS,e.type)){console.warn('shared-log: unknown type "'+e.type+'" skipped (not imported — a newer app version will apply it): '+e.id);status.push([e.id,'waiting','unknown type '+e.type+' (needs a newer app)']);continue} // v119: before this, an unknown type carrying n+macros fell through and became a duplicate MEAL
  if(typeof e.date!='string'||!DATE_RX.test(e.date)){if(e.type!==undefined)console.error('shared-log: '+e.type+' '+e.id+' has no valid date — ignored (every inbox entry must carry date YYYY-MM-DD)');status.push([e.id,'rejected','no valid date']);continue}
  let res;
  try{res=(e.type===undefined?inboxMeal:INBOX_HANDLERS[e.type])(e)}
  catch(err){
   console.error('shared-log: '+(e.type||'meal')+' '+e.id+' failed ('+String(err&&err.message||err)+') — rejected, not retried');
   appBanner('inbox-error','⚠ An update from the PC could not be applied ('+(e.type||'meal')+' '+e.id+') and was skipped. Ask for it again.','warn');
   res=inRejected('threw')}
  const row={id:e.id,r:res.r,why:res.why},at=pass?out.results.findIndex(x=>x.id===e.id):-1;
  if(at>=0)out.results[at]=row;else out.results.push(row); // one result per entry: its last pass
  status.push([e.id,inboxStatusState(res),res.why]);
  if(res.r==='retry'){again.push(e);continue}
  progress=true;
  imported.set(e.id,localDayKey());
  if(!saveImportedLedger(imported)){out.stopped='ledger not saved (store full)';break}
  Object.keys(res.t||{}).forEach(k=>{if(res.t[k]&&INBOX_TOUCH[k])out[INBOX_TOUCH[k]]=true})}
 todo=again}
 if(!out.stopped&&(compactLedger(imported,entries)||imported.legacy)&&!saveImportedLedger(imported))out.stopped='ledger not saved (store full)';
 out.ledgerSize=imported.size;
 if(!saveInboxStatus(status,entries))console.error('shared-log: '+INBOX_STATUS_KEY+' not saved — the PC will see these entries as not yet acknowledged');
 return out}

/* ── One handler per type (shapes: docs/agent-contracts.md §2) ── */
function inboxWorkout(e){ // Claude-reported sets (e.g. told in chat) merge into the real workout log
 if(e.wu!==undefined&&typeof e.wu!='boolean'){console.error('shared-log: workout '+e.id+' wu must be true or false — not logged (a set is never guessed to be a warm-up or a working set)');return inRejected('wu')}
 const wlog=inboxList('dj-workout-log');if(!wlog)return inRetry('workout log unreadable');
 if(wlog.some(x=>x&&x.id===e.id))return inNoop('already logged');
 const {rec,problems,unknown}=validWorkoutEntry(e); // v176: the card's check (validSetInput)
 if(unknown)return inRetry('"'+e.exercise+'" is not in the exercise library yet (a custom-session or day-edit entry defines it)'); // it may be defined by a later entry
 if(problems.length){console.error('shared-log: workout '+e.id+' refused: '+problems.join('; '));return inRejected(problems.join('; '))}
 const wu=e.wu===true; // v152: a warm-up / hold set — logged, never a working set (isWorkSet)
 if(validPlates(e.plates))rec.plates={base:e.plates.base,side:e.plates.side};
 if(e.drops!==undefined){const d=validDrops(e.drops); // v136: drops ride on the set; never on a timed one, nor a warm-up (v152)
  if(d&&rec.sec==null&&!wu)rec.drops=d;else console.error('shared-log: workout '+e.id+' drops '+(!d?'malformed':rec.sec!=null?'on a timed set':'on a warm-up set')+' — the set is logged without them')}
 wlog.push({...rec,...(typeof e.note=='string'&&e.note?{note:e.note}:{}),...(wu?{wu:true}:{}),src:'c'});
 return inboxSave('dj-workout-log',wlog,{workout:true})}
function inboxWorkoutUpdate(e){ // correct an existing logged set in place, by entry id (weight/reps/unit/ld/note/plates; v152 wu)
 if(typeof e.target!='string')return inRejected('no target');
 const wlog=inboxList('dj-workout-log');if(!wlog)return inRetry('workout log unreadable');
 const tgt=wlog.find(x=>x&&x.id===e.target);
 if(!tgt){console.error('workout-update target not found yet — will retry next sync: '+e.target);return inRetry('target not here yet')} // the set may arrive in a later sync
 // v152: wu true = make it a warm-up, false / null = a working set again; checked before anything is changed
 if(e.wu!==undefined&&e.wu!==null&&typeof e.wu!='boolean'){console.error('workout-update '+e.id+': wu must be true, false or null — nothing changed');return inRejected('wu')}
 if(e.wu===true&&Array.isArray(tgt.drops)&&tgt.drops.length){console.error('workout-update '+e.id+': '+e.target+' has drop sets, and a warm-up never has drops — nothing changed (delete its drops on the phone first)');return inRejected('wu on drops')}
 if(e.wu===true)tgt.wu=true; else if(e.wu===false||e.wu===null)delete tgt.wu;
 if(typeof e.exercise=='string')tgt.exercise=e.exercise;
 if(typeof e.weight=='number'&&isFinite(e.weight))tgt.weight=e.weight; else if(e.weight===null)tgt.weight=null;
 if(typeof e.reps=='number'&&isFinite(e.reps))tgt.reps=e.reps; else if(e.reps===null)tgt.reps=null;
 if(typeof e.sec=='number'&&isFinite(e.sec)&&e.sec>0)tgt.sec=e.sec; else if(e.sec===null)delete tgt.sec;
 if(typeof e.unit=='string')tgt.unit=e.unit;
 if(typeof e.ld=='string')tgt.ld=e.ld;
 if(typeof e.note=='string')tgt.note=e.note;
 if(validPlates(e.plates))tgt.plates={base:e.plates.base,side:e.plates.side};
 return inboxSave('dj-workout-log',wlog,{workout:true})}
function inboxWorkoutDrops(e){ // v136: add drop sets to an existing logged set, by entry id (appended to any it has)
 const d=validDrops(e.drops);
 if(typeof e.target!='string'||!d){console.error('workout-drops malformed, ignored: '+e.id);return inRejected('malformed')}
 const wlog=inboxList('dj-workout-log');if(!wlog)return inRetry('workout log unreadable');
 const tgt=wlog.find(x=>x&&x.id===e.target);
 if(!tgt){console.error('workout-drops target not found yet — will retry next sync: '+e.target);return inRetry('target not here yet')} // the set may arrive in a later sync
 if(!canDrop(tgt)){console.error('workout-drops '+e.id+': '+e.target+' is a '+(isWorkSet(tgt)?'timed':'warm-up')+' set — drops ignored');return inRejected('cannot drop')}
 if(Array.isArray(tgt.dropsFrom)&&tgt.dropsFrom.includes(e.id))return inNoop('drops already added'); // v157: never doubled
 // a set from before v157 has no dropsFrom: the entry whose drops already end its list is the one that put them there
 const have=Array.isArray(tgt.drops)?tgt.drops:[],tail=have.slice(have.length-d.length);
 if(!Array.isArray(tgt.dropsFrom)&&have.length>=d.length&&tail.every((x,i)=>x&&x.weight===d[i].weight&&x.reps===d[i].reps))return inNoop('drops already there (before v157)');
 tgt.drops=[...(tgt.drops||[]),...d];
 tgt.dropsFrom=[...(Array.isArray(tgt.dropsFrom)?tgt.dropsFrom:[]),e.id];
 return inboxSave('dj-workout-log',wlog,{workout:true})}
function inboxSwap(e){ // v137: swap an exercise on that date, as the card's ⇄ does: {slot, from, to, sess?}
 if(typeof e.slot!='string'||!SWAP_SLOT_RX.test(e.slot)||typeof e.from!='string'||typeof e.to!='string'||!exLibrary().has(e.to)||e.from===e.to){console.error('swap malformed or "'+e.to+'" not in the program, ignored: '+e.id);return inRejected('malformed')}
 const arr=inboxList(swapKey(e.date));if(!arr)return inRetry('swaps unreadable');
 if(arr.some(x=>x&&(x.srcId===e.id||(x.slot===e.slot&&x.from===e.from&&x.to===e.to))))return inNoop('already swapped'); // v157
 arr.push({slot:e.slot,from:e.from,to:e.to,sess:typeof e.sess=='string'?e.sess:null,at:new Date().toISOString(),src:'c',srcId:e.id});
 return inboxSave(swapKey(e.date),arr,{workout:true,swap:e.date===workoutDayKey()})}
function inboxCardio(e){ // stairmaster/sauna minutes reported by Claude
 if(typeof e.activity!='string'||typeof e.min!='number'||!isFinite(e.min))return inRejected('malformed');
 const clog=inboxList('dj-cardio-log');if(!clog)return inRetry('cardio log unreadable');
 if(clog.some(x=>x&&x.id===e.id))return inNoop('already logged');
 clog.push({id:e.id,date:e.date,activity:e.activity,min:e.min});
 return inboxSave('dj-cardio-log',clog,{cardio:true})}
function inboxWeigh(e){ // Sunday fasted weigh-in reported by Claude (bodyweight log has no other Claude->phone path)
 const bad=validWeighIn(e.date,e.w);if(bad.length){console.error('shared-log: weigh '+e.id+' refused: '+bad.join('; '));return inRejected(bad.join('; '))}
 const blog=inboxList('dj-bw-log');if(!blog)return inRetry('weigh-ins unreadable');
 if(blog.some(x=>x&&x.d===e.date))return inSuperseded('a weigh-in for that day exists'); // one per day — a manual entry is never doubled
 blog.push({d:e.date,w:e.w});blog.sort((a,b)=>b.d.localeCompare(a.d));
 return inboxSave('dj-bw-log',blog,{bw:true})}
function inboxFoodMove(e){ // v118: re-date a meal logged under the wrong food day. e.date = destination, e.from = where it sits now; the entry moves whole (id, photo, macros, pending). v151: moveFoodEntry (app/food.js) does it; the meal keeps moved {from, why?} for its row
 if(typeof e.target!='string'||typeof e.from!='string'||!DATE_RX.test(e.from)||e.from===e.date){console.error('food-move malformed, ignored: '+e.id);return inRejected('malformed')}
 if(!inboxList('dj-foodlog-'+e.from)||!inboxList('dj-foodlog-'+e.date))return inRetry('food day unreadable');
 const r=moveFoodEntry(e.target,e.from,e.date,{why:e.why});
 if(r==='missing'){
  if(findFoodEntry(e.target)){console.warn('food-move '+e.id+' superseded: '+e.target+' is no longer on '+e.from+' (re-dated on the phone, which wins)');return inSuperseded('re-dated on the phone')}
  console.error('food-move target not found yet — will retry next sync: '+e.target);return inRetry('target not here yet')} // the meal may arrive in a later sync
 if(r==='queued'){console.warn('food-move waits for the photo upload: '+e.target);return inRetry('photo queued')} // the queued photo is filed under the old date until /upload-food succeeds
 if(r==='full')return inRetry('store full'); // lsSet showed the banner: retried on the next sync
 return inApplied({today:r==='moved'&&(e.from==todayKey()||e.date==todayKey())})} // 'moved', or 'there': already at the destination — idempotent
function inboxFoodUpdate(e){ // patch an existing meal in place (macros/photo), no duplicate row
 if(typeof e.target!='string')return inRejected('no target');
 let fk='dj-foodlog-'+e.date,flog=inboxList(fk);if(!flog)return inRetry('food day unreadable');
 let idx=flog.findIndex(x=>x&&x.id===e.target);
 if(idx<0){const loc=findFoodEntry(e.target); // v138: a meal re-dated by food-move after the count was written
  if(loc){fk=loc.key;flog=loc.log;idx=loc.idx}}
 if(idx<0){console.error('food-update target not found yet — will retry next sync: '+e.target);return inRetry('target not here yet')} // the target meal may arrive in a later sync
 const tgt=flog[idx];
 if(e.ifPending===true&&!tgt.pending)return inSuperseded('counted on the phone'); // v177: the meal count's numbers never overwrite a meal DJ counted himself
 if(typeof e.n=='string')tgt.n=e.n;
 [...MACROS,...NUTRIENTS.map(n=>n.k)].forEach(k=>{if(typeof e[k]=='number'&&isFinite(e[k]))tgt[k]=e[k]});
 if(typeof e.photo=='string'&&/^food-photos\/[A-Za-z0-9._-]+$/.test(e.photo))tgt.photo=e.photo;
 if(typeof e.dateNote=='string'&&e.dateNote)tgt.dateNote=e.dateNote.slice(0,200); // v151: the PC refused a day the description stated (the row says why)
 if(MACROS.every(k=>typeof e[k]=='number'&&isFinite(e[k]))){delete tgt.pending;tgt.countedBy='claude'} // v145: who gave the final numbers (draft-vs-final line) // v116: a full estimate counts the meal; a name/photo-only update leaves it pending
 return inboxSave(fk,flog,{today:e.date==todayKey()||fk==='dj-foodlog-'+todayKey()})}
/* v177 correction types. Each patches or deletes ONE record by `target`. An optional `expect` {field: value} must
   match the record as it is now (the PC saw that version), else the entry is rejected and the record left alone: an
   edit made on the phone since is never overwritten. A delete whose target is already gone counts as done. */
function expectMismatch(cur,exp){if(exp==null)return null;if(!isPlainObj(exp))return 'expect must be an object';
 for(const k of Object.keys(exp))if(JSON.stringify(cur==null?undefined:cur[k])!==JSON.stringify(exp[k]))return 'expect: '+k+' is '+JSON.stringify(cur&&cur[k])+', not '+JSON.stringify(exp[k]);
 return null}
function inboxRefuse(e,why){console.error('shared-log: '+e.type+' '+e.id+' refused: '+why);return inRejected(why)}
function inboxWorkoutDelete(e){
 if(typeof e.target!='string')return inRejected('no target');
 const wlog=inboxList('dj-workout-log');if(!wlog)return inRetry('workout log unreadable');
 const i=wlog.findIndex(x=>x&&x.id===e.target);if(i<0)return inNoop('already gone');
 const mm=expectMismatch(wlog[i],e.expect);if(mm)return inboxRefuse(e,mm);
 wlog.splice(i,1);const r=inboxSave('dj-workout-log',wlog,{workout:true});if(r.r==='applied')writeWorkoutCtx();return r}
function inboxFoodDelete(e){
 if(typeof e.target!='string')return inRejected('no target');
 const loc=findFoodEntry(e.target);if(!loc)return inNoop('already gone');
 const mm=expectMismatch(loc.log[loc.idx],e.expect);if(mm)return inboxRefuse(e,mm);
 const gone=loc.log.splice(loc.idx,1)[0];
 const r=inboxSave(loc.key,loc.log,{today:loc.date===todayKey()});if(r.r==='applied'&&gone.photoQueued)photoQueueDel(gone.id);return r}
function inboxWeighUpdate(e){ // target = the weigh-in's day (weigh-ins are one per day, keyed by it)
 const blog=inboxList('dj-bw-log');if(!blog)return inRetry('weigh-ins unreadable');
 const cur=blog.find(x=>x&&x.d===e.target);if(!cur)return inRetry('no weigh-in on '+e.target+' yet');
 const mm=expectMismatch(cur,e.expect);if(mm)return inboxRefuse(e,mm);
 const bad=validWeighIn(e.target,e.w);if(bad.length)return inboxRefuse(e,bad.join('; '));
 if(cur.w===e.w)return inNoop('nothing new');
 cur.w=e.w;return inboxSave('dj-bw-log',blog,{bw:true})}
function inboxCardioPatch(e,del){
 if(typeof e.target!='string')return inRejected('no target');
 const clog=inboxList('dj-cardio-log');if(!clog)return inRetry('cardio log unreadable');
 const i=clog.findIndex(x=>x&&x.id===e.target);
 if(i<0)return del?inNoop('already gone'):inRetry('target not here yet');
 const mm=expectMismatch(clog[i],e.expect);if(mm)return inboxRefuse(e,mm);
 if(del)clog.splice(i,1);
 else{if(e.activity!==undefined&&!(typeof e.activity=='string'&&e.activity))return inboxRefuse(e,'activity must be text');
  if(e.min!==undefined&&!(typeof e.min=='number'&&isFinite(e.min)&&e.min>0))return inboxRefuse(e,'min must be a positive number');
  if(e.activity!==undefined)clog[i].activity=e.activity;if(e.min!==undefined)clog[i].min=e.min}
 return inboxSave('dj-cardio-log',clog,{cardio:true})}
/* exercise-update {target: a name, renameTo?, ld?, region?, regions?, rx?, std?, form3d?, expect?}: ld / region / regions / rx change
   one of DJ's custom exercises (updateUserExercise); renameTo renames it, or moves sets logged under a name the
   library never had onto a library name (renameExercise). expect may name {rows: the sets under target, ld, region}. */
function inboxExerciseUpdate(e){
 if(typeof e.target!='string'||!e.target)return inRejected('no target');
 const wlog=inboxList('dj-workout-log');if(!wlog)return inRetry('workout log unreadable');
 const u=userEx(e.target),rows=wlog.filter(x=>x&&x.exercise===e.target).length;
 const fields=['ld','region','regions','rx','std','form3d'].filter(k=>e[k]!==undefined); // v196: + std (a strength class; null clears it); v203: + form3d (a catalogue id; null clears it)
 if(!fields.length&&e.renameTo===undefined)return inRejected('nothing to change');
 if(!u&&!rows)return inNoop('already gone'); // nothing under that name: renamed or never logged
 const mm=expectMismatch({rows,...(u?{ld:u.ld,region:u.region}:{})},e.expect);if(mm)return inboxRefuse(e,mm);
 if(fields.length){if(!u)return inboxRefuse(e,'"'+e.target+'" is not one of your exercises: only those change ld / region / regions / rx / std / form3d');
  const why=updateUserExercise(e.target,{ld:e.ld!==undefined?e.ld:u.ld,region:e.region!==undefined?e.region:u.region,
   regions:e.regions!==undefined?e.regions:u.regions,rx:e.rx!==undefined?e.rx:u.rx,std:e.std!==undefined?e.std:u.std,form3d:e.form3d!==undefined?e.form3d:u.form3d});
  if(why)return /storage full/.test(why)?inRetry(why):inboxRefuse(e,why)}
 if(e.renameTo!==undefined){const r=renameExercise(e.target,e.renameTo);
  if(r.why)return inboxRefuse(e,r.why);
  if(r.failed)return inRetry('not every record saved (storage full): the rest is renamed next sync')}
 return inApplied({workout:true})}
function inboxWorkoutSummary(e){ // v144: the PC's post-workout summary (workout-summary.py) → dj-workout-summaries
 const why=summaryProblem(e);
 if(why){console.error('shared-log: workout-summary '+e.id+' malformed ('+why+') — ignored');return inRejected('malformed')}
 return storeWorkoutSummary(e)?inApplied({summary:true}):inRetry('store full')} // one per id: a replay rewrites the same summary
function inboxMeal(e){ // a counted meal (no type)
 if(typeof e.n!='string'||![e.kcal,e.p,e.c,e.f].every(n=>typeof n=='number'&&isFinite(n)))return inRetry('not a meal'); // as before v157: left unrecorded
 if(findFoodEntry(e.id))return inNoop('already logged'); // v157: by id across every food day (it may have been re-dated)
 const key='dj-foodlog-'+e.date,log=inboxList(key);if(!log)return inRetry('food day unreadable');
 const fentry={id:e.id,n:e.n,kcal:e.kcal,p:e.p,c:e.c,f:e.f,...(typeof e.photo=='string'&&/^food-photos\/[A-Za-z0-9._-]+$/.test(e.photo)?{photo:e.photo}:{}),src:'c'};
 NUTRIENTS.map(n=>n.k).forEach(k=>{if(typeof e[k]=='number'&&isFinite(e[k]))fentry[k]=e[k]});
 log.push(fentry);
 return inboxSave(key,log,{today:e.date==todayKey()})}

/* v146: one custom-session entry {id, date, name?, mode?, exercises:[{n, ld?, region?, regions?, rx?}]} → dj-custom-<date>, plus
   dj-user-exercises for an exercise it defines (a name the library lacks, with ld + region: validUserExercise), plus
   the session pick in replace mode (setCustomMode keeps `was`). Everything is validated before anything is written. An
   existing record for the date is merged: its exercises stay first and new names are appended; name and mode replace
   its own when given (so a replay changes nothing). v157: -> an inbox result (rejected = malformed, console error,
   nothing written; retry = a write failed: the next pass finishes it). */
function importCustomSession(e){
 const bad=why=>{console.error('shared-log: custom-session '+e.id+' ignored: '+why);return inRejected(why)};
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
 if(!saveUserExercises(newEx)||!saveCustom(e.date,rec)||!setCustomMode(e.date,mode))return inRetry('store full');
 return inApplied({workout:true,swap:e.date===workoutDayKey()})}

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
   validated before anything is written. v157: -> an inbox result: rejected = malformed (console error, nothing written),
   noop = nothing new (already applied), retry = a write failed. */
function importDayEdit(e){
 const bad=why=>{console.error('shared-log: day-edit '+e.id+' ignored: '+why);return inRejected(why)};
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
  rm.push({slot,n:x.n,sess:sessOf(D),at,src:'c'})}
 if(add.length===rec.add.length&&rm.length===rec.rm.length)return inNoop('nothing new'); // already applied
 const r={...rec,add,rm},why=validDayEdit(r);if(why)return bad(why);
 if(!saveUserExercises(def.newEx)||!saveDayEdit(e.date,r))return inRetry('store full');
 return inApplied({workout:true,swap:e.date===workoutDayKey()})}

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
 for(const k of keysWithPrefix(LS_NS))ls[k]=localStorage.getItem(k);
 return {v:PUSH_PAYLOAD_V,pushedAt:new Date().toISOString(),seq:pushSeq+1,...(device?{device}:{}),day,sec,phase:progPhase,done:{...done},ls}} // v163: `phase` is always the programme's phase // v3 (v156): + device; v2 (v122) dropped `tueMode`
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
 const id=localStorage.getItem(DEVICE_ID_KEY),code=restoreCode(id); // v159: no stored id = nothing to restore to
 if(code)appBanner('foreign-device',FOREIGN_DEVICE_MSG+' Restore code: '+code,'error',{label:'Restore from PC',run:()=>requestRestore()});
 else appBanner('foreign-device',FOREIGN_DEVICE_MSG,'error')}
/* v159: restore this install from the PC's copy. The owner reads the code off the banner and runs, on the PC,
   `python tools/device-pin.py --grant-restore <code>`; "Restore from PC" then POSTs /restore, which serves the
   mirror's keys once to this install. They replace this browser's dj- keys (its own dj-device-id stays), dj-push-seq
   becomes the mirror's seq LAST (a restore that stopped half way can never confirm itself), and the page reloads;
   its next push (seq + 1) is the restored store, which moves the PC's pin here. A server older than v159 answers
   404: the banner says so and nothing changes. */
function restoreCode(id){return typeof id=='string'&&DEVICE_ID_RX.test(id)&&/^[0-9a-z]{6}$/i.test(id.slice(-6))?id.slice(-6).toUpperCase():null}
const RESTORE_MSGS={
 unsupported:'The PC\'s server cannot restore yet (it needs a restart after the update). Nothing changed.',
 refused:'The PC has not allowed this yet. On the PC run: python tools/device-pin.py --grant-restore CODE — then tap Restore again.',
 offline:'Could not reach the PC. Nothing changed.',
 bad:'The PC sent something that is not a restore. Nothing changed.',
 full:'This browser\'s storage is full: the restore did not finish. Free space, then ask the PC for a new grant.',
 error:'The PC could not serve the restore (see serve-error.log). Nothing changed.'};
function requestRestore(){
 const id=localStorage.getItem(DEVICE_ID_KEY),code=restoreCode(id);
 if(!code)return Promise.resolve('no-id');
 if(!confirm('Replace everything in this browser with the PC\'s copy of the paired phone\'s data?'))return Promise.resolve('cancelled');
 return fetch('restore',{method:'POST',headers:{'Content-Type':'application/json',...CLIENT_HEADERS},body:JSON.stringify({device:id})})
  .then(r=>{
   if(r.status===404)return 'unsupported';
   if(r.status===403)return 'refused';
   if(!r.ok)return 'error';
   return r.json().then(applyRestore,()=>'bad')},()=>'offline')
  .then(res=>{
   if(res==='restored'){location.reload();return res}
   console.error('restore: '+res);
   appBanner('restore',RESTORE_MSGS[res].replace('CODE',code),'warn');return res})}
/* Apply a /restore answer {ls:{key: string}, seq}. -> 'restored' | 'bad' | 'full'. */
function applyRestore(d){
 if(!d||typeof d!='object'||!d.ls||typeof d.ls!='object'||!Number.isInteger(d.seq)||d.seq<0)return 'bad';
 const keys=Object.keys(d.ls).filter(k=>k.startsWith('dj-')&&k!==DEVICE_ID_KEY&&k!=='dj-push-seq');
 if(!keys.every(k=>typeof d.ls[k]=='string'))return 'bad';
 liftQuarantines(); // v174: every key is replaced below
 keysWithPrefix(LS_NS).filter(k=>k!==DEVICE_ID_KEY&&!(k in d.ls)).forEach(k=>{_lsMemo.delete(k);localStorage.removeItem(k)});
 for(const k of keys)if(!lsSet(k,d.ls[k]))return 'full';
 if(!lsSet('dj-push-seq',String(d.seq)))return 'full';
 pushSeq=d.seq;return 'restored'}
function pushDeviceLogs(retried){ // resolves true/false (v116: Count now must know the PC really has the latest log)
 if(!serverHas('push')||pushBlocked)return Promise.resolve(false);
 clearTimeout(pushTO);pushTO=null;
 const body=JSON.stringify(gatherDeviceLogs());pushBytes=utf8Bytes(body); // v190: the strip warns as it nears PUSH_MAX_BYTES
 return fetch('push-logs',{method:'POST',headers:{'Content-Type':'application/json',...CLIENT_HEADERS},body})
  .then(r=>{
   if(r.status===409)return r.json().then(d=>{
    if(d&&d.state==='foreign-device'){blockPush();return false}
    if(retried||!(d&&d.state==='stale-seq'&&Number.isInteger(d.seq)&&d.seq>=0))return pushFailed(409);
    pushSeq=Math.max(d.seq,pushSeq);lsSet('dj-push-seq',String(pushSeq));
    return pushDeviceLogs(true)},()=>pushFailed(409));
   if(!r.ok)return pushFailed(r.status);pushSeq++;lsSet('dj-push-seq',String(pushSeq));
   if(localStorage.getItem(PUSH_FAIL_KEY)!==null)localStorage.removeItem(PUSH_FAIL_KEY);
   lsSet('dj-push-last',new Date().toISOString());renderSyncStatus();return true}) // freshness monitor for the phone→PC half
  .catch(()=>pushFailed(0))}
/* v190: a failed push is recorded (PUSH_FAIL_KEY) so the strip can say why the PC is behind; resolves false. */
let pushBytes=null; // the last push body's size in bytes (null until this session pushes)
function pushFailed(status){lsSet(PUSH_FAIL_KEY,JSON.stringify({at:new Date().toISOString(),status}));renderSyncStatus();return false}
function loadPushFail(){const s=readCache(PUSH_FAIL_KEY);return isPlainObj(s)&&Number.isInteger(s.status)?s:null}
function schedulePush(){if(pushBlocked)return;clearTimeout(pushTO);pushTO=setTimeout(()=>pushDeviceLogs(),4000)}
/* The whole sync, one half after the other: Claude's inbox in, queued meal + car photos up, then the snapshot out (so the
   PC sees the uploaded photos' paths). The foreground sync and Settings' "Sync now" (v213) both run it. -> {ok: the PC
   has this phone's data, photos: meal and car photos still queued}. */
function syncPhone(){return syncSharedLog().then(()=>flushPhotoQueue()).then(q=>pushDeviceLogs().then(ok=>({ok,photos:q.remaining+q.carRemaining})))}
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

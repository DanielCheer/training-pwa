/* Engine configuration — constants the app logic reads (load types, sections, nutrients, sync
   timings, inbox contract). Not personal: shared by every profile. Loaded first, before data/*.js. */
/* ── Set-logging load types ─────────────────────────────────────────────────
   Every exercise is classified by HOW it's loaded so the log form captures the
   RIGHT number at entry: a barbell TOTAL vs plates-per-side (×2), a dumbbell
   per-hand, a box height in inches, or bodyweight = reps only. Fixes the class
   of error from Fri 07-24 (box jump logged in lbs, hack squat logged per-side).
   Tags are keyed by exercise NAME — stable across the Monday rotation,
   overrides and gym sessions, unlike slot ids. A name absent from LD_BY_NAME falls
   back to today's plain "weight (lb)" input (safety net, nothing breaks). */
/* v142: `pick` = the label in the custom-exercise form's load-type list (checked in sanityCheck). */
const LOAD_TYPES={
 bar:  {pick:'Barbell', lbl:"bar",       base:45, dbl:true,  plates:true},
 trap: {pick:'Trap bar', lbl:"trap bar",  base:45, dbl:true,  plates:true},
 ez:   {pick:'EZ bar', lbl:"EZ bar",    base:25, dbl:true,  plates:true, entry:'total'}, // v135: typed total by default (DJ: "let me set the weight bro not plates")
 sled: {pick:'Plate machine / sled', lbl:"sled",      base:0,  dbl:true,  plates:true},   // plate machine, plates per side, base set per-machine
 belt: {pick:'Belt / lever machine', lbl:"belt/lever",base:0,  dbl:true,  plates:true},   // DJ's hip-thrust machine loads plates on BOTH sides → ×2 (confirmed by his notes, Fri + Sun 2026-07-26). Base editable per-machine.
 db:   {pick:'Dumbbells (per hand)', ph:"per hand (lb)",  unit:"lb", perHand:true},
 stack:{pick:'Cable / stack machine', ph:"stack (lb)",     unit:"lb"},
 held: {pick:'Held implement (KB, plate)', ph:"implement (lb)", unit:"lb"},
 box:  {pick:'Box (height)', ph:"box height (in)",unit:"in"},
 bw:   {pick:'Bodyweight', optionalLoad:true},  // reps-only; "+ add load" reveals an optional lb input (weighted pull-up, jump squat P2+)
 /* Timed holds (v127): `effort:'sec'` logs each set as SECONDS (`sec`, reps null) and the target says
    "beat N s" — a hold never earns the reps-based "+weight". Load axis = the base type's. */
 hold:  {pick:'Timed hold (bodyweight)', optionalLoad:true, effort:'sec'},                      // plank, wall sit, Spanish squat: bodyweight hold, optional signed load
 dbhold:{pick:'Timed hold (dumbbells)', ph:"per hand (lb)", unit:"lb", perHand:true, effort:'sec'} // loaded hold, weight per hand (KB split-squat iso)
};
/* How a plate type's weight is entered (v135). Both store the TOTAL in `weight`; 'plates' also stores the
   stack. A plate type's `entry` is its default; each exercise then remembers the mode last used
   (loadModeFor, app/schedule.js). Validated in sanityCheck. */
const LOAD_ENTRY_MODES=['plates','total'];
const PLATE_SIZES=[45,25,10,5,2.5];

/* Canonical section list — order = tab order = first-non-empty default. chkOnly sections
   render as simple check rows (no rx/log). Every section-keyed lookup (tabs, colors, content
   dispatch, exlog-key regex) derives from this — one place to add/rename/reorder a section.
   v146: the `custom` section is never in the program: it holds the date's custom workout (dj-custom-<date>,
   app/schedule.js), so it sits before cardio, which must stay last (the empty-day fallback picks the last section). */
const SECTIONS=[
 {k:"warm", lbl:"Warmup",   col:"var(--ye)"},
 {k:"power",lbl:"⚡ Power", col:"var(--or)"},
 {k:"main", lbl:"Main",     col:"var(--cy)"},
 {k:"core", lbl:"Core/Hip", col:"var(--gr)"},
 {k:"prep", lbl:"🦶 Prep",  col:"var(--pu)"},
 {k:"str",  lbl:"Stretch",  col:"var(--pu)", chkOnly:true, vsuffix:" stretch", notes:true},
 {k:"cust", lbl:"Custom",   col:"var(--cy)", custom:true},
 {k:"cardio",lbl:"🧖 Cardio",col:"var(--or)", special:"cardio", always:true} // not a per-day exercise list — its own tab after Stretch; renderContent drops the Cardio & Sauna logger here. `always` keeps the tab present on every day (segrow filter would otherwise drop a 0-length section).
];
/* v146 custom workout: the reserved session pick that means "the custom workout replaces today's program"
   (dj-session-<date> = this id; no program session may use it), and the most exercises one can hold. */
const CUSTOM_SESSION_ID='custom',CUSTOM_MAX_EX=30;
/* v147 day edits (dj-dayedit-<date>, app/schedule.js): the most exercises one day can gain, and the most removals it
   can hold. The editable sections are derived there (EDIT_SECS: not chkOnly, not special, not custom). */
const DAY_EDIT_MAX_ADD=CUSTOM_MAX_EX,DAY_EDIT_MAX_RM=60;

/* Fail-loud config guards — if PHW/PHASES fall out of sync, or an exercise's rx array doesn't
   carry either 1 entry (phase-agnostic) or one-per-phase, show a red banner + console.error
   instead of silently rendering a wrong (week-1) prescription. The app still renders. */
function cfgFail(msg){
 console.error('CONFIG ERROR: '+msg);
 try{const b=document.createElement('div');
  b.style.cssText='position:fixed;top:0;left:0;right:0;z-index:999;background:var(--alert);color:var(--on-strong);font:700 12px/1.5 -apple-system,sans-serif;padding:9px 14px;text-align:center';
  b.textContent='⚠ CONFIG ERROR: '+msg;document.body.appendChild(b)}catch(e){}
}

/* Persistent in-app banners (stacked at the top, one per id; showing an id again updates it). tone
   'error' stays until reload; 'warn' has a dismiss button. */
function appBanner(id,msg,tone,action){ // v159: action = {label, run} adds one button (the refused-device banner's Restore)
 try{let box=document.getElementById('banners');
  if(!box){box=document.createElement('div');box.id='banners';box.className='banners';document.body.appendChild(box)}
  let b=document.getElementById('banner-'+id);
  if(!b){b=document.createElement('div');b.id='banner-'+id;b.setAttribute('role','alert');box.appendChild(b)}
  b.className='banner '+(tone==='warn'?'warn':'error');b.textContent=msg;
  if(action){const a=document.createElement('button');a.type='button';a.className='banner-act';a.textContent=action.label;
   a.onclick=action.run;b.appendChild(a)}
  if(tone==='warn'){const x=document.createElement('button');x.type='button';x.textContent='✕';x.setAttribute('aria-label','Dismiss');
   x.onclick=()=>b.remove();b.appendChild(x)}
 }catch(e){console.error('banner '+id+': '+msg)}}

/* Parsed-read memo for the big logs (loadWorkoutLog, loadFoodLog, foodLogFor). One render pass parsed
   the same JSON dozens of times (every exercise card's target and last-session line re-read the whole
   workout log). A cached parse is reused only while the stored string is unchanged, so a write from
   anywhere (another tab, the inbox, a test) is never masked; lsSet() drops the key's entry before it
   writes, so a caller that mutated the array and then failed to save can't leave that copy behind;
   and the memo empties when the current task ends, so it lives for one render, not the session.
   Callers own the returned array until their write: mutate it only to save it. */
const _lsMemo=new Map();let _lsMemoSweep=false;
function lsJSON(k){
 const raw=localStorage.getItem(k),m=_lsMemo.get(k);
 if(m&&m.raw===raw)return m.val;
 let val;try{val=JSON.parse(raw||'[]')}catch(e){val=[]}
 _lsMemo.set(k,{raw,val});
 if(!_lsMemoSweep){_lsMemoSweep=true;Promise.resolve().then(()=>{_lsMemo.clear();_lsMemoSweep=false})}
 return val}

/* Every app write to localStorage goes through lsSet(). A full store throws QuotaExceededError out of
   the middle of a save, so a logged set or meal silently never persisted (and the code after the
   write never ran). lsSet catches exactly that error, shows a persistent banner naming what was lost
   and returns false; any other error still throws. */
function isQuotaError(e){return !!e&&(e.name==='QuotaExceededError'||e.name==='NS_ERROR_DOM_QUOTA_REACHED'||e.code===22||e.code===1014)}
function lsSet(k,v){
 _lsMemo.delete(k); // write-through: the next read re-parses what was actually stored
 try{localStorage.setItem(k,v);return true}
 catch(e){if(!isQuotaError(e))throw e;
  console.error('localStorage is full: '+k+' was not saved');
  appBanner('quota','⚠ Storage for the app is full on this phone, so the last change ('+k+') was NOT saved. Export your workout and meal logs, then clear old data.','error');
  return false}}

/* Fallback diagram key by exercise name (diaFor) — an explicit `d:` on the exercise always wins. */
const DIA_HINTS=[[/kb conditioning complex/i,"kbcx"],[/tibialis/i,"tibraise"],[/ankle dorsiflexion/i,"wallankle"],[/bulletproof knee/i,"kneeiso"],[/cat-?cow/i,"catcow"],[/child'?s pose/i,"childp"],[/wall ankle/i,"wallankle"],[/standing quad|quad stretch/i,"quadstr"],[/hamstring/i,"hamstr"],[/thoracic/i,"thoracic"],[/figure-?4/i,"pigeon"],[/world'?s greatest/i,"kneel"],[/wall slide|arm circle/i,"pullapart"],[/suicide|volleyball|basketball|pickleball|jump rope|\bbike\b|\brow\b/i,"run"]];

/* History-driven targets (targetLine): reps at the logged weight that earn the next increment. */
const REP_CAP=7;                       // reps at a given load that earn the bump (DJ's rule: get 7 → go up)

/* Correction backstop: a set note that reads like a units correction gets surfaced (correctionNotes). */
const CORRECTION_RX=/each side|per side|(^|[^\dx×])[x×]2(?=$|[^\d])|not lbs?|\binch(es)?\b|miscalc/i; // boundaries so "3x20" / "pinching" don't false-flag

const FOOD_DAY_ROLL_HOUR=4; // v116: the FOOD day rolls at 4 AM local — a meal eaten after midnight counts toward the previous day (DJ's rule). todayKey() is the food day; the workout side keeps localDayKey() (midnight). autofill's nightly run is scheduled just after this hour.
if(!(Number.isInteger(FOOD_DAY_ROLL_HOUR)&&FOOD_DAY_ROLL_HOUR>=0&&FOOD_DAY_ROLL_HOUR<24))cfgFail('FOOD_DAY_ROLL_HOUR must be an integer 0–23');
/* v151: how many food days back a meal can be dated — the Log a Meal day picker (today + this many earlier days), the
   row re-date, and the PC's stated-day move (food_common.load_food_backdate_days reads this line). Since v158 the
   inbox prunes only entries the phone acknowledged, so a backdated count is never pruned before the phone merges it. */
const FOOD_BACKDATE_DAYS=7;
if(!(Number.isInteger(FOOD_BACKDATE_DAYS)&&FOOD_BACKDATE_DAYS>=1))cfgFail('FOOD_BACKDATE_DAYS must be a whole number >= 1');

/* Optional quality nutrients — Claude-estimated ONLY (DJ never enters these); pre-filled on
   FOODS staples, filled on logged meals via chat + the autofill task. Each line is independently
   removable. ti = its slot index in a FOODS tuple. kind: 'ceil' = target is a max, 'floor' = min. */
const NUTRIENTS=[
 {k:'sugar',label:'Sugar',  ti:5,tgt:[0,100], kind:'ceil', col:'var(--pk)'},
 {k:'fiber',label:'Fiber',  ti:6,tgt:[35,45], kind:'floor',col:'var(--lm)'},
 {k:'satf', label:'Sat fat',ti:7,tgt:[0,31],  kind:'ceil', col:'var(--am)'}
];

/* Freshness monitors for the phone→PC push and the PC auto-fill run (status strip on the Meals tab). */
const SYNC_STALE_H=24,AUTOFILL_STALE_H=36,AUTOFILL_OK=['filled','empty','already-filled','nothing-ready','running'];
/* v138: after a meal is added, the app polls autofill-state.json every FILL_POLL_S for up to FILL_POLL_MAX_S
   and pulls Claude's count in as soon as it lands (awaitFill, app/food.js). */
const FILL_POLL_S=5,FILL_POLL_MAX_S=180;

/* Local-model draft polling (awaitDrafts) and its overdue threshold. */
/* v145: how many past meals need both a local estimate and a final count before the app shows the local model's
   usual error ("local estimates usually run ~X% low over N meals"). Display only: it never adjusts a number. */
const DRAFT_BIAS_MIN_N=5;
const DRAFT_POLL_S=3,DRAFT_POLL_MAX_S=600,DRAFT_OVERDUE_MIN=5,DRAFT_OK=['drafted','running','empty','nothing-ready','nothing-usable'];
/* v132: draft-food.py's GPU skips (transient: it retries, then the next push does) and the guard's holds,
   in words for the meal row. A held draft keeps its number but is not counted. */
const DRAFT_GPU_BUSY=['gpu-busy','gpu-partial'];
const DRAFT_SKIP_TXT={'gpu-busy':'PC GPU busy — retrying','gpu-partial':'PC GPU busy — retrying'};
const DRAFT_HOLD_TXT={'placeholder':'unsure','off-history':'unsure'};
/* v132: a meal is pushed the moment it is added; a failed push is retried after each of these delays (s). */
const PUSH_RETRY_S=[5,15,45];
/* v156 device pinning: this install's random id (made once, sent as `device` in every push body; serve.py pins the
   PC's mirror to one id, pin_common.py) and the push payload version that carries it. DEVICE_ID_RX is
   pin_common.DEVICE_ID_RX. */
const DEVICE_ID_KEY='dj-device-id',DEVICE_ID_RX=/^[A-Za-z0-9_-]{8,64}$/,PUSH_PAYLOAD_V=3;
/* Shared-log inbox: the dedup key (the ledger of imported ids). The types the app understands are the keys of
   INBOX_HANDLERS (app/sync.js, v157: KNOWN_INBOX_TYPES is derived there, never hand-kept). INBOX_SYNC_KEY holds the
   last inbox fetch's outcome {at, error} for the status strip (not a dj- key: never pushed). */
const IMPORTED_KEY='dj-shared-imported-ids',INBOX_SYNC_KEY='inbox-sync';

/* v144 post-workout summary (workout-summary.py): every list in it has at most `items` entries and every text at
   most `chars` characters. summary_common.py reads these numbers from here (one copy of the rule). The phone
   keeps the newest WORKOUT_SUMMARY_CAP summaries and, after End Workout, polls summary-state.json. */
const SUMMARY_LIMITS={items:4,chars:240};
const WORKOUT_SUMMARY_CAP=30,SUMMARY_POLL_S=10,SUMMARY_POLL_MAX_S=300;

/* v150 car log (app/car.js, car-log.py): after a fill or odometer entry is added or confirmed, the app polls
   car-state.json every CAR_POLL_S for up to CAR_POLL_MAX_S; done and cancelled entries are trimmed to the newest
   CAR_LOG_KEEP. CAR_LIMITS = photos per entry and characters of DJ's note: car_common.py's MAX_PHOTOS / MAX_TEXT
   (tests/test_car.py keeps the two copies equal; the upload route's photo index is one digit). */
const CAR_POLL_S=5,CAR_POLL_MAX_S=180,CAR_LOG_KEEP=20,CAR_LIMITS={photos:10,text:500};
if(!(Number.isInteger(CAR_POLL_S)&&CAR_POLL_S>0&&Number.isInteger(CAR_POLL_MAX_S)&&CAR_POLL_MAX_S>=CAR_POLL_S))cfgFail('CAR_POLL_S / CAR_POLL_MAX_S must be whole seconds, 0 < CAR_POLL_S <= CAR_POLL_MAX_S');
if(!(Number.isInteger(CAR_LOG_KEEP)&&CAR_LOG_KEEP>=1))cfgFail('CAR_LOG_KEEP must be a whole number >= 1');
if(!(Number.isInteger(CAR_LIMITS.photos)&&CAR_LIMITS.photos>=1&&CAR_LIMITS.photos<=10&&Number.isInteger(CAR_LIMITS.text)&&CAR_LIMITS.text>=1))cfgFail('CAR_LIMITS needs photos 1–10 and text >= 1');

/* Sent with every POST to the companion server (serve.py refuses a POST without it, except the
   sendBeacon push, which can't set headers): together with the JSON/image Content-Type it means a page on
   another origin can't make the phone's browser post to the PC. */
const CLIENT_HEADERS={'X-Train-Client':'1'};

/* End Workout keeps at most this many archived set notes on the phone (dj-exlog-archive); trimming warns. */
const NOTES_ARCHIVE_MAX=500;

/* Rest timer length (s). */
const TDUR=90;

/* localStorage namespace. A data contract with the companion server (device-logs.json push,
   food_common.py, the shared-log inbox), so it stays "dj-" for every profile. Existing call sites
   keep their literal keys; new code builds keys from LS_NS. */
const LS_NS='dj-';

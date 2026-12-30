/* Engine configuration — constants the app logic reads (load types, sections, nutrients, sync
   timings, inbox contract). Not personal: shared by every profile. Loaded first, before data/*.js. */
/* v187: SHARED — every constant the PC scripts read as well, in ONE strict-JSON block between the two markers
   (double-quoted keys and strings, no comments, no trailing commas, no expressions). food_common.load_shared() parses
   it with json.loads; each value is bound to its name further down, next to its explanation. A Python copy of any
   value outside this block is pinned to its JS source by tests/test_shared_constants.py. */
const SHARED=/*SHARED-BEGIN*/{
 "LOAD_TYPES":{
  "bar":{"pick":"Barbell","lbl":"bar","base":45,"dbl":true,"plates":true,"wMax":1000,"inc":5},
  "trap":{"pick":"Trap bar","lbl":"trap bar","base":45,"dbl":true,"plates":true,"wMax":1000,"inc":5},
  "ez":{"pick":"EZ bar","lbl":"EZ bar","base":25,"dbl":true,"plates":true,"entry":"total","wMax":500,"inc":5},
  "sled":{"pick":"Plate machine / sled","lbl":"sled","base":0,"dbl":true,"plates":true,"machine":true,"wMax":2000,"inc":5},
  "belt":{"pick":"Belt / lever machine","lbl":"belt/lever","base":0,"dbl":true,"plates":true,"machine":true,"wMax":1500,"inc":5},
  "db":{"pick":"Dumbbells (per hand)","ph":"per hand (lb)","unit":"lb","perHand":true,"wMax":250,"inc":5},
  "stack":{"pick":"Cable / stack machine","ph":"stack (lb)","unit":"lb","wMax":1000,"inc":5},
  "held":{"pick":"Held implement (KB, plate)","ph":"implement (lb)","unit":"lb","wMax":250,"inc":5},
  "box":{"pick":"Box (height)","ph":"box height (in)","unit":"in","wMax":72,"inc":null},
  "bw":{"pick":"Bodyweight","optionalLoad":true,"wMax":300,"inc":5},
  "hold":{"pick":"Timed hold (bodyweight)","optionalLoad":true,"effort":"sec","wMax":300,"inc":null},
  "dbhold":{"pick":"Timed hold (dumbbells)","ph":"per hand (lb)","unit":"lb","perHand":true,"effort":"sec","wMax":250,"inc":null}
 },
 "BW_MAX":1000,
 "PUSH_MAX_BYTES":2097152,
 "SECTIONS":[
  {"k":"warm","lbl":"Warmup","col":"var(--ye)"},
  {"k":"power","lbl":"⚡ Power","col":"var(--or)"},
  {"k":"main","lbl":"Main","col":"var(--accent)"},
  {"k":"core","lbl":"Core/Hip","col":"var(--gr)"},
  {"k":"prep","lbl":"🦶 Prep","col":"var(--pu)","care":true},
  {"k":"str","lbl":"Stretch","col":"var(--pu)","chkOnly":true,"vsuffix":" stretch","notes":true},
  {"k":"cust","lbl":"Custom","col":"var(--accent)","custom":true},
  {"k":"cardio","lbl":"🧖 Cardio","col":"var(--or)","special":"cardio","always":true}
 ],
 "FOOD_DAY_ROLL_HOUR":4,
 "FOOD_BACKDATE_DAYS":7,
 "MACROS":["kcal","p","c","f"],
 "NUTRIENTS":[
  {"k":"sugar","label":"Sugar","ti":5,"tgt":[0,100],"kind":"ceil","col":"var(--pk)"},
  {"k":"fiber","label":"Fiber","ti":6,"tgt":[35,45],"kind":"floor","col":"var(--lm)"},
  {"k":"satf","label":"Sat fat","ti":7,"tgt":[0,31],"kind":"ceil","col":"var(--am)"}
 ],
 "DRAFT_BIAS_MIN_N":5,
 "IMPORTED_KEY":"dj-shared-imported-ids",
 "INBOX_STATUS_KEY":"dj-inbox-status",
 "SUMMARY_LIMITS":{"items":4,"chars":240},
 "FORM3D_ID_PATTERN":"^[a-z0-9]+(?:-[a-z0-9]+)*$",
 "FORM_CHECK":{"keepDays":14,"maxSeconds":120,"sampleFps":30,"maxSide":720,"minVisibility":0.5,"minTrackedFrac":0.6,
  "minTrackedFrames":45,"maxGapS":0.35,"smoothS":0.2,"settleS":0.2,"maxDriftFrac":0.15,"minRepRomDeg":30,"zoneFrac":0.25,"bandFrac":0.05,
  "partialMinFrac":0.5,"maxReps":60,"cueBelow":0.9,"timeoutS":900,"listMax":50,"replayMaxSide":720,"replayCrf":26,"heightCmRange":[120,230],
  "bodyRatios":{"trunk":0.288,"upperArm":0.186,"forearm":0.146},
  "limits":"One phone camera, from the side: keep your whole body in the picture and the phone still, and keep filming a second after the last rep. Machines, plates and other people can hide joints. This measures tempo and range of motion, not injury risk."},
 "FORM_PATTERNS":{
  "curl":{"label":"curl","joint":["shoulder","elbow","wrist"],"lift":"close","view":"side","checks":{"romMinDeg":95,"eccMinS":1.5,"torsoMaxDeg":12,"upperArmMaxDeg":30}},
  "row":{"label":"row","joint":["shoulder","elbow","wrist"],"lift":"close","view":"side","checks":{"romMinDeg":60,"eccMinS":1.5,"torsoMaxDeg":20}},
  "pulldown":{"label":"pulldown","joint":["shoulder","elbow","wrist"],"lift":"close","view":"side","checks":{"romMinDeg":90,"eccMinS":1.5,"torsoMaxDeg":22}}
 },
 "FORM_SCORE":{"romMinDeg":35,"eccMinS":35,"torsoMaxDeg":20,"upperArmMaxDeg":10},
 "FORM_CUES":{"eccMinS":"Lower slower: {got} s down, aim for {want} s","romMinDeg":"Use the full range: {got}° of movement, aim for {want}°",
  "torsoMaxDeg":"Keep your body still: your torso moved {got}°, keep it under {want}°","upperArmMaxDeg":"Pin your elbow: your upper arm moved {got}°, keep it under {want}°",
  "ok":"Every rep met the checklist — no fix needed"}
}/*SHARED-END*/;
/* ── Set-logging load types ─────────────────────────────────────────────────
   Every exercise is classified by HOW it's loaded so the log form captures the
   RIGHT number at entry: a barbell TOTAL vs plates-per-side (×2), a dumbbell
   per-hand, a box height in inches, or bodyweight = reps only. Fixes the class
   of error from Fri 07-24 (box jump logged in lbs, hack squat logged per-side).
   Tags are keyed by exercise NAME — stable across the Monday rotation,
   overrides and gym sessions, unlike slot ids. A name absent from LD_BY_NAME falls
   back to today's plain "weight (lb)" input (safety net, nothing breaks). */
/* v142: `pick` = the label in the custom-exercise form's load-type list (checked in sanityCheck).
   Per type: bar / trap / ez (v135: typed total by default) / sled (plates per side, base set per machine) / belt
   (a plate-loaded lever: plates on both sides, ×2) load plates; db, dbhold are per hand; stack is the pin weight; held is
   one implement; box is a height in inches; bw / hold are bodyweight (optionalLoad: "+ add load" reveals a signed lb
   input, assisted is negative). v127 timed holds: `effort:'sec'` logs each set as seconds and never earns "+weight".
   v193: `machine:true` (sled, belt) = a plate-loaded MACHINE, whose own lever / carriage / sled weight is not obvious the
   way a bar's is: when its starting weight (baseFor: the phone's override, else the program's BASE_BY_NAME, else the
   type's `base`) is above 0, the exercise card says so (machineBaseLine, app/plan.js). Only on a plate type. */
const LOAD_TYPES=SHARED.LOAD_TYPES;
/* v176: wMax = the most a set of that type can weigh, in its unit (a typo guard, far above any real lift: a set
   heavier is refused with a reason, on the card and in the inbox). A signed type (optionalLoad: assisted is negative)
   allows -wMax..wMax, every other type 0..wMax. inbox.py reads them (SHARED). BW_MAX: a weigh-in's upper bound (lb).
   v180: inc = the step a lift of that type goes up by when REP_CAP reps earn it, in the type's unit (decision 12: +5 for
   bars, machines and per-hand dumbbells, as before); null = never auto-ramps (a box height; a timed hold progresses in
   time). TARGETS[name].inc overrides the step for one lift; TARGETS[name].noRamp:true turns its bump off (incFor). */
const BW_MAX=SHARED.BW_MAX;
const PUSH_MAX_BYTES=SHARED.PUSH_MAX_BYTES;   // v190: serve.py refuses a JSON body (a device push) over this (HTTP 413)
/* How a plate type's weight is entered (v135). Both store the TOTAL in `weight`; 'plates' also stores the
   stack. A plate type's `entry` is its default; each exercise then remembers the mode last used
   (loadModeFor, app/schedule.js). Validated in sanityCheck. */
const LOAD_ENTRY_MODES=['plates','total'];
const PLATE_SIZES=[45,25,10,5,2.5];
/* The heaviest bar / machine starting weight (lb) — the plate panel's base editor and the program's BASE_BY_NAME are
   both held to 0..BASE_MAX (v193: moved here from app/plan.js so sanityCheck reads the same constant). */
const BASE_MAX=1000;

/* Canonical section list — order = tab order = first-non-empty default. chkOnly sections
   render as simple check rows (no rx/log). Every section-keyed lookup (tabs, colors, content
   dispatch, exlog-key regex) derives from this — one place to add/rename/reorder a section.
   v146: the `custom` section is never in the program: it holds the date's custom workout (dj-custom-<date>,
   app/schedule.js), so it sits before cardio, which must stay last (the empty-day fallback picks the last section).
   `cardio` (special) is not a per-day exercise list: renderContent drops the Cardio & Sauna logger there, and `always`
   keeps its tab on every day. */
const SECTIONS=SHARED.SECTIONS;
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
  b.className='banner cfgfail'; // v172: the same banner class as appBanner (styles.css), no inline style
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

/* The parsed-read memo, lsSet (the one write) and the readers live in app/store.js (v174), loaded right after this file. */

/* Fallback diagram key by exercise name (diaFor) — an explicit `d:` on the exercise always wins. */
const DIA_HINTS=[[/kb conditioning complex/i,"kbcx"],[/tibialis/i,"tibraise"],[/ankle dorsiflexion/i,"wallankle"],[/bulletproof knee/i,"kneeiso"],[/cat-?cow/i,"catcow"],[/child'?s pose/i,"childp"],[/wall ankle/i,"wallankle"],[/standing quad|quad stretch/i,"quadstr"],[/hamstring/i,"hamstr"],[/thoracic/i,"thoracic"],[/figure-?4/i,"pigeon"],[/world'?s greatest/i,"kneel"],[/wall slide|arm circle/i,"pullapart"],[/suicide|volleyball|basketball|pickleball|jump rope|\bbike\b|\brow\b/i,"run"]];

/* History-driven targets (targetLine): reps at the logged weight that earn the next increment. */
const REP_CAP=7;                       // reps at a given load that earn the bump (DJ's rule: get 7 → go up)
const REP_RANGE=[5,6];                 // v180: the working range every set is taken to failure in (the cards' wording)

/* Correction backstop: a set note that reads like a units correction gets surfaced (correctionNotes). */
const CORRECTION_RX=/each side|per side|(^|[^\dx×])[x×]2(?=$|[^\d])|not lbs?|\binch(es)?\b|miscalc/i; // boundaries so "3x20" / "pinching" don't false-flag

const FOOD_DAY_ROLL_HOUR=SHARED.FOOD_DAY_ROLL_HOUR; // v116: the FOOD day rolls at 4 AM local — a meal eaten after midnight counts toward the previous day (DJ's rule). todayKey() is the food day; v182: the workout day (workoutDayKey) rolls at WORKOUT_DAY_ROLL_HOUR, below. autofill's nightly run is scheduled just after this hour.
if(!(Number.isInteger(FOOD_DAY_ROLL_HOUR)&&FOOD_DAY_ROLL_HOUR>=0&&FOOD_DAY_ROLL_HOUR<24))cfgFail('FOOD_DAY_ROLL_HOUR must be an integer 0–23');
/* v182 (decision 9): the WORKOUT day rolls with the food day, so a set logged at 00:10 after a late session files
   under the session's date (the day it started), with its cards, checkmarks, swaps and notes. workoutDayKey(). */
const WORKOUT_DAY_ROLL_HOUR=FOOD_DAY_ROLL_HOUR;
if(!(Number.isInteger(WORKOUT_DAY_ROLL_HOUR)&&WORKOUT_DAY_ROLL_HOUR>=0&&WORKOUT_DAY_ROLL_HOUR<24))cfgFail('WORKOUT_DAY_ROLL_HOUR must be an integer 0–23');
/* v151: how many food days back a meal can be dated — the Log a Meal day picker (today + this many earlier days), the
   row re-date, and the PC's stated-day move (food_common.load_food_backdate_days, from SHARED). Since v158 the
   inbox prunes only entries the phone acknowledged, so a backdated count is never pruned before the phone merges it. */
const FOOD_BACKDATE_DAYS=SHARED.FOOD_BACKDATE_DAYS;
if(!(Number.isInteger(FOOD_BACKDATE_DAYS)&&FOOD_BACKDATE_DAYS>=1))cfgFail('FOOD_BACKDATE_DAYS must be a whole number >= 1');

/* Optional quality nutrients — Claude-estimated ONLY (DJ never enters these); pre-filled on
   FOODS staples, filled on logged meals via chat + the autofill task. Each line is independently
   removable. ti = its slot index in a FOODS tuple. kind: 'ceil' = target is a max, 'floor' = min. */
const MACROS=SHARED.MACROS;   // v189: the four macros every meal carries, in record order (food_common.MACROS is pinned to it)
const NUTRIENTS=SHARED.NUTRIENTS;

/* Freshness monitors for the phone→PC push and the PC auto-fill run (status strip on the Meals tab). */
const SYNC_STALE_H=24,AUTOFILL_STALE_H=36,AUTOFILL_OK=['filled','empty','already-filled','nothing-ready','running'];
/* v138: after a meal is added, the app polls autofill-state.json every FILL_POLL_S for up to FILL_POLL_MAX_S
   and pulls Claude's count in as soon as it lands (awaitFill, app/food.js). */
const FILL_POLL_S=5,FILL_POLL_MAX_S=180;

/* Local-model draft polling (awaitDrafts) and its overdue threshold. */
/* v145: how many past meals need both a local estimate and a final count before the app shows the local model's
   usual error ("local estimates usually run ~X% low over N meals"). Display only: it never adjusts a number. */
const DRAFT_BIAS_MIN_N=SHARED.DRAFT_BIAS_MIN_N;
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
   last inbox fetch's outcome {at, error} for the status strip (not a dj- key: never pushed).
   v175: the ledger is {id: the local day it was imported}. An id leaves it only when its entry has left
   shared-log.json AND it was imported more than INBOX_LEDGER_KEEP_DAYS ago (an id the file still has is always kept,
   so a deleted meal never comes back; the age guards an id that is ever sent again). INBOX_STATUS_KEY = what the phone
   did with each entry still in the inbox, {id: {state, why?, at}} (state one of INBOX_STATES), pushed so the PC can
   tell applied from waiting from rejected (python inbox.py status). Bounded by the inbox, and by INBOX_STATUS_MAX. */
const IMPORTED_KEY=SHARED.IMPORTED_KEY,INBOX_SYNC_KEY='inbox-sync';
const INBOX_LEDGER_KEEP_DAYS=60,INBOX_STATUS_KEY=SHARED.INBOX_STATUS_KEY,INBOX_STATUS_MAX=400,INBOX_STATES=['applied','superseded','waiting','rejected'];
if(!(Number.isInteger(INBOX_LEDGER_KEEP_DAYS)&&INBOX_LEDGER_KEEP_DAYS>=1&&Number.isInteger(INBOX_STATUS_MAX)&&INBOX_STATUS_MAX>=1))cfgFail('INBOX_LEDGER_KEEP_DAYS and INBOX_STATUS_MAX must be whole numbers >= 1');

/* v144 post-workout summary (workout-summary.py): every list in it has at most `items` entries and every text at
   most `chars` characters. summary_common.py reads them from SHARED (one copy of the rule). The phone
   keeps the newest WORKOUT_SUMMARY_CAP summaries and, after End Workout, polls summary-state.json. */
const SUMMARY_LIMITS=SHARED.SUMMARY_LIMITS;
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
/* v190: the Meals tab's sync strip warns when the device push or the notes archive reaches this share of its cap,
   long before the cap is hit (a push over PUSH_MAX_BYTES is refused; the archive drops its oldest notes). */
const CAPACITY_WARN_FRAC=0.7;
/* v190: the last failed device push {at, status} (HTTP status, or 0 = no answer); cleared by the next good push.
   Not a dj- key: never pushed. */
const PUSH_FAIL_KEY='push-fail';

/* Rest timer length (s). */
const TDUR=90;

/* localStorage namespace. A data contract with the companion server (device-logs.json push,
   food_common.py, the shared-log inbox), so it stays "dj-" for every profile. Existing call sites
   keep their literal keys; new code builds keys from LS_NS. */
const LS_NS='dj-';

/* ── The game layer, "The Forge" (v195, app/game.js) ──────────────────────────────────────────────────────────────
   Every number the game uses, in one place (not personal: shared by every profile). The game is derived from the
   logs, never stored, so a change here re-scores the whole history the next time it renders.
   xp: set = a working set (the first setFull sets of an exercise on a date earn it, the next setHalf earn half, the
       rest 0; a day earns at most dayCap from sets); session = a date with >= sessionMinSets working sets; pr = a new
       best e1RM; newWeight = a heavier top set at >= REP_RANGE[0] reps; weighIn = one per week; activity = a date
       with a cardio / sport / sauna entry; weekKept + weekStreakStep × min(streak, weekStreakStepMax) = a kept week.
   pr: a PR beats the best e1RM before that date by >= minGain (a fraction) after >= baselineSessions earlier dates
       of that exercise (the first sessions set the baseline, so a new machine prints no PRs); a set above maxReps
       reps has no e1RM. baselineSessions gates newWeight the same way.
   level: XP to reach level L = round(base × (L − 1)^exp); no cap.
   streak: a week (Mon–Sun) is kept at >= max(1, floor(planned gym days × keepFrac)) training days; one shield per
       shieldEvery kept weeks in a row, at most shieldMax held.
   load: an e1RM's per-hand multiplier and bodyweight share when the exercise's strength class gives none.
   rank (v196): the share of a strength class's `top` each rank tier starts at, lowest first (RANK_TIERS names them).
   v198: xp.proteinDay = a food day whose meals are all counted with protein >= DAY_TARGETS.p[0] − PROFILE.verdict
       .proteinShortG; xp.quest = a completed weekly quest. quest.progressLifts = how many of the week's beat-reps
       lifts the Progress quest names (chosen by the week key, never at random).
   board (v199): how many weeks the Weeks board ranks this week against (this week included). */
const GAME={
 xp:{set:10,setFull:3,setHalf:1,dayCap:240,session:40,sessionMinSets:6,pr:25,newWeight:15,weighIn:20,activity:10,
     weekKept:50,weekStreakStep:5,weekStreakStepMax:10,proteinDay:10,quest:30},
 pr:{minGain:0.01,baselineSessions:2,maxReps:12},
 level:{base:120,exp:1.6},
 streak:{keepFrac:0.5,shieldEvery:4,shieldMax:2},
 load:{hands:2,bwFrac:1},
 rank:{tierFracs:[0,0.30,0.45,0.60,0.75,0.88,1.0]},
 quest:{progressLifts:3},
 board:{weeks:12}
};
/* v196 strength ranks: one tier per body-map region (RG). A region's score = its best all-time e1RM ÷ bodyweight at the
   time of the set ÷ the lift's class `top`; tier i is reached at score >= GAME.rank.tierFracs[i] (so a class's tier
   thresholds are top × tierFracs). RANK_TIERS names them, lowest first, one per tierFracs entry. */
const RANK_TIERS=[{k:'raw',name:'Raw'},{k:'ore',name:'Ore'},{k:'cast',name:'Cast'},{k:'wrought',name:'Wrought'},
 {k:'tempered',name:'Tempered'},{k:'forged',name:'Forged'},{k:'master',name:'Masterwork'}];
/* Strength classes: {key: {top, bwFrac?, hands?}}. top = the e1RM ÷ bodyweight ratio that reaches the top tier; bwFrac =
   the share of bodyweight a bodyweight lift moves (its load = bodyweight × bwFrac + the signed logged weight); hands = how
   many dumbbells a per-hand lift moves (default GAME.load.hands). A game's own rough calibration, NOT a population
   dataset (the Ranks card says so). An exercise names its class in the program's STD_BY_NAME, or a custom exercise's
   `std`. */
const STRENGTH_CLASSES={
 benchBar:{top:2.0},benchDb:{top:1.6},inclineDb:{top:1.45},pressDb:{top:1.25},pressBar:{top:1.35},
 dipBw:{top:2.0,bwFrac:1},pullupBw:{top:2.0,bwFrac:1},pulldown:{top:1.75},rowCable:{top:1.9},rowBar:{top:1.9},rowDb:{top:1.0,hands:1},
 squatBar:{top:2.75},hackSled:{top:3.5},legPress:{top:5.0},deadlift:{top:3.25},rdl:{top:2.6},hipThrust:{top:3.5},
 legExt:{top:1.6},legCurl:{top:1.3},calfRaise:{top:2.5},
 curlBar:{top:1.0},curlDb:{top:0.8},curlCable:{top:0.9},pushdown:{top:1.1},triExt:{top:0.9},
 lateralRaise:{top:0.5},fly:{top:1.6},rearFly:{top:1.0},abduct:{top:1.8},adduct:{top:2.0},backExtBw:{top:2.2,bwFrac:0.5},abCable:{top:1.6}
};
/* The game config's rules, checked at load: every number finite and >= 0, the counts whole, keepFrac in (0, 1],
   level.exp > 1 and level.base > 0 (the curve must rise), shieldEvery >= 1, maxReps >= 1. -> the problems, in words. */
function gameConfigProblems(G){const out=[],num=(v,p)=>{if(!(typeof v=='number'&&isFinite(v)&&v>=0))out.push('GAME.'+p+' must be a number >= 0 (got '+JSON.stringify(v)+')')};
 const whole=(v,p,min)=>{if(!(Number.isInteger(v)&&v>=min))out.push('GAME.'+p+' must be a whole number >= '+min+' (got '+JSON.stringify(v)+')')};
 const need={xp:['set','setFull','setHalf','dayCap','session','sessionMinSets','pr','newWeight','weighIn','activity','weekKept','weekStreakStep','weekStreakStepMax','proteinDay','quest'],
  pr:['minGain','baselineSessions','maxReps'],level:['base','exp'],streak:['keepFrac','shieldEvery','shieldMax'],load:['hands','bwFrac'],rank:[],quest:['progressLifts'],board:['weeks']};
 if(!G||typeof G!='object')return ['GAME must be an object'];
 for(const g of Object.keys(need))if(!G[g]||typeof G[g]!='object')out.push('GAME.'+g+' is missing');
 if(out.length)return out;
 for(const [g,ks] of Object.entries(need))ks.forEach(k=>num(G[g][k],g+'.'+k));
 ['setFull','setHalf','sessionMinSets','weekStreakStepMax'].forEach(k=>whole(G.xp[k],'xp.'+k,0));whole(G.xp.sessionMinSets,'xp.sessionMinSets',1);
 whole(G.pr.baselineSessions,'pr.baselineSessions',0);whole(G.pr.maxReps,'pr.maxReps',1);
 whole(G.streak.shieldEvery,'streak.shieldEvery',1);whole(G.quest.progressLifts,'quest.progressLifts',1);whole(G.board.weeks,'board.weeks',2);whole(G.streak.shieldMax,'streak.shieldMax',0);
 if(!(G.streak.keepFrac>0&&G.streak.keepFrac<=1))out.push('GAME.streak.keepFrac must be in (0, 1] (got '+G.streak.keepFrac+')');
 if(!(G.level.exp>1))out.push('GAME.level.exp must be above 1, or the levels stop getting further apart (got '+G.level.exp+')');
 if(!(G.level.base>0))out.push('GAME.level.base must be above 0 (got '+G.level.base+')');
 if(!(G.load.hands>0))out.push('GAME.load.hands must be above 0');
 // v196: the rank tiers — tierFracs strictly ascending from 0 to at most 1, one RANK_TIERS name each
 const F=G.rank&&G.rank.tierFracs;
 if(!(Array.isArray(F)&&F.length>=2&&F[0]===0&&F.every((f,i)=>typeof f=='number'&&isFinite(f)&&f<=1&&(i===0||f>F[i-1]))))out.push('GAME.rank.tierFracs must rise strictly from 0 to at most 1 (got '+JSON.stringify(F)+')');
 else if(!(Array.isArray(RANK_TIERS)&&RANK_TIERS.length===F.length))out.push('RANK_TIERS has '+(RANK_TIERS||[]).length+' tiers but GAME.rank.tierFracs has '+F.length+': one name per threshold');
 if(Array.isArray(RANK_TIERS)){const ks=new Set();RANK_TIERS.forEach((t,i)=>{if(!(t&&typeof t.k=='string'&&/^[a-z]+$/.test(t.k)&&typeof t.name=='string'&&t.name&&!/[<>&"']/.test(t.name)))out.push('RANK_TIERS['+i+'] needs a key (a-z) and a plain name');else if(ks.has(t.k))out.push('RANK_TIERS key "'+t.k+'" is used twice');else ks.add(t.k)})}
 Object.entries(STRENGTH_CLASSES).forEach(([k,c])=>{const w='STRENGTH_CLASSES.'+k;
  if(!(c&&typeof c.top=='number'&&isFinite(c.top)&&c.top>0))out.push(w+'.top must be a ratio above 0');
  if(c&&c.bwFrac!=null&&!(typeof c.bwFrac=='number'&&c.bwFrac>0&&c.bwFrac<=1))out.push(w+'.bwFrac must be in (0, 1]');
  if(c&&c.hands!=null&&!(Number.isInteger(c.hands)&&c.hands>=1))out.push(w+'.hands must be a whole number >= 1')});
 return out}
/* v200: the 3D form demos (Part B of plan v194-game-3d). The vendored player, three.js and the licence texts live under
   FORM3D.base (vendor/form3d/, committed); the asset pack (clips, bodies, skin, equipment) is fetched by
   tools/form3d-fetch.py into FORM3D.base + 'data/' (gitignored) and never committed. sex: the body the pack holds (the
   owner's decision 12/29: male only; tools/form3d-fetch.py SEX must agree, pinned by tests/test_form3d_pin.py).
   credits: what the Licences line in Settings shows, each with the MIT text that ships with the files (FORM3D.base + file). The
   upstream's name is attribution only: its name and logo are not part of its licence, so the app never brands with
   them. FORM3D_ID_RX (SHARED: inbox.py and the fetch tool read the same pattern) = what a catalogue id looks like. */
const FORM3D={base:'vendor/form3d/',sex:'male',
 credits:[{what:'3D exercises, players and body models',name:'TalktoFit 3D Exercises',holder:'Mustafa Cihat Aykaş',year:'2026',licence:'MIT',file:'LICENSE-talktofit.txt'},
  {what:'Gym machines, benches and cable towers in the 3D demos',name:'gym3d',holder:'devteamdrew',year:'2026',licence:'MIT',file:'LICENSE-gym3d.txt'},
  {what:'The 3D renderer',name:'three.js',holder:'three.js authors',year:'2010–2026',licence:'MIT',file:'LICENSE-three.txt'}]};
const FORM3D_ID_PATTERN=SHARED.FORM3D_ID_PATTERN,FORM3D_ID_RX=new RegExp(FORM3D_ID_PATTERN);

/* A config with a problem turns the game off (its cards say so) instead of throwing mid-boot: the banner names it. */
const GAME_PROBLEMS=gameConfigProblems(GAME),GAME_OK=!GAME_PROBLEMS.length;
GAME_PROBLEMS.forEach(m=>cfgFail(m));

/* v204: the video form check (plan v194-game-3d Part C; design decision "The form check is measured on the PC, never
   by a model call"). The PC (form-check.py + form_common.py, MediaPipe Pose in .venv-form) does the measuring; these
   are the SAME numbers it reads, one copy (SHARED). FORM_CHECK: tracking and segmentation thresholds, retention
   (keepDays: a job's video and body points are deleted that many days after the upload), the most results the phone
   keeps (listMax), the owner's height range, the body-segment shares of height that turn pixels into cm, and the limits
   line every result shows. FORM_PATTERNS: per movement pattern, the joint whose angle is the rep (three body points),
   whether lifting bends it ("close"), the camera view and its checklist (romMinDeg, eccMinS, torsoMaxDeg,
   upperArmMaxDeg); the program's FORM_BY_NAME maps an exercise to a pattern. FORM_SCORE: each check's weight in a rep's
   score. FORM_CUES: the one fix, worded per check ({got} / {want}), and "ok". form_common.check_form_cfg checks every
   value on the PC; the phone checks what it reads. */
const FORM_CHECK=SHARED.FORM_CHECK,FORM_PATTERNS=SHARED.FORM_PATTERNS,FORM_SCORE=SHARED.FORM_SCORE,FORM_CUES=SHARED.FORM_CUES;
const FORM_KEY='dj-formchecks';   // the phone's form check results (and its own pending uploads), newest first
(function(){const F=FORM_CHECK||{},H=F.heightCmRange;
 if(!(Number.isInteger(F.listMax)&&F.listMax>=1&&Number.isInteger(F.maxReps)&&F.maxReps>=1&&typeof F.limits=='string'&&F.limits
  &&Array.isArray(H)&&H.length===2&&H.every(x=>typeof x=='number'&&isFinite(x))&&H[0]<H[1]))cfgFail('FORM_CHECK needs listMax, maxReps (whole numbers ≥ 1), limits (text) and heightCmRange [low, high].');
 if(!FORM_PATTERNS||typeof FORM_PATTERNS!='object'||!Object.keys(FORM_PATTERNS).length||Object.values(FORM_PATTERNS).some(p=>!p||typeof p.label!='string'||!p.checks||typeof p.checks!='object'))
  cfgFail('FORM_PATTERNS must map each pattern to {label, checks}.');
 if(!FORM_CUES||typeof FORM_CUES.ok!='string')cfgFail('FORM_CUES needs an "ok" line.')})();

/* app/schedule.js — data contract guard, base epochs, overrides + sessions (dayObj), config sanity check, app state, week/phase resolution, navigation and the Workout tab's day/phase rows. */
/* Day keys. localDayKey() = local calendar day (dates that are not a training day: the car, money, weigh-ins, the
   inbox ledger, file names). todayKey() = the FOOD day: local time shifted back FOOD_DAY_ROLL_HOUR hours, so
   00:00–03:59 still files under the previous day (v116; v73 had made both local-midnight, fixing the old UTC/8 PM
   roll). v182: workoutDayKey() = the WORKOUT day, shifted back WORKOUT_DAY_ROLL_HOUR the same way: every workout-side
   date (sets, targets, checkmarks, swaps, day edits, custom workouts, sessions, plates, notes, the week and phase,
   End Workout, the day review, cardio) reads it, so a session that runs past midnight stays one day.
   They live here, ahead of their first load-time caller (the state init below): a function
   declared in a LATER script doesn't exist yet when this one runs. */
function fmtHour(h){return (h%12||12)+(h<12?' AM':' PM')}
function fmtDayKey(d){return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')}
function rolledDayKey(h){return fmtDayKey(new Date(Date.now()-h*36e5))}
function todayKey(){return rolledDayKey(FOOD_DAY_ROLL_HOUR)}
function workoutDayKey(){return rolledDayKey(WORKOUT_DAY_ROLL_HOUR)}
function localDayKey(){return fmtDayKey(new Date())}

/* ───────── DATA CONTRACT ─────────
   Everything below reads globals the data/*.js scripts must declare (docs/data-contract.md). A
   missing one would otherwise surface as a ReferenceError deep inside some render; name every
   missing global at once, show the config banner, and stop the engine here. */
const DATA_CONTRACT=['PROFILE','SERVER','SEED','GOAL','GOAL_STR','START','SEASON','fmtMD','SEASON_STR','PHASES','PHW',
 'HOLD_AT_ROLE','LD_BY_NAME','TARGETS','MON_VARIANTS','DAYS',
 'BASE_EPOCHS','GYM_SESSIONS','GYM_SESSIONS_LEGACY','GYM_REST','WEEK_OVERRIDES','DAY_TARGETS','TEE',
 'FOODS','STACK','APT','MUSCLE_GROUPS','SHAKE_PRESETS'];
(function contractGuard(){
 const missing=DATA_CONTRACT.filter(n=>{try{return (0,eval)('typeof '+n)==='undefined'}catch(e){return true}});
 if(missing.length){cfgFail('data/*.js is missing required global'+(missing.length>1?'s':'')+': '+missing.join(', ')+' — see docs/data-contract.md');
  throw new Error('data contract: missing '+missing.join(', '))}})();
/* v193: OPTIONAL program globals — a data file may leave one out (an install whose files predate it) and the engine
   reads the documented default instead. Each is resolved ONCE, here, into its own engine binding; nothing else reads
   the raw name, so no caller needs a guard. BASE_BY_NAME {exerciseName: lb} = a plate-loaded exercise's starting
   weight when it differs from its load type's `base` (a machine whose lever weighs 15 lb), checked in sanityCheck.
   v196: STD_BY_NAME {exerciseName: strength class} = the STRENGTH_CLASSES key (app/config.js) a lift is ranked by on
   the Ranks card (app/game.js regionRanks); a custom exercise names its own in `std`.
   v201: FORM3D_BY_NAME {exerciseName: catalogue id} = the 3D form demo an exercise card offers (app/form3d.js), once
   tools/form3d-fetch.py has installed it; checked in sanityCheck.
   v204: FORM_BY_NAME {exerciseName: FORM_PATTERNS key} = the movement pattern the video form check measures it by
   (app/formcheck.js); an exercise left out has no "Check my form" button. */
const DATA_OPTIONAL={BASE_BY_NAME:{},STD_BY_NAME:{},FORM3D_BY_NAME:{},FORM_BY_NAME:{}};
function dataOptional(n){let v;try{v=(0,eval)('typeof '+n)==='undefined'?undefined:(0,eval)(n)}catch(e){v=undefined}
 return v===undefined?DATA_OPTIONAL[n]:v}
const PROGRAM_BASES=dataOptional('BASE_BY_NAME');
const PROGRAM_STDS=dataOptional('STD_BY_NAME');
const PROGRAM_FORM3D=dataOptional('FORM3D_BY_NAME');
const PROGRAM_FORMS=dataOptional('FORM_BY_NAME');   // v204: {exerciseName: FORM_PATTERNS key} - the card's "Check my form"

/* v186: the programme's shape, DERIVED here from the data (PHW, each phase's `role`, HOLD_AT_ROLE) — a data file
   declares none of it. The Build phase is the one with role 'build' (it was a regex on the display name, so renaming
   "P2 · Build" silently turned the weight targets off). BUILD_PHASE < 0 (no Build phase) → the targets no-op;
   HOLD_AT_ROLE names the phase the programme holds in until the goal is met (null = follow the calendar). */
const TOTAL_WEEKS=PHW.reduce((a,b)=>a+b,0);
const phaseByRole=role=>PHASES.findIndex(p=>p&&p.role===role);
const BUILD_PHASE=phaseByRole('build');
const BUILD_START=PHW.slice(0,BUILD_PHASE<0?0:BUILD_PHASE).reduce((a,b)=>a+b,0);
const HOLD_AT_PHASE=HOLD_AT_ROLE==null||phaseByRole(HOLD_AT_ROLE)<0?null:phaseByRole(HOLD_AT_ROLE);
const HOLD_END_WEEK=HOLD_AT_PHASE==null?null:PHW.slice(0,HOLD_AT_PHASE+1).reduce((a,b)=>a+b,0)-1; // last week of the held phase
/* Phase date ranges + week labels, generated from START + PHW (never hand-typed): the last phase clamps to the day
   before SEASON; a held phase gets an open-ended label instead of a stale past range. Fills each PHASES[i].d. */
(function phaseRanges(){let w=0;const addDays=(d,n)=>new Date(d.getFullYear(),d.getMonth(),d.getDate()+n); // calendar days: a fixed 864e5-ms day lands on the previous date across a DST change
 PHASES.forEach((p,i)=>{
 const s=addDays(START,w*7);
 let e=addDays(START,(w+PHW[i])*7-1);
 if(i==PHASES.length-1&&e>=SEASON)e=addDays(SEASON,-1);
 const range=s.getMonth()==e.getMonth()?fmtMD(s)+'–'+e.getDate():fmtMD(s)+' – '+fmtMD(e);
 p.d=range+' (Wk '+(w+1)+(PHW[i]>1?'–'+(w+PHW[i]):'')+')';
 if(i===HOLD_AT_PHASE)p.d='from '+fmtMD(s)+' · HOLDING until '+GOAL_STR;
 else if(HOLD_AT_PHASE!=null&&i>HOLD_AT_PHASE)p.d='on hold — for a real peaking event';
 w+=PHW[i]})})();

/* The ONE load-type lookup: the program's LD_BY_NAME, else a custom exercise DJ created (v142, userEx). */
function ldOf(name){return LD_BY_NAME[name]||(userEx(name)||{}).ld}
function ldCfg(name){const t=ldOf(name);return t?LOAD_TYPES[t]:null}
function isTimed(name){const c=ldCfg(name);return !!(c&&c.effort==='sec')} // a timed hold: sets log seconds
function loadBaseOverrides(){return readObj('dj-plate-base')}
function saveBaseOverride(name,lb){const m=loadBaseOverrides();if(lb==null||isNaN(lb))delete m[name];else m[name]=lb;lsSet('dj-plate-base',JSON.stringify(m));schedulePush()}
/* The ONE starting-weight lookup of a plate-loaded exercise (bar, sled, lever): the phone's override (dj-plate-base, set
   in the plate panel) wins, else the program's BASE_BY_NAME (v193: per-machine data), else its load type's `base`. The
   plate panel, its total, the typed-total hint, a logged set's plates.base and the card's machine line all read it. */
function baseFor(name){const o=loadBaseOverrides();if(Object.prototype.hasOwnProperty.call(o,name))return o[name];
 if(Object.prototype.hasOwnProperty.call(PROGRAM_BASES,name))return PROGRAM_BASES[name];
 const c=ldCfg(name);return c&&typeof c.base=='number'?c.base:0}
/* v135: how a plate-loaded exercise's weight is entered — the plate picker or a typed total. Each
   exercise remembers the mode last used (dj-load-mode, by name); otherwise its load type's `entry`,
   otherwise plates. null for a type without plates. */
function loadModes(){return readObj('dj-load-mode')}
function loadModeFor(name){const c=ldCfg(name);if(!c||!c.plates)return null;
 const m=loadModes()[name];return LOAD_ENTRY_MODES.includes(m)?m:(c.entry||'plates')}
function saveLoadMode(name,mode){if(!LOAD_ENTRY_MODES.includes(mode))throw new Error('saveLoadMode: unknown mode "'+mode+'"');
 const m=loadModes();m[name]=mode;lsSet('dj-load-mode',JSON.stringify(m));schedulePush()}



/* v146: the section that holds a date's custom workout (the one SECTIONS entry with `custom`, checked in sanityCheck). */
const CUSTOM_SEC=(SECTIONS.find(s=>s.custom)||{}).k;
/* v198: the sections whose exercises are the "Look after it" block of the weekly quests (SECTIONS `care`: the Prep block),
   with any held exercise (TARGETS hold) wherever it sits. */
const CARE_SECS=SECTIONS.filter(s=>s.care).map(s=>s.k);
/* v147: the sections whose programmed cards can be swapped, removed or added to for a day — every exercise list of the
   program (not a check-only list, not the cardio logger, not the custom workout's own section). */
const EDIT_SECS=SECTIONS.filter(x=>!x.chkOnly&&!x.special&&!x.custom).map(x=>x.k);
const EXLOG_SLOT_RX=new RegExp('^('+DAYS.map(d=>d.k).join('|')+')('+SECTIONS.map(s=>s.k).join('|')+')(\\d+)$');
/* v189: an exercise card's id is its tab's day key + section key + programmed index — built and read only here. */
function cardId(dk,sk,i){return dk+sk+i}
function parseCardId(id){const m=EXLOG_SLOT_RX.exec(id);return m?{day:m[1],sec:m[2],idx:+m[3]}:null}
/* v189: the session a resolved day shows (its pick, else the base day's default), or null. */
function sessOf(D){return D._sess||D.sess||null}
/* v189: is the open tab today's weekday? (only today's tab can log, swap, add or remove) */
function isTodayTab(){return day===wdKeyOf(workoutDayKey())}

/* sanityCheck() runs below, AFTER WEEK_OVERRIDES is defined, so it can validate override days too. */


/* Which base epoch (BASE_EPOCHS in data/program.js: weekly base + Why section + options) is in effect for
   a local day (defaults to today). dayObj + exNameFromExlogKey both route through this, so today's
   render AND historical note resolution pick the right era. Epochs are ascending by `from`; the
   first has from:'' (validated in sanityCheck). */
function epochFor(dk){dk=dk||workoutDayKey();let ep=BASE_EPOCHS[0];for(const e of BASE_EPOCHS)if(e.from&&dk>=e.from)ep=e;return ep}
function baseDaysFor(dk){return epochFor(dk).days}

const WD_KEYS=["sun","mon","tue","wed","thu","fri","sat"];
function wdKeyOf(dk){const p=String(dk||'').split('-');return WD_KEYS[new Date(+p[0],+p[1]-1,+p[2],12).getDay()]}
/* v176: a real calendar day YYYY-MM-DD (2026-02-30 is not). The one check: sets, weigh-ins, the inbox. */
function isRealDay(d){return typeof d=='string'&&DATE_RX.test(d)&&fmtDayKey(new Date(d+'T12:00:00'))===d}
/* The real date of weekday k in the DAYS week (it starts at DAYS[0].k) that contains refDk (default
   today). The day tabs ARE that week, so a tab other than today's resolves epochs, overrides and picks
   on the date it stands for — Friday's tab on a Thursday shows Friday's program, not Thursday's era. */
function tabDate(k,refDk){refDk=refDk||workoutDayKey();
 const i=WD_KEYS.indexOf(k),w0=WD_KEYS.indexOf(DAYS[0].k);
 if(i<0||w0<0){cfgFail('tabDate: "'+k+'" / DAYS[0].k "'+DAYS[0].k+'" is not a weekday key');return refDk}
 const p=refDk.split('-'),d=new Date(+p[0],+p[1]-1,+p[2],12);
 d.setDate(d.getDate()+((i-w0+7)%7)-((d.getDay()-w0+7)%7));return fmtDayKey(d)}
function sessKey(dk){return 'dj-session-'+(dk||workoutDayKey())}
function pickedSession(dk){try{return localStorage.getItem(sessKey(dk))}catch(e){return null}}
/* A stored pick's session: a live one, the rest pick (GYM_REST), or a retired id (GYM_SESSIONS_LEGACY). */
function sessionById(id){return id?(GYM_SESSIONS.find(x=>x.id===id)||(GYM_REST.id===id?GYM_REST:null)||GYM_SESSIONS_LEGACY.find(x=>x.id===id)||null):null}
/* What a date actually resolved to: its pick, else its weekday's default session (a base day can name
   one with `sess`). null on a day with neither. */
function effectiveSession(dk){return sessOf(dayObj(wdKeyOf(dk),dk))}
/* Suggest the session after the last one trained (a pick or a weekday default, skipping a rest pick),
   looking back no further than the first epoch with a picker — so the suggestion is always "the one
   you haven't done", with no manual bookkeeping. A session whose `avoid` lists today's weekday is never
   suggested; the picker itself stays fully manual. An `accessory` session (a short add-on such as a
   core circuit) is pickable but outside the rotation: never suggested, and a day it was picked on does
   not count as the last session trained. */
function nextSession(){
 const today=workoutDayKey(),wd=wdKeyOf(today),ep=BASE_EPOCHS.find(e=>e.sessionPicker),floor=ep&&ep.from?ep.from:fmtDayKey(START);
 const p=today.split('-'),d=new Date(+p[0],+p[1]-1,+p[2],12);let lid=null;
 for(;;){d.setDate(d.getDate()-1);const dk=fmtDayKey(d);if(dk<floor)break;
  const s=effectiveSession(dk);if(s&&s!==GYM_REST.id&&s!==CUSTOM_SESSION_ID&&!(sessionById(s)||{}).accessory){lid=s;break}} // v146: a day the custom workout replaced does not advance the rotation
 const rot=GYM_SESSIONS.filter(s=>!s.accessory),n=rot.length,i=rot.findIndex(s=>s.id===lid);
 for(let step=1;step<=n;step++){const s=rot[(i+step)%n];if(!(s.avoid||[]).includes(wd))return s.id}
 return null}
/* v146: a session chip tapped while the custom workout replaces today's program leaves replace mode: the custom
   exercises stay, alongside the session picked ("keep the program too"). Nothing is deleted. */
function setGymSession(id){
 const dk=workoutDayKey(),rec=loadCustom(dk);
 if(rec&&rec.mode==='replace')setCustomMode(dk,'add');
 if(id)lsSet(sessKey(),id);else localStorage.removeItem(sessKey());
 sec=defaultSec(dayObj(day));
 renderDay();schedulePush()}
/* The section a day opens on: the first with a live card (v147: one not removed for the day), or the custom workout's
   while it replaces the day; else the last one (cardio, always present). */
function defaultSec(D){const S=D.secs;
 return (SECTIONS.find(s=>liveCount(S[s.k])||(s.custom&&D._sess===CUSTOM_SESSION_ID))||SECTIONS[SECTIONS.length-1]).k}


function activeOverride(dk){dk=dk||workoutDayKey();return WEEK_OVERRIDES.find(o=>o.from<=dk&&dk<=o.to)||null}
/* Program week (0-based) of a local day: whole weeks from START to that day's NOON (a DST change
   between START and the day can't pull the first hour of a week back into the previous one),
   clamped to the block. wkNow is this for today. */
function progWeekOf(dk){const p=String(dk||workoutDayKey()).split('-');
 return Math.min(TOTAL_WEEKS-1,Math.max(0,Math.floor((new Date(+p[0],+p[1]-1,+p[2],12)-START)/(7*864e5))))}
/* A base day with rotate:true (v186: a field on the day, not a k==='mon' special case) has its main block
   rotate weekly through MON_VARIANTS. Resolved at READ time for the date asked about: resolveWeek() used to
   write today's variant into DAYS, so every past rotating day read back as this week's variant. */
function monVariantDay(base,dk){return {...base,secs:{...base.secs,main:MON_VARIANTS[progWeekOf(dk)%MON_VARIANTS.length]}}}
function dayObj(k,dk){dk=dk||tabDate(k);
 const days=baseDaysFor(dk);let base=days.find(d=>d.k==k);
 if(base&&base.rotate&&MON_VARIANTS.length)base=monVariantDay(base,dk);
 const o=activeOverride(dk),ov=o&&o.days[k];
 let out=ov?{...base,...ov,secs:{...base.secs,...ov.secs},_ov:true}:base;
 /* v114: a gym session PICKED for this date wins over the weekday base (and over a dated override —
    a manual pick is the most specific statement of what he actually trained). Applies only to the
    weekday that date really falls on, so browsing other day tabs still shows their own content. */
 const S=sessionById(pickedSession(dk));
 if(S&&wdKeyOf(dk)===k)out={...out,...S,k,l:base.l,secs:{...out.secs,...S.secs},_sess:S.id};
 /* v146: that date's custom workout — its own section, and in replace mode the whole day; v147: the exercises added
    for the day (appended to their sections); v137: that date's exercise swaps; v147: the exercises removed for the day,
    last of all (a removal names the slot as the day finally resolved, so swap-then-remove works) */
 if(wdKeyOf(dk)===k){out=applyCustom(out,dk);out=applyDayAdds(out,dk);out=applySwaps(out,dk);out=applyDayRemovals(out,dk)}
 return out}

/* ───────── EXERCISE SWAP (v137) ─────────
   Any exercise on today's tab can be swapped for another one from the program. A swap is stored per date
   (dj-swap-YYYY-MM-DD = [{slot, from, to, sess, at}], never pruned) and applied by dayObj on a copied
   secs, only while the slot still resolves to `from` — a session re-pick or a program edit leaves it inert
   instead of landing it on the wrong lift. Everything downstream (sets, targets, the "last" line, load
   type, notes, history) follows through dayObj. The rx is kept when the effort kind (reps vs timed) matches.
   exLibrary(): every programmed exercise (one with an rx) by name, over every epoch, the Monday variants,
   the sessions and the overrides; the newest definition of a name wins. Memoised: program data is static.
   v142: exLibrary() = the program's exercises plus DJ's custom ones (dj-user-exercises, below) as
   {n, rx:[rx||''], t:[], region, regions?, _user:true}; a program name always wins. Re-memoised when that key changes. */
let _progLib=null,_exLib=null,_exLibRaw=null;
function programLibrary(){if(_progLib)return _progLib;const m=new Map();
 const add=l=>(l||[]).forEach(e=>{if(e&&typeof e.n=='string'&&Array.isArray(e.rx)&&!m.has(e.n))m.set(e.n,e)});
 const addDay=d=>{if(d&&d.secs)SECTIONS.filter(x=>!x.chkOnly&&!x.special).forEach(x=>add(d.secs[x.k]))};
 [...BASE_EPOCHS].reverse().forEach(ep=>(ep.days||[]).forEach(addDay));
 [...GYM_SESSIONS,...GYM_SESSIONS_LEGACY].forEach(addDay);
 [...WEEK_OVERRIDES].reverse().forEach(o=>Object.values(o.days||{}).forEach(addDay));
 MON_VARIANTS.forEach(add);
 return _progLib=m}
function exLibrary(){const raw=localStorage.getItem(USER_EX_KEY)||'';if(_exLib&&_exLibRaw===raw)return _exLib;
 const m=new Map(programLibrary());
 loadUserExercises().forEach(u=>{if(!m.has(u.n))m.set(u.n,{n:u.n,rx:[u.rx||''],t:[],region:u.region,...(u.regions&&u.regions.length?{regions:u.regions}:{}),...(u.std?{std:u.std}:{}),...(u.form3d?{form3d:u.form3d}:{}),_user:true,...(u.hidden?{hidden:true}:{})})});
 _exLibRaw=raw;return _exLib=m}
/* ── Custom exercises (v142) ───────────────────────────────────────────────
   DJ: "when adding the quick swap, allow me to create a new exercise if not listed". dj-user-exercises =
   [{n, ld, region, regions?, rx?, std?, form3d?, at, edited?, hidden?}] (v196 std, v203 form3d: its 3D demo's catalogue id): mirrored by the device push, never pruned (a set logged
   under one keeps resolving), hide-only (hidden = left out of the picker, still resolves for old dates).
   validUserExercise is the ONE validator for the form, the edit, the inbox and the loader; userExRow the one row
   builder. v153: `regions` = the other muscles it works (MUSCLE_GROUPS keys, never the primary `region`), and the
   picker's Edit changes ld / region / regions / rx in place (updateUserExercise). The name never changes: sets,
   targets, swaps and custom workouts all key by it. */
const USER_EX_KEY=LS_NS+'user-exercises';
const USER_EX_NAME_RX=/^[A-Za-z0-9][A-Za-z0-9 ()+.,:\/-]*$/; // no < > & " ' : exRow prints the name as HTML
const USER_EX_RX_RX=/^[^<>&"'`\\\x00-\x1f]*$/;    // the rx note is printed as HTML too
function validUserExercise(x,taken){
 if(!x||typeof x!='object'||Array.isArray(x))return 'not an object';
 const n=typeof x.n=='string'?x.n:'';
 if(n.trim()!==n||n.length<2||n.length>60)return 'the name needs 2–60 characters';
 if(!USER_EX_NAME_RX.test(n))return 'the name can use letters, numbers, spaces and ( ) + . , : / - only';
 const lc=n.toLowerCase();if([...(taken||programLibrary().keys())].some(k=>k.toLowerCase()===lc))return '"'+n+'" is already an exercise';
 if(!Object.prototype.hasOwnProperty.call(LOAD_TYPES,x.ld))return 'pick how it is loaded';
 if(!Object.prototype.hasOwnProperty.call(MUSCLE_GROUPS,x.region))return 'pick the muscle it works';
 if(x.regions!=null){if(!Array.isArray(x.regions))return 'the other muscles it works must be a list';
  for(let i=0;i<x.regions.length;i++){const r=x.regions[i];
   if(!Object.prototype.hasOwnProperty.call(MUSCLE_GROUPS,r))return '"'+r+'" is not a muscle on the body map';
   if(r===x.region)return 'the main muscle is not also one of the others';
   if(x.regions.indexOf(r)!==i)return 'each other muscle once'}}
 if(x.std!=null&&stdProblem(x.std,x.ld))return stdProblem(x.std,x.ld); // v196: optional strength class (the Ranks card)
 if(x.form3d!=null&&!(typeof x.form3d=='string'&&FORM3D_ID_RX.test(x.form3d)))return 'the 3D demo must be a catalogue id (lower-case words joined by "-")'; // v203: optional; the PC fetches it
 if(x.rx!=null&&!(typeof x.rx=='string'&&x.rx.length<=60&&USER_EX_RX_RX.test(x.rx)))return 'the sets × reps note can be up to 60 characters, without quotes, backslashes or < > &';
 if(x.hidden!=null&&typeof x.hidden!='boolean')return 'hidden must be true or false';
 if(x.edited!=null&&typeof x.edited!='string')return 'edited must be a time (text)';
 return null}
/* v196: why a strength class cannot rank an exercise of load type `ld` (null = it can): it must be a STRENGTH_CLASSES key,
   and the lift must have a weight an e1RM can use (not a timed hold, not a height). sanityCheck (STD_BY_NAME) and
   validUserExercise (a custom exercise's `std`) both ask it. */
function stdProblem(std,ld){if(typeof std!='string'||!Object.prototype.hasOwnProperty.call(STRENGTH_CLASSES,std))return '"'+std+'" is not a strength class ('+Object.keys(STRENGTH_CLASSES).join(', ')+')';
 const c=LOAD_TYPES[ld]||{};if(c.effort==='sec'||(c.unit!=null&&c.unit!=='lb'))return 'a '+(c.effort==='sec'?'timed hold':'lift logged in '+(c.unit==='in'?'inches':c.unit))+' has no strength class (no e1RM)';
 return null}
/* One stored row from its fields: an empty rx note or an empty list of other muscles is left out (anything else is kept
   as given, so the validator sees it). */
function userExRow(x){return {n:x.n,ld:x.ld,region:x.region,...(x.regions!=null&&!(Array.isArray(x.regions)&&!x.regions.length)?{regions:x.regions}:{}),
 ...(x.rx!=null&&x.rx!==''?{rx:x.rx}:{}),...(x.std!=null?{std:x.std}:{}),...(x.form3d!=null?{form3d:x.form3d}:{}),at:x.at,...(x.edited!=null?{edited:x.edited}:{}),...(x.hidden!=null?{hidden:x.hidden}:{})}}
let _userExRaw=null,_userEx=[],_userExAt=new Map(); // _userExAt: name -> index of the row the loader took in the stored list
function loadUserExercises(){const raw=localStorage.getItem(USER_EX_KEY)||'';if(raw===_userExRaw)return _userEx;
 _userExRaw=raw;_userEx=[];_userExAt=new Map();if(!raw)return _userEx;
 const a=readList(USER_EX_KEY); // v174: an unreadable list is quarantined (app/store.js): ignored here, never written over
 const taken=new Set(programLibrary().keys());
 a.forEach((x,i)=>{const why=validUserExercise(x,taken);
  if(why){console.error(USER_EX_KEY+'['+i+'] ignored: '+why);return}
  taken.add(x.n);_userEx.push(x);_userExAt.set(x.n,i)});
 return _userEx}
function userEx(name){return loadUserExercises().find(u=>u.n===name)||null}
/* v177: rename an exercise everywhere a record names it: the workout log (exercise, swapFor), the custom workouts
   (ex), the day edits (add, rm), the swaps (from, to), and — when `from` is one of DJ's custom exercises — its
   definition (to a new name it is renamed; into a library name it is hidden: its sets now live under that name).
   Two uses: repair sets logged under a name the library never had (into a library name), and rename a custom exercise.
   Idempotent: a replay finds nothing left under `from`. -> {why} (nothing written) | {n: records changed, failed}. */
function renameExercise(from,to){
 if(typeof to!='string'||!to||to===from)return {why:'renameTo must be another name'};
 const lib=exLibrary(),u=userEx(from),toKnown=lib.has(to);
 if(!toKnown){if(!u)return {why:'"'+to+'" is not in the exercise library (only one of your exercises can take a new name)'};
  const why=validUserExercise({...u,n:to},[...lib.keys()].filter(k=>k!==from));if(why)return {why}}
 let n=0,failed=false;const put=(k,v)=>{n++;if(!lsSet(k,JSON.stringify(v)))failed=true};
 const log=readList('dj-workout-log');let hit=false;
 log.forEach(e=>{if(!e)return;if(e.exercise===from){e.exercise=to;hit=true}if(e.swapFor===from){e.swapFor=to;hit=true}});
 if(hit)put('dj-workout-log',log);
 for(const k of keysWithPrefix(customKey(''))){const r=loadCustom(k.slice(customKey('').length));if(!r||!r.ex.includes(from))continue;
  r.ex=r.ex.includes(to)?r.ex.filter(x=>x!==from):r.ex.map(x=>x===from?to:x);put(k,r)}
 for(const k of keysWithPrefix(dayEditKey(''))){const r=loadDayEdit(k.slice(dayEditKey('').length));if(!r)continue;let h=false;
  [...r.add,...r.rm].forEach(a=>{if(a.n===from){a.n=to;h=true}});if(h)put(k,r)}
 for(const k of keysWithPrefix(swapKey(''))){const r=readList(k);let h=false;
  r.forEach(x=>{if(x&&x.from===from){x.from=to;h=true}if(x&&x.to===from){x.to=to;h=true}});if(h)put(k,r)}
 if(u){const raw=readList(USER_EX_KEY),i=raw.findIndex(x=>x&&x.n===from);
  if(i>=0){raw[i]=toKnown?{...raw[i],hidden:true}:{...raw[i],n:to,edited:new Date().toISOString()};put(USER_EX_KEY,raw)}}
 return {n,failed}}
/* Append new rows (each already validated) to dj-user-exercises: the form and the inbox. */
function saveUserExercises(rows){if(!rows.length)return true;
 return lsSet(USER_EX_KEY,JSON.stringify([...readList(USER_EX_KEY),...rows]))}
/* v153: change custom exercise NAME in place — F = {ld, region, regions?, rx?}. The name, `at` and `hidden` stay;
   `edited` is stamped. Validated against every other exercise; the stored row the loader took is the one rewritten.
   -> null, or why it was refused (nothing written). Sets already logged keep the load type they were logged with. */
function updateUserExercise(name,f){loadUserExercises();const i=_userExAt.get(name),raw=readList(USER_EX_KEY);
 if(i==null||!raw[i]||raw[i].n!==name)return '"'+name+'" is not one of your exercises';
 const old=raw[i],row=userExRow({n:name,ld:f.ld,region:f.region,regions:f.regions,rx:f.rx,std:f.std!==undefined?f.std:old.std,form3d:f.form3d!==undefined?f.form3d:old.form3d,at:old.at,edited:new Date().toISOString(),hidden:old.hidden}); // v196: an edit that names no std keeps it; std null clears it
 const why=validUserExercise(row,[...exLibrary().keys()].filter(k=>k!==name));if(why)return why;
 raw[i]=row;return lsSet(USER_EX_KEY,JSON.stringify(raw))?null:'it could not be saved (storage full)'}
/* Body-map regions (MUSCLE_GROUPS, data/program.js) an exercise's `t` tags fall in; its primary region is
   the region of its first tag that maps to one. A custom exercise names them: its `region` (primary, v142) then the
   other muscles it works (`regions`, v153). Secondaries weigh as a program exercise's later tags do: they put it in
   those regions' same-muscle swap lists (after the exercises whose primary region it is) and count toward the shared-
   region ranking; the body map of a custom workout lights primary regions only (applyCustom), for both kinds. */
function regionsOf(name){const e=exLibrary().get(name)||{};if(e.region)return [e.region,...(e.regions||[])];
 const tags=e.t||[];return Object.keys(MUSCLE_GROUPS).filter(r=>MUSCLE_GROUPS[r].some(t=>tags.includes(t)))}
function primaryRegion(name){const e=exLibrary().get(name)||{};if(e.region)return e.region;
 for(const t of e.t||[]){const r=Object.keys(MUSCLE_GROUPS).find(r=>MUSCLE_GROUPS[r].includes(t));if(r)return r}return null}
/* Same-muscle options: every exercise that works NAME's primary region; those whose own primary region it
   is come first, then by how many regions they share, then by name. */
function swapOptions(name){const p=primaryRegion(name);if(!p)return[];const mine=regionsOf(name),lib=exLibrary();
 return [...lib.keys()].filter(n=>n!==name&&!lib.get(n).hidden&&regionsOf(n).includes(p))
  .map(n=>({n,prim:primaryRegion(n)===p?1:0,ov:regionsOf(n).filter(r=>mine.includes(r)).length}))
  .sort((a,b)=>(b.prim-a.prim)||(b.ov-a.ov)||a.n.localeCompare(b.n)).map(x=>x.n)}
/* ── Exercise order (v143) ─────────────────────────────────────────────────
   DJ can drag the cards of a section into the order he trains them. The order is DISPLAY-ONLY: a card keeps
   its id (day + section + programmed index), so checkmarks, notes, plates, swap slots and sets never move.
   dj-order = {"<session or weekday>|<epoch from>|<section>": {sig:[names in slot order], order:[index…]}},
   kept per session + section until Reset. sig is the programmed names (a swapped slot counts as what it
   replaced), so a program change leaves a stored order inert instead of shuffling new exercises. */
const ORDER_KEY=LS_NS+'order';
/* v146: the custom section's list belongs to one date, so its order is kept per date ("<date>|cust"). v147: so is the
   order of a section that gained exercises for the day ("<date>|<section>"): a move there never rewrites the session's
   own order, which the next date of that session uses. */
function sessionOrderKey(D,sk,dk){dk=dk||tabDate(D.k);return (sessOf(D)||D.k)+'|'+epochFor(dk).from+'|'+sk}
function dateOrderKey(dk,sk){return dk+'|'+sk}
function customOrderKey(dk){return dateOrderKey(dk,CUSTOM_SEC)}
function hasDayAdds(list){return (list||[]).some(e=>e&&e._add)}
function orderKey(D,sk,dk){dk=dk||tabDate(D.k);return sk===CUSTOM_SEC||hasDayAdds(D.secs[sk])?dateOrderKey(dk,sk):sessionOrderKey(D,sk,dk)}
function orderSig(list){return (list||[]).map(e=>(e&&(e._swapFor||e.n))||'')}
function loadOrders(){return readObj(ORDER_KEY)}
function isPermutation(a,n){return Array.isArray(a)&&a.length===n&&a.every(i=>Number.isInteger(i)&&i>=0&&i<n)&&new Set(a).size===n}
/* The order stored under key k for LIST: when it is a permutation of the list and its sig still matches; null when
   there is none, or it is inert (the program changed under it); a malformed one is ignored with a console error. */
function storedOrder(k,list){const rec=loadOrders()[k];
 if(!rec)return null;
 if(!Array.isArray(rec.sig)||!isPermutation(rec.order,rec.sig.length)){console.error('dj-order "'+k+'" is malformed — ignored');return null}
 const sig=orderSig(list);
 if(rec.sig.length!==sig.length||rec.sig.some((n,i)=>n!==sig[i]))return null; // the program changed under it: inert
 return rec.order.slice()}
/* The section's display order as a list of programmed indexes: the stored one, else the programmed order. v147: a
   section with exercises added for the day uses its per-date order when one matches; otherwise the session's order
   over the programmed cards, then the added ones (always the tail of the list) in the order added. */
function sectionOrder(D,sk,dk){dk=dk||tabDate(D.k);const list=D.secs[sk]||[],id=list.map((_,i)=>i);
 if(sk===CUSTOM_SEC)return storedOrder(dateOrderKey(dk,sk),list)||id;
 const nProg=list.findIndex(e=>e&&e._add);
 if(nProg<0)return storedOrder(sessionOrderKey(D,sk,dk),list)||id;
 const own=storedOrder(dateOrderKey(dk,sk),list);if(own)return own;
 const prog=list.slice(0,nProg);
 return (storedOrder(sessionOrderKey(D,sk,dk),prog)||prog.map((_,i)=>i)).concat(id.slice(nProg))}
function hasCustomOrder(D,sk,dk){const o=sectionOrder(D,sk,dk);return o.some((v,i)=>v!==i)}
function saveOrder(D,sk,order,dk){const list=D.secs[sk]||[];
 if(!isPermutation(order,list.length))throw new Error('saveOrder: '+JSON.stringify(order)+' is not an order of '+list.length+' cards');
 const all=loadOrders(),k=orderKey(D,sk,dk);
 if(order.every((v,i)=>v===i))delete all[k];else all[k]={sig:orderSig(list),order:order.slice()};
 return lsSet(ORDER_KEY,JSON.stringify(all))}
/* Reset clears the key the section's order comes from. v147: with exercises added for the day, the per-date order when
   there is one, else the session's (a second Reset then clears that too). */
function resetOrder(D,sk,dk){dk=dk||tabDate(D.k);const all=loadOrders();let k=orderKey(D,sk,dk);
 if(!(k in all)&&sk!==CUSTOM_SEC&&hasDayAdds(D.secs[sk]))k=sessionOrderKey(D,sk,dk);
 if(!(k in all))return true;delete all[k];return lsSet(ORDER_KEY,JSON.stringify(all))}
function swapKey(dk){return LS_NS+'swap-'+dk}
const SWAP_SLOT_RX=new RegExp('^('+EDIT_SECS.join('|')+')([0-9]+)$'); // v146: a custom workout's card is never swapped (add or remove it instead)
function loadSwaps(dk){return readList(swapKey(dk)).filter(x=>x&&SWAP_SLOT_RX.test(x.slot)&&typeof x.from=='string'&&typeof x.to=='string')}
function applySwaps(out,dk){const sw=loadSwaps(dk);if(!sw.length)return out;let secs=null;
 for(const x of sw){const m=SWAP_SLOT_RX.exec(x.slot),cur=secs||out.secs,list=cur[m[1]],i=+m[2];
  if(!list||!list[i]||list[i].n!==x.from)continue; // inert: the slot no longer holds what was swapped out
  const lib=exLibrary().get(x.to);
  if(!lib){console.error('swap '+dk+' '+x.slot+': "'+x.to+'" is not an exercise in the program — not applied');continue}
  const orig=list[i];
  if(!secs)secs={...out.secs};secs[m[1]]=secs[m[1]].slice();
  secs[m[1]][i]={...lib,rx:orig.rx&&isTimed(orig.n)===isTimed(x.to)?orig.rx:lib.rx,_swapFor:orig._swapFor||orig.n}}
 return secs?{...out,secs}:out}

/* ───────── CUSTOM WORKOUT (v146) ─────────
   DJ: "a custom button so I can input whatever workout, like yesterday where I followed a friend's routine".
   dj-custom-YYYY-MM-DD = {v:1, ex:[exercise names], name?, mode:'replace'|'add', was?, at, src?}, never pruned (old
   dates keep resolving), mirrored by the device push. Resolved at READ time by dayObj, like a swap: the names become
   the CUSTOM_SEC section (each one from exLibrary(), so load type, rx, targets and the "last" line work as for any
   lift); card ids are day + CUSTOM_SEC + index, and sets stay ordinary dj-workout-log rows {date, day:<weekday>,
   exercise…}, so nothing about stored sets changes. mode 'replace' = the reserved pick dj-session-<date> =
   CUSTOM_SESSION_ID: every other exercise section of the day is blanked (cardio stays) and the day reads as the
   custom workout; `was` keeps the pick it replaced so Cancel / "keep the program too" can put it back. mode 'add' =
   the program day as resolved, plus the Custom tab. The PICK decides replace (a stored mode that disagrees is
   rewritten by setCustomMode/setGymSession, the only writers). validCustomSession is the ONE validator for the UI,
   the loader and the inbox (custom-session, app/sync.js). */
const CUSTOM_MODES=['replace','add'];
function customKey(dk){return LS_NS+'custom-'+dk}
/* An exercise name a stored record may hold (custom workout, day edits): why not, or null. The program's own names may
   carry an em dash ("Spanish Squat — isometric hold"), so the rule is the HTML-safe one, not USER_EX_NAME_RX. */
function exNameProblem(n){
 return typeof n!='string'||n.trim()!==n||n.length<2||n.length>60||!USER_EX_RX_RX.test(n)?'exercise '+JSON.stringify(n)+' is not a 2–60 character name without quotes, backslashes or < > &':null}
function validCustomSession(x){
 if(!x||typeof x!='object'||Array.isArray(x))return 'not an object';
 if(x.v!==1)return 'v must be 1';
 if(!Array.isArray(x.ex)||x.ex.length>CUSTOM_MAX_EX)return 'ex must be a list of at most '+CUSTOM_MAX_EX+' exercise names';
 const seen=new Set();
 for(const n of x.ex){
  const bad=exNameProblem(n);if(bad)return bad;
  if(seen.has(n))return '"'+n+'" is listed twice';seen.add(n)}
 if(x.name!=null&&!(typeof x.name=='string'&&x.name.trim()===x.name&&x.name.length>=1&&x.name.length<=40&&USER_EX_RX_RX.test(x.name)))return 'the name can be up to 40 characters, without quotes, apostrophes, backslashes or < > &';
 if(!CUSTOM_MODES.includes(x.mode))return 'mode must be '+CUSTOM_MODES.join(' or ');
 if(x.was!=null&&!(typeof x.was=='string'&&x.was&&x.was!==CUSTOM_SESSION_ID))return 'was must be the session id it replaced';
 if(typeof x.at!='string'||!x.at)return 'at must be a timestamp';
 if(x.src!=null&&typeof x.src!='string')return 'src must be text';
 return null}
/* The date's record, or null (none, or malformed: console error, ignored — the day shows its program). */
function loadCustom(dk){const k=customKey(dk);if(localStorage.getItem(k)===null)return null;
 const x=readObj(k),why=isQuarantined(k)?'unreadable (quarantined)':validCustomSession(x);
 if(why){console.error(k+' ignored: '+why);return null}
 return x}
function saveCustom(dk,rec){const why=validCustomSession(rec);if(why)throw new Error('saveCustom '+dk+': '+why);return lsSet(customKey(dk),JSON.stringify(rec))}
/* Switch a date's custom workout between replacing the day and sitting beside it. Replace stores the current pick
   in `was` and picks CUSTOM_SESSION_ID; add puts `was` back (or clears the pick). false = no record / not saved. */
function setCustomMode(dk,mode){const rec=loadCustom(dk);if(!rec||!CUSTOM_MODES.includes(mode))return false;
 const cur=pickedSession(dk),r={...rec,mode};delete r.was;
 if(mode==='replace'){const was=cur===CUSTOM_SESSION_ID?rec.was:cur;if(was)r.was=was}
 if(!saveCustom(dk,r))return false;
 if(mode==='replace')return lsSet(sessKey(dk),CUSTOM_SESSION_ID);
 if(cur===CUSTOM_SESSION_ID){if(rec.was)return lsSet(sessKey(dk),rec.was);localStorage.removeItem(sessKey(dk))}
 return true}
/* Drop a date's custom workout (Cancel, only while it has no exercises): the replaced pick comes back. */
function clearCustom(dk){const rec=loadCustom(dk);
 if(pickedSession(dk)===CUSTOM_SESSION_ID){if(rec&&rec.was){if(!lsSet(sessKey(dk),rec.was))return false}else localStorage.removeItem(sessKey(dk))}
 localStorage.removeItem(customKey(dk));
 const all=loadOrders(),k=customOrderKey(dk);if(k in all){delete all[k];return lsSet(ORDER_KEY,JSON.stringify(all))}
 return true}
function applyCustom(out,dk){const rec=loadCustom(dk),replace=pickedSession(dk)===CUSTOM_SESSION_ID;
 if(!rec){if(replace)console.error(sessKey(dk)+' is "'+CUSTOM_SESSION_ID+'" but '+customKey(dk)+' holds no custom workout — showing the program day');return out}
 const lib=exLibrary(),list=rec.ex.map(n=>{const e=lib.get(n);
  if(!e)console.error(customKey(dk)+': "'+n+'" is not in the program or dj-user-exercises — shown without its load type or rx');
  return {...(e||{n,rx:[''],t:[]}),_cust:true}});
 if(!replace)return {...out,secs:{...out.secs,[CUSTOM_SEC]:list},_custom:rec};
 const secs={...out.secs};SECTIONS.forEach(s=>{if(!s.special)secs[s.k]=s.custom?list:[]}); // warm-up and stretch go too: the routine is his whole session
 return {...out,secs,focus:rec.name||'Custom workout',map:[...new Set(rec.ex.map(primaryRegion).filter(Boolean))],
  note:'Custom workout in place of the program today: each exercise\'s target and "last" line come from its own history, and the session rotation carries on from the last program session.',
  _sess:CUSTOM_SESSION_ID,_custom:rec}}

/* ───────── DAY EDITS (v147) ─────────
   DJ: add an exercise to a programmed day, and take one off it, for today only (a permanent change is a new program
   epoch). dj-dayedit-YYYY-MM-DD = {v:1, add:[{sec, n, at, src?}], rm:[{slot, n, sess, at, src?}]}, never pruned,
   mirrored by the device push; the key is removed when both lists are empty. Resolved at READ time by dayObj, like a
   swap: an add appends {...library entry, _add:true} to its section (so ids are day + section + index and a set is an
   ordinary dj-workout-log row); a removal marks the slot's entry _rm (it stays in the list, so no id ever shifts, notes
   keep resolving, and the card collapses to a "removed for today · ↩ undo" row). An add whose name is already in the
   day, or a removal whose slot no longer holds that name, is inert. Sets already logged stay in the log, history,
   CSV, Sheet and targets. A custom workout that replaces the day leaves its day edits inert. validDayEdit is the ONE
   validator for the UI, the loader and the inbox (day-edit, app/sync.js). */
function dayEditKey(dk){return LS_NS+'dayedit-'+dk}
function validDayEdit(x){
 if(!x||typeof x!='object'||Array.isArray(x))return 'not an object';
 if(x.v!==1)return 'v must be 1';
 if(!Array.isArray(x.add)||x.add.length>DAY_EDIT_MAX_ADD)return 'add must be a list of at most '+DAY_EDIT_MAX_ADD+' exercises';
 if(!Array.isArray(x.rm)||x.rm.length>DAY_EDIT_MAX_RM)return 'rm must be a list of at most '+DAY_EDIT_MAX_RM+' removals';
 const obj=v=>!!v&&typeof v=='object'&&!Array.isArray(v),txt=v=>typeof v=='string'&&!!v,names=new Set(),slots=new Set();
 for(const a of x.add){
  if(!obj(a))return 'every add must be an object';
  if(!EDIT_SECS.includes(a.sec))return 'add sec must be one of '+EDIT_SECS.join(', ');
  const bad=exNameProblem(a.n);if(bad)return bad;
  if(names.has(a.n))return '"'+a.n+'" is added twice';names.add(a.n);
  if(!txt(a.at))return 'every add needs at (a timestamp)';
  if(a.src!=null&&typeof a.src!='string')return 'src must be text'}
 for(const r of x.rm){
  if(!obj(r))return 'every rm must be an object';
  if(typeof r.slot!='string'||!SWAP_SLOT_RX.test(r.slot))return 'rm slot '+JSON.stringify(r.slot)+' is not a section key + index';
  const bad=exNameProblem(r.n);if(bad)return bad;
  if(slots.has(r.slot))return 'slot '+r.slot+' is removed twice';slots.add(r.slot);
  if(!(r.sess===null||txt(r.sess)))return 'rm sess must be a session id or null';
  if(!txt(r.at))return 'every rm needs at (a timestamp)';
  if(r.src!=null&&typeof r.src!='string')return 'src must be text'}
 return null}
/* The date's record, or null (none, or malformed: console error, ignored — the day shows its program). */
function loadDayEdit(dk){const k=dayEditKey(dk);if(localStorage.getItem(k)===null)return null;
 const x=readObj(k),why=isQuarantined(k)?'unreadable (quarantined)':validDayEdit(x);
 if(why){console.error(k+' ignored: '+why);return null}
 return x}
function saveDayEdit(dk,rec){const why=validDayEdit(rec);if(why)throw new Error('saveDayEdit '+dk+': '+why);
 if(!rec.add.length&&!rec.rm.length){localStorage.removeItem(dayEditKey(dk));return true}
 return lsSet(dayEditKey(dk),JSON.stringify(rec))}
/* Every exercise name in a resolved day's exercise sections (a removed card's too). */
function dayNames(D){const s=new Set();SECTIONS.filter(x=>!x.chkOnly&&!x.special).forEach(x=>(D.secs[x.k]||[]).forEach(e=>{if(e&&e.n)s.add(e.n)}));return s}
/* The names swapped out of a resolved day (each comes back with that swap's ↩ undo). Adds resolve BEFORE swaps, so an
   add of one of these would be inert: the UI and the inbox refuse it instead. */
function swappedOutNames(D){const s=new Set();EDIT_SECS.forEach(k=>(D.secs[k]||[]).forEach(e=>{if(e&&e._swapFor)s.add(e._swapFor)}));return s}
function applyDayAdds(out,dk){const rec=loadDayEdit(dk);if(!rec)return out;
 if(out._sess===CUSTOM_SESSION_ID)return out; // the custom workout replaced the day: its program edits are inert
 const lib=exLibrary(),taken=dayNames(out),secs={...out.secs};
 for(const a of rec.add){
  if(taken.has(a.n))continue; // inert: already in the day
  const e=lib.get(a.n);
  if(!e)console.error(dayEditKey(dk)+': added "'+a.n+'" is not in the program or dj-user-exercises — shown without its load type or rx');
  secs[a.sec]=[...(secs[a.sec]||[]),{...(e||{n:a.n,rx:[''],t:[]}),_add:true}];taken.add(a.n)}
 return {...out,secs,_edit:rec}}
function applyDayRemovals(out,dk){const rec=loadDayEdit(dk);if(!rec||!rec.rm.length)return out;let secs=null;
 for(const x of rec.rm){const m=SWAP_SLOT_RX.exec(x.slot),list=(secs||out.secs)[m[1]],i=+m[2];
  if(!list||!list[i]||list[i].n!==x.n||list[i]._rm)continue; // inert: the slot no longer holds what was removed
  if(!secs)secs={...out.secs};if(secs[m[1]]===out.secs[m[1]])secs[m[1]]=secs[m[1]].slice();
  secs[m[1]][i]={...list[i],_rm:true}}
 return secs?{...out,secs}:out}
/* How many of a section's cards are live (not removed for the day): the tab's count. */
function liveCount(list){return (list||[]).filter(e=>!(e&&e._rm)).length}
/* Fail-loud config guard (runs after WEEK_OVERRIDES so it can validate override days). Bad rx
   lengths render a silent wrong-week prescription; a malformed override from/to silently never
   activates — both should shout, not slip. */
(function sanityCheck(){
 ['bw','bfPct','lean'].forEach(k=>{if(!(typeof (PROFILE.scan||{})[k]=='number'&&isFinite(PROFILE.scan[k])))cfgFail('PROFILE.scan.'+k+' must be a number — the Goal card bars read it.')});
 (PROFILE.sampleDay.items||[]).forEach(i=>{if(!MACROS.every(k=>typeof i[k]=='number'&&isFinite(i[k])))cfgFail('PROFILE.sampleDay item "'+i.n+'" needs numeric kcal, p, c and f — the Fuel section totals are computed from them.')});
 if(!(GOAL.bw>0&&GOAL.bfPct>0&&GOAL.bfPct<100))cfgFail('GOAL needs bw > 0 and 0 < bfPct < 100 — the Goal card bars read it.');
 if(PHW.length!==PHASES.length)cfgFail('PHW has '+PHW.length+' entries but PHASES has '+PHASES.length+' — every phase needs a week count.');
 // v186: roles name a phase once; the hold names a real role; only a base day can rotate, and only with variants
 const roles=PHASES.map(p=>p&&p.role).filter(r=>r!=null);
 if(new Set(roles).size!==roles.length)cfgFail('PHASES: a role is given to more than one phase ('+roles.join(', ')+').');
 if(HOLD_AT_ROLE!=null&&phaseByRole(HOLD_AT_ROLE)<0)cfgFail('HOLD_AT_ROLE "'+HOLD_AT_ROLE+'" is no phase\'s role — the programme follows the calendar instead.');
 if(DAYS.some(d=>d.rotate)&&!MON_VARIANTS.length)cfgFail('A day has rotate:true but MON_VARIANTS is empty.');
 BASE_EPOCHS.slice(1).forEach((ep,i)=>(ep.days||[]).forEach(d=>{if(d.rotate)cfgFail('BASE_EPOCHS['+(i+1)+'] '+d.k+': rotate is for the first epoch (MON_VARIANTS belongs to it).')}));
 // v186: the routine copy and tolerances the engine shows come from PROFILE
 const str=k=>typeof PROFILE[k]=='string'&&PROFILE[k].length>0;
 ['finisher','weighInDay'].forEach(k=>{if(!str(k))cfgFail('PROFILE.'+k+' must be non-empty text.')});
 const C=PROFILE.cardio||{};
 if(!(typeof C.title=='string'&&typeof C.rulesTitle=='string'&&Array.isArray(C.activities)&&C.activities.length&&C.activities.every(a=>typeof a=='string'&&a&&!/['"<>&]/.test(a))))cfgFail('PROFILE.cardio needs title, rulesTitle and activities (plain names, no quotes or markup).');
 const V=PROFILE.verdict||{};
 if(!(['proteinShortG','kcalOver','kcalUnder'].every(k=>typeof V[k]=='number'&&V[k]>=0)&&typeof V.proteinFix=='string'&&typeof V.overFix=='string'))cfgFail('PROFILE.verdict needs proteinShortG, kcalOver, kcalUnder (numbers ≥ 0), proteinFix and overFix (text).');
 const chk=(list,where)=>(list||[]).forEach(e=>{if(e&&Array.isArray(e.rx)&&e.rx.length!==1&&e.rx.length!==PHASES.length)cfgFail('"'+e.n+'" ('+where+'): '+e.rx.length+' rx entries — needs 1 or '+PHASES.length+'.')});
 if(DAYS.length!==7||new Set(DAYS.map(d=>d.k)).size!==7||DAYS.some(d=>!WD_KEYS.includes(d.k)))cfgFail('DAYS must list the 7 weekday keys once each — tabDate() derives the week from DAYS[0].k.');
 if(!Array.isArray(BASE_EPOCHS)||!BASE_EPOCHS.length||BASE_EPOCHS[0].from!=='')cfgFail('BASE_EPOCHS must be a non-empty list whose first epoch has from:"".');
 (BASE_EPOCHS||[]).forEach((ep,i)=>{
  if(i&&(!DATE_RX.test(ep.from||'')||ep.from<=BASE_EPOCHS[i-1].from))cfgFail('BASE_EPOCHS['+i+'].from "'+ep.from+'" must be YYYY-MM-DD and after the previous epoch.');
  if(!Array.isArray(ep.days)||!Array.isArray(ep.why))cfgFail('BASE_EPOCHS['+i+'] needs days[] and why[].');
  (ep.days||[]).forEach(d=>Object.entries(d.secs).forEach(([sname,l])=>chk(l,(i?'v'+(i+1)+' ':'')+d.k+'/'+sname)));
  // a weekday that names a default session must BE that session: same secs object, a live id, a picker to change it
  (ep.days||[]).forEach(d=>{if(d.sess==null)return;const S=GYM_SESSIONS.find(s=>s.id===d.sess),where='BASE_EPOCHS['+i+'] '+d.k;
   if(!S){cfgFail(where+'.sess "'+d.sess+'" is not a live GYM_SESSIONS id.');return}
   if(d.secs!==S.secs)cfgFail(where+' must share session "'+S.id+'"\'s secs by reference, or the day and its chip drift apart.');
   if((S.avoid||[]).includes(d.k))cfgFail(where+' defaults to "'+S.id+'", whose avoid list excludes '+d.k+'.');
   if(!ep.sessionPicker)cfgFail(where+' names a default session but the epoch has no sessionPicker to change it.')})});
 // session ids are what a stored pick resolves by — one meaning each, forever
 const seen={};[...GYM_SESSIONS,GYM_REST,...GYM_SESSIONS_LEGACY].forEach(s=>{
  if(seen[s.id])cfgFail('Gym session id "'+s.id+'" is declared twice — a stored pick would resolve ambiguously.');seen[s.id]=1;
  (s.avoid||[]).forEach(w=>{if(!WD_KEYS.includes(w))cfgFail('Gym session "'+s.id+'" avoid: "'+w+'" is not a weekday key ('+WD_KEYS.join('/')+').')})});
 if(seen[CUSTOM_SESSION_ID])cfgFail('Gym session id "'+CUSTOM_SESSION_ID+'" is reserved for the custom workout (CUSTOM_SESSION_ID) — rename the session.');
 // v146: one custom section, never in the program (the custom workout fills it), and an `always` section last (the empty-day fallback)
 const cust=SECTIONS.filter(s=>s.custom);
 if(cust.length!==1||cust[0].special||cust[0].chkOnly)cfgFail('SECTIONS needs exactly one `custom` section (not special, not chkOnly) — the custom workout renders in it.');
 if(!SECTIONS[SECTIONS.length-1].always)cfgFail('The last SECTIONS entry must be `always` (cardio) — a day with no exercises opens on it.');
 const progDays=[...(BASE_EPOCHS||[]).flatMap(ep=>ep.days||[]),...GYM_SESSIONS,...GYM_SESSIONS_LEGACY,GYM_REST,...WEEK_OVERRIDES.flatMap(o=>Object.values(o.days||{}))];
 if(CUSTOM_SEC&&progDays.some(d=>d&&d.secs&&d.secs[CUSTOM_SEC]!==undefined))cfgFail('The program defines secs.'+CUSTOM_SEC+', the custom workout\'s own section — move those exercises to another section.');
 if(!GYM_REST.lbl)cfgFail('GYM_REST needs a lbl — it labels the "No gym" chip.');
 SECTIONS.filter(s=>!s.special&&!s.custom).forEach(s=>{if(!Array.isArray((GYM_REST.secs||{})[s.k]))cfgFail('GYM_REST.secs.'+s.k+' must be an array (empty) — a rest pick blanks every section.')});
 Object.entries(LOAD_TYPES).forEach(([k,c])=>{if(c.effort!=null&&c.effort!=='sec')cfgFail('LOAD_TYPES.'+k+'.effort must be "sec" or absent.');
  if(!(typeof c.pick=='string'&&c.pick))cfgFail('LOAD_TYPES.'+k+' needs a pick label (the custom-exercise form lists it).');
  if(c.entry!=null&&!(c.plates&&LOAD_ENTRY_MODES.includes(c.entry)))cfgFail('LOAD_TYPES.'+k+'.entry must be one of '+LOAD_ENTRY_MODES.join('/')+' on a plate type, or absent.');
  if(!(typeof c.wMax=='number'&&isFinite(c.wMax)&&c.wMax>0))cfgFail('LOAD_TYPES.'+k+' needs wMax, the heaviest set it allows (v176).');
  if(!('inc' in c)||!(c.inc===null||(typeof c.inc=='number'&&isFinite(c.inc)&&c.inc>0)))cfgFail('LOAD_TYPES.'+k+' needs inc: its step when REP_CAP reps earn one, or null when it never auto-ramps (v180).')});
 if(!(Number.isInteger(REP_CAP)&&REP_CAP>0&&Array.isArray(REP_RANGE)&&REP_RANGE.length===2&&REP_RANGE.every(Number.isInteger)&&REP_RANGE[0]>0&&REP_RANGE[0]<=REP_RANGE[1]&&REP_RANGE[1]<REP_CAP))cfgFail('REP_RANGE must be [low, high] whole reps with low ≤ high < REP_CAP (v180).');
 if(!(Array.isArray(PLATE_SIZES)&&PLATE_SIZES.length&&PLATE_SIZES.every(w=>typeof w=='number'&&w>0)))cfgFail('PLATE_SIZES must list plate weights, the most used first (it is highlighted).');
 Object.entries(LD_BY_NAME).forEach(([n,t])=>{if(!LOAD_TYPES[t])cfgFail('LD_BY_NAME "'+n+'" names load type "'+t+'", which LOAD_TYPES does not define.')});
 // v193: a machine flag sits on a plate type only (the card's starting-weight line reads it with the plate base)
 Object.entries(LOAD_TYPES).forEach(([k,c])=>{if(c.machine!=null&&!(c.machine===true&&c.plates))cfgFail('LOAD_TYPES.'+k+'.machine must be true on a plate type, or absent.')});
 // v193: BASE_BY_NAME — each entry a program exercise (LD_BY_NAME) of a plate type, its starting weight 0..BASE_MAX lb
 if(!PROGRAM_BASES||typeof PROGRAM_BASES!='object'||Array.isArray(PROGRAM_BASES))cfgFail('BASE_BY_NAME must be an object {exerciseName: lb}, or left out.');
 else Object.entries(PROGRAM_BASES).forEach(([n,lb])=>{const t=LD_BY_NAME[n],w='BASE_BY_NAME "'+n+'"';
  if(!t)cfgFail(w+' is not a program exercise (no LD_BY_NAME entry) — renamed?');
  else if(!(LOAD_TYPES[t]&&LOAD_TYPES[t].plates))cfgFail(w+' is loaded as "'+t+'", which takes no plates — only a plate-loaded exercise has a starting weight.');
  if(!(typeof lb=='number'&&isFinite(lb)&&lb>=0&&lb<=BASE_MAX))cfgFail(w+' must be a weight from 0 to '+BASE_MAX+' lb (got '+JSON.stringify(lb)+').')});
 // v196: STD_BY_NAME — each entry a program exercise (LD_BY_NAME) with a load an e1RM can use, its value a STRENGTH_CLASSES key
 if(!PROGRAM_STDS||typeof PROGRAM_STDS!='object'||Array.isArray(PROGRAM_STDS))cfgFail('STD_BY_NAME must be an object {exerciseName: strength class}, or left out.');
 else Object.entries(PROGRAM_STDS).forEach(([n,k])=>{const t=LD_BY_NAME[n],w='STD_BY_NAME "'+n+'"';
  if(!t){cfgFail(w+' is not a program exercise (no LD_BY_NAME entry) — renamed?');return}
  const why=stdProblem(k,t);if(why)cfgFail(w+': '+why+'.')});
 // v201: FORM3D_BY_NAME — each entry a program exercise (LD_BY_NAME), its value a catalogue id (SHARED.FORM3D_ID_PATTERN);
 // whether the id is in the pinned catalogue is the PC's check (tools/form3d-fetch.py refuses it, the private harness pins it)
 if(!PROGRAM_FORM3D||typeof PROGRAM_FORM3D!='object'||Array.isArray(PROGRAM_FORM3D))cfgFail('FORM3D_BY_NAME must be an object {exerciseName: catalogue id}, or left out.');
 else Object.entries(PROGRAM_FORM3D).forEach(([n,id])=>{const w='FORM3D_BY_NAME "'+n+'"';
  if(!LD_BY_NAME[n])cfgFail(w+' is not a program exercise (no LD_BY_NAME entry) — renamed?');
  if(!(typeof id=='string'&&FORM3D_ID_RX.test(id)))cfgFail(w+': '+JSON.stringify(id)+' is not a catalogue id (lower-case words joined by "-").')});
 // v204: FORM_BY_NAME — each entry a program exercise (LD_BY_NAME), its value a FORM_PATTERNS key (app/config.js)
 if(!PROGRAM_FORMS||typeof PROGRAM_FORMS!='object'||Array.isArray(PROGRAM_FORMS))cfgFail('FORM_BY_NAME must be an object {exerciseName: form pattern}, or left out.');
 else Object.entries(PROGRAM_FORMS).forEach(([n,k])=>{const w='FORM_BY_NAME "'+n+'"';
  if(!LD_BY_NAME[n])cfgFail(w+' is not a program exercise (no LD_BY_NAME entry) — renamed?');
  if(!Object.prototype.hasOwnProperty.call(FORM_PATTERNS,k))cfgFail(w+': "'+k+'" is not a form pattern ('+Object.keys(FORM_PATTERNS).join(', ')+').')});
 // v204: PROFILE.heightCm (optional) — the owner's height, so the form check can give cm and m/s
 if(PROFILE.heightCm!==undefined&&!(typeof PROFILE.heightCm=='number'&&PROFILE.heightCm>=FORM_CHECK.heightCmRange[0]&&PROFILE.heightCm<=FORM_CHECK.heightCmRange[1]))
  cfgFail('PROFILE.heightCm must be a height in cm from '+FORM_CHECK.heightCmRange[0]+' to '+FORM_CHECK.heightCmRange[1]+', or left out.');
 // v176: every program exercise has a load type, so LD_BY_NAME (+ the custom exercises) IS the library a set is checked
 // against, on the phone and by inbox.py (which reads LD_BY_NAME from the program file)
 [...programLibrary().keys()].forEach(n=>{if(!LD_BY_NAME[n])cfgFail('The program exercise "'+n+'" has no load type in LD_BY_NAME — a set logged under it would be refused.')});
 MON_VARIANTS.forEach((v,i)=>chk(v,'mon variant '+(i+1)));
 // v139: shake presets are FOODS lists — every name must be a FOODS row, every serving count positive, ids unique
 if(!Array.isArray(SHAKE_PRESETS))cfgFail('SHAKE_PRESETS must be a list ([] hides the shake chips).');
 else{const fn=new Set(FOODS.map(f=>f[0])),ids=new Set();
  SHAKE_PRESETS.forEach((sp,i)=>{const w='SHAKE_PRESETS['+i+']';
   if(!sp||typeof sp.id!='string'||!sp.id||ids.has(sp.id))cfgFail(w+' needs a unique id.');else ids.add(sp.id);
   if(!sp||typeof sp.chip!='string'||!sp.chip||typeof sp.n!='string'||!sp.n)cfgFail(w+' needs a chip label and a name (n).');
   if(!sp||!Array.isArray(sp.items)||!sp.items.length)cfgFail(w+' needs items [[FOODS name, servings], …].');
   else sp.items.forEach(it=>{if(!Array.isArray(it)||!fn.has(it[0]))cfgFail(w+': "'+(it&&it[0])+'" is not a FOODS name.');
    else if(!(typeof it[1]=='number'&&isFinite(it[1])&&it[1]>0))cfgFail(w+': "'+it[0]+'" needs a positive number of servings.')})})}
 // v137: MUSCLE_GROUPS maps body-map regions (RG, app/diagrams.js) to exercise `t` tags — the swap picker's same-muscle list
 Object.keys(RG).forEach(r=>{if(!(typeof RG_LABELS[r]=='string'&&RG_LABELS[r]))cfgFail('RG_LABELS has no label for body-map region "'+r+'".')});
 if(!MUSCLE_GROUPS||typeof MUSCLE_GROUPS!='object'||Array.isArray(MUSCLE_GROUPS))cfgFail('MUSCLE_GROUPS must be an object {region:[tags]}.');
 else{Object.keys(RG).forEach(r=>{if(!Object.prototype.hasOwnProperty.call(MUSCLE_GROUPS,r))cfgFail('body-map region "'+r+'" has no MUSCLE_GROUPS entry — the new-exercise form could not tag it (v153).')});
 Object.entries(MUSCLE_GROUPS).forEach(([r,tags])=>{if(!RG[r])cfgFail('MUSCLE_GROUPS region "'+r+'" is not a body-map region ('+Object.keys(RG).join('/')+').');
  if(!Array.isArray(tags)||!tags.length||tags.some(t=>typeof t!='string'||!t))cfgFail('MUSCLE_GROUPS.'+r+' must be a non-empty list of tag strings.')})}
 // every TARGETS key must resolve a load type, or fmtTarget can't derive its unit (rename footgun)
 Object.keys(TARGETS).forEach(n=>{if(!ldOf(n))cfgFail('TARGETS "'+n+'" has no load type in LD_BY_NAME — target unit can\'t be derived (renamed?).');
  const tg=TARGETS[n],c=LOAD_TYPES[ldOf(n)]||{}; // v180: a lift's own step / no-ramp switch
  if(tg.noRamp!==undefined&&typeof tg.noRamp!='boolean')cfgFail('TARGETS "'+n+'".noRamp must be true or false.');
  if(tg.inc!==undefined&&!(typeof tg.inc=='number'&&isFinite(tg.inc)&&tg.inc>0))cfgFail('TARGETS "'+n+'".inc must be a positive step.');
  if(tg.inc!==undefined&&c.inc===null)cfgFail('TARGETS "'+n+'" sets inc, but its load type ('+ldOf(n)+') never auto-ramps — drop the inc.');});
 WEEK_OVERRIDES.forEach((o,i)=>{
  if(!DATE_RX.test(o.from||'')||!DATE_RX.test(o.to||''))cfgFail('WEEK_OVERRIDES['+i+'] bad date range "'+o.from+'".."'+o.to+'" — need YYYY-MM-DD or it never activates.');
  Object.entries(o.days||{}).forEach(([dk,dv])=>Object.entries((dv&&dv.secs)||{}).forEach(([sname,l])=>chk(l,'override '+dk+'/'+sname)));
 });
})();

/* v186: a Why body that names a value the engine derives (TOTAL_WEEKS…) is a function, called at render. */
function whyList(){return epochFor().why.map(w=>typeof w.b==='function'?{...w,b:w.b()}:w)}



/* ───────── STATE + RENDER ───────── */
/* First-open seed (data/seed.js). A static demo has no history, so SEED fills localStorage once
   with sample sets, weigh-ins and meals; the owner's profile ships SEED=null and this is a no-op.
   One-shot via a marker key, and never overwrites a key that already holds data. */
(function seedOnce(){
 if(!SEED)return;
 try{
  if(localStorage.getItem(LS_NS+'seeded'))return;
  Object.keys(SEED).forEach(k=>{if(localStorage.getItem(k)===null)lsSet(k,typeof SEED[k]=='string'?SEED[k]:JSON.stringify(SEED[k]))});
  lsSet(LS_NS+'seeded',new Date().toISOString());
 }catch(e){console.error('seed: localStorage unavailable, demo starts empty: '+e)}})();
/* Fallback diagram lookup by name — so warmup/stretch/cardio items and a few movement blocks
   that carry a video instead of a `d:` key still show a figure. Explicit `e.d` always wins. */
function diaFor(name){if(!name)return null;for(let i=0;i<DIA_HINTS.length;i++)if(DIA_HINTS[i][0].test(name))return DIA_HINTS[i][1];return null;}
function diaKey(e){return (e&&e.d)||diaFor(e&&e.n);}
/* v163: two phases, never one variable for both. progPhase = where the programme IS (set only by resolveWeek, from
   START/PHW and the goal hold): targets, the workout summary's context, the push and the timeline read it. viewPhase =
   the phase chip the owner tapped to look at (starts equal to progPhase, back to it on a day roll): only the phase row,
   the banner and the cards' prescription text read it. */
let day="tue",progPhase=0,viewPhase=0,sec="warm";
/* Reopen where you left off TODAY (survives the reload iOS forces on returning from a reel /
   backgrounding), else default to today's actual weekday instead of always Tuesday. */
function saveView(){lsSet('dj-view',JSON.stringify({day,sec,dayKey:workoutDayKey()}))}
(function(){const v=readObj('dj-view');
 if(v.dayKey===workoutDayKey()&&DAYS.some(d=>d.k===v.day)){day=v.day;if(v.sec)sec=v.sec}
 else{const wd=["sun","mon","tue","wed","thu","fri","sat"][new Date().getDay()];if(DAYS.some(d=>d.k===wd))day=wd}})();
const done={};
/* Checkmarks persist for the DAY (keyed by local date) so they survive a reload or iOS
   suspending the PWA in the background — they used to be memory-only and cleared on every
   reload. A new day starts fresh; stale prior-day keys are pruned on load. Logged sets were
   always persisted separately (dj-workout-log); this only covers the visual ✓ circles. */
function doneKey(){return 'dj-done-'+workoutDayKey()}
function loadDone(){return readObj(doneKey())}
function saveDone(){lsSet(doneKey(),JSON.stringify(done))}
function pruneDone(){keysWithPrefix('dj-done-').forEach(k=>{if(k!==doneKey())localStorage.removeItem(k)})}
let doneDay=workoutDayKey();
(function(){pruneDone();Object.assign(done,loadDone())})();
/* If the local day rolled over while the app stayed open/backgrounded (iOS keeps PWAs alive for
   days), the in-memory checks belong to YESTERDAY — clear them, re-prune, and re-resolve the
   week/schedule so nothing bleeds into today's key. Called from chk() + on foreground.
   v166: the roll also moves the view. If the Workout tab was on the old today, it moves to the new today (its default
   section) and is saved, so the app open overnight shows today, not yesterday; a tab picked on purpose (not the old
   today) stays where it is. The caller re-renders (renderAfterRoll in main.js). */
function dayRoll(){const t=workoutDayKey();if(t===doneDay)return false;
 const wasToday=wdKeyOf(doneDay);
 doneDay=t;for(const k in done)delete done[k];for(const k in plateState)delete plateState[k];pruneDone();resolveWeek();
 const nowToday=wdKeyOf(t);
 if(day===wasToday&&DAYS.some(d=>d.k===nowToday)){day=nowToday;sec=defaultSec(dayObj(day));saveView()}
 return true}

/* Current program week (0-based) + phase, derived from START/PHW. Global on purpose (targets, hero,
   timeline). resolveWeek() so the day-roll hook can re-run it without a reload; called at
   init so it's set before the first renderWorkoutStats(). It writes no program data: the Monday
   rotation resolves per date in dayObj(). */
let wkNow=0;
function resolveWeek(){
 wkNow=progWeekOf(workoutDayKey());
 progPhase=(()=>{let c=0;for(let i=0;i<PHW.length;i++){c+=PHW[i];if(wkNow<c)return i}return PHW.length-1})();
 if(progPhase>=PHASES.length)progPhase=PHASES.length-1; // clamp if PHW/PHASES mismatch (cfgFail already fired)
 if(HOLD_AT_PHASE!=null&&progPhase>HOLD_AT_PHASE)progPhase=HOLD_AT_PHASE; // goal-gated hold — never ramp past Build into Peak/Taper while the goal is open
 viewPhase=progPhase; // a preview never outlives the day it was opened on
}
resolveWeek();
/* Timeline marker week: while the program HOLDS, wkNow keeps running past the held phase's
   calendar band — pin the marker to the last week of that band so the bar can't show "Taper"
   while the banner says Build. Unheld → the real week. */
function tlWeek(){return (HOLD_AT_PHASE!=null&&progPhase===HOLD_AT_PHASE&&HOLD_END_WEEK!=null)?Math.min(wkNow,HOLD_END_WEEK):wkNow}

const _scroll={};
/* v141: four pages — Home · Workout (pg-plan) · Meals (pg-log) · Money. Why and Fuel were folded into Home;
   any other page id (an old link, a stale call) lands on Home instead of throwing. The nav button is the one
   whose onclick names the page when the caller didn't pass it. */
const PAGES=['home','plan','log','money'];
/* v171: each tab names its page in data-page (it used to be matched by the text of its onclick handler) */
function navButton(p){return Array.from(document.querySelectorAll("nav button")).find(b=>b.dataset.page===p)||null}
/* v208: the lens under the selected tab. The bar has three or four tabs (Money only with the PC), so its place is counted
   from the tabs that show; app/money.js calls this too when it reveals Money. */
function moveLens(){const lens=document.querySelector("nav .lens");if(!lens)return;
 const tabs=Array.from(document.querySelectorAll("nav button")).filter(b=>b.style.display!=='none');
 lens.style.setProperty('--tabs',tabs.length);lens.style.setProperty('--tab',Math.max(0,tabs.findIndex(b=>b.classList.contains('on'))))}
function nav(p,btn){if(!PAGES.includes(p)){p='home';btn=null}
 const cur=document.querySelector(".pg.on");if(cur)_scroll[cur.id]=window.scrollY; // remember where you were on the page you're leaving
 document.querySelectorAll(".pg").forEach(e=>e.classList.remove("on"));$("pg-"+p).classList.add("on");
 document.querySelectorAll("nav button").forEach(b=>{b.classList.remove("on");b.removeAttribute('aria-current')});btn=btn||navButton(p);if(btn){btn.classList.add("on");btn.setAttribute('aria-current','page')}moveLens()
 if(p==='money'){openMoney();openCar()} // v128: re-read the budget sheet each time the tab opens (server caches 60 s); v150: + car-state.json
 if(p!=='plan')closeForm3d(); // v201: the 3D demo lives on the Workout page only
 if(p==='home'){renderWorkoutStats();renderGameCards();renderForm3dOffline()} // v195: and the game cards; refresh the workout history here (moved off the set-logging hot path) — it was rebuilding an invisible tab on every "+ Set"
 window.scrollTo(0,_scroll['pg-'+p]||0)}

function renderPhaseRow(){$("phrow").innerHTML=PHASES.map((p,i)=>`<button class="${i==viewPhase?'on':''}" onclick="setPhase(${i})">${p.n.split(" · ")[0]}</button>`).join("");
 const p=PHASES[viewPhase];$("pban").style.background=p.bg;$("pban").style.borderColor=p.bd;$("pban").innerHTML=`<b style="color:${p.c}">${p.n}</b> <span style="color:var(--mu)">· ${p.d}</span><br>${p.t}`+phasePreviewHtml()}
/* v163: while the chip shows another phase than the programme's, the banner says it is a preview. */
function phasePreviewHtml(){if(viewPhase===progPhase)return '';const P=PHASES[progPhase];
 return `<div class="pprev" role="status">Preview — the programme is in <b>${P.n}</b>; the 🎯 targets follow it. <button type="button" class="pprevb" onclick="setPhase(progPhase)">Back to ${P.n.split(" · ")[0]}</button></div>`}
function setPhase(i){viewPhase=i;renderPhaseRow();renderContent()}

function renderDayRow(){$("dayrow").innerHTML=DAYS.map(d=>`<button class="${d.k==day?'on':''}" onclick="setDay('${d.k}')">${d.l}</button>`).join("")}
function setDay(k){day=k;sec=defaultSec(dayObj(k));
 renderDayRow();renderDay();saveView()}

function renderDay(){
 const D=dayObj(day);
 $("dfocus").textContent=D.focus;
 $("dmeta").textContent="⏰ "+D.time+" · finish: "+(D.fin||PROFILE.finisher); // v186: the default finisher is PROFILE copy
 $("mmap").innerHTML=bodyMapHtml(D.map,mapAlso(D));
 const tt=$("sessRow");
 /* v114: on TODAY's tab, in an epoch with sessionPicker, this row is the gym-session picker — tap
    whichever session you're doing, on whatever day you're in the gym. A weekday that names a default
    session (`sess`) lights it; on a day without one, the un-picked state marks nextSession() so the
    rotation self-advances. GYM_REST's chip on a default day STORES the skip (history shows it); on a
    day without a default it just clears the pick. Hidden everywhere else. */
 if(isTodayTab()&&epochFor().sessionPicker){
  const eff=pickedSession()||D.sess||null,sug=eff?null:nextSession();
  tt.style.display="flex";
  tt.innerHTML=GYM_SESSIONS.map(s=>`<button class="${eff===s.id?'on':''}" onclick="setGymSession('${s.id}')">${s.lbl}${s.id===sug?' ·next':''}</button>`).join('')
   +`<button class="${!eff||eff===GYM_REST.id?'on':''}" onclick="setGymSession('${D.sess?GYM_REST.id:''}')">${GYM_REST.lbl}</button>`;
 }
 else tt.style.display="none";
 const tabs=segTabs(D);
 if(!tabs.some(t=>t[0]==sec))sec=tabs.length?tabs[0][0]:"str"; // parked section gone (e.g. a window reverted under an open app) → jump to first live tab
 renderSegRow(D);
 $("dnote").innerHTML="⚠️ "+D.note;
 renderCustomBar();
 renderContent()}
/* The section tabs: [key, label, cards, live cards]. A tab stays while it has any card (v147: even when every card is
   removed for the day, so the undo stays reachable); v146: a started custom workout keeps its tab while still empty. */
function segTabs(D){const S=D.secs;
 return SECTIONS.map(s=>[s.k,s.lbl,(S[s.k]||[]).length,liveCount(S[s.k])]).filter(t=>t[2]||SECTIONS.find(s=>s.k==t[0]).always||(t[0]===CUSTOM_SEC&&D._custom))}
/* The tab row alone (v147: a remove/undo refreshes the counts without re-rendering the cards). The count is the live
   cards; none shows no "(0)". */
function renderSegRow(D){D=D||dayObj(day);
 $("segrow").innerHTML=segTabs(D).map(t=>{const col=SECTIONS.find(x=>x.k==t[0]).col;
  return `<button class="${sec==t[0]?'on':''}" style="--dot:${col}" onclick="setSec('${t[0]}')">${t[1]}${t[3]?' ('+t[3]+')':''}</button>`}).join("")}
function setSec(s){sec=s;renderDay();saveView()}

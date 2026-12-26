/* app/summary.js — v144 post-workout summary. The phone writes what the PC cannot compute itself
   (dj-workout-ctx: today's lifts with their targets from the same targetFor() the cards show, the phase, goal,
   day targets and shake presets); workout-summary.py (PC, headless Claude) answers with a `workout-summary` inbox
   entry, which lands in dj-workout-summaries and renders as a card at the top of Home. Model text is always
   escaped. */
const WORKOUT_CTX_KEY=LS_NS+'workout-ctx',WORKOUT_SUMMARIES_KEY=LS_NS+'workout-summaries';

/* ── The context (dj-workout-ctx, one, overwritten, today only) ──
   Written on every set logged or deleted and on End Workout (endedAt). opts.setAt = the moment a set was
   logged (lastSetAt); without it the previous lastSetAt is kept. */
function holdReason(name){const h=(TARGETS[name]||{}).hold;return typeof h=='string'?h:h?'hold':null}
function workoutCtxLifts(D){const out=[];
 SECTIONS.filter(x=>!x.chkOnly&&!x.special).forEach(x=>(D.secs[x.k]||[]).forEach((e,i)=>{
  if(!e||e._rm||!Array.isArray(e.rx)||!ldOf(e.n))return; // a programmed, loadable exercise (warm-ups carry no rx); v147: not one removed for today
  const t=targetFor(e.n,x.k),rx=e.rx[progPhase]||e.rx[0]||''; // v163: the programme's phase, not a previewed chip
  out.push({slot:x.k+i,sec:x.k,exercise:e.n,...(e._swapFor?{swapFor:e._swapFor}:{}),...(e._add?{added:true}:{}),rx:String(rx).replace(/<[^>]*>/g,''),ld:ldOf(e.n),
   timed:isTimed(e.n),hold:holdReason(e.n),target:t?{kind:t.kind,weight:t.weight,unit:t.unit,text:t.text}:null})}));
 return out}
function writeWorkoutCtx(opts){opts=opts||{};
 const date=localDayKey(),wd=wdKeyOf(date),D=dayObj(wd,date);
 let prev;try{prev=JSON.parse(localStorage.getItem(WORKOUT_CTX_KEY)||'null')}catch(e){prev=null}
 const same=prev&&prev.date===date;
 /* v146: a custom workout that replaced the program says so (its name, or true): the PC then treats the session as
    off-program (no "next time this session" carry-over). One kept beside the program changes nothing here. */
 const ctx={v:1,date,day:wd,sess:D._sess||D.sess||null,focus:D.focus||'',note:String(D.note||'').replace(/<[^>]*>/g,''),
  ...(D._sess===CUSTOM_SESSION_ID?{custom:D._custom.name||true}:{}),
  name:PROFILE.name,phase:{i:progPhase,n:(PHASES[progPhase]||{}).n||'',held:HOLD_AT_PHASE!=null},week:wkNow,goal:GOAL,repCap:REP_CAP,
  dayTargets:DAY_TARGETS,nutrients:NUTRIENTS.map(nu=>({k:nu.k,label:nu.label,tgt:nu.tgt,kind:nu.kind})),
  shakes:SHAKE_PRESETS.filter(shakeUsable).map(sp=>({id:sp.id,n:sp.n,...pick4(shakeMacros(sp))})),
  lifts:workoutCtxLifts(D),
  ...removedCtx(D), // v147: present only when something was removed for today (the context is unchanged without day edits)
  lastSetAt:opts.setAt||(same?prev.lastSetAt:null)||null,
  endedAt:opts.ended?new Date().toISOString():(same?prev.endedAt:null)||null};
 return lsSet(WORKOUT_CTX_KEY,JSON.stringify(ctx))}
/* v147: the exercises removed from today's program on purpose — {removed:[{slot, exercise}]}, or {} when none. */
function removedCtx(D){const removed=[];
 EDIT_SECS.forEach(sk=>(D.secs[sk]||[]).forEach((e,i)=>{if(e&&e._rm)removed.push({slot:sk+i,exercise:e.n})}));
 return removed.length?{removed}:{}}
function pick4(m){return {kcal:m.kcal,p:m.p,c:m.c,f:m.f}}

/* ── The summaries (inbox type workout-summary → dj-workout-summaries, newest first, one per id) ── */
const SUMMARY_LISTS=['progress','improve','add','next','flags'];
function summaryText(v){return typeof v=='string'&&v.trim()&&v.length<=SUMMARY_LIMITS.chars}
function summaryList(v){return Array.isArray(v)&&v.length<=SUMMARY_LIMITS.items&&v.every(summaryText)}
/* The entry's shape, or why it is not one (the PC validates too; this keeps a bad entry off the screen). */
function summaryProblem(e){
 if(typeof e.id!='string'||!/^ws-/.test(e.id))return 'id';
 const s=e.sections;if(!s||typeof s!='object')return 'sections';
 if(!summaryText(s.headline))return 'headline';
 if(!summaryText(s.goal))return 'goal';
 for(const k of SUMMARY_LISTS)if(!summaryList(s[k]))return k;
 if(!s.food||typeof s.food!='object'||!summaryText(s.food.verdict)||!summaryList(s.food.changes))return 'food';
 if(!Number.isInteger(e.sets)||e.sets<0)return 'sets';
 return null}
function loadWorkoutSummaries(){const a=lsJSON(WORKOUT_SUMMARIES_KEY);return Array.isArray(a)?a:[]}
/* Store one inbox entry. false = malformed (console error; the caller marks it imported so it never retries). */
function storeWorkoutSummary(e){const why=summaryProblem(e);
 if(why){console.error('shared-log: workout-summary '+e.id+' malformed ('+why+') — ignored');return false}
 const s=e.sections,keep={id:e.id,date:e.date,day:typeof e.day=='string'?e.day:'',sess:typeof e.sess=='string'?e.sess:null,sets:e.sets,
  model:typeof e.model=='string'?e.model:'',at:typeof e.at=='string'?e.at:'',
  sections:{headline:s.headline,goal:s.goal,food:{verdict:s.food.verdict,changes:s.food.changes.slice()},...Object.fromEntries(SUMMARY_LISTS.map(k=>[k,s[k].slice()]))}};
 const all=loadWorkoutSummaries().filter(x=>x&&x.id!==e.id);all.push(keep);
 all.sort((a,b)=>(b.date+b.at).localeCompare(a.date+a.at));
 return lsSet(WORKOUT_SUMMARIES_KEY,JSON.stringify(all.slice(0,WORKOUT_SUMMARY_CAP)))}

/* ── The card (Home, #summarySlot) ── */
const SUMMARY_HEADS=[['progress','Progress','var(--gr)'],['improve','Improve','var(--ye)'],['add','Add next time','var(--cy)'],['next','Next session','var(--pu)']];
function summaryListHtml(items){return items.length?`<ul class="wsl">${items.map(t=>`<li>${escHtml(t)}</li>`).join('')}</ul>`:''}
function summaryBodyHtml(x){const s=x.sections;
 return SUMMARY_HEADS.filter(([k])=>s[k].length).map(([k,l,c])=>`<div class="wsh" style="color:${c}">${l}</div>${summaryListHtml(s[k])}`).join('')
  +`<div class="wsh" style="color:var(--or)">Goal</div><div class="small wsp">${escHtml(s.goal)}</div>`
  +`<div class="wsfood"><div class="wsh" style="color:var(--or)">Food</div><div class="small wsp">${escHtml(s.food.verdict)}</div>${summaryListHtml(s.food.changes)}</div>`
  +(s.flags.length?`<div class="wsh" style="color:var(--rd)">Flags</div>${summaryListHtml(s.flags)}`:'')}
function renderSummaryCard(){const el=$("summarySlot");if(!el)return;
 const all=loadWorkoutSummaries().filter(x=>!summaryProblem(x)),st=serverHas('summary')?summaryStatusLine(loadSummaryState()):'';
 if(!all.length&&!st){el.innerHTML='';return}
 const [last,...older]=all;
 el.innerHTML=`<div class="card wscard"><div class="stitle" style="color:var(--gr)">Workout summary${last?` · <span style="color:var(--mu)">${escHtml(fmtHistDate(last.date))} · ${last.sets} set${last.sets==1?'':'s'}</span>`:''}</div>`
  +(st?`<div class="small" style="color:var(--ye);margin-bottom:8px">${escHtml(st)}</div>`:'')
  +(last?`<div class="wshl">${escHtml(last.sections.headline)}</div>${summaryBodyHtml(last)}`:'')
  +(older.length?`<details class="wsold"><summary>Earlier summaries (${older.length})</summary>${older.map(x=>`<details class="wsitem"><summary>${escHtml(fmtHistDate(x.date))} · ${escHtml(x.sections.headline)}</summary>${summaryBodyHtml(x)}</details>`).join('')}</details>`:'')
  +`</div>`}

/* ── The PC's status (summary-state.json, network-only; last copy in the non-dj key ws-state) ── */
function loadSummaryState(){try{return JSON.parse(localStorage.getItem('ws-state')||'null')}catch(e){return null}}
function fetchSummaryState(){
 if(!serverHas('summary'))return Promise.resolve(null);
 return fetch('summary-state.json',{cache:'no-store'}).then(r=>r.ok?r.json():null)
  .then(s=>{if(s&&s.lastRun)lsSet('ws-state',JSON.stringify(s));return s}).catch(()=>null)}
/* One line while a summary is on its way or stuck; '' when there is nothing to say. */
function summaryStatusLine(s){
 if(!s||!s.queued)return s&&s.lastResult==='running'?'Writing your workout summary…':'';
 if(s.lastResult==='running')return 'Writing your workout summary…';
 const at=Date.parse(s.autoRetryAt||''),bo=isFinite(at)&&at>Date.now()?at:null;
 if(bo&&s.limit)return 'Workout summary waiting for the Claude limit until ~'+fmtClock(bo)+'.';
 if(s.error)return 'Workout summary failed: '+String(s.error).replace(/^claude error:\s*/,'').slice(0,120)+(bo?' · retrying ~'+fmtClock(bo):'')+'.';
 return 'Workout summary queued.'}
/* After End Workout: poll the summary's state while the app is open and pull the entry in when it lands. */
let _summaryWaitP=null;
function awaitSummary(){
 if(_summaryWaitP||!serverHas('summary'))return _summaryWaitP||Promise.resolve();
 _summaryWaitP=(async()=>{
  const before=(loadSummaryState()||{}).lastRun;
  for(let i=0;i<Math.ceil(SUMMARY_POLL_MAX_S/SUMMARY_POLL_S);i++){ // bounded by count, not the clock
   if(document.visibilityState&&document.visibilityState!=='visible')break;
   await new Promise(res=>setTimeout(res,SUMMARY_POLL_S*1000));
   const s=await fetchSummaryState();renderSummaryCard();
   if(s&&s.lastRun!==before&&s.lastResult!=='running'){await syncSharedLog();break}}
 })().finally(()=>{_summaryWaitP=null;renderSummaryCard()});
 return _summaryWaitP}

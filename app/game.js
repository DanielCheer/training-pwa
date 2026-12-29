/* app/game.js — "The Forge" (v195): the game layer's engine. Pure functions over the logs, the program data and the
   GAME config (app/config.js). No DOM, no Date.now(): `today` is always a parameter, so the harness runs it at pinned
   dates and the result is the same for the same inputs.
   The game is DERIVED, never stored: level, XP, streak and PRs are functions of
   src = {log: dj-workout-log, bw: dj-bw-log, cardio: dj-cardio-log} and today. Nothing here writes. A corrected or
   deleted set corrects the game; the history counts from the first logged set.
   Every XP event is {date, kind, xp, ref, ...detail}; the sorted list is the audit trail the ledger shows.
   Loaded after app/plan.js (isWorkSet, incFor, topSet) and app/schedule.js (ldOf, baseDaysFor, epochFor). */

/* Epley's estimated one-rep max. Callers only pass reps 1..GAME.pr.maxReps of a set that is not timed. */
function e1rm(load,reps){return load*(1+reps/30)}
/* The valid weigh-ins, oldest first (a date, a positive finite weight). */
function bwSeries(bwLog){return (Array.isArray(bwLog)?bwLog:[]).filter(e=>e&&typeof e.d=='string'&&DATE_RX.test(e.d)&&typeof e.w=='number'&&isFinite(e.w)&&e.w>0)
 .slice().sort((a,b)=>a.d<b.d?-1:a.d>b.d?1:0)}
/* Bodyweight on a date: the latest weigh-in on or before it, else the earliest one; null with no weigh-in at all
   (a bodyweight lift then has no e1RM: it is skipped, never guessed). */
function bwAt(bwLog,date){const s=Array.isArray(bwLog)&&bwLog._sorted?bwLog:bwSeries(bwLog);if(!s.length)return null;
 let w=s[0].w;for(const e of s){if(e.d<=date)w=e.w;else break}return w}
/* A set's load type: the one it was logged with, else the exercise's current one. */
function setLd(e){return e.ld||ldOf(e.exercise)||null}
/* The load an e1RM is computed on, from LOAD_TYPES flags only: per hand → × hands (GAME.load.hands, or the strength
   class's); a bodyweight type (optionalLoad) → bodyweight × bwFrac + the signed logged weight (assisted is negative);
   otherwise the logged total. null when there is none: a box height (a type whose unit is not lb), a timed type, no weight on a
   loaded type, no bodyweight for a bodyweight type, or a load that is not above 0. */
function effLoad(entry,bw,cls){const t=setLd(entry),c=(t&&LOAD_TYPES[t])||{};cls=cls||{};
 if(c.effort==='sec'||(c.unit!=null&&c.unit!=='lb')||(entry.unit!=null&&entry.unit!=='lb'))return null; // a timed type, a height (box: inches)
 const w=typeof entry.weight=='number'&&isFinite(entry.weight)?entry.weight:null;let L;
 if(c.optionalLoad){if(bw==null)return null;L=bw*(cls.bwFrac!=null?cls.bwFrac:GAME.load.bwFrac)+(w||0)}
 else if(w==null)return null;
 else if(c.perHand)L=w*(cls.hands!=null?cls.hands:GAME.load.hands);
 else L=w;
 return L>0?L:null}
/* A set's e1RM, or null: a working set, not timed, whole reps 1..maxReps, with an effective load. */
function setE1rm(e,bw,cls){if(!isWorkSet(e)||e.sec!=null||!Number.isInteger(e.reps)||e.reps<1||e.reps>GAME.pr.maxReps)return null;
 const L=effLoad(e,bw,cls);return L==null?null:e1rm(L,e.reps)}

/* Weeks run Monday to Sunday over workout-day dates. weekKeyOf(date) = that week's Monday (YYYY-MM-DD). */
function gameDay(dk){const p=dk.split('-');return new Date(+p[0],+p[1]-1,+p[2],12)}
function addDaysKey(dk,n){const d=gameDay(dk);d.setDate(d.getDate()+n);return fmtDayKey(d)}
function weekKeyOf(date){const d=gameDay(date);d.setDate(d.getDate()-((d.getDay()+6)%7));return fmtDayKey(d)}
/* A base day is a gym day when it has a main block, rotates through MON_VARIANTS, or names a default session. */
function isGymBaseDay(d){return !!d&&(!!(d.secs&&Array.isArray(d.secs.main)&&d.secs.main.length)||d.rotate===true||!!d.sess)}
/* The planned gym days of the week holding `date`: derived from the base epoch in force on its Monday, never a constant. */
function plannedGymDays(date){return (baseDaysFor(weekKeyOf(date))||[]).filter(isGymBaseDay).length}
/* What keeps the week: at least half (GAME.streak.keepFrac) of the planned gym days, and at least 1. */
function weekPlan(date){const planned=plannedGymDays(date);return {planned,need:Math.max(1,Math.floor(planned*GAME.streak.keepFrac))}}

/* XP to REACH level L: round(base × (L−1)^exp). L1 = 0. No cap. */
function levelNeed(L){return L<=1?0:Math.round(GAME.level.base*Math.pow(L-1,GAME.level.exp))}
function levelOf(xp){let L=1;while(levelNeed(L+1)<=xp)L++;
 const floor=levelNeed(L),next=levelNeed(L+1);return {level:L,xp,floor,next,into:xp-floor,need:next-floor}}

/* The order events sort in on one date (a stable, readable ledger). */
const GAME_KIND_ORDER=['set','session','pr','newWeight','activity','weighIn','proteinDay','quest','week'];

/* The whole derived state for (src, today): {events, xp, level, streak, prs, weeks}. One pass; every exported reader
   below goes through it. */
function gameCompute(src,today){
 const G=GAME,X=G.xp,cut=d=>typeof d=='string'&&DATE_RX.test(d)&&d<=today;
 const bw=bwSeries(src&&src.bw);bw._sorted=true;
 const log=(Array.isArray(src&&src.log)?src.log:[]).filter(e=>e&&typeof e.exercise=='string'&&cut(e.date));
 const byDate=new Map();log.forEach(e=>{if(!byDate.has(e.date))byDate.set(e.date,[]);byDate.get(e.date).push(e)}); // log order kept within a date
 const dates=[...byDate.keys()].sort();
 const events=[],push=ev=>events.push(ev);
 const trainDays=new Set(),prs=[];
 const best={},e1Dates={},wMax={},wDates={},prCount={},rankBest={},lastDate={},bestSet={};
 for(const d of dates){
  const sets=byDate.get(d).filter(isWorkSet),bwD=bwAt(bw,d);
  // set XP: per exercise, the first setFull sets earn xp.set, the next setHalf half of it, the rest 0; the day capped
  const nBy={},xpBy=new Map();let dayLeft=X.dayCap;
  for(const e of sets){const i=nBy[e.exercise]=(nBy[e.exercise]||0)+1;
   let v=i<=X.setFull?X.set:i<=X.setFull+X.setHalf?Math.round(X.set/2):0;v=Math.min(v,dayLeft);dayLeft-=v;
   const r=xpBy.get(e.exercise)||{xp:0,n:0};r.xp+=v;if(v>0)r.n++;xpBy.set(e.exercise,r)}
  xpBy.forEach((r,ex)=>{if(r.xp>0)push({date:d,kind:'set',xp:r.xp,ref:ex,n:r.n})});
  if(sets.length>=X.sessionMinSets){trainDays.add(d);push({date:d,kind:'session',xp:X.session,ref:d,n:sets.length})}
  // PR and new weight, per exercise
  const exs=[...new Set(sets.map(e=>e.exercise))];
  for(const ex of exs){const mine=sets.filter(e=>e.exercise===ex),cls=gameClassFor(ex);lastDate[ex]=d;
   let top=null;for(const e of mine){const v=setE1rm(e,bwD,cls);if(v!=null&&(!top||v>top.v))top={v,e}}
   if(top){const prev=best[ex];
    if((e1Dates[ex]||0)>=G.pr.baselineSessions&&prev!=null&&top.v>prev&&top.v>=prev*(1+G.pr.minGain)){
     prCount[ex]=(prCount[ex]||0)+1;
     const pr={date:d,exercise:ex,id:top.e.id||null,e1rm:top.v,prev,weight:top.e.weight,reps:top.e.reps,bw:bwD,ld:setLd(top.e),n:prCount[ex]};
     prs.push(pr);push({date:d,kind:'pr',xp:X.pr,ref:top.e.id||null,exercise:ex,e1rm:top.v,prev,weight:top.e.weight,reps:top.e.reps,ld:pr.ld})}
    if(prev==null||top.v>prev)bestSet[ex]={e1rm:top.v,weight:top.e.weight,reps:top.e.reps,ld:setLd(top.e),date:d,id:top.e.id||null}; // v199: the Records ladder
    best[ex]=prev==null?top.v:Math.max(prev,top.v);e1Dates[ex]=(e1Dates[ex]||0)+1;
    // v196 rank: the best e1RM ÷ bodyweight at the time ÷ the class's top, all time (a later lighter set never lowers it)
    if(cls&&bwD!=null){const ratio=top.v/bwD,frac=ratio/cls.top;
     if(!rankBest[ex]||frac>rankBest[ex].frac)rankBest[ex]={frac,ratio,e1rm:top.v,cls,exercise:ex,id:top.e.id||null,weight:top.e.weight,reps:top.e.reps,date:d,bw:bwD,ld:setLd(top.e)}}}
   // new weight (DJ's rule): the day's heaviest set at >= REP_RANGE[0] reps is heavier than every earlier set
   const ld=setLd(mine[0]),c=(ld&&LOAD_TYPES[ld])||{},wOf=e=>typeof e.weight=='number'&&isFinite(e.weight)?e.weight:c.optionalLoad?0:null;
   const loaded=mine.filter(e=>e.sec==null&&c.effort!=='sec'&&(e.unit==null||e.unit==='lb')&&wOf(e)!=null);
   if(!loaded.length)continue;
   const cand=loaded.filter(e=>Number.isInteger(e.reps)&&e.reps>=REP_RANGE[0]).reduce((b,e)=>!b||wOf(e)>wOf(b)?e:b,null);
   if(cand&&incFor(ex)!=null&&(wDates[ex]||0)>=G.pr.baselineSessions&&wOf(cand)>wMax[ex])
    push({date:d,kind:'newWeight',xp:X.newWeight,ref:cand.id||null,exercise:ex,weight:cand.weight,reps:cand.reps,ld});
   const dayMax=Math.max(...loaded.map(wOf));wMax[ex]=wMax[ex]==null?dayMax:Math.max(wMax[ex],dayMax);wDates[ex]=(wDates[ex]||0)+1}
 }
 // activity: a date with a cardio / sport / sauna entry, once per date
 const act=new Map();(Array.isArray(src&&src.cardio)?src.cardio:[]).forEach(e=>{if(e&&cut(e.date)){if(!act.has(e.date))act.set(e.date,[]);if(typeof e.activity=='string')act.get(e.date).push(e.activity)}});
 [...act.keys()].sort().forEach(d=>push({date:d,kind:'activity',xp:X.activity,ref:d,what:[...new Set(act.get(d))]}));
 // weigh-in: one per week that has one, on its first weigh-in; the number on the scale never matters
 const wkW=new Map();bw.filter(e=>e.d<=today).forEach(e=>{const k=weekKeyOf(e.d);if(!wkW.has(k))wkW.set(k,e)});
 wkW.forEach(e=>push({date:e.d,kind:'weighIn',xp:X.weighIn,ref:e.d,w:e.w}));
 // v198 protein: a food day whose meals are ALL counted (none pending, so no draft) with protein at the day's floor
 // less the verdict's slack. An uncounted day earns nothing: an error or a guess never becomes XP.
 const pFloor=DAY_TARGETS.p[0]-PROFILE.verdict.proteinShortG;
 (Array.isArray(src&&src.food)?src.food:[]).filter(f=>f&&cut(f.d)&&f.n>0&&f.pend===0&&f.p>=pFloor).sort((a,b)=>a.d<b.d?-1:1)
  .forEach(f=>push({date:f.d,kind:'proteinDay',xp:X.proteinDay,ref:f.d,p:f.p}));
 // the weekly streak, replayed from the first logged week: kept / shielded / broken / running / no plan
 const streak=gameStreak(trainDays,dates.length?dates[0]:null,today,push);
 // v198 weekly quests, every week from the first logged one: a done quest pays xp.quest on the day it was done
 let quests=null;
 if(dates.length)for(let wk=weekKeyOf(dates[0]),cur=weekKeyOf(today);wk<=cur;wk=addDaysKey(wk,7)){
  const qs=weekQuests(wk,log,bw,trainDays,prs,today);
  qs.forEach(q=>{if(q.done)push({date:q.date,kind:'quest',xp:X.quest,ref:wk+':'+q.id,text:q.text})});
  if(wk===cur)quests=qs}
 if(!quests)quests=weekQuests(weekKeyOf(today),log,bw,trainDays,prs,today);
 events.sort((a,b)=>a.date<b.date?-1:a.date>b.date?1:GAME_KIND_ORDER.indexOf(a.kind)-GAME_KIND_ORDER.indexOf(b.kind));
 const xp=events.reduce((s,e)=>s+e.xp,0);
 const ranks=gameRanks(rankBest,lastDate,bwAt(bw,today));
 // v199 the Records ladder: per lift with an e1RM, its best (the set it came from), its PR count and when it was last trained
 const records=Object.keys(bestSet).map(ex=>({exercise:ex,...bestSet[ex],prs:prCount[ex]||0,last:lastDate[ex]}))
  .sort((a,b)=>a.last<b.last?1:a.last>b.last?-1:a.exercise.localeCompare(b.exercise));
 return {events,xp,level:levelOf(xp),streak,prs,ranks,quests,records,today}}
/* v199 the Weeks board: XP per week (Mon–Sun) for this week and the GAME.board.weeks − 1 before it (never before the
   first week with an event), and this week's place among them — a leaderboard whose rivals are the owner's own weeks.
   Ties share a place. Fewer than 2 weeks of history → no place (enough: false). */
function weeksBoard(events,today){const n=GAME.board.weeks,cur=weekKeyOf(today),first=events.length?weekKeyOf(events[0].date):cur;
 const by=new Map();events.forEach(e=>{const k=weekKeyOf(e.date);by.set(k,(by.get(k)||0)+e.xp)});
 const weeks=[];for(let i=0,wk=cur;i<n&&wk>=first;i++,wk=addDaysKey(wk,-7))weeks.push({wk,xp:by.get(wk)||0,cur:wk===cur});
 const me=weeks[0],enough=weeks.length>=2;
 return {weeks,enough,of:weeks.length,place:enough?1+weeks.filter(w=>w.xp>me.xp).length:null,tied:enough&&weeks.filter(w=>!w.cur&&w.xp===me.xp).length>0}}
/* ── v198 Weekly quests ── exactly three a week, from that week's base program (the epoch in force on its Monday) and
   the log, never random and never stored:
   1 Progress — hit REP_CAP reps on one of up to GAME.quest.progressLifts of the week's main lifts whose target on its
     Monday is "beat the reps" (targetFor as of that day: a held lift never is), picked by a hash of the week key; with
     none, set a PR on a lift that is not on hold.
   2 Show up — train weekPlan's need of its planned gym days (the streak's own rule).
   3 Look after it — when the week's base has a care section (SECTIONS `care`: the Prep block) or a held exercise: do
     that block on min(the days it is planned, need) days (a date with a working set of one of those exercises); else
     log the PROFILE.weighInDay weigh-in (any weigh-in that week when the profile's day is not a weekday name). */
function gameHash(str){let h=2166136261;for(let i=0;i<str.length;i++){h^=str.charCodeAt(i);h=Math.imul(h,16777619)}return h>>>0}
const isHeldLift=n=>!!(TARGETS[n]&&TARGETS[n].hold);
function weekQuestPlan(wk,log){
 const days=baseDaysFor(wk)||[],plan=weekPlan(wk),names=l=>(l||[]).filter(e=>e&&typeof e.n=='string').map(e=>e.n);
 const lifts=[...new Set(days.filter(isGymBaseDay).flatMap(d=>names((d.secs||{}).main)))]
  .filter(n=>!isTimed(n)&&(targetFor(n,'main',{before:wk,log})||{}).kind==='beat-reps').sort(); // targetFor's hold wins over history, so a held lift is never beat-reps
 const k=GAME.quest.progressLifts,at=lifts.length?gameHash(wk)%lifts.length:0;
 const pick=lifts.length<=k?lifts:Array.from({length:k},(_,i)=>lifts[(at+i)%lifts.length]).sort();
 const careIn=d=>Object.entries(d.secs||{}).flatMap(([sk,l])=>names(l).filter(n=>CARE_SECS.includes(sk)||isHeldLift(n)));
 const care=[...new Set(days.flatMap(careIn))].sort(),careDays=days.filter(d=>careIn(d).length).length;
 return {plan,pick,care,careNeed:care.length?Math.max(1,Math.min(careDays,plan.need)):0}}
function weighInWd(){const w=String(PROFILE.weighInDay||'').trim().toLowerCase();return WD_KEYS.find(k=>w.startsWith(k))||null}
function weekQuests(wk,log,bw,trainDays,prs,today){
 const P=weekQuestPlan(wk,log),end=addDaysKey(wk,6),last=end<today?end:today,inWk=d=>typeof d=='string'&&d>=wk&&d<=last;
 const sets=log.filter(e=>isWorkSet(e)&&inWk(e.date)).map((e,i)=>({e,i})).sort((a,b)=>a.e.date<b.e.date?-1:a.e.date>b.e.date?1:a.i-b.i).map(x=>x.e);
 const Q=(id,text,have,need,date,extra)=>({id,text,have:Math.min(have,need),need,done:have>=need,date:have>=need?date:null,...(extra||{})});
 let q1;
 if(P.pick.length){const hit=sets.find(e=>P.pick.includes(e.exercise)&&e.sec==null&&Number.isInteger(e.reps)&&e.reps>=REP_CAP);
  q1=Q('progress','Progress: hit '+REP_CAP+' reps on one of '+P.pick.join(', '),hit?1:0,1,hit&&hit.date,{lifts:P.pick})}
 else{const pr=prs.find(p=>inWk(p.date)&&!isHeldLift(p.exercise));
  q1=Q('progress','Progress: set a PR on a lift that is not on hold',pr?1:0,1,pr&&pr.date,{lifts:[]})}
 const td=[...trainDays].filter(inWk).sort(),N=P.plan.need;
 const q2=Q('showup','Show up: train '+N+' of '+P.plan.planned+' planned gym day'+(P.plan.planned==1?'':'s'),td.length,N,td[N-1]);
 let q3;
 if(P.care.length){const ds=[...new Set(sets.filter(e=>P.care.includes(e.exercise)).map(e=>e.date))];
  q3=Q('care','Look after it: do the Prep / rehab block on '+P.careNeed+' day'+(P.careNeed==1?'':'s'),ds.length,P.careNeed,ds[P.careNeed-1],{lifts:P.care})}
 else{const wd=weighInWd(),w=bw.find(e=>inWk(e.d)&&(!wd||wdKeyOf(e.d)===wd));
  q3=Q('care','Look after it: log the '+(wd?PROFILE.weighInDay+' ':'')+'weigh-in',w?1:0,1,w&&w.d,{lifts:[]})}
 return [q1,q2,q3]}
function weeklyQuests(src,today){return gameCompute(src,today).quests}
/* v196 per-region ranks, one per body-map region (RG). A region is ranked by the best of its classed lifts whose PRIMARY
   region it is; with none logged, by the best classed lift that also works it ("via"); with neither it is null —
   Unranked, never tier 0 (missing data is not a low rank). Tier = the highest i with score >= tierFracs[i]. A hold
   (TARGETS[name].hold) on the driving lift, or on every classed lift of the region, shows the hold and no next-tier
   number: the game never suggests adding weight to a held lift. `next` = the weight × REP_RANGE[0] reps that reaches the
   next tier at today's bodyweight, rounded up to the lift's step. `last` = the last date a primary lift was trained. */
function gameRanks(rankBest,lastDate,bwToday){const F=GAME.rank.tierFracs,out={},all=Object.values(rankBest);
 const classed=[...new Set([...Object.keys(PROGRAM_STDS),...loadUserExercises().filter(u=>u.std).map(u=>u.n)])];
 for(const r of Object.keys(RG)){
  const prim=all.filter(b=>primaryRegion(b.exercise)===r),pool=prim.length?prim:all.filter(b=>regionsOf(b.exercise).includes(r));
  const lastP=Object.keys(lastDate).filter(ex=>primaryRegion(ex)===r).map(ex=>lastDate[ex]).sort().pop()||null;
  if(!pool.length){out[r]=null;continue}
  const b=pool.reduce((x,y)=>y.frac>x.frac?y:x),tier=F.reduce((t,f,i)=>b.frac>=f?i:t,0);
  const mine=classed.filter(n=>primaryRegion(n)===r),held=n=>!!(TARGETS[n]&&TARGETS[n].hold);
  const hold=held(b.exercise)?TARGETS[b.exercise].hold:(mine.length&&mine.every(held)?TARGETS[mine[0]].hold:null);
  out[r]={tier,name:RANK_TIERS[tier].name,score:b.ratio,frac:b.frac,via:prim.length?null:b.exercise,
   driving:{exercise:b.exercise,id:b.id,weight:b.weight,reps:b.reps,date:b.date,bw:b.bw,ld:b.ld,e1rm:b.e1rm},
   next:hold||tier>=F.length-1||bwToday==null?null:rankNextWeight(b,F[tier+1],bwToday),hold:hold?String(hold):null,last:lastP}}
 return out}
/* The logged weight of a set of REP_RANGE[0] reps whose e1RM reaches `frac` of the class's top at bodyweight bw, rounded
   up to the lift's step (incFor, else its load type's, else 1 lb). The inverse of effLoad. */
function rankNextWeight(b,frac,bw){const c=LOAD_TYPES[b.ld]||{},reps=REP_RANGE[0],cls=b.cls;
 const load=frac*cls.top*bw/(1+reps/30);
 const w=c.optionalLoad?load-bw*(cls.bwFrac!=null?cls.bwFrac:GAME.load.bwFrac):c.perHand?load/(cls.hands!=null?cls.hands:GAME.load.hands):load;
 const step=incFor(b.exercise)||c.inc||1;
 return {weight:Math.ceil(w/step-1e-9)*step,reps,tier:GAME.rank.tierFracs.indexOf(frac)}}
/* The weekly streak. A week is kept when its training days (>= sessionMinSets working sets) reach weekPlan's need. The
   running week never breaks it. A missed week spends a shield if one is held (one per shieldEvery kept weeks in a row,
   at most shieldMax; spending one restarts that count), else the streak goes to 0. A week whose base has no gym day
   and no training is no plan: it neither keeps nor breaks the streak. A kept week pays weekKept + weekStreakStep ×
   min(streak, weekStreakStepMax), dated the day its need was reached. */
function gameStreak(trainDays,first,today,push){
 const S=GAME.streak,X=GAME.xp,cur=weekKeyOf(today),weeks=[];
 let streak=0,shields=0,run=0,thisWeek=null;
 if(first)for(let wk=weekKeyOf(first);wk<=cur;wk=addDaysKey(wk,7)){
  const plan=weekPlan(wk),days=[...trainDays].filter(d=>d>=wk&&d<=addDaysKey(wk,6)).sort(),done=days.length;
  let status;
  if(done>=plan.need){streak++;run++;status='kept';
   if(run%S.shieldEvery===0&&shields<S.shieldMax)shields++;
   push({date:days[plan.need-1],kind:'week',xp:X.weekKept+X.weekStreakStep*Math.min(streak,X.weekStreakStepMax),ref:wk,streak})}
  else if(wk===cur)status='running';
  else if(!plan.planned)status='no-plan';
  else if(shields>0){shields--;run=0;status='shielded'}
  else{streak=0;run=0;status='broken'}
  weeks.push({wk,planned:plan.planned,need:plan.need,done,status});
  if(wk===cur)thisWeek={done,need:plan.need,planned:plan.planned,kept:status==='kept'}}
 if(!thisWeek){const p=weekPlan(today);thisWeek={done:0,need:p.need,planned:p.planned,kept:false}}
 return {weeks:streak,shields,thisWeek,history:weeks}}

/* v196: an exercise's strength class {top, bwFrac?, hands?, key}: the program's STD_BY_NAME, else a custom exercise's
   `std`; null = not ranked (its PRs still count, on GAME.load's defaults). */
function gameClassFor(name){const k=Object.prototype.hasOwnProperty.call(PROGRAM_STDS,name)?PROGRAM_STDS[name]:(userEx(name)||{}).std;
 return k&&Object.prototype.hasOwnProperty.call(STRENGTH_CLASSES,k)?{...STRENGTH_CLASSES[k],key:k}:null}
function regionRanks(src,today){return gameCompute(src,today).ranks}

/* The exported readers. Each takes src = {log, bw, cardio, food?} so the harness can pass fixtures (food = the food
   days [{d, n, pend, p}], v198). */
function gameEvents(src,today){return gameCompute(src,today).events}
function streakOf(src,today){return gameCompute(src,today).streak}
function prList(src,today){return gameCompute(src,today||'9999-12-31').prs}

/* The live state, from the phone's own keys. Memoised on the raw strings it reads plus today (the _exLib pattern): a
   render pass reads it many times, and any write changes a raw string, so a stale state is never served. */
const GAME_KEYS=['dj-workout-log','dj-bw-log','dj-cardio-log',USER_EX_KEY],GAME_FOOD_PREFIX='dj-foodlog-';
let _gameMemo=null;
/* v198: the food days (a dj-foodlog-<date> key each) as {d, n, pend, p} from dayFoodTotals — what proteinDay reads. */
function gameFoodKeys(){return keysWithPrefix(GAME_FOOD_PREFIX).filter(k=>DATE_RX.test(k.slice(GAME_FOOD_PREFIX.length))).sort()}
function gameFoodDays(){return gameFoodKeys().map(k=>{const d=k.slice(GAME_FOOD_PREFIX.length),t=dayFoodTotals(d);return {d,n:t.n,pend:t.pend,p:t.final.p}})}
function gameSrc(){return {log:readList('dj-workout-log'),bw:readList('dj-bw-log'),cardio:readList('dj-cardio-log'),food:gameFoodDays()}}
function gameNow(today){today=today||workoutDayKey();const raw=[...GAME_KEYS,...gameFoodKeys()].map(k=>k+'\u0001'+localStorage.getItem(k)).join('\u0000')+'\u0000'+today;
 if(_gameMemo&&_gameMemo.raw===raw)return _gameMemo.state;
 const state=gameCompute(gameSrc(),today);_gameMemo={raw,state};return state}

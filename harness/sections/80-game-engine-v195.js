/* Public harness section — v195: the game engine ("The Forge", app/game.js) and the Progress card. The game is
   DERIVED from the logs, never stored, so every rule is checked by building a log, computing, and reading the events:
   set XP per exercise (10/10/10/5/0) and the day cap; a warm-up earns 0 and a timed hold earns what a rep set earns;
   a session at exactly sessionMinSets; a PR needs the baseline sessions and minGain, and a set above maxReps reps
   cannot set one; new weight needs REP_RANGE[0] reps and a lift that ramps; one weigh-in per week; the level curve is
   the formula; the weekly streak (kept, missed with and without a shield, the running week, a week with no planned
   gym day); a deleted set lowers the XP; the same inputs give the same events; a broken GAME is a CONFIG ERROR.
   The section adds its own exercises and reads the planned days from the loaded program (weekPlan), so it reads the
   same on the demo and on the owner's program. */
module.exports=({run,ok,MOD})=>{
console.log('\n=== P80. The game engine and the Progress card (v195) ===');
const J=JSON.stringify;
const LD='"V195 Bar":"bar","V195 Row":"bar","V195 Hold":"hold","V195 Box":"box","V195 DB":"db","V195 BW":"bw",'+
 '"V195 A":"stack","V195 B":"stack","V195 C":"stack","V195 D":"stack","V195 E":"stack","V195 F":"stack","V195 G":"stack","V195 H":"stack",';
const patch=s=>s.replace('const LD_BY_NAME={','const LD_BY_NAME={'+LD);
const probe=`(function(){var R={},J=JSON.stringify,t=function(k,f){try{R[k]=f()}catch(e){R[k]='threw: '+String(e&&e.stack||e).split('\\n').slice(0,2).join(' | ')}};
 var id=0,S=function(d,ex,w,r,x){var e={id:'g'+(++id),date:d,day:wdKeyOf(d),exercise:ex,weight:w,sets:1,reps:r,ld:LD_BY_NAME[ex],unit:'lb'};for(var k in (x||{}))e[k]=x[k];return e};
 var many=function(d,ex,w,r,n){var a=[];for(var i=0;i<n;i++)a.push(S(d,ex,w,r));return a};
 var ev=function(log,today,o){return gameEvents({log:log,bw:(o&&o.bw)||[],cardio:(o&&o.cardio)||[]},today||'2030-12-31')};
 var of=function(evs,kind,d){return evs.filter(function(e){return e.kind===kind&&(!d||e.date===d)})};
 var sum=function(evs){return evs.reduce(function(s,e){return s+e.xp},0)};
 R.G=JSON.parse(JSON.stringify(GAME));R.RR=REP_RANGE.slice();
 var D='2030-03-05';
 t('fiveSets',function(){var e=of(ev(many(D,'V195 Bar',100,5,5)),'set');return e.map(function(x){return [x.ref,x.xp,x.n]})});
 t('cap',function(){var log=[];'ABCDEFGH'.split('').forEach(function(c){log=log.concat(many(D,'V195 '+c,50,6,4))});return sum(of(ev(log),'set',D))});
 t('warm',function(){var e=ev([S(D,'V195 Bar',45,5,{wu:true})]);return e.length});
 t('warmNotFirst',function(){var e=of(ev([S(D,'V195 Bar',45,5,{wu:true}),S(D,'V195 Bar',100,5),S(D,'V195 Bar',100,5),S(D,'V195 Bar',100,5),S(D,'V195 Bar',100,5)]),'set');return e.map(function(x){return [x.xp,x.n]})});
 t('timed',function(){var e=of(ev([S(D,'V195 Hold',null,null,{sec:30})]),'set');return e.map(function(x){return x.xp})});
 t('session',function(){var a=ev(many(D,'V195 Bar',100,5,3).concat(many(D,'V195 Row',90,5,GAME.xp.sessionMinSets-3)));var b=ev(many(D,'V195 Bar',100,5,3).concat(many(D,'V195 Row',90,5,GAME.xp.sessionMinSets-4)));
  return [of(a,'session').map(function(x){return [x.xp,x.n]}),of(b,'session').length]});
 // PR: two earlier dates set the baseline; then 100×6 (e1RM 120) beats 100×5 (116.67) by 2.9%
 var base=[S('2030-03-01','V195 Bar',100,5),S('2030-03-03','V195 Bar',100,5)];
 t('pr',function(){var e=of(ev(base.concat([S(D,'V195 Bar',100,6)])),'pr');return e.map(function(x){return [x.date,x.exercise,Math.round(x.e1rm*100)/100,Math.round(x.prev*100)/100,x.xp,x.ref]})});
 t('prNoBase',function(){return of(ev([S('2030-03-01','V195 Bar',100,5),S(D,'V195 Bar',110,5)]),'pr').length});
 t('prMinGain',function(){return of(ev(base.concat([S(D,'V195 Bar',100.5,5)])),'pr').length}); // +0.5% < minGain
 t('pr13',function(){return of(ev(base.concat([S(D,'V195 Bar',100,13)])),'pr').length});
 t('prBox',function(){return of(ev([S('2030-03-01','V195 Box',20,5),S('2030-03-03','V195 Box',20,5),S(D,'V195 Box',30,5)]),'pr').length});
 t('prList',function(){var top=S(D,'V195 Bar',100,6);return [top.id,prList({log:base.concat([S(D,'V195 Bar',95,6),top]),bw:[],cardio:[]},'2030-12-31').map(function(p){return [p.id,p.n]})]});
 // new weight: heavier than every earlier set, at >= REP_RANGE[0] reps, on a lift that ramps
 t('nw',function(){var lo=REP_RANGE[0];return [of(ev(base.concat([S(D,'V195 Bar',105,lo)])),'newWeight').length,of(ev(base.concat([S(D,'V195 Bar',105,lo-1)])),'newWeight').length,
  of(ev(base.concat([S(D,'V195 Bar',100,lo)])),'newWeight').length,of(ev([S('2030-03-01','V195 Box',20,5),S('2030-03-03','V195 Box',20,5),S(D,'V195 Box',24,5)]),'newWeight').length,
  of(ev([S('2030-03-01','V195 Bar',100,5),S(D,'V195 Bar',105,5)]),'newWeight').length]});
 t('incBox',function(){return [incFor('V195 Bar'),incFor('V195 Box')]});
 // bodyweight: no weigh-in → no e1RM (skipped, never guessed); an assisted set is lighter than an unassisted one
 t('bw',function(){var bw=[{d:'2030-02-01',w:150}];return [bwAt(bw,'2030-01-01'),bwAt(bw,'2030-03-01'),bwAt([{d:'2030-02-01',w:150},{d:'2030-03-01',w:155}],'2030-02-20'),bwAt([],'2030-03-01'),
  effLoad({exercise:'V195 BW',weight:-40,ld:'bw'},150),effLoad({exercise:'V195 BW',weight:null,ld:'bw'},150),effLoad({exercise:'V195 BW',weight:-40,ld:'bw'},null),effLoad({exercise:'V195 DB',weight:40,ld:'db'},150),
  effLoad({exercise:'V195 Box',weight:24,ld:'box',unit:'in'},150),effLoad({exercise:'V195 Hold',weight:null,ld:'hold',sec:30},150)]});
 // weigh-in once per ISO week (Mon–Sun), whatever the number; activity once per date
 t('wi',function(){var e=ev([],'2030-12-31',{bw:[{d:'2030-03-04',w:150},{d:'2030-03-09',w:151},{d:'2030-03-10',w:152},{d:'2030-03-11',w:140}],cardio:[{date:D,activity:'Sauna',min:15},{date:D,activity:'Bike',min:20},{date:'2030-03-06',activity:'Basketball',min:60}]});
  return [of(e,'weighIn').map(function(x){return x.date}),of(e,'activity').map(function(x){return x.date+':'+x.what.join('+')})]});
 t('future',function(){return ev(many('2030-03-09','V195 Bar',100,5,3),'2030-03-08').length});
 // the level curve is the formula
 t('lvl',function(){var B=GAME.level.base,ok=true;for(var L=2;L<=40;L++)if(levelNeed(L)!==Math.round(B*Math.pow(L-1,GAME.level.exp)))ok=false;
  return {ok:ok,l2:levelNeed(2),base:B,below:levelOf(B-1).level,at:levelOf(B).level,zero:levelOf(0),mid:levelOf(levelNeed(10)+5)}});
 // the weekly streak: weeks from Mon 2030-01-07, each training day = sessionMinSets working sets
 var W=function(i,dd){return addDaysKey('2030-01-07',7*i+(dd||0))},tday=function(d){return many(d,'V195 Bar',100,5,GAME.xp.sessionMinSets)};
 var weekOf=function(i,n){var a=[];for(var k=0;k<n;k++)a=a.concat(tday(W(i,k)));return a};
 t('plan',function(){return weekPlan(W(0))});
 t('kept',function(){var n=weekPlan(W(0)).need,s=streakOf({log:weekOf(0,n),bw:[],cardio:[]},W(1,2)),e=of(ev(weekOf(0,n),W(1,2)),'week');return {s:[s.weeks,s.shields,s.history.map(function(h){return h.status})],e:e.map(function(x){return [x.date,x.xp,x.streak]})}});
 t('short',function(){var n=weekPlan(W(0)).need;return streakOf({log:weekOf(0,n-1).concat(weekOf(1,n)),bw:[],cardio:[]},W(2,1)).history.map(function(h){return h.status+':'+h.done+'/'+h.need})});
 t('broken',function(){var n=weekPlan(W(0)).need;var s=streakOf({log:weekOf(0,n),bw:[],cardio:[]},W(2,1));return [s.weeks,s.shields,s.history.map(function(h){return h.status})]});
 t('running',function(){var n=weekPlan(W(0)).need;var s=streakOf({log:weekOf(0,n),bw:[],cardio:[]},W(1,6));return [s.weeks,s.history.map(function(h){return h.status}),s.thisWeek]});
 t('shield',function(){var n=weekPlan(W(0)).need,E=GAME.streak.shieldEvery,log=[];for(var i=0;i<E;i++)log=log.concat(weekOf(i,n));
  var s1=streakOf({log:log,bw:[],cardio:[]},W(E,1)); // after shieldEvery kept weeks: one shield held, the running week has nothing yet
  log=log.concat(weekOf(E+1,n));var s2=streakOf({log:log,bw:[],cardio:[]},W(E+1,6)); // week E missed → shielded; week E+1 kept
  return {held:[s1.weeks,s1.shields],after:[s2.weeks,s2.shields,s2.history.map(function(h){return h.status})]}});
 t('noPlan',function(){var orig=baseDaysFor,n=weekPlan(W(0)).need,s;
  baseDaysFor=function(dk){return dk===W(1)?orig(dk).map(function(d){return {k:d.k,l:d.l,secs:{main:[]}}}):orig(dk)};
  try{s=streakOf({log:weekOf(0,n).concat(weekOf(2,n)),bw:[],cardio:[]},W(2,6));return [weekPlan(W(1)),s.weeks,s.history.map(function(h){return h.status})]}finally{baseDaysFor=orig}});
 // a deleted set lowers the XP; the same inputs give the same events
 t('del',function(){var log=base.concat(many(D,'V195 Bar',100,6,3));var a=sum(ev(log)),b=sum(ev(log.slice(0,-1)));return [a,b]});
 t('det',function(){var log=base.concat(many(D,'V195 Bar',100,6,3),weekOf(3,2));var o={bw:[{d:D,w:150}],cardio:[{date:D,activity:'Sauna',min:10}]};return J(ev(log,'2030-12-31',o))===J(ev(log,'2030-12-31',o))&&ev(log,'2030-12-31',o).length>0});
 // the live state reads the phone's keys; the card renders it
 t('live',function(){var log=base.concat(many(D,'V195 Bar',100,6,3));localStorage.setItem('dj-workout-log',J(log));localStorage.setItem('dj-bw-log','[]');localStorage.setItem('dj-cardio-log','[]');
  var g=gameNow('2030-03-06'),c=gameCompute({log:log,bw:[],cardio:[],food:gameFoodDays()},'2030-03-06'); // v198: + the food days (protein XP)
  renderProgressCard();var h=document.getElementById('progressCard').innerHTML;openXpLedger();var h2=document.getElementById('progressCard').innerHTML;
  localStorage.setItem('dj-workout-log',J(log.slice(0,-1)));var g2=gameNow('2030-03-06');
  return {same:g.xp===c.xp&&J(g.events)===J(c.events),xp:g.xp,lower:g2.xp,card:h.replace(/<[^>]*>/g,'|').replace(/\\s+/g,' ').replace(/\\|+/g,'|'),h2:h2.replace(/<[^>]*>/g,'|').replace(/\\s+/g,' ').replace(/\\|+/g,'|').slice(0,400),ledgerShut:/id="xpLedger" hidden/.test(h),ledger:/PR · V195 Bar/.test(h2)&&/3 sets · V195 Bar/.test(h2)&&/aria-expanded="true"/.test(h2)}});
 return R})()`;
const n=run(MOD,2030,2,6,{probe,patch});
if(n.fatal){ok(false,'threw '+n.fatal.split('\n')[0]);return}
const R=n.probe,X=R.G.xp,P=R.G.pr;
ok(!n.errors.some(e=>/CONFIG ERROR/.test(e)),'the GAME config and the section\'s exercises load without a config error'+(n.errors.length?' — '+n.errors.slice(0,2).join(' | '):''));
ok(J(R.fiveSets)===J([['V195 Bar',X.set*X.setFull+Math.round(X.set/2)*X.setHalf,X.setFull+X.setHalf]]),'set XP per exercise: '+X.set+'/'+X.set+'/'+X.set+'/'+Math.round(X.set/2)+'/0 — five sets of one lift earn '+(X.set*X.setFull+Math.round(X.set/2)*X.setHalf)+' ('+J(R.fiveSets)+')');
ok(R.cap===X.dayCap,'a day earns at most dayCap ('+X.dayCap+') from sets: 8 lifts × 4 sets → '+R.cap);
ok(R.warm===0&&J(R.warmNotFirst)===J([[X.set*X.setFull+Math.round(X.set/2),4]]),'a warm-up earns 0 and does not use up a full-XP slot ('+J([R.warm,R.warmNotFirst])+')');
ok(J(R.timed)===J([X.set]),'a timed hold earns the same set XP as a rep set ('+J(R.timed)+')');
ok(J(R.session)===J([[[X.session,X.sessionMinSets]],0]),'a session at exactly sessionMinSets ('+X.sessionMinSets+') working sets earns '+X.session+'; one fewer earns none ('+J(R.session)+')');
ok(Array.isArray(R.pr)&&R.pr.length===1&&R.pr[0][0]==='2030-03-05'&&R.pr[0][2]===120&&R.pr[0][3]===116.67&&R.pr[0][4]===X.pr,'a PR after '+P.baselineSessions+' baseline dates: 100×6 (e1RM 120) beats 100×5 (116.67) → +'+X.pr+' ('+J(R.pr)+')');
ok(R.prNoBase===0,'no PR before the exercise has '+P.baselineSessions+' earlier dates (the first sessions set the baseline)');
ok(R.prMinGain===0,'no PR for a gain under minGain ('+P.minGain+')');
ok(R.pr13===0&&R.prBox===0,'a set above maxReps ('+P.maxReps+') reps cannot PR, nor can a box height');
ok(Array.isArray(R.prList)&&J(R.prList[1])===J([[R.prList[0],1]]),'prList names the set that set the record, by id ('+J(R.prList)+')');
ok(J(R.incBox)===J([5,null])&&J(R.nw)===J([1,0,0,0,0]),'new weight: heavier than every earlier set at REP_RANGE[0] ('+R.RR[0]+') reps earns it; one rep fewer, the same weight, a lift with no step (box) and a lift without its baseline do not ('+J(R.nw)+')');
ok(J(R.bw)===J([150,150,150,null,110,150,null,80,null,null]),'bwAt = the latest weigh-in on or before the date, else the earliest, else none; effLoad: assisted −40 at 150 = 110, no weigh-in → none, per hand ×2, a box or a timed hold → none ('+J(R.bw)+')');
ok(R.wi&&J(R.wi[0])===J(['2030-03-04','2030-03-11'])&&J(R.wi[1])===J(['2030-03-05:Sauna+Bike','2030-03-06:Basketball']),'one weigh-in event per Mon–Sun week, on its first weigh-in; one activity per date ('+J(R.wi)+')');
ok(R.future===0,'a set dated after today earns nothing yet');
ok(R.lvl&&R.lvl.ok&&R.lvl.l2===R.lvl.base&&R.lvl.below===1&&R.lvl.at===2&&R.lvl.zero.level===1&&R.lvl.mid.level===10&&R.lvl.mid.into===5,'the level curve is round(base × (L−1)^exp): L2 at base ('+R.lvl.base+'), base−1 is still L1, 5 XP past L10 reads Level 10 +5 ('+J(R.lvl&&R.lvl.mid)+')');
const need=R.plan&&R.plan.need;
ok(R.plan&&R.plan.planned>0&&need===Math.max(1,Math.floor(R.plan.planned*R.G.streak.keepFrac)),'the week\'s planned gym days come from the program ('+J(R.plan)+')');
ok(R.kept&&J(R.kept.s)===J([1,0,['kept','running']])&&R.kept.e.length===1&&R.kept.e[0][1]===X.weekKept+X.weekStreakStep&&R.kept.e[0][2]===1,'a week with its need of training days is kept, paid weekKept + weekStreakStep × 1 on the day the need is reached ('+J(R.kept)+')');
ok(Array.isArray(R.short)&&R.short[0]==='broken:'+(need-1)+'/'+need,'one training day short of the need is a missed week ('+J(R.short)+')');
ok(J(R.broken)===J([0,0,['kept','broken','running']]),'a missed week with no shield breaks the streak to 0 ('+J(R.broken)+')');
ok(R.running&&R.running[0]===1&&J(R.running[1])===J(['kept','running'])&&R.running[2].done===0,'the running week never breaks the streak, even on its Sunday with nothing logged ('+J(R.running)+')');
ok(R.shield&&J(R.shield.held)===J([R.G.streak.shieldEvery,1])&&R.shield.after[0]===R.G.streak.shieldEvery+1&&R.shield.after[1]===0&&R.shield.after[2][R.G.streak.shieldEvery]==='shielded','shieldEvery kept weeks earn a shield; a missed week spends it and the streak holds ('+J(R.shield)+')');
ok(Array.isArray(R.noPlan)&&R.noPlan[0].planned===0&&R.noPlan[1]===2&&J(R.noPlan[2])===J(['kept','no-plan','kept']),'a week whose base has no gym day and no training neither keeps nor breaks the streak ('+J(R.noPlan)+')');
ok(Array.isArray(R.del)&&R.del[1]<R.del[0],'deleting a set lowers the XP ('+J(R.del)+')');
ok(R.det===true,'the same inputs give identical events (run twice)');
const L=R.live||{};
ok(L.same===true&&L.lower<L.xp,'gameNow reads the phone\'s three logs and its food days (= gameCompute on them) and a deleted set lowers it at once ('+J([L.xp,L.lower])+')');
ok(/\|The Forge\|/.test(L.card||'')&&/Level \d+/.test(L.card||'')&&/XP to Level \d+/.test(L.card||'')&&/week streak/.test(L.card||'')&&/This week: \d+ of \d+ training day/.test(L.card||'')&&/PRs? /.test(L.card||''),'the Progress card says the level, the XP to the next level, the streak, this week\'s training days and the PRs in words ('+J(L.card).slice(0,260)+')');
ok(L.ledgerShut===true&&L.ledger===true,'the XP ledger is shut until tapped; open, it says why each XP was earned ('+J([L.ledgerShut,L.ledger,L.h2])+')');
// a broken GAME config is a CONFIG ERROR
const bad=run(MOD,2030,2,6,{probe:'1',patch:s=>s.replace('keepFrac:0.5','keepFrac:0').replace('level:{base:120,exp:1.6}','level:{base:120,exp:1}').replace('sessionMinSets:6','sessionMinSets:-1')});
const E=bad.fatal?bad.fatal:bad.errors.join('\n');
ok(/CONFIG ERROR: GAME\.streak\.keepFrac must be in \(0, 1\]/.test(E)&&/CONFIG ERROR: GAME\.level\.exp must be above 1/.test(E)&&/CONFIG ERROR: GAME\.xp\.sessionMinSets must be a number >= 0/.test(E),'a broken GAME (keepFrac 0, exp 1, a negative count) → named CONFIG ERRORs');
const miss=run(MOD,2030,2,6,{probe:'1',patch:s=>s.replace(' streak:{keepFrac:0.5,shieldEvery:4,shieldMax:2},','')});
ok(!miss.fatal&&miss.errors.join('\n').includes('CONFIG ERROR: GAME.streak is missing'),'a GAME block without one of its groups → a CONFIG ERROR, and the app still boots'+(miss.fatal?' — threw '+miss.fatal.split('\n')[0]:''));
const off=run(MOD,2030,2,6,{probe:'document.getElementById("progressCard").innerHTML',patch:s=>s.replace('keepFrac:0.5','keepFrac:0')});
ok(!off.fatal&&/The game is off/.test(off.probe||''),'with a GAME error the Progress card says the game is off, in words ('+String(off.probe||off.fatal).slice(0,120)+')');
};

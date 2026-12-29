/* Public harness section — v198: weekly quests and protein days. The section builds its own week (baseDaysFor is
   swapped for a synthetic base during the probe, the P80 pattern) from custom exercises, so it reads the same on both
   data sets. Checked: exactly three quests; the Progress pick is fixed by the week's Monday (a set that moves a target
   mid-week does not change it) and changes with the week key; a held lift is never named (it is in the care block);
   no beat-reps lift → a PR quest; a base with no care section and no hold gets the weigh-in quest on the profile's
   weekday; completion from the logs; quest XP once per done quest; a food day with a pending meal earns no protein XP,
   a fully counted day at the floor does; the Progress card's strip in words; the config rules. */
module.exports=({run,ok,MOD})=>{
console.log('\n=== P83. Weekly quests + protein days (v198) ===');
const J=JSON.stringify;
const UX=['L1','L2','L3','L4','L5','H','P1'].map(k=>({n:'V198 '+k,ld:'bar',region:'chest',at:'2030-01-01T00:00:00Z'}));
const seed=[['dj-seeded','x'],['dj-user-exercises',J(UX)]];
const holdPatch=s=>s.replace(/const TARGETS=\{/,'const TARGETS={"V198 H":{hold:"test hold"},');
const probe=`(function(){var R={},J=JSON.stringify,t=function(k,f){try{R[k]=f()}catch(e){R[k]='threw: '+String(e&&e.stack||e).split('\\n').slice(0,2).join(' | ')}};
 var origB=baseDaysFor,origP=progPhase,X=function(n){return {n:'V198 '+n,rx:['3x6'],t:[]}};
 var week=function(withCare){return [{k:'mon',secs:{main:[X('L1'),X('L2'),X('L3')],prep:withCare?[X('P1')]:[]}},{k:'tue',secs:{main:[]}},
  {k:'wed',secs:{main:[X('L4'),X('L5')].concat(withCare?[X('H')]:[])}},{k:'thu',secs:{main:[]}},{k:'fri',secs:{main:[X('L1'),X('L4')]}},{k:'sat',secs:{main:[]}},{k:'sun',secs:{main:[]}}]};
 var CARE=true;baseDaysFor=function(dk){return week(CARE)};progPhase=BUILD_PHASE;
 var id=0,S=function(d,n,w,r){return {id:'q'+(++id),date:d,day:wdKeyOf(d),exercise:'V198 '+n,weight:w,sets:1,reps:r,ld:'bar',unit:'lb'}};
 var W='2030-03-04',hist=['L1','L2','L3','L4','L5','H'].map(function(n){return S('2030-02-25',n,100,5)});
 var src=function(log,bw,food){return {log:log,bw:bw||[],cardio:[],food:food||[]}};
 try{
 R.REP_CAP=REP_CAP;R.need=weekPlan(W);R.Q=GAME.xp.quest;R.PD=GAME.xp.proteinDay;R.k=GAME.quest.progressLifts;R.floor=DAY_TARGETS.p[0]-PROFILE.verdict.proteinShortG;R.wid=PROFILE.weighInDay;
 t('three',function(){return weeklyQuests(src(hist),'2030-03-05').map(function(q){return q.id})});
 t('stable',function(){var a=weeklyQuests(src(hist),'2030-03-05')[0];var pick=a.lifts[0];
  var log=hist.concat([S('2030-03-05',pick.slice(5),100,REP_CAP)]);var b=weeklyQuests(src(log),'2030-03-06')[0];
  return {a:a.lifts,b:b.lifts,done:b.done,date:b.date,liveKind:(targetFor(pick,'main',{before:'2030-03-06',log:log})||{}).kind,asOfKind:(targetFor(pick,'main',{before:W,log:log})||{}).kind,pick:pick}});
 t('weeks',function(){var picks=[];for(var i=0;i<8;i++){var wk=addDaysKey(W,7*i);picks.push(weekQuestPlan(wk,hist).pick.join('+'))}
  return {picks:picks,again:weekQuestPlan(W,hist).pick.join('+')===picks[0]}});
 t('held',function(){var all=[];for(var i=0;i<8;i++)all=all.concat(weekQuestPlan(addDaysKey(W,7*i),hist).pick);var p=weekQuestPlan(W,hist);return {named:all.indexOf('V198 H')>=0,care:p.care,careNeed:p.careNeed}});
 t('fallback',function(){var q=weeklyQuests(src([]),'2030-03-05')[0];return [q.text,q.lifts.length]});
 t('care',function(){var log=hist.concat([S('2030-03-04','P1',20,10)]);var a=weeklyQuests(src(log),'2030-03-05')[2];
  var b=weeklyQuests(src(log.concat([S('2030-03-06','H',100,5)])),'2030-03-07')[2];return [a.text,a.have,a.need,a.done,b.have,b.done]});
 t('showup',function(){var six=function(d){var o=[];for(var i=0;i<GAME.xp.sessionMinSets;i++)o.push(S(d,'L1',100,5));return o};
  var a=weeklyQuests(src(hist.concat(six('2030-03-04'))),'2030-03-05')[1],b=weeklyQuests(src(hist),'2030-03-05')[1];return [a.text,a.done,a.date,b.done,b.have]});
 t('weighIn',function(){CARE=false;try{var wd=weighInWd(),dOf=function(k){for(var i=0;i<7;i++){var d=addDaysKey(W,i);if(wdKeyOf(d)===k)return d}},other=dOf(wd==='mon'?'tue':'mon');
  var a=weeklyQuests(src(hist,[{d:other,w:150}]),'2030-03-10')[2],b=weeklyQuests(src(hist,[{d:dOf(wd),w:150}]),'2030-03-10')[2];
  return {wd:wd,a:[a.text,a.done],b:[b.text,b.done,b.date===dOf(wd)]}}finally{CARE=true}});
 t('xpOnce',function(){var six=function(d){var o=[];for(var i=0;i<GAME.xp.sessionMinSets;i++)o.push(S(d,'L1',100,5));return o};
  var log=hist.concat(six('2030-03-04'),six('2030-03-06'),[S('2030-03-04','P1',20,10),S('2030-03-06','L1',100,REP_CAP)]);var G=gameCompute(src(log),'2030-03-10');
  var qe=G.events.filter(function(e){return e.kind==='quest'&&e.ref.indexOf(W)===0});return {n:qe.length,xp:qe.reduce(function(s,e){return s+e.xp},0),refs:qe.map(function(e){return e.ref})}});
 t('protein',function(){var f=[{d:'2030-03-04',n:3,pend:0,p:R.floor},{d:'2030-03-05',n:3,pend:1,p:R.floor+50},{d:'2030-03-06',n:3,pend:0,p:R.floor-1},{d:'2030-03-07',n:0,pend:0,p:0},{d:'2030-03-12',n:2,pend:0,p:R.floor+20}];
  return gameCompute(src([],[],f),'2030-03-10').events.filter(function(e){return e.kind==='proteinDay'}).map(function(e){return e.date+':'+e.xp})});
 // the live path: food days read from dj-foodlog-<date> through dayFoodTotals (a pending meal makes the day uncounted)
 t('liveFood',function(){localStorage.setItem('dj-foodlog-2030-03-04',J([{id:'f1',kcal:900,p:R.floor,c:0,f:0}]));
  localStorage.setItem('dj-foodlog-2030-03-05',J([{id:'f2',kcal:900,p:R.floor+40,c:0,f:0},{id:'f3',pending:true,text:'later'}]));
  var fd=gameFoodDays();var G=gameNow('2030-03-10');return {fd:fd,ev:G.events.filter(function(e){return e.kind==='proteinDay'}).map(function(e){return e.date})}});
 t('card',function(){localStorage.setItem('dj-workout-log',J(hist));renderProgressCard();var h=document.getElementById('progressCard').innerHTML;return h.replace(/<[^>]*>/g,'|').replace(/\\|+/g,'|')});
 }finally{baseDaysFor=origB;progPhase=origP}
 return R})()`;
const n=run(MOD,2030,2,5,{probe,seed,patch:holdPatch});
if(n.fatal){ok(false,'threw '+n.fatal.split('\n')[0]);return}
const R=n.probe;
ok(J(R.three)===J(['progress','showup','care']),'exactly three quests a week: Progress, Show up, Look after it ('+J(R.three)+')');
const St=R.stable||{};
ok(Array.isArray(St.a)&&St.a.length===R.k&&J(St.a)===J(St.b),'the Progress pick is fixed by the week\'s Monday: '+R.k+' lifts, unchanged after a set that moves one\'s target ('+J(St).slice(0,240)+')');
ok(St.done===true&&St.date==='2030-03-05'&&St.liveKind==='go-up'&&St.asOfKind==='beat-reps','hitting '+R.REP_CAP+' reps on a named lift completes it (dated that day); the target after that set is go-up, the as-of-Monday one still beat-reps');
const Wk=R.weeks||{};
ok(Array.isArray(Wk.picks)&&new Set(Wk.picks).size>1&&Wk.again===true,'the pick changes with the week key and is the same every time for a week ('+J(Wk.picks)+')');
const H=R.held||{};
ok(H.named===false&&Array.isArray(H.care)&&H.care.includes('V198 H')&&H.care.includes('V198 P1'),'a held lift is never named by Progress; it is in the care block with the Prep exercises ('+J(H)+')');
ok(Array.isArray(R.fallback)&&R.fallback[0]==='Progress: set a PR on a lift that is not on hold'&&R.fallback[1]===0,'no beat-reps lift that week → the PR quest ('+J(R.fallback)+')');
ok(Array.isArray(R.care)&&/^Look after it: do the Prep \/ rehab block on 1 day$/.test(R.care[0])&&R.care[1]===1&&R.care[3]===true&&R.care[4]===1,'the care quest counts dates with a set of a block exercise, up to its need ('+J(R.care)+')');
ok(Array.isArray(R.showup)&&/^Show up: train 1 of 3 planned gym days$/.test(R.showup[0])&&R.showup[1]===true&&R.showup[2]==='2030-03-04'&&R.showup[3]===false&&R.showup[4]===0,'Show up = weekPlan\'s need of the planned gym days, done by a training day ('+J(R.showup)+')');
const WI=R.weighIn||{};
ok(WI.wd&&J(WI.a)===J(['Look after it: log the '+R.wid+' weigh-in',false])&&WI.b&&WI.b[1]===true&&WI.b[2]===true,'no care section and no hold → the '+R.wid+' weigh-in quest; a weigh-in on another day does not do it ('+J(WI)+')');
const XO=R.xpOnce||{};
ok(XO.n===3&&XO.xp===3*R.Q&&new Set(XO.refs).size===3,'each done quest pays '+R.Q+' XP once (three done → '+3*R.Q+') ('+J(XO)+')');
ok(J(R.protein)===J(['2030-03-04:'+R.PD]),'protein: a fully counted day at the floor ('+R.floor+' g) earns '+R.PD+'; a day with a pending meal, one under the floor, an empty one and a future one earn nothing ('+J(R.protein)+')');
const LF=R.liveFood||{};
ok(J(LF.ev)===J(['2030-03-04'])&&Array.isArray(LF.fd)&&LF.fd.find(f=>f.d==='2030-03-05').pend===1,'the live food days come from dj-foodlog-<date> through dayFoodTotals; the day with a pending meal earns nothing ('+J(LF).slice(0,200)+')');
ok(/\|This week's quests · \+\d+ XP each\|/.test(R.card||'')&&/\|0 of 1\|Progress: hit \d+ reps on one of V198/.test(R.card||'')&&/\|0 of 1\|Show up: train 1 of 3/.test(R.card||''),'the Progress card lists the three quests, each with its state in words ('+J(R.card||'').slice(0,320)+')');
const cfg=run(MOD,2030,2,5,{probe:'1',patch:s=>s.replace('quest:{progressLifts:3}','quest:{progressLifts:0}')});
ok(/GAME\.quest\.progressLifts must be a whole number >= 1/.test(cfg.fatal||cfg.errors.join('\n')),'GAME.quest.progressLifts 0 → a CONFIG ERROR');
const miss=run(MOD,2030,2,5,{probe:'1',patch:s=>s.replace(',proteinDay:10,quest:30}','}')});
ok(/GAME\.xp\.proteinDay must be a number/.test(miss.fatal||miss.errors.join('\n'))&&/GAME\.xp\.quest must be a number/.test(miss.fatal||miss.errors.join('\n')),'GAME.xp.proteinDay and .quest are required (CONFIG ERRORs)');
};

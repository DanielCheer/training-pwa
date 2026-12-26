/* Public harness section — v186: the data files hold data, the engine derives. The Build phase is the phase with
   role "build" (it was a regex on the display name: renaming "P2 · Build" turned the weight targets off); the
   phases' weeks, the hold and the date ranges are derived in app/schedule.js; a day rotates through MON_VARIANTS
   because it says rotate:true (it was k==='mon' on the first epoch); and the routine copy and tolerances the engine
   showed as literals (the default finisher, the cardio activities, the weigh-in day, the day verdict's slack and
   advice) are PROFILE's. Runs on whichever data set the harness loaded; the patches match both. */
module.exports=({run,ok,MOD})=>{
const fs=require('fs'),path=require('path');
console.log('\n=== P76. Programme shape derived; rotation by field; routine copy from PROFILE (v186) ===');
const J=JSON.stringify;
// 1. renaming the Build phase keeps the targets on it
{const n=run(MOD,2026,7,20,{probe:'({b:BUILD_PHASE,n:PHASES[BUILD_PHASE]&&PHASES[BUILD_PHASE].n,errs:0})',patch:s=>s.replace('{n:"P2 · Build"','{n:"P2 · Overload"')});
 ok(!n.fatal&&n.probe&&n.probe.b===1&&n.probe.n==='P2 · Overload','a renamed Build phase is still the Build phase (role, not name): '+J(n.probe||n.fatal))}
// 2. a duplicated role and an unknown hold role fail loud; the unknown hold follows the calendar
{const n=run(MOD,2026,7,20,{probe:'({hold:HOLD_AT_PHASE})',patch:s=>s.replace('{n:"P3 · Peak",','{n:"P3 · Peak",role:"build",')});
 ok(n.errors.some(e=>/CONFIG ERROR: PHASES: a role is given to more than one phase/.test(e)),'two phases with role "build" → a config error ('+n.errors.filter(e=>/CONFIG/.test(e)).slice(0,1)+')')}
{const n=run(MOD,2026,7,20,{probe:'({hold:HOLD_AT_PHASE})',patch:s=>s.replace(/const HOLD_AT_ROLE=(null|"build");/,'const HOLD_AT_ROLE="peaking";')});
 ok(!n.fatal&&n.probe.hold===null&&n.errors.some(e=>/HOLD_AT_ROLE "peaking" is no phase's role/.test(e)),'an unknown HOLD_AT_ROLE → a config error, and the calendar runs ('+J(n.probe)+')')}
// 3. rotation follows the field: off on Monday, on for Thursday
const rot=`(function(){var R={mon:{},thu:{}};MON_VARIANTS.push(MON_VARIANTS[0].slice().reverse()); // a second variant makes the rotation visible
 for(var w=0;w<TOTAL_WEEKS;w++)['mon','thu'].forEach(function(k){var d=tabDate(k,fmtDayKey(new Date(START.getFullYear(),START.getMonth(),START.getDate()+w*7+1,12)));
  if(baseDaysFor(d)!==DAYS||activeOverride(d)&&activeOverride(d).days[k]||pickedSession(d))return;
  R[k][dayObj(k,d).secs.main.map(function(e){return e.n}).join('|')]=1});
 return {mon:Object.keys(R.mon).length,thu:Object.keys(R.thu).length}})()`;
{const n=run(MOD,2026,7,20,{probe:rot,patch:s=>s.replace('{k:"mon",l:"MON",rotate:true,','{k:"mon",l:"MON",').replace('{k:"thu",l:"THU",','{k:"thu",l:"THU",rotate:true,')});
 ok(!n.fatal&&n.probe&&n.probe.mon===1&&n.probe.thu>1,'rotate:true moved from Monday to Thursday: Monday keeps one main block, Thursday rotates ('+J(n.probe||n.fatal)+')')}
// 4. the routine copy and the verdict's slack come from PROFILE
const P=s=>s.replace('finisher:"stairmaster 10–20 min → sauna 15–20 min"','finisher:"walk 10 min"').replace('weighInDay:"Sunday"','weighInDay:"Saturday"')
 .replace('activities:["Stairmaster","Sauna","Bike","Run"]','activities:["Rower","Walk"]').replace('rulesTitle:"Sauna + Stairmaster Rules"','rulesTitle:"Rower Rules"')
 .replace('verdict:{proteinShortG:5,','verdict:{proteinShortG:0,').replace('proteinFix:"a shake would fix it"','proteinFix:"add a yogurt"');
const copy=`(function(){var R={};
 WEEK_OVERRIDES.length=0;var D=baseDaysFor(tabDate(day)).find(function(d){return d.k===day});delete D.fin;renderDay(); /* no override supplies a fin */R.meta=document.getElementById('dmeta').textContent;
 lsSet('dj-bw-log','[]');renderBW();R.bw=document.getElementById('bwList').innerHTML;
 R.cardio=cardioSectionHtml();
 var pl=DAY_TARGETS.p[0],kl=DAY_TARGETS.kcal[0];
 R.verdict=dayVerdict({n:1,prov:{kcal:kl,p:pl-3,c:0,f:0},draft:{n:0},unknown:[],est:[]});
 return R})()`;
{const n=run(MOD,2026,7,20,{probe:copy,patch:P});
 const R=n.probe||{};
 ok(!n.fatal&&/finish: walk 10 min$/.test(R.meta||''),'a day with no fin shows PROFILE.finisher ("'+(R.meta||n.fatal)+'")');
 ok(/log Saturday morning's number here/.test(R.bw||''),'the empty weigh-in card names PROFILE.weighInDay');
 ok(/addCardio\('Rower'\)/.test(R.cardio||'')&&/addCardio\('Walk'\)/.test(R.cardio||'')&&!/addCardio\('Stairmaster'\)/.test(R.cardio||'')&&/Rower Rules/.test(R.cardio||''),"the cardio buttons and the rules title are PROFILE.cardio's");
 ok(/3g short on protein\*\* — add a yogurt/.test(R.verdict||''),"the verdict uses PROFILE.verdict's slack (0 g → 3 g short is called) and its advice (\""+R.verdict+'")')}
// 5. missing routine copy fails loud
{const n=run(MOD,2026,7,20,{probe:'1',patch:s=>s.replace('verdict:{proteinShortG:5,kcalOver:150,kcalUnder:200,','verdictOld:{proteinShortG:5,kcalOver:150,kcalUnder:200,')});
 ok(n.errors.some(e=>/CONFIG ERROR: PROFILE.verdict needs/.test(e)),'a PROFILE without verdict → a config error')}
// 6. no data file declares a derived value
const dataDir=path.join(__dirname,'..','..','data');
const decl=fs.readdirSync(dataDir).filter(f=>f.endsWith('.js')).map(f=>[f,fs.readFileSync(path.join(dataDir,f),'utf8')])
 .filter(([f,s])=>/const (TOTAL_WEEKS|BUILD_PHASE|BUILD_START|HOLD_AT_PHASE|HOLD_END_WEEK)\b|\/build\/i|PHASES\.forEach\(\(p,i\)=>/.test(s)).map(([f])=>f);
ok(!decl.length,'data/*.js declare no derived programme value and generate no phase ranges ('+J(decl)+')');
};

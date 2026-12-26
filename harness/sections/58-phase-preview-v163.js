/* Public harness section — looking at a phase no longer changes the programme's phase (v163). Before v163 one
   variable meant both "the chip I tapped" and "where the programme is": tapping another phase chip changed every
   🎯 target, the workout summary's context and the push's `phase` until the app was reloaded. Now progPhase (set
   only by resolveWeek) drives targets, the context, the push and the timeline; viewPhase (the chip) drives only the
   phase row, the banner (which says "Preview" while they differ) and the cards' prescription text, and resolveWeek
   (boot, day roll) puts it back. Runs on whatever data is loaded. */
module.exports=async({run,ok,MOD})=>{
console.log('\n=== P58. Looking at a phase no longer changes the programme\'s phase (v163) ===');
const probe=`(function(){var R={views:[]};
 var Y=fmtDayKey(new Date(Date.now()-864e5));
 // every TARGETS lift gets one prior set, so each target kind (go-up / beat-reps / hold / seed) is exercised
 var log=Object.keys(TARGETS).filter(function(n){return ldOf(n)}).map(function(n,i){var ld=ldOf(n),c=LOAD_TYPES[ld];
  return c.effort?{id:'w-p'+i,date:Y,day:wdKeyOf(Y),exercise:n,weight:null,sets:1,reps:null,sec:30,ld:ld}:{id:'w-p'+i,date:Y,day:wdKeyOf(Y),exercise:n,weight:50,sets:1,reps:i%2?REP_CAP:5,ld:ld,unit:c.unit||'lb'}});
 localStorage.setItem('dj-workout-log',JSON.stringify(log));
 var targets=function(){var o={};Object.keys(TARGETS).forEach(function(n){['main','power'].forEach(function(sk){o[n+'|'+sk]=JSON.stringify(targetFor(n,sk))})});return JSON.stringify(o)};
 var ctx=function(){writeWorkoutCtx();var c=JSON.parse(localStorage.getItem('dj-workout-ctx'));return {phase:c.phase,lifts:JSON.stringify(c.lifts.map(function(l){return [l.exercise,l.rx,l.target]}))}};
 // a card whose rx differs between phases, on today's tab
 var wd=wdKeyOf(localDayKey()),D=dayObj(wd),card=null;
 Object.keys(D.secs).some(function(s){return (D.secs[s]||[]).some(function(e,i){if(e&&Array.isArray(e.rx)&&e.rx.length>1&&new Set(e.rx).size>1){card={sec:s,i:i,rx:e.rx.slice()};return true}})});
 if(card){setDay(wd);setSec(card.sec)}
 R.prog=progPhase;R.view0=viewPhase;R.n=PHASES.length;R.card=card;
 R.base={targets:targets(),ctx:ctx(),push:gatherDeviceLogs().phase,tl:tlWeek()};
 for(var k=0;k<PHASES.length;k++){setPhase(k);
  var v={k:k,view:viewPhase,prog:progPhase,targets:targets(),ctx:ctx(),push:gatherDeviceLogs().phase,tl:tlWeek(),
   chipOn:(document.getElementById('phrow').innerHTML.match(/<button class="on"[^>]*>([^<]*)/)||[])[1],
   pban:document.getElementById('pban').innerHTML};
  if(card){renderContent();v.content=document.getElementById('content').innerHTML}
  R.views.push(v)}
 // a day roll (resolveWeek) ends a preview
 setPhase((progPhase+1)%PHASES.length);R.beforeRoll=viewPhase;resolveWeek();R.afterRoll=viewPhase;
 localStorage.setItem('dj-workout-log','[]');
 return R})()`;
const n=run(MOD,2026,9,26,{probe});
if(n.fatal){ok(false,'threw '+n.fatal.split('\n')[0]);return}
const R=n.probe,strip=h=>String(h).replace(/<[^>]*>/g,'');
ok(R.view0===R.prog,'at boot the chip shows the programme\'s phase ('+R.prog+')');
ok(R.n>1,'the loaded programme has more than one phase to look at ('+R.n+')');
R.views.forEach(v=>{
 const tag='chip '+v.k+(v.k===R.prog?' (the programme\'s)':' (a preview)');
 ok(v.view===v.k&&v.prog===R.prog,tag+': viewPhase follows the chip, progPhase stays '+R.prog);
 ok(v.targets===R.base.targets,tag+': targetFor is unchanged for every TARGETS lift (main and power)');
 ok(v.ctx.phase.i===R.prog&&v.ctx.lifts===R.base.ctx.lifts,tag+': the workout summary context keeps phase.i '+R.prog+' and the same lifts, rx and targets');
 ok(v.push===R.prog,tag+': the push sends phase '+R.prog+' (got '+v.push+')');
 ok(v.tl===R.base.tl,tag+': the timeline marker week is unchanged');
 ok(v.chipOn&&v.chipOn===strip(v.chipOn),tag+': the tapped chip is the one marked ('+v.chipOn+')');
 const prev=/class="pprev"/.test(v.pban);
 ok(prev===(v.k!==R.prog),tag+': the banner '+(v.k!==R.prog?'says it is a preview':'has no preview line'));
 if(prev)ok(/Preview — the programme is in <b>[^<]+<\/b>; the 🎯 targets follow it\./.test(v.pban)&&new RegExp('onclick="setPhase\\(progPhase\\)"').test(v.pban),tag+': "Preview — the programme is in …" with a way back');
 if(R.card&&v.content!=null){const rx=R.card.rx[v.k]||R.card.rx[0];
  ok(strip(v.content).indexOf(strip(rx))>=0,tag+': the cards show that phase\'s prescription ("'+strip(rx)+'")')}
});
if(!R.card)ok(true,'(no card on today\'s tab has a phase-dependent rx; the prescription check is skipped)');
ok(R.beforeRoll!==R.prog&&R.afterRoll===R.prog,'resolveWeek (boot, day roll) puts the chip back on the programme\'s phase');
};

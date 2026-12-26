/* Public harness section — v180: the step a lift goes up by comes from its load type (or its own TARGETS inc), and
   "no ramp" is a real setting. Before, every lift without its own inc went up 5 in whatever unit it had: a box jump at
   8 reps was told to go up (+5 inches). The card's rule text and the highlighted plate came from literals. */
module.exports=({run,ok,MOD})=>{
console.log('\n=== P70. Increments from the load type; noRamp (v180) ===');
const P='2026-12-19'; // a prior session (the pinned day is 12/26)
const row=(id,ex,weight,reps)=>({id,date:P,day:'sat',exercise:ex,weight,sets:1,reps,unit:'lb'});
// TARGETS for these lifts are set here, so the section reads the same on the demo and the owner's program
const probeFor=noRamp=>`(function(){var R={};
 TARGETS['Barbell Bench Press']={t0:135,inc:5${noRamp?',noRamp:true':''}};TARGETS['Trap Bar Deadlift']={t0:225,inc:10};
 var lib=Object.keys(LD_BY_NAME),free=function(t){return lib.find(function(n){return LD_BY_NAME[n]===t&&!TARGETS[n]})};
 R.stack=free('stack');R.db=free('db');R.box=lib.find(function(n){return LD_BY_NAME[n]==='box'});
 R.inBuild=progPhase>=BUILD_PHASE;
 var log=[${JSON.stringify(row('a','Barbell Bench Press',135,7))},${JSON.stringify(row('b','Trap Bar Deadlift',225,7))}];
 log.push({id:'c',date:'${P}',day:'sat',exercise:R.stack,weight:100,sets:1,reps:7,unit:'lb'});
 log.push({id:'d',date:'${P}',day:'sat',exercise:R.box,weight:24,sets:1,reps:8,unit:'in'});
 localStorage.setItem('dj-workout-log',JSON.stringify(log));
 var k=function(n){var t=targetFor(n,'str');return t?[t.kind,t.weight]:null};
 R.bench=k('Barbell Bench Press');R.trap=k('Trap Bar Deadlift');R.stackT=k(R.stack);R.boxT=k(R.box);
 R.est=(targetFor(R.db,'str')||{}).text||'';
 R.hl=(platePanelInner('x','Barbell Bench Press').match(/grow hl"[^>]*>([0-9.]+)</)||[])[1];
 return R})()`;
const probe=probeFor(false);
const base=run(MOD,2026,11,26,{probe});
if(base.fatal){ok(false,'threw '+base.fatal.split('\n')[0]);return}
const B=base.probe;
if(!B.inBuild){ok(false,'the pinned date must be in Build for targets to show');return}
ok(B.bench&&B.bench[0]==='go-up'&&B.bench[1]===140,'Bench 135×7: go up by its TARGETS inc (5) → 140 ('+B.bench+')');
ok(B.trap&&B.trap[0]==='go-up'&&B.trap[1]===235,'Trap bar 225×7: its own TARGETS inc (10) wins → 235 ('+B.trap+')');
ok(B.stackT&&B.stackT[0]==='go-up'&&B.stackT[1]===105,'a stack lift with no TARGETS entry steps by LOAD_TYPES.stack.inc (5) → 105 ('+B.stackT+')');
ok(B.boxT&&B.boxT[0]!=='go-up'&&B.boxT[1]===24,'a box jump at 8 reps is not go-up: a box height never auto-ramps ('+B.boxT+')');
ok(/to failure at 5–6 reps, \+weight when you get 7/.test(B.est),'the establish text reads REP_RANGE and REP_CAP ("'+B.est+'")');
ok(B.hl==='45','the highlighted plate is PLATE_SIZES[0] (45)');
// the same lifts with the settings changed: every number follows config, nothing is a literal
const patch=s=>s
 .replace('"unit":"lb","wMax":1000,"inc":5}','"unit":"lb","wMax":1000,"inc":2.5}')
 .replace('const REP_CAP=7;','const REP_CAP=8;').replace('const REP_RANGE=[5,6];','const REP_RANGE=[6,7];')
 .replace('const PLATE_SIZES=[45,25,10,5,2.5];','const PLATE_SIZES=[20,10,5,2.5];');
const nr=run(MOD,2026,11,26,{probe:probeFor(true)});
ok(nr.probe&&nr.probe.bench&&nr.probe.bench[0]==='beat-reps'&&nr.probe.bench[1]===135,'noRamp: Bench at 7 reps keeps its weight — beat the reps, never go up ('+(nr.probe&&nr.probe.bench)+')');
const alt=run(MOD,2026,11,26,{probe,patch});
if(alt.fatal){ok(false,'patched run threw '+alt.fatal.split('\n')[0]);return}
const A=alt.probe;
ok(A.stackT&&A.stackT[0]==='beat-reps','REP_CAP 8: 7 reps no longer earns the bump ('+A.stackT+')');
ok(/to failure at 6–7 reps, \+weight when you get 8/.test(A.est),'the establish text follows REP_RANGE / REP_CAP');
ok(A.hl==='20','the highlighted plate follows PLATE_SIZES[0]');
const alt2=run(MOD,2026,11,26,{probe,patch:s=>s.replace('"unit":"lb","wMax":1000,"inc":5}','"unit":"lb","wMax":1000,"inc":2.5}')});
ok(alt2.probe&&alt2.probe.stackT&&alt2.probe.stackT[1]===102.5,'LOAD_TYPES.stack.inc 2.5 → the stack lift steps 2.5 ('+(alt2.probe&&alt2.probe.stackT)+')');
// fail loud: a type without inc, a TARGETS inc on a type that never ramps, a non-boolean noRamp, a bad REP_RANGE
const INJECT='Object.assign(TARGETS,{"Box Jump":{t0:24,inc:2},"Pull-up":{t0:-20,noRamp:"yes"}});(function sanityCheck(){';
const bad=run(MOD,2026,11,26,{patch:s=>s.replace('(function sanityCheck(){',INJECT).replace('const REP_RANGE=[5,6];','const REP_RANGE=[5,7];')});
const noInc=run(MOD,2026,11,26,{patch:s=>s.replace('"unit":"in","wMax":72,"inc":null}','"unit":"in","wMax":72}')});
const E=bad.errors.join('\n')+'\n'+noInc.errors.join('\n');
ok(/LOAD_TYPES\.box needs inc/.test(E),'a load type without inc is a config error');
ok(/"Box Jump" sets inc, but its load type \(box\) never auto-ramps/.test(E),'a TARGETS inc on a box lift is a config error');
ok(/"Pull-up"\.noRamp must be true or false/.test(E),'a non-boolean noRamp is a config error');
ok(/REP_RANGE must be/.test(E),'REP_RANGE reaching REP_CAP is a config error');
ok(!base.errors.length,'no console errors on the real config ('+base.errors.slice(0,2).join(' | ')+')');
};

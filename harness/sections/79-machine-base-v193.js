/* Public harness section — v193: a plate machine's starting weight is program DATA. BASE_BY_NAME (an optional
   program global) gives a plate-loaded exercise its own starting weight; baseFor reads the phone's override, else
   BASE_BY_NAME, else the load type's `base`, and the plate panel, its total and the typed-total hint follow it. A
   machine (its load type has machine:true) whose base is above 0 says so on its card; a 0 lb machine and a bar say
   nothing. sanityCheck refuses an entry that is not a plate-loaded program exercise or not 0..BASE_MAX lb; a data file
   without the global still runs. The section adds its own exercises, so it reads the same on the demo and the owner's
   program (and on a v192 tree, whose data has no BASE_BY_NAME: the patch then declares it). */
module.exports=({run,ok,MOD})=>{
console.log('\n=== P79. Machine starting weight from the program (v193) ===');
const J=JSON.stringify;
// the section's exercises: a sled with a 15 lb start, a sled with none, a bar with its own 35 lb base, a stack lift
const LD='"V193 Sled":"sled","V193 Zero Sled":"sled","V193 Bar":"bar","V193 Stack":"stack",';
const withBases=entries=>s=>{s=s.replace('const LD_BY_NAME={','const LD_BY_NAME={'+LD);
 return /const BASE_BY_NAME=\{/.test(s)?s.replace('const BASE_BY_NAME={','const BASE_BY_NAME={'+entries+','):s.replace('const LD_BY_NAME={','const BASE_BY_NAME={'+entries+'};\nconst LD_BY_NAME={')};
const GOOD='"V193 Sled":15,"V193 Bar":35';
const T='2026-12-26',Y='2026-12-19';
const probe=`(function(){var R={},t=function(k,f){try{R[k]=f()}catch(e){R[k]='threw: '+String(e&&e.message||e)}};
 t('sled',function(){return baseFor('V193 Sled')});t('zero',function(){return baseFor('V193 Zero Sled')});t('bar',function(){return baseFor('V193 Bar')});
 t('over',function(){saveBaseOverride('V193 Sled',25);var v=baseFor('V193 Sled');saveBaseOverride('V193 Sled',null);return [v,baseFor('V193 Sled')]});
 t('overZero',function(){saveBaseOverride('V193 Sled',0);var v=[baseFor('V193 Sled'),machineBaseLine('V193 Sled')];saveBaseOverride('V193 Sled',null);return v});
 t('total',function(){plateState.x={side:[45]};return plateTotal('x','V193 Sled')});
 t('panel',function(){plateState.x={side:[45]};return platePanelInner('x','V193 Sled').replace(/<[^>]*>/g,'').replace(/\\s+/g,' ')});
 t('hint',function(){return [totalHintText('V193 Sled',115),totalHintText('V193 Sled',null)]});
 t('lines',function(){return {sled:machineBaseLine('V193 Sled'),zero:machineBaseLine('V193 Zero Sled'),bar:machineBaseLine('V193 Bar'),stack:machineBaseLine('V193 Stack')}});
 t('card',function(){setDay(wdKeyOf(workoutDayKey()));var h=exRow({n:'V193 Sled',rx:['3 × 6'],t:[]},0);
  return {line:/Machine starts at 15 lb — included in the total/.test(h),inName:/Machine starts at 15 lb/.test(h.slice(0,h.indexOf('<div class="exb">'))),
   zero:/Machine starts/.test(exRow({n:'V193 Zero Sled',rx:['3 × 6'],t:[]},1)),bar:/Machine starts|starts at/.test(exRow({n:'V193 Bar',rx:['3 × 6'],t:[]},2))}});
 // the target and the "last" line are totals: a 15 + 2×45 = 105 lb set reads 105 lb, never the plates alone
 t('tgt',function(){localStorage.setItem('dj-workout-log',JSON.stringify([{id:'m1',date:'${Y}',day:wdKeyOf('${Y}'),exercise:'V193 Sled',weight:105,sets:1,reps:5,ld:'sled',unit:'lb',plates:{base:15,side:[45]}}]));
  var g=targetFor('V193 Sled','main');return g?[g.kind,g.weight,g.text]:null});
 t('machines',function(){return Object.keys(LOAD_TYPES).filter(function(k){return LOAD_TYPES[k].machine}).sort()});
 return R})()`;
const n=run(MOD,2026,11,26,{probe,patch:withBases(GOOD)});
if(n.fatal){ok(false,'threw '+n.fatal.split('\n')[0]);return}
const R=n.probe,cfg=n.errors.filter(e=>/CONFIG ERROR/.test(e));
ok(!cfg.length,'the section\'s good BASE_BY_NAME entries load without a config error'+(cfg.length?' — '+cfg.slice(0,2).join(' | '):''));
ok(R.sled===15,'baseFor falls back to BASE_BY_NAME: a sled with a 15 lb entry starts at 15 ('+J(R.sled)+')');
ok(R.zero===0&&R.bar===35,'no entry → the load type\'s base (sled 0); a bar\'s own entry wins over its type\'s 45 (35) ('+J([R.zero,R.bar])+')');
ok(J(R.over)==='[25,15]','the phone\'s override still wins (25), and clearing it goes back to BASE_BY_NAME (15) ('+J(R.over)+')');
ok(J(R.overZero)==='[0,""]','an override of 0 is a 0 lb machine: no starting-weight line ('+J(R.overZero)+')');
ok(R.total===105,'plateTotal adds the program\'s start: 15 + 2×45 = 105 ('+J(R.total)+')');
ok(typeof R.panel=='string'&&/sled: 15 lb/.test(R.panel)&&/15 sled \+ 2×45\/side = 105 lb/.test(R.panel),'the plate panel shows the 15 lb start and "15 sled + 2×45/side = 105 lb" (it said "bar" for every type) ('+J(R.panel).slice(0,160)+')');
ok(Array.isArray(R.hint)&&R.hint[0]==='15 lb sled + 50/side'&&R.hint[1]==='sled 15 lb · type the total','the typed-total hint splits the total around the 15 lb start ('+J(R.hint)+')');
const L=R.lines||{};
ok(/Machine starts at 15 lb — included in the total/.test(L.sled||''),'a machine with a 15 lb start says "Machine starts at 15 lb — included in the total" ('+J(L.sled)+')');
ok(L.zero===''&&L.bar===''&&L.stack==='','no line for a 0 lb machine, a bar with a base (35 lb), or a stack lift ('+J([L.zero,L.bar,L.stack])+')');
ok(R.card&&R.card.line&&R.card.inName&&!R.card.zero&&!R.card.bar,'the card renders the line in its header, under the target and last lines; the 0 lb machine\'s and the bar\'s cards do not ('+J(R.card)+')');
ok(/Machine starts/.test(L.sled||'')&&!/<button|onclick|role=/.test(L.sled),'the line is text only: no tap target to size (v170), its meaning in words (v171)');
ok(Array.isArray(R.tgt)&&R.tgt[1]===105&&/^105 lb/.test(R.tgt[2]),'the target is the logged TOTAL (105 lb, the start included): '+J(R.tgt));
ok(J(R.machines)==='["belt","sled"]','machine:true is config — LOAD_TYPES flags sled and belt, not the bars ('+J(R.machines)+')');
// sanityCheck: every entry a plate-loaded program exercise, 0..BASE_MAX lb
const bad=run(MOD,2026,11,26,{probe:'BASE_MAX',patch:withBases('"V193 Stack":10,"V193 Zero Sled":-5,"V193 Bar":1001,"V193 Nope":15')});
const E=bad.fatal?bad.fatal:bad.errors.join('\n');
ok(!bad.fatal&&/BASE_BY_NAME "V193 Stack" is loaded as "stack", which takes no plates/.test(E),'a non-plate exercise in BASE_BY_NAME → a config error');
ok(/BASE_BY_NAME "V193 Zero Sled" must be a weight from 0 to 1000 lb \(got -5\)/.test(E),'a negative starting weight → a config error');
ok(bad.probe===1000&&/BASE_BY_NAME "V193 Bar" must be a weight from 0 to 1000 lb \(got 1001\)/.test(E),'a starting weight over BASE_MAX (1000) → a config error');
ok(/BASE_BY_NAME "V193 Nope" is not a program exercise/.test(E),'an unknown exercise in BASE_BY_NAME → a config error');
const flag=run(MOD,2026,11,26,{probe:'1',patch:s=>s.replace('"stack":{"pick":"Cable / stack machine",','"stack":{"pick":"Cable / stack machine","machine":true,')});
ok(!flag.fatal&&flag.errors.some(e=>/LOAD_TYPES\.stack\.machine must be true on a plate type/.test(e)),'machine:true on a type without plates → a config error');
// a data file without the global (an install that predates v193) still runs on the type defaults
const old=run(MOD,2026,11,26,{probe:'({b:typeof PROGRAM_BASES=="object"?JSON.stringify(PROGRAM_BASES):null,s:baseFor("V193 Sled")})',
 patch:s=>s.replace('const BASE_BY_NAME=','const BASE_BY_NAME_RETIRED=').replace('const LD_BY_NAME={','const LD_BY_NAME={'+LD)});
ok(!old.fatal&&old.probe&&old.probe.b==='{}'&&old.probe.s===0&&!old.errors.some(e=>/CONFIG ERROR|missing required/.test(e)),'no BASE_BY_NAME in the data → no config error, every base from its load type ('+J(old.probe||(old.fatal||'').split('\n')[0])+')');
};

/* Public harness section — one-tap shake presets (v139). SHAKE_PRESETS (data/profile.js) lists FOODS rows and
   servings; each preset's macros are computed from FOODS. A chip tap logs a FINAL meal on today's food day
   (not pending: never sent to Claude or the draft) and pushes it at once. sanityCheck refuses a preset that
   names a food FOODS does not have. Runs on whatever data is loaded. */
module.exports=({run,ok,MOD})=>{
console.log('\n=== P39. Shake presets ===');
const SRV=x=>x.replace(/const SERVER=null;/,'const SERVER={push:true,inbox:true,autofill:true,drafts:true,photos:true};').replace("const HAS_SERVER=!!SERVER&&location.protocol.startsWith('http');","const HAS_SERVER=!!SERVER;");
const probe=`(function(){var R={},pushes=0;
 fetch=function(u){if(String(u)==='push-logs')pushes++;return Promise.resolve({ok:false,status:503,json:function(){return Promise.resolve(null)}})};
 setTimeout=function(){return 1};
 R.n=SHAKE_PRESETS.length;if(!R.n)return R;
 renderShakeChips();R.chips=document.getElementById('shakeChips').innerHTML;
 var by={};FOODS.forEach(function(f){by[f[0]]=f});var sp=SHAKE_PRESETS[0];
 R.want={kcal:Math.round(sp.items.reduce(function(a,it){return a+by[it[0]][1]*it[1]},0)),p:Math.round(sp.items.reduce(function(a,it){return a+by[it[0]][2]*it[1]},0)*10)/10};
 R.got=shakeMacros(sp);
 var D=todayKey(),before=JSON.parse(localStorage.getItem('dj-foodlog-'+D)||'[]').length;
 addShake(0);var lg=JSON.parse(localStorage.getItem('dj-foodlog-'+D)||'[]');R.added=lg.length-before;R.meal=lg[lg.length-1];
 R.pushes=pushes;R.notDrafting=draftOutstanding(loadDraftState()).every(function(e){return e.id!==R.meal.id});
 renderFoodLog();R.row=document.getElementById('logList').innerHTML;
 return R})()`;
const n=run(MOD,2026,9,26,{probe,patch:SRV});
if(n.fatal){ok(false,'threw '+n.fatal.split('\n')[0]);return}
const R=n.probe;
if(!R.n){ok(true,'no shake presets in this data (the row is hidden)');return}
ok((R.chips.match(/class="shakechip"/g)||[]).length===R.n&&/aria-label="Log [^"]+ kcal, [^"]+ g protein"/.test(R.chips),'one labelled chip per preset ('+R.n+'), full name + macros in aria-label/title');
ok(R.got.kcal===R.want.kcal&&R.got.p===R.want.p,'macros are computed from FOODS ('+R.got.kcal+' kcal, '+R.got.p+' g protein)');
ok(R.added===1&&R.meal.pending===undefined&&R.meal.photoQueued===undefined&&R.meal.kcal===R.got.kcal&&!('preset' in R.meal),'a tap logs one FINAL meal with full macros (v190: no unread preset id)');
ok(R.pushes===1,'it is pushed at once');
ok(R.notDrafting&&R.row.indexOf(escHtmlLite(R.meal.n))>=0,'nothing is queued for Claude or the draft; the meal shows on the day list');
function escHtmlLite(t){return String(t).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')}
const bad=run(MOD,2026,9,26,{patch:s=>s.replace(/const SHAKE_PRESETS=\[/,'const SHAKE_PRESETS=[{id:"x",chip:"x",n:"x",items:[["No Such Food",1]]},')});
ok(!bad.fatal&&bad.errors.some(e=>/"No Such Food" is not a FOODS name/.test(e)),'sanityCheck fail-louds on a preset item that is not a FOODS row');
};

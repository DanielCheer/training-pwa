/* Public harness section — v171: never colour alone. An accent can sit close to the muted text and to the
   caution ink, so every coloured mark must carry its meaning in words or form as well:
   - every flag renders a word, in a bordered pill; every bar has a text label and a text value;
   - a warm-up row has its tint AND a dashed edge AND a left rule AND the words "Warm-up" and "not counted";
   - a drop row is indented under a rule and says "↘ Drop";
   - a picked day / session / section tab is a lighter pane (v212: control glass) with an edge and weight, not a colour. */
module.exports=({run,ok,MOD,fs,path,DIR})=>{
console.log('\n=== P63. Never colour alone (v171) ===');
const css=fs.readFileSync(path.join(DIR,'styles.css'),'utf8').replace(/\/\*[\s\S]*?\*\//g,'');
const rule=sel=>{const m=[...css.matchAll(/([^{}]+)\{([^}]*)\}/g)].filter(m=>m[1].split(',').map(x=>x.trim()).includes(sel));return m.map(x=>x[2]).join(';')};
const probe=`(function(){var $=function(id){return document.getElementById(id)};
 renderFoodLog();renderMealHistory();
 return {logTotals:$('logTotals').innerHTML,goal:$('goalCard').innerHTML,scan:$('scanCard').innerHTML,hist:$('mealHistory').innerHTML,list:$('logList').innerHTML}})()`;
const D='2026-10-26';
const n=run(MOD,2026,9,26,{probe,prof:true,seed:[['dj-seeded','x'],['dj-bw-log','[{"d":"2026-10-25","w":150}]'],
 ['dj-foodlog-'+D,'[{"id":"f1","n":"x","kcal":900,"p":40,"c":90,"f":30,"sugar":120,"fiber":10,"satf":40},{"id":"f2","n":"y"}]'],['dj-foodlog-2026-10-25','[{"id":"f3","n":"z","kcal":3000,"p":190,"c":300,"f":100}]']]});
if(n.fatal){ok(false,'threw '+n.fatal.split('\n')[0]);return}
const all=Object.values(n.probe).join('\n');
const flags=[...all.matchAll(/<span class="flag"[^>]*>([\s\S]*?)<\/span>/g)];
ok(flags.length>0&&flags.every(m=>m[1].replace(/<[^>]*>/g,'').trim().length>0),'every flag renders a word ('+flags.length+' flags)');
ok(/border:1px solid currentColor/.test(rule('.flag')),'a flag is a bordered pill (its edge is its text colour)');
const bars=[...all.matchAll(/<div class="sb">([\s\S]*?)<div class="sbg">/g)];
ok(bars.length>0&&bars.every(m=>{const t=m[1].replace(/<[^>]*>/g,' ').replace(/\s+/g,' ').trim();return /[A-Za-z]/.test(t)&&/\d|—/.test(t)}),'every bar has a text label and a text value ('+bars.length+' bars)');
ok(/repeating-linear-gradient/.test(rule('.sbd')),'the provisional (≈) share of a bar is hatched, not only lighter');
const wu=rule('.logentry.wuset');
ok(/background:var\(--ye-tint\)/.test(wu)&&/dashed/.test(wu)&&/border-left:3px solid var\(--ye\)/.test(wu),'warm-up row: tint + dashed edge + left rule');
const plan=fs.readFileSync(path.join(DIR,'app','plan.js'),'utf8');
ok(/'Warm-up'/.test(plan)&&/<span class="wunc">· not counted<\/span>/.test(plan),'warm-up row: the words "Warm-up" and "not counted" (rendered: section P52)');
ok(/margin:[^;]*10px/.test(rule('.dropline'))&&/border-left:2px solid/.test(rule('.dropline'))&&/<span class="droptag">↘ Drop<\/span>/.test(plan),'drop row: indented, under a rule, and says "↘ Drop" (rendered: section P27)');
for(const sel of ['.row button.on','.seg button.on'])ok(/background:var\(--ctl\)/.test(rule(sel))&&/inset 0 -2px 0/.test(rule(sel))&&/font-weight:800/.test(rule(sel)),sel+': raised, an edge and weight (not a fill)');
};

/* Public harness section — accessibility basics that are easy to regress silently: zoom fixed by the owner's call (v192), every
   form field labelled (static markup AND what the engine renders), the done-circles are real checkboxes
   that report their state, icon-only buttons are named, and the faint --dim text keeps >= 3:1 contrast
   on the card background. v170: every interactive control's class gives it a >= 44 px target, the done circle
   is 26 px with a 46 px hit area and fills with the accent when checked, and links / ghost buttons are underlined
   (Bronze is too close to the muted text for colour alone). */
module.exports=({run,ok,MOD,fs,path,DIR})=>{
console.log('\n=== P11. Accessibility ===');
const html=fs.readFileSync(path.join(DIR,'index.html'),'utf8'),css=fs.readFileSync(path.join(DIR,'styles.css'),'utf8');
// v192 owner decision (docs/design-decisions.md): no pinch or double-tap zoom. The viewport fixes the scale and every
// element allows only panning; text size comes from the type scale, not from zooming.
ok(/maximum-scale\s*=\s*1\b/.test(html)&&/user-scalable\s*=\s*no/.test(html),'viewport fixes the scale (owner decision v192: no zoom)');
ok(/\*\s*,\s*\*::before\s*,\s*\*::after\s*\{[^}]*touch-action\s*:\s*pan-x\s+pan-y/.test(css),'every element allows only panning (no double-tap or pinch zoom)');
// every input/textarea needs a <label for=id> or an aria-label
const unlabelled=h=>{const ids=new Set([...h.matchAll(/<label[^>]*\sfor="([^"]+)"/g)].map(m=>m[1]));
 return [...h.matchAll(/<(input|textarea)\b([^>]*)>/g)].filter(m=>!/aria-label="[^"]+"/.test(m[2])&&!ids.has((m[2].match(/\sid="([^"]+)"/)||[])[1])).map(m=>m[0].slice(0,60))};
ok(!unlabelled(html).length,'index.html: every input/textarea is labelled'+(unlabelled(html).length?' — missing: '+unlabelled(html).join(' | '):''));
// rendered: each day's sections, the food log, the weigh-in list, the cardio tab
const probe=`(function(){var R={html:[]},$=function(id){return document.getElementById(id)};
 DAYS.forEach(function(d){setDay(d.k);var D=dayObj(d.k);SECTIONS.forEach(function(s){if((D.secs[s.k]||[]).length||s.always){setSec(s.k);R.html.push($('content').innerHTML)}})});
 R.html.push($('logList').innerHTML,$('bwList').innerHTML,cardioSectionHtml());
 var k=DAYS.map(function(d){return d.k}).filter(function(k){return (dayObj(k).secs.main||[]).length})[0];setDay(k);setSec('main');R.first=k+'main0';chk(R.first);renderContent();R.after=$('content').innerHTML;return R})()`;
const n=run(MOD,2026,9,26,{probe,seed:[['dj-seeded','x'],['dj-bw-log','[{"d":"2026-10-25","w":150}]'],['dj-foodlog-2026-10-26','[{"id":"f1","n":"x","kcal":1,"p":1,"c":1,"f":1}]']]});
if(n.fatal){ok(false,'threw '+n.fatal.split('\n')[0]);return}
const all=n.probe.html.join('\n');
const miss=unlabelled(all);
ok(!miss.length,'rendered UI: every input/textarea is labelled ('+(all.match(/<(input|textarea)\b/g)||[]).length+' fields)'+(miss.length?' — missing: '+[...new Set(miss)].slice(0,5).join(' | '):''));
const chks=all.match(/class="chk[^"]*"[^>]*>/g)||[];
ok(chks.length>0&&chks.every(t=>/role="checkbox" aria-checked="(true|false)" aria-label="[^"]+ done"/.test(t))&&!/<div class="chk/.test(all),'done-circles are <button role="checkbox"> with aria-checked + a name ('+chks.length+')');
ok(new RegExp('id="ex-'+n.probe.first+'"[\\s\\S]*?role="checkbox" aria-checked="true"').test(n.probe.after),'checking an exercise reports aria-checked="true"');
const dels=all.match(/<button class="del"[^>]*>/g)||[];
ok(dels.length>0&&dels.every(t=>/aria-label="[^"]+"/.test(t)),'every × delete button has an aria-label ('+dels.length+')');
ok(/<button id="tmr"[^>]*aria-label="[^"]+"/.test(html)&&/aria-label="Close"[^>]*>✕/.test(html),'the rest timer and the lightbox ✕ are named');
// contrast: --dim on BOTH card backgrounds (--card and the lighter --card2), WCAG relative luminance
const v=k=>(css.match(new RegExp('--'+k+':\\s*(#[0-9A-Fa-f]{6})'))||[])[1];
const L=h=>{const c=[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)/255).map(x=>x<=0.03928?x/12.92:Math.pow((x+0.055)/1.055,2.4));return 0.2126*c[0]+0.7152*c[1]+0.0722*c[2]};
const cr=(a,b)=>{const x=L(a),y=L(b);return (Math.max(x,y)+0.05)/(Math.min(x,y)+0.05)};
for(const bg of ['card','card2']){const ratio=cr(v('dim'),v(bg));
 ok(ratio>=3,'--dim '+v('dim')+' on --'+bg+' '+v(bg)+' = '+ratio.toFixed(2)+':1 (>= 3:1)')}
// v170: 44 px targets, read from styles.css — the largest min-height/height (and min-width/width for icon
// controls) any rule gives the selector
const rules=[...css.replace(/\/\*[\s\S]*?\*\//g,'').matchAll(/([^{}]+)\{([^}]*)\}/g)].map(m=>({sel:m[1].split(',').map(x=>x.trim()),d:m[2]}));
const px=(sel,props)=>Math.max(0,...rules.filter(r=>r.sel.includes(sel)).flatMap(r=>props.map(p=>{const m=r.d.match(new RegExp('(?:^|;)\\s*'+p+'\\s*:\\s*([0-9.]+)px'));return m?+m[1]:0})));
const TALL=['.btn','.iconbtn','.efok','.efno','.stage-add','.stage-x','.shakechip','.swapbtn','.mvbtn','.logentry .del','.linkbtn','.bwm','.pprevb','.toast button','.exlog .savebtn','.uxchk','.wul','.swopt','.inp','.mealday','.wuk','.wsold>summary'];
const WIDE=['.iconbtn','.stage-x','.swapbtn','.mvbtn','.logentry .del','.toast .toastx'];
const short=TALL.filter(c=>px(c,['min-height','height'])<44).map(c=>c+' '+px(c,['min-height','height'])+'px');
const narrow=WIDE.filter(c=>px(c,['min-width','width'])<44).map(c=>c+' '+px(c,['min-width','width'])+'px');
ok(!short.length&&!narrow.length,'v170: '+TALL.length+' interactive classes are >= 44 px tall, '+WIDE.length+' icon controls >= 44 px wide'+(short.length||narrow.length?' — '+[...short,...narrow].join(', '):''));
const chkW=px('.chk',['width']),hit=(css.match(/\.chk::after\{[^}]*inset:\s*-([0-9.]+)px/)||[])[1];
ok(chkW>=24&&chkW<=28&&hit&&chkW+2*hit>=44,'v170: the done circle is '+chkW+' px with a '+(hit?chkW+2*hit:'no')+' px hit area (::after)');
ok(/\.chk\.on\{[^}]*background:var\(--accent\)/.test(css)&&/\.chk\{[^}]*border:2px solid var\(--bd-strong\)/.test(css)&&/\.chk\{[^}]*color:var\(--on-accent\)/.test(css),'v170: unchecked ring --bd-strong, checked fill --accent with an --on-accent tick');
const ul=sel=>rules.some(r=>r.sel.includes(sel)&&/text-decoration:underline/.test(r.d))&&rules.some(r=>r.sel.includes(sel)&&/font-weight:700/.test(r.d));
ok(ul('a')&&ul('.btn.ghost')&&ul('.linkbtn'),'v170: links, .btn.ghost and .linkbtn are underlined at weight 700');
// every button the engine renders carries a sized class (segmented rows and the nav are v171's)
const SIZED=new Set(['btn','iconbtn','efok','efno','stage-add','stage-x','shakechip','swapbtn','mvbtn','del','linkbtn','bwm','pprevb','toastgo','toastx','savebtn','swopt','chk']);
const unsized=[...new Set((all.match(/<button\b[^>]*>/g)||[]).filter(t=>{const c=(t.match(/class="([^"]*)"/)||[,''])[1].split(/\s+/);return !c.some(x=>SIZED.has(x))}).map(t=>t.slice(0,80)))];
ok(!unsized.length,'v170: every rendered button carries a >= 44 px class ('+(all.match(/<button\b/g)||[]).length+' buttons)'+(unsized.length?' — '+unsized.slice(0,4).join(' | '):''));
};

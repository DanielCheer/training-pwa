/* app/body.js — the muscle map: the region geometry, the labels, the two figures and the day's map with its
   "also works" step (v189: moved whole from app/diagrams.js and app/schedule.js). */
/* ───────── MUSCLE MAP ───────── */
const RG={chest:[0,"e",30,32,11,6],deltF:[0,"e2",17,27,4.5,4,43,27,4.5,4],bic:[0,"e2",14,38,3.5,6,46,38,3.5,6],abs:[0,"e",30,45,6,8],hipfx:[0,"e2",25,54,3,4,35,54,3,4],quad:[0,"e2",25,64,4,9,35,64,4,9],add:[0,"e",30,60,3,5],
upback:[1,"e",30,30,10,6],deltR:[1,"e2",17,27,4.5,4,43,27,4.5,4],lats:[1,"e2",22,38,4,7,38,38,4,7],lowback:[1,"e",30,48,5,4],tri:[1,"e2",14,38,3.5,6,46,38,3.5,6],glute:[1,"e",30,56,8,5],ham:[1,"e2",25,68,4,8,35,68,4,8],calf:[1,"e2",25,82,3.5,6,35,82,3.5,6]};
/* v142: what each region is called where DJ picks one (the custom-exercise form); sanityCheck: every RG key has one.
   v153: deltR (rear delts) sits on the back view where deltF sits on the front. */
const RG_LABELS={chest:'Chest',deltF:'Front delts',bic:'Biceps',abs:'Abs',hipfx:'Hip flexors',quad:'Quads',add:'Adductors',
 upback:'Upper back',deltR:'Rear delts',lats:'Lats',lowback:'Lower back',tri:'Triceps',glute:'Glutes',ham:'Hamstrings',calf:'Calves'};
/* v172: three steps — main (hot), also works (sec), rest — where the day has secondary-muscle data (a custom exercise's
   `regions`, v153); two steps elsewhere. The figure is decorative to a screen reader: bodyMapHtml names the muscles.
   v196: bodySVG(view, clsFor) — clsFor(region) returns the region's extra class ('' for none): the day map passes one
   built from its main / also lists (dayMapCls, the same markup as before), the Ranks card one from the tiers. */
function bodySVG(view,clsFor){
 let r="";
 for(const[k,v]of Object.entries(RG)){if(v[0]!=view)continue;const c=clsFor(k),h=c?" "+c:"";
  if(v[1]=="e")r+=`<ellipse class="rg${h}" cx="${v[2]}" cy="${v[3]}" rx="${v[4]}" ry="${v[5]}"/>`;
  else r+=`<ellipse class="rg${h}" cx="${v[2]}" cy="${v[3]}" rx="${v[4]}" ry="${v[5]}"/><ellipse class="rg${h}" cx="${v[6]}" cy="${v[7]}" rx="${v[8]}" ry="${v[9]}"/>`;}
 const outline=`<circle class="bod" cx="30" cy="14" r="6"/><path class="bod" d="M20 24 Q30 20 40 24 L42 48 Q30 52 18 48 Z"/><line class="bod" x1="19" y1="26" x2="13" y2="46"/><line class="bod" x1="41" y1="26" x2="47" y2="46"/><line class="bod" x1="25" y1="50" x2="24" y2="76"/><line class="bod" x1="35" y1="50" x2="36" y2="76"/><line class="bod" x1="24" y1="76" x2="24" y2="90"/><line class="bod" x1="36" y1="76" x2="36" y2="90"/>`;
 return `<svg viewBox="0 0 60 100" aria-hidden="true">${r}${outline}<text class="lab" x="30" y="99">${view?"BACK":"FRONT"}</text></svg>`}
/* The day's map: both figures under one role="img" whose aria-label names the muscles, plus a legend in words (the
   middle step is faint against the card, 2.27:1 — the legend and the label carry it, never the shade alone). */
function dayMapCls(main,also){return k=>main.includes(k)?'hot':also.includes(k)?'sec':''}
function bodyMapHtml(main,also){main=main||[];also=(also||[]).filter(k=>!main.includes(k));
 const names=ks=>ks.filter(k=>RG_LABELS[k]).map(k=>RG_LABELS[k]).join(', ');
 const label=main.length?'Muscles worked: '+names(main)+' (main)'+(also.length?'; '+names(also)+' (also works)':''):'No muscle map for this day';
 const cls=dayMapCls(main,also);
 return `<div class="mmfig" role="img" aria-label="${label}">${bodySVG(0,cls)}${bodySVG(1,cls)}</div>`
  +(main.length?`<div class="legend"><span><i class="lg1"></i>Main</span>${also.length?'<span><i class="lg2"></i>Also works</span>':''}</div>`:'')}
/* v172 (decision 4): the body map's "also works" step — the other muscles (`regions`, v153) of the custom exercises on
   the day, minus the day's main regions. Program exercises carry no secondary data, so a programme day stays two-step. */
function mapAlso(D){const lib=exLibrary(),main=D.map||[],out=new Set();
 Object.values(D.secs||{}).forEach(list=>(list||[]).forEach(e=>{const u=e&&lib.get(e.n);if(u&&u._user)(u.regions||[]).forEach(r=>{if(!main.includes(r))out.add(r)})}));
 return [...out]}
/* v196 the rank map: both figures, each region filled by its tier (class rk0…rk6, one bronze hue from paper to deep
   bronze; the top tier also gets a second outline) or the neutral unranked shade (rku, dashed edge). Never colour alone:
   the figure's aria-label names every region's tier, and the legend lists the tier names in order. */
function rankMapCls(ranks,up){up=up||[];return k=>ranks[k]?'rk'+ranks[k].tier+(up.includes(k)?' rk-new':''):'rku'}
function bodyRankHtml(ranks,up){const cls=rankMapCls(ranks,up); // v197: `up` = regions whose tier just rose (they fade in)
 const label='Strength ranks: '+Object.keys(RG).map(k=>RG_LABELS[k]+': '+(ranks[k]?ranks[k].name:'Unranked')).join(', ');
 return `<div class="mmfig rkfig" role="img" aria-label="${escAttr(label)}">${bodySVG(0,cls)}${bodySVG(1,cls)}</div>`+
  `<div class="legend rklegend">${RANK_TIERS.map((t,i)=>`<span><i class="rksw rk${i}"></i>${t.name}</span>`).join('')}<span><i class="rksw rku"></i>Unranked</span></div>`}

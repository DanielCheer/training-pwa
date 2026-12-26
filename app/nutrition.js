/* app/nutrition.js — a day's food totals and its judgement against DAY_TARGETS (v189: moved whole from app/plan.js).
   Read by the Meals tab, the Today card, Meal History, the day review and the post-workout summary context. */
/* v132/v145: a day's food in layers, with NO flat kcal/p/c/f, so every consumer names the one it means:
   final = counted meals only — the record (Meal History, CSV macros);
   draft = pending meals whose local draft is countable (draftCountable, app/food.js), n = how many;
   prov  = final + draft — what the Today card, Meal History and the verdict/review show, marked ≈ whenever
           draft.n > 0, until the final count replaces each draft (the food-update merge clears `pending`,
           so a meal is never in both);
   est   = v145: the meals behind draft, by name [{id,label,kcal,p}] — so every ≈ can say WHICH meal it is;
   unknown = v145: pending meals with nothing countable [{id,label}] — "not counted yet", never shown as 0.
   pend = pending meals; waiting = unknown.length; unsure = held/duplicate drafts. */
function dayFoodTotals(date){
 const all=foodLogFor(date);
 const sum=list=>list.reduce((a,m)=>({kcal:a.kcal+(+m.kcal||0),p:a.p+(+m.p||0),c:a.c+(+m.c||0),f:a.f+(+m.f||0)}),{kcal:0,p:0,c:0,f:0});
 const fin=all.filter(e=>!e.pending),pend=all.filter(e=>e.pending),counted=pend.filter(draftCountable);
 const final=sum(fin);
 NUTRIENTS.forEach(nu=>{let s=0,cnt=0;for(const e of fin)if(typeof e[nu.k]=='number'){s+=e[nu.k];cnt++;}final[nu.k]=s;final[nu.k+'N']=cnt;});
 const draft={...sum(counted.map(e=>e.draft)),n:counted.length};
 const prov={kcal:final.kcal+draft.kcal,p:final.p+draft.p,c:final.c+draft.c,f:final.f+draft.f};
 const est=counted.map(e=>({id:e.id,label:mealLabel(e),kcal:e.draft.kcal,p:e.draft.p}));
 const unknown=pend.filter(e=>!draftCountable(e)).map(e=>({id:e.id,label:mealLabel(e)}));
 return {n:all.length,pend:pend.length,final,draft,prov,est,unknown,
  unsure:pend.filter(e=>sameDraftInputs(e)&&!draftCountable(e)).length,waiting:unknown.length};
}
function rngTag(v,r,u){v=Math.round(v);if(v<r[0])return{cls:'under',s:(r[0]-v)+u+' under'};if(v>r[1])return{cls:'over',s:(v-r[1])+u+' over'};return{cls:'in',s:'on target'};}
/* v145: the verdict judges prov (final + countable local estimates), marks it ≈ and names the estimated
   meals; while any meal is not counted at all (t.unknown) it makes no "under" call — the day isn't known yet. */
const mealNames=list=>list.map(x=>x.label).join(', ');
function dayVerdict(t){
 if(!t.n)return "No meals logged for today yet — nothing to review.";
 const P=t.prov,ap=t.draft.n?'≈':'',unk=t.unknown.length,en=t.draft.n;
 const kcal=Math.round(P.kcal),p=Math.round(P.p),kl=DAY_TARGETS.kcal[0],kh=DAY_TARGETS.kcal[1],pl=DAY_TARGETS.p[0],ph=DAY_TARGETS.p[1];
 const V=PROFILE.verdict,bits=[]; // v186: the tolerances and the advice are PROFILE's
 if(p<pl-V.proteinShortG){if(!unk)bits.push("**"+ap+(pl-p)+"g short on protein** — "+V.proteinFix)}
 else if(p>ph)bits.push(ap+"protein above target");
 else bits.push(ap+"protein on point");
 if(kcal>kh+V.kcalOver)bits.push("**"+ap+(kcal-kh)+" kcal over** — "+V.overFix);
 else if(kcal<kl-V.kcalUnder){if(!unk)bits.push(ap+(kl-kcal)+" kcal under — a bit light")}
 else bits.push(ap+"calories in range");
 const good=!unk&&p>=pl-V.proteinShortG&&kcal>=kl-V.kcalUnder&&kcal<=kh+V.kcalOver;
 const incomplete=unk?"**"+unk+" meal"+(unk==1?"":"s")+" not counted yet** ("+mealNames(t.unknown)+") — no under-target call until "+(unk==1?"it is":"they are")+" counted. ":"";
 const est=en?"Includes "+en+" local estimate"+(en==1?"":"s")+" ("+mealNames(t.est)+") — ≈ until Claude counts "+(en==1?"it":"them")+". ":"";
 return incomplete+est+(bits.length?(good?"Solid day — ":"Heads up — ")+bits.join(", ")+".":"");
}

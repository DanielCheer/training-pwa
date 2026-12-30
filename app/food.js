/* app/food.js — bodyweight + cardio logs, the food log, meal capture (pending meals, photos queued in IndexedDB), local drafts, the auto-fill status strip, Meal History and the food CSV. */
/* Weekly bodyweight log — Home, weigh-ins on PROFILE.weighInDay morning, localStorage only, this phone. */
function loadBW(){return readList('dj-bw-log')}
/* v176: the one weigh-in check (the Home box, the row edit, the inbox; inbox.py mirrors it): a real day, not after
   today, and a weight above 0 and at most BW_MAX lb. raw = what was typed, for the message. -> the problems ([] = fine). */
function validWeighIn(d,w,raw){const p=[];
 if(!isRealDay(d))p.push('pick a real date');else if(d>localDayKey())p.push(d+' is in the future');
 if(!(typeof w=='number'&&isFinite(w)))p.push((raw!=null?'"'+raw+'"':'that')+' isn\'t a weight in lb');
 else if(!(w>0&&w<=BW_MAX))p.push('a weigh-in is above 0 and at most '+BW_MAX+' lb');
 return p}
function saveBW(){
 const inp=$("bwIn"),raw=String(inp.value).trim(),v=parseNumIn(raw,-Infinity,Infinity);if(raw==='')return;
 const d=localDayKey(),bad=validWeighIn(d,v,raw),er=$("bwErr");
 if(er)er.textContent=bad.length?'Not saved: '+bad.join(' · ')+'.':'';
 if(bad.length){inp.focus&&inp.focus();return}
 const entries=loadBW(); // local date + dedup: one weigh-in per day, so a re-weigh (or a Claude-pushed entry) isn't doubled
 const ex=entries.find(e=>e.d===d);
 if(ex)ex.w=v;else entries.push({d,w:v});
 entries.sort((a,b)=>b.d.localeCompare(a.d));
 lsSet('dj-bw-log',JSON.stringify(entries));
 inp.value="";renderBW();schedulePush()}
/* v184: weigh-ins are addressed by their date (one per date), meals by id. Before, the row's index: a re-render between
   the render and the tap (a sync, another tab) could make it delete or edit a different row. */
function delBW(d){const entries=loadBW(),i=entries.findIndex(e=>e&&e.d===d);if(i<0)return;entries.splice(i,1);lsSet('dj-bw-log',JSON.stringify(entries));renderBW();schedulePush()}
/* Weigh-in edit — an inline form on the row (date + weight), replacing the old date-only prompt().
   Invalid input keeps the old entry and says why; one weigh-in per date stays the rule. */
let _bwEditD=null; // date key of the weigh-in row being edited
function editBW(d){const cur=loadBW().find(e=>e&&e.d===d);if(!cur)return;_bwEditD=cur.d;renderBW();const el=$("bwe-w");if(el&&el.focus)el.focus()}
function cancelBWEdit(){_bwEditD=null;renderBW()}
function saveBWEdit(){
 const entries=loadBW(),cur=entries.find(e=>e.d===_bwEditD),dEl=$("bwe-d"),wEl=$("bwe-w"),er=$("bwe-err");
 if(!cur||!dEl||!wEl)return cancelBWEdit();
 const nd=dEl.value.trim(),w=parseNumIn(wEl.value,-Infinity,Infinity),bad=validWeighIn(nd,w,wEl.value.trim());
 if(!bad.length&&nd!==cur.d&&entries.some(e=>e.d===nd))bad.push('there is already a weigh-in on '+nd);
 if(bad.length){if(er)er.textContent=bad.join(' · ')+' — nothing changed.';return}
 cur.d=nd;cur.w=w;_bwEditD=null;
 entries.sort((a,b)=>b.d.localeCompare(a.d));
 lsSet('dj-bw-log',JSON.stringify(entries));
 renderBW();schedulePush()}
function bwEditForm(e){
 return `<form class="ef" onsubmit="event.preventDefault();saveBWEdit()" style="flex:1">
  <div class="efrow"><div><label class="efl" for="bwe-d">Date</label><input id="bwe-d" type="date" value="${escAttr(e.d)}"></div>
  <div><label class="efl" for="bwe-w">Weight (lb)</label><input id="bwe-w" type="text" inputmode="decimal" value="${escAttr(e.w)}" autocomplete="off"></div></div>
  <div class="eferr" id="bwe-err" role="alert"></div>
  <div class="efbtns"><button type="submit" class="efok">Save</button><button type="button" class="efno" onclick="cancelBWEdit()">Cancel</button></div></form>`}
function renderBW(){
 renderGoalCard(); // the Goal card's bodyweight bar follows the latest weigh-in
 renderGameCards(); // v195: a weigh-in is game XP
 const el=$("bwList");if(!el)return;
 const entries=loadBW();
 el.innerHTML=entries.length?entries.map((e,i)=>{
  const prev=entries[i+1],delta=prev?+(e.w-prev.w).toFixed(1):null;
  const dtxt=delta==null?"":(delta>=0?`+${delta}`:delta);
  const dcol=delta==null?"var(--mu)":delta<0?"var(--info)":delta>0.75?"var(--or)":"var(--gr)";
  if(e.d===_bwEditD)return `<div class="logentry">${bwEditForm(e)}</div>`;
  return `<div class="logentry"><div style="flex:1"><div class="logdate" style="cursor:pointer;text-decoration:underline dotted;text-underline-offset:3px" onclick="editBW(${escAttr(JSON.stringify(e.d))})">${e.d}</div><div class="logtxt"><b style="font-size:16px">${e.w}</b> lb${delta!=null?` <span style="color:${dcol};font-weight:700;font-size:12.5px">${dtxt} lb</span>`:""}</div></div><button class="del" aria-label="Delete weigh-in" onclick="delBW(${escAttr(JSON.stringify(e.d))})">×</button></div>`
 }).join(""):`<div class="small" style="margin-top:2px">No weigh-ins yet — log ${PROFILE.weighInDay} morning's number here.</div>`}

/* Cardio & sauna log — stairmaster/bike/sauna minutes, localStorage only, this phone.
   Uses localDayKey (done in-session with the workout), rides device-logs via the dj- prefix. */
function loadCardioLog(){return readList('dj-cardio-log')}
function addCardio(activity){
 const inp=$("cardioMin"),min=parseInt(inp?inp.value:0);
 if(!min||min<=0){if(inp)inp.focus();return}
 const log=loadCardioLog();
 log.push({id:'cd-'+Date.now()+'-'+Math.random().toString(36).slice(2,7),date:workoutDayKey(),activity,min});
 lsSet('dj-cardio-log',JSON.stringify(log));
 if(inp)inp.value='';
 renderCardio();schedulePush()}
function delCardio(id){lsSet('dj-cardio-log',JSON.stringify(loadCardioLog().filter(e=>e.id!==id)));renderCardio();schedulePush()}
function renderCardio(){
 const el=$("cardioList");if(!el)return;
 const log=loadCardioLog();
 if(!log.length){el.innerHTML='<div class="empty">Nothing logged yet.</div>';return}
 const byDate={};for(const e of log)(byDate[e.date]=byDate[e.date]||[]).push(e);
 const dates=Object.keys(byDate).sort((a,b)=>b.localeCompare(a));
 el.innerHTML=dates.map(d=>`<div style="margin-top:9px"><div class="logdate">${fmtHistDate(d)} <span style="color:var(--dim);font-weight:600">${d}</span></div>${byDate[d].map(e=>`<div class="logentry" style="padding:5px 10px"><span style="flex:1" class="small"><b style="color:var(--tx)">${escHtml(e.activity)}</b> · ${e.min} min</span><button class="del" aria-label="Delete entry" onclick="delCardio('${e.id}')">×</button></div>`).join('')}</div>`).join('');
}

function loadFoodLog(){return foodLogFor(todayKey())}
function newFoodId(){return 'f-'+Date.now()+'-'+Math.random().toString(36).slice(2,8)}
function delFoodLogEntry(id){const log=loadFoodLog(),i=log.findIndex(x=>x&&x.id===id),e=log[i];if(!e)return;if(e.photoQueued)photoQueueDel(e.id);log.splice(i,1);lsSet('dj-foodlog-'+todayKey(),JSON.stringify(log));renderFoodLog();schedulePush()}
/* Meal edit — an inline form on the row (was four prompt()s whose typos became 0 kcal and still
   cleared `pending`). A number that doesn't parse keeps the old value and shows why. A PENDING meal
   stays pending unless all four macros parse (then it counts now and the auto-fill skips it); its
   number boxes start empty, so a rename alone keeps it waiting for the estimate. A counted meal
   needs all four. MEAL_MAX mirrors food_common.valid_num's ceiling. */
let _foodEdit=null; // id of the meal whose edit form is open
const MEAL_FIELDS=[['kcal','Calories'],['p','Protein g'],['c','Carbs g'],['f','Fat g']],MEAL_MAX=20000;
function editFoodLogEntry(id){const e=loadFoodLog().find(x=>x&&x.id===id);if(!e)return;_foodEdit=e.id;renderFoodLog();const el=$("fe-n");if(el&&el.focus)el.focus()}
function cancelFoodEdit(){_foodEdit=null;renderFoodLog()}
function saveFoodEdit(){
 const log=loadFoodLog(),e=log.find(x=>x&&x.id===_foodEdit),er=$("fe-err"),nEl=$("fe-n"),dEl=$("fe-day");
 if(!e||!nEl)return cancelFoodEdit();
 const raw={},vals={},bad=[];
 for(const [k,lbl] of MEAL_FIELDS){const el=$("fe-"+k);raw[k]=el?el.value.trim():'';
  if(raw[k]===''){if(!e.pending)bad.push(lbl+' is empty');continue}
  const v=parseNumIn(raw[k],0,MEAL_MAX);if(v==null)bad.push(lbl+' "'+raw[k]+'" isn\'t a number');else vals[k]=v}
 const toDay=dEl&&!dEl.disabled&&dEl.value?dEl.value:todayKey(); // v151: the Day select (disabled while the photo is queued)
 if(!foodDayOptions().includes(toDay))bad.push('pick a day from the list');
 const typed=MEAL_FIELDS.filter(([k])=>raw[k]!=='').length;
 if(e.pending&&typed&&typed<MEAL_FIELDS.length&&!bad.length)bad.push('fill all four numbers to count it now, or leave them empty to keep it pending');
 if(bad.length){if(er)er.textContent=bad.join(' · ')+' — nothing changed.';return}
 const n=nEl.value.trim();if(n)e.n=n;
 if(Object.keys(vals).length===MEAL_FIELDS.length){Object.assign(e,vals);delete e.pending;e.countedBy='manual'} // all four typed by hand → counted now; the autofill skips it
 _foodEdit=null;
 lsSet('dj-foodlog-'+todayKey(),JSON.stringify(log));
 if(toDay!==todayKey()&&moveFoodEntry(e.id,todayKey(),toDay,null)==='moved'){HIST_OPEN.meal.add(toDay);setMealDayMsg('Moved',toDay,[e.id]);renderMealHistory()}
 renderFoodLog();schedulePush()}
function foodEditForm(e){
 return `<form class="ef" onsubmit="event.preventDefault();saveFoodEdit()" style="flex:1">
  <label class="efl" for="fe-n">Meal</label><input id="fe-n" type="text" value="${escAttr(e.n||'')}" autocomplete="off">
  <label class="efl" for="fe-day">Day</label>${foodDaySelectHtml('fe-day',todayKey(),!!e.photoQueued)}
  <div class="efrow">${MEAL_FIELDS.map(([k,lbl])=>`<div><label class="efl" for="fe-${k}">${lbl}</label><input id="fe-${k}" type="text" inputmode="decimal" value="${e.pending?'':escAttr(e[k])}" autocomplete="off"></div>`).join('')}</div>
  ${e.pending?'<div class="small" style="margin-top:4px">Leave the numbers empty to keep it pending for the auto-fill, or fill all four to count it now.</div>':''}
  <div class="eferr" id="fe-err" role="alert"></div>
  <div class="efbtns"><button type="submit" class="efok">Save</button><button type="button" class="efno" onclick="cancelFoodEdit()">Cancel</button></div></form>`}
/* An open edit form survives the re-renders a sync or a draft poll triggers: what was typed (and the
   error shown) is carried over by element id. */
const FOOD_FORM_IDS=['fe-n','fe-day',...MEAL_FIELDS.map(([k])=>'fe-'+k)];
function keepFormState(ids){const s={};ids.forEach(id=>{const el=$(id);if(el)s[id]={v:el.value,d:el.defaultValue,c:el.checked}});return s} // v150: + checkboxes
function restoreFormState(s){Object.keys(s).forEach(id=>{const el=$(id);if(el){el.defaultValue=s[id].d;el.value=s[id].v;if(typeof s[id].c==='boolean')el.checked=s[id].c}})}
function renderFoodLog(){
 const totEl=$("logTotals"),listEl=$("logList");if(!totEl||!listEl)return;
 const log=loadFoodLog();
 /* v132: the ONE place a draft counts — provisionally (tot.prov = final + countable drafts), marked ≈, its
    share drawn as a lighter bar segment. The final count replaces it; everything else reads tot.final. */
 const bias=draftBiasTxt(); // v145: the local model's usual error, once there are enough meals to say
 const tot=dayFoodTotals(todayKey()),T=DAY_TARGETS,P=tot.prov,F=tot.final,dn=tot.draft.n,ap=dn?'≈':'';
 const pct=(v,hi)=>Math.max(0,Math.min(100,Math.round(v/hi*100)));
 const bar=(fin,prov,hi,col)=>{const a=pct(fin,hi),b=Math.max(0,pct(prov,hi)-a);
  return `<div class="sbg"><div class="sbf" style="width:${a}%;background:${col}"></div>${b?`<div class="sbf sbd" style="width:${b}%;background:${col}"></div>`:''}</div>`};
 const af=serverHas('autofill')?loadAutofillState():null,afFailed=!!(tot.pend&&af&&!AUTOFILL_OK.includes(af.lastResult));
 const nutRow=NUTRIENTS.map(nu=>{
  const has=F[nu.k+'N']>0,v=Math.round(F[nu.k]),tgt=nu.kind=='ceil'?'≤'+nu.tgt[1]:nu.tgt[0]+'–'+nu.tgt[1];
  let col=!has?'var(--dim)':(nu.kind=='ceil'&&v>nu.tgt[1])||(nu.kind=='floor'&&v<nu.tgt[0])?'var(--ye)':'var(--tx)';
  return `<span>${nu.label} <b style="color:${col}">${has?v+'g':'—'}</b><span style="color:var(--dim)"> /${tgt}</span></span>`;
 }).join('');
 totEl.innerHTML=`
  <div class="sb"><div class="sbt"><span style="color:var(--mu)">Calories</span><span><b style="color:var(--or)">${ap}${Math.round(P.kcal)}</b><span style="color:var(--mu)"> / ${T.kcal[0]}–${T.kcal[1]}</span></span></div>${bar(F.kcal,P.kcal,T.kcal[1],"var(--or)")}</div>
  <div class="sb"><div class="sbt"><span style="color:var(--mu)">Protein</span><span><b style="color:var(--accent)">${ap}${Math.round(P.p)}g</b><span style="color:var(--mu)"> / ${T.p[0]}–${T.p[1]}g</span></span></div>${bar(F.p,P.p,T.p[1],"var(--accent)")}</div>
  <div class="sb"><div class="sbt"><span style="color:var(--mu)">Carbs</span><span><b style="color:var(--gr)">${ap}${Math.round(P.c)}g</b><span style="color:var(--mu)"> / ${T.c[0]}–${T.c[1]}g</span></span></div>${bar(F.c,P.c,T.c[1],"var(--gr)")}</div>
  <div class="sb"><div class="sbt"><span style="color:var(--mu)">Fat</span><span><b style="color:var(--pu)">${ap}${Math.round(P.f)}g</b><span style="color:var(--mu)"> / ${T.f[0]}–${T.f[1]}g</span></span></div>${bar(F.f,P.f,T.f[1],"var(--pu)")}</div>
  <div class="small" style="display:flex;flex-wrap:wrap;gap:2px 14px;margin-top:9px;padding-top:8px;border-top:1px solid var(--bd);color:var(--mu)">${nutRow}</div>
  ${tot.waiting?`<div class="small" style="margin-top:8px;color:var(--ye);font-weight:700">⏳ ${tot.waiting} meal${tot.waiting==1?'':'s'} pending — not counted above yet: ${escHtml(tot.unknown.map(x=>x.label).join(', '))}</div>`:''}
  ${dn?`<div class="small" style="margin-top:${tot.waiting?3:8}px;color:var(--mu)">incl. ≈${Math.round(tot.draft.kcal)} kcal · ≈${Math.round(tot.draft.p)}g protein from ${dn} local estimate${dn==1?'':'s'}: ${tot.est.map(x=>`<b style="color:var(--tx)">${escHtml(x.label)}</b> ≈${Math.round(x.kcal)} kcal / ${Math.round(x.p)} g`).join(', ')} — Claude's count replaces ${dn==1?'it':'them'}${bias?` · ${escHtml(bias)}`:''}</div>`:''}${afFailed?`<div class="small" style="margin-top:3px;color:var(--or)">${escHtml(afFailLine(af))}</div>`:''}`;
 const title=$("loggedTitle");
 if(title)title.textContent=todayKey()===localDayKey()?"Logged Today":"Logged Today · still "+fmtHistDate(todayKey())+" until "+fmtHour(FOOD_DAY_ROLL_HOUR);
 const skipped=autofillSkipReasons(),dskip=draftSkipFor(loadDraftState());
 if(_foodEdit&&!log.some(e=>e&&e.id===_foodEdit))_foodEdit=null; // the meal moved or was deleted under the form
 const kept=_foodEdit?keepFormState(FOOD_FORM_IDS):{},keptErr=_foodEdit&&$("fe-err")?$("fe-err").textContent:'';
 listEl.innerHTML=log.length?log.map((e,i)=>{
  const tstyle='width:42px;height:42px;border-radius:8px;object-fit:cover;margin-right:9px;flex:none;cursor:pointer';
  const thumb=e.photo
   ?`<img src="${e.photo}" onerror="this.style.display='none'" onclick="event.stopPropagation();playImg('${e.photo}')" style="${tstyle}">`
   :e.photoQueued||_localThumbs.has(e.id)
   ?`<img data-qid="${e.id}" alt="⏳" style="${tstyle};background:var(--well);border:1px dashed var(--ye)">`
   :`<button onclick="event.stopPropagation();pickFoodPhoto('${e.id}')" title="Add a photo" aria-label="Add a photo" class="iconbtn" style="margin-right:9px">📷</button>`;
  const ds=e.pending&&!sameDraftInputs(e)?dskip(e):null;
  const draftTxt=!e.pending?'':sameDraftInputs(e)
   ?(draftCountable(e)
    ?` · <b style="color:var(--tx)">≈${Math.round(e.draft.kcal)} kcal</b> · ${Math.round(e.draft.p)}P ${Math.round(e.draft.c)}C ${Math.round(e.draft.f)}F <span style="color:var(--mu)">draft, counted ≈</span>`
    :` · <span style="color:var(--mu)">≈${Math.round(e.draft.kcal)} ${e.draft.hold?escHtml(DRAFT_HOLD_TXT[e.draft.hold]||'unsure'):'duplicate'} — not counted</span>`)
   :ds?` · <span style="color:var(--mu)">draft: ${escHtml(DRAFT_SKIP_TXT[ds.reason]||ds.reason)}</span>`
   :(e.photoQueued&&!e.photo)||!serverHas('drafts')?'':' · <span style="color:var(--mu)">drafting…</span>'; // no drafts without the PC (static demo)
  const counter=!serverHas('autofill')?'not counted until it has numbers: tap it to type them'
   :afFailed&&afBackoff(af)?'Claude count failed: '+afShortReason(af)+' · retrying ~'+fmtClock(afBackoff(af))+' · Count now'
   :'counted by Claude as it lands, or “Count now”';
  const sub=e.pending
   ?`${mealGroupNote(e)}${mealDayNoteHtml(e)}<div class="small" style="color:var(--ye)">⏳ pending${draftTxt} — ${counter}${e.photoQueued?' · photo waiting to upload':''}${skipped[e.id]?`<br><span style="color:var(--or)">last run skipped it: ${escHtml(skipped[e.id])}</span>`:''}</div>`
   :`<div class="small">${e.kcal} kcal · ${e.p}g P · ${e.c}g C · ${e.f}g F</div>${draftCompareHtml(e)}${mealDayNoteHtml(e)}`;
  if(e.id===_foodEdit)return `<div class="logentry" style="align-items:flex-start">${thumb}${foodEditForm(e)}<button class="del" aria-label="Delete meal" onclick="delFoodLogEntry(${escAttr(JSON.stringify(e.id))})">×</button></div>`;
  return `<div class="logentry" style="align-items:center">${thumb}<div style="flex:1;cursor:pointer" onclick="editFoodLogEntry(${escAttr(JSON.stringify(e.id))})"><div class="logtxt" style="font-weight:700;text-decoration:underline dotted;text-underline-offset:3px">${escHtml(mealLabel(e))}${e.src=='c'?' <span class="flag" style="background:var(--accent-tint);color:var(--accent)">C</span>':''}</div>${sub}</div><button class="del" aria-label="Delete meal" onclick="delFoodLogEntry(${escAttr(JSON.stringify(e.id))})">×</button></div>`;
 }).join(""):`<div class="empty">Nothing logged yet today.</div>`;
 if(_foodEdit){restoreFormState(kept);const er=$("fe-err");if(er&&keptErr)er.textContent=keptErr}
 hydrateQueuedThumbs(listEl);
 renderMealDayMsg(); // its "Move to today" waits on a queued photo, which an upload re-render clears
 renderSyncStatus()}

/* Meal history — every day you've logged, newest first, each day collapsible with its
   daily total. Reuses loadAllFoodLog() (the same all-days scan the CSV export uses).
   Today's meals live in the "Logged Today" card above, so they're excluded here. */
/* v140: a meal's display name — its own name, else "Photo i of N" for a member of a multi-photo group (until
   Claude names it), else "Photo meal". mealGroupNote: the group's shared description under a pending member. */
function inMealGroup(e){return !!(e&&typeof e.g=='string'&&Number.isInteger(e.gi)&&Number.isInteger(e.gn)&&e.gn>1)}
function mealLabel(e){return e.n||(inMealGroup(e)?'Photo '+(e.gi+1)+' of '+e.gn:'Photo meal')}
const GD_SHOW=60;
function mealGroupNote(e){if(!(e.pending&&inMealGroup(e)&&typeof e.gd=='string'&&e.gd))return '';
 const t=e.gd.length>GD_SHOW?e.gd.slice(0,GD_SHOW-1)+'…':e.gd;return `<span class="small" style="display:block;color:var(--mu)">“${escHtml(t)}”</span>`}
const HIST_THUMB='width:34px;height:34px;border-radius:6px;object-fit:cover;flex:none;cursor:pointer;background:var(--well)';
function fmtHistDate(d){try{return new Date(d+'T12:00:00').toLocaleDateString('en-US',{weekday:'short',month:'short',day:'numeric'})}catch(e){return d}}
function renderMealHistory(){
 const el=$("mealHistory");if(!el)return;
 const today=todayKey(),byDate={};
 for(const e of loadAllFoodLog()){if(e.date===today)continue;(byDate[e.date]=byDate[e.date]||[]).push(e)}
 const dates=Object.keys(byDate).sort((a,b)=>b.localeCompare(a));
 if(_redateId){const l=findFoodEntry(_redateId);if(!l||l.date===today)_redateId=null} // v151: the meal moved to today or is gone
 if(!dates.length){el.innerHTML='<div class="small">No earlier days logged yet — today\'s meals are in the card above.</div>';return}
 el.innerHTML=dates.map(d=>{
  const items=byDate[d];
  /* v145: a past day shows the same ≈ total as Today (final + countable local estimates), names which meals
     are estimates, and a meal with nothing to count says "not counted yet" — never a silent 0. */
  const t=dayFoodTotals(d),P=t.prov,ap=t.draft.n?'≈':'',unk=t.unknown.length;
  const rowR=e=>e.pending
   ?(draftCountable(e)?`<span style="color:var(--ye)">≈${Math.round(e.draft.kcal)} · ${Math.round(e.draft.p)}P <span style="color:var(--mu)">local est.</span></span>`:'<span style="color:var(--ye)">⏳ not counted yet</span>')
   :`${Math.round(e.kcal)} · ${Math.round(e.p)}P ${Math.round(e.c)}C ${Math.round(e.f)}F`;
  const rows=items.map(e=>`<div class="small" style="display:flex;justify-content:space-between;gap:10px;padding:4px 0;border-top:1px solid var(--bd)"><span style="flex:1;display:flex;align-items:center;gap:8px">${e.photo?`<img src="${e.photo}" alt="" onerror="this.style.display='none'" onclick="playImg('${e.photo}')" style="${HIST_THUMB}">`:e.photoQueued?`<img data-qid="${e.id}" alt="" style="${HIST_THUMB};border:1px dashed var(--ye)">`:''}<span>${escHtml(mealLabel(e))}${mealGroupNote(e)}${draftCompareHtml(e)}${mealDayNoteHtml(e)}${redateHtml(e,d)}</span></span><span style="color:var(--mu);white-space:nowrap">${rowR(e)}</span></div>`).join('');
  const notes=[t.draft.n?`≈ includes ${t.draft.n} estimate${t.draft.n==1?'':'s'}: ${escHtml(t.est.map(x=>x.label).join(', '))}`:'',unk?`${unk} not counted: ${escHtml(t.unknown.map(x=>x.label).join(', '))}`:''].filter(Boolean);
  return `<details${histOpenAttrs('meal',d)} style="margin-bottom:8px;border:1px solid var(--bd);border-radius:10px;padding:9px 11px;background:var(--well)"><summary style="cursor:pointer;font-weight:700;font-size:13.5px;display:flex;justify-content:space-between;align-items:center;gap:8px;list-style:none"><span>${fmtHistDate(d)} <span style="color:var(--mu);font-weight:600;font-size:11px">${d}</span></span><span style="font-size:12px;color:var(--or);font-weight:800;white-space:nowrap">${localStorage.getItem('dj-day-confirmed-'+d)?'<span style="color:var(--gr)">✓ </span>':''}${ap}${Math.round(P.kcal)} kcal · ${ap}${Math.round(P.p)}g P</span></summary>${notes.length?`<div class="small" style="margin-top:4px;color:var(--ye)">${notes.join(' · ')}</div>`:''}<div style="margin-top:6px">${rows}</div></details>`;
 }).join('');
 hydrateQueuedThumbs(el);
}
/* Meal log (v116) — capture now, counted by Claude. "Log a Meal" saves a PENDING entry
   ({pending:true, at, kcal/p/c/f:0}) the moment DJ taps — text, photo, or both, online or not.
   v138: autofill-food.py counts it as soon as the push lands (serve.py's meal trigger; a burst of photos is
   one call), plus the nightly sweep after FOOD_DAY_ROLL_HOUR and "Count now" (POST /request-fill); it
   answers with food-updates through shared-log.json, which awaitFill() picks up while the app is open, and
   the merge clears `pending`. Pending meals are never counted as 0. When Claude is off or hit its limit, the
   local draft is the ≈ fallback until the count comes back (afFailLine says so).
   Photos: downscaled to JPEG, held in IndexedDB (`dj-food`/`photos`, keyed by entry id) with
   `photoQueued:true` on the entry until /upload-food succeeds — so nothing is lost offline.
   v119: within about a minute a local-model DRAFT (≈ numbers, entry.draft) appears on the row; v132: it
   counts provisionally on the Today card only — see applyDrafts() / draftCountable(). */
/* v124: object URLs for photos picked this session, keyed by entry id, so a row shows its own photo
   the moment it is picked (before the downscale + IndexedDB write mark it photoQueued). In-memory only. */
const _localThumbs=new Map();
function rememberThumb(id,file){try{_localThumbs.set(id,URL.createObjectURL(file))}catch(e){}}
function forgetThumb(id){const u=_localThumbs.get(id);if(u){URL.revokeObjectURL(u);_localThumbs.delete(id);renderFoodLog()}} // the photo never made it in
let _photoTarget=null; // null = new meal from the Log-a-Meal form; an entry id = add a photo to that row
function pickFoodPhoto(id){_photoTarget=id;const inp=$("foodPhotoInput");if(inp){inp.value="";inp.click()}}
function foodLogFor(date){return readList('dj-foodlog-'+date)} // memoized per render (app/store.js)
function patchFoodEntry(date,id,fn){const log=foodLogFor(date),e=log.find(x=>x&&x.id===id);if(!e)return false;fn(e);lsSet('dj-foodlog-'+date,JSON.stringify(log));return true}
/* v138: a photo meal is photoQueued FROM CREATION, so no push can show the PC a text-only meal that is about to
   get a photo (it was estimated without it). queueFoodPhoto clears the flag if the photo can't be kept. */
/* v140: grp = the meal-group fields ({g, gi, gn, gd}) when several photos were staged together (one meal per
   photo, one shared description gd; n stays '' until Claude names each photo). */
/* v151: date = the food day it is logged under (captureDay(): the Log a Meal day picker). */
function addPendingMeal(date,text,photo,grp){
 const log=foodLogFor(date),e={id:newFoodId(),at:new Date().toISOString(),n:text,pending:true,kcal:0,p:0,c:0,f:0,...(photo?{photoQueued:true}:{}),...(grp||{})};
 log.push(e);lsSet('dj-foodlog-'+date,JSON.stringify(log));
 return {date,id:e.id}}
/* v132: a new meal goes to the PC NOW (not after the 4 s debounce), so the draft starts while DJ is still
   in the app; pushNowWithRetry() (app/sync.js) retries a failed push on PUSH_RETRY_S. */
function takeMealText(){const ta=$("mealText"),t=(ta&&ta.value||'').trim();if(ta)ta.value='';return t}
/* v139: one-tap shake presets (SHAKE_PRESETS, data/profile.js) — a FINAL meal on today's food day, macros
   computed from FOODS, never pending, so never sent to Claude or the draft; pushed at once. Undo = the row's ×. */
function shakeMacros(sp){
 const by=new Map(FOODS.map(f=>[f[0],f])),keys=MACROS,out={};
 keys.forEach((k,i)=>{out[k]=sp.items.reduce((a,[n,q])=>a+by.get(n)[1+i]*q,0)});
 NUTRIENTS.forEach(nu=>{out[nu.k]=sp.items.reduce((a,[n,q])=>a+(+by.get(n)[nu.ti]||0)*q,0)});
 Object.keys(out).forEach(k=>{out[k]=k==='kcal'?Math.round(out[k]):Math.round(out[k]*10)/10});
 return out}
function fmtServ(q){return String(Math.round(q*100)/100)}
function shakeName(sp){return sp.n+' — '+sp.items.map(([n,q])=>fmtServ(q)+'× '+n).join(' · ')}
function shakeUsable(sp){const fn=new Set(FOODS.map(f=>f[0]));return !!(sp&&Array.isArray(sp.items)&&sp.items.length&&sp.items.every(it=>Array.isArray(it)&&fn.has(it[0])&&it[1]>0))} // a bad preset is a cfgFail (sanityCheck), never a crash
function renderShakeChips(){const el=$("shakeChips");if(!el)return;
 el.innerHTML=SHAKE_PRESETS.map((sp,i)=>{if(!shakeUsable(sp))return '';const m=shakeMacros(sp),full=escAttr(shakeName(sp)+' — '+m.kcal+' kcal, '+m.p+' g protein');
  return `<button type="button" class="shakechip" onclick="addShake(${i})" aria-label="Log ${full}" title="${full}">${escHtml(sp.chip)}</button>`}).join('')}
function addShake(i){const sp=SHAKE_PRESETS[i];if(!shakeUsable(sp))return;
 const date=captureDay(),log=foodLogFor(date),id=newFoodId();
 log.push({id,at:new Date().toISOString(),n:shakeName(sp),...shakeMacros(sp)});
 if(!lsSet('dj-foodlog-'+date,JSON.stringify(log)))return;
 mealAdded(date,[id]);renderFoodLog();pushNowWithRetry()}
function logTextMeal(){
 const ta=$("mealText");if(!ta||!ta.value.trim()){if(ta)ta.focus();return}
 const r=addPendingMeal(captureDay(),takeMealText());mealAdded(r.date,[r.id]);renderFoodLog();pushNowWithRetry();awaitDrafts();awaitFill()}
/* v151: the day picker on the Log a Meal card. foodDayOptions() = today's food day (todayKey(), so the roll rule is
   never re-derived) and the FOOD_BACKDATE_DAYS before it, newest first: no future day. captureDay() = the pick, else
   today; the picker goes back to today after every add and on the food-day roll (app/main.js). A past day turns the
   picker yellow and names the day on the add buttons; the meal lands in Meal History, so #mealDayMsg says where it
   went, with "Move to today". */
function foodDayOptions(){const t=new Date(todayKey()+'T12:00:00'),out=[];
 for(let i=0;i<=FOOD_BACKDATE_DAYS;i++){const d=new Date(t);d.setDate(t.getDate()-i);out.push(fmtDayKey(d))}
 return out}
function foodDayLabel(dk,i){return (i===0?'Today · ':i===1?'Yesterday · ':'')+fmtHistDate(dk)}
/* a day <select>: the picker's days, plus the meal's own day when it is older (so the select shows where it is) */
function foodDaySelectHtml(id,cur,disabled){const o=foodDayOptions(),days=o.includes(cur)?o:[cur,...o];
 return `<select id="${id}" class="mealday"${disabled?' disabled':''}>${days.map(d=>`<option value="${d}"${d===cur?' selected':''}>${escHtml(foodDayLabel(d,o.indexOf(d)))}</option>`).join('')}</select>${disabled?'<span class="small" style="display:block;color:var(--mu)">Change the day after the photo uploads</span>':''}`}
function captureDay(){const el=$("mealDay"),v=el?el.value:'';return foodDayOptions().includes(v)?v:todayKey()}
function renderMealDayPicker(){const el=$("mealDay");if(!el)return;const t=todayKey();
 el.innerHTML=foodDayOptions().map((d,i)=>`<option value="${d}"${i===0?' selected':''}>${escHtml(foodDayLabel(d,i))}</option>`).join('');
 el.value=t;onMealDayChange()}
function onMealDayChange(){const d=captureDay(),past=d!==todayKey(),el=$("mealDay"),b=$("logBtn");
 if(el&&el.classList)el.classList.toggle('past',past);
 if(b)b.textContent=past?'✓ Log for '+fmtHistDate(d):'✓ Log it';
 if(_staged.length)renderStage(null)} // the staged Add button names the day too
let _mealDayMsg=null; // {verb, date, ids}: the last meal(s) put on a past day, for the "Move to today" line
function setMealDayMsg(verb,date,ids){_mealDayMsg=date===todayKey()?null:{verb,date,ids};renderMealDayMsg()}
function mealAdded(date,ids){setMealDayMsg('Added',date,ids);if(date!==todayKey())renderMealHistory();renderMealDayPicker()}
function resetMealDay(){_mealDayMsg=null;renderMealDayPicker();renderMealDayMsg()} // the food day rolled: back on the new today
function renderMealDayMsg(){const el=$("mealDayMsg");if(!el)return;const m=_mealDayMsg;
 if(!m){el.innerHTML='';return}
 const here=m.ids.map(findFoodEntry).filter(l=>l&&l.date===m.date);
 if(!here.length){_mealDayMsg=null;el.innerHTML='';return} // moved again or deleted since
 const queued=here.some(l=>l.log[l.idx].photoQueued);
 el.innerHTML=`<div class="small mealdaymsg">${m.verb} to <b>${escHtml(fmtHistDate(m.date))}</b> (Meal History) · ${queued?'<span style="color:var(--mu)">move it after the photo uploads</span>':'<button type="button" class="linkbtn" onclick="moveMealDayMsgToday()">Move to today</button>'}</div>`}
function moveMealDayMsgToday(){const m=_mealDayMsg;if(!m)return;const t=todayKey();
 m.ids.forEach(id=>{const l=findFoodEntry(id);if(l&&l.date===m.date)moveFoodEntry(id,m.date,t,null)});
 _mealDayMsg=null;renderFoodLog();renderMealHistory();schedulePush()}
/* v118: the picker allows several photos at once — one pending meal per photo (a meal holds ONE photo; DJ
   shoots each dish separately, and the count sees them together, so a photo that repeats another meal is
   skipped by the estimator rather than double-counted). v140: the text is shared by the whole group (gd).
   v138: photos picked for a new meal are STAGED first (DJ: "let me add text optional in case i need to
   describe"): a panel shows them with an optional description, prefilled from the meal box, and nothing is
   created, pushed or counted until "Add meal" — so the count always gets the description. Staged files live
   in memory only (_staged); ✕ drops them. Adding a photo to an existing row (_photoTarget) is unchanged.
   Photos are downscaled one at a time so a big multi-pick can't spike memory on the phone. */
let _staged=[]; // [{file,url}] photos waiting for "Add meal"
const STAGE_PH="Describe it (optional): brand, portion, what's in it";
function onFoodPhotoPicked(inp){
 const files=Array.from(inp.files||[]);if(!files.length)return; // cancelled picker → nothing is created
 if(_photoTarget!=null){const id=_photoTarget,loc=findFoodEntry(id);_photoTarget=null; // v151: the row's own day (it may not be today's)
  if(!loc){console.error('add photo: meal '+id+' is gone');return}
  rememberThumb(id,files[0]);renderFoodLog();return queueFoodPhoto(id,loc.date,files[0])}
 const first=!_staged.length;
 files.forEach(f=>{let url='';try{url=URL.createObjectURL(f)}catch(e){}_staged.push({file:f,url})});
 renderStage(first?(($("mealText")||{}).value||'').trim():null)}
function stageHtml(text){const n=_staged.length;
 return `<div class="stage">
  <div class="stage-thumbs">${_staged.map((x,i)=>`<img src="${x.url}" alt="Photo ${i+1} of ${n}" class="stage-img">`).join('')}</div>
  <label class="vh" for="stageText">Describe ${n==1?'this meal':'these meals'} (optional)</label>
  <textarea id="stageText" rows="2" placeholder="${escAttr(STAGE_PH)}">${escHtml(text||'')}</textarea>
  <div class="stage-btns"><button type="button" class="stage-add" onclick="addStagedMeal()">✓ Add ${n==1?'meal':n+' meals'}${captureDay()!==todayKey()?' to '+escHtml(fmtHistDate(captureDay())):''}</button><button type="button" class="stage-x" aria-label="Cancel — drop ${n==1?'this photo':'these '+n+' photos'}" title="Cancel" onclick="cancelStage()">✕</button></div>
  ${n>1?`<div class="small" style="margin-top:4px">One meal per photo — Claude matches your description to each photo.</div>`:''}</div>`}
/* prefill: the description to start with (first stage), or null to keep what is typed across the re-render */
function renderStage(prefill){const el=$("mealStage");if(!el)return;
 const ta=$("stageText"),typed=prefill==null&&ta?ta.value:null;
 el.innerHTML=_staged.length?stageHtml(prefill!=null?prefill:(typed||'')):''}
function cancelStage(){_staged.forEach(x=>{try{if(x.url)URL.revokeObjectURL(x.url)}catch(e){}});_staged=[];renderStage(null)}
/* v140: several photos staged together form ONE meal group: every member gets the same g (group id), its gi
   (0-based) and gn (size at creation, display only), and the shared description gd; n starts '' on each, and
   Claude's per-photo answer names it. The PC counts a group only once every member's photo has landed
   (food_common.fill_work), so the description is matched against all the photos in one go. One photo = no group. */
function newMealGroup(n,text){const g='g-'+Date.now()+'-'+Math.random().toString(36).slice(2,7);return i=>({g,gi:i,gn:n,gd:text})}
async function addStagedMeal(){
 if(!_staged.length)return;
 const ta=$("stageText"),text=(ta&&ta.value||'').trim(),files=_staged.map(x=>x.file),date=captureDay();
 cancelStage();takeMealText(); // its text was prefilled into the description
 const grp=files.length>1?newMealGroup(files.length,text):null;
 const refs=files.map((f,i)=>grp?addPendingMeal(date,'',true,grp(i)):addPendingMeal(date,text,true));
 refs.forEach((r,i)=>rememberThumb(r.id,files[i]));
 mealAdded(date,refs.map(r=>r.id));renderFoodLog();pushNowWithRetry();
 awaitDrafts();awaitFill();
 for(let i=0;i<files.length;i++)await queueFoodPhoto(refs[i].id,refs[i].date,files[i])}
function downscaleToJpeg(file,max=1600){
 return new Promise((res,rej)=>{
  const url=URL.createObjectURL(file),img=new Image();
  img.onload=()=>{
   URL.revokeObjectURL(url);
   let w=img.width,h=img.height;
   if(w>=h&&w>max){h=Math.round(h*max/w);w=max}else if(h>w&&h>max){w=Math.round(w*max/h);h=max}
   const cv=document.createElement('canvas');cv.width=w;cv.height=h;
   cv.getContext('2d').drawImage(img,0,0,w,h);
   cv.toBlob(b=>b?res(b):rej(new Error('encode')),'image/jpeg',0.85)};
  img.onerror=()=>{URL.revokeObjectURL(url);rej(new Error('decode'))};
  img.src=url})}
/* IndexedDB photo queue — tiny promise wrapper; every call rejects cleanly where IDB is missing. */
let _photoDbP=null;
function photoDb(){
 if(typeof indexedDB==='undefined')return Promise.reject(new Error('no-idb'));
 if(!_photoDbP)_photoDbP=new Promise((res,rej)=>{const rq=indexedDB.open('dj-food',1);
  rq.onupgradeneeded=()=>rq.result.createObjectStore('photos',{keyPath:'id'});
  rq.onsuccess=()=>res(rq.result);rq.onerror=()=>{_photoDbP=null;rej(rq.error)}});
 return _photoDbP}
function photoQueueTx(mode,fn){return photoDb().then(db=>new Promise((res,rej)=>{
 const tx=db.transaction('photos',mode),rq=fn(tx.objectStore('photos'));
 tx.oncomplete=()=>res(rq.result);tx.onerror=tx.onabort=()=>rej(tx.error)}))}
function photoQueuePut(rec){return photoQueueTx('readwrite',st=>st.put(rec))}
function photoQueueGet(id){return photoQueueTx('readonly',st=>st.get(id))}
function photoQueueAll(){return photoQueueTx('readonly',st=>st.getAll())}
function photoQueueDel(id){return photoQueueTx('readwrite',st=>st.delete(id)).catch(()=>{})}
function queueFoodPhoto(id,date,file){
 // the photo can't be kept: the meal stops waiting for it (v138: it was photoQueued from creation)
 const lost=msg=>{patchFoodEntry(date,id,e=>{delete e.photoQueued});forgetThumb(id);renderFoodLog();schedulePush();alert(msg)};
 return downscaleToJpeg(file).then(blob=>
  photoQueuePut({id,date,blob,at:new Date().toISOString()})
   .then(()=>{patchFoodEntry(date,id,e=>{e.photoQueued=true});renderFoodLog();schedulePush();flushPhotoQueue()})
   .catch(()=>uploadPhotoBlob(id,date,blob).then(ok=>{if(!ok)lost("Photo upload failed and this browser can't hold it offline — try again on wifi/tailnet.")})))
 .catch(()=>lost('Could not read that image.'))}
function uploadPhotoBlob(id,date,blob){
 if(!serverHas('photos'))return Promise.resolve(false);
 return fetch('upload-food?date='+date+'&id='+encodeURIComponent(id),{method:'POST',headers:{'Content-Type':blob.type||'image/jpeg',...CLIENT_HEADERS},body:blob})
  .then(r=>r.ok?r.json():null).then(d=>{
   if(!(d&&d.ok&&d.saved))return false;
   patchFoodEntry(date,id,e=>{e.photo=d.saved;delete e.photoQueued});
   renderFoodLog();renderMealHistory();schedulePush();awaitDrafts();return true})
  .catch(()=>false)}
/* v150: the queue holds two kinds of record, told apart by r.kind (absent = 'meal', every record before v150):
   meal {id, date, blob, at} — deleted once uploaded; car {id:'<entry>#<i>', kind:'car', entry, i, blob, at, up?} —
   KEPT with up:true after upload (there is no GET route for car photos, so the thumbnail can only come from
   here) until its entry is done or cancelled (app/car.js). `remaining` stays meal-only (requestFill's "N photos
   still waiting"); `carRemaining` counts car photos not yet uploaded. */
const PHOTO_KINDS={
 meal:{owned:r=>foodLogFor(r.date).some(e=>e&&e.id===r.id),upload:r=>uploadPhotoBlob(r.id,r.date,r.blob),keep:false},
 car:{owned:r=>carEntryOpen(r.entry),upload:r=>uploadCarBlob(r.entry,r.i,r.blob),keep:true}};
/* v164: a call while a flush runs used to get that flush's promise, whose queue snapshot predated the photo just
   queued, and nothing ran again: the new photo sat "waiting to upload" until some later trigger. Now such a call
   sets _flushAgain and the running flush makes another pass over a fresh read of the queue, until a pass finds no
   new call or an upload fails (a failure stops the run; the next trigger retries). Every caller gets the one
   promise, resolving with the counts after the last pass. */
let _flushP=null,_flushAgain=false;
function flushPhotoQueue(){ // uploads queued photos oldest-first; stops at the first network failure (retried on next trigger)
 if(_flushP){_flushAgain=true;return _flushP}
 const run=(async()=>{
  let uploaded=0;
  for(;;){
   _flushAgain=false;let failed=false;
   const recs=(await photoQueueAll())||[];
   for(const r of recs.sort((a,b)=>String(a.at).localeCompare(String(b.at)))){
    const k=PHOTO_KINDS[r.kind||'meal'];
    if(!k||!k.owned(r)){await photoQueueDel(r.id);continue} // its meal / car entry is gone (deleted, done, cancelled)
    if(r.up)continue;                                       // a car photo already on the PC, kept for its thumbnail
    if(!await k.upload(r)){failed=true;break}
    if(k.keep)await photoQueuePut({...r,up:true});else await photoQueueDel(r.id);
    uploaded++}
   const left=(await photoQueueAll())||[];
   if(failed||!_flushAgain){ // done: no call came in during this pass (checked after the last read, so none is lost)
    _flushP=null;
    return {uploaded,remaining:left.filter(r=>(r.kind||'meal')==='meal').length,carRemaining:left.filter(r=>r.kind==='car'&&!r.up).length}}
  }})()
 .catch(e=>{_flushP=null; // no IndexedDB = nothing can be queued (photos upload directly): not an error; anything else is logged
  if(!(e&&e.message==='no-idb'))console.error('photo queue flush failed: '+(e&&e.message||e));
  return {uploaded:0,remaining:0,carRemaining:0}});
 _flushP=run;
 return run}
function hydrateQueuedThumbs(el){
 if(!el||!el.querySelectorAll)return;
 el.querySelectorAll('img[data-qid]').forEach(img=>_localThumbs.has(img.dataset.qid)?img.src=_localThumbs.get(img.dataset.qid):photoQueueGet(img.dataset.qid)
  .then(r=>{if(r&&r.blob)img.src=URL.createObjectURL(r.blob)}).catch(()=>{}))}

/* Sync + auto-fill status strip and the "Count now" button. Two freshness monitors, because both
   halves of this pipeline can die silently: the phone→PC push (dj-push-last, set on every 200 from
   /push-logs) and the PC's auto-fill run (autofill-state.json, fetched network-only, cached in the
   non-dj- key af-state so it shows offline and is never echoed back in the push). */
/* v119 — local DRAFT estimates. draft-food.py (on the PC, a local model on the GPU named in its config)
   drafts each pending meal within about a minute of the push and writes draft-state.json (single writer,
   network-only here). applyDrafts() copies a draft onto its meal as entry.draft = {kcal,p,c,f,of,src,
   basis,at,model,hold?}. `pending` stays, and the record (Meal History, verdict, CSV macros)
   ignores it; v132: the Today card counts it provisionally (≈) when draftCountable(), until the nightly or
   Count-now Claude count replaces it (the draft is kept so draft-vs-final can be measured).
   `of` = the inputs it was computed from; once DJ renames the meal or adds a photo it is stale. */
function loadDraftState(){return readCache('draft-state')}
function fetchDraftState(){
 if(!serverHas('drafts'))return Promise.resolve(null);
 return fetch('draft-state.json',{cache:'no-store'}).then(r=>r.ok?r.json():null)
  .then(s=>{if(s&&s.lastRun)lsSet('draft-state',JSON.stringify(s));return s}).catch(()=>null)}
function sameDraftInputs(e){const d=e&&e.draft,of=d&&d.of;return !!(of&&(e.n||'')===(of.n||'')&&(e.photo||'')===(of.photo||''))}
/* v132: the ONE rule for "this draft counts (provisionally, Today card only)": a pending meal whose draft is
   current, not held by the worker's guard, and not reported by the last final count as a duplicate of a
   meal already counted (counting it would double that meal). */
function draftCountable(e){return !!(e&&e.pending&&sameDraftInputs(e)&&!e.draft.hold&&!autofillDuplicateOf(e.id))}
function autofillDuplicateOf(id){const s=loadAutofillState(),sk=s&&Array.isArray(s.skipped)?s.skipped:[];
 const x=sk.find(k=>k&&k.id===id&&typeof k.duplicateOf=='string');return x?x.duplicateOf:null}
/* v145: a counted meal that kept its local estimate (entry.draft) — how far off the estimate was. by = who gave the
   final numbers (entry.countedBy: 'manual' when DJ typed them, else Claude's food-update). Held drafts were never
   counted, so they are not compared. */
function draftCompare(e){
 if(!e||e.pending||!e.draft||e.draft.hold||!['kcal','p'].every(k=>typeof e.draft[k]=='number'&&isFinite(e.draft[k]))||!(+e.kcal>0))return null;
 const pc=(d,f)=>+f>0?Math.round((d-f)/f*100):null;
 return {dk:e.draft.kcal,dp:e.draft.p,k:+e.kcal,p:+e.p||0,pct:pc(e.draft.kcal,e.kcal),pp:pc(e.draft.p,e.p),by:e.countedBy==='manual'?'you':'Claude'}}
const fmtK=v=>Math.round(v).toLocaleString('en-US');
const errWord=v=>v<0?Math.abs(v)+'% low':v>0?v+'% high':'spot on';
function draftCompareHtml(e){const c=draftCompare(e);if(!c)return '';
 return `<span class="small" style="display:block;color:var(--dim)">local est. ${fmtK(c.dk)} kcal / ${Math.round(c.dp)} g → ${c.by} ${fmtK(c.k)} / ${Math.round(c.p)} (local was ${errWord(c.pct)})</span>`}
/* v145: the local model's usual error over every compared meal (median signed %, kcal and protein). Shown once
   N >= DRAFT_BIAS_MIN_N; display only — it never adjusts an estimate. */
function draftAccuracy(){
 const xs=loadAllFoodLog().map(draftCompare).filter(Boolean);
 const med=a=>{if(!a.length)return null;a=a.slice().sort((x,y)=>x-y);const m=a.length>>1;return Math.round(a.length%2?a[m]:(a[m-1]+a[m])/2)};
 return {n:xs.length,ok:xs.length>=DRAFT_BIAS_MIN_N,kcal:med(xs.map(x=>x.pct)),p:med(xs.map(x=>x.pp).filter(v=>v!=null))}}
function draftBiasTxt(){const a=draftAccuracy();if(!a.ok)return '';
 return `local estimates usually run ${errWord(a.kcal)} on calories${a.p!=null?', '+errWord(a.p)+' on protein':''} (${a.n} meals)`}
function draftSkipFor(st){const sk=st&&Array.isArray(st.skipped)?st.skipped:[];
 return e=>sk.find(x=>x&&x.id===e.id&&x.of&&(e.n||'')===(x.of.n||'')&&(e.photo||'')===(x.of.photo||''))||null}
function findFoodEntry(id){ // across every day — a meal may have been re-dated by food-move
 for(const k of keysWithPrefix('dj-foodlog-')){
  const log=readList(k),idx=log.findIndex(x=>x&&x.id===id);
  if(idx>=0)return {key:k,date:k.slice('dj-foodlog-'.length),log,idx}}
 return null}
/* v151: the ONE mover — the inbox's food-move (app/sync.js) and the app's re-date controls call it. Moves the meal
   whole (id, photo, macros, pending, draft) from food day `from` to `to`. meta = {why?} from the inbox: the meal keeps
   moved = {from, why?} so its row says where it came from, with Undo; null (a move DJ made in the app) clears
   moved and dateNote. The destination is written first, so a full store can duplicate a meal but never lose one.
   -> 'moved' | 'there' (already at `to`) | 'missing' (not under `from`) | 'queued' (its photo has not uploaded: the
   queued upload is filed under `from`) | 'full' (nothing changed) | 'same'. */
function moveFoodEntry(id,from,to,meta){
 if(from===to)return 'same';
 const toLog=foodLogFor(to);if(toLog.some(x=>x&&x.id===id))return 'there';
 const fromLog=foodLogFor(from),idx=fromLog.findIndex(x=>x&&x.id===id);
 if(idx<0)return 'missing';
 if(fromLog[idx].photoQueued)return 'queued';
 const {moved:_m,dateNote:_n,...e}=fromLog[idx];
 if(meta)e.moved={from,...(typeof meta.why=='string'&&meta.why?{why:meta.why.slice(0,200)}:{})};
 if(!lsSet('dj-foodlog-'+to,JSON.stringify([...toLog,e])))return 'full';
 lsSet('dj-foodlog-'+from,JSON.stringify(fromLog.filter((x,i)=>i!==idx)));
 return 'moved'}
/* v151: re-date from a row — Meal History rows get "↔ day" (an inline day select), a counted meal's day note gets
   Undo (moved by the PC) or Change day (a stated day the PC refused). Today's rows re-date through the edit form's
   Day select. A meal whose photo is still queued can't move yet (the same rule as the inbox). */
let _redateId=null; // the Meal History row with its day select open (its day is kept open: HIST_OPEN.meal, v184)
function mealDayNoteHtml(e){const a=escAttr(JSON.stringify(e.id)),lk=(fn,t)=>`<button type="button" class="linkbtn" onclick="event.stopPropagation();${fn}(${a})"${e.photoQueued?' disabled':''}>${t}</button>`;
 if(e.moved&&typeof e.moved.from=='string')return `<span class="small daynote">moved from ${escHtml(fmtHistDate(e.moved.from))}${typeof e.moved.why=='string'&&e.moved.why?`: “${escHtml(e.moved.why)}”`:''} · ${lk('undoFoodMove','Undo')}</span>`;
 if(typeof e.dateNote=='string'&&e.dateNote)return `<span class="small daynote">day not changed: ${escHtml(e.dateNote)} · ${lk('changeFoodDay','Change day')}</span>`;
 return ''}
function redateHtml(e,d){
 if(e.id!==_redateId)return e.photoQueued?'<span class="small" style="display:block;color:var(--dim)">↔ day after the photo uploads</span>'
  :`<button type="button" class="linkbtn" onclick="startRedate(${escAttr(JSON.stringify(e.id))})">↔ day</button>`;
 return `<span class="redate"><label class="vh" for="rd-day">Move ${escHtml(mealLabel(e))} to</label>${foodDaySelectHtml('rd-day',d,false)}<button type="button" class="linkbtn" onclick="saveRedate()">Move</button><button type="button" class="linkbtn" onclick="cancelRedate()">Cancel</button></span>`}
function startRedate(id){const l=findFoodEntry(id);if(!l)return;_redateId=id;HIST_OPEN.meal.add(l.date);renderMealHistory()}
function cancelRedate(){_redateId=null;renderMealHistory()}
function saveRedate(){const id=_redateId,l=id&&findFoodEntry(id),el=$("rd-day");_redateId=null;
 if(!l||!el){renderMealHistory();return}
 const to=el.value;
 if(to!==l.date&&(foodDayOptions().includes(to))&&moveFoodEntry(id,l.date,to,null)==='moved'){HIST_OPEN.meal.add(to);schedulePush()}
 renderFoodLog();renderMealHistory()}
function undoFoodMove(id){const l=findFoodEntry(id),e=l&&l.log[l.idx];if(!e||!e.moved)return;
 if(moveFoodEntry(id,l.date,e.moved.from,null)==='moved'){HIST_OPEN.meal.add(e.moved.from);schedulePush()}
 renderFoodLog();renderMealHistory()}
function changeFoodDay(id){const l=findFoodEntry(id);if(!l)return;
 if(l.date===todayKey())return editFoodLogEntry(id); // today's rows re-date in the edit form
 startRedate(id)}
function applyDrafts(st){
 let touched=false,touchedToday=false;
 const drafts=st&&st.drafts&&typeof st.drafts=='object'?st.drafts:{};
 for(const id of Object.keys(drafts)){
  const d=drafts[id],loc=findFoodEntry(id);
  if(!loc)continue; // not on this phone (yet) — silent
  if(!d||!MACROS.every(k=>typeof d[k]=='number'&&isFinite(d[k]))||!d.of){console.error('draft-state: malformed draft ignored: '+id);continue}
  const e=loc.log[loc.idx];
  if(e.draft&&String(e.draft.at||'')>=String(d.at||''))continue; // already have this (or a newer) one
  e.draft={kcal:d.kcal,p:d.p,c:d.c,f:d.f,of:{n:d.of.n||'',photo:d.of.photo||''},src:d.src||'',basis:String(d.basis||'').slice(0,120),at:d.at||'',model:d.model||'',
   ...(typeof d.hold=='string'&&d.hold?{hold:d.hold}:{})}; // v132: a held draft keeps its number but never counts
  lsSet(loc.key,JSON.stringify(loc.log));
  touched=true;if(loc.date===todayKey())touchedToday=true}
 if(touched)schedulePush();
 return {touched,touchedToday}}
function draftOutstanding(st){ // pending meals the PC should be drafting right now (photo uploaded, no draft, no reported skip)
 const sk=draftSkipFor(st);
 return loadAllFoodLog().filter(e=>e.pending&&(e.n||e.photo)&&!(e.photoQueued&&!e.photo)&&!sameDraftInputs(e)&&!sk(e))}
let _draftWaitP=null;
function awaitDrafts(){ // bounded poll while visible and a draft is expected; no-op off-server
 if(_draftWaitP||!serverHas('drafts'))return _draftWaitP||Promise.resolve();
 _draftWaitP=(async()=>{
  const t0=Date.now(),before=(loadDraftState()||{}).lastRun;
  const cap=Math.min(DRAFT_POLL_MAX_S,90+40*draftOutstanding(loadDraftState()).length)*1000;
  while(draftOutstanding(loadDraftState()).length&&Date.now()-t0<cap){
   if(document.visibilityState&&document.visibilityState!=='visible')break;
   await new Promise(res=>setTimeout(res,DRAFT_POLL_S*1000));
   const st=await fetchDraftState();
   if(!st)continue;
   if(applyDrafts(st).touched){renderFoodLog();renderMealHistory()}else renderSyncStatus();
   if(st.lastRun!==before&&!DRAFT_OK.includes(st.lastResult))break}
 })().finally(()=>{_draftWaitP=null;renderSyncStatus()});
 return _draftWaitP}
function draftSummary(s){
 if(s.lastResult=='drafted'||s.lastResult=='empty'||s.lastResult=='nothing-ready')return 'ok';
 if(DRAFT_GPU_BUSY.includes(s.lastResult))return DRAFT_SKIP_TXT[s.lastResult]+' (no CPU fallback)';
 if(s.lastResult=='running')return 'drafting…';
 if(s.lastResult=='nothing-usable')return "couldn't size the last meal";
 return 'FAILED — '+s.lastResult+(s.error?': '+s.error:'')}
let _fillMsg='',_fillBusy=false;
function agoTxt(iso){const ms=Date.now()-Date.parse(iso);if(!isFinite(ms))return 'never';const m=Math.round(ms/6e4);
 return m<1?'just now':m<60?m+' min ago':m<48*60?Math.round(m/60)+' h ago':Math.round(m/1440)+' days ago'}
function loadAutofillState(){return readCache('af-state')}
function fetchAutofillState(){
 if(!serverHas('autofill'))return Promise.resolve(null);
 return fetch('autofill-state.json',{cache:'no-store'}).then(r=>r.ok?r.json():null)
  .then(s=>{if(s&&s.lastRun)lsSet('af-state',JSON.stringify(s));return s}).catch(()=>null)}
/* The last final count's failure in words for the Today card ("You've hit your weekly limit · resets 7am"). */
function afFailReason(s){return String(s.error||s.lastResult||'').replace(/^claude error:\s*/,'').slice(0,140)}
/* v138: a failed count backs off until autoRetryAt (autofill-state.json); meanwhile new meals get the local
   draft. afBackoff = that time (ms) while it is ahead, else null. */
function afBackoff(s){const at=s?Date.parse(s.autoRetryAt||''):NaN;return isFinite(at)&&at>Date.now()?at:null}
function fmtClock(ms){const d=new Date(ms),h=d.getHours();return (h%12||12)+':'+String(d.getMinutes()).padStart(2,'0')+(h<12?' AM':' PM')}
function afShortReason(s){const m=/hit your ([\w ]*?limit)/i.exec(afFailReason(s));return m?m[1]:afFailReason(s).slice(0,60)}
function afFailLine(s){const bo=afBackoff(s),reset=s&&s.limit?Date.parse(s.limitReset||''):NaN;
 if(bo&&s.limit)return 'Claude limit hit · local estimate (≈) until ~'+fmtClock(isFinite(reset)?reset:bo)+'. Count now tries sooner.';
 if(bo)return 'Claude count failed — '+afFailReason(s)+' · local estimate (≈) · retrying ~'+fmtClock(bo)+'.';
 return 'Last count failed — '+afFailReason(s)+'. Tap Count now to retry.'}
/* v138: after a meal is added, poll the count's state while the app is open and pull its food-updates in as
   soon as it finishes (bounded; no-op off-server or while Claude is backed off — the draft covers that). */
let _fillWaitP=null;
function awaitFill(){
 if(_fillWaitP||!serverHas('autofill')||afBackoff(loadAutofillState()))return _fillWaitP||Promise.resolve();
 _fillWaitP=(async()=>{
  const before=(loadAutofillState()||{}).lastRun;
  for(let i=0;i<Math.ceil(FILL_POLL_MAX_S/FILL_POLL_S)&&loadAllFoodLog().some(e=>e.pending);i++){ // bounded by count, not the clock
   if(document.visibilityState&&document.visibilityState!=='visible')break;
   await new Promise(res=>setTimeout(res,FILL_POLL_S*1000));
   const s=await fetchAutofillState();
   if(!s)continue;
   if(s.lastRun!==before&&s.lastResult!=='running'){await syncSharedLog();renderFoodLog();break}
   renderSyncStatus()}
 })().finally(()=>{_fillWaitP=null;renderSyncStatus()});
 return _fillWaitP}
function autofillSkipReasons(){const s=loadAutofillState(),o={};if(s&&Array.isArray(s.skipped))s.skipped.forEach(x=>{if(x&&x.id)o[x.id]=String(x.reason||'')});return o}
function afSummary(s){
 if(!s)return 'no run seen yet';
 if(s.lastResult=='running')return 'counting…';
 const n=a=>Array.isArray(a)?a.length:0;
 if(s.lastResult=='filled')return 'counted '+n(s.filled)+' meal'+(n(s.filled)==1?'':'s')+(n(s.skipped)?', '+n(s.skipped)+' skipped':'');
 if(s.lastResult=='empty'||s.lastResult=='already-filled')return 'nothing was pending';
 if(s.lastResult=='nothing-ready')return 'waiting on '+n(s.skipped)+' photo'+(n(s.skipped)==1?'':'s');
 return 'FAILED — '+s.lastResult+(s.error?': '+s.error:'')}
/* v157: the PC → phone inbox's last fetch, shown only when it failed (loadInboxSync, app/sync.js; called at render
   time, after every script has loaded). */
/* v190: why the phone → PC half is behind (the last failed push), and the two caps the phone can fill: the device
   push (serve.py refuses a body over PUSH_MAX_BYTES) and the notes archive (End Workout drops the oldest past
   NOTES_ARCHIVE_MAX). Each warns from CAPACITY_WARN_FRAC of its cap. */
function pushFailLine(line){const s=loadPushFail();if(!s)return '';
 const why=s.status===413?'the push is over the PC\'s '+Math.round(PUSH_MAX_BYTES/1024)+' KB limit':s.status===0?'no answer from the PC':'HTTP '+s.status;
 return line(true,'Phone → PC: last push failed '+(s.at?agoTxt(s.at):'')+' — '+why)}
function capacityLines(line){const out=[];
 if(pushBytes!=null&&pushBytes>=CAPACITY_WARN_FRAC*PUSH_MAX_BYTES)
  out.push(line(true,'Phone → PC push is '+Math.round(100*pushBytes/PUSH_MAX_BYTES)+'% of the PC\'s limit ('+Math.round(pushBytes/1024)+' of '+Math.round(PUSH_MAX_BYTES/1024)+' KB) — tell Claude'));
 const na=loadNotesArchive().length;
 if(na>=CAPACITY_WARN_FRAC*NOTES_ARCHIVE_MAX)
  out.push(line(true,'Notes archive: '+na+' of '+NOTES_ARCHIVE_MAX+' — past that the oldest are removed from this phone (each stays in the workout CSV)'));
 return out.join('')}
function inboxSyncLine(line){const s=loadInboxSync();
 return s&&s.error?line(true,'PC → phone: inbox not read '+(s.at?agoTxt(s.at):'')+' — '+escHtml(String(s.error).slice(0,120))):''}
function renderSyncStatus(){renderSettingsSync(); // v213: the Settings sheet shows the same times
 const el=$("syncStatus");if(!el)return;
 if(!SERVER){el.innerHTML=`<div class="small" style="line-height:1.6;padding-top:8px;border-top:1px solid var(--bd);color:var(--mu)">Static demo: companion-server features off — meals stay pending (no auto-fill or drafts) and nothing syncs off this device.</div>`;return}
 const last=localStorage.getItem('dj-push-last'),st=loadAutofillState();
 const syncWarn=!last||Date.now()-Date.parse(last)>SYNC_STALE_H*36e5;
 const afWarn=!st||Date.now()-Date.parse(st.lastRun)>AUTOFILL_STALE_H*36e5||!AUTOFILL_OK.includes(st.lastResult);
 // draft freshness is EVENT-keyed (a meal is waiting too long), not time-keyed: no meals → no runs is healthy
 const dst=loadDraftState(),overdue=draftOutstanding(dst).filter(e=>Date.now()-Date.parse(e.at||'')>DRAFT_OVERDUE_MIN*6e4);
 const draftWarn=overdue.length>0||!!(dst&&!DRAFT_OK.includes(dst.lastResult));
 const pend=loadAllFoodLog().filter(e=>e.pending).length;
 const line=(warn,txt)=>`<div style="color:${warn?'var(--ye)':'var(--mu)'}">${warn?'⚠ ':''}${txt}</div>`;
 el.innerHTML=`<div class="small" style="line-height:1.6;padding-top:8px;border-top:1px solid var(--bd)">
  ${line(syncWarn,'Phone → PC: '+(last?'synced '+agoTxt(last):'never synced')+(syncWarn?' — open the app on wifi/Tailscale':''))}${pushFailLine(line)}${capacityLines(line)}${inboxSyncLine(line)}
  ${line(afWarn,'Auto-fill: '+(st?agoTxt(st.lastRun)+' · '+afSummary(st):'no run seen yet'))}
  ${dst||overdue.length?line(draftWarn,'Draft (PC local model): '+(overdue.length?overdue.length+' meal'+(overdue.length==1?' has':'s have')+' waited '+DRAFT_OVERDUE_MIN+'+ min — is the PC on?':'')+(dst?(overdue.length?' · last run ':'')+agoTxt(dst.lastRun)+' · '+draftSummary(dst):'')):''}</div>
  ${pend&&SERVER.autofill?`<button class="btn sec block" style="margin-top:8px" onclick="requestFill()" ${_fillBusy?'disabled':''}>${_fillBusy?'⏳ Counting…':'⚡ Count now · '+pend+' pending'}</button>`:''}
  ${_fillMsg?`<div class="small" style="margin-top:6px;color:var(--tx)">${escHtml(_fillMsg)}</div>`:''}`}
async function requestFill(){
 if(_fillBusy)return;_fillBusy=true;
 const say=m=>{_fillMsg=m;renderSyncStatus()};
 try{
  say('Uploading photos…');
  const q=await flushPhotoQueue();
  if(q.remaining>0){say(q.remaining+' photo'+(q.remaining==1?'':'s')+" still waiting to upload — is Tailscale on?");return}
  say('Sending your log to the PC…');
  if(!await pushDeviceLogs()){say("Couldn't reach the PC — is Tailscale on?");return}
  const before=(loadAutofillState()||{}).lastRun;
  const r=await fetch('request-fill',{method:'POST',headers:{'Content-Type':'application/json',...CLIENT_HEADERS},body:'{}'}).catch(()=>null);
  if(!r){say("Couldn't reach the PC — is Tailscale on?");return}
  if(r.status==429){say('It just ran — try again in a minute.');return}
  if(r.status==404){say('The PC server needs a restart before Count now works.');return}
  if(r.status==403){say('The PC refused the request (403) — reload the app to update it.');return}
  if(r.status==400){say("The PC didn't get your latest log — try again.");return}
  if(r.status!=202&&r.status!=409){say('PC error ('+r.status+').');return}
  say(r.status==409?'Already counting — hang on…':'Counting… usually under a minute.');
  const t0=Date.now();
  while(Date.now()-t0<8*60e3){
   await new Promise(res=>setTimeout(res,8000));
   const s=await fetchAutofillState();
   if(s&&s.lastRun!==before){await syncSharedLog();say('Done — '+afSummary(s)+'.');return}}
  say('Still counting — it will show up on your next open.')}
 finally{_fillBusy=false;renderSyncStatus()}}
/* Every day's food log (dj-foodlog-YYYY-MM-DD) across all days, for export — loadFoodLog() only
   ever reads today's key, this scans every day's key and tags each entry with its date. */
function loadAllFoodLog(){
 const all=[];
 for(const k of keysWithPrefix('dj-foodlog-')){
  const date=k.slice('dj-foodlog-'.length);
  readList(k).forEach(e=>all.push({date,...e}))}
 all.sort((a,b)=>a.date.localeCompare(b.date));
 return all}
function foodCSVRows(){
 const rows=[["Date","Logged At","Food","Calories","Protein (g)","Carb (g)","Fat (g)",...NUTRIENTS.map(nu=>nu.label+" (g)"),"Draft kcal","Draft protein (g)","Status"]];
 /* v145: a pending meal's macros are blank (not counted yet), never 0; its local estimate is in the Draft columns. */
 for(const r of loadAllFoodLog()){const m=k=>r.pending?"":r[k];
  rows.push([r.date,r.at||"",r.n||mealLabel(r),m('kcal'),m('p'),m('c'),m('f'),...NUTRIENTS.map(nu=>r.pending?"":(r[nu.k]??"")),r.draft&&isFinite(r.draft.kcal)?r.draft.kcal:"",r.draft&&isFinite(r.draft.p)?r.draft.p:"",r.pending?"pending":""])}
 return rows}
function exportFoodCSV(){
 const rows=foodCSVRows();
 if(rows.length<2)return false;
 downloadCSV("dj-food-log-"+todayKey()+".csv",rows); // v183: the shared encoder (BOM, quoting) in app/plan.js
 return true}

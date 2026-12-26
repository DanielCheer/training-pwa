/* app/plan.js — the Workout tab (pg-plan): targets, exercise cards, set logging + plates, workout history, notes, CSV export, Sheet sync, Fuel targets/day review, End Workout / Review Meals. */
/* Green 🎯 target line under the rx prescription — only in the Build phase, only for loadable
   lifts. Shows the seeded number (ramped by phase-week), a conservative hold for the guardrail
   lifts, or an honest "establish" cue when there's no feel-out data — never a blank, never an
   invented number. Reuses the existing progPhase/wkNow/PHW globals — no duplicated week derivation. */
/* ── History-driven targets (v112) ─────────────────────────────────────────
   The seeded TARGETS are a WEEK-1 starting point that ramps `inc` per Build week and then clamps
   at the end of Build. That was fine for an 8-week block, but DJ is now HELD in Build indefinitely,
   so the seed froze — Bench sat at "~125 lb" while his log already said 145×5. A target that
   undershoots what you actually lifted is worse than no target.
   Fix: derive the target from the LAST LOGGED SESSION, using DJ's own progression rule — every set
   to failure at 5–6 reps, and when you get REP_CAP reps the weight goes up. So: hit 7+ → last
   weight + inc; otherwise repeat the weight and try to beat the reps. Seeds stay as the fallback
   for lifts with no history. A guardrail hold (TARGETS[name].hold) is not a seed: it wins over history (v161). Works on the signed bw axis too: assisted −25 × 12 → −20 (less
   assist), which is exactly the right direction. */
/* v180: the step NAME goes up by when REP_CAP reps earn it, in its unit: TARGETS[name].inc, else its load type's inc.
   null = it never auto-ramps (TARGETS[name].noRamp, or a type without a step: a box height, a timed hold). Before,
   every lift without its own inc went up 5 — a box jump at 8 reps was told "+5" (inches). */
function incFor(name){const tg=TARGETS[name]||{},c=LOAD_TYPES[ldOf(name)]||{};
 if(tg.noRamp===true||c.inc==null)return null;
 return typeof tg.inc=='number'?tg.inc:c.inc}
/* v152: a warm-up / hold set (`wu: true`, e.g. a 35 s hold with a 25 lb plate before the working sets) is logged and
   shown, but it is never a working set: never the top set, the target or the "last" line, never takes drops and never
   counts toward a set total. An entry without `wu` is a working set (no migration). This is the one predicate every
   such read uses; summary_common.is_work_set is the PC's copy of it. */
function isWorkSet(e){return !!e&&e.wu!==true}
function lastTopSetByName(name){
 const today=workoutDayKey(),timed=isTimed(name);
 // a hold's history is its TIMED rows (old reps-logged holds stay history, not a target); a lift's is its weighted rows; never a warm-up (v152)
 const prior=loadWorkoutLog().filter(e=>isWorkSet(e)&&e.exercise===name&&e.date<today&&(timed?e.sec!=null:e.weight!=null));
 if(!prior.length)return null;
 const d=prior.reduce((m,e)=>e.date>m?e.date:m,prior[0].date); // latest prior session
 return prior.filter(e=>e.date===d)
   .reduce((b,s)=>(((s.weight||0)>(b.weight||0))||((s.weight||0)===(b.weight||0)&&effVal(s)>effVal(b)))?s:b);
}
/* v144: targetFor(name, sk) is the target as DATA — {kind, weight, unit, text, html, col} or null — so the PC's
   workout summary reads the same rule the card shows (writeWorkoutCtx). kind: 'beat-reps' | 'go-up' | 'hold' |
   'seed' | 'establish' | 'time'. targetLine wraps it; its HTML is byte-identical to the pre-v144 one. */
function targetFor(name,sk){
 // v163: the PROGRAMME's phase, never the chip being looked at; sk = the section the lift is in (callers pass it)
 if(progPhase<BUILD_PHASE)return null;              // BEFORE Build (P1 Foundation) = pure feel-out week, no numbers yet
 const inBuild=(progPhase===BUILD_PHASE);           // seeds RAMP during Build; AFTER Build (Peak/Taper/in-season) they show as static working-weight references (the ramp `w` clamps to the last Build week below, so a seeded lift shows its final-Build number as the reference)
 const t=ldOf(name);if(!t)return null;          // unclassified (warm-up/stretch) → nothing
 const c=LOAD_TYPES[t],tg=TARGETS[name],MU='var(--mu)',unit=c.unit||'lb';
 const T=(kind,weight,html,col)=>({kind,weight:weight==null?null:weight,unit:weight==null?null:unit,html,col,text:html.replace(/<[^>]*>/g,'')});
 const w=Math.min(Math.max(wkNow-BUILD_START,0),PHW[BUILD_PHASE]-1); // weeks into Build (0-based)
 const wkTag=inBuild?(PHW[BUILD_PHASE]>1?` <span style="color:${MU};font-weight:600">· wk ${w+1} of Build</span>`:''):` <span style="color:${MU};font-weight:600">· working weight</span>`;
 /* v161 (decision 5): a guardrail hold is a reason NOT to progress, not a starting number, so it wins over logged
    history until it is removed from TARGETS (that is where the decision to end it belongs). With history it holds the
    last top weight; without, its seed (or "establish light"). It never returns go-up / beat-reps. */
 const hist=lastTopSetByName(name);
 if(tg&&tg.hold){
  const hw=hist?hist.weight:tg.t0;
  return T('hold',hw,(hw!=null?'hold ~'+fmtTarget(name,hw):hist?'hold steady':'establish light')
    +` <span style="color:${MU};font-weight:600">· ${typeof tg.hold=='string'?tg.hold+' — ':''}keep conservative</span>`,'var(--or)');
 }
 /* Real logged history beats every seeded number below: what he actually lifted IS the current truth. */
 if(hist){
  if(c.effort==='sec')return T('time',hist.weight,(hist.weight!=null?fmtTarget(name,hist.weight)+' · ':'')+'beat '+hist.sec+' s'
    +` <span style="color:${MU};font-weight:600">· hold longer before adding load</span>`,'var(--gr)'); // a hold progresses in TIME, never by the reps rule
  const inc=incFor(name),earned=inc!=null&&(hist.reps||0)>=REP_CAP,val=hist.weight+(earned?inc:0); // no step: beat the reps, never go up
  return T(earned?'go-up':'beat-reps',val,fmtTarget(name,val)+` <span style="color:${MU};font-weight:600">· ${earned?'you hit '+hist.reps+' last time — go up':'beat '+(hist.reps||'?')+' reps at this weight'}</span>`,'var(--gr)');
 }
 if(tg&&tg.t0!=null){                           // seeded → current-week ramped number
  const val=tg.t0+(incFor(name)==null?0:(tg.inc||0))*w; // v180: a lift that never ramps keeps its seed every week
  // a NEGATIVE bw target is assistance (v106): progress is the assist shrinking, so say so instead of a week tag
  if(val<0&&c.optionalLoad)return T('seed',val,fmtTarget(name,val)+` <span style="color:${MU};font-weight:600">· drop the assist over time, then add load</span>`,'var(--gr)');
  return T('seed',val,'~'+fmtTarget(name,val)+wkTag,'var(--gr)');
 }
 if(sk=='power')return null;                    // power = intent/%-based (Speed Bench etc.); seeded power like Box Jump already returned above
 if(c.effort)return null;                       // a hold with no history or seed: the rx carries the time
 if(!(c.plates||c.perHand||t=='stack'))return null; // held/box/bw with no seed: load is secondary, rx carries it
 if(!inBuild)return null;                       // outside Build, an UNSEEDED loadable lift shows nothing — the "establish wk1" cue is Build-only (it's not week 1 in-season)
 // v108: no RPE anywhere DJ can see — his standard is every working set to FAILURE in REP_RANGE (v180: from config)
 return T('establish',null,`establish the weight <span style="color:${MU};font-weight:600">· to failure at ${REP_RANGE[0]}–${REP_RANGE[1]} reps, +weight when you get ${REP_CAP}</span>`,MU);
}
function targetLine(name,sk){const t=targetFor(name,sk);return t?`<div class="r" style="color:${t.col};font-weight:700;margin-top:2px">🎯 ${t.html}</div>`:''}
function exRow(e,idx){
 const id=day+sec+idx,isOn=!!done[id];
 if(e&&e._rm)return removedRowHtml(e,id); // v147: removed for today — a slim row with ↩ undo
 const rx=Array.isArray(e.rx)?(e.rx[viewPhase]||e.rx[0]):(e.rx||''); // v163: the prescription follows the phase being looked at // warmups carry their sets/reps in the name and have no rx array → render an empty prescription line, not "undefined"
 const swap=canSwap(e); // v137: today's tab only, a programmed exercise
 const rm=!!(e&&e._cust)&&customRemovable(id); // v146: a custom workout's card, today, nothing logged on it yet
 const drop=canRemove(e); // v147: any card of an editable section on today's tab — one tap, undo on the row it leaves
 return `<div class="ex" id="ex-${id}" data-n="${escAttr(e.n)}">
 <div class="exh" onclick="tog('${id}')">
  ${chkBtn(id,isOn,e.n)}
  <div class="exn"><div class="n">${e.n}</div><div class="r" style="color:${PHASES[viewPhase]&&PHASES[viewPhase].heavy?'var(--or)':'var(--cy)'}">${rx}</div>${e._swapFor?swappedLine(id,e):''}${targetLine(e.n,sec)}${lastLine(id)}</div>
  ${_reorderOn[day+sec]?moveBtnsHtml(id,e.n):''}${swap?`<button type="button" class="swapbtn" aria-label="Swap ${escAttr(e.n)} for another exercise" onclick="event.stopPropagation();toggleSwap('${id}')">⇄</button>`:''}${rm?`<button type="button" class="swapbtn" aria-label="Remove ${escAttr(e.n)} from the custom workout" onclick="event.stopPropagation();removeCustomExercise('${id}')">✕</button>`:''}${drop?`<button type="button" class="swapbtn" aria-label="Remove ${escAttr(e.n)} from today" onclick="event.stopPropagation();removeExercise('${id}')">✕</button>`:''}<div class="car">▼</div></div>${swap?`<div class="swp" id="swap-${id}">${_swapOpen[id]?swapPickerHtml(id):''}</div>`:''}
 <div class="exb">
  ${diaKey(e)?dia(diaKey(e)):""}
  ${e.v?llink(e.v):vlink(e.n)}
  <div class="exlog">
   <div class="exlogt">Log sets</div>
   ${logInputHtml(id,e.n)}
   <div id="setlist-${id}">${setListHtml(id)}</div>
   <div class="exlogt" style="margin-top:10px">Notes</div>
   <label class="vh" for="exlog-in-${id}">Notes for ${escAttr(e.n)}</label><textarea id="exlog-in-${id}" placeholder="Swaps, form notes, how it felt..."></textarea>
   <button class="savebtn" onclick="saveExLog('${id}')">+ Save note</button>
   <div id="exlog-list-${id}">${exLogListHtml(id)}</div>
  </div>
  <div class="chips">${(e.t||[]).map(c=>`<span class="chip">${c}</span>`).join("")}</div>
  ${e.y?`<div class="why"><b style="color:var(--gr)">Why:</b> ${e.y}</div>`:""}
  ${e.c?`<div class="cue">💡 ${e.c}</div>`:""}
 </div></div>`}

/* The done-circle is a real checkbox for assistive tech: a <button role="checkbox"> whose aria-checked
   chk() keeps in sync, named after the exercise. */
function chkBtn(id,isOn,name){return `<button type="button" class="chk ${isOn?'on':''}" role="checkbox" aria-checked="${isOn}" aria-label="${escAttr(name)} done" onclick="event.stopPropagation();chk('${id}')">${isOn?"✓":""}</button>`}
function chkRow(x,idx,sc,vsuffix){
 const id=day+sc+idx,isOn=!!done[id],dk=diaKey(x);
 return `<div class="ex" id="ex-${id}">
 <div class="exh" onclick="${dk?`tog('${id}')`:`chk('${id}')`}">
  ${chkBtn(id,isOn,x.n)}
  <div class="exn"><div class="n" style="font-weight:600;font-size:14.5px">${x.n}</div></div>
  ${_reorderOn[day+sec]?moveBtnsHtml(id,x.n):''}${dk?'<div class="car">▼</div>':''}
 </div>
 ${dk?`<div class="exb">${dia(dk)}${vlink(x.n+(vsuffix||""))}</div>`:""}
 </div>`}

/* Section-level notes — a comment box at the bottom of a tab, for sections flagged notes:true
   (e.g. Stretch). Reuses the per-exercise exLog dated-note store with a slot-LESS key (day+sec,
   e.g. "sunstr"), so saveExLog/exLogListHtml work unchanged; correctionNotes skips non-slot keys. */
function sectionNotesHtml(dk,sk){const id=dk+sk,lbl=((SECTIONS.find(s=>s.k==sk)||{}).lbl||sk).replace(/^[^A-Za-z]+/,'');
 return `<div class="exlog" style="margin-top:12px">
  <div class="exlogt">📝 ${lbl} notes</div>
  <label class="vh" for="exlog-in-${id}">${lbl} notes</label><textarea id="exlog-in-${id}" placeholder="Notes for today's ${lbl.toLowerCase()} — what you did, what you pushed to another day, how it felt…"></textarea>
  <button class="savebtn" onclick="saveExLog('${id}')">+ Save note</button>
  <div id="exlog-list-${id}">${exLogListHtml(id)}</div>
 </div>`}
function renderContent(){
 rollNotes(); // v129: yesterday's notes go to the archive before any box renders
 const D=dayObj(day),S=D.secs;let h="";
 const sd=SECTIONS.find(x=>x.k==sec);
 if(sd&&sd.special=="cardio"){$("content").innerHTML=cardioSectionHtml();renderCardio();renderReorderBar();renderAddBar();return} // its own tab, not a day exercise list (the bars clear: they belong to the tab left)
 const list=S[sec]||[],ord=sectionOrder(D,sec); // v143: the display order (ids stay day+sec+programmed index)
 if(sd&&sd.chkOnly)h=ord.map(i=>chkRow(list[i],i,sec,sd.vsuffix)).join("");
 else if(sd&&sd.custom){const today=day===wdKeyOf(workoutDayKey()); // v146: the date's custom workout, then (today) its add picker
  h=(list.length?ord.map(i=>exRow(list[i],i)).join(""):`<div class="card small" style="text-align:center">No exercises in this custom workout yet${today?' — add the first one below.':'.'}</div>`)+(today?customAddHtml():'')}
 else h=list.length?ord.map(i=>exRow(list[i],i)).join(""):`<div class="card small" style="text-align:center">Hip + glute work is built into today's main block.</div>`;
 if(sd&&sd.notes)h+=sectionNotesHtml(day,sec);
 $("content").innerHTML=h;bindDias();renderReorderBar();renderAddBar();initCardDrag()}
/* ── Reorder (v143; storage in app/schedule.js) ─────────────────────────────
   Two ways, one path (moveCard): long-press a card's header (~350 ms, still) and drag it; or "⇅ Reorder",
   which puts ▲/▼ on each card of the section ("Move Bench up") plus "Reset order" when a custom order exists.
   A move re-places the card NODES (placeCards) instead of re-rendering, so text typed into another card's
   note survives; a fresh renderContent shows the same order from dj-order. */
const _reorderOn={}; // day+sec -> true while the ▲/▼ buttons show
function reorderable(){const sd=SECTIONS.find(x=>x.k==sec);return !!(sd&&!sd.special&&(dayObj(day).secs[sec]||[]).length>1)}
function renderReorderBar(){const el=$("reorderBar");if(!el)return;
 if(!reorderable()){el.innerHTML='';return}
 const on=!!_reorderOn[day+sec],custom=hasCustomOrder(dayObj(day),sec);
 el.innerHTML=`<div class="reobar"><button type="button" class="efno" aria-pressed="${on}" onclick="toggleReorder()">${on?'✓ Done':'⇅ Reorder'}</button>${custom?`<button type="button" class="efno" onclick="resetCardOrder()">Reset order</button>`:''}${on?'<span class="small">or long-press a card and drag it</span>':''}</div>`}
function moveBtnsHtml(id,name){const n=escAttr(name);
 return `<span class="mvbtns"><button type="button" class="mvbtn" aria-label="Move ${n} up" onclick="event.stopPropagation();moveCard('${id}',-1)">▲</button><button type="button" class="mvbtn" aria-label="Move ${n} down" onclick="event.stopPropagation();moveCard('${id}',1)">▼</button></span>`}
function toggleReorder(){const k=day+sec;if(_reorderOn[k])delete _reorderOn[k];else _reorderOn[k]=true;renderContent()}
function cardIdx(id){return +id.slice((day+sec).length)}
/* Move card `id` by `delta` places in the section's display order. Returns the new order, or null (no move). */
function moveCard(id,delta){const D=dayObj(day),ord=sectionOrder(D,sec),from=ord.indexOf(cardIdx(id));
 if(from<0||!delta)return null;const to=Math.max(0,Math.min(ord.length-1,from+delta));if(to===from)return null;
 const out=ord.slice();out.splice(to,0,out.splice(from,1)[0]);
 if(!saveOrder(D,sec,out))return null;
 placeCards(out);renderReorderBar();schedulePush();
 if(_reorderOn[day+sec]){const b=$("ex-"+id);if(b&&b.scrollIntoView)b.scrollIntoView({block:'nearest'})}
 return out}
function resetCardOrder(){if(!resetOrder(dayObj(day),sec))return;renderContent();schedulePush()}
/* Put the section's card nodes in `order` (programmed indexes), in place: every card goes before whatever
   followed the last card (the Stretch notes box), so nothing else in #content moves. */
function placeCards(order){const c=$("content");if(!c)return;
 const els=order.map(i=>$("ex-"+day+sec+i)).filter(Boolean);if(!els.length)return;
 const all=Array.from(c.querySelectorAll(':scope > .ex')),ref=all.length?all[all.length-1].nextSibling:null;
 els.forEach(el=>c.insertBefore(el,ref))}
/* Long-press drag. One set of listeners on #content (delegated), added once. */
const DRAG={holdMs:350,slopPx:8,edgePx:70,scrollPx:14};
let _drag=null,_dragNoClick=false;
function initCardDrag(){const c=$("content");if(!c||c._dragInit)return;c._dragInit=true;
 c.addEventListener('touchstart',dragStart,{passive:true});
 c.addEventListener('touchmove',dragMove,{passive:false}); // non-passive: a lifted card must stop the page scrolling
 c.addEventListener('touchend',dragEnd);c.addEventListener('touchcancel',dragEnd);
 c.addEventListener('click',e=>{if(_dragNoClick){_dragNoClick=false;e.stopPropagation();e.preventDefault()}},true)} // the tap that ends a drag must not open the card
function dragStart(e){if(_drag||e.touches.length!==1)return;const t=e.target;
 if(!t||!t.closest||t.closest('button,input,textarea,select,a,label'))return;
 const h=t.closest('.exh'),card=h&&h.closest('.ex');if(!card||!reorderable())return;
 const p=e.touches[0];_drag={card,id:card.id.slice(3),x:p.clientX,y:p.clientY,lifted:false,timer:setTimeout(dragLift,DRAG.holdMs)}}
function dragLift(){if(!_drag)return;_drag.lifted=true;_drag.card.classList.add('lifted');try{if(navigator.vibrate)navigator.vibrate(8)}catch(e){}}
function dragMove(e){if(!_drag)return;const p=e.touches[0],dy=p.clientY-_drag.y;
 if(!_drag.lifted){if(Math.hypot(p.clientX-_drag.x,dy)>DRAG.slopPx){clearTimeout(_drag.timer);_drag=null}return} // a scroll, not a hold
 e.preventDefault();_drag.card.style.transform='translateY('+dy+'px)';_drag.lastY=p.clientY;
 if(p.clientY<DRAG.edgePx)window.scrollBy(0,-DRAG.scrollPx);else if(p.clientY>window.innerHeight-DRAG.edgePx)window.scrollBy(0,DRAG.scrollPx)}
function dragEnd(){if(!_drag)return;const d=_drag;_drag=null;clearTimeout(d.timer);if(!d.lifted)return;
 d.card.classList.remove('lifted');d.card.style.transform='';_dragNoClick=true;setTimeout(()=>{_dragNoClick=false},400);
 if(d.lastY==null)return;
 const c=$("content"),cards=Array.from(c.querySelectorAll(':scope > .ex')),from=cards.indexOf(d.card);
 // the drop slot: how many OTHER cards have their middle above the finger
 const to=cards.filter(x=>x!==d.card).filter(x=>{const r=x.getBoundingClientRect();return r.top+r.height/2<d.lastY}).length;
 if(from>=0&&to!==from)moveCard(d.id,to-from)}

/* The Cardio & Sauna logger — now its own section tab (after Stretch) rather than pinned to the
   bottom of the Plan page. renderContent() drops it into #content when the cardio tab is active,
   then renderCardio() fills #cardioList (a no-op on other tabs, where #cardioList doesn't exist). */
function cardioSectionHtml(){return `<div class="card">
 <div class="stitle" style="color:var(--or)">Cardio &amp; Sauna</div>
 <div class="small" style="margin-bottom:8px">Enter minutes, then tap the activity.</div>
 <label class="vh" for="cardioMin">Minutes</label><input id="cardioMin" type="number" inputmode="numeric" placeholder="minutes" class="inp" style="width:100%;margin-bottom:8px">
 <div style="display:flex;flex-wrap:wrap;gap:6px">
  <button class="btn sec grow" onclick="addCardio('Stairmaster')">Stairmaster</button>
  <button class="btn sec grow" onclick="addCardio('Sauna')">Sauna</button>
  <button class="btn sec grow" onclick="addCardio('Bike')">Bike</button>
  <button class="btn sec grow" onclick="addCardio('Run')">Run</button>
 </div>
 <div id="cardioList"></div>
</div>
<div class="card">
 <div class="stitle" style="color:var(--pu)">Sauna + Stairmaster Rules</div>
 <div class="small">${PROFILE.cardioRules}</div>
</div>`}

function tog(id){const el=$("ex-"+id);if(el){el.classList.toggle("open");startDiaLoop()}}
/* Surgical update, not a full renderContent() — a full re-render would wipe unsaved text
   sitting in any other exercise's log textarea just because you checked a different box. */
function chk(id){if(dayRoll()){renderAfterRoll();if(id.indexOf(day)!==0)return} // v166: a tap on yesterday's card after the day roll (v182: WORKOUT_DAY_ROLL_HOUR): the tab moved to today (card ids start with their tab's day key), that card is gone
 done[id]=!done[id];saveDone();const row=$("ex-"+id);if(!row)return;
 const c=row.querySelector(".chk");if(c){c.classList.toggle("on",!!done[id]);c.textContent=done[id]?"✓":"";c.setAttribute("aria-checked",String(!!done[id]))}
 schedulePush()}

/* Structured workout history — one row per SET (weight × reps), entered in the in-card form,
   exportable to CSV. The checkmark is now just a checkmark; logging happens in the card.
   (Replaced the old prompt()-per-exercise flow 2026-07-23 — it captured one summary row per
   exercise and real multi-set data like 8×95/6×115/6×115/6×135 couldn't be entered at all.)
   Dates use localDayKey, not todayKey: UTC rolls to tomorrow during the local evening, when most
   sessions happen, so late sessions were getting stamped with the next day's date. Food-log day keys
   stay UTC — contract-locked with the shared-log inbox; changing them would orphan history. */
function loadWorkoutLog(){return readList('dj-workout-log')} // memoized per render (app/store.js)
function exAt(id){
 const idx=+id.slice((day+sec).length);
 const list=dayObj(day).secs[sec];
 return list&&list[idx]?list[idx]:null}
function exName(id){const e=exAt(id);return e?e.n:null}
/* ── Exercise swap UI (v137; storage + resolution in app/schedule.js) ──────
   ⇄ on a card on today's tab opens the picker under its header: "Same as last time" (what this slot was
   swapped to the last time this session was trained), the same-muscle options with their last top set,
   then a search over every exercise in the program. Exercises already in today's workout are disabled.
   Picking or undoing re-renders only that card, so unsaved notes in other cards survive. */
const _swapOpen={},_swapOpts={};
function canSwap(e){return day===wdKeyOf(workoutDayKey())&&!!e&&!e._cust&&!e._add&&!e._rm&&exLibrary().has(e.n)} // v146: a custom card is added or removed, never swapped; v147: nor is a card added for the day (remove it, add another), nor a removed one
function swapSlot(id){return id.slice(day.length)}
function swappedLine(id,e){return `<div class="r" style="color:var(--mu);font-weight:600;margin-top:1px">swapped from ${escHtml(e._swapFor)} · <span role="button" onclick="event.stopPropagation();undoSwap('${id}')" style="color:var(--cy);cursor:pointer">↩ undo</span></div>`}
function todaysNames(){return dayNames(dayObj(day))} // v147: a card removed for today still counts (it comes back with ↩ undo)
/* What this slot was swapped to the last time this session was trained (an earlier date, same session +
   slot, starting from the same exercise). null if never, or if it would pick what is already there. */
function lastSwapFor(id){const D=dayObj(day),sess=D._sess||D.sess||null,slot=swapSlot(id),today=workoutDayKey(),orig=(exAt(id)||{})._swapFor||exName(id);
 const keys=keysWithPrefix(swapKey('')).map(k=>k.slice(swapKey('').length)).filter(dk=>dk<today);
 keys.sort().reverse();
 for(const dk of keys){const mine=loadSwaps(dk).filter(x=>x.slot===slot&&(x.sess||null)===sess);
  if(mine.length&&mine[0].from===orig){const to=mine[mine.length-1].to;return to!==exName(id)&&exLibrary().has(to)?to:null}}
 return null}
/* v153: one of DJ's own exercises also gets an Edit beside it (enabled even when the pick is not). */
function swapOptBtn(id,list,i,taken){const n=_swapOpts[id][list][i],t=lastTopSetByName(n),dis=taken.has(n);
 const b=`<button type="button" class="swopt" ${dis?'disabled aria-disabled="true"':''} onclick="pickSwap('${id}','${list}',${i})"><span>${escHtml(n)}${dis?' <span class="swlast">· in today\'s workout</span>':''}</span><span class="swlast">${t?'last '+fmtSetShort({...t,drops:undefined}):''}</span></button>`;
 return (exLibrary().get(n)||{})._user?`<div class="swrow">${b}<button type="button" class="efno swedit" aria-label="Edit ${escAttr(n)}" onclick="openUserExEdit('${id}','${list}',${i})">Edit</button></div>`:b}
/* v142: exercises in the log that are in neither the program nor the custom list (logged before the app knew
   them, e.g. from chat) — offered under "From your history"; a tap opens the new-exercise form with the name
   and the load type of its latest set, so DJ only picks the muscle. */
function historyOnlyExercises(){const lib=exLibrary(),out=new Map();
 loadWorkoutLog().forEach(s=>{if(s&&typeof s.exercise=='string'&&!lib.has(s.exercise)){const p=out.get(s.exercise);if(!p||(s.date||'')>=(p.date||''))out.set(s.exercise,s)}});
 return [...out.values()].sort((a,b)=>a.exercise.localeCompare(b.exercise)).map(s=>({n:s.exercise,ld:LOAD_TYPES[s.ld]?s.ld:null}))}
function swapListHtml(id,q){const taken=todaysNames(),lib=exLibrary(),all=[...lib.keys()].filter(n=>!lib.get(n).hidden).sort((a,b)=>a.localeCompare(b)),cur=exName(id);
 const qq=(q||'').trim().toLowerCase(),hit=n=>!qq||n.toLowerCase().includes(qq);
 _swapOpts[id].list=all.filter(n=>n!==cur&&hit(n));_swapOpts[id].hist=historyOnlyExercises().filter(h=>hit(h.n));
 const H=_swapOpts[id].hist;
 return (_swapOpts[id].list.length?_swapOpts[id].list.map((n,i)=>swapOptBtn(id,'list',i,taken)).join(''):`<div class="small">No exercise in the program matches "${escHtml(q)}".</div>`)
  +(H.length?`<div class="small" style="margin:8px 0 4px">From your history (not in the program yet):</div>`+H.map((h,i)=>`<button type="button" class="swopt" onclick="openUserExForm('${id}',${i})"><span>${escHtml(h.n)}</span><span class="swlast">+ add</span></button>`).join(''):'')}
/* The new-exercise form (v142): name, load type (LOAD_TYPES pick labels), the muscle (MUSCLE_GROUPS regions,
   RG_LABELS), v153 the other muscles it works (optional checkboxes), an optional sets × reps note. Saving validates
   (validUserExercise), stores it in dj-user-exercises and swaps it in through the same path as any pick.
   v153 Edit (openUserExEdit, one of DJ's own exercises): the same form, prefilled, without the name — sets key by
   name, so it never changes; saving rewrites the row in place (updateUserExercise) and re-renders the day. Ticking
   the main muscle among the others changes nothing (it is already the main one). */
const _userExForm={}; // card id -> {n, ld} the form was opened with; v153 edit: {edit:true, n, ld, region, regions, rx}
function userExFormHtml(id){const f=_userExForm[id]||{},ed=!!f.edit,also=f.regions||[];
 const opt=(v,l,sel)=>`<option value="${escAttr(v)}"${sel?' selected':''}>${escHtml(l)}</option>`;
 return `<form class="ef ef-inline" onsubmit="event.preventDefault();saveUserExercise('${id}')" style="margin-top:8px">
  <div class="exlogt">${ed?'Edit '+escHtml(f.n):'New exercise'}</div>
  ${ed?`<div class="small">The name stays: your sets are saved under it.</div>`:`<label class="efl" for="uxn-${id}">Name</label><input id="uxn-${id}" type="text" maxlength="60" value="${escAttr(f.n||'')}" autocomplete="off">`}
  <label class="efl" for="uxl-${id}">How it's loaded</label><select id="uxl-${id}">${opt('','Pick one',!f.ld)}${Object.entries(LOAD_TYPES).map(([k,c])=>opt(k,c.pick,k===f.ld)).join('')}</select>${ed?`<div class="small">Sets you already logged keep how they were loaded.</div>`:''}
  <label class="efl" for="uxr-${id}">Muscle it works</label><select id="uxr-${id}">${opt('','Pick one',!f.region)}${Object.keys(MUSCLE_GROUPS).map(r=>opt(r,RG_LABELS[r]||r,r===f.region)).join('')}</select>
  <div class="efl" id="uxsl-${id}">Also works (optional)</div><div class="uxs" role="group" aria-labelledby="uxsl-${id}">${Object.keys(MUSCLE_GROUPS).map(r=>`<label class="uxchk"><input type="checkbox" id="uxs-${id}-${r}"${also.includes(r)?' checked':''}>${escHtml(RG_LABELS[r]||r)}</label>`).join('')}</div>
  <label class="efl" for="uxx-${id}">Sets × reps (optional)</label><input id="uxx-${id}" type="text" maxlength="60" placeholder="e.g. 3 × 5–6" value="${escAttr(f.rx||'')}" autocomplete="off">
  <div class="eferr" id="uxe-${id}" role="alert"></div>
  <div class="efbtns"><button type="submit" class="efok">${ed?'Save changes':addPickSec(id)?'Save + add':'Save + swap in'}</button><button type="button" class="efno" onclick="closeUserExForm('${id}')">Cancel</button></div></form>`}
function openUserExForm(id,histIdx){const q=$("swq-"+id),h=histIdx==null?null:((_swapOpts[id]||{}).hist||[])[histIdx];
 _userExForm[id]=h?{n:h.n,ld:h.ld}:{n:(q&&q.value||'').trim(),ld:null};
 const el=$("uxf-"+id);if(el)el.innerHTML=userExFormHtml(id);const r=$((h?"uxr-":"uxn-")+id);if(r&&r.focus)r.focus()}
/* v153: Edit one of DJ's own exercises — the one at LIST[I] of picker ID, or (LIST null) the card's own exercise. */
function openUserExEdit(id,list,i){const n=list==null?exName(id):((_swapOpts[id]||{})[list]||[])[i],u=n&&(exLibrary().get(n)||{})._user?userEx(n):null;
 if(!u)return;
 _userExForm[id]={edit:true,n:u.n,ld:u.ld,region:u.region,regions:(u.regions||[]).slice(),rx:u.rx||''};
 const el=$("uxf-"+id);if(el)el.innerHTML=userExFormHtml(id);const r=$("uxl-"+id);if(r&&r.focus)r.focus()}
function closeUserExForm(id){delete _userExForm[id];const el=$("uxf-"+id);if(el)el.innerHTML=''}
function saveUserExercise(id){
 const f=_userExForm[id]||{},v=k=>{const el=$(k+id);return el?String(el.value||''):''},er=$("uxe-"+id),say=why=>{if(er)er.textContent=why[0].toUpperCase()+why.slice(1)+'.'};
 const region=v('uxr-'),regions=Object.keys(MUSCLE_GROUPS).filter(r=>r!==region&&!!($("uxs-"+id+"-"+r)||{}).checked),rx=v('uxx-').trim();
 if(f.edit){const why=updateUserExercise(f.n,{ld:v('uxl-'),region,regions,rx});if(why)return say(why);
  delete _userExForm[id];keepCardState(renderDay);writeWorkoutCtx();schedulePush();
  const el=$("uxf-"+id);if(el)el.innerHTML=`<div class="small" role="status" style="color:var(--gr);margin-top:6px">Saved ${escHtml(f.n)}: ${escHtml([region,...regions].map(r=>RG_LABELS[r]||r).join(' + '))}.</div>`;
  return}
 const row=userExRow({n:v('uxn-').trim().replace(/\s+/g,' '),ld:v('uxl-'),region,regions,rx,at:new Date().toISOString()});
 const why=validUserExercise(row,exLibrary().keys());
 if(why)return say(why);
 if(!saveUserExercises([row]))return;
 delete _userExForm[id];_swapOpts[id]=Object.assign(_swapOpts[id]||{},{made:[row.n]});
 pickSwap(id,'made',0)}
function swapPickerHtml(id){const name=exName(id);if(!name)return '';
 const taken=todaysNames(),prev=lastSwapFor(id);
 _swapOpts[id]={prev:prev?[prev]:[],same:swapOptions(name),list:[]};
 return `<div class="swbox">
  <div class="exlogt">Swap ${escHtml(name)} for…</div>
  ${prev?`<div class="small" style="margin:2px 0 4px">Same as last time:</div>${swapOptBtn(id,'prev',0,taken)}`:''}
  ${_swapOpts[id].same.length?`<div class="small" style="margin:6px 0 4px">Same muscles:</div>${_swapOpts[id].same.map((n,i)=>swapOptBtn(id,'same',i,taken)).join('')}`:''}
  <label class="vh" for="swq-${id}">Search all exercises</label><input id="swq-${id}" type="search" placeholder="Search all exercises" autocomplete="off" oninput="swapSearch('${id}')" class="inp" style="width:100%">
  <div style="display:flex;gap:6px;margin-top:6px;flex-wrap:wrap"><button type="button" class="efno" onclick="swapSearch('${id}',true)">All exercises</button><button type="button" class="efno" onclick="openUserExForm('${id}',null)">+ New exercise</button>${(exLibrary().get(name)||{})._user?`<button type="button" class="efno" onclick="openUserExEdit('${id}',null)">Edit ${escHtml(name)}</button>`:''}<button type="button" class="efno" onclick="toggleSwap('${id}')">Cancel</button></div>
  <div id="uxf-${id}">${_userExForm[id]?userExFormHtml(id):''}</div>
  <div id="swl-${id}"></div></div>`}
function swapSearch(id,all){const q=$("swq-"+id),el=$("swl-"+id);if(!el||!_swapOpts[id])return;
 const v=q?q.value:'';el.innerHTML=(all||v.trim())?swapListHtml(id,all?'':v):''}
function toggleSwap(id){if(_swapOpen[id])delete _swapOpen[id];else _swapOpen[id]=true;const el=$("swap-"+id);if(el)el.innerHTML=_swapOpen[id]?swapPickerHtml(id):''}
function rerenderCard(id){const idx=+id.slice((day+sec).length),e=exAt(id),el=$("ex-"+id);if(!e||!el)return;
 const open=el.classList.contains('open');el.outerHTML=exRow(e,idx);const n=$("ex-"+id);if(open&&n)n.classList.add('open');bindDias()}
function pickSwap(id,list,i){
 const as=addPickSec(id);
 if(as){const n=((_swapOpts[id]||{})[list]||[])[i];if(n){if(as===CUSTOM_SEC)addCustomExercise(n);else addDayExercise(n,as)}return} // v146/v147: an add picker (custom workout, or a section of the day) reuses this list
 const to=((_swapOpts[id]||{})[list]||[])[i],from=exName(id);
 if(!to||!from||to===from||todaysNames().has(to))return;
 const D=dayObj(day),dk=workoutDayKey(),arr=readList(swapKey(dk));
 arr.push({slot:swapSlot(id),from,to,sess:D._sess||D.sess||null,at:new Date().toISOString()});
 if(!lsSet(swapKey(dk),JSON.stringify(arr)))return;
 delete _swapOpen[id];rerenderCard(id);schedulePush()}
/* Undo the slot's latest swap: the card goes back to what it showed before. Sets already logged stay. */
function undoSwap(id){const dk=workoutDayKey(),slot=swapSlot(id),cur=exName(id),sw=readList(swapKey(dk));
 let i=sw.length-1;while(i>=0&&!(sw[i]&&sw[i].slot===slot&&sw[i].to===cur))i--;
 if(i<0)return;sw.splice(i,1);
 if(sw.length?!lsSet(swapKey(dk),JSON.stringify(sw)):(localStorage.removeItem(swapKey(dk)),false))return;
 delete _swapOpen[id];rerenderCard(id);schedulePush()}
/* ── Custom workout UI (v146; storage + resolution in app/schedule.js) ─────
   #customBar, on today's tab only: "＋ Custom workout" starts one (replacing today's program — the default); on its
   Custom tab: an optional name, "Keep today's program too" (add mode: the program's sections come back beside it),
   and Cancel while it has no exercises (the replaced session pick comes back); on any other tab, "Resume custom
   workout (N)". The Custom tab ends with "＋ Add exercise": the swap picker's search, "All exercises" and
   "+ New exercise" form on a pseudo card id (custAddId), so a pick or a new exercise lands in addCustomExercise.
   Exercises are appended (indexes never shift on add); ✕ removes one only while it has no set and no note today. */
function custAddId(){return day+CUSTOM_SEC+'add'}
function renderCustomBar(){const el=$("customBar");if(!el)return;
 const dk=workoutDayKey();if(day!==wdKeyOf(dk)){el.innerHTML='';return}
 const rec=loadCustom(dk);
 if(!rec){el.innerHTML=`<div class="reobar"><button type="button" class="efno" onclick="startCustom()">＋ Custom workout</button><span class="small">your own exercises, e.g. a friend's routine</span></div>`;return}
 const n=rec.ex.length;
 if(sec!==CUSTOM_SEC){el.innerHTML=`<div class="reobar"><button type="button" class="efno" onclick="setSec('${CUSTOM_SEC}')">Resume custom workout (${n})</button></div>`;return}
 const keep=pickedSession(dk)!==CUSTOM_SESSION_ID;
 el.innerHTML=`<form class="ef ef-inline custbar" onsubmit="event.preventDefault();saveCustomName()">
  <label class="efl" for="custName">Custom workout name (optional)</label><input id="custName" type="text" maxlength="40" value="${escAttr(rec.name||'')}" placeholder="e.g. Friends routine" autocomplete="off" onchange="saveCustomName()">
  <div class="eferr" id="custErr" role="alert"></div>
  <div class="reobar" style="margin-top:6px"><button type="button" class="efno" aria-pressed="${keep}" onclick="toggleCustomKeep()">${keep?'✓ ':''}Keep today's program too</button>${n?'':`<button type="button" class="efno" onclick="cancelCustom()">Cancel</button>`}</div></form>`}
function startCustom(){const dk=workoutDayKey();if(day!==wdKeyOf(dk)||loadCustom(dk))return;
 const prev=pickedSession(dk),rec={v:1,ex:[],mode:'replace',...(prev&&prev!==CUSTOM_SESSION_ID?{was:prev}:{}),at:new Date().toISOString()};
 if(!saveCustom(dk,rec)||!lsSet(sessKey(dk),CUSTOM_SESSION_ID))return;
 sec=CUSTOM_SEC;_swapOpen[custAddId()]=true;renderDay();saveView();schedulePush()}
function cancelCustom(){const dk=workoutDayKey(),rec=loadCustom(dk);if(!rec||rec.ex.length)return;
 if(!clearCustom(dk))return;
 delete _swapOpen[custAddId()];delete _userExForm[custAddId()];sec=defaultSec(dayObj(day));renderDay();saveView();schedulePush()}
function toggleCustomKeep(){const dk=workoutDayKey();
 if(!setCustomMode(dk,pickedSession(dk)===CUSTOM_SESSION_ID?'add':'replace'))return;
 renderDay();schedulePush()}
/* The name only changes the day's title and note, so those two are updated in place (no re-render: unsaved note
   text in a card survives). */
function saveCustomName(){const dk=workoutDayKey(),rec=loadCustom(dk),el=$("custName"),er=$("custErr");if(!rec||!el)return;
 const v=String(el.value||'').trim().replace(/\s+/g,' '),r={...rec};if(v)r.name=v;else delete r.name;
 const why=validCustomSession(r);
 if(why){if(er)er.textContent=why[0].toUpperCase()+why.slice(1)+'.';return}
 if(er)er.textContent='';
 if(!saveCustom(dk,r))return;
 el.value=el.defaultValue=v;
 const D=dayObj(day);$("dfocus").textContent=D.focus;$("dnote").innerHTML="⚠️ "+D.note;schedulePush()}
function customAddHtml(){return addPickerHtml(custAddId(),'Add an exercise')}
/* ── Add picker (v146 custom workout; v147 any editable section of today) ───
   One picker on a pseudo card id per section, addPickId() = day + section + 'add' (custAddId() on the Custom tab):
   "Added last time" (v147, a programmed section), the search, "All exercises" and "+ New exercise". A pick or a new
   exercise lands in addCustomExercise (Custom tab) or addDayExercise. */
function addPickId(){return day+sec+'add'}
function addPickSec(id){const s=String(id||'').slice(day.length,-3);return String(id||'')===day+s+'add'&&(s===CUSTOM_SEC||EDIT_SECS.includes(s))?s:null}
function addPickerHtml(id,title){return `<div id="addpk-${id}">${addPickerInner(id,title)}</div>`}
function addPickerInner(id,title){const sk=addPickSec(id);
 if(!_swapOpen[id])return `<button type="button" class="efno" style="width:100%;margin-top:2px" onclick="toggleAddPicker('${id}')">＋ Add exercise</button>`;
 const prev=sk===CUSTOM_SEC?[]:lastAddsFor(sessionOfDay(workoutDayKey()),sk),taken=todaysNames();
 _swapOpts[id]={prev,same:[],list:[]};
 return `<div class="swbox" style="margin:2px 0 8px">
  <div class="exlogt">${escHtml(title)}</div>
  ${prev.length?`<div class="small" style="margin:2px 0 4px">Added last time:</div>${prev.map((n,i)=>swapOptBtn(id,'prev',i,taken)).join('')}`:''}
  <label class="vh" for="swq-${id}">Search all exercises</label><input id="swq-${id}" type="search" placeholder="Search all exercises" autocomplete="off" oninput="swapSearch('${id}')" class="inp" style="width:100%">
  <div style="display:flex;gap:6px;margin-top:6px;flex-wrap:wrap"><button type="button" class="efno" onclick="swapSearch('${id}',true)">All exercises</button><button type="button" class="efno" onclick="openUserExForm('${id}',null)">+ New exercise</button><button type="button" class="efno" onclick="toggleAddPicker('${id}')">Close</button></div>
  <div id="uxf-${id}">${_userExForm[id]?userExFormHtml(id):''}</div>
  <div id="swl-${id}"></div></div>`}
function addPickerTitle(id){const sk=addPickSec(id);return sk===CUSTOM_SEC?'Add an exercise':'Add an exercise to '+((SECTIONS.find(s=>s.k===sk)||{}).lbl||sk).replace(/^[^A-Za-z]+/,'')}
function toggleAddPicker(id){if(_swapOpen[id])delete _swapOpen[id];else _swapOpen[id]=true;delete _userExForm[id];
 const el=$("addpk-"+id);if(el)el.innerHTML=addPickerInner(id,addPickerTitle(id))}
/* #addBar, under the cards: "＋ Add exercise" on today's tab, in an editable section that has at least one card (v147). */
function renderAddBar(){const el=$("addBar");if(!el)return;
 if(day!==wdKeyOf(workoutDayKey())||!EDIT_SECS.includes(sec)||!(dayObj(day).secs[sec]||[]).length){el.innerHTML='';return}
 const id=addPickId();el.innerHTML=addPickerHtml(id,addPickerTitle(id))}
/* Append NAME (an exercise in the library, not already in today's workout) to today's custom workout. A stored
   custom order is extended with the new card at the end, so a reorder survives the add. */
function addCustomExercise(name){const dk=workoutDayKey(),rec=loadCustom(dk),id=custAddId();
 if(!rec||day!==wdKeyOf(dk)||!exLibrary().has(name)||todaysNames().has(name))return false;
 const r={...rec,ex:[...rec.ex,name]},why=validCustomSession(r);
 if(why){const el=$("swl-"+id);if(el)el.innerHTML=`<div class="small" role="alert" style="color:var(--or);padding:4px 2px">${escHtml(why[0].toUpperCase()+why.slice(1))}.</div>`;return false}
 const all=loadOrders(),k=customOrderKey(dk),o=all[k];
 if(!saveCustom(dk,r))return false;
 if(o&&Array.isArray(o.sig)&&o.sig.length===rec.ex.length&&isPermutation(o.order,o.sig.length)){all[k]={sig:[...o.sig,name],order:[...o.order,rec.ex.length]};lsSet(ORDER_KEY,JSON.stringify(all))}
 delete _userExForm[id];_swapOpen[id]=true;
 keepCardState(renderDay);schedulePush();return true}
function customRemovable(id){const e=exAt(id);
 return !!(e&&e._cust)&&day===wdKeyOf(workoutDayKey())&&!todaySets(id).length&&!loadExLog(id).length}
/* ✕: the cards after the removed one move up an index, so their checkmark, plate pick and live note keys move with
   them; the date's stored order is dropped (it indexed the old list). Sets are keyed by name: nothing to move. */
function removeCustomExercise(id){
 if(!customRemovable(id)){const el=$("setlist-"+id);if(el)el.innerHTML=`<div class="small" role="alert" style="color:var(--or);padding:4px 2px">Delete its sets and notes from today first — then it can be removed.</div>`+setListHtml(id);return false}
 const dk=workoutDayKey(),rec=loadCustom(dk),p=day+CUSTOM_SEC,i=+id.slice(p.length);
 if(!saveCustom(dk,{...rec,ex:rec.ex.filter((_,j)=>j!==i)}))return false;
 delete done[p+i];delete plateState[p+i];
 for(let j=i+1;j<rec.ex.length;j++){const a=p+j,b=p+(j-1);
  if(a in done){done[b]=done[a];delete done[a]}
  if(a in plateState){plateState[b]=plateState[a];delete plateState[a]}
  const nv=localStorage.getItem(exLogKey(a));if(nv!==null){lsSet(exLogKey(b),nv);localStorage.removeItem(exLogKey(a))}}
 saveDone();savePlates();
 const all=loadOrders(),k=customOrderKey(dk);if(k in all){delete all[k];lsSet(ORDER_KEY,JSON.stringify(all))}
 renderDay();schedulePush();return true}
/* ── Day edits UI (v147; storage + resolution in app/schedule.js) ─────────
   "＋ Add exercise" under the cards of an editable section (#addBar) appends an exercise for today; ✕ on a card's header
   removes it for today in one tap, leaving a slim "removed for today · ↩ undo" row (no confirm: the undo is the
   safety). Ids never shift: the removed entry stays in the list, an added one is appended. */
/* The session a date trained (its pick or weekday default), else its weekday — what "the same session" means. */
function sessionOfDay(dk){return effectiveSession(dk)||wdKeyOf(dk)}
/* "Added last time": the exercises added to section SK on the latest earlier date of the same session, when they are
   still in the library (and not hidden). */
function lastAddsFor(sess,sk){const p=dayEditKey(''),today=workoutDayKey(),keys=[];
 for(const k of keysWithPrefix(p))if(k.slice(p.length)<today)keys.push(k.slice(p.length));
 keys.sort().reverse();const lib=exLibrary();
 for(const dk of keys){if(sessionOfDay(dk)!==sess)continue;const rec=loadDayEdit(dk);
  const names=rec?rec.add.filter(a=>a.sec===sk).map(a=>a.n):[];
  if(names.length)return names.filter(n=>lib.has(n)&&!lib.get(n).hidden)}
 return []}
function canRemove(e){return day===wdKeyOf(workoutDayKey())&&EDIT_SECS.includes(sec)&&!!e&&!e._rm&&!e._cust}
/* v179: one re-render that keeps what the person is in the middle of. Before, a swap or day edit from the inbox re-rendered
   the day (open cards closed, typed text gone) and a set sent from the PC never reached an open card; only notes were
   kept, and only by three of the local callers. keepCardState(render) captures, for the section shown: which cards are
   open, and every text field whose value differs from what its HTML put there (typed, not prefilled); runs RENDER; and
   puts both back into the same ids. A set-entry field on a card whose exercise changed (data-n, written at render) is
   not restored: a weight typed for the old lift must not be logged against the new one. Its note is (text is never
   lost). Focus goes back to the field that had it. */
const KEEP_SKIP_TYPES=new Set(['checkbox','radio','button','submit','reset','hidden','file','range','color']);
function cardIdsShown(){return (dayObj(day).secs[sec]||[]).map((_,i)=>day+sec+i)}
function captureCardState(){
 const cards={},typed=[],c=$("content"),a=document.activeElement;
 cardIdsShown().forEach(id=>{const el=$("ex-"+id);if(el)cards[id]={open:el.classList.contains('open'),n:el.dataset?el.dataset.n:undefined}});
 Array.from(c?c.querySelectorAll('textarea[id],input[id]'):[]).forEach(f=>{
  const area=String(f.tagName).toUpperCase()==='TEXTAREA';
  if(!area&&KEEP_SKIP_TYPES.has(String(f.type||'text').toLowerCase()))return;
  if(String(f.value)===String(f.defaultValue==null?'':f.defaultValue))return;
  const card=f.closest?f.closest('.ex'):null;
  typed.push({id:f.id,v:f.value,area,card:card&&card.id?card.id.slice(3):null})});
 return {cards,typed,focus:a&&a.id?a.id:null}}
function restoreCardState(s){let reopened=false;
 for(const id in s.cards){const el=$("ex-"+id);if(!el)continue;
  if(s.cards[id].open&&!el.classList.contains('open')){el.classList.add('open');reopened=true}}
 s.typed.forEach(t=>{const was=t.card&&s.cards[t.card],el=$(t.id);if(!el)return;
  const card=t.card?$("ex-"+t.card):null,now=card&&card.dataset?card.dataset.n:undefined;
  if(was&&!t.area&&now!==was.n)return; // the slot holds another exercise now
  el.value=t.v});
 if(s.focus){const f=$(s.focus);if(f&&f.focus)f.focus()}
 if(reopened)startDiaLoop()}
function keepCardState(render){const s=captureCardState();render();restoreCardState(s)}
/* v179: a set added or changed from the inbox shows on the open cards (their set lists only; the cards stay as they are). */
function refreshSetLists(){keepCardState(()=>cardIdsShown().forEach(renderSetList))}
function dayEditSay(id,msg){const el=$(id);if(el)el.innerHTML=`<div class="small" role="alert" style="color:var(--or);padding:4px 2px">${escHtml(msg)}</div>`;return false}
/* Append NAME to section SK today (an exercise in the library, not already in today's workout — a removed card counts,
   it comes back with ↩ undo). A per-date order of the section is extended with the new card at the end. */
function addDayExercise(name,sk){sk=sk||sec;const dk=workoutDayKey(),id=day+sk+'add';
 if(day!==wdKeyOf(dk)||!EDIT_SECS.includes(sk)||!exLibrary().has(name))return false;
 if(todaysNames().has(name))return dayEditSay("swl-"+id,'"'+name+'" is already in today\'s workout.');
 if(swappedOutNames(dayObj(day)).has(name))return dayEditSay("swl-"+id,'"'+name+'" was swapped out today: ↩ undo that swap to bring it back.');
 const rec=loadDayEdit(dk)||{v:1,add:[],rm:[]};
 if(rec.add.length>=DAY_EDIT_MAX_ADD)return dayEditSay("swl-"+id,'Today already has '+DAY_EDIT_MAX_ADD+' added exercises, the most one day can hold.');
 const r={...rec,add:[...rec.add,{sec:sk,n:name,at:new Date().toISOString()}]},why=validDayEdit(r);
 if(why)return dayEditSay("swl-"+id,why[0].toUpperCase()+why.slice(1)+'.');
 const n0=(dayObj(day).secs[sk]||[]).length,all=loadOrders(),k=dateOrderKey(dk,sk),o=all[k];
 if(!saveDayEdit(dk,r))return false;
 if(o&&Array.isArray(o.sig)&&o.sig.length===n0&&isPermutation(o.order,n0)){all[k]={sig:[...o.sig,name],order:[...o.order,n0]};lsSet(ORDER_KEY,JSON.stringify(all))}
 delete _userExForm[id];delete _swapOpen[id];
 keepCardState(renderDay);writeWorkoutCtx();schedulePush();return true}
/* ✕ on a card: removed for today. The one exception is the mis-tap case: the LAST card added to the section, with no
   set, note or checkmark yet, is simply un-added (the add is dropped, no row is left). */
function removeExercise(id){const dk=workoutDayKey(),e=exAt(id);
 if(!e||!canRemove(e))return false;
 const D=dayObj(day),list=D.secs[sec],i=cardIdx(id),rec=loadDayEdit(dk)||{v:1,add:[],rm:[]};
 const ai=e._add&&i===list.length-1&&!todaySets(id).length&&!loadExLog(id).length&&!done[id]?rec.add.map(a=>a.sec===sec&&a.n===e.n).lastIndexOf(true):-1;
 if(ai>=0){
  if(!saveDayEdit(dk,{...rec,add:rec.add.filter((_,j)=>j!==ai)}))return false;
  const all=loadOrders(),k=dateOrderKey(dk,sec),o=all[k];
  if(o&&Array.isArray(o.sig)&&o.sig.length===list.length&&isPermutation(o.order,list.length)){const ord=o.order.filter(v=>v!==i);
   if(ord.every((v,j)=>v===j))delete all[k];else all[k]={sig:o.sig.slice(0,-1),order:ord};lsSet(ORDER_KEY,JSON.stringify(all))}
  delete done[id];delete plateState[id];saveDone();savePlates();
  keepCardState(renderDay)}
 else{
  const r={...rec,rm:[...rec.rm,{slot:swapSlot(id),n:e.n,sess:D._sess||D.sess||null,at:new Date().toISOString()}]},why=validDayEdit(r);
  if(why)return dayEditSay("setlist-"+id,why[0].toUpperCase()+why.slice(1)+'.');
  if(!saveDayEdit(dk,r))return false;
  delete _swapOpen[id];rerenderCard(id);renderSegRow()}
 writeWorkoutCtx();schedulePush();return true}
function undoRemove(id){const dk=workoutDayKey(),rec=loadDayEdit(dk),slot=swapSlot(id);if(!rec||day!==wdKeyOf(dk))return false;
 const r={...rec,rm:rec.rm.filter(x=>x.slot!==slot)};if(r.rm.length===rec.rm.length)return false;
 if(!saveDayEdit(dk,r))return false;
 rerenderCard(id);renderSegRow();writeWorkoutCtx();schedulePush();return true}
/* The slim row a removed card leaves: the struck name, how many of today's sets stay in history, ↩ undo. No body. */
function removedRowHtml(e,id){const n=todaySets(id).length;
 return `<div class="ex rmd" id="ex-${id}">
 <div class="exh">
  <div class="exn"><div class="n"><s>${e.n}</s></div><div class="r">removed for today${n?' · '+n+' set'+(n==1?' stays':'s stay')+' in history':''}</div></div>
  ${_reorderOn[day+sec]?moveBtnsHtml(id,e.n):''}<button type="button" class="efno" aria-label="Undo removing ${escAttr(e.n)}" onclick="event.stopPropagation();undoRemove('${id}')">↩ undo</button>
 </div></div>`}
/* Sets logged in this slot today under another name (before a swap, or before an undo) stay visible. */
function alsoInSlotHtml(id){const e=exAt(id);if(!e)return '';const slot=swapSlot(id),today=workoutDayKey(),cur=e.n;
 const names=new Set();loadSwaps(today).forEach(x=>{if(x.slot===slot){names.add(x.from);names.add(x.to)}});names.delete(cur);
 const sets=loadWorkoutLog().filter(s=>s&&s.date===today&&s.day===day&&s.exercise!==cur&&(names.has(s.exercise)||s.slot===slot));
 return sets.length?`<div class="small" style="color:var(--mu);padding:2px 2px 4px">also in this slot today: ${sets.map(s=>escHtml(s.exercise)+' '+fmtSetShort(s)).join(', ')}</div>`:''}
/* v176: the ONE check of a set record, used by addSet (the card), the inbox's workout handler and mirrored by inbox.py
   (_v_workout): the exercise has a load type (the program's LD_BY_NAME or a custom exercise: the library), a real date,
   day = that date's weekday, sets = 1 (one row per set: a writer with N sets sends N rows), whole reps >= 1 — or, for a
   timed set, whole seconds >= 1 and no reps — a weight that is null or within its load type's bounds (wMax; signed for
   an optionalLoad type), ld = the exercise's load type, and unit = that type's unit whenever there is a weight.
   -> the problems, as short reasons ([] = fine). Old rows are never re-checked: they are history (migrateSetLoadFields
   fills what can be filled). */
function validSetInput(r){const p=[],whole=n=>Number.isInteger(n)&&n>=1;
 const t=typeof r.exercise=='string'?ldOf(r.exercise):null,c=t?LOAD_TYPES[t]:null;
 if(!c)p.push((typeof r.exercise=='string'&&r.exercise?'"'+r.exercise+'"':'the exercise')+' is not in the exercise library');
 if(!isRealDay(r.date))p.push('the date is not a real day');else if(r.day!==wdKeyOf(r.date))p.push('day must be '+wdKeyOf(r.date)+' (the weekday of '+r.date+')');
 if(r.sets!==1)p.push('one row per set (sets must be 1)');
 if(r.sec!=null){if(!whole(r.sec))p.push('seconds must be a whole number of at least 1');if(r.reps!=null)p.push('a timed set has no reps')}
 else if(!whole(r.reps))p.push('reps must be a whole number of at least 1');
 if(r.weight!=null){
  if(!(typeof r.weight=='number'&&isFinite(r.weight)))p.push('the weight is not a number');
  else if(c){const lo=c.optionalLoad?-c.wMax:0,u=c.unit||'lb';
   if(r.weight<lo||r.weight>c.wMax)p.push(r.weight+' '+u+' is outside '+lo+'–'+c.wMax+' '+u+' for a '+(c.lbl||c.pick).toLowerCase()+' set');
   if(r.unit!==u)p.push('unit must be '+u)}}
 if(c&&r.ld!==t)p.push('ld must be '+t+' (the exercise\'s load type)');
 return p}
/* v176: the inbox's workout entry -> {rec, problems}. The record is built the way addSet builds one: day, ld and unit are
   derived (from the date and the exercise) when the entry leaves them out, and must agree when it gives them. */
function validWorkoutEntry(e){
 const t=typeof e.exercise=='string'?ldOf(e.exercise):null,c=t?LOAD_TYPES[t]:null,timed=e.sec!=null;
 const rec={id:e.id,date:e.date,day:e.day!=null?e.day:(isRealDay(e.date)?wdKeyOf(e.date):''),exercise:e.exercise,
  weight:e.weight===undefined?null:e.weight,sets:e.sets===undefined?1:e.sets,reps:e.reps===undefined?null:e.reps,
  ...(timed?{sec:e.sec}:{}),...(e.ld!==undefined?{ld:e.ld}:t?{ld:t}:{})};
 if(e.unit!==undefined)rec.unit=e.unit;else if(rec.weight!=null&&c)rec.unit=c.unit||'lb';
 return {rec,problems:validSetInput(rec),unknown:!c}}
/* v176: one-time, logged fill of ld / unit on rows logged before every row carried them (the card has stamped both
   since v135; old inbox sets did not). A row whose exercise is not in the library is REPORTED, never changed (its name
   is repaired with an exercise-update rename, v177). The outcome is kept in dj-migrations (pushed: the PC sees it). */
const MIGRATIONS_KEY='dj-migrations';
function migrateSetLoadFields(){const done=readObj(MIGRATIONS_KEY),k='v176-set-load-fields';
 if(done[k]||isQuarantined(MIGRATIONS_KEY))return null;
 const log=loadWorkoutLog();if(isQuarantined('dj-workout-log'))return null;
 const out={at:new Date().toISOString(),ld:0,unit:0,unknown:{}};
 log.forEach(e=>{if(!e||typeof e!='object')return;const t=ldOf(e.exercise);
  if(!t){out.unknown[e.exercise]=(out.unknown[e.exercise]||0)+1;return} // reported, never changed
  if(!e.ld){e.ld=t;out.ld++}
  if(e.weight!=null&&!e.unit){e.unit=LOAD_TYPES[e.ld]&&LOAD_TYPES[e.ld].unit||'lb';out.unit++}});
 if((out.ld||out.unit)&&!lsSet('dj-workout-log',JSON.stringify(log)))return null; // not saved: tried again next launch
 done[k]=out;if(!lsSet(MIGRATIONS_KEY,JSON.stringify(done)))return null;
 console.info('migration '+k+': filled ld on '+out.ld+' and unit on '+out.unit+' rows; left '+Object.values(out.unknown).reduce((a,b)=>a+b,0)+' rows under names not in the library: '+JSON.stringify(out.unknown));
 return out}
function addSet(id){
 const rEl=$("setr-"+id);if(!rEl)return;
 /* A set is stamped with today's date, so it only belongs on today's tab: on another tab it would file
    under the wrong weekday. Training another day's session today is what the session chips are for. */
 const wd=wdKeyOf(workoutDayKey());
 if(day!==wd){const el=$("setlist-"+id);if(el)el.innerHTML=`<div class="small" role="alert" style="color:var(--or);padding:4px 2px">Log sets on today's tab (${(DAYS.find(d=>d.k===wd)||{}).l||wd}) — pick this session there if you're training it today.</div>`;return}
 const raw=String(rEl.value).trim();if(!raw){rEl.focus();return}
 const n=/^\d+$/.test(raw)?Number(raw):NaN; // reps, or seconds for a timed hold (or a warm-up hold, v152); v176: a fraction or text is refused by validSetInput, never truncated
 const name=exName(id);if(!name)return;
 const t=ldOf(name),c=t?LOAD_TYPES[t]:null,wu=wuOn(id),bySec=wuEffort(id,name)==='sec'; // seconds: a timed hold, or a warm-up hold (v152)
 const wEl=$("setw-"+id);
 let weight=null,plates=null;
 if(!wEl&&c&&c.plates){ // plate picker is active (no typed input present)
  weight=plateTotal(id,name);
  plates={base:baseFor(name),side:plateSide(id).slice()};
 } else if(wEl&&c&&c.plates&&wEl.value.trim()===''){wEl.focus();return} // typed total (v135): a plate lift needs its weight
 else if(wEl&&c&&c.optionalLoad){ // v162: a magnitude in the box, the sign from the mode
  weight=signedLoad(wEl.value,bwModeOf(id));
  if(Number.isNaN(weight)){wEl.focus();return}
 }
 else if(wEl){
  weight=wEl.value.trim()!==''?parseFloat(wEl.value):null;
 }
 const entry={id:'w-'+Date.now()+'-'+Math.random().toString(36).slice(2,8),date:workoutDayKey(),day,exercise:name,weight,sets:1,reps:bySec?null:n};
 const ex=exAt(id);if(ex&&ex._swapFor){entry.slot=id.slice(day.length);entry.swapFor=ex._swapFor} // v137: a set logged in a swapped slot says what it replaced
 if(bySec)entry.sec=n;
 if(wu)entry.wu=true; // v152: logged and shown, never a working set (isWorkSet)
 if(t)entry.ld=t;
 if(weight!=null)entry.unit=(c&&c.unit)||'lb';
 if(plates)entry.plates=plates;
 const bad=validSetInput(entry);
 if(bad.length){const el=$("setlist-"+id);if(el)el.innerHTML=`<div class="small" role="alert" style="color:var(--or);padding:4px 2px">Not logged: ${escHtml(bad.join(' · '))}.</div>`+setListHtml(id);rEl.focus&&rEl.focus();return} // v176: the reps stay typed
 const log=loadWorkoutLog();log.push(entry);
 if(!lsSet('dj-workout-log',JSON.stringify(log))){renderSetList(id);return} // v174: not saved (full, or the log is unreadable and kept): the reps stay typed
 writeWorkoutCtx({setAt:new Date().toISOString()}); // v144: what the PC's workout summary reads
 rEl.value=""; // reps/seconds clear; weight/plate stack stay — next set is usually the same or nearby
 if(wu)resetWarmup(id); // v152: the toggle goes back to a working set after each warm-up (the next set is usually work)
 renderSetList(id);schedulePush()}
function todaySets(id){
 const name=exName(id);if(!name)return[];
 return loadWorkoutLog().map((e,i)=>({e,i})).filter(x=>x.e.exercise===name&&x.e.date===workoutDayKey())}
/* Most-recent PRIOR session for an exercise (strictly before today), so the card can show
   "last: W×R" next to the 🎯 target — tells you whether to push or hold. Date strings are
   zero-padded YYYY-MM-DD, so string compare == chronological (same assumption as the history sort). */
function lastSessionSets(id){ // the working sets only (v152): a session with nothing but a warm-up is not the last session
 const name=exName(id);if(!name)return[];
 const today=workoutDayKey();
 const prior=loadWorkoutLog().filter(e=>isWorkSet(e)&&e.exercise===name&&e.date<today);
 if(!prior.length)return[];
 const d=prior.reduce((m,e)=>e.date>m?e.date:m,prior[0].date); // latest prior date
 return prior.filter(e=>e.date===d);
}
function lastLine(id){
 const sets=lastSessionSets(id);if(!sets.length)return'';
 const withW=sets.filter(s=>s.weight!=null);
 // top working set: max weight, tie-break max reps; all-bodyweight → max reps
 const top=(withW.length?withW:sets).reduce((b,s)=>((s.weight||0)>(b.weight||0)||((s.weight||0)===(b.weight||0)&&effVal(s)>effVal(b)))?s:b);
 return `<div class="r" style="color:var(--mu);font-weight:600;margin-top:1px">last: ${fmtSetShort({...top,drops:undefined})}</div>`; // the working set only: its drops are in the history
}
function setListHtml(id){let k=0; // v152: only working sets are numbered; a warm-up reads "Warm-up"
 return alsoInSlotHtml(id)+todaySets(id).map(x=>{const e=x.e,eid=e.id||'',lbl=isWorkSet(e)?'Set '+(++k):'Warm-up';
  return `<div class="logentry${isWorkSet(e)?'':' wuset'}" style="padding:6px 10px"><div style="flex:1" class="small"><b class="setlbl">${lbl}:</b> ${fmtSetWeight(e)}${fmtEffort(e)}${isWorkSet(e)?'':' <span class="wunc">· not counted</span>'}${plateSub(e)}${dropLinesHtml(id,e)}${_dropForm[eid]?dropFormHtml(id,e):''}</div>${canDrop(e)?`<button class="del" aria-label="Add a drop set" onclick="openDrop('${id}','${eid}')">↘</button>`:''}<button class="del" aria-label="Delete set" onclick="delSet('${id}','${eid}')">×</button></div>`}).join("")}
/* ── Drop sets (v136) ──────────────────────────────────────────────────────
   A drop is a lighter run straight after a working set, stored on that set as drops:[{weight,reps}]. Its
   unit and load type are the parent's. Only the parent is ever read for the top set, the "last" line and
   the target, so a 42.5 × 6 drop never looks like a failed working set. A timed set has no drops, nor
   does a warm-up (v152). */
function canDrop(e){return !!(e&&e.id&&e.sec==null&&isWorkSet(e))}
/* The one validator for a drop list, shared by the card and the inbox: a non-empty array of {weight, reps}
   with a finite (or null) weight and a whole number of reps ≥ 1. Returns the clean list, or null. */
function validDrops(d){
 if(!Array.isArray(d)||!d.length)return null;
 const out=[];
 for(const x of d){
  if(!x||typeof x!='object')return null;
  const w=x.weight===null||x.weight===undefined?null:x.weight;
  if(w!==null&&!(typeof w=='number'&&isFinite(w)))return null;
  if(!(Number.isInteger(x.reps)&&x.reps>=1))return null;
  out.push({weight:w,reps:x.reps})}
 return out}
function fmtDrop(e,d){return fmtSetWeight({weight:d.weight,unit:e.unit,ld:e.ld})+d.reps+' reps'}
function dropLinesHtml(id,e){return (e.drops||[]).map((d,i)=>`<div class="dropline"><span style="flex:1"><span class="droptag">↘ Drop</span> ${fmtDrop(e,d)}</span><button class="del" aria-label="Delete drop" onclick="delDrop('${id}','${e.id}',${i})">×</button></div>`).join('')}
const _dropForm={}; // set id -> true while its drop form is open
/* v162: on a bodyweight set the drop's weight is a magnitude too, with the same two-state mode; it starts at the
   parent set's sign (an assisted set's drop is usually more assist). */
const _dropMode={}; // set id -> 'add' | 'assist' while its drop form is open
function dropModeOf(e){return _dropMode[e.id]||(e.weight!=null&&e.weight<0?'assist':'add')}
function dropFormHtml(id,e){const eid=e.id,last=(e.drops||[]).slice(-1)[0],bw=!!(LOAD_TYPES[e.ld]||{}).optionalLoad,m=bw?dropModeOf(e):null;
 const lw=last&&last.weight!=null?(bw?Math.abs(last.weight):last.weight):'';
 return `<form class="ef ef-inline" onsubmit="event.preventDefault();addDrop('${id}','${eid}')" style="margin-top:5px">
  <label class="efl" for="dw-${eid}">Drop set — ${bw?(m==='assist'?'assist':'added load')+' × reps':'weight × reps'}</label>
  ${bw?`<div class="bwmode" role="group" aria-label="Drop set load" style="margin-bottom:4px">${bwModeBtns(eid,m,k=>`dropMode('${id}','${eid}'${k==='assist'?',1':''})`)}</div>`:''}<div style="display:flex;gap:5px;align-items:center"><input id="dw-${eid}" type="text" inputmode="decimal" placeholder="${bw?BW_MODES[m].ph:(LOAD_TYPES[e.ld]||{}).perHand?'lb/hand':'lb'}" value="${lw}" autocomplete="off"><span>×</span><input id="dr-${eid}" type="text" inputmode="numeric" placeholder="reps" autocomplete="off">
  <button type="submit" class="efok">Add</button><button type="button" class="efno" onclick="closeDrop('${id}','${eid}')">Cancel</button></div>
  <div class="eferr" id="dw-err-${eid}" role="alert"></div></form>`}
function openDrop(id,eid){_dropForm[eid]=true;renderSetList(id);const el=$("dw-"+eid);if(el&&el.focus)el.focus()}
function closeDrop(id,eid){delete _dropForm[eid];delete _dropMode[eid];renderSetList(id)}
function dropMode(id,eid,assist){const w=$("dw-"+eid),keep=w?w.value:'';_dropMode[eid]=assist?'assist':'add';renderSetList(id);const n=$("dw-"+eid);if(n){n.value=keep;if(n.focus)n.focus()}}
function addDrop(id,eid){
 const log=loadWorkoutLog(),e=log.find(x=>x&&x.id===eid),wEl=$("dw-"+eid),rEl=$("dr-"+eid),er=$("dw-err-"+eid);
 if(!e||!wEl||!rEl)return closeDrop(id,eid);
 const say=m=>{if(er)er.textContent=m};
 if(!canDrop(e))return say(isWorkSet(e)?'A timed set has no drop sets.':'A warm-up set has no drop sets.');
 const bw=!!(LOAD_TYPES[e.ld]||{}).optionalLoad,raw=wEl.value.trim();
 const mag=raw===''&&e.weight==null?null:parseNumIn(raw,0,BASE_MAX); // v162: always a magnitude; a bodyweight set's sign is the mode
 if(mag==null&&!(raw===''&&e.weight==null))return say(`"${raw}" isn't a weight from 0 to ${BASE_MAX} lb.`);
 const w=mag==null?null:bw?signedLoad(mag,dropModeOf(e)):mag;
 const r=parseNumIn(rEl.value,1,1000);
 if(r==null||!Number.isInteger(r))return say(`"${rEl.value.trim()}" isn't a whole number of reps.`);
 e.drops=[...(e.drops||[]),{weight:w,reps:r}];
 if(!lsSet('dj-workout-log',JSON.stringify(log)))return;
 delete _dropForm[eid];delete _dropMode[eid];renderSetList(id);schedulePush()}
function delDrop(id,eid,i){
 const log=loadWorkoutLog(),e=log.find(x=>x&&x.id===eid);if(!e||!Array.isArray(e.drops)||!e.drops[i])return;
 e.drops.splice(i,1);if(!e.drops.length)delete e.drops;
 lsSet('dj-workout-log',JSON.stringify(log));renderSetList(id);schedulePush()}
function renderSetList(id){const el=$("setlist-"+id);if(el)el.innerHTML=setListHtml(id)}
function delSet(id,entryId){ // delete by entry id, not index — a stale index from another open card would splice the wrong set
 const log=loadWorkoutLog();const i=log.findIndex(e=>e&&e.id===entryId);
 if(i<0)return;
 log.splice(i,1);
 lsSet('dj-workout-log',JSON.stringify(log));
 writeWorkoutCtx();
 renderSetList(id);schedulePush()}
function renderWorkoutStats(){
 const el=$("workoutStats");if(!el)return;
 const log=loadWorkoutLog();
 const notes=correctionNotes();
 const warn=notes.length?`<div class="callout warn"><div class="callout-h">⚠ Check units on these</div>${notes.map(n=>`<div class="callout-i"><b>${escHtml(n.exercise)}</b> <span>${n.date}</span> — ${escHtml(n.note)}</div>`).join("")}</div>`:"";
 el.innerHTML=warn+`<span>${log.length?setCountText(log):"No sets logged yet — open an exercise and log your sets."}</span>`;renderWorkoutHistory()}
/* v152: "12 sets logged", with warm-ups named apart ("12 sets + 2 warm-ups logged") — never counted as sets. */
function setCountText(list,tail){const n=list.filter(isWorkSet).length,u=list.length-n;
 return n+' set'+(n==1?'':'s')+(u?' + '+u+' warm-up'+(u==1?'':'s'):'')+(tail==null?' logged':tail)}
/* Workout history — every logged day, newest first, collapsible; sets grouped by exercise.
   Rendered from the same dj-workout-log the plan cards and CSV export read. */
/* A set's effort: seconds for a timed hold (`sec`), reps otherwise. A warm-up's short form starts "warm-up" (v152). */
function effVal(s){return s.sec!=null?s.sec:(s.reps||0)}
function fmtEffort(s){return s.sec!=null?s.sec+' s':(s.reps??'?')+' reps'}
function fmtSetShort(s){return (isWorkSet(s)?'':'warm-up ')+fmtSetShortW(s)}
function fmtSetShortW(s){
 const eff=s.sec!=null?s.sec+'s':null;
 if(s.weight==null)return (eff||(s.reps??'?')+'r')+fmtDropsShort(s);
 const u=s.unit||'lb',c=LOAD_TYPES[s.ld]||{};
 let w;
 if(u=='in')w=s.weight+'″';
 else if(c.perHand)w=s.weight+'/hand';
 else if(c.optionalLoad)w=s.weight<0?(-s.weight)+'lb asst':'+'+s.weight+'lb'; // negative = assistance
 else w=s.weight+'lb';
 return w+'×'+(eff||(s.reps??'?'))+fmtDropsShort(s);
}
/* v136: a set's drops after it, " ↘42.5×6 ↘35×4" (unit from the parent; a bodyweight drop is its reps). */
function fmtDropsShort(s){return (s.drops||[]).map(d=>' ↘'+(d.weight==null?d.reps+'r':d.weight+'×'+d.reps)).join('')}
function dropsCell(s){return (s.drops||[]).map(d=>(d.weight==null?'':d.weight+'×')+d.reps).join(' + ')}
/* v152: the CSV / Sheet "Kind" cell — apps-script.gs writes the same words. */
function setKind(s){return isWorkSet(s)?'work':'warm-up'}
/* v184: history days stay as the person left them. Each day's <details> reports its toggle (histToggled) and every
   re-render (a sync, a set, an edit, the day roll) opens the days in HIST_OPEN[kind]. Before, Workout History closed
   every day on each re-render and Meal History kept only the one day a re-date had opened. */
const HIST_OPEN={workout:new Set(),meal:new Set()};
function histOpenAttrs(kind,d){return (HIST_OPEN[kind].has(d)?' open':'')+` data-d="${escAttr(d)}" ontoggle="histToggled('${kind}',this)"`}
function histToggled(kind,el){const d=el.dataset.d;if(el.open)HIST_OPEN[kind].add(d);else HIST_OPEN[kind].delete(d)}
function renderWorkoutHistory(){
 const el=$("workoutHistory");if(!el)return;
 const log=loadWorkoutLog();
 if(!log.length){el.innerHTML='';return}
 const byDate={};
 for(const e of log)(byDate[e.date]=byDate[e.date]||[]).push(e);
 const dates=Object.keys(byDate).sort((a,b)=>b.localeCompare(a));
 el.innerHTML=dates.map(d=>{
  const sets=byDate[d],byEx={},order=[];
  for(const s of sets){if(!(s.exercise in byEx)){byEx[s.exercise]=[];order.push(s.exercise)}byEx[s.exercise].push(s)}
  const dayLabel=sets[0].day?sets[0].day.toUpperCase():'';
  const cu=loadCustom(d),cuLabel=cu?' · '+escHtml(cu.name||'Custom workout'):''; // v146: that date's custom workout, by name
  const body=order.map(ex=>`<div class="small" style="padding:4px 0;border-top:1px solid var(--bd)"><b style="color:var(--tx)">${escHtml(ex)}</b> <span style="color:var(--mu)">${byEx[ex].map(fmtSetShort).join(', ')}</span></div>`).join('');
  return `<details${histOpenAttrs('workout',d)} style="margin-bottom:8px;border:1px solid var(--bd);border-radius:10px;padding:9px 11px;background:var(--card2)"><summary style="cursor:pointer;font-weight:700;font-size:13.5px;display:flex;justify-content:space-between;gap:8px;list-style:none"><span>${fmtHistDate(d)} <span style="color:var(--mu);font-weight:600;font-size:11px">${dayLabel} ${d}${cuLabel}</span></span><span style="color:var(--cy);font-weight:800;font-size:12px;white-space:nowrap">${setCountText(sets,'')}</span></summary><div style="margin-top:6px">${body}</div></details>`;
 }).join('');
}
/* ── Load-type aware set-logging form ──────────────────────────────────────
   logInputHtml renders the right input for the exercise's load type. Plate types
   get the picker (no typed weight box — addSet reads the plate stack); box/db/
   stack/held get a labelled number; bodyweight is reps-only with an optional
   "+ add load". A plate type shows the picker or a typed total box, by the
   exercise's entry mode (loadModeFor, v135): "⌨ type total" / "⊞ use plates"
   switch it, and the choice sticks. Handlers take only `id` and resolve the
   exercise via exName(id), so nothing breaks under the Monday rotation. */
function rnd1(n){return Math.round(n*10)/10}
function repsAndSet(id){const ph=isTimed(exName(id)||'')?'seconds':'reps';return `<label class="vh" for="setr-${id}">${ph[0].toUpperCase()+ph.slice(1)}</label><input id="setr-${id}" type="number" inputmode="numeric" placeholder="${ph}" class="inp grow"><button class="btn pri" onclick="addSet('${id}')">+ Set</button>`}
function numRow(id,ph,step){return `<div style="display:flex;gap:6px;margin-bottom:7px"><label class="vh" for="setw-${id}">${ph}</label><input id="setw-${id}" type="number" inputmode="decimal" step="${step||'0.5'}" placeholder="${ph}" class="inp grow">${repsAndSet(id)}</div>`}
/* Bodyweight lifts carry ONE signed load axis: positive = weight added, NEGATIVE = machine/band
   ASSISTANCE. That keeps pull-up progression a single continuous number (−40 → −25 → 0 → +10)
   instead of two competing fields, so lastLine()'s "max weight" top-set pick and any trend read
   already order correctly (less assist beats more assist). Nothing to migrate: existing entries
   are positive or null.
   v162: assist is a MODE, not a typed minus. A number input drops a lone "-" and the iOS decimal keypad has no minus
   key, so the stored sign used to depend on a keystroke the phone cannot make. The two buttons under the reps box
   are a two-state control ("+ add load" / "− assist"); the box takes a magnitude (min 0) whose label and placeholder
   follow the mode, and signedLoad applies the sign. Storage is unchanged: one signed number, negative = assist. */
const BW_MODES={add:{sign:1,lbl:'Added load (lb)',ph:'added load (lb)'},assist:{sign:-1,lbl:'Assist (lb)',ph:'assist (lb)'}};
const _bwMode={}; // card id -> 'add' | 'assist' once a mode is picked (kept across re-renders this session)
function bwModeOf(id){return _bwMode[id]==='assist'?'assist':'add'}
/* A magnitude box + its mode -> the signed load; '' -> null (plain bodyweight); anything else (a negative, text) -> NaN. */
function signedLoad(raw,mode){const s=String(raw==null?'':raw).trim();if(s==='')return null;const v=Number(s);
 if(!(isFinite(v)&&v>=0))return NaN;return v===0?0:v*BW_MODES[mode==='assist'?'assist':'add'].sign}
/* The two mode buttons (key = the card id, or the set id in a drop form); call(k) = the onclick for mode k. */
function bwModeBtns(key,m,call){return ['add','assist'].map(k=>`<button type="button" class="bwm${m===k?' on':''}" id="bwm-${k}-${key}" aria-pressed="${m===k}" onclick="${call(k)}">${k==='assist'?'− assist':'+ add load'}</button>`).join('')}
function bwRow(id){const m=_bwMode[id],M=BW_MODES[m||'add'];return `<div style="display:flex;gap:6px;margin-bottom:5px"><label class="vh" for="setw-${id}" id="setwl-${id}">${M.lbl}</label><input id="setw-${id}" type="number" inputmode="decimal" min="0" step="0.5" placeholder="${M.ph}" class="inp grow"${m?'':' style="display:none"'}>${repsAndSet(id)}</div><div id="addload-${id}" class="bwmode" role="group" aria-label="Bodyweight load" style="margin-bottom:7px">${bwModeBtns(id,m,k=>`showLoad('${id}'${k==='assist'?',1':''})`)}</div>`}
function paintBwMode(id,m){const M=BW_MODES[m],w=$("setw-"+id),l=$("setwl-"+id);
 if(w){w.style.display='';w.placeholder=M.ph;if(w.setAttribute)w.setAttribute('aria-label',M.lbl)}if(l)l.textContent=M.lbl;
 ['add','assist'].forEach(k=>{const b=$("bwm-"+k+"-"+id);if(b){b.classList.toggle('on',k===m);if(b.setAttribute)b.setAttribute('aria-pressed',String(k===m))}})}
function showLoad(id,assist){const m=assist?'assist':'add';_bwMode[id]=m;paintBwMode(id,m);const w=$("setw-"+id);if(w&&w.focus)w.focus()}
function logInputHtml(id,name){return loadInputHtml(id,name)+warmupRowHtml(id,name)}
function loadInputHtml(id,name){
 const t=ldOf(name),c=t?LOAD_TYPES[t]:null;
 if(c&&c.plates)return `<div id="loginp-${id}">${loadModeFor(name)==='total'?totalBlock(id,name):plateBlock(id,name)}</div>`;
 if(c&&c.unit=='in')return `<div id="loginp-${id}">${numRow(id,c.ph,'1')}</div>`;
 if(c&&c.ph)return `<div id="loginp-${id}">${numRow(id,c.ph)}</div>`;
 if(c&&c.optionalLoad)return `<div id="loginp-${id}">${bwRow(id)}</div>`;
 return `<div id="loginp-${id}">${numRow(id,'weight (lb)')}</div>`;
}
/* v152: the "Warm-up" toggle under the load input (outside #loginp, so ⌨/⊞ switching keeps it). On, the next set is
   logged with wu:true; on a reps exercise a select picks reps or seconds (a static hold before the working sets).
   A timed hold's warm-up is always seconds. The toggle goes back off after each warm-up is logged. */
function warmupRowHtml(id,name){const timed=isTimed(name);
 return `<div class="wurow" id="wurow-${id}"><label class="wul" for="setwu-${id}"><input type="checkbox" id="setwu-${id}" onchange="wuMode('${id}')"> Warm-up <span class="wuhint">· not a working set</span></label>`
  +(timed?'':`<label class="vh" for="setwuk-${id}">Warm-up counted in</label><select id="setwuk-${id}" class="wuk" onchange="wuMode('${id}')" style="display:none"><option value="reps">reps</option><option value="sec">seconds</option></select>`)+`</div>`}
function wuOn(id){const el=$("setwu-"+id);return !!(el&&el.checked)}
/* What the reps box counts for the next set: 'sec' for a timed hold, or a warm-up set to seconds; else 'reps'. */
function wuEffort(id,name){if(isTimed(name))return 'sec';const k=$("setwuk-"+id);return wuOn(id)&&k&&k.value==='sec'?'sec':'reps'}
function wuMode(id){const name=exName(id);if(!name)return;const on=wuOn(id),k=$("setwuk-"+id),r=$("setr-"+id),row=$("wurow-"+id);
 if(k)k.style.display=on?'':'none';
 if(row)row.classList.toggle('on',on);
 if(r)r.placeholder=wuEffort(id,name)==='sec'?'seconds':'reps'}
function resetWarmup(id){const el=$("setwu-"+id),k=$("setwuk-"+id);if(el)el.checked=false;if(k)k.value='reps';wuMode(id)}
const plateState={}; // id -> {side:[...]}; persisted per-day so a reload mid-exercise (e.g. after a reel) keeps the loaded plates
function plateKey(){return 'dj-plates-'+workoutDayKey()}
function savePlates(){lsSet(plateKey(),JSON.stringify(plateState))}
(function(){keysWithPrefix('dj-plates-').forEach(k=>{if(k!==plateKey())localStorage.removeItem(k)});Object.assign(plateState,readObj(plateKey()))})(); // earlier days' plate picks are dropped: a pick is for one session
function plateSide(id){return (plateState[id]&&plateState[id].side)||[]}
function plateTotal(id,name){const t=ldOf(name),c=LOAD_TYPES[t];const base=baseFor(name);const sum=plateSide(id).reduce((a,b)=>a+b,0);return rnd1(base+(c&&c.dbl?2*sum:sum))}
function plateBlock(id,name){return platePanel(id,name)+`<div style="display:flex;gap:6px;margin-bottom:7px">${repsAndSet(id)}</div>`}
function platePanel(id,name){return `<div id="pl-${id}">${platePanelInner(id,name)}</div>`}
function platePanelInner(id,name){
 const t=ldOf(name),c=LOAD_TYPES[t];const base=baseFor(name);const side=plateSide(id);const total=plateTotal(id,name);
 const sum=side.reduce((a,b)=>a+b,0);
 const btns=PLATE_SIZES.map(w=>`<button class="btn sec grow${w===PLATE_SIZES[0]?' hl':''}" style="padding:0 2px" onclick="tapPlate('${id}',${w})">${w}</button>`).join('');
 const eq=side.length
  ? `${base} bar ${c.dbl?'+ 2×'+rnd1(sum)+'/side':'+ '+rnd1(sum)} = <b style="color:var(--gr)">${rnd1(total)} lb</b>`
  : (c.dbl?'tap the plates on <b style="color:var(--tx)">ONE side</b> — ×2 loads the other for you':`${base} + plates`);
 return `<div style="background:var(--inset);border:1px solid var(--bd);border-radius:10px;padding:9px 10px;margin-bottom:7px">
  <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;gap:6px">
   ${_baseEdit[id]?baseEditForm(id,name,c,base):`<span onclick="editBase('${id}')" style="font-size:11px;color:var(--mu);cursor:pointer;white-space:nowrap">${c.lbl}: <b style="color:var(--tx)">${base}</b> lb ✎</span>`}
   <span style="font-size:10px;color:var(--dim);white-space:nowrap">${c.dbl?'load 1 side · ×2':'single load'}</span>
   <span style="font-size:14px;font-weight:800;color:var(--gr);white-space:nowrap">${rnd1(total)} lb</span>
  </div>
  <div style="display:flex;gap:5px;margin-bottom:7px">${btns}</div>
  <div style="display:flex;justify-content:space-between;align-items:center;font-size:11px;color:var(--mu)">
   <span>one side: ${side.length?side.join(' + ')+' = '+rnd1(sum):'—'}</span>
   <span><span onclick="undoPlate('${id}')" style="color:var(--cy);cursor:pointer;margin-right:11px">↶ undo</span><span onclick="clearPlates('${id}')" style="color:var(--cy);cursor:pointer;margin-right:11px">clear</span><span onclick="typeMode('${id}')" style="color:var(--cy);cursor:pointer">⌨ type total</span></span>
  </div>
  <div style="margin-top:6px;padding-top:6px;border-top:1px solid var(--bd);font-size:11px;color:var(--mu);text-align:center">${eq}</div></div>`;
}
function tapPlate(id,w){(plateState[id]=plateState[id]||{side:[]}).side.push(w);savePlates();renderPanel(id)}
function undoPlate(id){const s=plateState[id];if(s&&s.side.length)s.side.pop();savePlates();renderPanel(id)}
function clearPlates(id){if(plateState[id])plateState[id].side=[];savePlates();renderPanel(id)}
function renderPanel(id){const el=$("pl-"+id);if(el)el.innerHTML=platePanelInner(id,exName(id))}
/* Bar/sled base weight — edited in place in the plate panel (was a prompt(); an empty or mistyped
   answer silently reset the base). Invalid input keeps the old base and says why; "Default" is explicit. */
const _baseEdit={}; // plate-panel id -> true while its base editor is open
const BASE_MAX=1000;
function baseEditForm(id,name,c,base){
 return `<form class="ef ef-inline" onsubmit="event.preventDefault();saveBase('${id}')" style="flex:1">
  <label class="efl" for="be-${id}">${c.lbl} base (lb) for ${escHtml(name)}</label>
  <div style="display:flex;gap:5px;align-items:center"><input id="be-${id}" type="text" inputmode="decimal" value="${base}" autocomplete="off">
  <button type="submit" class="efok">Save</button><button type="button" class="efno" onclick="resetBase('${id}')">Default</button><button type="button" class="efno" onclick="closeBase('${id}')">Cancel</button></div>
  <div class="eferr" id="be-err-${id}" role="alert"></div></form>`}
function editBase(id){if(!exName(id))return;_baseEdit[id]=true;renderPanel(id);const el=$("be-"+id);if(el&&el.focus)el.focus()}
function closeBase(id){delete _baseEdit[id];renderPanel(id)}
function saveBase(id){const name=exName(id),el=$("be-"+id);if(!name||!el)return closeBase(id);
 const v=parseNumIn(el.value,0,BASE_MAX);
 if(v==null){const er=$("be-err-"+id);if(er)er.textContent='"'+el.value.trim()+'" isn\'t a weight from 0 to '+BASE_MAX+' lb — the base stays '+baseFor(name)+' lb.';return}
 saveBaseOverride(name,v);closeBase(id)}
function resetBase(id){const name=exName(id);if(name)saveBaseOverride(name,null);closeBase(id)}
/* v135: the typed-total box for a plate type. It starts from today's last logged weight for the lift, and
   the line under it splits the total back into the bar and the plates (totalHintText). */
function totalBlock(id,name){
 const last=todaySets(id).filter(x=>isWorkSet(x.e)).map(x=>x.e.weight).filter(w=>w!=null).pop(),v=last==null?'':String(last); // the last working set's weight (v152: never a warm-up's)
 return `<div style="display:flex;gap:6px;margin-bottom:4px"><label class="vh" for="setw-${id}">Total weight (lb)</label><input id="setw-${id}" type="number" inputmode="decimal" step="0.5" placeholder="total weight (lb)" value="${v}" oninput="totalHint('${id}')" class="inp grow">${repsAndSet(id)}</div><div style="display:flex;justify-content:space-between;gap:8px;margin-bottom:7px;font-size:11.5px"><span id="tothint-${id}" style="color:var(--mu)">${totalHintText(name,last)}</span><span onclick="plateMode('${id}')" style="color:var(--cy);cursor:pointer;white-space:nowrap">⊞ use plates</span></div>`}
function totalHintText(name,total){
 const c=ldCfg(name),base=baseFor(name);
 if(total==null||!isFinite(total))return `${c.lbl} ${base} lb · type the total`;
 const rest=rnd1(total-base);
 if(rest<0)return `under the ${base} lb ${c.lbl}`;
 return `${base} lb ${c.lbl} + ${c.dbl?rnd1(rest/2)+'/side':rest}`}
function totalHint(id){const name=exName(id),w=$("setw-"+id),h=$("tothint-"+id);if(!name||!w||!h)return;
 h.textContent=totalHintText(name,w.value.trim()===''?null:parseFloat(w.value))}
function typeMode(id){const name=exName(id),el=$("loginp-"+id);if(!name)return;saveLoadMode(name,'total');if(el)el.innerHTML=totalBlock(id,name)}
function plateMode(id){const name=exName(id),el=$("loginp-"+id);if(!name)return;saveLoadMode(name,'plates');if(el)el.innerHTML=plateBlock(id,name)}
function fmtSetWeight(e){
 if(e.weight==null)return "";
 const u=e.unit||'lb';
 if(u=='in')return e.weight+"″ × ";
 const c=LOAD_TYPES[e.ld]||{};
 if(c.perHand)return e.weight+" lb/hand × ";
 if(c.optionalLoad)return e.weight<0?(-e.weight)+" lb assist × ":"+"+e.weight+" lb × "; // negative = assistance
 return e.weight+" lb × ";
}
/* Target load in the SAME unit the log stores for this exercise's load type — parallels
   fmtSetWeight() branch-for-branch so a target and its log input can't drift apart. */
function fmtTarget(name,val){
 const t=ldOf(name),c=t?LOAD_TYPES[t]:null;
 if(c&&c.unit=='in')return val+'″';        // box   → inches
 if(c&&c.perHand)return val+' lb/hand';    // db/dbhold → per hand
 if(c&&c.optionalLoad)return val<0?(-val)+' lb assist':'+'+val+' lb'; // bw → signed: + added load, − assistance
 return val+' lb';                          // bar/trap/ez/sled/belt/stack/held → total
}
function plateSub(e){if(!e.plates)return "";return `<div style="font-size:10px;color:var(--dim);margin-top:1px">${e.plates.base} + [${(e.plates.side||[]).join('·')||'0'}]/side</div>`}
/* Correction backstop — surfaces any set-note that reads like a units correction
   ("each side", "not lbs", "inches", "miscalc"…) so a Fri-07-24-style mistake
   can't slip past on the phone or in the CSV. */
function exNameFromExlogKey(slot,date){
 const m=slot.match(EXLOG_SLOT_RX);
 if(!m)return null;
 const D=dayObj(m[1],date?tabDate(m[1],date):undefined);if(!D)return null; // the slot's tab in the note's week — what the tab showed when it was written
 const list=D.secs[m[2]]; // dayObj resolves the Monday rotation for that date
 const idx=+m[3];return list&&list[idx]?list[idx].n:null;
}
function correctionNotes(){
 const out=[];
 for(const k of keysWithPrefix('dj-exlog-')){
  const slot=k.slice('dj-exlog-'.length);
  if(!EXLOG_SLOT_RX.test(slot))continue; // only scan real exercise slots (day+sec+idx); skip section-notes keys like "sunstr"
  const arr=readList(k);
  for(const en of arr)if(en&&typeof en.t=='string'&&CORRECTION_RX.test(en.t))out.push({date:en.d||'',exercise:noteExercise(slot,en),note:en.t});
 }
 for(const a of loadNotesArchive())if(EXLOG_SLOT_RX.test(a.slot||'')&&CORRECTION_RX.test(a.note))out.push({date:a.date,exercise:a.exercise,note:a.note}); // v129: archived notes keep their flag
 for(const e of loadWorkoutLog())if(e&&typeof e.note=='string'&&CORRECTION_RX.test(e.note))out.push({date:e.date,exercise:e.exercise,note:e.note});
 return out;
}
function correctionFlagSet(){const s=new Set();for(const n of correctionNotes())s.add(n.date+"|"+n.exercise);return s}
/* v87: every exlog note (for the CSV archive) + the archive routine. Notes live per SLOT
   (dj-exlog-<day><sec><idx>), not per date, so a slot would keep showing an old note in every later
   session. They move to dj-exlog-archive (synced to the PC) and the CSV NOTES block reads both, so
   nothing is lost when a box empties. The CSV is the archive of record; the Sheet sync stays notes-free. */
const NOTES_ARCHIVE_KEY='dj-exlog-archive';
function loadNotesArchive(){return readList(NOTES_ARCHIVE_KEY).filter(x=>x&&typeof x.note=='string')}
/* The exercise a note is about. v181: a note stores the exercise its card showed when it was written (`ex`), so a
   later swap of the slot (or a program change) never re-labels it; a note written before v181 has no `ex` and is
   resolved through the slot as before. Section-note keys (e.g. sunstr) keep the slot label. */
function noteExercise(slot,en){
 if(en&&typeof en.ex=='string'&&en.ex)return en.ex;
 return EXLOG_SLOT_RX.test(slot)?(exNameFromExlogKey(slot,en&&en.d)||slot):slot}
function allWorkoutNotes(){
 const out=loadNotesArchive().map(a=>({date:a.date||'',exercise:a.exercise,note:a.note})); // v129: archived first (older), then what's still live
 for(const k of keysWithPrefix('dj-exlog-')){if(k===NOTES_ARCHIVE_KEY)continue;
  const arr=readList(k),slot=k.slice('dj-exlog-'.length);
  for(const en of arr)if(en&&typeof en.t=='string')out.push({date:en.d||'',exercise:noteExercise(slot,en),note:en.t});
 }
 return out;
}
/* v129: move every live note that pred(slot, entry) picks into the archive. Archive FIRST: a live
   note is removed only after the archive write succeeded (storage full → banner, nothing lost).
   Bounded at NOTES_ARCHIVE_MAX, never silently. Returns how many notes moved (-1 = archive not saved). */
function archiveNotes(pred){
 let archive=loadNotesArchive();
 const keep={},n0=archive.length;
 for(const k of keysWithPrefix('dj-exlog-')){if(k===NOTES_ARCHIVE_KEY)continue;
  const arr=readList(k);if(isQuarantined(k))continue; // unreadable slot: left as it is, never destroyed
  const slot=k.slice('dj-exlog-'.length),stay=[];let moved=0;
  for(const en of arr){if(en&&typeof en.t=='string'&&pred(slot,en)){archive.push({slot,exercise:noteExercise(slot,en),date:en.d||'',note:en.t});moved++}else stay.push(en)}
  if(moved)keep[k]=stay;
 }
 const moved=archive.length-n0;if(!moved)return 0;
 const drop=Math.max(0,archive.length-NOTES_ARCHIVE_MAX);
 if(drop)archive=archive.slice(-NOTES_ARCHIVE_MAX);
 if(!lsSet(NOTES_ARCHIVE_KEY,JSON.stringify(archive)))return -1; // archive not saved (storage full, banner shown) → keep the live notes
 for(const k in keep){if(keep[k].length)lsSet(k,JSON.stringify(keep[k]));else localStorage.removeItem(k)} // only now empty the live slots
 if(drop){console.warn('notes archive: dropped the '+drop+' oldest of '+(drop+NOTES_ARCHIVE_MAX));
  appBanner('notes-archive','Notes archive is full ('+NOTES_ARCHIVE_MAX+'): the '+drop+' oldest archived note'+(drop==1?' was':'s were')+' removed from this phone. Each one is in the workout CSV exported the day it was archived.','warn')}
 return moved;
}
/* End Workout: archive the note slots of the day tab(s) ACTUALLY trained today (not the viewed tab),
   straight away, so the next session starts with clean boxes. */
function clearWorkoutNotes(days){
 if(!Array.isArray(days)||!days.length)return;
 archiveNotes(slot=>days.some(dk=>slot.startsWith(dk)));
}
/* v129: once per local day, every live note not written today goes to the archive. End Workout used
   to be the only path, so a skipped tap, a tap after midnight or a note on a tab with no sets left
   the note in its slot for every later session. Runs from renderContent(); today's notes stay. */
let _notesRolledDay=null;
function rollNotes(){const today=workoutDayKey();if(_notesRolledDay===today)return;_notesRolledDay=today;
 if(archiveNotes((slot,en)=>en.d!==today)>0)schedulePush()}
/* The workout CSV's rows (sets, then the archived notes) — split from the download so it can be read. */
function workoutCSVRows(){
 const log=loadWorkoutLog(),flags=correctionFlagSet();
 const rows=[["Date","Day","Exercise","Weight","Unit","Sets","Reps","Seconds","Plates","Flag","Drops","Kind"]];
 for(const r of log){
  const plates=r.plates?r.plates.base+"+"+(r.plates.side||[]).join("+"):"";
  const unit=r.unit||(r.weight!=null?"lb":"");
  const unitOut=(LOAD_TYPES[r.ld]||{}).perHand&&unit=="lb"?"lb/hand":unit;
  const flag=flags.has(r.date+"|"+r.exercise)?"CHECK UNITS":"";
  rows.push([r.date,r.day,r.exercise,r.weight??"",unitOut,r.sets??"",r.reps??"",r.sec??"",plates,flag,dropsCell(r),setKind(r)]); // v136: drops "42.5×6 + 35×4", in the parent's unit; v152: Kind "work" / "warm-up"
 }
 const notes=allWorkoutNotes(); // v87: archive the free-text notes into the CSV so they're never lost when they get cleared on End Workout
 if(notes.length){
  rows.push([]);
  rows.push(["NOTES:"]);
  rows.push(["Date","Exercise","Note"]);
  for(const nt of notes)rows.push([nt.date,nt.exercise,nt.note]);
 }
 const swaps=allSwaps(); // v137
 if(swaps.length){
  rows.push([]);
  rows.push(["SWAPS:"]);
  rows.push(["Date","Slot","From","To","Session"]);
  for(const x of swaps)rows.push([x.date,x.slot,x.from,x.to,x.sess||""]);
 }
 const edits=allDayEdits(); // v147: exercises added to / removed from a programmed day (sets stay ordinary rows above)
 if(edits.length){
  rows.push([]);
  rows.push(["DAY EDITS:"]);
  rows.push(["Date","Action","Section","Exercise","Session"]);
  for(const x of edits)rows.push([x.date,x.action,x.sec,x.n,x.sess||""]);
 }
 const customs=allCustom(); // v146: which dates were custom workouts (their sets are ordinary rows above)
 if(customs.length){
  rows.push([]);
  rows.push(["CUSTOM WORKOUTS:"]);
  rows.push(["Date","Name","Mode","Exercises"]);
  for(const c of customs)rows.push([c.date,c.name||"",c.mode,c.ex.join("; ")]);
 }
 /* v183: the rest of the training record the phone holds, so the CSV is a full backup of it: weigh-ins, cardio, and
    the exercises DJ made (a set logged under one is only readable with its definition). */
 const bw=loadBW().filter(b=>b&&typeof b.d=='string').slice().sort((a,b)=>a.d.localeCompare(b.d));
 if(bw.length){
  rows.push([]);
  rows.push(["WEIGH-INS:"]);
  rows.push(["Date","Weight (lb)"]);
  for(const b of bw)rows.push([b.d,b.w??""]);
 }
 const cardio=loadCardioLog().filter(c=>c&&typeof c.date=='string').slice().sort((a,b)=>a.date.localeCompare(b.date));
 if(cardio.length){
  rows.push([]);
  rows.push(["CARDIO:"]);
  rows.push(["Date","Activity","Minutes"]);
  for(const c of cardio)rows.push([c.date,c.activity||"",c.min??""]);
 }
 const ux=loadUserExercises();
 if(ux.length){
  rows.push([]);
  rows.push(["CUSTOM EXERCISES:"]);
  rows.push(["Name","Load type","Muscle","Also works","Sets × reps","Added","Hidden"]);
  for(const x of ux)rows.push([x.n,x.ld,x.region,(x.regions||[]).join("; "),x.rx||"",x.at||"",x.hidden?"yes":""]);
 }
 return rows}
function allCustom(){const out=[],p=customKey('');
 for(const k of keysWithPrefix(p)){const dk=k.slice(p.length),rec=loadCustom(dk);if(rec)out.push({date:dk,...rec})}
 return out.sort((a,b)=>a.date.localeCompare(b.date))}
function allDayEdits(){const out=[],p=dayEditKey('');
 for(const k of keysWithPrefix(p)){const dk=k.slice(p.length),rec=loadDayEdit(dk);if(!rec)continue;
  const sess=rec.add.length?effectiveSession(dk):null;
  rec.add.forEach(a=>out.push({date:dk,action:'add',sec:a.sec,n:a.n,sess}));
  rec.rm.forEach(x=>out.push({date:dk,action:'remove',sec:SWAP_SLOT_RX.exec(x.slot)[1],n:x.n,sess:x.sess}))}
 return out.sort((a,b)=>a.date.localeCompare(b.date))}
function allSwaps(){const out=[],p=swapKey('');
 for(const k of keysWithPrefix(p)){const dk=k.slice(p.length);loadSwaps(dk).forEach(x=>out.push({date:dk,...x}))}
 return out.sort((a,b)=>a.date.localeCompare(b.date))}
/* v183: one CSV encoder for both exports. A field with a comma, quote, CR or LF is quoted; the text starts with a
   UTF-8 byte-order mark, so Excel reads "×", "″" and accented names as UTF-8 instead of the system code page. */
const CSV_BOM='\ufeff';
function csvText(rows){return CSV_BOM+rows.map(row=>row.map(v=>{const s=String(v);return /[",\r\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s}).join(",")).join("\r\n")}
function downloadCSV(name,rows){
 const blob=new Blob([csvText(rows)],{type:"text/csv;charset=utf-8;"});
 const url=URL.createObjectURL(blob);
 const a=document.createElement("a");
 a.href=url;a.download=name;
 document.body.appendChild(a);a.click();document.body.removeChild(a);
 URL.revokeObjectURL(url)}
function exportWorkoutCSV(){
 const rows=workoutCSVRows();
 if(rows.length<2){alert("Nothing to export yet.");return} // v183: weigh-ins, cardio or custom exercises alone are worth a file too
 downloadCSV("dj-workout-log-"+localDayKey()+".csv",rows)}
/* Google Sheet sync — batches on "End Workout", not live per set (gym signal is unreliable).
   Sends only entries not yet synced (tracked by id in dj-workout-log-synced), so a retry after
   a failed/partial sync never double-appends rows on the sheet. Requires DJ to deploy the Apps
   Script Web App himself and paste the URL once (see README) — that URL is the only credential
   involved, there's no OAuth on the phone side. */
function loadSyncedIds(){return new Set(readList('dj-workout-log-synced'))}
function loadFoodSyncedIds(){return new Set(readList('dj-food-synced-ids'))}
function loadSheetUrl(){return localStorage.getItem('dj-sheet-url')||''}
function saveSheetUrl(){const el=$("sheetUrlIn");lsSet('dj-sheet-url',el.value.trim());el.defaultValue=el.value;schedulePush()}
function renderSheetUrl(){const el=$("sheetUrlIn");if(el)el.value=el.defaultValue=loadSheetUrl()} // defaultValue = the saved value, so hasUnsavedText() doesn't count it as typing
/* Sends workout AND food rows in one POST — apps-script.gs (v2) files them into separate
   "Workouts"/"Food" tabs on the same sheet. Entries logged before ids existed (id undefined)
   are simply never eligible to sync — CSV export still has them, this only affects the Sheet. */
function syncToSheet(){
 return new Promise(resolve=>{
  const url=loadSheetUrl();
  if(!url){resolve({ok:false,reason:'no-url'});return}
  const wSynced=loadSyncedIds(),wPending=loadWorkoutLog().filter(e=>e.id&&!wSynced.has(e.id));
  const fSynced=loadFoodSyncedIds(),fPending=loadAllFoodLog().filter(e=>e.id&&!e.pending&&!fSynced.has(e.id)); // v116: never send a pending (0-kcal placeholder) meal — the Sheet is append-only + id-deduped, so it could never be corrected
  if(!wPending.length&&!fPending.length){resolve({ok:true,sentWorkout:0,sentFood:0});return}
  fetch(url,{method:'POST',headers:{'Content-Type':'text/plain;charset=utf-8'},body:JSON.stringify({workoutRows:wPending,foodRows:fPending})})
   .then(r=>r.ok?r.json():Promise.reject())
   .then(()=>{
    wPending.forEach(e=>wSynced.add(e.id));
    fPending.forEach(e=>fSynced.add(e.id));
    lsSet('dj-workout-log-synced',JSON.stringify([...wSynced]));
    lsSet('dj-food-synced-ids',JSON.stringify([...fSynced]));
    resolve({ok:true,sentWorkout:wPending.length,sentFood:fPending.length})})
   .catch(()=>resolve({ok:false,reason:'network'}))})}

/* A CSV download lands in Files/Downloads, outside the PWA's storage sandbox — so unlike
   localStorage it survives clearing Safari site data. That's the actual backup, not just a
   convenience: exporting on demand is easy to forget, so give it a one-tap trigger at the
   natural end-of-session moment instead of relying on remembering to visit Home.
   Food log + workout log export together, always, from the same button — one action, both
   records, so they never drift out of sync with each other. */
/* End-of-day review — judges the day's food vs targets, counts the workout, marks the day
   confirmed (✓ in Meal History), shown after End Day exports the CSV backups. */
/* Fuel section (Home, v141) "Daily Targets" + meal-structure numbers — rendered from DAY_TARGETS so Fuel
   can never disagree with the Meals tab's bars/verdict (which already read DAY_TARGETS). */
function renderFuelTargets(){
 const T=DAY_TARGETS,mid=r=>(r[0]+r[1])/2,kM=mid(T.kcal);
 const pct=(m,cal)=>Math.round(mid(T[m])*cal/kM*100);
 if($("dailyTargets"))$("dailyTargets").innerHTML=
  `<div class="mini"><div class="l">Calories</div><div class="v" style="color:var(--or)">${T.kcal[0]}–${T.kcal[1]}</div></div>`+
  `<div class="mini"><div class="l">Protein · ${pct('p',4)}%</div><div class="v" style="color:var(--cy)">${T.p[0]}–${T.p[1]} g</div></div>`+
  `<div class="mini"><div class="l">Carbs · ${pct('c',4)}%</div><div class="v" style="color:var(--gr)">${T.c[0]}–${T.c[1]} g</div></div>`+
  `<div class="mini"><div class="l">Fat · ${pct('f',9)}%</div><div class="v" style="color:var(--pu)">${T.f[0]}–${T.f[1]} g</div></div>`;
 const set=(id,v)=>{const el=$(id);if(el)el.textContent=v};
 set("fuelSummary",T.kcal[0]+"–"+T.kcal[1]+" kcal · "+T.p[0]+"–"+T.p[1]+" g protein"); // v141: the collapsed Fuel section's summary line
 set("dtSurplus",(T.kcal[0]-TEE)+"–"+(T.kcal[1]-TEE));
 set("dtTee",TEE);
 set("dtKcalMid",Math.round(kM/100)*100);
 set("dtPMid",Math.round(mid(T.p)/5)*5);
 const split=n=>`~${Math.round(kM/n/10)*10} kcal · ~${Math.floor(mid(T.p)/n)}g protein each`;
 if($("mealSplits"))$("mealSplits").innerHTML=
  `<div class="mini"><div class="l">4 meals/day</div><div class="v" style="font-size:14px">${split(4)}</div></div>`+
  `<div class="mini"><div class="l">5 meals/day</div><div class="v" style="font-size:14px">${split(5)}</div></div>`;
}
/* v132/v145: a day's food in layers, with NO flat kcal/p/c/f, so every consumer names the one it means:
   final = counted meals only — the record (Google Sheet, CSV macros);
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
 const bits=[];
 if(p<pl-5){if(!unk)bits.push("**"+ap+(pl-p)+"g short on protein** — a shake would fix it")}
 else if(p>ph)bits.push(ap+"protein above target");
 else bits.push(ap+"protein on point");
 if(kcal>kh+150)bits.push("**"+ap+(kcal-kh)+" kcal over** — ease off tomorrow to keep the slow-bulk clean");
 else if(kcal<kl-200){if(!unk)bits.push(ap+(kl-kcal)+" kcal under — a bit light")}
 else bits.push(ap+"calories in range");
 const good=!unk&&p>=pl-5&&kcal>=kl-200&&kcal<=kh+150;
 const incomplete=unk?"**"+unk+" meal"+(unk==1?"":"s")+" not counted yet** ("+mealNames(t.unknown)+") — no under-target call until "+(unk==1?"it is":"they are")+" counted. ":"";
 const est=en?"Includes "+en+" local estimate"+(en==1?"":"s")+" ("+mealNames(t.est)+") — ≈ until Claude counts "+(en==1?"it":"them")+". ":"";
 return incomplete+est+(bits.length?(good?"Solid day — ":"Heads up — ")+bits.join(", ")+".":"");
}
function renderDayReview(){
 const el=$("dayReview");if(!el)return;
 const date=todayKey();
 if(!localStorage.getItem('dj-day-confirmed-'+date)){el.innerHTML='';return;}
 const t=dayFoodTotals(date),sets=loadWorkoutLog().filter(e=>e&&e.date===workoutDayKey()); // v152: counted by setCountText (working sets, warm-ups named apart)
 const ap=t.draft.n?'≈':'',unk=t.unknown.length; // v145: prov, marked ≈; no "under" while a meal is uncounted
 const line=(lbl,val,r,u,col,a)=>{let tag=rngTag(val,r,u);if(tag.cls=='under'&&unk)tag={cls:'unk',s:'not final yet'};const c=tag.cls=='in'?'var(--gr)':tag.cls=='over'?'var(--or)':tag.cls=='unk'?'var(--mu)':'var(--ye)';return `<div style="display:flex;justify-content:space-between;font-size:12px;padding:2px 0"><span style="color:var(--mu)">${lbl}</span><span><b style="color:${col}">${a||''}${Math.round(val)}</b><span style="color:var(--dim)"> / ${r[0]}–${r[1]}${u}</span> · <span style="color:${c};font-weight:700">${tag.s}</span></span></div>`;};
 el.innerHTML=`<div class="callout ok" style="margin:0">
  <div class="callout-h">✓ Day saved &amp; reviewed</div>
  <div class="small" style="margin-bottom:8px">${setCountText(sets)} · ${t.n} meal${t.n==1?'':'s'} · CSV backups downloaded</div>
  ${line('Calories',t.prov.kcal,DAY_TARGETS.kcal,'','var(--or)',ap)}
  ${line('Protein',t.prov.p,DAY_TARGETS.p,'g','var(--cy)',ap)}
  ${line('Carbs',t.prov.c,DAY_TARGETS.c,'g','var(--gr)',ap)}
  ${line('Fat',t.prov.f,DAY_TARGETS.f,'g','var(--pu)',ap)}
  ${NUTRIENTS.filter(nu=>t.final[nu.k+'N']>0).map(nu=>line(nu.label,t.final[nu.k],nu.tgt,'g',nu.col)).join('')}
  <div style="margin-top:8px;padding-top:8px;border-top:1px solid var(--bd);font-size:12.5px;color:var(--tx);line-height:1.5">${dayVerdict(t).replace(/\*\*(.+?)\*\*/g,'<b style="color:var(--ye)">$1</b>')}</div>
 </div>`;
}
/* End Workout — exports the workout CSV + syncs to the Sheet. WORKOUT ONLY (meals have their
   own "Review meals" button on the Meals tab); this button never touches the food log. */
function endDay(){
 const wLog=loadWorkoutLog(),btn=$("endWorkoutBtn");if(!btn)return;
 const orig=btn.textContent;
 if(!wLog.length){btn.textContent="No sets logged yet";setTimeout(()=>{btn.textContent=orig},2500);return}
 const todaysLog=wLog.filter(e=>e.date===workoutDayKey());
 const todaySets=todaysLog.filter(isWorkSet).length; // v152: warm-ups are logged, never counted (nor do they make a summary due)
 const trainedDays=[...new Set(todaysLog.map(e=>e.day))]; // v89: the day tab(s) sets were logged under TODAY — clear THOSE notes, not whatever tab happens to be open
 if(todaySets)writeWorkoutCtx({ended:true}); // v144: End Workout = the summary is due (endedAt rides the push below)
 exportWorkoutCSV();
 clearWorkoutNotes(trainedDays); // v87/v89: archive (CSV + dj-exlog-archive) then wipe the TRAINED day's note slots for a clean next session; runs before the async pushDeviceLogs so the cleared state snapshots
 btn.textContent="Exporting + syncing…";
 syncToSheet().then(res=>{
  let msg="✓ Workout saved — "+setCountText(todaysLog,' today');
  if(res.ok&&res.sentWorkout>0)msg+=" · "+res.sentWorkout+" synced to Sheet";
  else if(res.ok&&loadSheetUrl())msg+=" · Sheet up to date";
  else if(!res.ok&&res.reason=='no-url')msg+=" · CSV backup saved";
  else if(!res.ok)msg+=" · Sheet sync will retry";
  btn.textContent=msg;
  setTimeout(()=>{btn.textContent=orig},4200);
  pushDeviceLogs().then(()=>{if(todaySets)awaitSummary()})})}
/* Review meals — Meals tab. Exports the food CSV, marks the day confirmed, and shows the judged
   macro review. Kept entirely separate from the workout side. */
function endMeals(){
 const btn=$("endMealBtn");if(!btn)return;
 const orig=btn.textContent;
 const t=dayFoodTotals(todayKey());
 if(!t.n){btn.textContent="No meals logged today yet";setTimeout(()=>{btn.textContent=orig},2500);return}
 if(t.pend&&!confirm(t.pend+" meal"+(t.pend==1?" is":"s are")+" still pending (not counted yet). Save & review anyway?"))return;
 exportFoodCSV();
 lsSet('dj-day-confirmed-'+todayKey(),'1');
 renderDayReview();
 btn.textContent="✓ Meals saved & reviewed";
 setTimeout(()=>{btn.textContent=orig},3000);
 syncToSheet().then(()=>pushDeviceLogs())}

/* Per-exercise log — persisted per day+section+slot (weight/reps you actually did), localStorage only, this phone. */
function escHtml(s){return s.replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]))}
function escAttr(s){return escHtml(String(s)).replace(/"/g,'&quot;')}
/* Inline edit forms (meal, weigh-in, bar base) parse numbers with this — never parseFloat(x)||0, which
   turned a typo into a 0 that then counted. Returns the number, or null for empty / not a plain decimal /
   outside [min, max); the caller keeps the old value and shows the error. */
function parseNumIn(raw,min,max){const s=String(raw==null?'':raw).trim();
 if(!/^-?(\d+(\.\d*)?|\.\d+)$/.test(s))return null;const v=Number(s);return isFinite(v)&&v>=min&&v<max?v:null}
function exLogKey(id){return 'dj-exlog-'+id}
function loadExLog(id){return readList(exLogKey(id))}
function exLogListHtml(id){
 const entries=loadExLog(id);
 return entries.length?entries.map((e,i)=>
  `<div class="logentry"><div style="flex:1"><div class="logdate">${e.d}</div><div class="logtxt">${escHtml(e.t)}</div></div><button class="del" aria-label="Delete note" onclick="delExLog('${id}',${i})">×</button></div>`
 ).join(""):`<div class="small" style="margin-top:2px">No entries yet.</div>`}
function renderExLog(id){const el=$("exlog-list-"+id);if(el)el.innerHTML=exLogListHtml(id)}
function saveExLog(id){
 const inp=$("exlog-in-"+id);if(!inp)return;
 const t=inp.value.trim();if(!t)return;
 const entries=loadExLog(id);
 const ex=EXLOG_SLOT_RX.test(id)?exName(id):null; // v181: the exercise this card shows now, kept with the note
 entries.unshift({d:workoutDayKey(),t,...(ex?{ex}:{})}); // the workout day (v182: rolls at WORKOUT_DAY_ROLL_HOUR, with the food day)
 lsSet(exLogKey(id),JSON.stringify(entries));
 inp.value="";renderExLog(id);schedulePush()}
function delExLog(id,i){const entries=loadExLog(id);entries.splice(i,1);lsSet(exLogKey(id),JSON.stringify(entries));renderExLog(id);schedulePush()}

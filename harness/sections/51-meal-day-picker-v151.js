/* Public harness section — v151 meal days. The Log a Meal card has a day picker: today's food day and the
   FOOD_BACKDATE_DAYS before it (no future day). Text, staged photo, group and shake adds land under the picked day
   (a queued photo uploads with that date), the picker goes back to today after every add, and the card says where a
   past-day meal went ("Added to … · Move to today"). Rows re-date: the edit form's Day select (today's rows) and
   "↔ day" (Meal History), both through the one mover (moveFoodEntry), both blocked while the photo is queued. The
   inbox: a food-move whose meal DJ already re-dated is superseded (imported, the phone's day wins); a move's `why`
   and a food-update's `dateNote` are stored and shown on the row, with Undo / Change day. Runs on fixtures it
   seeds itself. */
module.exports=async({run,ok,MOD})=>{
console.log('\n=== P51. Meal day picker + re-date + stated-day notes (v151) ===');
const SRV=x=>x.replace(/const SERVER=null;/,'const SERVER={push:true,inbox:true,autofill:true,drafts:true,photos:true};').replace("const HAS_SERVER=!!SERVER&&location.protocol.startsWith('http');","const HAS_SERVER=!!SERVER;");
const D='2026-10-18',Y='2026-10-17',P='2026-10-16',P2='2026-10-15';
const seed=[['dj-seeded','x'],
 ['dj-foodlog-'+D,JSON.stringify([{id:'m-today',n:'toast',kcal:300,p:10,c:40,f:8,at:'2026-10-18T13:00:00Z'},
  {id:'m-qtoday',n:'',pending:true,photoQueued:true,kcal:0,p:0,c:0,f:0,at:'2026-10-18T13:05:00Z'},
  {id:'m-sup',n:'bagel',kcal:280,p:10,c:50,f:3,at:'2026-10-18T13:10:00Z'},
  {id:'m-why',n:'leftovers, this was Friday',kcal:600,p:30,c:60,f:20,at:'2026-10-18T13:20:00Z'},
  {id:'m-note',n:'soup',pending:true,kcal:0,p:0,c:0,f:0,at:'2026-10-18T13:30:00Z'}])],
 ['dj-foodlog-'+Y,JSON.stringify([{id:'m-hist',n:'pasta',kcal:700,p:30,c:90,f:20,at:'2026-10-17T18:00:00Z'},
  {id:'m-qhist',n:'',pending:true,photoQueued:true,kcal:0,p:0,c:0,f:0,at:'2026-10-17T18:05:00Z'}])]];
const probe=`(function(){var R={};globalThis.__ups=[];
 fetch=function(u){if(/^upload-food/.test(String(u)))__ups.push(String(u));return Promise.resolve({ok:false,status:503,json:function(){return Promise.resolve(null)}})};
 setTimeout=function(){return 1};
 downscaleToJpeg=function(){return Promise.resolve({type:'image/jpeg'})};           // the stub DOM has no canvas
 photoQueuePut=function(){return Promise.reject(new Error('no-idb'))};              // no IndexedDB: straight to the upload
 var $=function(id){return document.getElementById(id)},ids=function(d){return JSON.parse(localStorage.getItem('dj-foodlog-'+d)||'[]').map(function(e){return e.id})};
 var E=function(d,id){return JSON.parse(localStorage.getItem('dj-foodlog-'+d)||'[]').filter(function(e){return e.id===id})[0]};
 var pick=function(d){$('mealDay').value=d;onMealDayChange()};
 // 1. the options: today + the bound, newest first, consecutive, no future day; the picker starts on today
 var o=foodDayOptions();R.opts=o;R.optOk=o.length===FOOD_BACKDATE_DAYS+1&&o[0]===todayKey()&&o.every(function(d,i){return i===0||new Date(o[i-1]+'T12:00:00')-new Date(d+'T12:00:00')===864e5});
 R.pickerHtml=$('mealDay').innerHTML;R.startToday=$('mealDay').value===todayKey();
 // 2. a past day: yellow picker, the Log button names it; a text meal lands there and the picker resets
 pick('${P}');R.past=$('mealDay').classList.contains('past');R.btn=$('logBtn').textContent;R.wantBtn='✓ Log for '+fmtHistDate('${P}');
 $('mealText').value='oats with honey';logTextMeal();
 var t=E('${P}',ids('${P}')[0]);R.text=!!t&&t.n==='oats with honey'&&t.pending===true&&ids('${D}').length===5;
 R.reset=$('mealDay').value==='${D}'&&!$('mealDay').classList.contains('past')&&$('logBtn').textContent==='✓ Log it';
 R.msg=$('mealDayMsg').innerHTML;R.hist=$('mealHistory').innerHTML;
 // 3. one staged photo on a past day: the Add button names the day; the meal and its upload carry that date
 pick('${P}');onFoodPhotoPicked({files:[{}]});R.stage=$('mealStage').innerHTML;
 $('stageText').value='chili';addStagedMeal();R.photoMeal=E('${P}',ids('${P}')[1]);R.photoId=R.photoMeal&&R.photoMeal.id;
 R.msgQueued=$('mealDayMsg').innerHTML;R.reset2=$('mealDay').value==='${D}';
 // 4. a group of three on a past day
 pick('${P2}');onFoodPhotoPicked({files:[{},{},{}]});$('stageText').value='rice, beef, salad';addStagedMeal();
 var g=JSON.parse(localStorage.getItem('dj-foodlog-${P2}')||'[]');R.group=g.length===3&&g.every(function(e){return e.g===g[0].g&&e.gd==='rice, beef, salad'&&e.photoQueued});R.groupIds=g.map(function(e){return e.id});
 // 5. a shake on a past day (final, not pending), then "Move to today" from the card's line
 R.shakes=SHAKE_PRESETS.length;
 if(R.shakes){pick('${Y}');addShake(0);var sh=JSON.parse(localStorage.getItem('dj-foodlog-${Y}')||'[]').filter(function(e){return e.preset})[0];
  R.shake=!!sh&&!sh.pending;R.shakeMsg=$('mealDayMsg').innerHTML;moveMealDayMsgToday();R.shakeToday=ids('${D}').indexOf(sh.id)>=0&&ids('${Y}').indexOf(sh.id)<0&&$('mealDayMsg').innerHTML===''}
 // 6. Meal History "↔ day": a counted meal moves; a queued one can't (control + mover both say so)
 renderMealHistory();R.histCtl=$('mealHistory').innerHTML;
 startRedate('m-hist');R.histOpen=$('mealHistory').innerHTML;
 $('rd-day').value='${P2}';saveRedate();R.histMoved=ids('${P2}').indexOf('m-hist')>=0&&ids('${Y}').indexOf('m-hist')<0;
 R.qMove=moveFoodEntry('m-qhist','${Y}','${D}',null);R.qStays=ids('${Y}').indexOf('m-qhist')>=0;
 // 7. the edit form's Day select: a counted today meal moves; a queued one shows the select disabled
 var li=loadFoodLog().findIndex(function(e){return e.id==='m-today'});editFoodLogEntry(li);R.form=$('logList').innerHTML;
 $('fe-n').value='toast';$('fe-kcal').value='300';$('fe-p').value='10';$('fe-c').value='40';$('fe-f').value='8';$('fe-day').value='${Y}';saveFoodEdit();
 R.formMoved=ids('${Y}').indexOf('m-today')>=0&&ids('${D}').indexOf('m-today')<0;
 var qi=loadFoodLog().findIndex(function(e){return e.id==='m-qtoday'});editFoodLogEntry(qi);R.qForm=$('logList').innerHTML;cancelFoodEdit();
 // 8. a stale move: DJ re-dated the meal on the phone first -> the inbox move is superseded (imported, the phone wins)
 moveFoodEntry('m-sup','${D}','${Y}',null);
 applySharedEntries([{id:'mv-stale',type:'food-move',date:'${P}',from:'${D}',target:'m-sup'}]);
 R.supImported=JSON.parse(localStorage.getItem('dj-shared-imported-ids')||'[]').indexOf('mv-stale')>=0;R.supStays=ids('${Y}').indexOf('m-sup')>=0&&ids('${P}').indexOf('m-sup')<0;
 // 9. the PC's stated-day move keeps where it came from and why; the row says so, Undo puts it back
 applySharedEntries([{id:'mv-why',type:'food-move',date:'${P}',from:'${D}',target:'m-why',why:'this was Friday'}]);
 R.moved=(E('${P}','m-why')||{}).moved;renderMealHistory();R.whyHist=$('mealHistory').innerHTML;
 undoFoodMove('m-why');R.undone=E('${D}','m-why');
 // 10. a refused day: the count lands with dateNote; the row says "day not changed" with Change day
 applySharedEntries([{id:'u-note',type:'food-update',date:'${D}',target:'m-note',kcal:200,p:10,c:20,f:5,dateNote:'"yesterday" logged at 01:05, before the food day rolls at 04:00, is ambiguous'}]);
 R.note=E('${D}','m-note');renderFoodLog();R.noteRow=$('logList').innerHTML;
 return R})()`;
const n=run(MOD,2026,9,18,{seed,patch:SRV,probe});
if(n.fatal){ok(false,'threw '+n.fatal.split('\n')[0]);return}
await new Promise(r=>setImmediate(r));await new Promise(r=>setImmediate(r));
const R=n.probe,ups=n.ctx.__ups||[];
ok(R.optOk,'day options: today + '+(R.opts.length-1)+' earlier food days, consecutive, no future day ('+R.opts[0]+' … '+R.opts[R.opts.length-1]+')');
ok((R.pickerHtml.match(/<option /g)||[]).length===R.opts.length&&/<option value="2026-10-18" selected>Today · /.test(R.pickerHtml)&&R.pickerHtml.indexOf('>Yesterday · ')>0&&R.startToday,'the picker lists them ("Today · …", "Yesterday · …") and starts on today');
ok(R.past&&R.btn===R.wantBtn,'a past day turns the picker yellow and the Log button reads "'+R.wantBtn+'"');
ok(R.text,'a text meal lands under the picked day, not today');
ok(R.reset&&R.reset2,'the picker goes back to today after an add');
ok(/Added to <b>Fri, Oct 16<\/b> \(Meal History\)/.test(R.msg)&&R.msg.indexOf('onclick="moveMealDayMsgToday()"')>=0&&R.hist.indexOf('oats with honey')>=0,'the card says where it went ("Added to Fri, Oct 16 (Meal History) · Move to today") and Meal History shows it');
ok(R.stage.indexOf('✓ Add meal to Fri, Oct 16')>=0,'the staged Add button names the picked day');
ok(!!R.photoMeal&&R.photoMeal.n==='chili'&&R.photoMeal.photoQueued===true,'a staged photo meal lands under the picked day, photoQueued');
ok(ups.indexOf('upload-food?date='+P+'&id='+encodeURIComponent(R.photoId))>=0,'its photo uploads with the picked date (upload-food?date='+P+')');
ok(R.msgQueued.indexOf('move it after the photo uploads')>=0&&R.msgQueued.indexOf('moveMealDayMsgToday')<0,'"Move to today" waits while the photo is queued');
ok(R.group&&R.groupIds.every(id=>ups.indexOf('upload-food?date='+P2+'&id='+encodeURIComponent(id))>=0),'a three-photo group lands under the picked day, each upload dated to it');
if(R.shakes)ok(R.shake&&/Added to <b>Sat, Oct 17<\/b>/.test(R.shakeMsg)&&R.shakeToday,'a shake honours the picker (final), and "Move to today" moves it back and clears the line');
else ok(true,'no shake presets in this data — shake path skipped');
ok(R.histCtl.indexOf('onclick="startRedate(&quot;m-hist&quot;)">↔ day</button>')>=0&&R.histCtl.indexOf('↔ day after the photo uploads')>=0,'Meal History rows: "↔ day" on a meal, "after the photo uploads" on a queued one');
ok(/<details open/.test(R.histOpen)&&R.histOpen.indexOf('id="rd-day"')>=0&&/<label class="vh" for="rd-day">/.test(R.histOpen),'"↔ day" opens a labelled day select in its (kept open) day');
ok(R.histMoved,'Move re-dates the history meal');
ok(R.qMove==='queued'&&R.qStays,'the mover refuses a meal whose photo is queued (it stays put)');
ok(/<label class="efl" for="fe-day">Day<\/label><select id="fe-day"/.test(R.form)&&R.formMoved,'the edit form\'s Day select re-dates a today meal');
ok(/<select id="fe-day" class="mealday" disabled>/.test(R.qForm)&&R.qForm.indexOf('Change the day after the photo uploads')>=0,'…and is disabled while the photo is queued');
ok(R.supImported&&R.supStays&&n.errors.every(e=>!/mv-stale/.test(e)),'a stale inbox move (DJ re-dated it first) is superseded: imported, the phone\'s day wins, no retry loop');
ok(R.moved&&R.moved.from===D&&R.moved.why==='this was Friday','an inbox move keeps moved {from, why}');
ok(R.whyHist.indexOf('moved from Sun, Oct 18: “this was Friday” · <button type="button" class="linkbtn" onclick="event.stopPropagation();undoFoodMove(&quot;m-why&quot;)">Undo</button>')>=0,'the row reads "moved from Sun, Oct 18: “this was Friday” · Undo"');
ok(!!R.undone&&R.undone.moved===undefined,'Undo puts it back on its day and drops the note');
ok(R.note&&R.note.pending===undefined&&/is ambiguous$/.test(R.note.dateNote),'a refused day: the count still lands, dateNote stored');
ok(R.noteRow.indexOf('day not changed: "yesterday" logged at 01:05')>=0&&R.noteRow.indexOf('changeFoodDay(&quot;m-note&quot;)">Change day</button>')>=0,'the row reads "day not changed: … · Change day"');
};

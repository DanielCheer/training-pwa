/* Public harness section — warm-up / hold sets (v152). A set logged with the card's "Warm-up" toggle carries wu:true
   (reps, or seconds on a reps exercise: a static hold before the working sets). It is shown — "Warm-up" in the set
   list, "warm-up …" in the history, Kind "warm-up" in the CSV and the Sheet — but it is never a working set: the
   target, the top set and the "last" line ignore it (even a heavier one), it never takes drops (card or inbox), and
   it never counts toward a set total (the stats line, the history, End Workout, nor does it make a summary due).
   An entry without wu is a working set. The inbox's workout / workout-update carry wu, checked before anything is
   written. Runs on whatever data is loaded: the first loaded (not bodyweight, not timed) exercise it can put on
   today's tab. */
module.exports=async({run,ok,MOD})=>{
console.log('\n=== P52. Warm-up / hold sets (v152) ===');
const probe=`(function(){var R={};
 var wd=wdKeyOf(localDayKey()),T=localDayKey(),Y=fmtDayKey(new Date(Date.now()-864e5)),Y2=fmtDayKey(new Date(Date.now()-2*864e5));
 var place=function(name){var find=function(){var D=dayObj(wd);for(var s in D.secs){var l=D.secs[s]||[];for(var i=0;i<l.length;i++)if(l[i]&&l[i].n===name)return {sec:s,i:i}}return null};
  var f=find();if(!f){var S=GYM_SESSIONS.find(function(x){return Object.keys(x.secs).some(function(s){return (x.secs[s]||[]).some(function(e){return e&&e.n===name})})});if(!S)return null;setGymSession(S.id);f=find()}
  if(!f)return null;setDay(wd);setSec(f.sec);return wd+f.sec+f.i};
 var id=null;R.name=Object.keys(LD_BY_NAME).find(function(n){var c=ldCfg(n);if(!c||c.effort||c.optionalLoad)return false;id=place(n);if(!id)setGymSession('');return !!id})||null;
 if(!R.name)return R;R.ld=ldOf(R.name);R.id=id;R.T=T;
 var mk=function(i,date,w,r,x){return Object.assign({id:'w-u'+i,date:date,day:wdKeyOf(date),exercise:R.name,weight:w,sets:1,reps:r,ld:R.ld,unit:'lb'},x||{})};
 var g=function(i){var e=loadWorkoutLog().find(function(x){return x.id===i});return e?JSON.parse(JSON.stringify(e)):e};
 var snap=function(){return {tgt:targetLine(R.name),top:JSON.stringify(lastTopSetByName(R.name)),last:lastLine(id),ctx:JSON.stringify(targetFor(R.name))}};
 R.pred=[isWorkSet({reps:5}),isWorkSet({reps:5,wu:false}),isWorkSet({reps:5,wu:true}),isWorkSet(null)];
 // the same working history, with and without warm-ups — a heavier warm-up, a hold, and a later warm-up-only session
 var work=[mk(1,Y2,60,6),mk(2,Y2,60,5),mk(3,Y,60,7),mk(4,Y,60,6)];
 localStorage.setItem('dj-workout-log',JSON.stringify(work));R.base=snap();
 localStorage.setItem('dj-workout-log',JSON.stringify(work.concat([mk(5,Y,200,3,{wu:true}),mk(6,Y,25,null,{sec:35,wu:true})])));R.withWu=snap();
 localStorage.setItem('dj-workout-log',JSON.stringify(work.slice(0,2).concat([mk(7,Y,90,8,{wu:true})])));R.wuOnlyLast=snap();
 localStorage.setItem('dj-workout-log',JSON.stringify(work.slice(0,2)));R.lastWork=snap();
 // the card: the toggle row, switched on with seconds, logs a warm-up hold, then resets; a working set follows
 localStorage.setItem('dj-workout-log','[]');renderDay();
 R.content=document.getElementById('content').innerHTML;
 var wIn=document.getElementById('setw-'+id),plates=!wIn&&ldCfg(R.name).plates;
 if(wIn)wIn.value='25';else if(plates)tapPlate(id,PLATE_SIZES[PLATE_SIZES.length-1]);
 document.getElementById('setwu-'+id).checked=true;document.getElementById('setwuk-'+id).value='sec';wuMode(id);
 R.onPh=document.getElementById('setr-'+id).placeholder;R.onSel=document.getElementById('setwuk-'+id).style.display;R.onRow=document.getElementById('wurow-'+id).classList.contains('on');
 document.getElementById('setr-'+id).value='35';addSet(id);R.wu=JSON.parse(JSON.stringify(loadWorkoutLog().slice(-1)[0]));
 R.offChk=document.getElementById('setwu-'+id).checked;R.offPh=document.getElementById('setr-'+id).placeholder;R.offSel=document.getElementById('setwuk-'+id).style.display;
 if(wIn)wIn.value='60';
 document.getElementById('setr-'+id).value='6';addSet(id);R.work=JSON.parse(JSON.stringify(loadWorkoutLog().slice(-1)[0]));
 R.list=setListHtml(id);
 // a warm-up reps set (the select left on reps)
 document.getElementById('setwu-'+id).checked=true;wuMode(id);document.getElementById('setr-'+id).value='10';addSet(id);R.wuReps=JSON.parse(JSON.stringify(loadWorkoutLog().slice(-1)[0]));
 // no drops on a warm-up: no ↘ button, the form refuses, the inbox refuses
 R.canDrop=[canDrop(R.wu),canDrop(R.work)];
 openDrop(id,R.wuReps.id);document.getElementById('dw-'+R.wuReps.id).value='20';document.getElementById('dr-'+R.wuReps.id).value='5';addDrop(id,R.wuReps.id);
 R.dropErr=document.getElementById('dw-err-'+R.wuReps.id).textContent;R.dropKept=g(R.wuReps.id).drops===undefined;closeDrop(id,R.wuReps.id);
 // counts: stats line, history, CSV
 renderWorkoutStats();R.stats=document.getElementById('workoutStats').innerHTML;R.hist=document.getElementById('workoutHistory').innerHTML;
 var rows=workoutCSVRows();R.head=rows[0];R.csvWu=rows.find(function(r){return r[2]===R.name&&r[7]===35});R.csvWork=rows.find(function(r){return r[2]===R.name&&r[6]===6});
 // inbox: workout with wu (+ drops refused), a malformed wu, workout-update both ways, a refused update, workout-drops on a warm-up
 applySharedEntries([
  {id:'c-u1',type:'workout',date:T,day:wd,exercise:R.name,weight:25,sets:1,reps:null,sec:30,ld:R.ld,unit:'lb',wu:true},
  {id:'c-u2',type:'workout',date:T,day:wd,exercise:R.name,weight:40,sets:1,reps:8,ld:R.ld,unit:'lb',wu:true,drops:[{weight:30,reps:5}]},
  {id:'c-u3',type:'workout',date:T,day:wd,exercise:R.name,weight:40,sets:1,reps:8,ld:R.ld,unit:'lb',wu:'yes'},
  {id:'c-u4',type:'workout',date:T,day:wd,exercise:R.name,weight:70,sets:1,reps:5,ld:R.ld,unit:'lb',drops:[{weight:50,reps:6}]},
  {id:'c-u5',type:'workout-update',date:T,target:R.work.id,wu:true},
  {id:'c-u6',type:'workout-update',date:T,target:'c-u4',wu:true,reps:9},
  {id:'c-u7',type:'workout-update',date:T,target:R.wuReps.id,wu:null},
  {id:'c-u8',type:'workout-drops',date:T,target:'c-u1',drops:[{weight:20,reps:5}]},
  {id:'c-u9',type:'workout-update',date:T,target:'c-u1',wu:'no',reps:3}]);
 R.u1=g('c-u1');R.u2=g('c-u2');R.u3=g('c-u3');R.u5=g(R.work.id);R.u6=g('c-u4');R.u7=g(R.wuReps.id);R.u9=g('c-u1');
 R.imp=JSON.parse(localStorage.getItem('dj-shared-imported-ids')||'[]');
 // End Workout on a day with only warm-ups: not counted, no summary due
 localStorage.setItem('dj-workout-log',JSON.stringify([mk(8,T,25,null,{sec:35,wu:true})]));localStorage.removeItem('dj-workout-ctx');
 endDay();R.ctxWuOnly=JSON.parse(localStorage.getItem('dj-workout-ctx')||'null');
 localStorage.setItem('dj-day-confirmed-'+todayKey(),'1');renderDayReview();R.review=document.getElementById('dayReview').innerHTML;
 setGymSession('');
 return R})()`;
const n=run(MOD,2026,9,26,{probe});
if(n.fatal){ok(false,'threw '+n.fatal.split('\n')[0]);return}
const R=n.probe;
if(!R.name){ok(false,'no loaded exercise could be put on today\'s tab to test warm-ups on');return}
await new Promise(r=>setImmediate(r));
const btn=n.ctx.document.getElementById('endWorkoutBtn').textContent;
const J=JSON.stringify;
ok(J(R.pred)===J([true,true,false,false]),'isWorkSet: no wu (or wu false) = a working set, wu true = a warm-up');
ok(J(R.withWu)===J(R.base),'the target, top set, last line and targetFor are identical with a heavier warm-up and a warm-up hold in the history ('+R.base.top+')');
ok(J(R.wuOnlyLast)===J(R.lastWork),'a later session with only a warm-up is not the "last" session: the target and last line come from the working sets before it');
ok(/id="wurow-/.test(R.content)&&new RegExp('<label class="wul" for="setwu-'+R.id+'"><input type="checkbox" id="setwu-'+R.id+'"').test(R.content)&&R.content.indexOf('id="setwuk-'+R.id+'"')>=0,'each card has a labelled Warm-up toggle and a reps/seconds select ('+R.name+')');
ok(R.onPh==='seconds'&&R.onSel===''&&R.onRow,'toggled on with seconds: the box asks for seconds, the select shows, the row is marked');
ok(R.wu.wu===true&&R.wu.sec===35&&R.wu.reps===null&&R.wu.date===R.T,'the warm-up hold logs wu:true, sec 35, reps null: '+J(R.wu));
ok(R.offChk===false&&R.offPh==='reps'&&R.offSel==='none','after a warm-up the toggle goes back off (reps, select hidden)');
ok(!('wu' in R.work)&&R.work.reps===6&&R.work.sec===undefined,'the next set is an ordinary working set (no wu)');
ok(/<b class="setlbl">Warm-up:<\/b>/.test(R.list)&&/<b class="setlbl">Set 1:<\/b>/.test(R.list)&&!/Set 2:/.test(R.list),'the set list reads "Warm-up", then "Set 1" — only working sets are numbered');
ok(/class="logentry wuset"[^>]*>[\s\S]*?Warm-up:<\/b>[^<]*(?:<[^>]*>[^<]*<\/[^>]*>)*[^<]*<span class="wunc">· not counted<\/span>/.test(R.list)&&(R.list.match(/not counted/g)||[]).length===1,'v171: the warm-up row says "not counted" in words (the working set does not)');
ok((R.list.match(/openDrop\(/g)||[]).length===1,'only the working set has a ↘ drop button');
ok(R.wuReps.wu===true&&R.wuReps.reps===10&&R.wuReps.sec===undefined,'a warm-up with the select on reps logs reps');
ok(J(R.canDrop)===J([false,true])&&R.dropErr==='A warm-up set has no drop sets.'&&R.dropKept,'the drop form refuses a warm-up ("'+R.dropErr+'")');
ok(/>1 set \+ 2 warm-ups logged</.test(R.stats),'the stats line counts working sets and names warm-ups apart: '+R.stats.replace(/<[^>]*>/g,''));
ok(/1 set \+ 2 warm-ups<\/span>/.test(R.hist)&&/warm-up [^,<]*×35s/.test(R.hist),'the history counts "1 set + 2 warm-ups" and lists "warm-up …×35s"');
ok(R.head[R.head.length-1]==='Kind'&&R.csvWu&&R.csvWu[R.head.length-1]==='warm-up'&&R.csvWork&&R.csvWork[R.head.length-1]==='work','the workout CSV ends with Kind: "warm-up" / "work"');
ok(R.u1&&R.u1.wu===true&&R.u1.sec===30,'an inbox workout with wu:true lands as a warm-up');
ok(R.u2&&R.u2.wu===true&&R.u2.drops===undefined,'an inbox warm-up with drops is logged without them');
ok(R.u3===undefined&&R.imp.indexOf('c-u3')>=0,'a malformed wu ("yes") is not logged and is marked imported (never guessed)');
ok(R.u5.wu===true,'workout-update wu:true makes a working set a warm-up');
ok(R.u6&&R.u6.wu===undefined&&R.u6.reps===5&&J(R.u6.drops)===J([{weight:50,reps:6}])&&R.imp.indexOf('c-u6')>=0,'workout-update wu:true on a set with drops changes nothing (not even its reps)');
ok(R.u7&&!('wu' in R.u7),'workout-update wu:null makes it a working set again');
ok(R.u9&&R.u9.drops===undefined&&R.u9.wu===true&&R.u9.sec===30&&R.u9.reps===null,'workout-drops on a warm-up, and an update with a malformed wu, change nothing');
ok(R.ctxWuOnly===null&&/— 0 sets \+ 1 warm-up today/.test(btn),'End Workout with only a warm-up: "0 sets + 1 warm-up today", and no ended context (no summary due): "'+btn+'"');
ok(/>0 sets \+ 1 warm-up logged · /.test(R.review),'the day review counts the same way ("0 sets + 1 warm-up logged")');
const errs=n.errors.join('\n');
ok(/workout c-u2 drops on a warm-up set/.test(errs)&&/workout c-u3 wu must be true or false/.test(errs)&&/workout-update c-u6: .* has drop sets/.test(errs)&&/c-u1 is a warm-up set — drops ignored/.test(errs)&&/workout-update c-u9: wu must be/.test(errs),'every refused warm-up entry fails loud in the console');
// the Sheet script writes the same Kind words, in a column after Drops
const fs=require('fs'),vm=require('vm'),path=require('path');
const rows=[];const sheet={appendRow(r){rows.push(r)},getLastRow(){return rows.length},getLastColumn(){return rows[0]?rows[0].length:0},
 getName(){return 'Workouts'},getRange(r,c,nr,nc){return{getValues(){return (nr?rows.slice(r-1,r-1+nr):[rows[r-1]]).map(x=>x.slice(c-1,c-1+(nc||1)))},setValue(v){rows[r-1][c-1]=v}}}};
const gs={SpreadsheetApp:{getActiveSpreadsheet(){return{getSheetByName(){return rows.length?sheet:null},insertSheet(){return sheet}}}},
 ContentService:{createTextOutput(t){return{setMimeType(){return t}}},MimeType:{JSON:'json'}},JSON,Date,Set,Array,String};
vm.createContext(gs);vm.runInContext(fs.readFileSync(path.join(__dirname,'..','..','apps-script.gs'),'utf8'),gs);
gs.doPost({postData:{contents:JSON.stringify({workoutRows:[{id:'a',date:'2026-10-25',day:'sun',exercise:'X',weight:25,sets:1,reps:null,sec:35,wu:true},{id:'b',date:'2026-10-25',day:'sun',exercise:'X',weight:60,sets:1,reps:6}]})}});
const h=rows[0]||[];
ok(h.indexOf('Kind')===h.indexOf('Drops')+1&&rows[1][h.indexOf('Kind')]==='warm-up'&&rows[2][h.indexOf('Kind')]==='work','apps-script.gs (v6): a Kind column after Drops — "warm-up" / "work"');
};

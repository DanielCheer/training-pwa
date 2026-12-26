/* Public harness section — custom workout (v146). "＋ Custom workout" on today's tab starts dj-custom-<date>
   {v:1, ex, name?, mode, was?, at}: in replace mode (the default) the reserved pick CUSTOM_SESSION_ID blanks the
   program's sections and the Custom tab holds the exercises; "Keep today's program too" (add mode) brings the
   program back beside it, and a session chip leaves replace mode without deleting anything. Exercises come from the
   library or the "+ New exercise" form (the swap picker's pieces on a pseudo card id); sets are ordinary
   dj-workout-log rows. Resolved at read time by dayObj; a replaced day does not advance the session rotation.
   validCustomSession is the one validator for the UI, the loader and the inbox `custom-session`. Runs on whatever
   data is loaded: library exercises with a typed weight (dumbbell / stack / held). */
module.exports=({run,ok,MOD})=>{
console.log('\n=== P46. Custom workout (v146) ===');
const probe=`(function(){var R={};var T=localDayKey(),wd=wdKeyOf(T),Y=fmtDayKey(new Date(Date.now()-864e5)),C=CUSTOM_SEC,P=wd+C;
 var ids=function(){return (document.getElementById('content').innerHTML.match(/id="ex-[a-z]+[0-9]+"/g)||[]).map(function(s){return s.slice(7,-1)})};
 var html=function(id){return document.getElementById(id).innerHTML};
 var rec=function(dk){return JSON.parse(localStorage.getItem('dj-custom-'+(dk||T))||'null')};
 // typed-weight library exercises to add (no plate picker, not timed)
 var typed=[...exLibrary().keys()].filter(function(n){var c=ldCfg(n);return c&&c.ph&&c.unit==='lb'&&!c.effort&&!exLibrary().get(n).hidden}).sort();
 R.typed=typed.length;if(typed.length<3)return R;
 var A=typed[0],B=typed[1],Cn=typed[2];R.A=A;R.B=B;R.Cn=Cn;
 setDay(wd);
 // ── nothing stored: the program day as before, plus the start button
 var D0=dayObj(wd);R.noCustom=!D0._custom&&!(D0.secs[C]||[]).length&&html('segrow').indexOf("setSec('"+C+"')")<0;
 R.barStart=html('customBar');R.content0=html('content');R.focus0=html('dfocus')||document.getElementById('dfocus').textContent;
 var other=DAYS.map(function(d){return d.k}).find(function(k){return k!==wd});setDay(other);R.barOther=html('customBar');setDay(wd);
 // ── start, then Cancel while empty: the previous pick comes back
 var S0=GYM_SESSIONS.filter(function(s){return !s.accessory})[0].id;localStorage.setItem(sessKey(T),S0);
 startCustom();R.rec1=rec();R.pick1=pickedSession(T);R.sec1=sec;R.seg1=html('segrow');R.bar1=html('customBar');R.content1=html('content');
 R.secs1=dayObj(wd).secs;
 cancelCustom();R.afterCancel={rec:rec(),pick:pickedSession(T)};
 // ── start again (no pick before) and add from the library through the picker
 localStorage.removeItem(sessKey(T));startCustom();var aid=custAddId();
 swapSearch(aid,true);var lst=html('swl-'+aid);R.listHasA=lst.indexOf('>'+escHtml(A)+'<')>=0;
 pickSwap(aid,'list',_swapOpts[aid].list.indexOf(A));R.recA=rec();R.idsA=ids();
 R.nameA=exName(P+'0');R.cardA=html('content');
 // + New exercise: the form says "Save + add", the new exercise joins dj-user-exercises and the workout
 var reg=Object.keys(MUSCLE_GROUPS)[0];openUserExForm(aid,null);R.form=html('uxf-'+aid);
 document.getElementById('uxn-'+aid).value='Partner Sled Push';document.getElementById('uxl-'+aid).value='held';document.getElementById('uxr-'+aid).value=reg;document.getElementById('uxx-'+aid).value='';
 saveUserExercise(aid);R.recNew=rec();R.userEx=JSON.parse(localStorage.getItem('dj-user-exercises')||'[]').map(function(u){return u.n});
 // the same exercise twice is refused (it is in today's workout)
 R.dupAdd=addCustomExercise(A);
 // ── a set with a drop set on the first card: an ordinary row, day = the weekday, no slot
 document.getElementById('setw-'+P+'0').value='40';document.getElementById('setr-'+P+'0').value='6';addSet(P+'0');
 var s=loadWorkoutLog().slice(-1)[0];R.set=s;
 openDrop(P+'0',s.id);document.getElementById('dw-'+s.id).value='30';document.getElementById('dr-'+s.id).value='8';addDrop(P+'0',s.id);
 R.setAfter=loadWorkoutLog().slice(-1)[0];R.setList=html('setlist-'+P+'0');
 // ── the context for the PC: replace mode says custom (its name), lifts carry the custom slots
 document.getElementById('custName').value='  Friends   routine ';saveCustomName();R.nameSaved=rec().name;R.focusNamed=document.getElementById('dfocus').textContent;
 document.getElementById('custName').value="Jay's day";saveCustomName();R.nameBad=html('custErr')||document.getElementById('custErr').textContent;R.nameKept=rec().name;
 writeWorkoutCtx();R.ctx=JSON.parse(localStorage.getItem('dj-workout-ctx'));
 // ── keep the program too (add mode), and back to replace
 localStorage.setItem(sessKey(T),CUSTOM_SESSION_ID);var r0=rec();r0.was=S0;localStorage.setItem('dj-custom-'+T,JSON.stringify(r0)); // as if it had replaced a picked session
 toggleCustomKeep();R.add={rec:rec(),pick:pickedSession(T),secs:dayObj(wd).secs,seg:html('segrow'),bar:html('customBar')};
 writeWorkoutCtx();R.ctxAdd=JSON.parse(localStorage.getItem('dj-workout-ctx'));
 toggleCustomKeep();R.rep={rec:rec(),pick:pickedSession(T)};
 // ── a session chip leaves replace mode, deleting nothing
 setGymSession(S0);R.chip={rec:rec(),pick:pickedSession(T),hasCust:(dayObj(wd).secs[C]||[]).length};
 setCustomMode(T,'replace');setSec(C);
 // ── reorder, then add: the stored order is extended, so it survives
 moveCard(P+'1',-1);R.ordBefore=JSON.parse(localStorage.getItem('dj-order'))[customOrderKey(T)];
 addCustomExercise(B);R.ordAfter=JSON.parse(localStorage.getItem('dj-order'))[customOrderKey(T)];R.idsOrd=ids();
 addCustomExercise(Cn);
 // ── remove: only an empty card; the later cards' checkmark, plate pick and live note move up one index
 R.rmBtnSet=html('content').indexOf("removeCustomExercise('"+P+"0')")>=0;R.rmSet=removeCustomExercise(P+'0');
 done[P+'2']=true;done[P+'3']=true;plateState[P+'3']={side:[25]};localStorage.setItem('dj-exlog-'+P+'3',JSON.stringify([{d:T,t:'cable felt good'}]));
 R.rmBtnEmpty=html('content').indexOf("removeCustomExercise('"+P+"1')")>=0;
 R.rm=removeCustomExercise(P+'1');R.afterRm={ex:rec().ex,d1:!!done[P+'1'],d2:!!done[P+'2'],d3:!!done[P+'3'],plate2:plateState[P+'2'],note2:localStorage.getItem('dj-exlog-'+P+'2'),note3:localStorage.getItem('dj-exlog-'+P+'3'),ord:customOrderKey(T) in JSON.parse(localStorage.getItem('dj-order')||'{}')};
 R.noteName=exNameFromExlogKey(P+'2',T);
 // ── history, CSV
 renderWorkoutHistory();R.hist=html('workoutHistory');R.csv=workoutCSVRows();
 // ── a replaced day does not advance the rotation (same suggestion as a rest day)
 var recY={v:1,ex:[A],mode:'replace',at:'2026-01-01T00:00:00Z'};
 localStorage.setItem(sessKey(Y),GYM_REST.id);R.nsRest=nextSession();
 localStorage.setItem(sessKey(Y),CUSTOM_SESSION_ID);localStorage.setItem('dj-custom-'+Y,JSON.stringify(recY));R.nsCustom=nextSession();R.effY=effectiveSession(Y);
 localStorage.removeItem(sessKey(Y));localStorage.removeItem('dj-custom-'+Y);
 // ── fail loud: a malformed record is ignored (the program day), a custom pick with no record shows the program day
 localStorage.setItem('dj-custom-'+Y,JSON.stringify({v:1,ex:'x',mode:'replace',at:'t'}));R.badLoad=loadCustom(Y);R.badDay=dayObj(wdKeyOf(Y),Y)._custom||null;
 localStorage.removeItem('dj-custom-'+Y);localStorage.setItem(sessKey(Y),CUSTOM_SESSION_ID);R.orphan=dayObj(wdKeyOf(Y),Y);localStorage.removeItem(sessKey(Y));
 R.val={ok:validCustomSession({v:1,ex:['A b'],mode:'add',at:'t'}),dup:validCustomSession({v:1,ex:['A b','A b'],mode:'add',at:'t'}),mode:validCustomSession({v:1,ex:[],mode:'x',at:'t'}),
  html:validCustomSession({v:1,ex:['<b>x'],mode:'add',at:'t'}),many:validCustomSession({v:1,ex:Array.from({length:CUSTOM_MAX_EX+1},function(_,i){return 'Ex '+i}),mode:'add',at:'t'}),
  name:validCustomSession({v:1,ex:[],name:'x'.repeat(41),mode:'add',at:'t'}),was:validCustomSession({v:1,ex:[],mode:'add',was:CUSTOM_SESSION_ID,at:'t'})};
 // ── the inbox: a past date (replace, defines a new exercise, keeps the replaced pick), a merge, malformed ones
 var Y2=fmtDayKey(new Date(Date.now()-2*864e5));localStorage.setItem(sessKey(Y2),S0);
 R.t1=applySharedEntries([{id:'c-cs-1',type:'custom-session',date:Y2,mode:'replace',name:'Friends routine',exercises:[{n:'Landmine Press Partner',ld:'stack',region:reg},{n:A}]}]);
 R.inbox1={rec:rec(Y2),pick:pickedSession(Y2),user:userEx('Landmine Press Partner'),names:(dayObj(wdKeyOf(Y2),Y2).secs[C]||[]).map(function(e){return e.n}),focus:dayObj(wdKeyOf(Y2),Y2).focus};
 R.t2=applySharedEntries([{id:'c-cs-2',type:'custom-session',date:Y2,exercises:[{n:B},{n:A}]}]);R.inbox2=rec(Y2);
 var before=JSON.stringify([rec(Y2),localStorage.getItem('dj-user-exercises')]);
 R.t3=applySharedEntries([{id:'c-cs-3',type:'custom-session',date:Y2,exercises:[{n:'Mystery Machine'}]},{id:'c-cs-4',type:'custom-session',date:Y2,mode:'sideways',exercises:[{n:A}]},
  {id:'c-cs-5',type:'custom-session',date:Y2,exercises:[]},{id:'c-cs-6',type:'custom-session',date:Y2,exercises:[{n:'Bad <x>',ld:'stack',region:reg}]},{id:'c-cs-7',type:'custom-session',date:Y2,name:"Jay's",exercises:[{n:B}]}]);
 R.inboxBadSame=JSON.stringify([rec(Y2),localStorage.getItem('dj-user-exercises')])===before;
 R.imported=JSON.parse(localStorage.getItem('dj-shared-imported-ids')||'[]');
 R.tToday=applySharedEntries([{id:'c-cs-8',type:'custom-session',date:T,exercises:[{n:B}]}]);
 return R})()`;
const n=run(MOD,2026,9,26,{probe});
if(n.fatal){ok(false,'threw '+n.fatal.split('\n').slice(0,4).join(' | '));return}
const R=n.probe,C='cust';
if(R.typed<3){ok(false,'the library has fewer than 3 exercises with a typed weight ('+R.typed+')');return}
ok(R.noCustom,'with no custom workout stored, today\'s tab has no Custom tab and dayObj adds nothing');
ok(/onclick="startCustom\(\)">＋ Custom workout</.test(R.barStart)&&R.barOther==='','"＋ Custom workout" shows on today\'s tab only (#customBar is empty on the other tabs)');
ok(R.rec1&&R.rec1.v===1&&R.rec1.ex.length===0&&R.rec1.mode==='replace'&&R.rec1.was&&R.rec1.at&&R.pick1==='custom'&&R.sec1===C,'start stores {v:1, ex:[], mode:"replace", was:<the picked session>, at}, picks "custom" and opens the Custom tab: '+JSON.stringify(R.rec1));
ok(/>Custom</.test(R.seg1)&&/setSec\('cardio'\)/.test(R.seg1)&&(R.seg1.match(/setSec\(/g)||[]).length===2,'replace mode: only the Custom tab (even empty) and Cardio remain');
ok(Object.keys(R.secs1).filter(k=>k!==C&&Array.isArray(R.secs1[k])&&R.secs1[k].length).length===0,'replace mode blanks every other exercise section (warm-up and stretch included)');
ok(/id="custName"/.test(R.bar1)&&/aria-pressed="false"[^>]*>Keep today's program too/.test(R.bar1)&&/cancelCustom\(\)/.test(R.bar1),'the bar has the name field, "Keep today\'s program too" (off) and Cancel while empty');
ok(/No exercises in this custom workout yet — add the first one below\./.test(R.content1)&&/Add an exercise/.test(R.content1)&&/\+ New exercise/.test(R.content1),'the empty Custom tab says so and opens the add picker');
ok(R.afterCancel.rec===null&&R.afterCancel.pick===R.rec1.was,'Cancel while empty deletes the record and restores the replaced pick ('+R.afterCancel.pick+')');
ok(R.listHasA&&R.recA&&R.recA.ex.join()===R.A&&R.nameA===R.A&&R.idsA.length===1&&/cust0$/.test(R.idsA[0]),'a library pick from the search list is added as card '+(R.idsA||[])[0]);
ok(!/toggleSwap\('[a-z]+cust0'\)/.test(R.cardA),'a custom card has no ⇄ swap');
ok(/>Save \+ add</.test(R.form),'the new-exercise form says "Save + add" here');
ok(R.recNew.ex.join('|')===R.A+'|Partner Sled Push'&&R.userEx.includes('Partner Sled Push'),'"+ New exercise" stores the exercise in dj-user-exercises and appends it');
ok(R.dupAdd===false,'an exercise already in today\'s workout is not added twice');
ok(R.set&&R.set.exercise===R.A&&R.set.day===R.idsA[0].slice(0,3)&&!('slot' in R.set)&&!('swapFor' in R.set)&&R.set.weight===40&&R.set.reps===6,'a set is an ordinary dj-workout-log row: day = the weekday, no slot: '+JSON.stringify(R.set));
ok(R.setAfter.drops&&R.setAfter.drops.length===1&&R.setAfter.drops[0].weight===30&&R.setAfter.drops[0].reps===8&&/↘ /.test(R.setList),'a drop set attaches to it');
ok(R.nameSaved==='Friends routine'&&R.focusNamed==='Friends routine','the name is trimmed, stored and becomes the day\'s title');
ok(/apostrophes/.test(R.nameBad)&&R.nameKept==='Friends routine','a name the validator refuses says why and keeps the stored one');
ok(R.ctx.custom==='Friends routine'&&R.ctx.sess==='custom'&&R.ctx.lifts.some(l=>l.slot===C+'0'&&l.exercise===R.A),'replace mode: the workout context says custom (its name) and lists the custom lifts');
ok(R.add.rec.mode==='add'&&!('was' in R.add.rec)&&R.add.pick===R.rec1.was&&R.add.secs[C].length===2&&Object.keys(R.add.secs).some(k=>k!==C&&(R.add.secs[k]||[]).length)&&/aria-pressed="true"/.test(R.add.bar),'"Keep today\'s program too": mode add, the replaced pick is back, the program\'s sections return beside the Custom tab');
ok(!('custom' in R.ctxAdd)&&R.ctxAdd.lifts.some(l=>l.slot===C+'0'),'add mode: the context is the program session\'s (no custom flag) plus the custom lifts');
ok(R.rep.rec.mode==='replace'&&R.rep.rec.was===R.rec1.was&&R.rep.pick==='custom','toggling back to replace stores the pick in `was` again');
ok(R.chip.rec&&R.chip.rec.mode==='add'&&R.chip.pick===R.rec1.was&&R.chip.hasCust===2,'a session chip leaves replace mode and deletes nothing (the custom exercises stay beside the session)');
ok(R.ordBefore&&R.ordBefore.order.join()==='1,0'&&R.ordAfter&&R.ordAfter.order.join()==='1,0,2'&&R.ordAfter.sig[2]===R.B&&R.idsOrd.map(x=>x.slice(-1)).join('')==='102','a stored custom order (per date) is extended by an add, so the reorder survives: '+JSON.stringify(R.ordAfter));
ok(!R.rmBtnSet&&R.rmSet===false&&R.rmBtnEmpty,'✕ Remove shows only on a card with no set and no note; a card with a set is refused');
ok(R.rm&&R.afterRm.ex.join('|')===[R.A,R.B,R.Cn].join('|')&&R.afterRm.d1&&R.afterRm.d2&&!R.afterRm.d3&&R.afterRm.plate2&&R.afterRm.plate2.side[0]===25&&/cable felt good/.test(R.afterRm.note2||'')&&R.afterRm.note3===null&&!R.afterRm.ord,'remove re-keys the later cards (checkmarks, plate pick, live note move up one) and drops the date\'s stored order');
ok(R.noteName===R.Cn,'a live note on a custom card resolves to its exercise (exNameFromExlogKey)');
ok(/· Friends routine<\/span>/.test(R.hist),'workout history labels the date with the custom workout\'s name');
const ci=R.csv.findIndex(r=>r[0]==='CUSTOM WORKOUTS:');
ok(ci>0&&R.csv[ci+1].join()==='Date,Name,Mode,Exercises'&&R.csv.slice(ci+2).some(r=>r[1]==='Friends routine'&&r[2]==='replace'&&r[3]===[R.A,R.B,R.Cn].join('; ')),'the CSV has a CUSTOM WORKOUTS block (Date, Name, Mode, Exercises)');
ok(R.nsCustom===R.nsRest&&R.effY==='custom','a replaced day does not advance the rotation (the suggestion skips it like a rest day: '+R.nsCustom+')');
ok(R.badLoad===null&&R.badDay===null&&n.errors.some(e=>/dj-custom-\d{4}-\d{2}-\d{2} ignored: ex must be a list/.test(e)),'a malformed stored record is ignored with a console error');
ok(!R.orphan._custom&&R.orphan._sess!=='custom'&&n.errors.some(e=>/is "custom" but dj-custom-.* holds no custom workout/.test(e)),'a "custom" pick with no record shows the program day, with a console error');
const v=R.val;
ok(v.ok===null&&/twice/.test(v.dup)&&/mode must be/.test(v.mode)&&/2–60 character/.test(v.html)&&/at most 30/.test(v.many)&&/40 characters/.test(v.name)&&/was must/.test(v.was),'validCustomSession rejects duplicates, a bad mode, unsafe names, too many exercises, a long name and was = custom');
const i1=R.inbox1;
ok(i1.rec&&i1.rec.mode==='replace'&&i1.rec.name==='Friends routine'&&i1.rec.ex.join('|')==='Landmine Press Partner|'+R.A&&i1.rec.src==='c'&&i1.pick==='custom'&&i1.rec.was===R.rec1.was,'inbox custom-session on a past date: the record, the pick, and `was` = the session it replaced');
ok(i1.user&&i1.user.ld==='stack'&&i1.names.join('|')==='Landmine Press Partner|'+R.A&&i1.focus==='Friends routine','it defines the unknown exercise (dj-user-exercises) and that day resolves to the custom workout');
ok(R.inbox2.ex.join('|')==='Landmine Press Partner|'+R.A+'|'+R.B&&R.inbox2.name==='Friends routine'&&R.inbox2.mode==='replace'&&R.t2.touchedWorkout&&!R.t2.touchedSwap,'a second entry merges (new names appended, name and mode kept)');
ok(R.inboxBadSame&&['c-cs-3','c-cs-4','c-cs-5','c-cs-6','c-cs-7'].every(x=>R.imported.includes(x))
 &&n.errors.some(e=>/custom-session c-cs-3 ignored: "Mystery Machine" is not an exercise yet/.test(e))&&n.errors.some(e=>/c-cs-4 ignored: mode must be/.test(e))&&n.errors.some(e=>/c-cs-5 ignored: exercises must be a non-empty list/.test(e))
 &&n.errors.some(e=>/c-cs-6 ignored: "Bad <x>"/.test(e))&&n.errors.some(e=>/c-cs-7 ignored: the name/.test(e)),'malformed custom-session entries are skipped with a console error, marked imported, and write nothing');
ok(R.tToday&&R.tToday.touchedSwap,'a custom-session for today re-renders the day');
// a week later: the set logged in the custom workout drives that exercise's target and "last" line
const later=run(MOD,2026,10,2,{seed:[...n.store],probe:`(function(){var R={},T=localDayKey(),wd=wdKeyOf(T),A=${JSON.stringify(R.A)};setDay(wd);
 R.top=lastTopSetByName(A);R.t=targetFor(A,'main');R.build=progPhase>=BUILD_PHASE;
 startCustom();addCustomExercise(A);R.card=document.getElementById('content').innerHTML;R.old=JSON.parse(localStorage.getItem('dj-custom-2026-10-26')||'null');return R})()`});
if(later.fatal)ok(false,'the later run threw '+later.fatal.split('\n')[0]);
else{const L=later.probe;
 ok(L.top&&L.top.weight===40&&L.top.reps===6,'a week later the custom workout\'s set is '+R.A+'\'s last top set (40 × 6; the drop is not)');
 if(L.build)ok(L.t&&L.t.kind==='beat-reps'&&L.t.weight===40,'its target follows it: '+(L.t&&L.t.text));
 ok(/last: 40[^<]*×6</.test(L.card)&&/🎯/.test(L.card)===L.build,'the card in a new custom workout shows "last: 40…×6" and the target');
 ok(L.old&&L.old.name==='Friends routine','the earlier date keeps its own record (never pruned)')}
const bad=run(MOD,2026,9,26,{patch:s=>s.replace('(function sanityCheck(){','GYM_SESSIONS.push(Object.assign({},GYM_SESSIONS[0],{id:CUSTOM_SESSION_ID}));(function sanityCheck(){')});
ok(!bad.fatal&&bad.errors.some(e=>/is reserved for the custom workout/.test(e)),'sanityCheck fail-louds when a program session uses the reserved id');
};

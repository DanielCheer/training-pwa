/* Public harness section — add / remove an exercise on a programmed day (v147). On today's tab every card of an
   editable section (EDIT_SECS: not check-only, not cardio, not the custom workout's) has a one-tap ✕ in its header,
   and "＋ Add exercise" (#addBar) sits under the cards. Both are stored per date in dj-dayedit-<date>
   {v:1, add:[{sec, n, at}], rm:[{slot, n, sess, at}]} and resolved at read time by dayObj: an add is appended to its
   section (_add), a removal marks the slot's entry (_rm) so no card id ever shifts; the removed card collapses to a
   slim "removed for today · ↩ undo" row. validDayEdit is the one validator (UI, loader, inbox `day-edit`). Runs on
   whatever data is loaded: the first editable section of today's tab with 3+ cards (picking a session when the
   weekday has none), and library exercises with a typed weight (dumbbell / stack / held). */
module.exports=({run,ok,MOD})=>{
console.log('\n=== P47. Add / remove an exercise on today\'s program (v147) ===');
/* Shared probe prelude: today's section with 3+ cards and three typed-weight library exercises not in today's workout. */
const PRE=`var R={};var T=localDayKey(),wd=wdKeyOf(T),dayMs=864e5,DK=function(n){return fmtDayKey(new Date(Date.now()-n*dayMs))},Y=DK(1);
 var html=function(id){return document.getElementById(id).innerHTML};
 var ids=function(){return (html('content').match(/id="ex-[a-z]+[0-9]+"/g)||[]).map(function(s){return s.slice(7,-1)})};
 var rec=function(dk){return JSON.parse(localStorage.getItem('dj-dayedit-'+(dk||T))||'null')};
 // prefer a section of 3+ programmed, loadable lifts (main), else any section with 3+ cards
 var look=function(){var D=dayObj(wd),any=null;for(var j=0;j<EDIT_SECS.length;j++){var s=EDIT_SECS[j],l=D.secs[s]||[];if(l.length<3)continue;
  if(l.filter(function(e){return exLibrary().has(e.n)&&ldOf(e.n)}).length>=3)return {sec:s,n:l.length};any=any||{sec:s,n:l.length}}return any};
 setDay(wd); // the snapshot epilogue leaves the last weekday open: todaysNames() reads the open tab
 var found=look(),S0=null;
 if(!found)for(var g=0;g<GYM_SESSIONS.length&&!found;g++){setGymSession(GYM_SESSIONS[g].id);found=look();if(found)S0=GYM_SESSIONS[g].id;else setGymSession('')}
 R.found=found;R.S0=S0;
 var typed=found?[...exLibrary().keys()].filter(function(n){var c=ldCfg(n);return c&&c.ph&&c.unit==='lb'&&!c.effort&&!exLibrary().get(n).hidden&&!todaysNames().has(n)}).sort():[];
 R.typed=typed.length;var A=typed[0],B=typed[1],C=typed[2];R.A=A;R.B=B;R.C=C;
 var SEC=found&&found.sec,N0=found&&found.n,P=wd+SEC,AID=wd+SEC+'add',reg=Object.keys(MUSCLE_GROUPS)[0];
 if(found){setDay(wd);setSec(SEC)}`;
const need=R=>{if(!R.found){ok(false,'no editable section on today\'s tab has 3+ cards');return false}
 if(R.typed<3){ok(false,'the library has fewer than 3 typed-weight exercises outside today\'s workout ('+R.typed+')');return false}return true};

/* ── 1–9, 11, 12, 14: nothing stored; add; new exercise; refusals; remove / undo; swap-then-remove; all removed;
   the mis-tap pop; context; CSV; malformed records ── */
const probe1=`(function(){${PRE}
 if(!found||typed.length<3)return R;
 var list=dayObj(wd).secs[SEC];R.names=list.map(function(e){return e.n});
 // 1. nothing stored
 R.content0=html('content');R.seg0=html('segrow');R.addBar0=html('addBar');R.ids0=ids();
 R.other={};var other=DAYS.map(function(d){return d.k}).find(function(k){return k!==wd});setDay(other);
 R.other.addBar=EDIT_SECS.map(function(s){setSec(s);return html('addBar')}).join('');R.other.x=EDIT_SECS.some(function(s){setSec(s);return html('content').indexOf('from today"')>=0});
 setDay(wd);setSec('cardio');R.addBarCardio=html('addBar');
 var strK=(SECTIONS.find(function(s){return s.chkOnly})||{}).k;if(strK&&(dayObj(wd).secs[strK]||[]).length){setSec(strK);R.addBarStr=html('addBar')}
 setSec(SEC);
 writeWorkoutCtx();R.ctx0=JSON.parse(localStorage.getItem('dj-workout-ctx'));R.csv0=workoutCSVRows();R.next0=nextSession();
 // 2. add from the list (a prior set of A gives it a "last" line and a target)
 localStorage.setItem('dj-workout-log',JSON.stringify([{id:'w-y',date:Y,day:wdKeyOf(Y),exercise:A,weight:77,sets:1,reps:6,ld:ldOf(A),unit:'lb'},
  {id:'w-1',date:T,day:wd,exercise:list[1].n,weight:50,sets:1,reps:6,ld:ldOf(list[1].n)}]));
 toggleAddPicker(AID);R.picker=html('addpk-'+AID);swapSearch(AID,true);
 pickSwap(AID,'list',_swapOpts[AID].list.indexOf(A));R.recA=rec();R.idsA=ids();R.seg1=html('segrow');R.cardA=html('content');
 R.rxA=(function(x){return Array.isArray(x)?(x[viewPhase]||x[0]):''})(exLibrary().get(A).rx);R.tA=targetFor(A,SEC);R.dA=dayObj(wd).secs[SEC][N0];
 document.getElementById('setw-'+P+N0).value='40';document.getElementById('setr-'+P+N0).value='6';addSet(P+N0);R.setA=loadWorkoutLog().slice(-1)[0];
 // 3. + New exercise from the add bar
 toggleAddPicker(AID);openUserExForm(AID,null);R.form=html('uxf-'+AID);
 document.getElementById('uxn-'+AID).value='Partner Band Row';document.getElementById('uxl-'+AID).value='stack';document.getElementById('uxr-'+AID).value=reg;document.getElementById('uxx-'+AID).value='';
 saveUserExercise(AID);R.recNew=rec();R.userEx=JSON.parse(localStorage.getItem('dj-user-exercises')||'[]').map(function(u){return u.n});R.newCard=exName(P+(N0+1));
 // 4. refusals: already added, already in today's program
 toggleAddPicker(AID);R.dupA=addDayExercise(A);R.dupMsg=html('swl-'+AID);R.dupProg=addDayExercise(list[0].n);
 // 5. remove a programmed card with the header ✕; the next card's checkmark and note stay
 renderContent();var h=html('content');R.xBtn=h.indexOf('aria-label="Remove '+escAttr(list[0].n)+' from today" onclick="event.stopPropagation();removeExercise(\\''+P+'0\\')">✕</button>')>=0;
 done[P+'1']=true;saveDone();localStorage.setItem('dj-exlog-'+P+'1',JSON.stringify([{d:T,t:'felt strong'}]));
 R.rm0=removeExercise(P+'0');R.rec5=rec();R.seg5=html('segrow');renderContent();R.content5=html('content');R.ids5=ids();
 R.d5=dayObj(wd).secs[SEC][0];R.next1On=!!done[P+'1'];R.note1=localStorage.getItem('dj-exlog-'+P+'1');R.name1=exName(P+'1');R.addBar5=html('addBar');
 // 6. remove a card with a set logged: the set stays, the row counts it; undo restores the card with it
 R.rm1=removeExercise(P+'1');renderContent();R.content6=html('content');R.log6=loadWorkoutLog().length;
 R.undo1=undoRemove(P+'1');renderContent();R.after6=exName(P+'1');R.sets6=setListHtml(P+'1');R.rec6=rec();R.d6=!!dayObj(wd).secs[SEC][1]._rm;
 // 7. swap then remove, and undo; a removal whose slot holds another name is inert
 var j7=-1,opts=[];for(var j=2;j<N0&&j7<0;j++){var o7=exLibrary().has(list[j].n)?swapOptions(list[j].n).filter(function(n){return !todaysNames().has(n)}):[];if(o7.length){j7=j;opts=o7}}
 R.j7=j7;R.swapTo=opts[0]||null;
 if(R.swapTo){var p7=P+j7;_swapOpts[p7]={same:opts};pickSwap(p7,'same',0);R.from7=list[j7].n;R.addOut=addDayExercise(R.from7);R.addOutMsg=html('swl-'+AID);R.addOutIn=applySharedEntries([{id:'c-de-out',type:'day-edit',date:T,add:[{n:R.from7,sec:SEC}]}]).touchedWorkout;removeExercise(p7);R.rec7=rec();R.d7=dayObj(wd).secs[SEC][j7];
  undoRemove(p7);R.after7=exName(p7);R.swapFor7=(exAt(p7)||{})._swapFor;undoSwap(p7);R.back7=exName(p7)}
 var r7=rec();localStorage.setItem('dj-dayedit-'+T,JSON.stringify({v:1,add:r7.add,rm:r7.rm.concat([{slot:SEC+'2',n:'Something Else',sess:null,at:'t'}])}));
 R.inert=!dayObj(wd).secs[SEC][2]._rm;localStorage.setItem('dj-dayedit-'+T,JSON.stringify(r7));
 // 9. the mis-tap: the last added card, clean, is un-added; one with a set is removed (kept as a row)
 addDayExercise(C);R.recC=rec();R.lenC=dayObj(wd).secs[SEC].length;
 R.popC=removeExercise(P+(N0+2));R.recPop=rec();R.lenPop=dayObj(wd).secs[SEC].length;
 R.rmA=removeExercise(P+N0);R.recRmA=rec();R.dRmA=dayObj(wd).secs[SEC][N0];
 // 11. context; 12. CSV
 writeWorkoutCtx();R.ctx1=JSON.parse(localStorage.getItem('dj-workout-ctx'));R.csv1=workoutCSVRows();
 // 8. every card of the section removed: the tab stays (no "(0)"), the undo is reachable, the day opens elsewhere
 dayObj(wd).secs[SEC].forEach(function(e,i){if(!e._rm)removeExercise(P+i)});
 renderDay();R.seg8=html('segrow');R.sec8=sec;R.content8=html('content');R.live8=liveCount(dayObj(wd).secs[SEC]);R.def8=defaultSec(dayObj(wd));
 dayObj(wd).secs[SEC].forEach(function(e,i){if(e._rm)undoRemove(P+i)});R.recUndone=rec();
 // 13. nextSession is unchanged by day edits
 R.next1=nextSession();
 // 4b. the most adds a day can hold
 var many=Array.from({length:DAY_EDIT_MAX_ADD},function(_,i){return {sec:SEC,n:'Filler '+i,at:'t'}});
 localStorage.setItem('dj-dayedit-'+T,JSON.stringify({v:1,add:many,rm:[]}));R.maxAdd=addDayExercise(B);R.maxMsg=html('swl-'+AID);
 // 14. malformed records, and every validator rejection
 localStorage.setItem('dj-dayedit-'+Y,JSON.stringify({v:1,add:'x',rm:[]}));R.badLoad=loadDayEdit(Y);R.badDay=!!dayObj(wdKeyOf(Y),Y)._edit;
 var V=function(o){return validDayEdit(Object.assign({v:1,add:[],rm:[]},o))};
 R.val={ok:V({add:[{sec:SEC,n:'A b',at:'t'}],rm:[{slot:SEC+'0',n:'A b',sess:null,at:'t'}]}),v:validDayEdit({v:2,add:[],rm:[]}),arr:validDayEdit({v:1,add:[]}),
  sec:V({add:[{sec:'cardio',n:'A b',at:'t'}]}),cust:V({add:[{sec:CUSTOM_SEC,n:'A b',at:'t'}]}),name:V({add:[{sec:SEC,n:'<b>x',at:'t'}]}),dup:V({add:[{sec:SEC,n:'A b',at:'t'},{sec:SEC,n:'A b',at:'t'}]}),
  at:V({add:[{sec:SEC,n:'A b'}]}),many:V({add:Array.from({length:DAY_EDIT_MAX_ADD+1},function(_,i){return {sec:SEC,n:'Ex '+i,at:'t'}})}),
  slot:V({rm:[{slot:'cardio0',n:'A b',sess:null,at:'t'}]}),twice:V({rm:[{slot:SEC+'0',n:'A b',sess:null,at:'t'},{slot:SEC+'0',n:'A b',sess:null,at:'t'}]}),
  sess:V({rm:[{slot:SEC+'0',n:'A b',sess:3,at:'t'}]}),rmMany:V({rm:Array.from({length:DAY_EDIT_MAX_RM+1},function(_,i){return {slot:SEC+i,n:'A b',sess:null,at:'t'}})}),obj:validDayEdit([])};
 setGymSession('');
 return R})()`;
const n=run(MOD,2026,9,26,{probe:probe1});
if(n.fatal){ok(false,'threw '+n.fatal.split('\n').slice(0,4).join(' | '));return}
const R=n.probe;
if(!need(R))return;
const S=R.found.sec,N0=R.found.n,wdP=R.ids0[0].replace(/[0-9]+$/,''),P=i=>wdP+i;
// 1
const strip=h=>h.replace(/<button type="button" class="swapbtn" aria-label="Remove [^"]* from today" onclick="event\.stopPropagation\(\);removeExercise\('[a-z]+[0-9]+'\)">✕<\/button>/g,'');
const nx=run(MOD,2026,9,26,{patch:s=>s.replace('function canRemove(e){return ','function canRemove(e){return false&&'),probe:`(function(){${PRE}return {content:found?html('content'):null,seg:found?html('segrow'):null}})()`});
ok(!nx.fatal&&nx.probe.content!==null&&strip(R.content0)===nx.probe.content&&R.seg0===nx.probe.seg,'nothing stored: today\'s cards and tabs render exactly as without day edits, apart from the header ✕');
ok((R.content0.match(/ from today" onclick="event\.stopPropagation\(\);removeExercise\(/g)||[]).length===N0&&!R.other.x,'every card of the section on today\'s tab has the ✕ (Remove … from today); no other tab has it');
ok(/toggleAddPicker\('[a-z]+add'\)">＋ Add exercise</.test(R.addBar0)&&R.other.addBar===''&&R.addBarCardio===''&&(R.addBarStr===undefined||R.addBarStr===''),'#addBar has "＋ Add exercise" on today\'s tab only — empty on other days, on Cardio'+(R.addBarStr===undefined?'':' and on Stretch'));
ok(!('removed' in R.ctx0)&&!R.ctx0.lifts.some(l=>'added' in l)&&!R.csv0.some(r=>r[0]==='DAY EDITS:'),'without day edits the workout context and the CSV are as before (no removed, no added, no DAY EDITS block)');
// 2
ok(/Add an exercise to /.test(R.picker)&&/Search all exercises/.test(R.picker)&&/\+ New exercise/.test(R.picker),'the add picker opens under the section: search, All exercises, + New exercise');
const a0=(R.recA&&R.recA.add||[])[0]||{};
ok(R.recA&&R.recA.v===1&&R.recA.add.length===1&&a0.sec===S&&a0.n===R.A&&a0.at&&R.recA.rm.length===0,'a pick is stored for today: '+JSON.stringify(R.recA));
ok(R.idsA.length===N0+1&&R.idsA[N0]===P(N0)&&R.dA&&R.dA._add&&R.dA.n===R.A,'it is appended as card '+P(N0)+' (the programmed length), every other id unchanged');
ok(R.cardA.includes('>'+R.A+'<')&&(!R.rxA||R.cardA.includes('>'+R.rxA+'<'))&&/last: 77/.test(R.cardA)&&(!R.tA||R.cardA.includes(R.tA.html)),'the added card has the library rx, its "last" line (77 × 6) and its target'+(R.tA?' ('+R.tA.text+')':''));
ok(!new RegExp("toggleSwap\\('"+P(N0)+"'\\)").test(R.cardA)&&new RegExp("removeExercise\\('"+P(N0)+"'\\)").test(R.cardA),'an added card has ✕ but no ⇄');
ok(R.setA&&R.setA.exercise===R.A&&R.setA.day===wdP.slice(0,3)&&!('slot' in R.setA)&&R.setA.weight===40&&R.setA.reps===6,'a set on it is an ordinary dj-workout-log row: '+JSON.stringify(R.setA));
ok(R.seg1.includes('('+(N0+1)+')'),'the section tab counts '+(N0+1));
// 3
ok(/>Save \+ add</.test(R.form)&&R.userEx.includes('Partner Band Row')&&R.recNew.add.map(a=>a.n).join('|')===R.A+'|Partner Band Row'&&R.newCard==='Partner Band Row','"+ New exercise" from the add bar says "Save + add", stores the exercise and appends it');
// 4
ok(R.dupA===false&&/already in today/.test(R.dupMsg)&&R.dupProg===false,'an exercise already in today\'s workout (added or programmed) is refused with a message');
ok(R.maxAdd===false&&/most one day can hold/.test(R.maxMsg),'more than DAY_EDIT_MAX_ADD adds is refused with a message');
// 5
const r5=(R.rec5&&R.rec5.rm||[])[0]||{};
ok(R.xBtn&&R.rm0&&r5.slot===S+'0'&&r5.n===R.names[0]&&r5.at&&'sess' in r5,'one tap on ✕ removes '+R.names[0]+': '+JSON.stringify(r5));
const row5=R.content5.slice(R.content5.indexOf('id="ex-'+P(0)+'"')-20,R.content5.indexOf('id="ex-'+P(1)+'"'));
ok(/class="ex rmd" id="ex-/.test(row5)&&row5.includes('<s>'+R.names[0]+'</s>')&&/removed for today</.test(row5)&&new RegExp("undoRemove\\('"+P(0)+"'\\)\">↩ undo<").test(row5)&&!/class="exb"/.test(row5)&&!/class="chk/.test(row5),'its card collapses to a slim row: struck name, "removed for today", ↩ undo, no body');
ok(R.ids5.join()===R.idsA.concat([P(N0+1)]).join()&&R.d5._rm&&R.name1===R.names[1],'no card id shifts (the removed entry stays in the list, marked _rm)');
ok(R.next1On&&/felt strong/.test(R.note1||'')&&/aria-checked="true"/.test(R.content5.slice(R.content5.indexOf('id="ex-'+P(1)+'"'))),'the next card keeps its checkmark and its note');
ok(R.seg5.includes('('+(N0+1)+')')&&!R.seg5.includes('('+(N0+2)+')'),'the tab count drops by one (live cards only)');
ok(/Add (an )?exercise/.test(R.addBar5),'the add bar stays');
// 6
ok(R.rm1&&/removed for today · 1 set stays in history</.test(R.content6)&&R.log6===3,'removing a card with a set logged keeps the set; the row says "1 set stays in history"');
ok(R.undo1&&R.after6===R.names[1]&&!R.d6&&/Set 1:/.test(R.sets6)&&!R.rec6.rm.some(x=>x.slot===S+'1'),'↩ undo brings the card back with its set');
// 7
ok(!!R.swapTo&&R.rec7.rm.some(x=>x.slot===S+R.j7&&x.n===R.swapTo)&&R.d7._rm&&R.d7._swapFor===R.from7&&R.after7===R.swapTo&&R.swapFor7===R.from7&&R.back7===R.from7&&R.addOut===false&&/was swapped out today/.test(R.addOutMsg)&&R.addOutIn===false,R.swapTo?'swap then remove: the removal names the swapped-in '+R.swapTo+' (for '+R.from7+'); undo brings the swapped card back; adding the swapped-out exercise is refused (UI and inbox)':'no card from index 2 of the section has a swap option');
ok(R.inert,'a removal whose slot holds another name is inert');
// 9
ok(R.recC.add.some(a=>a.n===R.C)&&R.lenC===N0+3&&R.popC&&!R.recPop.add.some(a=>a.n===R.C)&&!R.recPop.rm.some(x=>x.n===R.C)&&R.lenPop===N0+2,'✕ on the last added card, still clean, un-adds it (no row left)');
ok(R.rmA&&R.recRmA.rm.some(x=>x.slot===S+N0&&x.n===R.A)&&R.recRmA.add.some(a=>a.n===R.A)&&R.dRmA._rm&&R.dRmA._add,'an added card with a set is removed like any card (kept as a row, the set stays)');
// 11
const c1=R.ctx1;
ok(c1.removed&&c1.removed.length===2&&c1.removed.some(x=>x.slot===S+'0'&&x.exercise===R.names[0])&&c1.removed.some(x=>x.slot===S+N0&&x.exercise===R.A),'the workout context lists what was removed: '+JSON.stringify(c1.removed));
ok(!c1.lifts.some(l=>l.exercise===R.names[0]||l.exercise===R.A)&&(c1.lifts.find(l=>l.exercise==='Partner Band Row')||{}).added===true,'removed lifts leave lifts[]; an added lift carries added:true');
// 12
const ci=R.csv1.findIndex(r=>r[0]==='DAY EDITS:'),rows=ci>0?R.csv1.slice(ci+2).filter(r=>r.length>1&&/^\d{4}-/.test(r[0])):[];
ok(ci>0&&R.csv1[ci+1].join()==='Date,Action,Section,Exercise,Session'&&rows.some(r=>r[1]==='add'&&r[2]===S&&r[3]===R.A)&&rows.some(r=>r[1]==='remove'&&r[2]===S&&r[3]===R.names[0]),'the CSV has a DAY EDITS block (Date, Action, Section, Exercise, Session)');
// 8
ok(R.live8===0&&R.seg8.includes("setSec('"+S+"')")&&!R.seg8.includes(' (0)')&&R.def8!==S&&/undoRemove\(/.test(R.content8),'every card removed: the tab stays (no "(0)"), the undo is reachable, the day would open on another section ('+R.def8+')');
ok(R.recUndone===null||!R.recUndone.rm.length,'undoing every removal empties the removal list');
// 13
ok(R.next1===R.next0,'nextSession is the same with and without day edits ('+R.next0+')');
// 14
ok(R.badLoad===null&&!R.badDay&&n.errors.some(e=>/dj-dayedit-\d{4}-\d{2}-\d{2} ignored: add must be a list/.test(e)),'a malformed record is ignored with a console error (the day shows its program)');
const v=R.val;
ok(v.ok===null&&/v must be 1/.test(v.v)&&/rm must be a list/.test(v.arr)&&/add sec must be/.test(v.sec)&&/add sec must be/.test(v.cust)&&/2–60 character/.test(v.name)&&/added twice/.test(v.dup)&&/needs at/.test(v.at)&&/at most 30/.test(v.many)
 &&/is not a section key/.test(v.slot)&&/removed twice/.test(v.twice)&&/sess must be/.test(v.sess)&&/at most 60 removals/.test(v.rmMany)&&/not an object/.test(v.obj),'validDayEdit rejects every malformed shape: '+JSON.stringify(v).slice(0,300));

/* ── 10: reorder with an add ── */
const probe2=`(function(){${PRE}
 if(!found||typed.length<3)return R;
 var T7=fmtDayKey(new Date(Date.now()+7*dayMs));if(S0)localStorage.setItem(sessKey(T7),S0);
 var D=dayObj(wd);R.sessKey=sessionOrderKey(D,SEC);R.dateKey=dateOrderKey(T,SEC);
 moveCard(P+'0',1);R.sess1=JSON.parse(localStorage.getItem('dj-order'))[R.sessKey];
 addDayExercise(A);renderContent();R.ids1=ids();R.keys1=Object.keys(JSON.parse(localStorage.getItem('dj-order')));
 moveCard(P+N0,-1);var o=JSON.parse(localStorage.getItem('dj-order'));R.date2=o[R.dateKey];R.sess2=o[R.sessKey];R.ids2=ids();
 R.next=sectionOrder(dayObj(wd,T7),SEC,T7).join();
 addDayExercise(B);R.date3=JSON.parse(localStorage.getItem('dj-order'))[R.dateKey];R.ids3=ids();
 resetCardOrder();R.ids4=ids();R.keys4=Object.keys(JSON.parse(localStorage.getItem('dj-order')||'{}'));
 resetCardOrder();R.ids5=ids();R.keys5=Object.keys(JSON.parse(localStorage.getItem('dj-order')||'{}'));
 setGymSession('');return R})()`;
const o=run(MOD,2026,9,26,{probe:probe2});
if(o.fatal)ok(false,'reorder run threw '+o.fatal.split('\n').slice(0,3).join(' | '));
else{const Q=o.probe,k=N0,progIds=Array.from({length:N0},(_,i)=>i);
 const sessOrder=[1,0].concat(progIds.slice(2));
 ok(Q.sess1&&Q.sess1.order.join()===sessOrder.join()&&Q.ids1.join()===sessOrder.map(P).concat([P(k)]).join()&&Q.keys1.length===1,'a stored session order applies with an add: the added card comes last ('+Q.ids1.join()+')');
 ok(Q.date2&&Q.date2.order.join()===[1,0].concat(progIds.slice(2,-1),[k,N0-1]).join()&&JSON.stringify(Q.sess2)===JSON.stringify(Q.sess1),'moving a card with an add writes the per-date order ('+Q.dateKey+') and leaves the session order alone');
 ok(Q.next===sessOrder.join(),'the next date of the session still uses the session order ('+Q.next+')');
 ok(Q.date3&&Q.date3.order.length===N0+2&&Q.date3.order[N0+1]===N0+1&&Q.ids3[Q.ids3.length-1]===P(N0+1),'a second add extends the per-date order (new card last)');
 ok(Q.ids4.join()===sessOrder.map(P).concat([P(k),P(k+1)]).join()&&!Q.keys4.includes(Q.dateKey)&&Q.keys4.includes(Q.sessKey),'Reset clears the per-date order first (session order + adds)');
 ok(Q.ids5.join()===progIds.concat([k,k+1]).map(P).join()&&!Q.keys5.length,'a second Reset clears the session order too');
 ok(o.errors.length===0,'no console errors in the reorder run ('+o.errors.join(' | ')+')')}

/* ── 15: inbox day-edit; "Added last time"; 16: a custom workout that replaces the day ── */
const probe3=`(function(){${PRE}
 if(!found||typed.length<3)return R;
 var W=DK(7);if(S0)localStorage.setItem(sessKey(W),S0);var DW=dayObj(wd,W),first=DW.secs[SEC][0].n;R.first=first;
 R.t1=applySharedEntries([{id:'c-de-1',type:'day-edit',date:W,add:[{n:B,sec:SEC},{n:'Inbox Sled Drag',sec:SEC,ld:'held',region:reg}],remove:[{n:first}]}]);
 R.rec1=rec(W);R.user=userEx('Inbox Sled Drag');var D1=dayObj(wd,W);R.d1={rm:!!D1.secs[SEC][0]._rm,adds:D1.secs[SEC].filter(function(e){return e._add}).map(function(e){return e.n})};
 R.t2=applySharedEntries([{id:'c-de-2',type:'day-edit',date:W,add:[{n:B,sec:SEC}],remove:[{n:first,slot:SEC+'0'}]}]);R.rec2=rec(W);
 var before=JSON.stringify([rec(W),localStorage.getItem('dj-user-exercises')]);
 R.t3=applySharedEntries([{id:'c-de-3',type:'day-edit',date:W,remove:[{n:'Not In The Day'}]},{id:'c-de-4',type:'day-edit',date:W,add:[{n:C,sec:'cardio'}]},
  {id:'c-de-5',type:'day-edit',date:W,add:[{n:'Mystery Machine',sec:SEC}]},{id:'c-de-6',type:'day-edit',date:W},{id:'c-de-7',type:'day-edit',date:W,remove:[{n:first,slot:SEC+'1'}]},
  {id:'c-de-8',type:'day-edit',date:W,add:'x'}]);
 R.badSame=JSON.stringify([rec(W),localStorage.getItem('dj-user-exercises')])===before;R.imported=JSON.parse(localStorage.getItem('dj-shared-imported-ids')||'[]');
 // "Added last time" on today's tab: what was added to this section the last time this session was trained
 toggleAddPicker(AID);R.picker=html('addpk-'+AID);
 R.tToday=applySharedEntries([{id:'c-de-9',type:'day-edit',date:T,add:[{n:C,sec:SEC}]}]);R.todayAdds=dayObj(wd).secs[SEC].filter(function(e){return e._add}).map(function(e){return e.n});
 // 16. a custom workout replacing the day: no add bar, the adds are inert
 startCustom();R.cSec=sec;R.custSec=CUSTOM_SEC;R.cBar=html('addBar');R.cAdds=Object.keys(dayObj(wd).secs).some(function(k){return (dayObj(wd).secs[k]||[]).some(function(e){return e._add})});
 cancelCustom();setSec(SEC);R.backAdds=dayObj(wd).secs[SEC].filter(function(e){return e._add}).length;
 setGymSession('');return R})()`;
const q=run(MOD,2026,9,26,{probe:probe3});
if(q.fatal)ok(false,'inbox run threw '+q.fatal.split('\n').slice(0,3).join(' | '));
else{const Q=q.probe;
 ok(Q.rec1&&Q.rec1.add.map(a=>a.n).join('|')===R.B+'|Inbox Sled Drag'&&Q.rec1.add.every(a=>a.src==='c'&&a.sec===S)&&Q.rec1.rm.length===1&&Q.rec1.rm[0].slot===S+'0'&&Q.rec1.rm[0].n===Q.first&&Q.t1.touchedWorkout&&!Q.t1.touchedSwap,'inbox day-edit on a past date: adds, a removal found by name, stored with src "c"');
 ok(Q.user&&Q.user.ld==='held'&&Q.d1.rm&&Q.d1.adds.join('|')===R.B+'|Inbox Sled Drag','it defines the unknown exercise (dj-user-exercises), and that date resolves with the edits');
 ok(JSON.stringify(Q.rec2)===JSON.stringify(Q.rec1)&&!Q.t2.touchedWorkout,'the same edits again (by name or by slot) change nothing: idempotent');
 ok(Q.badSame&&['c-de-3','c-de-4','c-de-5','c-de-6','c-de-7','c-de-8'].every(x=>Q.imported.includes(x))
  &&q.errors.some(e=>/day-edit c-de-3 ignored: "Not In The Day" is not in/.test(e))&&q.errors.some(e=>/c-de-4 ignored: every add needs sec/.test(e))&&q.errors.some(e=>/c-de-5 ignored: "Mystery Machine" is not an exercise yet/.test(e))
  &&q.errors.some(e=>/c-de-6 ignored: nothing to add or remove/.test(e))&&q.errors.some(e=>/c-de-7 ignored: .* holds /.test(e))&&q.errors.some(e=>/c-de-8 ignored: add and remove must be lists/.test(e)),'malformed day-edit entries are skipped with a console error, marked imported, and write nothing');
 ok(/Added last time:/.test(Q.picker)&&Q.picker.includes('>'+R.B+'<'),'"Added last time" offers what was added to this section the last time this session was trained ('+R.B+')');
 ok(Q.tToday&&Q.tToday.touchedSwap&&Q.todayAdds.includes(R.C),'a day-edit for today re-renders the day');
 ok(Q.cSec===Q.custSec&&Q.cBar===''&&!Q.cAdds&&Q.backAdds===1,'a custom workout that replaces the day: no add bar, its adds are inert (they come back when it is cancelled)')}
const bad=run(MOD,2026,9,26,{probe:`(function(){var T=localDayKey();localStorage.setItem('dj-dayedit-'+T,JSON.stringify({v:1,add:[{sec:EDIT_SECS[0],n:'Ghost Lift',at:'t'}],rm:[]}));var D=dayObj(wdKeyOf(T));return (D.secs[EDIT_SECS[0]]||[]).filter(function(e){return e._add}).map(function(e){return e.n+':'+e.rx.join()})})()`});
ok(!bad.fatal&&bad.probe.join()==='Ghost Lift:'&&bad.errors.some(e=>/added "Ghost Lift" is not in the program or dj-user-exercises/.test(e)),'an added name the library lacks shows as a plain card, with a console error');
};

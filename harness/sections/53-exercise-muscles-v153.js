/* Public harness section — muscles for new exercises (v153). The body map gains a rear-delt region (deltR, back view)
   and every body-map region has a MUSCLE_GROUPS entry, so a new exercise can be tagged with any of them (sanityCheck
   fail-louds on a region without one). A custom exercise may name the other muscles it works (`regions`, never its
   primary `region`): validUserExercise checks them, regionsOf returns the primary then the others, and they weigh as a
   program exercise's later tags do — the exercise joins those regions' same-muscle swap lists after the ones whose
   primary region it is, while a custom workout's body map lights primary regions only. The picker's Edit changes one
   of DJ's own exercises in place (load type, muscles, rx); the name, `at` and `hidden` stay, so sets logged under it
   keep resolving. The inbox's custom-session and day-edit take `regions` for an exercise they define, and never re-tag
   one the library has. Runs on whatever data is loaded: the first card on today's tab with a primary region. */
module.exports=({run,ok,MOD})=>{
console.log('\n=== P53. Muscles for new exercises (v153) ===');
const probe=`(function(){var R={};var T=localDayKey(),wd=wdKeyOf(T),Y=fmtDayKey(new Date(Date.now()-864e5)),N=fmtDayKey(new Date(Date.now()+864e5));
 var J=function(x){return JSON.parse(JSON.stringify(x))},U=function(){return JSON.parse(localStorage.getItem('dj-user-exercises')||'[]')};
 R.rg=RG.deltR;R.label=RG_LABELS.deltR;R.mg=MUSCLE_GROUPS.deltR;R.missing=Object.keys(RG).filter(function(r){return !(r in MUSCLE_GROUPS)});
 R.rearIn=Object.keys(MUSCLE_GROUPS).filter(function(r){return MUSCLE_GROUPS[r].indexOf('Rear delts')>=0});
 R.svgBack=(bodySVG(1,dayMapCls(['deltR'],[])).match(/class="rg hot"/g)||[]).length;R.svgFront=(bodySVG(0,dayMapCls(['deltR'],[])).match(/class="rg hot"/g)||[]).length; // v196: bodySVG(view, clsFor)
 var found=null,tryDay=function(){var D=dayObj(wd);for(var s in D.secs){var l=D.secs[s]||[];for(var i=0;i<l.length;i++)if(l[i]&&exLibrary().has(l[i].n)&&primaryRegion(l[i].n)&&!isTimed(l[i].n))return {sec:s,i:i,n:l[i].n}}return null};
 found=tryDay();if(!found)for(var g=0;g<GYM_SESSIONS.length&&!found;g++){setGymSession(GYM_SESSIONS[g].id);found=tryDay();if(!found)setGymSession('')}
 R.found=found;if(!found)return R;
 setDay(wd);setSec(found.sec);var id=wd+found.sec+found.i,reg=primaryRegion(found.n),keys=Object.keys(MUSCLE_GROUPS);
 var other=keys.find(function(r){return r!==reg&&r!=='deltR'}),third=keys.find(function(r){return r!==reg&&r!==other&&r!=='deltR'});R.reg=reg;R.other=other;R.nKeys=keys.length;
 // the validator, and the one row builder
 var V=function(x){return validUserExercise(x)},b={n:'Zercher Carry',ld:'held',region:other};
 R.val={ok:V(Object.assign({},b,{regions:[reg,third]})),empty:V(Object.assign({},b,{regions:[]})),none:V(b),str:V(Object.assign({},b,{regions:reg})),
  unknown:V(Object.assign({},b,{regions:['nowhere']})),edited:V(Object.assign({},b,{edited:5})),prim:V(Object.assign({},b,{regions:[other]})),dup:V(Object.assign({},b,{regions:[reg,reg]}))};
 R.rowEmpty=userExRow({n:'A b',ld:'held',region:reg,regions:[],rx:'',at:'t'});R.rowBad=userExRow({n:'A b',ld:'held',region:reg,regions:'x',at:'t'});
 // an old row (v142: no regions, the front-delt tag DJ had to use) keeps loading; a set is logged under it
 localStorage.setItem('dj-user-exercises',JSON.stringify([{n:'Rear Fly Test',ld:'stack',region:'deltF',at:'2026-12-24T20:43:02.637Z'}]));
 localStorage.setItem('dj-workout-log',JSON.stringify([{id:'w-rf1',date:Y,day:wdKeyOf(Y),exercise:'Rear Fly Test',weight:55,sets:1,reps:10,ld:'stack',unit:'lb'}]));
 R.oldLoads=loadUserExercises().map(function(x){return x.n}).join();R.oldRegions=regionsOf('Rear Fly Test');
 // + New exercise: the form has an "Also works" checkbox per region; the main muscle ticked again is dropped
 toggleSwap(id);R.picker=document.getElementById('swap-'+id).innerHTML;
 openUserExForm(id,null);R.newForm=document.getElementById('uxf-'+id).innerHTML;
 document.getElementById('uxn-'+id).value='Zercher Carry';document.getElementById('uxl-'+id).value='held';document.getElementById('uxr-'+id).value=other;document.getElementById('uxx-'+id).value='';
 document.getElementById('uxs-'+id+'-'+reg).checked=true;document.getElementById('uxs-'+id+'-'+other).checked=true;
 saveUserExercise(id);R.made=J(U().find(function(x){return x.n==='Zercher Carry'})||null);R.madeNow=exName(id);
 R.madeRegions=regionsOf('Zercher Carry');R.madePrim=primaryRegion('Zercher Carry');
 // its secondary puts it in the swap list of the card's own exercise, after every exercise whose primary region that is
 undoSwap(id);var so=swapOptions(found.n);R.inSame=so.indexOf('Zercher Carry');R.firstNonPrim=so.findIndex(function(n){return primaryRegion(n)!==reg});
 // the picker: Edit beside each of DJ's own exercises, never beside a program one
 toggleSwap(id);R.list=swapListHtml(id,'');
 var li=_swapOpts[id].list,iRF=li.indexOf('Rear Fly Test');
 var prog=li.find(function(n){return !exLibrary().get(n)._user});
 R.editRF=R.list.indexOf('openUserExEdit(\\''+id+'\\',\\'list\\','+iRF+')')>=0;R.editProg=R.list.indexOf('aria-label="Edit '+escAttr(prog)+'"')<0;
 // Edit: prefilled, no name box; a bad save says why and writes nothing
 var u0=U().find(function(x){return x.n==='Rear Fly Test'});u0.hidden=false;var all=U();all[0]=u0;localStorage.setItem('dj-user-exercises',JSON.stringify(all));
 openUserExEdit(id,'list',iRF);R.editForm=document.getElementById('uxf-'+id).innerHTML;R.editState=J(_userExForm[id]);
 var before=localStorage.getItem('dj-user-exercises');
 document.getElementById('uxl-'+id).value='stack';document.getElementById('uxr-'+id).value='';saveUserExercise(id);
 R.badMsg=document.getElementById('uxe-'+id).textContent;R.badSame=localStorage.getItem('dj-user-exercises')===before;
 // a good edit: rear delts, also upper back (when the data has one) and the card's region, a new rx
 var also=('upback' in MUSCLE_GROUPS)?'upback':reg;
 document.getElementById('uxr-'+id).value='deltR';document.getElementById('uxs-'+id+'-'+also).checked=true;document.getElementById('uxs-'+id+'-deltR').checked=true;document.getElementById('uxx-'+id).value='3 × 12';
 keys.forEach(function(r){if(r!==also&&r!=='deltR')document.getElementById('uxs-'+id+'-'+r).checked=false});
 saveUserExercise(id);R.edited=J(U().find(function(x){return x.n==='Rear Fly Test'}));R.count=U().length;R.saved=document.getElementById('uxf-'+id).innerHTML;R.formGone=!_userExForm[id];
 R.after={regions:regionsOf('Rear Fly Test'),prim:primaryRegion('Rear Fly Test'),ld:ldOf('Rear Fly Test'),rx:exLibrary().get('Rear Fly Test').rx,
  top:J(lastTopSetByName('Rear Fly Test')),set:J(loadWorkoutLog().find(function(e){return e.id==='w-rf1'}))};
 // edits refused: a program exercise, a name that is not stored, a field the validator rejects
 R.refProg=updateUserExercise(found.n,{ld:'stack',region:reg});R.refNone=updateUserExercise('No Such Lift',{ld:'stack',region:reg});
 R.refBad=updateUserExercise('Rear Fly Test',{ld:'stack',region:'deltR',regions:['deltR']});R.unchanged=JSON.stringify(U().find(function(x){return x.n==='Rear Fly Test'}))===JSON.stringify(R.edited);
 // a hidden exercise stays hidden through an edit
 var e0r=function(){return (U().find(function(x){return x.n==='Rear Fly Test'})||{}).regions};
 var h=U();h[0].hidden=true;localStorage.setItem('dj-user-exercises',JSON.stringify(h));
 R.hidEdit=updateUserExercise('Rear Fly Test',{ld:'stack',region:'deltR',regions:e0r()});R.hid=J(U()[0]);
 // the card's own picker offers "Edit <name>" when the card is one of DJ's exercises
 h=U();delete h[0].hidden;localStorage.setItem('dj-user-exercises',JSON.stringify(h));
 applySharedEntries([{id:'c-mx-sw',type:'swap',date:T,slot:found.sec+found.i,from:found.n,to:'Rear Fly Test'}]);
 if(_swapOpen[id])toggleSwap(id);toggleSwap(id);R.ownPicker=document.getElementById('swap-'+id).innerHTML;undoSwap(id);
 toggleSwap(id);R.progPicker=document.getElementById('swap-'+id).innerHTML;
 // inbox: custom-session + day-edit define exercises with regions; bad regions refuse the entry; a known name is never re-tagged
 applySharedEntries([
  {id:'c-mx1',type:'custom-session',date:N,mode:'replace',exercises:[{n:'Inbox Fly',ld:'stack',region:'deltR',regions:[also]},{n:'Zercher Carry'}]},
  {id:'c-mx2',type:'custom-session',date:N,exercises:[{n:'Bad Fly',ld:'stack',region:'deltR',regions:['deltR']}]},
  {id:'c-mx3',type:'day-edit',date:T,add:[{n:'Inbox Row',sec:'main',ld:'stack',region:also,regions:['deltR']}]},
  {id:'c-mx4',type:'custom-session',date:N,exercises:[{n:'Rear Fly Test',ld:'stack',region:reg,regions:[other]}]}]);
 var by=function(n){return J(U().find(function(x){return x.n===n})||null)};
 R.ibFly=by('Inbox Fly');R.ibBad=by('Bad Fly');R.ibRow=by('Inbox Row');R.ibRetag=by('Rear Fly Test');
 R.customMap=dayObj(wdKeyOf(N),N).map;R.customEx=(loadCustom(N)||{}).ex;
 setGymSession('');
 return R})()`;
const n=run(MOD,2026,9,26,{probe});
if(n.fatal){ok(false,'threw '+n.fatal.split('\n').slice(0,4).join(' | '));return}
const R=n.probe,J=JSON.stringify;
ok(R.rg&&R.rg[0]===1&&R.label==='Rear delts'&&R.svgBack===2&&R.svgFront===0,'the body map has a rear-delt region (deltR, "Rear delts") on the back view, one per shoulder');
ok(J(R.mg)===J(['Rear delts'])&&J(R.rearIn)===J(['deltR'])&&R.missing.length===0,'MUSCLE_GROUPS: "Rear delts" sits in deltR only, and every body-map region has an entry (missing: '+R.missing.join()+')');
if(!R.found){ok(false,'no card on today\'s tab has a primary region');return}
const v=R.val;
ok(v.ok===null&&v.empty===null&&v.none===null,'other muscles are optional: a list of regions, an empty list and none all validate');
ok(/must be a list/.test(v.str)&&/not a muscle on the body map/.test(v.unknown)&&/main muscle is not also/.test(v.prim)&&/each other muscle once/.test(v.dup)&&/edited must be/.test(v.edited),'the validator rejects a non-list, an unknown region, the primary repeated, a duplicate, and an edited stamp that is not text');
ok(!('regions' in R.rowEmpty)&&!('rx' in R.rowEmpty)&&R.rowBad.regions==='x','userExRow leaves out an empty list and an empty rx, and keeps anything else for the validator to see');
ok(R.oldLoads==='Rear Fly Test'&&J(R.oldRegions)===J(['deltF']),'a stored v142 row (no regions) still loads with its one region');
ok(/<div class="efl" id="uxsl-[^"]+">Also works \(optional\)<\/div>/.test(R.newForm)&&(R.newForm.match(/type="checkbox" id="uxs-/g)||[]).length===R.nKeys,'the new-exercise form has an "Also works" checkbox for every region');
ok(R.made&&R.made.region===R.other&&J(R.made.regions)===J([R.reg])&&!('rx' in R.made)&&R.madeNow==='Zercher Carry','saving stores the other muscles ticked (the main one ticked again is dropped) and swaps it in: '+J(R.made));
ok(J(R.madeRegions)===J([R.other,R.reg])&&R.madePrim===R.other,'regionsOf = the primary, then the others; primaryRegion stays the primary');
ok(R.inSame>=0&&(R.firstNonPrim<0||R.inSame>=R.firstNonPrim),'a secondary puts it in that region\'s same-muscle swap list, after the exercises whose primary region it is (at '+R.inSame+')');
ok(R.editRF&&R.editProg,'the picker list has an Edit beside DJ\'s own exercise, and none beside a program one');
ok(/Edit Rear Fly Test/.test(R.editForm)&&!/id="uxn-/.test(R.editForm)&&/The name stays/.test(R.editForm)&&/<option value="stack" selected>/.test(R.editForm)&&/<option value="deltF" selected>Front delts<\/option>/.test(R.editForm)&&/Save changes/.test(R.editForm),'Edit opens the form prefilled (load type, muscle) without a name box: the name stays');
ok(R.editState.edit===true&&R.editState.n==='Rear Fly Test'&&J(R.editState.regions)===J([]),'the edit form knows which exercise it edits');
ok(/^Pick the muscle it works\.$/.test(R.badMsg)&&R.badSame,'a bad edit says why and writes nothing');
const e=R.edited;
ok(e.n==='Rear Fly Test'&&e.region==='deltR'&&e.regions&&e.regions.length===1&&e.rx==='3 × 12'&&e.at==='2026-12-24T20:43:02.637Z'&&typeof e.edited=='string'&&e.hidden===false&&R.count===2,'a good edit rewrites the row in place: deltR, one other muscle, rx; the name, at and hidden stay, edited is stamped: '+J(e));
ok(R.formGone&&/Saved Rear Fly Test: Rear delts \+ /.test(R.saved),'after saving, the form closes and says what was saved ("'+R.saved.replace(/<[^>]*>/g,'')+'")');
ok(J(R.after.regions)===J(['deltR',e.regions[0]])&&R.after.prim==='deltR'&&R.after.ld==='stack'&&J(R.after.rx)===J(['3 × 12']),'it resolves with its new muscles and rx');
ok(R.after.top&&R.after.top.weight===55&&R.after.set&&R.after.set.exercise==='Rear Fly Test'&&R.after.set.ld==='stack','the set logged before the edit still resolves: same row, the top set stays 55 lb × 10');
ok(/not one of your exercises/.test(R.refProg)&&/not one of your exercises/.test(R.refNone)&&/main muscle is not also/.test(R.refBad)&&R.unchanged,'Edit refuses a program exercise, an unknown name and an invalid change, writing nothing');
ok(R.hidEdit===null&&R.hid.hidden===true,'a hidden exercise stays hidden through an edit');
ok(/openUserExEdit\('[^']+',null\)">Edit Rear Fly Test</.test(R.ownPicker)&&!/openUserExEdit\('[^']+',null\)/.test(R.progPicker),'a card holding one of DJ\'s exercises offers "Edit <name>" in its picker; a program card does not');
ok(R.ibFly&&R.ibFly.region==='deltR'&&R.ibFly.regions&&R.ibFly.regions.length===1&&R.ibRow&&J(R.ibRow.regions)===J(['deltR']),'inbox custom-session and day-edit store the regions of an exercise they define');
ok(R.ibBad===null&&n.errors.some(x=>/custom-session c-mx2 ignored: "Bad Fly": the main muscle is not also/.test(x)),'an inbox definition with bad regions is refused (console error, nothing stored)');
ok(R.ibRetag&&R.ibRetag.region==='deltR'&&J(R.ibRetag.regions)===J(e.regions),'the inbox never re-tags an exercise the library has (the picker\'s Edit does)');
ok(J(R.customMap)===J(['deltR',R.other])&&J(R.customEx)===J(['Inbox Fly','Zercher Carry','Rear Fly Test']),'a custom workout\'s body map lights primary regions only ('+J(R.customMap)+'): secondaries never add to it');
const other=n.errors.filter(x=>!/custom-session c-mx2 ignored/.test(x));
ok(other.length===0,'no other console errors ('+other.join(' | ')+')');
const bad=run(MOD,2026,9,26,{patch:s=>s.replace(/\n deltR:\["Rear delts"\],/,'')});
ok(!bad.fatal&&bad.errors.some(x=>/body-map region "deltR" has no MUSCLE_GROUPS entry/.test(x)),'sanityCheck fail-louds on a body-map region without a MUSCLE_GROUPS entry');
};

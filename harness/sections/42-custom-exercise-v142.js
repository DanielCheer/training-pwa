/* Public harness section — custom exercise in the swap picker (v142). DJ can create an exercise that is not in
   the program ("+ New exercise", or one from his history): stored in dj-user-exercises, it joins exLibrary()
   (search + same-muscle lists), takes the swap like any exercise, and sets logged under it carry its load type.
   validUserExercise is the one validator for the form and the loader; a malformed stored row is skipped loudly.
   Runs on whatever data is loaded: the first card on today's tab with a primary region. */
module.exports=({run,ok,MOD})=>{
console.log('\n=== P42. Custom exercise in the swap picker (v142) ===');
const probe=`(function(){var R={};var T=localDayKey(),wd=wdKeyOf(T),Y=fmtDayKey(new Date(Date.now()-864e5));
 var found=null,tryDay=function(){var D=dayObj(wd);for(var s in D.secs){var l=D.secs[s]||[];for(var i=0;i<l.length;i++)if(l[i]&&exLibrary().has(l[i].n)&&primaryRegion(l[i].n)&&!isTimed(l[i].n))return {sec:s,i:i,n:l[i].n}}return null};
 found=tryDay();if(!found)for(var g=0;g<GYM_SESSIONS.length&&!found;g++){setGymSession(GYM_SESSIONS[g].id);found=tryDay();if(!found)setGymSession('')}
 R.found=found;if(!found)return R;
 setDay(wd);setSec(found.sec);var id=wd+found.sec+found.i,slot=found.sec+found.i,reg=primaryRegion(found.n);R.reg=reg;
 // history: a chat-logged exercise the program does not know (latest set says stack)
 localStorage.setItem('dj-workout-log',JSON.stringify([{id:'w-h1',date:'2026-07-23',day:'thu',exercise:'Cable Bicep Curl',weight:30,sets:1,reps:8},
  {id:'w-h2',date:Y,day:wdKeyOf(Y),exercise:'Cable Bicep Curl',weight:42.5,sets:1,reps:6,ld:'stack',unit:'lb'}]));
 // the validator
 var V=function(x){return validUserExercise(x)};var lib0=[...programLibrary().keys()][0];
 R.val={ok:V({n:'Zercher Carry',ld:'held',region:reg}),dup:V({n:lib0.toUpperCase(),ld:'held',region:reg}),chars:V({n:'Curl <b>',ld:'stack',region:reg}),
  ld:V({n:'Zercher Carry',ld:'nope',region:reg}),region:V({n:'Zercher Carry',ld:'held',region:'nowhere'}),short:V({n:'Z',ld:'held',region:reg}),
  space:V({n:' Zercher',ld:'held',region:reg}),rx:V({n:'Zercher Carry',ld:'held',region:reg,rx:'3×5 <i>'})};
 // the picker: + New exercise, history list prefilled
 toggleSwap(id);R.picker=document.getElementById('swap-'+id).innerHTML;
 document.getElementById('swq-'+id).value='cable';var lst=swapListHtml(id,'cable');R.histList=lst;
 openUserExForm(id,0);R.form=document.getElementById('uxf-'+id).innerHTML;
 // a bad save says why and writes nothing
 document.getElementById('uxn-'+id).value='Cable Bicep Curl';document.getElementById('uxl-'+id).value='stack';document.getElementById('uxr-'+id).value='';
 saveUserExercise(id);R.badMsg=document.getElementById('uxe-'+id).textContent;R.badNone=localStorage.getItem('dj-user-exercises')===null;
 // a good save stores it and swaps it in
 document.getElementById('uxr-'+id).value=reg;document.getElementById('uxx-'+id).value='3 × 8';
 saveUserExercise(id);R.stored=JSON.parse(localStorage.getItem('dj-user-exercises')||'[]');
 var ex=dayObj(wd).secs[found.sec][found.i];R.now=ex.n;R.swapFor=ex._swapFor;R.rx=ex.rx;R.ld=ldOf('Cable Bicep Curl');
 R.inLib=exLibrary().has('Cable Bicep Curl')&&exLibrary().get('Cable Bicep Curl')._user===true;
 R.same=swapOptions(found.n).indexOf('Cable Bicep Curl')>=0;R.search=[...exLibrary().keys()].indexOf('Cable Bicep Curl')>=0;
 R.histGone=historyOnlyExercises().every(function(h){return h.n!=='Cable Bicep Curl'});
 renderContent();R.card=document.getElementById('content').innerHTML;R.last=lastLine(id);R.target=targetLine('Cable Bicep Curl');
 // a set logged now: the custom load type + unit, slot + swapFor
 var w=document.getElementById('setw-'+id);if(w)w.value='45';document.getElementById('setr-'+id).value='6';addSet(id);R.set=loadWorkoutLog().slice(-1)[0];
 // undo, then the inbox swaps to the custom exercise again
 undoSwap(id);R.undone=exName(id);
 applySharedEntries([{id:'c-sw-u',type:'swap',date:T,slot:slot,from:found.n,to:'Cable Bicep Curl'}]);R.inbox=exName(id);
 // hidden: out of the picker, still resolves (load type, an old date's swap)
 var u=JSON.parse(localStorage.getItem('dj-user-exercises'));u[0].hidden=true;localStorage.setItem('dj-user-exercises',JSON.stringify(u));
 R.hiddenLd=ldOf('Cable Bicep Curl');R.hiddenSame=swapOptions(found.n).indexOf('Cable Bicep Curl')<0;R.hiddenSearch=swapListHtml(id,'cable').indexOf('>Cable Bicep Curl<')<0;
 R.hiddenResolves=exName(id)==='Cable Bicep Curl';
 // a malformed stored row is skipped (console error); the good one still loads
 u.push({n:'Bad <x>',ld:'stack',region:reg,at:'x'},'junk');localStorage.setItem('dj-user-exercises',JSON.stringify(u));
 R.loaded=loadUserExercises().map(function(x){return x.n});
 setGymSession('');
 return R})()`;
const n=run(MOD,2026,9,26,{probe});
if(n.fatal){ok(false,'threw '+n.fatal.split('\n').slice(0,4).join(' | '));return}
const R=n.probe;
if(!R.found){ok(false,'no card on today\'s tab has a primary region');return}
const v=R.val;
ok(v.ok===null,'a well-formed custom exercise validates');
ok(/already an exercise/.test(v.dup)&&/letters, numbers/.test(v.chars)&&/loaded/.test(v.ld)&&/muscle/.test(v.region)&&/2–60/.test(v.short)&&/2–60/.test(v.space)&&/sets × reps/.test(v.rx),'the validator rejects a case-insensitive duplicate, unsafe characters, an unknown load type or region, a bad length and a bad rx note');
ok(/openUserExForm\('[^']+',null\)">\+ New exercise</.test(R.picker),'the swap picker offers "+ New exercise"');
ok(/From your history/.test(R.histList)&&/>Cable Bicep Curl</.test(R.histList),'an exercise only in the history is offered under "From your history"');
ok(/value="Cable Bicep Curl"/.test(R.form)&&/<option value="stack" selected>Cable \/ stack machine<\/option>/.test(R.form)&&/<option value="" selected>Pick one<\/option><option value="chest"|uxr-/.test(R.form),'its form is prefilled with the name and the load type of its latest set (DJ picks the muscle)');
ok(/^Pick the muscle it works\.$/.test(R.badMsg)&&R.badNone,'a save without a muscle says why and stores nothing');
ok(R.stored.length===1&&R.stored[0].n==='Cable Bicep Curl'&&R.stored[0].ld==='stack'&&R.stored[0].region===R.reg&&R.stored[0].rx==='3 × 8'&&R.stored[0].at,'the exercise is stored in dj-user-exercises: '+JSON.stringify(R.stored[0]));
ok(R.now==='Cable Bicep Curl'&&R.swapFor===R.found.n,'saving swaps it into the slot (swapped for '+R.swapFor+')');
ok(R.inLib&&R.search&&R.same&&R.histGone,'it joins the library: search, the same-muscle list ("'+R.reg+'"), and it leaves "From your history"');
ok(R.ld==='stack','its load type resolves through ldOf');
ok(/last: 42\.5lb×6/.test(R.last)&&/beat 6 reps at this weight/.test(R.target),'the "last" line and the target come from its history');
ok(R.set&&R.set.exercise==='Cable Bicep Curl'&&R.set.ld==='stack'&&R.set.unit==='lb'&&R.set.slot===R.found.sec+R.found.i&&R.set.swapFor===R.found.n,'a set logged under it carries ld stack, unit lb, slot and swapFor');
ok(R.undone===R.found.n&&R.inbox==='Cable Bicep Curl','undo restores the program exercise; an inbox `swap` to the custom exercise applies');
ok(R.hiddenLd==='stack'&&R.hiddenSame&&R.hiddenSearch&&R.hiddenResolves,'a hidden custom exercise leaves the picker but still resolves (load type, an applied swap)');
ok(R.loaded.join()==='Cable Bicep Curl'&&n.errors.some(e=>/dj-user-exercises\[1\] ignored/.test(e))&&n.errors.some(e=>/dj-user-exercises\[2\] ignored/.test(e)),'malformed stored rows are skipped with a console error');
const bad=run(MOD,2026,9,26,{patch:s=>s.replace('"bw":{"pick":"Bodyweight",','"bw":{') /* v187: LOAD_TYPES is JSON in SHARED */});
ok(!bad.fatal&&bad.errors.some(e=>/LOAD_TYPES\.bw needs a pick label/.test(e)),'sanityCheck fail-louds on a load type without a pick label');
};

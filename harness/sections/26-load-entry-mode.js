/* Public harness section — typed total on plate types (v135). A plate-loaded exercise logs its weight
   through the plate picker or a typed total box. The load type's `entry` picks the default (the EZ bar
   defaults to the typed total), each exercise remembers the mode last used (dj-load-mode), and both
   modes store the TOTAL in `weight` — the typed one without a plate stack. Runs on whatever data is
   loaded: it uses the first exercise whose load type defaults to the typed total, and the first one that
   defaults to the plates, putting each on today's tab through the session picker when needed. */
module.exports=({run,ok,MOD})=>{
console.log('\n=== P26. Typed total on plate types ===');
const probe=`(function(){var R={};
 var names=Object.keys(LD_BY_NAME);
 R.totName=names.find(function(n){return loadModeFor(n)==='total'})||null;
 R.plName=names.find(function(n){return loadModeFor(n)==='plates'})||null;
 R.totLd=R.totName?ldOf(R.totName):null;
 R.nonPlate=names.find(function(n){return !(ldCfg(n)||{}).plates})||null;
 R.nonPlateMode=R.nonPlate?loadModeFor(R.nonPlate):'none';
 var wd=wdKeyOf(localDayKey());
 // put NAME on today's tab: the weekday's own day, else a session that carries it. Returns its card id.
 var place=function(name){var find=function(){var D=dayObj(wd);for(var s in D.secs){var l=D.secs[s]||[];for(var i=0;i<l.length;i++)if(l[i]&&l[i].n===name)return {sec:s,i:i}}return null};
  var f=find();if(!f){var S=GYM_SESSIONS.find(function(x){return Object.keys(x.secs).some(function(s){return (x.secs[s]||[]).some(function(e){return e&&e.n===name})})});if(!S)return null;setGymSession(S.id);f=find()}
  if(!f)return null;setDay(wd);setSec(f.sec);return wd+f.sec+f.i};
 if(R.totName){var c=ldCfg(R.totName),base=baseFor(R.totName);
  R.hintWant=base+' lb '+c.lbl+' + '+(c.dbl?rnd1((50-base)/2)+'/side':rnd1(50-base));
  R.hint50=totalHintText(R.totName,50);R.hintEmpty=totalHintText(R.totName,null);R.hintUnder=totalHintText(R.totName,base-5);
  var id=place(R.totName);R.placed=!!id;
  if(id){var h=document.getElementById('content').innerHTML;
   R.typedBox=h.indexOf('id="setw-'+id+'"')>=0&&h.indexOf('placeholder="total weight (lb)"')>=0;
   R.noPanel=h.indexOf('id="pl-'+id+'"')<0;R.toPlates=h.indexOf("plateMode('"+id+"')")>=0;
   // empty weight: nothing is logged
   var n0=loadWorkoutLog().length;document.getElementById('setr-'+id).value='8';document.getElementById('setw-'+id).value='';addSet(id);
   R.emptyRefused=loadWorkoutLog().length===n0;
   document.getElementById('setw-'+id).value='50';document.getElementById('setr-'+id).value='8';addSet(id);
   R.set=loadWorkoutLog().slice(-1)[0];
   // the toggle sticks per exercise, across a re-render
   plateMode(id);R.storedPlates=JSON.parse(localStorage.getItem('dj-load-mode')||'{}')[R.totName];
   R.panelAfter=document.getElementById('loginp-'+id).innerHTML.indexOf('id="pl-'+id+'"')>=0;
   renderContent();R.panelSticks=document.getElementById('content').innerHTML.indexOf('id="pl-'+id+'"')>=0;
   typeMode(id);R.storedTotal=JSON.parse(localStorage.getItem('dj-load-mode')||'{}')[R.totName];
   renderContent();var h2=document.getElementById('content').innerHTML;
   R.totalSticks=h2.indexOf('id="setw-'+id+'"')>=0&&h2.indexOf('id="pl-'+id+'"')<0;
   R.prefill=h2.indexOf('value="50" oninput="totalHint(')>=0}
  setGymSession('')}
 if(R.plName){var id2=place(R.plName);R.plPlaced=!!id2;
  if(id2){var h3=document.getElementById('content').innerHTML;
   R.plPanel=h3.indexOf('id="pl-'+id2+'"')>=0;R.toggleVisible=h3.indexOf("<span onclick=\\"typeMode('"+id2+"')\\" style=\\"color:var(--accent);cursor:pointer\\">⌨ type total</span>")>=0;
   typeMode(id2);renderContent();R.plTyped=document.getElementById('content').innerHTML.indexOf('id="setw-'+id2+'"')>=0;
   document.getElementById('setw-'+id2).value='135';document.getElementById('setr-'+id2).value='5';addSet(id2);
   var s2=loadWorkoutLog().slice(-1)[0];R.plSet={w:s2.weight,plates:s2.plates===undefined}}
  setGymSession('')}
 return R})()`;
const n=run(MOD,2026,9,26,{probe});
if(n.fatal){ok(false,'threw '+n.fatal.split('\n')[0]);return}
const R=n.probe;
ok(n.errors.length===0,'no console errors ('+n.errors.join(' | ')+')');
ok(R.nonPlateMode===null,'a load type without plates has no entry mode ('+R.nonPlate+')');
if(!R.totName)ok(true,'no exercise defaults to the typed total in this data (nothing more to check there)');
else{
 ok(R.hint50===R.hintWant,'the hint splits a typed 50 into the bar and the plates: "'+R.hint50+'"');
 ok(/type the total/.test(R.hintEmpty)&&/^under the /.test(R.hintUnder),'an empty box asks for the total; a total under the bar says so ("'+R.hintEmpty+'" / "'+R.hintUnder+'")');
 if(!R.placed)ok(false,R.totName+' is on no weekday or session to put on today\'s tab');
 else{
  ok(R.typedBox&&R.noPanel&&R.toPlates,R.totName+' renders the typed total box with "⊞ use plates", not the plate panel');
  ok(R.emptyRefused,'an empty total logs nothing');
  ok(R.set&&R.set.exercise===R.totName&&R.set.weight===50&&R.set.reps===8&&R.set.plates===undefined&&R.set.unit==='lb'&&R.set.ld===R.totLd,'typing 50 × 8 logs weight 50 (the total), no plate stack ('+JSON.stringify(R.set)+')');
  ok(R.storedPlates==='plates'&&R.panelAfter&&R.panelSticks,'"use plates" switches to the panel and it sticks across a re-render');
  ok(R.storedTotal==='total'&&R.totalSticks,'"type total" switches back and sticks');
  ok(R.prefill,'the typed box starts from today\'s last logged weight');
 }}
if(!R.plName){ok(true,'no exercise defaults to the plate picker in this data');return}
if(!R.plPlaced){ok(false,R.plName+' is on no weekday or session to put on today\'s tab');return}
ok(R.plPanel&&R.toggleVisible,R.plName+' defaults to the plate panel, with a visible "⌨ type total" toggle');
ok(R.plTyped&&R.plSet.w===135&&R.plSet.plates,'switched to the typed total it sticks and logs the total (135), no plate stack');
// config guard: entry must be a known mode, on a plate type
const bad=run(MOD,2026,9,26,{patch:s=>s.replace("const LOAD_ENTRY_MODES=['plates','total'];","const LOAD_ENTRY_MODES=['plates','total'];LOAD_TYPES.stack.entry='total';LOAD_TYPES.bar.entry='typed';")});
ok(!bad.fatal&&bad.errors.some(e=>/LOAD_TYPES\.stack\.entry/.test(e))&&bad.errors.some(e=>/LOAD_TYPES\.bar\.entry/.test(e)),'sanityCheck fail-louds on an entry mode off a plate type or not in LOAD_ENTRY_MODES');
};

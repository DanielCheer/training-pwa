/* Public harness section — drop sets (v136). A set can carry drops:[{weight,reps}] — lighter runs done
   straight after it, in its unit. The target, the top set and the "last" line read only the parent set,
   so a drop never looks like a failed working set. The card adds and deletes drops in place, the history
   and the CSV show them, and the inbox takes them inline on a `workout` entry or attached to an existing
   set by `workout-drops` (retried until that set arrives). Never on a timed set. Runs on whatever data is
   loaded: it uses the first loaded (not bodyweight, not timed) exercise it can put on today's tab. */
module.exports=({run,ok,MOD})=>{
console.log('\n=== P27. Drop sets ===');
const probe=`(function(){var R={};
 var wd=wdKeyOf(localDayKey()),T=localDayKey(),Y=fmtDayKey(new Date(Date.now()-864e5));
 var place=function(name){var find=function(){var D=dayObj(wd);for(var s in D.secs){var l=D.secs[s]||[];for(var i=0;i<l.length;i++)if(l[i]&&l[i].n===name)return {sec:s,i:i}}return null};
  var f=find();if(!f){var S=GYM_SESSIONS.find(function(x){return Object.keys(x.secs).some(function(s){return (x.secs[s]||[]).some(function(e){return e&&e.n===name})})});if(!S)return null;setGymSession(S.id);f=find()}
  if(!f)return null;setDay(wd);setSec(f.sec);return wd+f.sec+f.i};
 var id=null;R.name=Object.keys(LD_BY_NAME).find(function(n){var c=ldCfg(n);if(!c||c.effort||c.optionalLoad)return false;id=place(n);if(!id)setGymSession('');return !!id})||null;
 if(!R.name)return R;R.ld=ldOf(R.name);R.perHand=!!ldCfg(R.name).perHand;
 var mk=function(i,date,w,r){return {id:'w-d'+i,date:date,day:wdKeyOf(date),exercise:R.name,weight:w,sets:1,reps:r,ld:R.ld,unit:'lb'}};
 var base=[mk(1,Y,60,6),mk(2,Y,60,3),mk(3,Y,60,4)];
 localStorage.setItem('dj-workout-log',JSON.stringify(base));
 R.tgt0=targetLine(R.name);R.top0=JSON.stringify(lastTopSetByName(R.name));R.last0=lastLine(id);
 // inbox: drops attached to existing sets; a missing target waits; malformed / timed are refused
 applySharedEntries([
  {id:'c-dr1',type:'workout-drops',date:Y,target:'w-d2',drops:[{weight:42.5,reps:6}]},
  {id:'c-dr2',type:'workout-drops',date:Y,target:'w-d3',drops:[{weight:42.5,reps:4}]},
  {id:'c-dr3',type:'workout-drops',date:Y,target:'w-later',drops:[{weight:40,reps:5}]},
  {id:'c-dr4',type:'workout-drops',date:Y,target:'w-d3',drops:[{weight:40,reps:0}]},
  {id:'c-dr5',type:'workout',date:Y,day:wdKeyOf(Y),exercise:R.name,weight:55,sets:1,reps:5,ld:R.ld,unit:'lb',drops:[{weight:45,reps:5},{weight:35,reps:6}]},
  {id:'c-dr6',type:'workout',date:Y,day:wdKeyOf(Y),exercise:R.name,weight:50,sets:1,reps:5,ld:R.ld,unit:'lb',drops:[{weight:'x',reps:5}]}]);
 var g=function(i){var e=loadWorkoutLog().find(function(x){return x.id===i});return e?JSON.parse(JSON.stringify(e)):e}; // a copy: the parsed log is shared within one task
 R.d2=g('w-d2').drops;R.d3=g('w-d3').drops;R.inline=g('c-dr5').drops;R.badInline=g('c-dr6')&&g('c-dr6').drops===undefined;
 var imp=importedIds();
 R.waits=imp.indexOf('c-dr3')<0;R.badImported=imp.indexOf('c-dr4')>=0;
 // the set arrives later: the waiting entry applies on the next sync
 var lg=loadWorkoutLog();lg.push(mk('later',Y,50,5));lg[lg.length-1].id='w-later';localStorage.setItem('dj-workout-log',JSON.stringify(lg));
 applySharedEntries([{id:'c-dr3',type:'workout-drops',date:Y,target:'w-later',drops:[{weight:40,reps:5}]}]);R.later=g('w-later').drops;
 // targets read the parent only
 R.tgt1=targetLine(R.name);R.top1=JSON.stringify(lastTopSetByName(R.name));R.last1=lastLine(id);
 R.short=fmtSetShort(g('w-d2'));R.shortBw=fmtSetShort({weight:null,reps:8,ld:'bw',drops:[{weight:null,reps:5}]});
 renderWorkoutHistory();R.hist=document.getElementById('workoutHistory').innerHTML;
 var rows=workoutCSVRows();R.head=rows[0];R.row2=rows.find(function(r){return r[2]===R.name&&r[6]===3});
 // a timed set never takes drops
 R.timed=canDrop({id:'x',sec:30,reps:null});
 localStorage.setItem('dj-workout-log',JSON.stringify(loadWorkoutLog().concat([{id:'w-tm',date:Y,day:'x',exercise:R.name,weight:null,sets:1,reps:null,sec:40}])));
 applySharedEntries([{id:'c-dr7',type:'workout-drops',date:Y,target:'w-tm',drops:[{weight:10,reps:5}]}]);R.timedDrops=g('w-tm').drops;
 // the card: log a set today, add a drop through the inline form, refuse bad reps, delete it again
 var wIn=document.getElementById('setw-'+id);if(wIn)wIn.value='60';document.getElementById('setr-'+id).value='6';
 if(!wIn&&ldCfg(R.name).plates)tapPlate(id,PLATE_SIZES[0]);
 addSet(id);var s=loadWorkoutLog().slice(-1)[0];R.setLogged=s.exercise===R.name&&s.date===T;
 R.btn=setListHtml(id).indexOf("openDrop('"+id+"','"+s.id+"')")>=0;
 openDrop(id,s.id);R.form=document.getElementById('setlist-'+id).innerHTML.indexOf('id="dw-'+s.id+'"')>=0;
 R.ownRow=(function(){var h=document.getElementById('setlist-'+id).innerHTML,f=h.indexOf('<form'),b=h.lastIndexOf("delSet('"+id+"','"+s.id+"')",f);return f>0&&b>0&&h.slice(b,f).trim().endsWith('</button></div>')&&h.slice(f).indexOf('class="efline"')>0})();
 document.getElementById('dw-'+s.id).value='42.5';document.getElementById('dr-'+s.id).value='six';addDrop(id,s.id);
 R.badErr=document.getElementById('dw-err-'+s.id).textContent;R.badKept=g(s.id).drops===undefined;
 document.getElementById('dr-'+s.id).value='6';addDrop(id,s.id);R.added=g(s.id).drops;
 R.line=document.getElementById('setlist-'+id).innerHTML;R.formClosed=!_dropForm[s.id];
 delDrop(id,s.id,0);R.afterDel=g(s.id).drops;
 setGymSession('');
 return R})()`;
const n=run(MOD,2026,9,26,{probe});
if(n.fatal){ok(false,'threw '+n.fatal.split('\n')[0]);return}
const R=n.probe;
if(!R.name){ok(false,'no loaded exercise could be put on today\'s tab to test drops on');return}
const J=JSON.stringify;
ok(J(R.d2)===J([{weight:42.5,reps:6}])&&J(R.d3)===J([{weight:42.5,reps:4}]),'workout-drops attaches 42.5×6 and 42.5×4 to the 60×3 and 60×4 sets ('+R.name+')');
ok(J(R.inline)===J([{weight:45,reps:5},{weight:35,reps:6}])&&R.badInline,'a workout entry carries valid inline drops; malformed ones are left off, the set still logs');
ok(R.waits&&J(R.later)===J([{weight:40,reps:5}]),'a workout-drops whose set is not there yet waits, then applies when it arrives');
ok(R.badImported&&J(R.d3)===J([{weight:42.5,reps:4}]),'a malformed workout-drops (0 reps) is marked imported and changes nothing');
ok(R.tgt1===R.tgt0&&R.top1===R.top0&&R.last1===R.last0,'the target, top set and last line are identical with and without drops ('+R.top1+')');
ok(R.short===(R.perHand?'60/hand×3 ↘42.5×6':'60lb×3 ↘42.5×6')&&R.shortBw==='8r ↘5r','history short form shows the drops ("'+R.short+'", "'+R.shortBw+'")');
ok(R.hist.indexOf('↘42.5×6')>=0,'the workout history lists the drop');
const di=R.head.indexOf('Drops'); // v152: a Kind column follows it
ok(di===R.head.indexOf('Flag')+1&&R.row2&&R.row2[di]==='42.5×6','the workout CSV has a Drops column after Flag ("'+(R.row2&&R.row2[di])+'")');
ok(R.timed===false&&R.timedDrops===undefined,'a timed set takes no drops (card or inbox)');
ok(R.setLogged&&R.btn&&R.form,'each set today has a ↘ button that opens the drop form');
ok(R.ownRow,'the drop form has a row of its own under the set, not a share of the row with its ↘ and × buttons');
ok(/isn't a whole number of reps/.test(R.badErr)&&R.badKept,'bad reps are refused with a reason, nothing saved ("'+R.badErr+'")');
ok(J(R.added)===J([{weight:42.5,reps:6}])&&R.formClosed&&/<span class="droptag">↘ Drop<\/span> 42\.5 lb(\/hand)? × 6 reps/.test(R.line)&&/class="dropline"/.test(R.line)&&R.line.indexOf('aria-label="Delete drop"')>=0,'a valid drop saves, the form closes, and it shows as an indented "↘ Drop 42.5 … × 6 reps" line with its own delete');
ok(R.afterDel===undefined,'deleting the only drop removes the drops field');
ok(n.errors.some(e=>/workout-drops target not found yet/.test(e))&&n.errors.some(e=>/workout-drops malformed/.test(e))&&n.errors.some(e=>/drops malformed/.test(e)),'missing, malformed and inline-malformed drops fail loud in the console');
};

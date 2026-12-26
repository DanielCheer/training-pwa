/* Public harness section — timed holds (v127). A load type with effort:'sec' logs each set as SECONDS
   (`sec`, reps null): the history, the target line, the set display, the CSV and the inbox all carry
   it, and a hold never gets the reps rule's "you hit 7 — go up" (60 s would read as 60 reps). Runs on
   whatever data is loaded: it uses the first exercise LD_BY_NAME maps to a timed load type. */
module.exports=({run,ok,MOD})=>{
console.log('\n=== P21. Timed sets log seconds ===');
const probe=`(function(){var R={};
 R.name=Object.keys(LD_BY_NAME).find(function(n){return isTimed(n)})||null;if(!R.name)return R;
 var t=ldOf(R.name),y=fmtDayKey(new Date(Date.now()-864e5)),T=localDayKey();
 localStorage.setItem('dj-workout-log',JSON.stringify([{id:'w-t1',date:y,day:wdKeyOf(y),exercise:R.name,weight:null,sets:1,reps:null,sec:60,ld:t}]));
 R.build=progPhase>=BUILD_PHASE;R.target=targetLine(R.name);
 R.short=fmtSetShort({weight:null,reps:null,sec:60,ld:t});R.eff=fmtEffort({sec:60,reps:null});R.repsEff=fmtEffort({reps:8});
 var rows=workoutCSVRows();R.head=rows[0];R.row=rows[1];
 applySharedEntries([{id:'c-t2',type:'workout',date:T,day:wdKeyOf(T),exercise:R.name,weight:null,sets:1,sec:45,ld:t}]);
 var g=loadWorkoutLog().find(function(e){return e.id==='c-t2'});R.inSec=g&&g.sec;R.inReps=g?g.reps:'missing';
 applySharedEntries([{id:'c-t3',type:'workout-update',date:T,target:'c-t2',sec:75}]);
 R.upd=(loadWorkoutLog().find(function(e){return e.id==='c-t2'})||{}).sec;
 return R})()`;
const n=run(MOD,2026,9,26,{probe});
if(n.fatal){ok(false,'threw '+n.fatal.split('\n')[0]);return}
const R=n.probe;
if(!R.name){ok(true,'no timed exercise in this data (nothing to check)');return}
ok(R.short==='60s'&&R.eff==='60 s'&&R.repsEff==='8 reps','a timed set reads "60 s" ("'+R.short+'" / "'+R.eff+'"), a reps set still reads "8 reps"');
ok(!R.build||(/beat 60 s/.test(R.target)&&!/go up|\+weight|reps at this weight/.test(R.target)),'the target for '+R.name+' says beat the time, never the reps rule'+(R.build?'':' (not in Build at this pin — no target shown)'));
const si=R.head.indexOf('Seconds');
ok(si===R.head.indexOf('Reps')+1&&R.row[si]===60,'the workout CSV has a Seconds column after Reps carrying 60');
ok(R.inSec===45&&R.inReps===null,'an inbox workout entry with sec lands as a timed set (sec 45, reps null)');
ok(R.upd===75,'a workout-update can correct the seconds ('+R.upd+')');
};

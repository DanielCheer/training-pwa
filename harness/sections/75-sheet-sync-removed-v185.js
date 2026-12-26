/* Public harness section — v185 (plan decision 2): the phone's Google Sheet sync is removed. It was dormant (no
   URL on the phone) and its URL was a bearer credential that rode in every device push and every dated snapshot.
   The keys it left are removed once (a migration recorded in dj-migrations), End Workout and Review meals no longer
   post anywhere but the PC, and the foreground sync no longer fetches server-synced.json. */
module.exports=({run,ok,MOD})=>{
console.log('\n=== P75. Google Sheet sync removed; its keys retired once (v185) ===');
const URL_='https://script.example/macros/s/abc/exec';
const seed=[['dj-seeded','x'],['dj-sheet-url',URL_],['dj-workout-log-synced','["w1"]'],['dj-food-synced-ids','["m1"]'],
 ['dj-workout-log',JSON.stringify([{id:'w1',date:'2026-12-26',day:'fri',exercise:'Bench Press',weight:135,sets:1,reps:6}])],
 ['dj-foodlog-2026-12-26',JSON.stringify([{id:'m1',n:'Oats',kcal:400,p:20,c:60,f:8}])]];
const probe=`(function(){var R={},urls=[];
 fetch=function(u){urls.push(String(u));return Promise.resolve({ok:false,status:404,json:function(){return Promise.resolve(null)}})};
 R.left=['dj-sheet-url','dj-workout-log-synced','dj-food-synced-ids'].filter(function(k){return localStorage.getItem(k)!==null});
 R.mig=readObj('dj-migrations')['v185-retire-sheet-keys']||null;
 R.push=Object.keys(gatherDeviceLogs().ls).filter(function(k){return /sheet|synced/.test(k)});
 R.fns=['syncToSheet','loadSheetUrl','saveSheetUrl','renderSheetUrl','syncServerSyncedIds'].filter(function(f){return typeof window[f]!=='undefined'});
 var b=document.getElementById('endWorkoutBtn');b.textContent='End Workout';endDay();R.btn=b.textContent;
 var m=document.getElementById('endMealBtn');m.textContent='Review meals';endMeals();
 lsSet('dj-sheet-url','typed again');retireSheetKeys();R.second=localStorage.getItem('dj-sheet-url');
 R.urls=urls;return R})()`;
const n=run(MOD,2026,11,26,{probe,seed,hour:20});
if(n.fatal){ok(false,'threw '+n.fatal.split('\n')[0]);return}
const R=n.probe,J=JSON.stringify;
ok(R.left.length===0,'the Sheet URL and its two dedup sets are removed at startup (left: '+J(R.left)+')');
ok(R.mig&&J(R.mig.removed)===J(['dj-sheet-url','dj-workout-log-synced','dj-food-synced-ids']),'the migration is recorded in dj-migrations with what it removed');
ok(R.push.length===0,'the device push carries no Sheet key ('+J(R.push)+')');
ok(R.fns.length===0,'the Sheet sync functions are gone ('+J(R.fns)+')');
ok(/✓ Workout saved — 1 set today · CSV backup saved/.test(R.btn),'End Workout reports the CSV backup ("'+R.btn+'")');
ok(!R.urls.some(u=>u.includes('script.')||u.includes('server-synced')),'nothing is posted to the Sheet URL by End Workout or Review meals ('+J(R.urls)+')');
ok(R.second==='typed again','the migration runs once: a later dj-sheet-url is not its business (nothing reads it)');
ok(!n.errors.length,'no console errors ('+n.errors.slice(0,2).join(' | ')+')');
};

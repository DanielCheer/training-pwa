/* Public harness section — corrupt stored data is quarantined, never overwritten (v174). Root cause: every module
   parsed localStorage as try{JSON.parse}catch{return []}, so an unreadable value read as "empty" and the next save
   wrote the empty list over it. Now app/store.js is the one reader/writer: a value that does not parse, or is not the
   shape its reader expects, is copied once to dj-corrupt-<key>-<ms>, named in a banner, and lsSet refuses writes to
   that key until it holds something else. Caches of PC state files are never quarantined (the next fetch replaces
   them). A source scan keeps every parse and key scan in app/store.js. Data-independent. */
module.exports=({run,ok,MOD,fs,path,DIR})=>{
console.log('\n=== P65. Corrupt stored data is quarantined, never overwritten (v174) ===');
const probe=`(function(){var R={},T=localDayKey(),F=todayKey();
 var copies=function(k){return keysWithPrefix(CORRUPT_NS+k+'-').map(function(c){return localStorage.getItem(c)})};
 // 1. the workout log holds '{' and a set is logged on today's card
 setDay(wdKeyOf(T));var D=dayObj(day),sk=EDIT_SECS.find(function(s){return (D.secs[s]||[]).some(function(e){return e&&ldOf(e.n)})});
 setSec(sk);var i=(D.secs[sk]||[]).findIndex(function(e){return e&&ldOf(e.n)}),id=day+sk+i;
 localStorage.setItem('dj-workout-log','{');_lsMemo.clear();
 document.getElementById('setr-'+id).value='5';document.getElementById('setw-'+id).value='100';
 addSet(id);
 R.raw=localStorage.getItem('dj-workout-log');R.copies=copies('dj-workout-log');R.reps=document.getElementById('setr-'+id).value;
 var b=document.getElementById('banner-corrupt-dj-workout-log');R.banner=b?b.textContent:'';R.bannerCls=b?b.className:'';
 R.lsSet=lsSet('dj-workout-log','[]');R.after=localStorage.getItem('dj-workout-log');
 // 2. read again (a second render, a second launch with the copy there): still one copy
 _lsMemo.clear();loadWorkoutLog();_quarantine.clear();_lsMemo.clear();var now0=Date.now;Date.now=function(){return now0()+5000};loadWorkoutLog();Date.now=now0;R.copies2=copies('dj-workout-log').length;
 // 3. a food day that parses but is not a list: a meal logged into it changes nothing
 localStorage.setItem('dj-foodlog-'+F,'{"n":"x"}');_lsMemo.clear();
 document.getElementById('mealText').value='rice';logTextMeal();
 R.food=localStorage.getItem('dj-foodlog-'+F);R.foodWhy=(document.getElementById('banner-corrupt-dj-foodlog-'+F)||{}).textContent||'';
 // 4. a weigh-in into an unreadable log; a record (object) reader
 localStorage.setItem('dj-bw-log','[1,');localStorage.setItem('dj-plate-base','[]');_lsMemo.clear();
 document.getElementById('bwIn').value='170';saveBW();R.bw=localStorage.getItem('dj-bw-log');
 R.base=JSON.stringify(loadBaseOverrides());saveBaseOverride('X',45);R.baseRaw=localStorage.getItem('dj-plate-base');
 // 5. a cache of a PC state file: unreadable -> null, never quarantined, overwritten by the next fetch
 localStorage.setItem('af-state','{bad');_lsMemo.clear();R.cache=loadAutofillState();R.cacheQ=isQuarantined('af-state');
 R.cacheWrite=lsSet('af-state','{"lastRun":"x"}');R.cacheBanner=!!document.getElementById('banner-corrupt-af-state').textContent;
 // 6. the key changes under the quarantine (a restore, another tab): it lifts, writes go through again
 localStorage.setItem('dj-cardio-log','oops');_lsMemo.clear();loadCardioLog();R.cardioQ=isQuarantined('dj-cardio-log');
 localStorage.setItem('dj-cardio-log','[]');_lsMemo.clear();loadCardioLog();R.cardioLifted=!isQuarantined('dj-cardio-log');R.cardioWrite=lsSet('dj-cardio-log','[{"id":"a"}]');
 // 7. Start fresh: only on confirm; the copy stays
 localStorage.setItem('dj-exlog-archive','{');_lsMemo.clear();loadNotesArchive();
 R.freshNo=startFresh('dj-exlog-archive');R.freshKeptNo=localStorage.getItem('dj-exlog-archive');
 confirm=function(){return true};location.reload=function(){R.reloaded=true};
 R.freshYes=startFresh('dj-exlog-archive');R.freshGone=localStorage.getItem('dj-exlog-archive');R.freshCopy=copies('dj-exlog-archive');
 R.freshWrite=lsSet('dj-exlog-archive','[]');
 return R})()`;
const n=run(MOD,2026,9,26,{probe});
if(n.fatal){ok(false,'threw '+n.fatal.split('\n')[0]);return}
const R=n.probe,J=JSON.stringify;
ok(R.raw==='{','a set logged into an unreadable workout log leaves the stored value as it was ('+J(R.raw)+')');
ok(J(R.copies)==='["{"]','its raw value is copied once to dj-corrupt-dj-workout-log-<ms> '+J(R.copies));
ok(/dj-workout-log could not be read/.test(R.banner)&&/not valid JSON/.test(R.banner)&&/nothing will be written over it/.test(R.banner)&&/error/.test(R.bannerCls),'a persistent banner names the key and says nothing is written over it ("'+R.banner.slice(0,80)+'…")');
ok(R.reps==='5','the reps stay typed in the card (the set was not saved)');
ok(R.lsSet===false&&R.after==='{','lsSet refuses any write to the quarantined key');
ok(R.copies2===1,'reading it again, even on a new launch, keeps one copy ('+R.copies2+')');
ok(R.food==='{"n":"x"}'&&/not a list/.test(R.foodWhy),'a food day that is not a list: a logged meal changes nothing, the banner says why');
ok(R.bw==='[1,','a weigh-in saved into an unreadable weigh-in log changes nothing');
ok(R.base==='{}'&&R.baseRaw==='[]','an object record holding a list is quarantined too: a machine base saved into it changes nothing');
ok(R.cache===null&&!R.cacheQ&&R.cacheWrite===true&&!R.cacheBanner,'a cached PC state file that does not parse reads as null, is not quarantined, and the next fetch overwrites it');
ok(R.cardioQ&&R.cardioLifted&&R.cardioWrite===true,'once the key holds something readable (a restore, another tab) the quarantine lifts and writes go through');
ok(R.freshNo===false&&R.freshKeptNo==='{','Start fresh does nothing without the owner\'s confirm');
ok(R.freshYes===true&&R.freshGone===null&&J(R.freshCopy)==='["{"]'&&R.reloaded&&R.freshWrite===true,'Start fresh on confirm: the key is removed, its copy stays, the app reloads, the key can be written again');
// the structural guard: no module parses stored JSON or scans keys itself
const files=fs.readdirSync(path.join(DIR,'app')).filter(f=>f.endsWith('.js')&&f!=='store.js');
const parse=files.filter(f=>/JSON\.parse\(\s*localStorage|localStorage\.length/.test(fs.readFileSync(path.join(DIR,'app',f),'utf8')));
ok(!parse.length,'no app module outside store.js parses localStorage or walks its keys itself ('+(parse.join(', ')||'none')+')');
const raw=files.flatMap(f=>(fs.readFileSync(path.join(DIR,'app',f),'utf8').match(/JSON\.parse\([^)]*\)/g)||[]).map(m=>f+': '+m));
ok(raw.every(m=>!/getItem/.test(m)),'every JSON.parse left in the modules reads a network answer, not storage ('+raw.length+')');
};

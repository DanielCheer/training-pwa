/* Public harness section — stale notes roll into the archive (v129). Notes live per slot
   (dj-exlog-<day><sec><idx>), not per date; End Workout used to be the only thing that archived them,
   so a skipped tap left last week's note in the box. Now, once per local day, every live note not
   written today moves to dj-exlog-archive (resolved to its exercise name for its own date), today's
   notes stay, End Workout still archives straight away, the CSV keeps archived notes, and a full
   store keeps the live note. Data-derived: the slot used is the first weekday whose Main has a lift. */
module.exports=({run,ok,MOD})=>{
console.log('\n=== P23. Notes roll over: old notes leave the slot for the archive ===');
const OLD='2026-10-22',PIN=[2026,9,26]; // Thu 10/22 note, opened on Mon 10/26
// the slot to use: the first weekday whose Main had a lift in the note's week (same choice at seed time and in the probe)
const pickSlot=`(function(){var ks=['mon','tue','wed','thu','fri','sat','sun'];for(var i=0;i<ks.length;i++){var D=dayObj(ks[i],tabDate(ks[i],'${OLD}'));if(D&&D.secs.main&&D.secs.main.length)return ks[i]}return null})()`;
const pre=run(MOD,...PIN,{probe:pickSlot});
if(pre.fatal){ok(false,'threw '+pre.fatal.split('\n')[0]);return}
const k=pre.probe;
if(!k){ok(true,'no weekday with a Main lift in this data (nothing to check)');return}
const T='2026-10-26',slot='dj-exlog-'+k+'main0';
const seed=[[slot,JSON.stringify([{d:T,t:'today note'},{d:OLD,t:'old note each side'}])],
            ['dj-exlog-'+k+'str',JSON.stringify([{d:OLD,t:'old section note'}])]];
const probe=`(function(){var R={};
 R.want=dayObj('${k}',tabDate('${k}','${OLD}')).secs.main[0].n;
 R.slot=JSON.parse(localStorage.getItem('${slot}')||'null');
 R.sec=localStorage.getItem('dj-exlog-${k}str');
 R.arch=JSON.parse(localStorage.getItem('dj-exlog-archive')||'[]');
 var rows=workoutCSVRows(),ni=rows.findIndex(function(r){return r[0]==='NOTES:'});
 R.csvNotes=ni<0?[]:rows.slice(ni+2).map(function(r){return r.join('|')});
 R.flags=correctionNotes().map(function(n){return n.exercise+'|'+n.note});
 // the real End Workout path: a set logged today on this tab, then endDay()
 localStorage.setItem('dj-workout-log',JSON.stringify([{id:'w-n1',date:localDayKey(),day:'${k}',exercise:R.want,weight:100,sets:1,reps:6}]));
 endDay();
 R.afterEnd=localStorage.getItem('${slot}');
 R.archEnd=JSON.parse(localStorage.getItem('dj-exlog-archive')||'[]').map(function(a){return a.note});
 // once per day: a stale note written later the same day waits for tomorrow's roll (End Workout still clears)
 localStorage.setItem('${slot}',JSON.stringify([{d:'${OLD}',t:'late old'}]));renderContent();
 R.sameDay=localStorage.getItem('${slot}');
 // storage full: the archive write fails → the live note stays, the quota banner names the archive
 _notesRolledDay=null;var real=localStorage.setItem;
 localStorage.setItem=function(key){if(key==='dj-exlog-archive'){var e=new Error('q');e.name='QuotaExceededError';throw e}return real.apply(this,arguments)};
 rollNotes();localStorage.setItem=real;
 R.quotaKept=localStorage.getItem('${slot}');
 R.quota=document.getElementById('banner-quota').textContent;
 return R})()`;
const n=run(MOD,...PIN,{seed,probe});
if(n.fatal){ok(false,'threw '+n.fatal.split('\n')[0]);return}
const R=n.probe,arch=R.arch.map(a=>a.slot+'|'+a.exercise+'|'+a.date+'|'+a.note);
ok(arch.includes(k+'main0|'+R.want+'|'+OLD+'|old note each side'),'the 10/22 note left '+k+'main0 for the archive under its exercise name ("'+R.want+'")');
ok(arch.includes(k+'str|'+k+'str|'+OLD+'|old section note')&&R.sec===null,'a stale section note (no slot index) is archived too, its key removed');
ok(JSON.stringify(R.slot)===JSON.stringify([{d:T,t:'today note'}]),'today\'s note stays in the slot ('+JSON.stringify(R.slot)+')');
ok(R.csvNotes.includes(OLD+'|'+R.want+'|old note each side')&&R.csvNotes.includes(T+'|'+R.want+'|today note'),'the CSV NOTES block has the archived note and the live one');
ok(R.flags.includes(R.want+'|old note each side'),'an archived units-correction note is still flagged CHECK UNITS');
ok(R.afterEnd===null&&R.archEnd.includes('today note'),'the real endDay() archives today\'s note on the trained tab straight away');
ok(R.sameDay!==null,'the roll runs once per local day (a re-render does not re-scan)');
ok(R.quotaKept!==null&&/late old/.test(R.quotaKept)&&/dj-exlog-archive/.test(R.quota),'storage full: the live note is kept and the quota banner names the archive');
};

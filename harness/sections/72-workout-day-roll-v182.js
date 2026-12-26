/* Public harness section — v182: one workout day with a roll hour (decision 9: the food day's). Before, the workout
   side rolled at midnight: a set logged at 00:10 after a late session went to the next date and weekday (its tab had
   moved), the 23:50 set stayed on the day before, and the day review counted one of them. */
module.exports=({run,ok,MOD})=>{
console.log('\n=== P72. One workout day with a roll hour (v182) ===');
const key=d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
const probe=prev=>`(function(){var R={};var W=typeof workoutDayKey=='function'?workoutDayKey:localDayKey;
 R.wd=W();R.food=todayKey();R.local=localDayKey();R.roll=typeof WORKOUT_DAY_ROLL_HOUR=='number'?WORKOUT_DAY_ROLL_HOUR:null;
 day=wdKeyOf(R.wd);
 var typed=function(id){var n=exName(id),c=LOAD_TYPES[ldOf(n)]||{};return n&&!exAt(id)._rm&&!c.plates&&!c.optionalLoad&&!c.effort&&c.ph};
 var id=null;segTabs(dayObj(day)).some(function(t){sec=t[0];id=cardIdsShown().find(function(i){return exAt(i)&&typed(i)});return !!id});
 if(!id)return {n:0};R.n=1;renderDay();
 var name=exName(id);
 localStorage.setItem('dj-workout-log',JSON.stringify([{id:'late',date:'${prev}',day:wdKeyOf('${prev}'),exercise:name,weight:50,sets:1,reps:6,ld:ldOf(name),unit:'lb'}]));
 document.getElementById('setw-'+id).value='50';document.getElementById('setr-'+id).value='5';addSet(id);
 var log=loadWorkoutLog();R.n2=log.length;R.entry=log[log.length-1];R.err=document.getElementById('setlist-'+id).innerHTML.slice(0,160);
 localStorage.setItem('dj-day-confirmed-'+todayKey(),'1');renderDayReview();R.review=document.getElementById('dayReview').innerHTML;
 return R})()`;
let n=null,R={},prev=null,next=null;
for(let i=0;i<7;i++){const d=new Date(2026,11,27+i),p=new Date(2026,11,26+i);prev=key(p);next=d;
 n=run(MOD,d.getFullYear(),d.getMonth(),d.getDate(),{probe:probe(prev),hour:0});if(n.fatal){ok(false,key(d)+' threw '+n.fatal.split('\n')[0]);return}
 R=n.probe||{};if(R.n)break}
if(!R.n){ok(false,'no day in the week from 12/26 has a card with a typed weight');return}
ok(R.roll===4,'WORKOUT_DAY_ROLL_HOUR is the food day\'s (4)');
ok(R.wd===prev&&R.food===prev&&R.local===key(next),'at 00:00 the workout day is still '+prev+' (local '+R.local+')');
ok(R.n2===2&&R.entry&&R.entry.date===prev,'a set logged at 00:00 files under '+prev+' ('+(R.entry&&R.entry.date)+'; '+R.err+')');
ok(R.entry&&R.entry.day===['sun','mon','tue','wed','thu','fri','sat'][new Date(prev+'T12:00').getDay()],'…on that date\'s weekday ('+(R.entry&&R.entry.day)+')');
ok(/2 sets/.test(R.review),'the day review counts both the 23:50 set and the 00:00 one ('+(R.review.match(/\d+ sets?[^<·]*/)||[''])[0]+')');
const at4=run(MOD,next.getFullYear(),next.getMonth(),next.getDate(),{probe:`workoutDayKey()`,hour:4});
ok(at4.probe===key(next),'at 04:00 the workout day rolls to '+key(next)+' ('+at4.probe+')');
ok(!n.errors.length,'no console errors ('+n.errors.slice(0,2).join(' | ')+')');
};

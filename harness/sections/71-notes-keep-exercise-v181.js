/* Public harness section — v181: a note remembers its exercise. Notes are stored per SLOT (day + section + index) and
   were named, when archived or exported, by what that slot resolves to then — so a note written on Bench and then the
   slot swapped to DB Press was archived as a DB Press note. Now the note stores the card's exercise at write time. */
module.exports=({run,ok,MOD})=>{
console.log('\n=== P71. Notes remember their exercise (v181) ===');
const DATES=[...Array(7)].map((_,i)=>{const d=new Date(2026,11,26+i);return [d.getFullYear(),d.getMonth(),d.getDate()]});
const probe=T=>`(function(){var R={};
 day=wdKeyOf(localDayKey());
 var opts=function(id){return swapOptions(exName(id)).filter(function(n){return !todaysNames().has(n)})};
 var pick=function(){return cardIdsShown().find(function(id){return exAt(id)&&!exAt(id)._rm&&canSwap(exAt(id))&&opts(id).length})};
 var tab=segTabs(dayObj(day)).map(function(t){return t[0]}).find(function(k){sec=k;return pick()});
 if(!tab)return {n:0};sec=tab;renderDay();R.n=1;
 var id=pick(),before=exName(id),to=opts(id)[0];R.before=before;R.to=to;
 // a note written before v181 (no ex) on the same slot, and one written now
 localStorage.setItem('dj-exlog-'+id,JSON.stringify([{d:'${T}',t:'legacy note'}]));
 document.getElementById('exlog-in-'+id).value='bar path drifted';saveExLog(id);
 R.stored=JSON.parse(localStorage.getItem('dj-exlog-'+id))[0];
 var t=applySharedEntries([{id:'p71-swap',type:'swap',date:'${T}',slot:swapSlot(id),from:before,to:to}]);
 R.swapped=exName(id)===to;
 var live=allWorkoutNotes();R.liveNew=(live.find(function(x){return x.note==='bar path drifted'})||{}).exercise;
 R.liveOld=(live.find(function(x){return x.note==='legacy note'})||{}).exercise;
 R.moved=archiveNotes(function(){return true});
 var arc=loadNotesArchive();R.arcNew=(arc.find(function(x){return x.note==='bar path drifted'})||{}).exercise;
 R.arcOld=(arc.find(function(x){return x.note==='legacy note'})||{}).exercise;
 // a section note (slot-less key) stores no exercise
 var sk=day+sec;document.getElementById('exlog-in-'+sk).value='section note';saveExLog(sk);
 R.secStored=JSON.parse(localStorage.getItem('dj-exlog-'+sk))[0];
 return R})()`;
let n=null,R={};
for(const [y,m,d] of DATES){const T=y+'-'+String(m+1).padStart(2,'0')+'-'+String(d).padStart(2,'0');
 n=run(MOD,y,m,d,{probe:probe(T)});if(n.fatal){ok(false,T+' threw '+n.fatal.split('\n')[0]);return}
 R=n.probe||{};if(R.n)break}
if(!R.n){ok(false,'no date in the week from 12/26 has a swappable card');return}
ok(R.stored&&R.stored.ex===R.before&&R.stored.t==='bar path drifted','a saved note stores the card\'s exercise ('+(R.stored&&R.stored.ex)+')');
ok(R.swapped,'the slot is then swapped ('+R.before+' → '+R.to+')');
ok(R.liveNew===R.before,'a live note keeps its exercise after the swap ('+R.liveNew+')');
ok(R.moved===2&&R.arcNew===R.before,'archived, the note is still the original exercise ('+R.arcNew+')');
ok(R.arcOld===R.to,'a note from before v181 (no ex) falls back to the slot resolution');
ok(R.secStored&&R.secStored.ex===undefined&&R.secStored.t==='section note','a section note stores no exercise');
ok(!n.errors.length,'no console errors ('+n.errors.slice(0,2).join(' | ')+')');
};

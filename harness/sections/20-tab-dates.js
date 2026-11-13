/* Public harness section — every day tab resolves on ITS OWN date (v127). The tabs are the DAYS week
   (it starts at DAYS[0].k) that contains today, so the FRI tab on a Thursday shows Friday's program:
   a base epoch that starts on Friday must already show on Friday's tab and on the Home week cards.
   (Before v127 every tab resolved on today's date, so on Thu 2026-11-12 the owner's Friday tab still
   showed the old split the day before the new one began.) Runs on whatever data is loaded: the probe
   inserts a test epoch from the Friday of the pinned week, cloned from the epoch before it. */
module.exports=({run,ok,MOD})=>{
console.log('\n=== P20. Day tabs resolve on their own date ===');
const PIN=[2026,9,29],FRI='2026-10-30'; // pinned Thu 2026-10-29 → the tab week's Friday
const patch=s=>s.includes('const BASE_EPOCHS')?s+`
;(function(){var F='${FRI}',prev=BASE_EPOCHS.filter(function(e){return e.from<F}).pop();
 var ep={from:F,why:prev.why,sessionPicker:prev.sessionPicker,days:prev.days.map(function(d){return Object.assign({},d,{focus:'E2 '+d.focus})})};
 var i=BASE_EPOCHS.findIndex(function(e){return e.from>F});BASE_EPOCHS.splice(i<0?BASE_EPOCHS.length:i,0,ep)})();`:s;
const probe=`(function(){var R={};var W=DAYS.map(function(d){return d.k});
 R.focus={};R.ov={};W.forEach(function(k){var t=tabDate(k),o=activeOverride(t);R.focus[k]=dayObj(k).focus;R.ov[k]=!!(o&&o.days[k])});
 R.wk=document.getElementById('wk').innerHTML;
 R.round=W.every(function(k){var t=tabDate(k);return wdKeyOf(t)===k&&t>=tabDate(W[0])&&t<=tabDate(W[6])});
 R.today=tabDate(wdKeyOf(localDayKey()))===localDayKey();
 return R})()`;
const n=run(MOD,...PIN,{patch,probe});
if(n.fatal){ok(false,'threw '+n.fatal.split('\n')[0]);return}
const R=n.probe,E2=k=>/^E2 /.test(R.focus[k]),after=['fri','sat','sun'].filter(k=>!R.ov[k]); // a dated override on a tab's own date still wins
ok(after.length&&after.every(E2),'Fri–Sun tabs (dates inside the new epoch, no override that day) show it: '+after.join('/'));
ok(!['mon','tue','wed','thu'].some(E2),'Mon–Thu tabs (dates before the epoch) keep the previous one');
ok((R.wk.match(/E2 /g)||[]).length>=after.length,'the Home week cards show the new epoch on those days');
ok(R.round&&R.today,'tabDate() gives each weekday its date inside one DAYS week, and today\'s tab is today');
// a session picked FOR Friday shows on Friday's tab from Thursday
const p=run(MOD,...PIN,{patch,probe:`(function(){if(!GYM_SESSIONS.length)return {na:1};var id=GYM_SESSIONS[0].id;localStorage.setItem('dj-session-${FRI}',id);return {got:dayObj('fri')._sess||null,want:id}})()`});
if(p.fatal){ok(false,'pick run threw '+p.fatal.split('\n')[0]);return}
ok(p.probe.na||p.probe.got===p.probe.want,'a session picked for Friday shows on the FRI tab from Thursday ('+(p.probe.got||p.probe.na&&'no sessions')+')');
// a set is stamped with today's date, so logging one on another day's tab is refused, visibly
const q=run(MOD,...PIN,{probe:`(function(){setDay('fri');var id='fri'+sec+'0';var r=document.getElementById('setr-'+id);r.value='8';
 var before=JSON.stringify(loadWorkoutLog());addSet(id);return {same:JSON.stringify(loadWorkoutLog())===before,msg:document.getElementById('setlist-'+id).innerHTML}})()`});
if(q.fatal){ok(false,'non-today log run threw '+q.fatal.split('\n')[0]);return}
ok(q.probe.same&&/today's tab \(THU\)/.test(q.probe.msg),'logging a set on the FRI tab on a Thursday adds nothing and says to use today\'s tab');
};

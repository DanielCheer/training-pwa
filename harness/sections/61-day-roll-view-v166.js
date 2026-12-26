/* Public harness section — a day roll moves the Workout tab to today and refreshes the hero (v166). Before v166 the
   roll (the app left open overnight, then foregrounded) cleared yesterday's checks but left `day`/`sec` on
   yesterday's tab, and the hero (timeline marker, countdown) had rendered once at boot. Now, if the viewed tab was
   the old today it moves to the new today at its default section and is saved; a tab picked on purpose stays; the
   hero re-renders. The clock is moved forward inside the sandbox; the foreground handler is the app's own
   (onForeground). Data-independent. */
module.exports=async({run,ok,MOD})=>{
console.log('\n=== P61. Day roll moves the Workout tab to today and refreshes the hero (v166) ===');
const probe=`(function(){var R={};
 var Base=Date,off=0;
 Date=class extends Base{constructor(){if(arguments.length===0)super(Base.now()+off);else super(...arguments)}static now(){return Base.now()+off}};
 var view=function(){var v=JSON.parse(localStorage.getItem('dj-view')||'null');return {day:day,sec:sec,saved:v}};
 var stale=function(){document.getElementById('cd').textContent='STALE';document.getElementById('tl').innerHTML='STALE'};
 document.visibilityState='visible';
 // 1. boot on today's tab, roll one day: the tab follows today
 var t0=wdKeyOf(localDayKey());setDay(t0);R.before=view();R.t0=t0;
 stale();off=864e5;onForeground();
 R.after=view();R.now=wdKeyOf(localDayKey());R.nowKey=localDayKey();R.def=defaultSec(dayObj(R.now));
 R.cd=document.getElementById('cd').textContent;R.cdWant=heroStatus(new Date());R.tl=document.getElementById('tl').innerHTML;
 R.dayrow=document.getElementById('dayrow').innerHTML;
 // 2. a tab picked on purpose (not the old today) stays where it is
 var other=DAYS.map(function(d){return d.k}).find(function(k){return k!==R.now&&k!==wdKeyOf(fmtDayKey(new Date(Date.now()+864e5)))});
 setDay(other);R.otherSec=sec;off=2*864e5;onForeground();R.kept=view();R.other=other;
 // 3. no roll, no move: a second foreground the same day changes nothing
 setDay(wdKeyOf(localDayKey()));setSec(Object.keys(dayObj(day).secs).find(function(s){return s!==defaultSec(dayObj(day))})||sec);
 var mid=view();onForeground();R.sameDay=[mid,view()];
 // 4. the first tap after midnight on yesterday's card: the tab moves, the tap marks nothing
 var y=wdKeyOf(localDayKey());setDay(y);var D=dayObj(y),sk=Object.keys(D.secs).find(function(s){return (D.secs[s]||[]).length});
 if(sk){setSec(sk);var id=y+sk+'0';off=3*864e5;chk(id);R.tap={id:id,day:day,done:JSON.stringify(done),moved:day===wdKeyOf(localDayKey())}}
 Date=Base;
 return R})()`;
const n=run(MOD,2026,9,26,{probe});
if(n.fatal){ok(false,'threw '+n.fatal.split('\n')[0]);return}
const R=n.probe,J=JSON.stringify;
ok(R.before.day===R.t0,'booted on today\'s tab ('+R.t0+')');
ok(R.after.day===R.now&&R.now!==R.t0,'after the roll the Workout tab is the new today ('+R.t0+' → '+R.after.day+')');
ok(R.after.sec===R.def,'at its default section ('+R.after.sec+')');
ok(R.after.saved&&R.after.saved.day===R.now&&R.after.saved.dayKey===R.nowKey,'and the view is saved for the new day: '+J(R.after.saved));
ok(new RegExp('<button class="on" onclick="setDay\\(\''+R.now+'\'\\)"').test(R.dayrow),'the day row marks the new today');
ok(R.cd===R.cdWant&&R.cd!=='STALE','the hero status line is re-rendered for the new date ("'+R.cd+'")');
ok(R.tl!=='STALE'&&/class="tlw/.test(R.tl),'the timeline is re-rendered');
ok(R.kept.day===R.other&&R.kept.sec===R.otherSec,'a tab picked on purpose stays where it was ('+R.other+')');
ok(J(R.sameDay[0])===J(R.sameDay[1]),'a foreground without a roll moves nothing');
if(R.tap)ok(R.tap.moved&&R.tap.done==='{}','the first tap after midnight on yesterday\'s card moves the tab to today and checks nothing ('+R.tap.done+')');
};

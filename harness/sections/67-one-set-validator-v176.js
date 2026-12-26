/* Public harness section — v176: one check for a set, on the card and in the inbox (validSetInput /
   validWorkoutEntry, mirrored by inbox.py _v_workout), and one for a weigh-in (validWeighIn). Root cause: addSet took
   parseInt of the reps box (5.5 → 5, "abc" → nothing) and any weight; the inbox stored whatever it was sent (sets: 7,
   no unit, an unknown name, a day that is not the date's weekday). (1) the card refuses a fraction, zero, text and a
   weight outside the load type's bounds, with an inline reason, the log unchanged and the reps still typed; (2) the
   inbox rejects each bad shape with a status row, derives day / ld / unit when they are left out, and an unknown
   name waits until an entry defines it (applied in the same sync); (3) weigh-ins: the box and the row edit refuse an
   out-of-range weight and a future date, and so does the inbox; (4) the one-time fill of ld / unit on old rows,
   logged, never touching a row whose name is not in the library; (5) every program exercise has a load type. */
module.exports=({run,ok,MOD})=>{
console.log('\n=== P67. One set validator, card + inbox; weigh-in bounds; ld/unit fill (v176) ===');
const probe=`(function(){var R={};var T=localDayKey(),wd=wdKeyOf(T);
 var L=function(k){return JSON.parse(localStorage.getItem(k)||'[]')};
 var place=function(name){var find=function(){var D=dayObj(wd);for(var s in D.secs){var l=D.secs[s]||[];for(var i=0;i<l.length;i++)if(l[i]&&l[i].n===name)return {sec:s,i:i}}return null};
  var f=find();if(!f){var S=GYM_SESSIONS.find(function(x){return Object.keys(x.secs).some(function(s){return (x.secs[s]||[]).some(function(e){return e&&e.n===name})})});if(!S)return null;setGymSession(S.id);f=find()}
  if(!f)return null;setDay(wd);setSec(f.sec);return wd+f.sec+f.i};
 var name=Object.keys(LD_BY_NAME).find(function(n){return LD_BY_NAME[n]==='stack'&&place(n)});R.name=name;
 var id=place(name);
 var tryIt=function(reps,w){document.getElementById('setr-'+id).value=reps;document.getElementById('setw-'+id).value=w;var n0=JSON.stringify(L('dj-workout-log'));addSet(id);
  return {same:JSON.stringify(L('dj-workout-log'))===n0,msg:document.getElementById('setlist-'+id).innerHTML,kept:document.getElementById('setr-'+id).value}};
 R.frac=tryIt('5.5','50');R.zero=tryIt('0','50');R.text=tryIt('abc','50');R.heavy=tryIt('6','5000');R.neg=tryIt('6','-20');R.nan=tryIt('6','abc');
 R.good=tryIt('6','50');R.goodRow=L('dj-workout-log').slice(-1)[0];
 // (2) the inbox
 var D='2026-12-24',W=wdKeyOf(D),base={type:'workout',date:D,exercise:name,weight:50,reps:6};
 var mk=function(id,x){return Object.assign({id:id},base,x||{})};
 var res=applySharedEntries([mk('i-ok'),mk('i-day',{day:W==='mon'?'tue':'mon'}),mk('i-sets',{sets:3}),mk('i-frac',{reps:5.5}),mk('i-heavy',{weight:5000}),
  mk('i-unit',{unit:'in'}),mk('i-ld',{ld:'bar'}),mk('i-str',{weight:'50'}),
  {id:'i-new',type:'workout',date:D,exercise:'Sled Push Test',reps:8},
  {id:'i-def',type:'custom-session',date:D,name:'Test',mode:'add',exercises:[{n:'Sled Push Test',ld:'stack',region:'quad'}]}]);
 R.res={};(res.results||[]).forEach(function(r){R.res[r.id]=r.r});
 R.status=JSON.parse(localStorage.getItem(INBOX_STATUS_KEY)||'{}');
 R.okRow=L('dj-workout-log').find(function(e){return e.id==='i-ok'})||null;
 R.newRow=L('dj-workout-log').find(function(e){return e.id==='i-new'})||null;
 R.alone=applySharedEntries([{id:'i-lone',type:'workout',date:D,exercise:'Never Defined',reps:5}]).results[0];
 // (3) weigh-ins
 var bw0=JSON.stringify(L('dj-bw-log'));
 document.getElementById('bwIn').value='1480';saveBW();R.bwHeavy={same:JSON.stringify(L('dj-bw-log'))===bw0,msg:document.getElementById('bwErr').textContent};
 document.getElementById('bwIn').value='abc';saveBW();R.bwText={same:JSON.stringify(L('dj-bw-log'))===bw0,msg:document.getElementById('bwErr').textContent};
 document.getElementById('bwIn').value='171.2';saveBW();R.bwGood=L('dj-bw-log');R.bwMsg=document.getElementById('bwErr').textContent;
 var fut=new Date();fut.setDate(fut.getDate()+3);var FD=fmtDayKey(fut);
 editBW(loadBW()[0].d);document.getElementById('bwe-d').value=FD;document.getElementById('bwe-w').value='171.2';saveBWEdit();R.bwFuture={msg:document.getElementById('bwe-err').textContent,log:L('dj-bw-log')};
 cancelBWEdit();
 R.wRes={};(applySharedEntries([{id:'b-fut',type:'weigh',date:FD,w:170},{id:'b-heavy',type:'weigh',date:'2026-12-20',w:1700},{id:'b-ok',type:'weigh',date:'2026-12-20',w:170.4}]).results||[]).forEach(function(r){R.wRes[r.id]=r.r+':'+(r.why||'')});
 return R})()`;
const n=run(MOD,2026,11,26,{probe,seed:[['dj-seeded','x']]});
if(n.fatal){ok(false,'threw '+n.fatal.split('\n')[0]);return}
const R=n.probe,J=JSON.stringify;
ok(!!R.name,'a stack exercise on a card ('+R.name+')');
for(const [k,rx] of [['frac',/reps must be a whole number/],['zero',/reps must be a whole number/],['text',/reps must be a whole number/],['heavy',/outside 0–1000 lb/],['neg',/outside 0–1000 lb/],['nan',/weight is not a number/]])
 ok(R[k].same&&/Not logged:/.test(R[k].msg)&&rx.test(R[k].msg)&&R[k].kept!=='','(1) the card refuses '+k+' with the reason, the log unchanged, the reps still typed ('+(R[k].msg.match(/Not logged:[^<]*/)||[''])[0]+')');
ok(!R.good.same&&R.goodRow&&R.goodRow.reps===6&&R.goodRow.weight===50&&R.goodRow.ld==='stack'&&R.goodRow.unit==='lb'&&R.goodRow.day===wdK(R.goodRow.date),'(1) a good set is logged with its ld, unit and day '+J(R.goodRow));
function wdK(d){return ['sun','mon','tue','wed','thu','fri','sat'][new Date(d+'T12:00:00').getDay()]}
const want={'i-ok':'applied','i-day':'rejected','i-sets':'rejected','i-frac':'rejected','i-heavy':'rejected','i-unit':'rejected','i-ld':'rejected','i-str':'rejected','i-new':'applied','i-def':'applied'};
ok(Object.keys(want).every(k=>R.res[k]===want[k]),'(2) the inbox applies the good set, rejects each bad shape '+J(R.res));
ok(Object.keys(want).every(k=>R.status[k]&&R.status[k].state===want[k]),'(2) each has a status row with its state');
ok(/day must be/.test(R.status['i-day'].why)&&/sets must be 1/.test(R.status['i-sets'].why)&&/whole number/.test(R.status['i-frac'].why)&&/outside/.test(R.status['i-heavy'].why)&&/unit must be lb/.test(R.status['i-unit'].why)&&/ld must be stack/.test(R.status['i-ld'].why)&&/not a number/.test(R.status['i-str'].why),'(2) and says why');
ok(R.okRow&&R.okRow.day===wdK('2026-12-24')&&R.okRow.ld==='stack'&&R.okRow.unit==='lb'&&R.okRow.sets===1,'(2) day, ld and unit are derived when left out '+J(R.okRow));
ok(R.newRow&&R.newRow.ld==='stack','(2) a set under a name a later entry defines waits, then applies in the same sync');
ok(R.alone&&R.alone.r==='retry'&&/not in the exercise library yet/.test(R.alone.why),'(2) a name nothing defines waits (retried, never stored) '+J(R.alone));
ok(R.bwHeavy.same&&/at most 1000 lb/.test(R.bwHeavy.msg),'(3) the weigh-in box refuses 1480 lb ('+R.bwHeavy.msg+')');
ok(R.bwText.same&&/"abc" isn't a weight/.test(R.bwText.msg),'(3) and text');
ok(R.bwGood.length===1&&R.bwGood[0].w===171.2&&R.bwMsg==='','(3) a good weigh-in saves and clears the message');
ok(/in the future/.test(R.bwFuture.msg)&&R.bwFuture.log[0].d!==undefined&&R.bwFuture.log.every(e=>e.d<='2026-12-26'),'(3) the row edit refuses a future date ('+R.bwFuture.msg+')');
ok(/^rejected:.*future/.test(R.wRes['b-fut'])&&/^rejected:.*at most/.test(R.wRes['b-heavy'])&&/^applied/.test(R.wRes['b-ok']),'(3) the inbox refuses a future and an out-of-range weigh-in '+J(R.wRes));
// (4) the one-time fill
const rows=[{id:'o1',date:'2026-11-02',day:'mon',exercise:'Barbell Row',weight:135,sets:1,reps:5},
 {id:'o2',date:'2026-11-02',day:'mon',exercise:'Box Jump',weight:24,sets:1,reps:5,ld:'box'},
 {id:'o3',date:'2026-11-02',day:'mon',exercise:'Pull-up',weight:null,sets:1,reps:8},
 {id:'o4',date:'2026-11-02',day:'mon',exercise:'Old Machine Name',weight:90,sets:7,reps:6}];
const m=run(MOD,2026,11,26,{seed:[['dj-workout-log',JSON.stringify(rows)]],probe:`(function(){var R={};R.log=JSON.parse(localStorage.getItem('dj-workout-log'));R.mig=JSON.parse(localStorage.getItem('dj-migrations')||'null');
 localStorage.setItem('dj-workout-log',JSON.stringify(R.log.concat([{id:'o5',date:'2026-11-03',day:'tue',exercise:'Barbell Row',weight:135,sets:1,reps:5}])));R.again=migrateSetLoadFields();
 R.o5=JSON.parse(localStorage.getItem('dj-workout-log')).find(function(e){return e.id==='o5'});return R})()`});
if(m.fatal){ok(false,'threw '+m.fatal.split('\n')[0]);return}
const M=m.probe,by=id=>M.log.find(e=>e.id===id);
ok(by('o1').ld==='bar'&&by('o1').unit==='lb'&&by('o2').unit==='in'&&by('o3').ld==='bw'&&by('o3').unit===undefined,'(4) old rows get their ld and unit (box → in; no weight → no unit) '+J([by('o1'),by('o2'),by('o3')]));
ok(J(by('o4'))===J(rows[3]),'(4) a row under a name not in the library is left exactly as it was');
ok(M.mig&&M.mig['v176-set-load-fields']&&M.mig['v176-set-load-fields'].ld===2&&M.mig['v176-set-load-fields'].unit===2&&J(M.mig['v176-set-load-fields'].unknown)===J({'Old Machine Name':1}),'(4) the fill is logged in dj-migrations, with the names it left '+J(M.mig));
ok(M.again===null&&M.o5.ld===undefined,'(4) it runs once: a later launch changes nothing');
// (5) every program exercise has a load type
const p=run(MOD,2026,11,26,{patch:s=>s.replace(/"Barbell Row":"bar",/,''),probe:`document.querySelector?1:1`});
ok(p.errors.some(e=>/CONFIG ERROR: The program exercise "Barbell Row" has no load type in LD_BY_NAME/.test(e)),'(5) a program exercise without a load type is a config error');
};

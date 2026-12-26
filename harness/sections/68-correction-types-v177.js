/* Public harness section — v177: correction types. Before, a set, meal, weigh-in or cardio entry sent by mistake (or a
   name typed wrong) could only be fixed by hand on the phone: the inbox could add and patch, never delete, and a
   meal count could overwrite numbers DJ typed himself. Per type: applies once (a replay changes nothing), refuses on
   an `expect` mismatch with a status row and the record untouched, and "already gone" counts as done. Plus
   exercise-update's rename (the repair for sets logged under a name the library never had) and food-update's
   ifPending (a manual meal stays manual). */
module.exports=({run,ok,MOD})=>{
console.log('\n=== P68. Correction types (v177) ===');
const D='2026-12-24',F='2026-12-26';
const seed=[['dj-workout-log',JSON.stringify([
  {id:'w1',date:D,day:'thu',exercise:'Barbell Row',weight:135,sets:1,reps:6,ld:'bar',unit:'lb'},
  {id:'w2',date:D,day:'thu',exercise:'Barbell Row',weight:135,sets:1,reps:5,ld:'bar',unit:'lb'},
  {id:'w3',date:D,day:'thu',exercise:'Seated Leg Curl',weight:90,sets:1,reps:8,unit:'lb'},
  {id:'w4',date:D,day:'thu',exercise:'Seated Leg Curl',weight:90,sets:1,reps:7,unit:'lb'},
  {id:'w5',date:D,day:'thu',exercise:'back ext',weight:25,sets:1,reps:12,ld:'bw',unit:'lb'}])],
 ['dj-user-exercises',JSON.stringify([{n:'back ext',ld:'bw',region:'lowback',at:'2026-12-01T00:00:00.000Z'}])],
 ['dj-custom-'+D,JSON.stringify({v:1,ex:['back ext','Barbell Row'],mode:'add',at:'2026-12-24T10:00:00.000Z'})],
 ['dj-foodlog-'+D,JSON.stringify([{id:'m1',n:'oats',kcal:400,p:20,c:60,f:8},{id:'m2',n:'rice',kcal:0,p:0,c:0,f:0,pending:true},{id:'m3',n:'eggs',kcal:300,p:20,c:2,f:22}])],
 ['dj-bw-log',JSON.stringify([{d:'2026-12-20',w:171.4}])],
 ['dj-cardio-log',JSON.stringify([{id:'k1',date:D,activity:'Bike',min:20},{id:'k2',date:D,activity:'Stairs',min:10}])]];
const probe=`(function(){var R={};var L=function(k){return JSON.parse(localStorage.getItem(k)||'[]')};
 var lib=[...exLibrary().keys()].filter(function(n){return ldOf(n)==='stack'});R.libName=lib[0];
 var batch=[
  {id:'x-wd',type:'workout-delete',date:'${D}',target:'w2',expect:{reps:5}},
  {id:'x-wd-bad',type:'workout-delete',date:'${D}',target:'w1',expect:{reps:9}},
  {id:'x-wd-gone',type:'workout-delete',date:'${D}',target:'w-never'},
  {id:'x-fd',type:'food-delete',date:'${D}',target:'m1'},
  {id:'x-fd-gone',type:'food-delete',date:'${D}',target:'m-never'},
  {id:'x-bu',type:'weigh-update',date:'2026-12-20',target:'2026-12-20',w:170.8,expect:{w:171.4}},
  {id:'x-bu-wait',type:'weigh-update',date:'2026-12-21',target:'2026-12-21',w:170},
  {id:'x-cu',type:'cardio-update',date:'${D}',target:'k1',min:25,expect:{min:20}},
  {id:'x-cu-bad',type:'cardio-update',date:'${D}',target:'k2',min:15,expect:{activity:'Rower'}},
  {id:'x-cd',type:'cardio-delete',date:'${D}',target:'k2'},
  {id:'x-cd-gone',type:'cardio-delete',date:'${D}',target:'k-never'},
  {id:'x-eu',type:'exercise-update',date:'${D}',target:'Seated Leg Curl',renameTo:R.libName,expect:{rows:2}},
  {id:'x-eu-bad',type:'exercise-update',date:'${D}',target:'Seated Leg Curl',renameTo:R.libName,expect:{rows:9}},
  {id:'x-eu-mm',type:'exercise-update',date:'${D}',target:'back ext',renameTo:'Hyperextension',expect:{rows:5}},
  {id:'x-eu-own',type:'exercise-update',date:'${D}',target:'back ext',renameTo:'Back Extension',region:'glute'},
  {id:'x-eu-nolib',type:'exercise-update',date:'${D}',target:'Barbell Row',renameTo:'Not A Thing'},
  {id:'x-fu-manual',type:'food-update',date:'${D}',target:'m3',kcal:999,p:1,c:1,f:1,ifPending:true},
  {id:'x-fu-pending',type:'food-update',date:'${D}',target:'m2',kcal:500,p:10,c:100,f:3,ifPending:true}];
 var res=applySharedEntries(batch);R.res={};res.results.forEach(function(r){R.res[r.id]=r.r+(r.why?':'+r.why:'')});
 R.status=JSON.parse(localStorage.getItem(INBOX_STATUS_KEY)||'{}');
 var snap=function(){return JSON.stringify([L('dj-workout-log'),L('dj-foodlog-${D}'),L('dj-bw-log'),L('dj-cardio-log'),L('dj-user-exercises'),localStorage.getItem('dj-custom-${D}')])};
 R.after=snap();R.log=L('dj-workout-log');R.food=L('dj-foodlog-${D}');R.bw=L('dj-bw-log');R.cardio=L('dj-cardio-log');R.user=L('dj-user-exercises');R.custom=JSON.parse(localStorage.getItem('dj-custom-${D}'));
 // a replay with the ledger gone changes nothing
 localStorage.removeItem(IMPORTED_KEY);applySharedEntries(batch);R.replaySame=snap()===R.after;
 return R})()`;
const n=run(MOD,2026,11,26,{probe,seed});
if(n.fatal){ok(false,'threw '+n.fatal.split('\n')[0]);return}
const R=n.probe,J=JSON.stringify,st=id=>(R.status[id]||{}).state,ids=l=>l.map(x=>x.id).join();
ok(ids(R.log)==='w1,w3,w4,w5'&&st('x-wd')==='applied','workout-delete removes w2 (expect reps 5 matched)');
ok(st('x-wd-bad')==='rejected'&&/expect: reps is 6, not 9/.test(R.status['x-wd-bad'].why)&&R.log.some(x=>x.id==='w1'),'workout-delete: an expect mismatch is rejected with a status row, the set kept');
ok(st('x-wd-gone')==='applied'&&/already gone/.test(R.res['x-wd-gone']),'workout-delete: already gone counts as done');
ok(ids(R.food)==='m2,m3'&&st('x-fd')==='applied'&&st('x-fd-gone')==='applied','food-delete removes m1; already gone counts as done');
ok(R.bw[0].w===170.8&&st('x-bu')==='applied','weigh-update sets 170.8 (expect 171.4 matched)');
ok(st('x-bu-wait')==='waiting','weigh-update for a day with no weigh-in waits');
ok(R.cardio.length===1&&R.cardio[0].id==='k1'&&R.cardio[0].min===25&&st('x-cu')==='applied','cardio-update patches k1 to 25 min');
ok(st('x-cu-bad')==='rejected'&&/expect: activity/.test(R.status['x-cu-bad'].why),'cardio-update: an expect mismatch is rejected (k2 was then deleted by cardio-delete)');
ok(st('x-cd')==='applied'&&st('x-cd-gone')==='applied','cardio-delete removes k2; already gone counts as done');
ok(R.log.filter(x=>x.exercise===R.libName).length===2&&!R.log.some(x=>x.exercise==='Seated Leg Curl')&&st('x-eu')==='applied','exercise-update renames the 2 sets under a name the library never had onto '+R.libName);
ok(st('x-eu-bad')==='applied'&&/already gone/.test(R.res['x-eu-bad']),'a second rename of the same name finds nothing left: done (its expect is never read against an empty name)');
ok(R.user[0].n==='Back Extension'&&R.user[0].region==='glute'&&R.log.find(x=>x.id==='w5').exercise==='Back Extension'&&J(R.custom.ex)===J(['Back Extension','Barbell Row'])&&!n.errors.some(e=>/dj-custom-.* ignored/.test(e))&&st('x-eu-own')==='applied','a custom exercise is renamed everywhere: its definition, its sets, the custom workout (and its region changed) '+J([R.user,R.custom]));
ok(st('x-eu-mm')==='rejected'&&/expect: rows is 1, not 5/.test(R.status['x-eu-mm'].why),'exercise-update: an expect mismatch (rows) is rejected, nothing renamed');
ok(st('x-eu-nolib')==='rejected'&&/not in the exercise library/.test(R.status['x-eu-nolib'].why)&&R.log.filter(x=>x.exercise==='Barbell Row').length===1,'a program exercise cannot be renamed to a name the library lacks');
ok(R.food.find(x=>x.id==='m3').kcal===300&&st('x-fu-manual')==='superseded','ifPending: a meal DJ counted himself stays his (superseded)');
ok(R.food.find(x=>x.id==='m2').kcal===500&&!R.food.find(x=>x.id==='m2').pending&&st('x-fu-pending')==='applied','ifPending: a pending meal is counted');
ok(R.replaySame,'a replay with the ledger deleted changes nothing');
ok(!n.errors.some(e=>/threw|TypeError/.test(e)),'no handler threw');
};

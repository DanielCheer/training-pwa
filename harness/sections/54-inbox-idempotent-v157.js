/* Public harness section — v157: the inbox import is idempotent and commits per entry. Root cause: "already imported"
   was known only from the ledger (dj-shared-imported-ids), read as empty when it failed to parse, written once at the
   end with ids added before their data, while most types appended blindly. Promoted from the data reviewer's probes:
   (1) a replay with the ledger deleted changes nothing; (2) a full store on the data key leaves the id unrecorded and
   the next pass stores it once; (3) one throwing entry is rejected once and the rest of the batch applies; (4) an
   unreadable ledger imports nothing, with a banner; (5) the type list is the handler table, and the docs table lists
   exactly those types. Plus: a stored list that does not parse is never overwritten by the inbox. */
module.exports=({run,ok,MOD,fs,path,DIR})=>{
console.log('\n=== P54. Inbox import: idempotent, committed per entry (v157) ===');
const probe=`(function(){var R={};var T=localDayKey(),F=todayKey(),Y=fmtDayKey(new Date(Date.now()-864e5)),wd=wdKeyOf(Y);
 var L=function(k){try{return JSON.parse(localStorage.getItem(k)||'[]')}catch(e){return 'BAD'}};
 var name=Object.keys(LD_BY_NAME).find(function(n){var c=ldCfg(n);return c&&!c.effort&&!c.optionalLoad});
 var lib=[...exLibrary().keys()],slot=EDIT_SECS[0]+'0',from=lib[0],to=lib[1]; // the inbox applies a swap row as given; dayObj applies it while the slot holds that name
 var batch=[
  {id:'c-s1',type:'workout',date:Y,day:wd,exercise:name,weight:100,sets:1,reps:5,ld:ldOf(name),unit:'lb'},
  {id:'c-dr1',type:'workout-drops',date:Y,target:'c-s1',drops:[{weight:80,reps:6}]},
  {id:'c-m1',date:Y,n:'oats',kcal:400,p:20,c:60,f:8},
  {id:'c-m2',date:F,n:'rice',kcal:500,p:10,c:100,f:3},
  {id:'c-mv1',type:'food-move',date:Y,from:F,target:'c-m2'},
  {id:'u-m1',type:'food-update',date:Y,target:'c-m1',n:'oats + milk',kcal:520,p:28,c:70,f:12},
  {id:'c-ca1',type:'cardio',date:Y,activity:'Stairmaster',min:12},
  {id:'c-w1',type:'weigh',date:Y,w:171.4},
  {id:'c-sw1',type:'swap',date:Y,slot:slot,from:from,to:to}];
 applySharedEntries(batch);
 var snap=function(){var foods=[];for(var i=0;i<localStorage.length;i++){var k=localStorage.key(i);if(k.indexOf('dj-foodlog-')===0)foods=foods.concat(L(k).map(function(e){return e.id}))}
  var w=L('dj-workout-log'),s1=w.find(function(x){return x.id==='c-s1'});
  return {sets:w.length,setIds:w.map(function(x){return x.id}),drops:s1?s1.drops.length:-1,meals:foods,cardio:L('dj-cardio-log').length,bw:L('dj-bw-log').length,swaps:L(swapKey(Y)).length}};
 R.first=snap();R.firstImported=L(IMPORTED_KEY).length;
 localStorage.removeItem(IMPORTED_KEY);_lsMemo.clear();
 R.replay=applySharedEntries(batch);R.second=snap();R.secondImported=L(IMPORTED_KEY).length;
 // (2) a full store on the data key: the id is not recorded; with space again it is stored once
 var real=localStorage.setItem;
 localStorage.setItem=function(k,v){if(k==='dj-cardio-log'){var e=new Error('quota');e.name='QuotaExceededError';throw e}return real.call(localStorage,k,v)};
 R.full=applySharedEntries([{id:'c-ca2',type:'cardio',date:T,activity:'Bike',min:20}]).results||[];
 R.fullRecorded=L(IMPORTED_KEY).indexOf('c-ca2')>=0;R.fullStored=L('dj-cardio-log').filter(function(x){return x.id==='c-ca2'}).length;
 localStorage.setItem=real;
 applySharedEntries([{id:'c-ca2',type:'cardio',date:T,activity:'Bike',min:20}]);
 R.afterSpace=L('dj-cardio-log').filter(function(x){return x.id==='c-ca2'}).length;R.afterRecorded=L(IMPORTED_KEY).indexOf('c-ca2')>=0;
 // (3) one throwing entry in a batch of three, three passes
 var thrower={id:'c-bad',type:'cardio',date:T,min:5};Object.defineProperty(thrower,'activity',{get:function(){throw new Error('boom')},enumerable:true});
 var three=[{id:'c-g1',date:F,n:'egg',kcal:70,p:6,c:0,f:5},thrower,{id:'c-g3',date:F,n:'toast',kcal:90,p:3,c:15,f:1}];
 for(var p=0;p<3;p++){try{applySharedEntries(three)}catch(e){R.escaped=(R.escaped||0)+1}} // before v157 the throw escaped the merge
 var day=L('dj-foodlog-'+F).map(function(e){return e.id});
 R.g1=day.filter(function(x){return x==='c-g1'}).length;R.g3=day.filter(function(x){return x==='c-g3'}).length;
 R.badRecorded=L(IMPORTED_KEY).indexOf('c-bad')>=0;
 R.banner=document.getElementById('banner-inbox-error').textContent||'';
 // (6) a stored list that does not parse is never overwritten
 localStorage.setItem('dj-bw-log','{torn');
 R.corrupt=applySharedEntries([{id:'c-w2',type:'weigh',date:T,w:170}]).results||[{}];
 R.corruptKept=localStorage.getItem('dj-bw-log')==='{torn';R.corruptBanner=document.getElementById('banner-inbox-corrupt').textContent;
 R.corruptRecorded=L(IMPORTED_KEY).indexOf('c-w2')>=0;
 // a set logged before v157 (no dropsFrom) replayed: drops already at the end of its list are not added again
 var wl=L('dj-workout-log');wl.push({id:'w-old',date:Y,day:wd,exercise:name,weight:100,sets:1,reps:5,ld:ldOf(name),unit:'lb',drops:[{weight:80,reps:6}]});localStorage.setItem('dj-workout-log',JSON.stringify(wl));
 R.oldSame=applySharedEntries([{id:'c-dr-old',type:'workout-drops',date:Y,target:'w-old',drops:[{weight:80,reps:6}]}]).results||[{}];
 R.oldNew=applySharedEntries([{id:'c-dr-new',type:'workout-drops',date:Y,target:'w-old',drops:[{weight:70,reps:8}]}]).results||[{}];
 R.oldDrops=JSON.stringify((L('dj-workout-log').find(function(x){return x.id==='w-old'})||{}).drops);
 // (4) an unreadable ledger: nothing imported, a banner
 localStorage.setItem(IMPORTED_KEY,'[not json');
 var before=L('dj-foodlog-'+F).length;
 R.ledger=applySharedEntries([{id:'c-g9',date:F,n:'apple',kcal:80,p:0,c:21,f:0}]);
 R.ledgerAdded=L('dj-foodlog-'+F).length-before;R.ledgerKept=localStorage.getItem(IMPORTED_KEY)==='[not json';
 R.ledgerBanner=document.getElementById('banner-inbox-ledger').textContent;
 // (5) the type list is the handler table
 R.types=KNOWN_INBOX_TYPES.join();R.handlers=typeof INBOX_HANDLERS=='undefined'?'(no handler table)':Object.keys(INBOX_HANDLERS).join();
 return R})()`;
const n=run(MOD,2026,9,26,{probe,seed:[['dj-seeded','x']]});
if(n.fatal){ok(false,'threw '+n.fatal.split('\n')[0]);return}
const R=n.probe,J=JSON.stringify;
ok(R.first.sets===1&&R.first.drops===1&&R.first.meals.length===2&&R.first.cardio===1&&R.first.bw===1&&R.first.swaps===1,'the batch applies once: 1 set with 1 drop, 2 meals, cardio, weigh-in, swap '+J(R.first));
ok(J(R.second)===J(R.first),'(1) replayed with the ledger deleted: no count changes, drops not doubled, no duplicate ids '+J(R.second));
ok(new Set(R.second.meals).size===R.second.meals.length&&new Set(R.second.setIds).size===R.second.setIds.length,'(1) no duplicate meal or set ids');
ok(!!R.replay.results&&R.replay.results.every(x=>x.r==='noop'||x.r==='applied')&&R.replay.results.filter(x=>x.r==='noop').length>=6&&R.secondImported===R.firstImported,'(1) the replay is noops (patches re-apply harmlessly) and the ledger is rebuilt '+J((R.replay.results||[]).map(x=>x.id+':'+x.r)));
ok(R.full.length===1&&R.full[0].r==='retry'&&!R.fullRecorded&&R.fullStored===0,'(2) full store on the data key: retry, the id is NOT recorded, nothing stored');
ok(R.afterSpace===1&&R.afterRecorded,'(2) the next pass with space stores it once and records it');
ok(R.g1===1&&R.g3===1,'(3) three passes over [good, throwing, good]: one copy of each good entry, the later one applied ('+R.g1+','+R.g3+')');
const boom=n.errors.filter(e=>/c-bad/.test(e)&&/boom/.test(e));
ok(boom.length===1&&R.badRecorded,'(3) the throw is one console error, recorded as rejected and not retried ('+boom.length+')');
ok(/could not be applied/.test(R.banner)&&/c-bad/.test(R.banner),'(3) a banner names it ("'+R.banner.slice(0,70)+'…")');
ok(R.oldSame[0].r==='noop'&&R.oldNew[0].r==='applied'&&R.oldDrops==='[{"weight":80,"reps":6},{"weight":70,"reps":8}]','a set from before v157: drops already ending its list are a noop, new ones still apply '+R.oldDrops);
ok(R.corrupt[0].r==='retry'&&R.corruptKept&&!R.corruptRecorded&&/could not be read/.test(R.corruptBanner),'an unreadable stored list is never overwritten: the entry waits, with a banner');
ok(R.ledger.stopped&&R.ledgerAdded===0&&R.ledgerKept&&/could not be read/.test(R.ledgerBanner),'(4) an unreadable ledger: nothing imported, the ledger left as it is, a banner');
ok(R.types===R.handlers&&R.types.split(',').length===11,'(5) KNOWN_INBOX_TYPES is the handler table\'s keys ('+R.types+')');
const doc=fs.readFileSync(path.join(DIR,'docs','agent-contracts.md'),'utf8'),sec=doc.slice(doc.indexOf('## 2. Inbox'),doc.indexOf('## 3.'));
const documented=[...sec.matchAll(/^\| `([a-z-]+)` \|/gm)].map(m=>m[1]).filter(t=>t!=='type').sort().join(); // the header row is `type`
ok(documented===R.types.split(',').sort().join(),'(5) docs/agent-contracts.md §2 lists exactly the handled types ('+documented+')');
};

/* Public harness section — the photo queue uploads everything queued during a flush (v164). Before v164 a second
   flushPhotoQueue() call during a flush got the first call's promise, whose snapshot of the queue predated the photo
   just queued, and nothing ran again: a meal's second or third photo sat "waiting to upload" while online. Now the
   call makes the running flush take another pass, until a pass sees no new call or an upload fails. The queue
   (IndexedDB) and the upload are stand-ins; the flush is the app's own. Data-independent. */
module.exports=async({run,ok,MOD})=>{
console.log('\n=== P59. Photo queue uploads everything queued during a flush (v164) ===');
const probe=`(function(){var R={};
 var D=localDayKey();
 localStorage.setItem('dj-foodlog-'+D,JSON.stringify(['p1','p2','p3','q1','q2'].map(function(id){return {id:id,n:'',pending:true,photoQueued:true,kcal:0,p:0,c:0,f:0}})));
 var Q={},uploads=[],gate={};
 photoQueueAll=function(){return Promise.resolve(Object.keys(Q).map(function(k){return Q[k]}))};
 photoQueuePut=function(r){Q[r.id]=r;return Promise.resolve()};
 photoQueueDel=function(id){delete Q[id];return Promise.resolve()};
 // each upload waits on its own gate: open(id, true|false) resolves it as a success or a failure
 uploadPhotoBlob=function(id){uploads.push(id);return new Promise(function(res){gate[id]=res})};
 R.open=function(id,okay){var g=gate[id];delete gate[id];if(g)g(okay)};
 R.put=function(id,at){Q[id]={id:id,date:D,blob:{},at:at}};
 R.uploads=uploads;R.Q=Q;R.gate=gate;
 return R})()`;
const n=run(MOD,2026,9,26,{probe});
if(n.fatal){ok(false,'threw '+n.fatal.split('\n')[0]);return}
const R=n.probe,ctx=n.ctx,J=JSON.stringify;
const tick=async(k=6)=>{for(let i=0;i<k;i++)await new Promise(r=>setImmediate(r))};
// 1. p1 uploading, p2 queued, a second call made -> after p1 resolves, p2 is uploaded too, remaining 0
R.put('p1','2026-10-26T10:00:00Z');
const first=ctx.flushPhotoQueue();let res1=null;first.then(x=>{res1=x});
await tick();
ok(J(R.uploads)===J(['p1']),'the flush starts on p1 ('+J(R.uploads)+')');
R.put('p2','2026-10-26T10:00:05Z');
const second=ctx.flushPhotoQueue();let res2=null;second.then(x=>{res2=x});
ok(second===first,'a call during the flush gets the same promise');
R.open('p1',true);await tick();
ok(J(R.uploads)===J(['p1','p2']),'after p1 lands, the flush makes another pass and uploads p2 ('+J(R.uploads)+')');
R.open('p2',true);await tick();
ok(res1&&res2&&J(res1)===J(res2)&&res1.uploaded===2&&res1.remaining===0,'both callers get the final counts: uploaded 2, remaining 0 ('+J(res1)+')');
ok(Object.keys(R.Q).length===0,'the queue is empty');
// 2. a third photo queued during the second pass is picked up by a third pass
R.put('p3','2026-10-26T10:01:00Z');R.uploads.length=0;
const a=ctx.flushPhotoQueue();let resA=null;a.then(x=>{resA=x});await tick();
R.put('q1','2026-10-26T10:01:05Z');ctx.flushPhotoQueue();R.open('p3',true);await tick();
R.put('q2','2026-10-26T10:01:09Z');ctx.flushPhotoQueue();R.open('q1',true);await tick();
R.open('q2',true);await tick();
ok(J(R.uploads)===J(['p3','q1','q2'])&&resA&&resA.uploaded===3&&resA.remaining===0,'calls during each pass keep the flush going until nothing new: '+J(R.uploads)+' '+J(resA));
// 3. a failing upload still ends the loop (no retry storm); the photos stay queued for the next trigger
R.uploads.length=0;R.put('p1','2026-10-26T11:00:00Z');
const f=ctx.flushPhotoQueue();let resF=null;f.then(x=>{resF=x});await tick();
R.put('p2','2026-10-26T11:00:05Z');ctx.flushPhotoQueue();
R.open('p1',false);await tick();
ok(resF&&resF.uploaded===0&&resF.remaining===2&&J(R.uploads)===J(['p1']),'a failed upload ends the run even with a call pending: remaining 2, one attempt ('+J(resF)+')');
// 4. after the run ends a new call starts a new flush (nothing is stuck)
const g=ctx.flushPhotoQueue();let resG=null;g.then(x=>{resG=x});await tick();
ok(g!==f&&J(R.uploads)===J(['p1','p1']),'the next trigger starts a fresh flush');
R.open('p1',true);await tick();R.open('p2',true);await tick();
ok(resG&&resG.uploaded===2&&resG.remaining===0,'and it uploads both ('+J(resG)+')');
};

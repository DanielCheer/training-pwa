/* Public harness section — the device push, client side: the seq rule and (v156) device pinning. The server
   answers 409 {state:'stale-seq', seq} when this install's counter is behind the snapshot it holds: the app
   adopts max(stored, own), retries ONCE with the next number, and counts the push as done only on a 200. v156:
   409 {state:'foreign-device'} means the PC's mirror is pinned to another install — no adoption, no retry, nothing
   more pushed this session, and a banner that stays. Before v156 this section asserted that an empty browser adopts
   the server's seq and overwrites the mirror (that was C5). The server side is tests/test_serve_posts.py.
   Async: fetch is a promise chain. */
module.exports=async({run,ok,MOD})=>{
console.log('\n=== P13. Push: seq adoption for the paired install; a foreign install is refused, never retried (v156) ===');
// a server-backed install over http (the demo ships SERVER=null and the vm is file:)
const SRV=s=>s.replace(/const SERVER=null;/,'const SERVER={push:true,inbox:true,autofill:true,drafts:true,photos:true};')
 .replace("const HAS_SERVER=!!SERVER&&location.protocol.startsWith('http');","const HAS_SERVER=!!SERVER;");
const settle=async()=>{for(let i=0;i<20;i++)await new Promise(r=>setImmediate(r))};
const BANNER='This browser is not the paired device. Nothing was sent to the PC.';
const scenario=async(label,replies,ownSeq,opts)=>{
 opts=opts||{};
 const seed=opts.empty?[]:[['dj-seeded','x'],['dj-push-seq',String(ownSeq)]];
 const n=run(MOD,2026,9,26,{patch:SRV,seed:seed.concat(opts.seed||[])});
 if(n.fatal){ok(false,label+': threw '+n.fatal.split('\n')[0]);return null}
 await settle(); // let the boot-time foreground sync (default fetch stub: offline) finish first
 const C=n.ctx,sent=[];
 C.fetch=(url,o)=>{if(url!=='push-logs')return Promise.resolve({ok:false,status:404,json:()=>Promise.resolve(null)});
  const b=JSON.parse(o.body);sent.push({seq:b.seq,hdr:o.headers,v:b.v,device:b.device,lsDevice:b.ls['dj-device-id'],keys:Object.keys(b).sort().join()});const r=replies[Math.min(sent.length-1,replies.length-1)];
  return Promise.resolve({ok:r.status===200,status:r.status,json:()=>Promise.resolve(r.body)})};
 let res;C.pushDeviceLogs().then(v=>{res=v});await settle();
 const banner=C.document.getElementById('banner-foreign-device').textContent;
 return {C,res,sent,stored:C.localStorage.getItem('dj-push-seq'),last:C.localStorage.getItem('dj-push-last'),banner,
  id:C.localStorage.getItem('dj-device-id')};
};
let r=await scenario('in step',[{status:200,body:{ok:true}}],7);
ok(r&&r.res===true&&r.sent.length===1&&r.sent[0].seq===8&&r.stored==='8','in step: sends own+1 (8), 200 → seq stored as 8');
ok(r&&r.sent[0].v===3&&r.sent[0].keys==='day,device,done,ls,phase,pushedAt,sec,seq,v','payload v3: day, device, done, ls, phase, pushedAt, sec, seq, v — '+(r&&r.sent[0].keys));
ok(r&&/^d-[0-9a-z]{24}$/.test(r.sent[0].device)&&r.id===r.sent[0].device&&r.sent[0].lsDevice===r.id,'the install id is made once, stored as dj-device-id and sent as `device` ('+(r&&r.sent[0].device)+')');
if(r){let again;r.C.pushDeviceLogs().then(v=>{again=v});await settle();
 ok(again===true&&r.sent.length===2&&r.sent[1].device===r.sent[0].device,'the next push sends the same id')}
ok(r&&r.sent[0].hdr['X-Train-Client']==='1'&&r.sent[0].hdr['Content-Type']==='application/json','the push carries Content-Type: application/json + X-Train-Client');
r=await scenario('kept id',[{status:200,body:{ok:true}}],7,{seed:[['dj-device-id','d-keepme000000000000000000']]});
ok(r&&r.sent[0].device==='d-keepme000000000000000000','an existing id is reused, never replaced');
r=await scenario('same device behind',[{status:409,body:{ok:false,state:'stale-seq',seq:40}},{status:200,body:{ok:true}}],3);
ok(r&&r.res===true&&r.sent.map(s=>s.seq).join()==='4,41'&&r.stored==='41'&&!!r.last&&!r.banner,'paired install behind (own 3, server 40): stale-seq → adopts 40, retries once with 41, stores 41, marks synced, no banner ('+(r&&r.sent.map(s=>s.seq).join())+')');
r=await scenario('still refused',[{status:409,body:{ok:false,state:'stale-seq',seq:40}},{status:409,body:{ok:false,state:'stale-seq',seq:90}}],3);
ok(r&&r.res===false&&r.sent.length===2&&!r.last,'a second 409 is not retried again (one retry), the push reports failure, not synced');
r=await scenario('junk 409',[{status:409,body:{ok:false,state:'stale-seq',seq:'x'}}],3);
ok(r&&r.res===false&&r.sent.length===1&&r.stored==='3','a 409 without a usable seq: no retry, the counter is untouched');
// v156: an empty browser (own seq 0, nothing stored) against a pinned PC
r=await scenario('foreign',[{status:409,body:{ok:false,state:'foreign-device'}},{status:200,body:{ok:true}}],0,{empty:true});
ok(r&&r.res===false&&r.sent.length===1&&r.sent[0].seq===1,'foreign-device: exactly one request, no retry ('+(r&&r.sent.length)+')');
ok(r&&r.stored===null&&!r.last,'foreign-device: no seq adopted, never marked synced');
ok(r&&r.banner===BANNER+' Restore code: '+r.id.slice(-6).toUpperCase(),'foreign-device: the banner says so, with this install\'s restore code (v159) ("'+(r&&r.banner)+'")');
if(r){let again;r.C.pushDeviceLogs().then(v=>{again=v});r.C.schedulePush();await settle();
 ok(again===false&&r.sent.length===1,'foreign-device: nothing more is pushed this session (a later push, a scheduled one)')}
// v156: while the PC is not pinned yet, it refuses a stale id once, then names it foreign on the adopted retry
r=await scenario('adopted then foreign',[{status:409,body:{ok:false,state:'stale-seq',seq:40}},{status:409,body:{ok:false,state:'foreign-device'}}],0,{empty:true});
ok(r&&r.res===false&&r.sent.map(s=>s.seq).join()==='1,41'&&r.banner.startsWith(BANNER),'stale-seq then foreign-device on the retry: stops there with the banner ('+(r&&r.sent.map(s=>s.seq).join())+')');
};

/* Public harness section — v159: restore the phone from the PC. A refused install's banner shows its restore code and
   a "Restore from PC" button. The button POSTs /restore {device}; the answer {ls, seq} replaces this browser's dj- keys
   (its own dj-device-id stays), dj-push-seq becomes the served seq last, and the page reloads. Checked: the reloaded
   store renders the same as the source store and its next push carries seq = served + 1 with its own id; a server
   older than v159 (404), no grant (403), offline and a malformed answer change nothing; a full store never sets the
   seq (so a half restore cannot confirm itself to the PC). The server side is tests/test_serve_posts.py. */
module.exports=async({run,ok,MOD})=>{
console.log('\n=== P55. Restore from the PC: the restored store renders the same and pushes seq+1 (v159) ===');
const SRV=s=>s.replace(/const SERVER=null;/,'const SERVER={push:true,inbox:true,autofill:true,drafts:true,photos:true};')
 .replace("const HAS_SERVER=!!SERVER&&location.protocol.startsWith('http');","const HAS_SERVER=!!SERVER;");
const settle=async()=>{for(let i=0;i<20;i++)await new Promise(r=>setImmediate(r))};
const D='2026-12-25',OLD='d-oldphone000000000abc123',NEW='d-newinstall00000000k3x9qz';
const SOURCE=[['dj-device-id',OLD],['dj-push-seq','40'],
 ['dj-foodlog-'+D,JSON.stringify([{id:'f-1',n:'oats',kcal:400,p:20,c:60,f:8},{id:'f-2',n:'chicken rice',kcal:700,p:50,c:80,f:15}])],
 ['dj-workout-log',JSON.stringify([{id:'s-1',date:'2026-12-24',day:'thu',exercise:'Bench Press',weight:185,sets:1,reps:6}])],
 ['dj-bw-log',JSON.stringify([{d:'2026-12-20',w:171.4}])]];
const boot=async(seed)=>{const n=run(MOD,2026,11,25,{patch:SRV,seed});if(n.fatal)return {fatal:n.fatal};await settle();return n};
const A=await boot(SOURCE);
if(A.fatal){ok(false,'source store threw: '+A.fatal.split('\n')[0]);return}
const served={ok:true,source:'mirror',pushedAt:'2026-12-25T17:00:00Z',seq:40,ls:A.ctx.gatherDeviceLogs().ls};
// a fresh install (its own id, one stray key) asks for the restore
const restoreOn=async(reply,opts)=>{opts=opts||{};
 const B=await boot([['dj-device-id',NEW],['dj-stray','typed here'],...(opts.seed||[])]);
 if(B.fatal)return {fatal:B.fatal};
 const C=B.ctx,sent=[];let reloads=0;C.confirm=()=>true;C.location.reload=()=>{reloads++};
 if(opts.full)C.localStorage.setItem=(function(orig){return function(k,v){if(k===opts.full){const e=new Error('full');e.name='QuotaExceededError';throw e}return orig.call(this,k,v)}})(C.localStorage.setItem);
 C.fetch=(url,o)=>{sent.push({url,body:o&&o.body,hdr:o&&o.headers});return reply==='offline'?Promise.reject(new Error('net')):Promise.resolve({ok:reply.status===200,status:reply.status,json:()=>reply.body===undefined?Promise.reject(new Error('not json')):Promise.resolve(reply.body)})};
 const before=JSON.stringify([...B.store.entries()]);
 let res;C.requestRestore().then(v=>{res=v});await settle();
 return {B,C,res,sent,reloads,before,after:JSON.stringify([...B.store.entries()]),note:C.document.getElementById('banner-restore').textContent}};
let r=await restoreOn({status:200,body:served});
ok(r.res==='restored'&&r.reloads===1,'a granted restore applies and reloads ('+r.res+')');
ok(r.sent.length===1&&r.sent[0].url==='restore'&&JSON.parse(r.sent[0].body).device===NEW&&r.sent[0].hdr['X-Train-Client']==='1','one POST restore with this install\'s own id and the client header');
const st=r.B.store;
ok(st.get('dj-device-id')===NEW&&st.get('dj-push-seq')==='40'&&!st.has('dj-stray'),'keeps its own id, takes the served seq, drops keys the source did not have');
ok(['dj-foodlog-'+D,'dj-workout-log','dj-bw-log'].every(k=>st.get(k)===A.store.get(k)),'every source key is stored byte-identical');
// the reload: a fresh boot on the restored store
const R2=await boot([...st.entries()]);
if(R2.fatal){ok(false,'restored store threw: '+R2.fatal.split('\n')[0]);return}
const E=await boot([]);
ok(!E.fatal&&JSON.stringify(E.cap)!==JSON.stringify(A.cap),'(the source store renders differently from an empty one, so the next check means something)');
ok(JSON.stringify(R2.cap)===JSON.stringify(A.cap),'the restored store renders the same day as the source (every tab, the food totals, the hero)');
const pushes=[];R2.ctx.fetch=(url,o)=>{if(url==='push-logs')pushes.push(JSON.parse(o.body));return Promise.resolve({ok:true,status:200,json:()=>Promise.resolve({ok:true})})};
let pr;R2.ctx.pushDeviceLogs().then(v=>{pr=v});await settle();
ok(pr===true&&pushes.length===1&&pushes[0].seq===41&&pushes[0].device===NEW,'its next push: seq = served + 1 (41) with its own id ('+(pushes[0]&&pushes[0].seq)+')');
// nothing changes without a usable answer
for(const [label,reply,want,text] of [['old server',{status:404,body:null},'unsupported','restart'],
 ['no grant',{status:403,body:{ok:false,state:'no-grant'}},'refused','--grant-restore K3X9QZ'],
 ['offline','offline','offline','Could not reach'],['not a restore',{status:200,body:{ok:true,ls:'x',seq:40}},'bad','not a restore'],
 ['not JSON',{status:200},'bad','not a restore']]){
 r=await restoreOn(reply);
 ok(r.res===want&&r.reloads===0&&r.after===r.before&&r.note.includes(text),label+': '+want+', the store untouched, no reload, the banner says so ("'+r.note+'")')}
r=await restoreOn({status:200,body:served},{full:'dj-workout-log'});
ok(r.res==='full'&&r.reloads===0&&r.B.store.get('dj-push-seq')!=='40','a full store: "full", and the served seq is never set (a half restore cannot confirm itself)');
// the refused-device banner names the code
const F=await boot([['dj-device-id',NEW]]);
F.ctx.fetch=()=>Promise.resolve({ok:false,status:409,json:()=>Promise.resolve({ok:false,state:'foreign-device'})});
F.ctx.pushDeviceLogs();await settle();
ok(F.ctx.document.getElementById('banner-foreign-device').textContent.endsWith('Restore code: K3X9QZ'),'the refused banner shows the restore code ("'+F.ctx.document.getElementById('banner-foreign-device').textContent+'")');
ok(F.ctx.restoreCode(NEW)==='K3X9QZ'&&F.ctx.restoreCode('d-bad')===null&&F.ctx.restoreCode(null)===null,'restoreCode = the id\'s last 6 characters, upper case (pin_common.restore_code)');
};

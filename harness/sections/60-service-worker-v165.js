/* Public harness section — the service worker's shell is fixed per version (v165). sw.js runs in a vm with stand-in
   `self`, `caches`, `fetch`, Request, Response and URL. Before v165 every shell response was also written back into
   the running version's cache, so an interrupted background refresh could leave files from two versions together;
   nine substring checks picked the network-only URLs. Now: the install caches the whole SHELL fresh (cache:'reload')
   under VERSION; a shell request is answered from that cache and never written; a shell URL missing from the cache
   comes from the network unstored; a state file, a photo, a video or a POST is not intercepted; an offline
   navigation (even with a query) gets the cached index. Data-independent. */
module.exports=async({ok,fs,path,DIR})=>{
console.log('\n=== P60. Service worker: the shell is fixed per version (v165) ===');
const vm=require('vm');
const src=fs.readFileSync(path.join(DIR,'sw.js'),'utf8');
const serve=fs.readFileSync(path.join(DIR,'serve.py'),'utf8');
const pyset=name=>{const m=serve.match(new RegExp('^'+name+'\\s*=\\s*\\{([\\s\\S]*?)\\}','m'));return m?[...m[1].matchAll(/'([^']*)'/g)].map(x=>x[1]):null};
const STATE=pyset('STATE_FILES');
const SCOPE='https://phone.example/';
function world(online){
 const W={puts:[],fetches:[],added:[],stores:{},handlers:{},online};
 class Resp{constructor(body,init){this.body=body;this.type='basic';this.status=(init&&init.status)||200;this.statusText=(init&&init.statusText)||''}clone(){return this}}
 class Req{constructor(u,o){this.url=new URL(u,SCOPE).href;this.cache=o&&o.cache;this.method=(o&&o.method)||'GET';this.mode=(o&&o.mode)||'cors'}}
 const store=name=>W.stores[name]||(W.stores[name]=new Map());
 const cacheObj=name=>({
  addAll:reqs=>{reqs.forEach(r=>{const u=typeof r=='string'?new URL(r,SCOPE).href:r.url;W.added.push({url:u,cache:r.cache});store(name).set(u,new Resp('cached '+u))});return Promise.resolve()},
  put:(req,res)=>{W.puts.push(req.url||req);return Promise.resolve()},
  match:u=>Promise.resolve(store(name).get(typeof u=='string'?new URL(u,SCOPE).href:u.url))});
 W.caches={open:name=>Promise.resolve(cacheObj(name)),keys:()=>Promise.resolve(Object.keys(W.stores)),delete:n=>{delete W.stores[n];return Promise.resolve(true)},
  match:(u,o)=>{const names=o&&o.cacheName?[o.cacheName]:Object.keys(W.stores);for(const n of names){const r=W.stores[n]&&W.stores[n].get(typeof u=='string'?new URL(u,SCOPE).href:u.url);if(r)return Promise.resolve(r)}return Promise.resolve(undefined)}};
 W.fetch=req=>{W.fetches.push(req.url);return W.online?Promise.resolve(new Resp('net '+req.url)):Promise.reject(new TypeError('offline'))};
 const self={registration:{scope:SCOPE},addEventListener:(t,f)=>{W.handlers[t]=f},skipWaiting:()=>Promise.resolve(),clients:{claim:()=>Promise.resolve()}};
 const ctx={self,caches:W.caches,fetch:r=>W.fetch(r),Request:Req,Response:Resp,URL,Promise,Set,Map};
 vm.createContext(ctx);vm.runInContext(src,ctx,{filename:'sw.js'});
 W.VERSION=vm.runInContext('VERSION',ctx);W.SHELL=vm.runInContext('SHELL',ctx);
 W.install=async()=>{let p;W.handlers.install({waitUntil:x=>{p=x}});await p};
 W.get=async(u,mode,method)=>{let p=null;const req=new Req(u,{mode,method});W.handlers.fetch({request:req,respondWith:x=>{p=x}});return p?{intercepted:true,res:await p}:{intercepted:false}};
 return W}
ok(Array.isArray(STATE)&&STATE.length>0,'serve.py names its state files (STATE_FILES: '+(STATE||[]).join(', ')+')');
// online, installed
const A=world(true);await A.install();
const shellAbs=A.SHELL.map(p=>new URL(p,SCOPE).href);
ok(A.added.length===A.SHELL.length&&A.added.every(x=>x.cache==='reload')&&JSON.stringify(A.added.map(x=>x.url))===JSON.stringify(shellAbs)&&Object.keys(A.stores).join()===A.VERSION,
 'the install caches the whole SHELL ('+A.SHELL.length+' files) fresh (cache: reload) under '+A.VERSION);
A.fetches.length=0;
let allCached=true;for(const p of A.SHELL){const r=await A.get(p);if(!(r.intercepted&&String(r.res.body).indexOf('cached ')===0))allCached=false}
ok(allCached&&A.fetches.length===0,'online, every shell request is answered from the version cache, no network ('+A.fetches.length+' fetches)');
ok(A.puts.length===0,'no shell request ever writes into the cache (put called '+A.puts.length+' times)');
// a shell URL missing from the cache: from the network, not stored
A.stores[A.VERSION].delete(new URL('./app/plan.js',SCOPE).href);
const miss=await A.get('./app/plan.js');
ok(miss.intercepted&&String(miss.res.body).indexOf('net ')===0&&A.puts.length===0,'a shell file missing from the cache comes from the network and is not stored');
// not intercepted: every state file (with a query too), photos, videos, a POST, an unknown file
const pass=[];for(const f of STATE.concat(['money.json?month=2026-12','food-photos/2026-12-25-f-1.jpg','videos/a.mp4','app/unknown.js'])){const r=await A.get(f);if(r.intercepted)pass.push(f)}
const post=await A.get('push-logs','cors','POST');
ok(!pass.length&&!post.intercepted,'state files, photos, videos, unknown files and POSTs are not intercepted'+(pass.length?' (intercepted: '+pass.join(', ')+')':''));
// navigations: the shell with a query is the cached shell; another page goes to the network
const nav=await A.get('./?source=homescreen','navigate');
ok(nav.intercepted&&nav.res.body==='cached '+SCOPE,'a navigation to the shell with a query is the cached shell');
const up=await A.get('upload','navigate');
ok(up.intercepted&&String(up.res.body).indexOf('net ')===0&&A.puts.length===0,'a navigation to another page (the upload page) goes to the network, unstored');
// offline (airplane mode after the install)
const Cw=world(true);await Cw.install();Cw.online=false;
const offIdx=await Cw.get('./?x=1','navigate'),offUp=await Cw.get('upload','navigate'),offJs=await Cw.get('./app/main.js'),offState=await Cw.get('shared-log.json');
ok(offIdx.intercepted&&offIdx.res.body==='cached '+SCOPE,'offline, opening the app (a navigation with a query) returns the cached shell');
ok(offUp.intercepted&&offUp.res.body==='cached '+new URL('./index.html',SCOPE).href,'offline, another page falls back to the cached index');
ok(offJs.intercepted&&String(offJs.res.body).indexOf('cached ')===0,'offline, the scripts come from the cache');
ok(!offState.intercepted,'offline, a state file is still not intercepted (the app shows its own last copy)');
// activate deletes other versions
const D=world(true);D.stores['dj-train-old']=new Map([['x',1]]);await D.install();let ap;D.handlers.activate({waitUntil:x=>{ap=x}});await ap;
ok(Object.keys(D.stores).join()===D.VERSION,'activate deletes every other version\'s cache');
// v202: the 3D demos' cache (written by the page on "Download this week's demos", never by the worker)
const F=world(true);
const FC=(src.match(/^const FORM3D_CACHE = '([^']+)';/m)||[])[1];
ok(/^dj-form3d-[0-9a-f]{12}$/.test(FC||''),'sw.js names one 3D cache from the pinned commit ('+FC+')');
await F.install();const clip=SCOPE+'vendor/form3d/data/clips/barbell-bench-press-male.bin',idx=SCOPE+'vendor/form3d/data/index.json';
F.fetches.length=0;
const net=await F.get('vendor/form3d/data/clips/barbell-bench-press-male.bin');
ok(net.intercepted&&String(net.res.body).indexOf('net ')===0&&F.puts.length===0&&!F.stores[FC],'a demo file not saved comes from the network and is stored nowhere (the worker never writes)');
F.stores[FC]=new Map([[clip,'saved clip'],[idx,'saved index']]);F.stores['dj-form3d-000000000000']=new Map([[clip,'old pin']]);F.stores['dj-train-old']=new Map();
F.fetches.length=0;const hit=await F.get('vendor/form3d/data/clips/barbell-bench-press-male.bin?x=1');
ok(hit.intercepted&&hit.res==='saved clip'&&F.fetches.length===0,'a saved demo file is answered from the 3D cache first, no network (query ignored)');
const idxOn=await F.get('vendor/form3d/data/index.json');
ok(idxOn.intercepted&&String(idxOn.res.body).indexOf('net ')===0,'online, index.json comes from the network (what the PC installed now)');
F.online=false;
const idxOff=await F.get('vendor/form3d/data/index.json'),missOff=await F.get('vendor/form3d/data/clips/lat-pulldown-male.bin'),stateOff=await F.get('shared-log.json');
ok(idxOff.res==='saved index','offline, index.json is the saved copy (only the demos saved show a button)');
ok(missOff.intercepted&&missOff.res.status===503,'offline, a demo file not saved is an explicit 503 (the card shows "3D demo unavailable")');
ok(!stateOff.intercepted&&F.puts.length===0&&![...F.stores[F.VERSION].keys()].some(u=>u.indexOf('/vendor/form3d/')>=0),'state files are still not intercepted; no 3D file ever lands in the shell cache');
let fp;F.handlers.activate({waitUntil:x=>{fp=x}});await fp;
ok(Object.keys(F.stores).sort().join()===[F.VERSION,FC].sort().join(),'activate keeps exactly two caches: this version\'s shell and the pinned commit\'s 3D cache (an old pin\'s 3D cache is deleted)');
};

/* Public harness section — v202: "Download this week's demos" (Settings › 3D demos offline; Home before v213). Checked with a fake Cache
   Storage and a fake network: the block is hidden with nothing installed (the harness has no server, so snapshots are
   unchanged); the week's ids come from the week as dayObj resolves it — the day tabs, plus every gym session in an
   epoch with the session picker — re-derived here independently, and change when the data changes (no list in the
   code); the files are the player code, the skin and each id's own files, once each; a download saves them all under
   the pinned commit's cache with a progress line in MB, stores an index.json listing only what was saved, and removes
   anything else from that cache; a second tap downloads nothing; a file that fails (a 404, a wrong size) is named with
   the exercises that need it and the rest are saved; a full phone stops the run with a message and keeps what was
   saved; no Cache Storage says so; the storage line is in MB. */
module.exports=async({run,ok,MOD})=>{
console.log('\n=== P87. 3D demos for offline use (v202) ===');
const J=JSON.stringify,settle=async()=>{for(let i=0;i<20;i++)await new Promise(r=>setImmediate(r))};
const week=`(function(){var n=new Set(),add=function(D){if(D&&D.secs)Object.keys(D.secs).forEach(function(k){var l=D.secs[k];if(Array.isArray(l))l.forEach(function(e){if(e&&e.n)n.add(e.n)})})};
 DAYS.forEach(function(d){add(dayObj(d.k))});var tabs=new Set(n);if(epochFor().sessionPicker)GYM_SESSIONS.forEach(add);
 var ids={};n.forEach(function(x){var i=PROGRAM_FORM3D[x];if(i)ids[i]=1});var only=[];n.forEach(function(x){if(!tabs.has(x)&&PROGRAM_FORM3D[x])only.push(x)});
 return {ids:Object.keys(ids).sort(),sessOnly:only,picker:!!epochFor().sessionPicker}})()`;
const W=run(MOD,2026,11,29,{probe:`({w:${week},hidden:document.getElementById('demos3d').hidden})`,seed:[['dj-seeded','x']]});
if(W.fatal){ok(false,'threw '+W.fatal.split('\n')[0]);return}
const E=W.probe.w;await settle();
ok(W.ctx.document.getElementById('demos3d').hidden===true,'nothing installed: the "3D demos offline" block stays hidden (snapshots unchanged)');
ok(E.ids.length>0,'this week maps '+E.ids.length+' demo ids ('+E.ids.join(', ')+')');
// an index installing every mapped id, with sizes
const files=id=>[['data/clips/'+id+'-male.bin',1000],['data/rigs/body-grip-male.json',300],['data/rigs/body-grip-male.bin',2000]];
const probe=extra=>`(function(){var R={},J=JSON.stringify,ix={commit:'61230a8e997d0199d31db7978fc77ba22f13c1dd',sex:'male',exercises:{},shared:[['data/skins/male.jpg',500]],code:[['player/index.js',100],['three/three.core.js',400]]};
 Object.keys(PROGRAM_FORM3D).forEach(function(n){var id=PROGRAM_FORM3D[n];ix.exercises[id]={name:id,muscles:[],mistakes:[],files:${J(files('X'))}.map(function(f){return [f[0].replace('X',id),f[1]]})}});
 globalThis.__ix=ix;
 // the fake network and Cache Storage
 var N={gets:[],fail:{},size:{},quotaAt:-1,puts:0};globalThis.__N=N;
 globalThis.Response=function(body,init){this.body=body;this.headers=init&&init.headers};
 fetch=function(u,o){N.gets.push(String(u).replace(document.baseURI,''));var p=String(u).replace(document.baseURI+'vendor/form3d/','');
  if(N.fail[p])return Promise.resolve({ok:false,status:N.fail[p]});var size=N.size[p]!=null?N.size[p]:(ix.code.concat(ix.shared).concat([].concat.apply([],Object.keys(ix.exercises).map(function(k){return ix.exercises[k].files}))).filter(function(f){return f[0]===p})[0]||[0,0])[1];
  return Promise.resolve({ok:true,status:200,headers:{get:function(){return 'application/octet-stream'}},blob:function(){return Promise.resolve({size:size})}})};
 var store={};globalThis.__store=store;
 globalThis.caches={open:function(name){var m=store[name]||(store[name]=new Map());return Promise.resolve({
  match:function(u){return Promise.resolve(m.get(u))},
  put:function(u,r){N.puts++;if(N.quotaAt>=0&&N.puts>N.quotaAt){var e=new Error('quota');e.name='QuotaExceededError';return Promise.reject(e)}m.set(u,r);return Promise.resolve()},
  keys:function(){return Promise.resolve(Array.from(m.keys()).map(function(u){return {url:u}}))},
  'delete':function(k){m.delete(k.url);return Promise.resolve(true)}})}};
 navigator.storage={estimate:function(){return Promise.resolve({usage:31.4e6,quota:2000e6})}};
 document.baseURI='https://phone.example/';
 form3dIndex().then(function(){R.use=form3dUseIndex(ix);R.pack=form3dWeekPack();R.hidden=document.getElementById('demos3d').hidden;R.body=document.getElementById('demos3dBody').innerHTML});
 ${extra||''}
 return R})()`;
const n=run(MOD,2026,11,29,{probe:probe(),seed:[['dj-seeded','x']]});
if(n.fatal){ok(false,'threw '+n.fatal.split('\n')[0]);return}
await settle();
const C=n.ctx,R=n.probe,P=R.pack||{ids:{},files:[]},N=C.__N,st=C.__store,CN='dj-form3d-61230a8e997d',el=id=>C.document.getElementById(id);
C.URL=URL; // the sandbox's URL is a stub; the download resolves file URLs against the page
ok(R.use===true&&R.hidden===false&&J(Object.keys(P.ids).sort())===J(E.ids),'the week\'s ids are the week as dayObj resolves it, re-derived here ('+Object.keys(P.ids).length+')');
ok(E.picker&&E.sessOnly.every(x=>Object.values(P.ids).some(l=>l.includes(x))),'in an epoch with the session picker, every gym session counts (names only in a session: '+J(E.sessOnly)+')');
const paths=P.files.map(f=>f[0]);
ok(paths.length===new Set(paths).size&&paths.includes('player/index.js')&&paths.includes('data/skins/male.jpg')&&paths.filter(p=>p==='data/rigs/body-grip-male.bin').length===1&&Object.keys(P.ids).every(id=>paths.includes('data/clips/'+id+'-male.bin')),'the files are the player code, the skin and each id\'s own files, a shared body once ('+paths.length+' files, '+P.bytes+' B)');
ok(/this week's \d+ 3D demos? on the phone \(\d+\.\d MB\)/.test(R.body)&&R.body.includes('Download this week\'s demos'),'the block says how many demos and how many MB, and has the button');
let r=await C.downloadWeekDemos();
const m=st[CN],saved=m?[...m.keys()]:[],sub=m&&m.get('https://phone.example/vendor/form3d/data/index.json');
ok(Object.keys(st).join()===CN&&saved.length===P.files.length+1&&!r.failed.length&&!r.stopped&&r.bytes===P.bytes,'one tap saves every file under the pinned commit\'s cache ('+saved.length+' entries, '+r.bytes+' B)');
ok(sub&&J(Object.keys(JSON.parse(sub.body).exercises).sort())===J(r.saved)&&J(r.saved)===J(Object.keys(P.ids).sort()),'and an index.json listing only the demos saved (what the phone shows offline)');
ok(/^Saved \d+ of \d+ demos for this week \(\d+\.\d MB\): they open with no signal\.<div>This app now uses 31\.4 MB of the phone&#39;s storage \(of 2000\.0 MB allowed\)\.<\/div>$/.test(el('demos3dStatus').innerHTML),'it reports what was saved and the storage line in MB ('+el('demos3dStatus').innerHTML.replace(/<[^>]+>/g,' ')+')');
const gets=N.gets.length;r=await C.downloadWeekDemos();
ok(N.gets.length===gets&&r.saved.length===Object.keys(P.ids).length,'a second tap downloads nothing (every file is already saved)');
// a file from another week is removed; a 404 and a wrong size are named; the rest are saved
m.set('https://phone.example/vendor/form3d/data/clips/old-lift-male.bin',{});
const id0=Object.keys(P.ids).sort()[0],id1=Object.keys(P.ids).sort()[1];
m.delete('https://phone.example/vendor/form3d/data/clips/'+id0+'-male.bin');N.fail['data/clips/'+id0+'-male.bin']=404;
if(id1){m.delete('https://phone.example/vendor/form3d/data/clips/'+id1+'-male.bin');N.size['data/clips/'+id1+'-male.bin']=7}
r=await C.downloadWeekDemos();
const failTxt=el('demos3dStatus').innerHTML;
ok(!m.has('https://phone.example/vendor/form3d/data/clips/old-lift-male.bin'),'a file not in this week\'s pack is removed (the cache holds one week)');
ok(r.failed.length===(id1?2:1)&&r.failed[0][1]==='HTTP 404'&&failTxt.includes(P.ids[id0][0]+': HTTP 404 (data/clips/'+id0+'-male.bin)')&&(!id1||failTxt.includes('7 bytes, expected 1000')),'a 404 and a wrong size are each named with the exercise that needs the file');
ok(!r.saved.includes(id0)&&(!id1||!r.saved.includes(id1))&&r.saved.length===Object.keys(P.ids).length-(id1?2:1)&&J(Object.keys(JSON.parse(m.get('https://phone.example/vendor/form3d/data/index.json').body).exercises).sort())===J(r.saved),'the rest are saved, and the offline index lists only those');
// a full phone
delete N.fail['data/clips/'+id0+'-male.bin'];delete N.size['data/clips/'+id1+'-male.bin'];N.puts=0;N.quotaAt=0;
r=await C.downloadWeekDemos();
ok(r.stopped==='full'&&/^The phone is out of space for offline demos: \d+\.\d of \d+\.\d MB saved\. Free some space, then tap again \(what is saved is kept\)\./.test(el('demos3dStatus').innerHTML)&&m.size>1,'a full phone stops the run with a message and keeps what was saved');
// no Cache Storage
const q=run(MOD,2026,11,29,{probe:probe('globalThis.caches=undefined;'),seed:[['dj-seeded','x']]});await settle();
const r2=await q.ctx.downloadWeekDemos();
ok(r2.stopped==='no Cache Storage'&&q.ctx.document.getElementById('demos3dStatus').innerHTML==='This browser cannot keep files for offline use.','a browser without Cache Storage says so');
// the data decides: drop the session picker and the session-only names leave the pack
if(E.sessOnly.length){const z=run(MOD,2026,11,29,{probe:probe(),seed:[['dj-seeded','x']],patch:s=>s.replace("sessionPicker:true}]","sessionPicker:false}]")});await settle();
 const Z=z.probe.pack,only=E.sessOnly.filter(x=>!Object.values(Z.ids).some(l=>l.includes(x)));
 ok(only.length===E.sessOnly.length,'without the session picker, the names only in a gym session are not in the week ('+J(only)+')')}
else ok(true,'(the demo week has no session-only names to drop)');
};

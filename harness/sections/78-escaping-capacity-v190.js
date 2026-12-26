/* Public harness section — v190: escaping, the push failure line and the capacity warnings, and the dead code that went.
   escHtml escapes both quotes too (one function for text and quoted attributes) and every exercise card's name goes
   through it. A failed device push is recorded (PUSH_FAIL_KEY, never pushed) and the Meals tab's sync strip says why
   until a push succeeds; the strip warns from CAPACITY_WARN_FRAC of the push cap (SHARED.PUSH_MAX_BYTES, which serve.py
   enforces) and of the notes archive (NOTES_ARCHIVE_MAX). Async: the push is a promise chain. */
module.exports=async({run,ok,MOD})=>{
console.log('\n=== P78. Escaping, push failure + capacity on the sync strip, dead code gone (v190) ===');
const SRV=s=>s.replace(/const SERVER=null;/,'const SERVER={push:true,inbox:true,autofill:true,drafts:true,photos:true};')
 .replace("const HAS_SERVER=!!SERVER&&location.protocol.startsWith('http');","const HAS_SERVER=!!SERVER;");
const settle=async()=>{for(let i=0;i<20;i++)await new Promise(r=>setImmediate(r))};
const J=JSON.stringify,EVIL='A<img src=x onerror="alert(1)">\'s';
// 1. escaping, and an exercise card's name
{const n=run(MOD,2026,11,26,{hour:20,probe:`(function(){var D=dayObj(wdKeyOf(localDayKey())),sk=Object.keys(D.secs).find(function(k){return EDIT_SECS.indexOf(k)>=0&&(D.secs[k]||[]).length});
  sec=sk||sec;var e=Object.assign({},(D.secs[sk]||[])[0],{n:${J(EVIL)}});
  return {esc:escHtml('<a href="x">it\\'s & </a>'),attr:escAttr(5),row:exRow(e,0),gone:['migrateImportedKey'].filter(function(f){return typeof window[f]!=='undefined'})}})()`});
 if(n.fatal)ok(false,'threw '+n.fatal.split('\n')[0]);
 else{const R=n.probe;
  ok(R.esc==='&lt;a href=&quot;x&quot;&gt;it&#39;s &amp; &lt;/a&gt;'&&R.attr==='5','escHtml escapes & < > " \' (and escAttr is the same for any value)');
  ok(R.row.indexOf('<img')<0&&R.row.indexOf('A&lt;img src=x onerror=&quot;alert(1)&quot;&gt;&#39;s')>=0,'an exercise card shows its name as text, never as markup');
  ok(R.gone.length===0,'the one-time imported-key migration is gone');}
}
// 2. a failed push is shown with its reason; a good push clears it
const scenario=async(status,seedExtra)=>{
 const n=run(MOD,2026,9,26,{patch:SRV,hour:20,seed:[['dj-seeded','x'],['dj-push-seq','3']].concat(seedExtra||[])});
 if(n.fatal){ok(false,'threw '+n.fatal.split('\n')[0]);return null}
 await settle();
 const C=n.ctx,replies=status.slice();
 C.fetch=(url)=>{if(url!=='push-logs')return Promise.resolve({ok:false,status:404,json:()=>Promise.resolve(null)});
  const s=replies.shift();if(s===0)return Promise.reject(new Error('offline'));
  return Promise.resolve({ok:s===200,status:s,json:()=>Promise.resolve({ok:s===200})})};
 const out=[];
 for(let i=0;i<status.length;i++){let res;C.pushDeviceLogs().then(v=>{res=v});await settle();C.renderSyncStatus();
  out.push({res,fail:C.localStorage.getItem('push-fail'),strip:C.document.getElementById('syncStatus').innerHTML})}
 return {C,out};
};
{const r=await scenario([413,200]);
 if(r){const [a,b]=r.out;
  ok(a.res===false&&a.fail&&JSON.parse(a.fail).status===413,'a refused push is recorded with its status ('+a.fail+')');
  ok(/last push failed .* — the push is over the PC's 2048 KB limit/.test(a.strip),'the strip says the push failed and why ('+(a.strip.match(/last push failed[^<]*/)||['none'])[0]+')');
  ok(b.res===true&&b.fail===null&&!/last push failed/.test(b.strip),'the next good push clears it');
  ok(!Object.keys(JSON.parse(JSON.stringify(r.C.gatherDeviceLogs().ls))).includes('push-fail'),'the failure record is never pushed');}}
{const r=await scenario([0,500]);
 if(r){ok(/last push failed .* — no answer from the PC/.test(r.out[0].strip)&&/last push failed .* — HTTP 500/.test(r.out[1].strip),'no answer and a server error each say so');}}
// 3. capacity: the push size and the notes archive, each from CAPACITY_WARN_FRAC of its cap
{const r=await scenario([200]);
 if(r){const C=r.C,strip=()=>{C.renderSyncStatus();return C.document.getElementById('syncStatus').innerHTML};
  ok(!/% of the PC's limit/.test(r.out[0].strip),'an ordinary push is no warning');
  const notes=k=>Array.from({length:k},(_,i)=>({date:'2026-01-01',slot:'x',note:'n'+i}));
  C.localStorage.setItem('dj-exlog-archive',JSON.stringify(notes(Math.ceil(0.7*500))));
  ok(/Notes archive: 350 of 500/.test(strip()),'a notes archive at 70% warns');
  C.localStorage.setItem('dj-exlog-archive',JSON.stringify(notes(349)));
  ok(!/Notes archive:/.test(strip()),'below it, no warning');}}
// a push body just past / just under 70% of the cap: a filler dj- key (it rides in the push) sized from the measured body
{const r=await scenario([200]);
 if(r){const C=r.C,cap=2097152,thr=Math.ceil(0.7*cap),size=()=>C.utf8Bytes(JSON.stringify(C.gatherDeviceLogs()));
  C.localStorage.setItem('dj-zz-filler','');const base=size(),seen=[];
  for(const d of [64,-64]){C.localStorage.setItem('dj-zz-filler','x'.repeat(thr-base+d));
   let res;C.fetch=()=>Promise.resolve({ok:true,status:200,json:()=>Promise.resolve({ok:true})});C.pushDeviceLogs().then(v=>{res=v});await settle();
   C.renderSyncStatus();const s=C.document.getElementById('syncStatus').innerHTML,m=s.match(/Phone → PC push is (\d+)% of the PC's limit \((\d+) of 2048 KB\)/);
   seen.push({bytes:size(),warn:!!m,txt:m&&m[0]})}
  ok(seen[0].bytes>=thr&&seen[0].warn&&/is 70%/.test(seen[0].txt),'a push just past 70% of the cap warns, with its size ('+seen[0].bytes+' bytes: "'+seen[0].txt+'")');
  ok(seen[1].bytes<thr&&!seen[1].warn,'just under 70% does not ('+seen[1].bytes+' bytes)');}}
{const n=run(MOD,2026,11,26,{probe:'utf8Bytes("aé€😀")'});ok(n.probe===1+2+3+4,'utf8Bytes counts the bytes the body costs ('+n.probe+')');}
};

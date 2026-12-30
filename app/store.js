/* app/store.js — the one storage module (v174). Every read of the app's stored JSON and every write goes through here.
   Root cause it fixes (A3): each module parsed localStorage itself as try{JSON.parse(…)}catch{return []}, so a value
   that did not parse became "empty", and the next save wrote the empty list over the real data — an error defaulted
   to data. Now a value that does not parse, or is not the shape its reader expects (a list, an object), is
   QUARANTINED: its raw string is copied once to dj-corrupt-<key>-<ms> (a dj- key, so the push takes it to the PC),
   a banner names the key, and lsSet refuses every write to that key for the session. The reader still returns an
   empty value so the screen renders. The banner's "Start fresh" removes the key only after the copy is saved (and
   only on confirm). A restore from the PC (applyRestore, app/sync.js) lifts every quarantine: it replaces the keys.
   Three readers, by what the key holds:
   - readList(k) / readObj(k): the owner's data (logs, records, settings he made). [] / {} when absent.
   - readCache(k): a copy of a PC state file or a value derived on every write (draft-state, af-state, money-state, money-statements,
     car-state, ws-state, inbox-sync, dj-workout-ctx, v197 dj-game-seen). null when absent or unreadable, never quarantined: the next
     fetch or write replaces it, and nothing the owner typed is in it.
   keysWithPrefix(p) is the one key scan (a snapshot array, so a caller may remove keys while it walks it). */

/* Parsed-read memo for the big logs (loadWorkoutLog, loadFoodLog, foodLogFor). One render pass parsed
   the same JSON dozens of times (every exercise card's target and last-session line re-read the whole
   workout log). A cached parse is reused only while the stored string is unchanged, so a write from
   anywhere (another tab, the inbox, a test) is never masked; lsSet() drops the key's entry before it
   writes, so a caller that mutated the array and then failed to save can't leave that copy behind;
   and the memo empties when the current task ends, so it lives for one render, not the session.
   Callers own the returned array until their write: mutate it only to save it. */
const _lsMemo=new Map();let _lsMemoSweep=false;
function storeParsed(k){
 const raw=localStorage.getItem(k),m=_lsMemo.get(k);
 if(m&&m.raw===raw)return m;
 const r={raw,val:undefined,bad:false};
 if(raw!==null){try{r.val=JSON.parse(raw)}catch(e){r.bad=true}}
 _lsMemo.set(k,r);
 if(!_lsMemoSweep){_lsMemoSweep=true;Promise.resolve().then(()=>{_lsMemo.clear();_lsMemoSweep=false})}
 return r}
const isPlainObj=v=>!!v&&typeof v=='object'&&!Array.isArray(v);
/* A reader for one shape: the stored value when it has it; the empty value (kept in the memo for the pass, so two reads
   share one array) when the key is absent; else quarantine and the empty value. */
function readShaped(k,isShape,what,empty){const r=storeParsed(k);
 if(r.raw===null){if(r.dflt===undefined)r.dflt=empty();return r.dflt}
 if(!r.bad&&isShape(r.val)){isQuarantined(k);return r.val} // a readable value: any quarantine on an older one lifts
 quarantine(k,r.raw,r.bad?'it is not valid JSON':'it is not '+what);
 if(r.dflt===undefined)r.dflt=empty();return r.dflt}
function readList(k){return readShaped(k,Array.isArray,'a list',()=>[])}
function readObj(k){return readShaped(k,isPlainObj,'an object',()=>({}))}
function readCache(k){const r=storeParsed(k);return r.raw!==null&&!r.bad&&r.val!==undefined?r.val:null}
function keysWithPrefix(p){const out=[];for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i);if(k&&k.startsWith(p))out.push(k)}return out}

/* ── Quarantine ── */
const CORRUPT_NS=LS_NS+'corrupt-';
const _quarantine=new Map(); // key -> {raw, copy (the dj-corrupt- key, or null when it could not be saved), why}
/* A quarantine protects one stored value. Once the key holds something else (a restore, another tab, the owner's
   Start fresh) there is nothing left to protect: the quarantine lifts and its banner goes. */
function isQuarantined(k){const q=_quarantine.get(k);if(!q)return false;
 if(localStorage.getItem(k)===q.raw)return true;
 _quarantine.delete(k);const b=document.getElementById('banner-corrupt-'+k);if(b&&b.remove)b.remove();return false}
function quarantine(k,raw,why){
 if(_quarantine.has(k))return;
 let copy=keysWithPrefix(CORRUPT_NS+k+'-').find(c=>localStorage.getItem(c)===raw)||null; // the same bad value seen on an earlier launch: one copy, not one per launch
 _quarantine.set(k,{raw,copy:null,why}); // first, so the copy's own write below can never be the key itself
 if(!copy){const c=CORRUPT_NS+k+'-'+Date.now();if(lsSet(c,raw))copy=c}
 _quarantine.get(k).copy=copy;
 console.error('storage: '+k+' could not be read ('+why+') — it is kept as it is'+(copy?', copied to '+copy:'')+', and nothing will be written over it');
 appBanner('corrupt-'+k,'⚠ Stored data for '+k+' could not be read ('+why+'). '+(copy?'A copy was saved as '+copy+' (it goes to the PC with the next sync) and nothing':'Nothing')+' will be written over it, so changes to it are not being saved.'
  +(copy?'':' Storage is full: free space, then reopen the app so a copy can be kept.'),'error',copy?{label:'Start it fresh',run:()=>startFresh(k)}:null)}
/* The banner's button: remove the unreadable value (its copy stays) so the key can be written again. Only when the
   copy still holds exactly that value, and only on confirm. */
function startFresh(k){const q=_quarantine.get(k);if(!q||!q.copy)return false;
 if(localStorage.getItem(q.copy)!==q.raw||localStorage.getItem(k)!==q.raw)return false;
 if(!confirm('Start '+k+' fresh? Its unreadable value stays saved as '+q.copy+'.'))return false;
 localStorage.removeItem(k);_quarantine.delete(k);_lsMemo.delete(k);location.reload();return true}
/* A restore replaces every key, so nothing stays quarantined (applyRestore, app/sync.js). */
function liftQuarantines(){_quarantine.clear();_lsMemo.clear()}

/* Every app write to localStorage goes through lsSet(). A full store throws QuotaExceededError out of
   the middle of a save, so a logged set or meal silently never persisted (and the code after the
   write never ran). lsSet catches exactly that error, shows a persistent banner naming what was lost
   and returns false; any other error still throws. v174: a quarantined key is never written (false, console error). */
function isQuotaError(e){return !!e&&(e.name==='QuotaExceededError'||e.name==='NS_ERROR_DOM_QUOTA_REACHED'||e.code===22||e.code===1014)}
function lsSet(k,v){
 _lsMemo.delete(k); // write-through: the next read re-parses what was actually stored
 if(isQuarantined(k)){console.error('storage: '+k+' is unreadable and kept as it is — this write was refused');return false}
 try{localStorage.setItem(k,v);return true}
 catch(e){if(!isQuotaError(e))throw e;
  console.error('localStorage is full: '+k+' was not saved');
  appBanner('quota','⚠ Storage for the app is full on this phone, so the last change ('+k+') was NOT saved. Export your workout and meal logs, then clear old data.','error');
  return false}}

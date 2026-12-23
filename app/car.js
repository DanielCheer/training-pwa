/* Car (v149 card, v150 capture) — DJ's budget sheet's Gas Log stays the source of truth.
   v149 CARD: a READ-ONLY view that rides the Money tab's fetch: money.json's summary carries `car`
   (budget-apps-script.gs carSummary, script v2), cached with the rest under `money-state`, so offline shows the
   last copy with the same "as of" line. Spend is what DJ paid (a fill someone else paid for has total 0 in the
   sheet, and the caption says so). Every number comes from the sheet; a null renders "—", never $0.00 or 0 km.
   An older script (no `car`) shows how to update it; a Gas Log problem shows its error and never breaks the budget.
   v150 CAPTURE: ⛽ Log a fill / 🔢 Odometer only / Type it instead. Picked photos are STAGED (nothing created or
   pushed, like meals); a fill can't be added until DJ says who paid (never defaulted). ✓ Add makes ONE dj-car-log
   entry holding every photo, pushes it at once and queues the photos (IndexedDB, kind 'car', kept after upload
   for the thumbnail: there is no GET route for car photos). The PC (car-log.py) reads the photos, checks the
   numbers against the sheet and posts the row; car-state.json (network-only, cached under `car-state`) says how
   each entry went. Anything uncertain comes back as a form for DJ to confirm, never a guess. */

function carEsc(v){return escHtml(String(v==null?'':v)).replace(/"/g,'&quot;')}
function carNum(v,dp){return v==null||!isFinite(v)?'—':Number(v).toLocaleString('en-CA',{minimumFractionDigits:dp||0,maximumFractionDigits:dp||0})}
function carDayDate(d){return new Date(+d.slice(0,4),+d.slice(5,7)-1,+d.slice(8,10))}
const CAR_DATE_RX=/^\d{4}-\d{2}-\d{2}$/;
/* 'YYYY-MM-DD' → "Dec 18" (the year only when it is not today's). */
function carDate(d,today){
 if(typeof d!=='string'||!CAR_DATE_RX.test(d))return '—';
 const o={month:'short',day:'numeric'};if(today&&d.slice(0,4)!==today.slice(0,4))o.year='numeric';
 return carDayDate(d).toLocaleDateString('en-US',o)}
function carAddDays(d,n){const x=carDayDate(d);x.setDate(x.getDate()+n);return fmtDayKey(x)}

/* The oil line: due km, km left (yellow within oilSoonKm — car-state.json's cfg, the PC's "car" block — red once
   due), and the date it is due at the recent pace when both exist. */
function carOilHTML(oil,odo,kmPerDay,today,oilSoonKm){
 if(!oil)return '';
 const left=oil.kmLeft,due=left!=null&&left<=0,soon=!due&&left!=null&&oilSoonKm!=null&&left<=oilSoonKm;
 let when='';
 if(left!=null&&left>0&&kmPerDay>0&&odo&&odo.date){const at=carAddDays(odo.date,Math.ceil(left/kmPerDay));
  when=' · '+(at<=today?'≈ due by now at this pace':'≈ '+carDate(at,today))}
 const sub=left==null?'km left unknown (no odometer reading yet)':due?carNum(-left)+' km overdue':carNum(left)+' km left'+when;
 const col=due?' style="color:var(--rd)"':soon?' style="color:var(--ye)"':'';
 return `<div class="mrow"><span>Oil change<br><span class="small"${col}>${carEsc(sub)}</span></span><b${col}>due at ${carNum(oil.dueAtKm)} km</b></div>`}

function carFillRowHTML(f,today){
 const paid=f.unpaid?'<span style="color:var(--mu)">paid by someone else</span>':`<b>${fmtMoney(f.total)}</b>`;
 const bits=[f.litres!=null?carNum(f.litres,1)+' L':null,f.centsPerL!=null?carNum(f.centsPerL,1)+'¢/L':null].filter(Boolean).join(' · ');
 return `<div class="mrow"><span>${carEsc(carDate(f.date,today))}${f.filledTo===1?' <span class="cartag">full</span>':''}<br><span class="small">${carEsc(bits||'—')}</span></span><span style="text-align:right">${paid}</span></div>`}

/* Pure: (summary.car, today 'YYYY-MM-DD', the cache's fetchedAt, oilSoonKm or null) → HTML. */
function carHTML(car,today,fetchedAt,oilSoonKm){
 const head=`<div class="stitle" style="color:var(--cy)">Car</div>`;
 if(car===undefined||car===null)return `<div class="card">${head}<div class="small">Update the budget script to see the car summary (paste the new budget-apps-script.gs, then Deploy → Manage deployments → New version).</div></div>`;
 if(car.ok===false)return `<div class="card">${head}<div class="small" style="color:var(--ye)">⚠ Couldn't read the Gas Log: ${carEsc(car.error||'unknown error')}</div></div>`;
 const asOf=fetchedAt?`<div class="small" style="margin-bottom:6px">as of ${carEsc(agoTxt(fetchedAt))}</div>`:'';
 const m=car.thisMonth,pm=car.prevMonth;
 const mBits=m?[carNum(m.fills)+' fill'+(m.fills===1?'':'s'),m.litres!=null?carNum(m.litres,1)+' L':null,m.unpaidFills?m.unpaidFills+' paid by someone else':null].filter(Boolean).join(' · '):'no row for this month in Gas by Month';
 const gas=`<div class="mrow"><span>Gas this month<br><span class="small">what you paid · ${carEsc(mBits)}</span></span><span style="text-align:right"><b>${fmtMoney(m?m.spend:null)}</b>${pm?`<br><span class="small">last month ${fmtMoney(pm.spend)}</span>`:''}</span></div>`;
 const o=car.odometer;
 const oBits=o?[carDate(o.date,today),car.kmPerDay!=null?'~'+carNum(car.kmPerDay)+' km/day':null].filter(Boolean).join(' · '):'no reading yet';
 const odo=`<div class="mrow"><span>Odometer<br><span class="small">${carEsc(oBits)}</span></span><b>${o?carNum(o.km)+' km':'—'}</b></div>`;
 const l=car.l100||{};
 const fuel=`<div class="mrow"><span>Fuel economy<br><span class="small">total litres ÷ total km, full tank to full tank</span></span><span style="text-align:right">last tank <b>${carNum(l.last?l.last.value:null,1)}</b> · average <b>${carNum(l.avg,1)}</b> L/100 km</span></div>`;
 const recent=(car.recent||[]).map(f=>carFillRowHTML(f,today)).join('');
 const warn=(car.errors||[]).length?`<div class="small" style="color:var(--ye);margin-top:6px">⚠ ${car.errors.length} Gas Log problem${car.errors.length==1?'':'s'}: ${carEsc(car.errors.join('; '))}</div>`:'';
 return `<div class="card">${head}${asOf}${gas}${odo}${fuel}${carOilHTML(car.oil,o,car.kmPerDay,today,oilSoonKm)}${warn}</div>
 <div class="card"><div class="stitle" style="color:var(--cy)">Recent fills</div>${recent||'<div class="small">None in the Gas Log yet.</div>'}</div>`}

/* ───────────────────── v150: the phone's car log (dj-car-log rides the push) ───────────────────── */
const CAR_LOG_KEY='dj-car-log',CAR_STATE_KEY='car-state'; // car-state is NOT a dj- key: the PC's answer never rides back
/* car-state.json entry states (car-log.py; docs/agent-contracts.md §10). ASK = DJ has to act; DONE = in the sheet. */
const CAR_ASK=['needs-confirm','manual-match','read-failed','out-of-order'],CAR_DONE=['logged','duplicate'];
const CAR_BUSY=['new','sent','waiting-photo','reading','posting']; // the PC is still on it: awaitCar keeps polling
function loadCarLog(){return lsJSON(CAR_LOG_KEY)}
function saveCarLog(log){return lsSet(CAR_LOG_KEY,JSON.stringify(log))}
function loadCarState(){try{return JSON.parse(localStorage.getItem(CAR_STATE_KEY)||'null')}catch(e){return null}}
function carOpen(e){return !!e&&!e.cancelled&&!e.done}
function carEntryOpen(id){return loadCarLog().some(e=>e&&e.id===id&&carOpen(e))} // the photo queue's owner check
function patchCarEntry(id,fn){const log=loadCarLog(),e=log.find(x=>x&&x.id===id);if(!e)return false;fn(e);return saveCarLog(log)}
function newCarId(){return 'c-'+Date.now()+'-'+(Math.random().toString(36).slice(2,8)||'0')}
/* Done and cancelled entries: only the newest CAR_LOG_KEEP stay (by count, not by date); open ones always stay. */
function carTrim(log){let closed=log.filter(e=>!carOpen(e)).length-CAR_LOG_KEEP;
 return closed>0?log.filter(e=>carOpen(e)||closed--<=0):log}
/* What this entry is waiting on: the PC's state for it, or 'new' (the PC hasn't seen it) / 'sent' (DJ changed it
   on the phone after the PC last ran). */
function carEntryState(e,st){
 const s=st&&st.entries&&st.entries[e.id];
 if(!s)return 'new';
 const c=e.confirmed&&Date.parse(e.confirmed.at),run=st.lastRun&&Date.parse(st.lastRun);
 if(c&&run&&c>run)return 'sent';
 return s.state}

/* EXIF DateTimeOriginal (0x9003) of a JPEG → {date:'YYYY-MM-DD', time:'HH:MM'} or null. Read from the ORIGINAL
   file before downscaleToJpeg (the canvas strips EXIF, which also keeps GPS off the PC). file.lastModified is
   never used: on iOS it can be the time of the pick. Pure. */
const EXIF_HEAD_BYTES=128*1024; // APP1 (where EXIF lives) is capped at 64 KiB and comes before the image data
function exifDate(buf){
 try{
  const v=new DataView(buf);if(v.byteLength<4||v.getUint16(0)!==0xFFD8)return null;
  let o=2;
  while(o+4<=v.byteLength){
   const m=v.getUint16(o);if((m&0xFF00)!==0xFF00||m===0xFFDA)return null; // not a marker / start of scan: no EXIF
   if(m===0xFFE1&&v.getUint32(o+4)===0x45786966&&v.getUint16(o+8)===0){ // "Exif\0\0"
    const t=o+10,le=v.getUint16(t)===0x4949,u16=p=>v.getUint16(p,le),u32=p=>v.getUint32(p,le);
    if(u16(t+2)!==42)return null;
    const tag=(ifd,want)=>{for(let i=0,n=u16(ifd);i<n;i++){const e=ifd+2+i*12;if(u16(e)===want)return e}return -1};
    const ep=tag(t+u32(t+4),0x8769);if(ep<0)return null;
    const dp=tag(t+u32(ep+8),0x9003);if(dp<0)return null;
    const cnt=u32(dp+4),at=cnt>4?t+u32(dp+8):dp+8;let s='';
    for(let i=0;i<Math.min(cnt,19);i++)s+=String.fromCharCode(v.getUint8(at+i));
    const x=/^(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2})/.exec(s);
    return x&&x[1]!=='0000'?{date:x[1]+'-'+x[2]+'-'+x[3],time:x[4]+':'+x[5]}:null}
   o+=2+v.getUint16(o+2)}
  return null}
 catch(e){return null}} // a truncated or odd file has no usable date: the stage says "today — the photo has no date"
function fmtShot(t){if(!t)return '';const h=+t.slice(0,2);return (h%12||12)+':'+t.slice(3,5)+(h<12?' AM':' PM')}

/* ── capture: staging (in memory only; nothing is created or pushed until ✓ Add) ── */
let _carStage=null,_carStageErr='',_carPickKind='fill';
function carPick(kind){_carPickKind=kind;const inp=$("carPhotoInput");if(inp){inp.value="";inp.click()}}
async function onCarPhotoPicked(inp){
 let files=Array.from(inp.files||[]);if(!files.length)return; // cancelled picker → nothing staged
 const kind=_carStage&&!_carStage.typed?_carStage.kind:_carPickKind,prev=_carStage&&!_carStage.typed?_carStage.photos:[];
 if(prev.length+files.length>CAR_LIMITS.photos){alert('At most '+CAR_LIMITS.photos+' photos per entry — the first ones were kept.');files=files.slice(0,CAR_LIMITS.photos-prev.length)}
 const add=await Promise.all(files.map(f=>f.slice(0,EXIF_HEAD_BYTES).arrayBuffer().then(exifDate,()=>null).then(exif=>{let url='';try{url=URL.createObjectURL(f)}catch(e){}return {file:f,url,exif}})));
 const keep=_carStage&&!_carStage.typed?_carStage:{kind,paidBy:null,full:null,text:'',dateSrc:null};
 _carStage={...keep,typed:false,photos:prev.concat(add)};
 if(_carStage.dateSrc!=='typed')carStageDateFromPhotos(_carStage);
 _carStageErr='';renderCarCapture()}
/* the earliest photo's date wins; photos from different days get a warning under the date */
function carStageDateFromPhotos(st){
 const shots=st.photos.map(p=>p.exif).filter(Boolean).sort((a,b)=>(a.date+a.time).localeCompare(b.date+b.time));
 st.date=shots.length?shots[0].date:localDayKey();st.shotAt=shots.length?shots[0].time:null;
 st.dateSrc=shots.length?'exif':'today';st.multiDay=new Set(shots.map(s=>s.date)).size>1}
function carTypeIt(){carDropStage();_carStage={kind:'fill',typed:true,photos:[],paidBy:null,full:null,text:'',date:localDayKey(),dateSrc:'typed'};renderCarCapture()}
function carSyncStage(){const st=_carStage;if(!st)return;
 const ta=$("carStageText");if(ta)st.text=ta.value||'';
 if(!st.typed){const d=$("carStageDate");if(d&&d.value&&d.value!==st.date){st.date=d.value;st.dateSrc='typed'}}}
function carStageDateChanged(){carSyncStage();renderCarCapture()}
function carSetPaid(who){if(!_carStage)return;carSyncStage();_carStage.paidBy=who;renderCarCapture()}
function carSetFull(f){if(!_carStage)return;carSyncStage();_carStage.full=_carStage.full===f?null:f;renderCarCapture()}
function carSetKind(k){if(!_carStage)return;carSyncStage();_carStage.kind=k;renderCarCapture()}
function carDropStage(){if(_carStage)_carStage.photos.forEach(p=>{try{if(p.url)URL.revokeObjectURL(p.url)}catch(e){}});_carStage=null;_carStageErr=''}
function carCancelStage(){carDropStage();renderCarCapture()}
function carChip(on,label,click){return `<button type="button" class="shakechip${on?' on':''}" aria-pressed="${on?'true':'false'}" onclick="${click}">${label}</button>`}
function carStageHTML(st,today){
 const n=st.photos.length,fill=st.kind==='fill',ready=!fill||!!st.paidBy;
 const kindRow=st.typed?`<div class="shakechips">${carChip(fill,'⛽ Gas fill',"carSetKind('fill')")}${carChip(!fill,'🔢 Odometer only',"carSetKind('odometer')")}</div>`:'';
 const cap=st.dateSrc==='exif'?'from the photo'+(st.shotAt?', '+fmtShot(st.shotAt):''):st.dateSrc==='today'?'today — the photo has no date':'you set it';
 const date=st.typed?'':`<label class="efl" for="carStageDate">Date</label><input type="date" id="carStageDate" value="${carEsc(st.date)}" max="${carEsc(today)}" onchange="carStageDateChanged()" style="width:100%">
  <div class="small">${carEsc(cap)}</div>${st.multiDay?'<div class="small" style="color:var(--ye)">⚠ These photos are from different days — check the date.</div>':''}`;
 const paid=fill?`<div class="efl">Who paid?</div><div class="shakechips">${carChip(st.paidBy==='me','I paid',"carSetPaid('me')")}${carChip(st.paidBy==='other','Someone else paid',"carSetPaid('other')")}</div>`:'';
 const full=fill&&!st.typed?`<div class="efl">Tank (optional)</div><div class="shakechips">${carChip(st.full===true,'Full',"carSetFull(true)")}${carChip(st.full===false,'Not full',"carSetFull(false)")}</div>`:'';
 const form=st.typed?carFieldsHTML('cs',st.kind,{date:st.date}):'';
 const what=fill?'fill':'odometer reading';
 return `<div class="card"><div class="stitle" style="color:var(--cy)">${st.typed?'Type it in':fill?'⛽ Gas fill':'🔢 Odometer'}</div>
 <div class="stage" style="margin-top:0">
  ${n?`<div class="stage-thumbs">${st.photos.map((p,i)=>`<img src="${carEsc(p.url)}" alt="Photo ${i+1} of ${n}" class="stage-img">`).join('')}</div>`:''}
  ${kindRow}${date}${paid}${full}${form}
  <label class="efl" for="carStageText">Notes (optional)</label>
  <textarea id="carStageText" rows="2" maxlength="${CAR_LIMITS.text}" placeholder="${escAttr(fill?'e.g. from a quarter, filled to 3/4':'anything to remember')}">${escHtml(st.text||'')}</textarea>
  <div class="eferr">${carEsc(_carStageErr)}</div>
  <div class="stage-btns"><button type="button" class="stage-add" onclick="carAddStaged()"${ready?'':' disabled'}>${ready?'✓ Add '+what:'Pick who paid first'}</button><button type="button" class="stage-x" aria-label="Cancel — drop this ${what}" title="Cancel" onclick="carCancelStage()">✕</button></div>
  ${!st.typed&&n?`<button type="button" class="efno" style="margin-top:6px" onclick="carPick('${st.kind}')">+ Another photo</button>`:''}
 </div></div>`}
function carCaptureHTML(today){
 if(_carStage)return carStageHTML(_carStage,today);
 return `<div class="card"><div class="stitle" style="color:var(--cy)">Log the car</div>
 <div class="stage-btns" style="margin-top:0"><button type="button" class="stage-add" onclick="carPick('fill')">⛽ Log a fill</button><button type="button" class="stage-add" style="background:var(--card2);color:var(--tx);border:1px solid var(--bd)" onclick="carPick('odometer')">🔢 Odometer only</button></div>
 <div class="small" style="margin-top:6px">Pump screen + dash in one go. No photo? <button type="button" class="efno" onclick="carTypeIt()">Type it instead</button></div></div>`}
function renderCarCapture(){const el=$("carCapture");if(!el)return;
 if(!serverHas('car')){el.innerHTML='';return}
 const keep=keepFormState(_carStage&&_carStage.typed?carFieldIds('cs',_carStage.kind):[]);
 el.innerHTML=carCaptureHTML(localDayKey());restoreFormState(keep)}

/* ✓ Add: one entry for all the staged photos, pushed now; then the photos queue (they wake the PC as they land). */
async function carAddStaged(){
 const st=_carStage;if(!st)return;carSyncStage();
 if(st.kind==='fill'&&!st.paidBy)return; // rule 1: who paid is never defaulted
 let confirmed=null;
 if(st.typed){const r=carReadForm('cs',st.kind);if(r.err){_carStageErr=r.err;renderCarCapture();return}confirmed=r.c}
 const e={id:newCarId(),v:1,at:new Date().toISOString(),kind:st.kind,date:confirmed?confirmed.date:st.date,dateSrc:st.typed?'typed':st.dateSrc,shotAt:st.shotAt||null,
  ...(st.kind==='fill'?{paidBy:st.paidBy,full:confirmed?confirmed.full:st.full}:{}),text:(st.text||'').trim(),
  photos:st.photos.map((p,i)=>({i,queued:true})),...(confirmed?{confirmed}:{})};
 const files=st.photos.map(p=>p.file);
 carDropStage();
 const log=loadCarLog();log.push(e);if(!saveCarLog(log)){renderCarCapture();return}
 files.forEach((f,i)=>rememberThumb(e.id+'#'+i,f));
 renderCar();pushNowWithRetry();awaitCar();
 for(let i=0;i<files.length;i++)await queueCarPhoto(e.id,i,files[i])}
/* A photo that can't be kept leaves its entry (it would wait for it forever); an entry left with no photo and no
   typed numbers is cancelled, and DJ is told. */
function queueCarPhoto(id,i,file){
 const qid=id+'#'+i;
 const lost=msg=>{patchCarEntry(id,e=>{e.photos=(e.photos||[]).filter(p=>p.i!==i);if(!e.photos.length&&!e.confirmed)e.cancelled=true});
  forgetThumb(qid);renderCar();schedulePush();alert(msg)};
 return downscaleToJpeg(file).then(blob=>
  photoQueuePut({id:qid,kind:'car',entry:id,i,blob,at:new Date().toISOString()})
   .then(()=>flushPhotoQueue())
   .catch(()=>uploadCarBlob(id,i,blob).then(ok=>{if(!ok)lost("Car photo upload failed and this browser can't hold it offline — try again on wifi/tailnet.")})))
 .catch(()=>lost('Could not read that image.'))}
function uploadCarBlob(id,i,blob){
 if(!serverHas('car'))return Promise.resolve(false);
 return fetch('upload-car?id='+encodeURIComponent(id)+'&i='+i,{method:'POST',headers:{'Content-Type':blob.type||'image/jpeg',...CLIENT_HEADERS},body:blob})
  .then(r=>r.ok?r.json():null).then(d=>{
   if(!(d&&d.ok&&d.saved))return false;
   patchCarEntry(id,e=>{const p=(e.photos||[]).find(x=>x.i===i);if(p){p.saved=d.saved;delete p.queued}});
   renderCar();schedulePush();awaitCar();return true})
  .catch(()=>false)}

/* ── the confirm / type-it form (one form for "Type it instead", needs-confirm and read-failed) ── */
const CAR_GAUGE=[['','—'],['0','E'],['0.25','¼'],['0.5','½'],['0.75','¾']],CAR_TO=[['','—'],['0.25','¼'],['0.5','½'],['0.75','¾']];
function carFieldIds(pre,kind){return (kind==='fill'?['date','pumpTotal','paid','litres','centsPerL','odometer','noOdo','full','gauge','to','lcalc']:['date','odometer','fillDate']).map(k=>pre+'-'+k)}
function carOpt(opts,val){return opts.map(([v,l])=>`<option value="${v}"${String(val==null?'':val)===v?' selected':''}>${l}</option>`).join('')}
function carIn(pre,k,label,val,mode){return `<div><label class="efl" for="${pre}-${k}">${label}</label><input id="${pre}-${k}" inputmode="${mode||'decimal'}" value="${carEsc(val==null?'':val)}"></div>`}
function carFieldsHTML(pre,kind,v){
 v=v||{};
 const date=`<label class="efl" for="${pre}-date">Date</label><input type="date" id="${pre}-date" value="${carEsc(v.date||'')}">`;
 if(kind!=='fill')return `<div class="ef">${date}<div class="efrow">${carIn(pre,'odometer','Odometer km',v.odometer,'numeric')}<div><label class="efl" for="${pre}-fillDate">At the fill on (optional)</label><input type="date" id="${pre}-fillDate" value="${carEsc(v.fillDate||'')}"></div></div></div>`;
 const full=v.full===true?'yes':v.full===false?'no':'';
 return `<div class="ef">${date}
 <div class="efrow">${carIn(pre,'pumpTotal','Pump total $',v.pumpTotal)}${carIn(pre,'paid','You paid $',v.paid)}</div>
 <div class="efrow">${carIn(pre,'litres','Litres',v.litres)}${carIn(pre,'centsPerL','¢/L',v.centsPerL)}</div>
 <input type="hidden" id="${pre}-lcalc" value="${v.litresCalc&&v.litres!=null?carEsc(v.litres):''}">
 <div class="efrow">${carIn(pre,'odometer','Odometer km',v.odometer,'numeric')}<div><label class="efl" for="${pre}-noOdo">No odometer</label><input type="checkbox" id="${pre}-noOdo"${v.noOdometer?' checked':''} style="width:auto"> <span class="small">log without it</span></div></div>
 <div class="efrow"><div><label class="efl" for="${pre}-full">Tank</label><select id="${pre}-full">${carOpt([['','didn\'t say'],['yes','Full'],['no','Not full']],full)}</select></div>
  <div><label class="efl" for="${pre}-gauge">Gauge before</label><select id="${pre}-gauge">${carOpt(CAR_GAUGE,v.gaugeBefore)}</select></div>
  <div><label class="efl" for="${pre}-to">Filled to</label><select id="${pre}-to">${carOpt(CAR_TO,v.filledTo)}</select></div></div></div>`}
/* → {c: confirmed} or {err}. A blank number is null (the PC decides what is missing); a typed one that doesn't
   parse is refused here with its name, never sent as 0. */
function carReadForm(pre,kind){
 const c={at:new Date().toISOString()},bad=[];
 const val=k=>String($(pre+'-'+k).value==null?'':$(pre+'-'+k).value).trim();
 const num=(k,label,whole)=>{const raw=val(k).replace(/[$,\s]/g,'');if(!raw){c[k]=null;return}
  const n=Number(raw);if(isFinite(n)&&n>=0&&(!whole||Number.isInteger(n)))c[k]=n;else bad.push(label)};
 const d=val('date');if(CAR_DATE_RX.test(d))c.date=d;else bad.push('date');
 num('odometer','odometer km',true);
 if(kind==='fill'){
  num('pumpTotal','pump total');num('paid','you paid');num('litres','litres');num('centsPerL','¢/L');
  c.noOdometer=$(pre+'-noOdo').checked===true;if(c.noOdometer)c.odometer=null;
  const f=val('full');c.full=f==='yes'?true:f==='no'?false:null;
  const g=val('gauge'),t=val('to');c.gaugeBefore=g===''?null:+g;c.filledTo=t===''?null:+t;
  const lc=val('lcalc');c.litresCalc=lc!==''&&c.litres!=null&&Number(lc)===c.litres}
 else{const fd=val('fillDate');c.fillDate=CAR_DATE_RX.test(fd)?fd:null}
 return bad.length?{err:'Check: '+bad.join(', ')}:{c}}

/* ── pending entries: what the PC made of each one ── */
let _carFormErr={};
const CAR_SUGGEST_FIELDS=['litres','centsPerL','date'];
function carProblemHTML(id,p){
 let btn='';
 if(p.code==='full-hint')btn=` <button type="button" class="efno" onclick="carSetSelect('${id}','full','yes')">Yes, full</button> <button type="button" class="efno" onclick="carSetSelect('${id}','full','no')">No</button>`;
 else if(CAR_SUGGEST_FIELDS.includes(p.field)&&p.suggest!=null&&(typeof p.suggest==='number'?isFinite(p.suggest):CAR_DATE_RX.test(p.suggest)))
  btn=` <button type="button" class="efno" onclick="carUseSuggest('${id}','${p.field}','${carEsc(p.suggest)}')">Use ${carEsc(p.field==='date'?carDate(p.suggest):p.suggest)}</button>`;
 return `<div class="small" style="color:${p.hard?'var(--rd)':'var(--ye)'};margin-top:4px">${p.hard?'✕':'?'} ${carEsc(p.msg)}${btn}</div>`}
function carUseSuggest(id,field,v){const el=$('cf-'+id+'-'+field);if(el)el.value=v;if(field==='litres'){const lc=$('cf-'+id+'-lcalc');if(lc)lc.value=v}}
function carSetSelect(id,field,v){const el=$('cf-'+id+'-'+field);if(el)el.value=v}
function carReadLine(r){
 if(!r)return '';
 const p=r.pump||{},bits=[p.total!=null?fmtMoney(p.total):null,p.litres!=null?p.litres+' L':null,p.centsPerL!=null?p.centsPerL+'¢/L':null,
  r.odometer?carNum(r.odometer.km)+' '+r.odometer.unit:null,r.trip?'trip '+r.trip.km+' km':null].filter(Boolean);
 return bits.length?`<div class="small">Read: ${carEsc(bits.join(' · '))}</div>`:'<div class="small">Read: nothing usable in the photos</div>'}
function carStateLine(e,eff,s){
 const q=(e.photos||[]).filter(p=>p.queued).length;
 switch(eff){
  case 'new':return q?'Uploading '+q+' photo'+(q==1?'':'s')+'…':'Sent — waiting for the PC…';
  case 'sent':return 'Sent — the PC checks it next…';
  case 'waiting-photo':return q?'Uploading '+q+' photo'+(q==1?'':'s')+'…':'Waiting for the photos to reach the PC…';
  case 'reading':return 'Reading the photos…';
  case 'posting':return 'Sending to the sheet…';
  case 'post-failed':return '⚠ Not in the sheet yet: '+(s.error||'send failed')+'. Retries on the next sync.';
  case 'script-old':return '⚠ The budget script needs updating (Extensions → Apps Script → paste → Deploy → New version) before this can be logged.';
  case 'read-failed':return "⚠ Couldn't read the photos"+(s.error?': '+s.error.slice(0,120):'')+'. Type the numbers instead:';
  case 'needs-confirm':return 'Check these, then confirm:';
  case 'manual-match':return 'This looks like a fill you already typed into the sheet'+(s.posted&&s.posted.row?' (row '+s.posted.row+')':'')+'.';
  case 'out-of-order':return 'Older than the last fill in the sheet'+(s.posted&&s.posted.lastDate?' ('+carDate(s.posted.lastDate)+')':'')+': add it there by hand, then remove it here.';
  case 'invalid':return '⚠ The PC refused this entry: '+(s.error||'');
  default:return eff}}
function carEntryHTML(e,st,today){
 const s=(st&&st.entries&&st.entries[e.id])||{},eff=carEntryState(e,st),fill=e.kind==='fill';
 const head=(fill?'⛽ Fill':'🔢 Odometer')+' · '+carDate(e.date,today)+(fill?' · '+(e.paidBy==='me'?'you paid':'someone else paid'):'');
 const thumbs=(e.photos||[]).length?`<div class="stage-thumbs">${e.photos.map(p=>`<img data-qid="${carEsc(e.id+'#'+p.i)}" alt="Photo ${p.i+1}" class="stage-img">`).join('')}</div>`:'';
 const form=['needs-confirm','read-failed'].includes(eff);
 const probs=eff==='needs-confirm'?(s.problems||[]).map(p=>carProblemHTML(e.id,p)).join(''):'';
 const vals=s.values||(e.confirmed?e.confirmed:{date:e.date,full:e.full});
 let acts='';
 if(form)acts=`<div class="efbtns"><button type="button" class="efok" onclick="carConfirm('${e.id}')">✓ Confirm and log</button></div><div class="eferr">${carEsc(_carFormErr[e.id]||'')}</div>`;
 else if(eff==='manual-match')acts=`<div class="efbtns"><button type="button" class="efok" onclick="carForce('${e.id}')">Different fill — add it</button><button type="button" class="efno" onclick="carCancel('${e.id}')">Same fill — remove</button></div>`;
 return `<div class="stage" data-car="${e.id}">
 <div class="mrow" style="border-top:0;padding-top:0"><b>${carEsc(head)}</b><button type="button" class="stage-x" style="min-width:36px;min-height:32px" aria-label="Remove this ${fill?'fill':'reading'}" title="Remove" onclick="carCancel('${e.id}')">✕</button></div>
 ${thumbs}${carReadLine(s.read)}
 <div class="small" style="margin-top:4px${CAR_ASK.includes(eff)||/^(post-failed|script-old|invalid)$/.test(eff)?';color:var(--ye)':''}">${carEsc(carStateLine(e,eff,s))}</div>
 ${probs}${form?carFieldsHTML('cf-'+e.id,e.kind,vals):''}${acts}</div>`}
/* Pure: the open entries (oldest first) → HTML ('' when none). */
function carPendingHTML(entries,st,today){
 const open=(entries||[]).filter(carOpen);
 return open.length?`<div class="card"><div class="stitle" style="color:var(--cy)">Car entries</div>${open.map(e=>carEntryHTML(e,st,today)).join('')}</div>`:''}
function renderCarPending(){const el=$("carPending");if(!el)return;
 if(!serverHas('car')){el.innerHTML='';return}
 const st=loadCarState(),open=loadCarLog().filter(carOpen);
 const ids=open.filter(e=>['needs-confirm','read-failed'].includes(carEntryState(e,st))).flatMap(e=>carFieldIds('cf-'+e.id,e.kind));
 const keep=keepFormState(ids); // an open form survives re-renders (a poll, an upload)
 el.innerHTML=carPendingHTML(open,st,localDayKey());restoreFormState(keep);hydrateQueuedThumbs(el)}
function carConfirm(id){
 const e=loadCarLog().find(x=>x&&x.id===id);if(!e||!carOpen(e))return;
 const r=carReadForm('cf-'+id,e.kind);
 if(r.err){_carFormErr[id]=r.err;renderCarPending();return}
 delete _carFormErr[id];
 patchCarEntry(id,x=>{x.confirmed=r.c});renderCar();pushNowWithRetry();awaitCar()}
/* manual-match: DJ says it is a different fill → the same numbers again, with force (the sheet adds it anyway). */
function carForce(id){
 const st=loadCarState(),s=st&&st.entries&&st.entries[id];
 patchCarEntry(id,x=>{x.confirmed={...((s&&s.values)||x.confirmed||{date:x.date}),force:true,at:new Date().toISOString()}});
 renderCar();pushNowWithRetry();awaitCar()}
function carCancel(id){patchCarEntry(id,x=>{x.cancelled=true});saveCarLog(carTrim(loadCarLog()));renderCar();pushNowWithRetry();flushPhotoQueue()}

/* ── car-state.json: the PC's answer ── */
function applyCarState(st){
 if(!(st&&typeof st==='object'&&st.entries&&typeof st.entries==='object'))return {newlyDone:0};
 lsSet(CAR_STATE_KEY,JSON.stringify(st));
 const log=loadCarLog();let newly=0;
 log.forEach(e=>{const s=carOpen(e)&&st.entries[e.id];
  if(s&&CAR_DONE.includes(s.state)&&carEntryState(e,st)!=='sent'){e.done={state:s.state,at:(s.posted&&s.posted.at)||st.lastRun};newly++}});
 const out=carTrim(log);
 if(newly||out.length!==log.length){saveCarLog(out);schedulePush();flushPhotoQueue()} // flush frees the done entries' blobs
 return {newlyDone:newly}}
function fetchCarState(){
 if(!serverHas('car'))return Promise.resolve(null);
 return fetch('car-state.json',{cache:'no-store'}).then(r=>r.ok?r.json():null)
  .then(st=>{if(!st)return null;const a=applyCarState(st);renderCar();if(a.newlyDone)fetchMoney();return st}) // a new row: the card re-reads the sheet
  .catch(()=>null)}
/* Bounded poll while visible and the PC is still on an entry (awaitFill's shape). */
let _carWaitP=null;
function carBusy(){const st=loadCarState();return loadCarLog().some(e=>carOpen(e)&&CAR_BUSY.includes(carEntryState(e,st)))}
function awaitCar(){
 if(_carWaitP||!serverHas('car'))return _carWaitP||Promise.resolve();
 _carWaitP=(async()=>{
  for(let i=0;i<Math.ceil(CAR_POLL_MAX_S/CAR_POLL_S)&&carBusy();i++){ // bounded by count, not the clock
   if(document.visibilityState&&document.visibilityState!=='visible')break;
   await new Promise(res=>setTimeout(res,CAR_POLL_S*1000));
   await fetchCarState()}
 })().finally(()=>{_carWaitP=null});
 return _carWaitP}
/* The Money tab's dot: a car entry is waiting for DJ. */
function renderCarNavDot(){const b=$("navMoney");if(!b)return;
 const st=loadCarState(),ask=serverHas('car')&&loadCarLog().some(e=>carOpen(e)&&CAR_ASK.includes(carEntryState(e,st)));
 b.classList.toggle('navdot',ask);b.setAttribute('aria-label',ask?'Money — a car entry needs you':'Money')}

function renderCar(){
 const el=$("carCard");
 if(el){const st=loadMoneyState(),cs=loadCarState();
  el.innerHTML=st&&st.summary?carHTML(st.summary.car,localDayKey(),st.fetchedAt,cs&&cs.cfg?cs.cfg.oilSoonKm:null):''}
 renderCarCapture();renderCarPending();renderCarNavDot()}
function openCar(){renderCar();fetchCarState().then(()=>awaitCar())}
renderCarNavDot();

/* v204: the video form check on the exercise cards (plan v194-game-3d Part C; design decision "The form check is measured
   on the PC, never by a model call"). A card whose exercise has a movement pattern (the program's FORM_BY_NAME) shows
   "Check my form" when the PC runs the check (SERVER.form). The button picks or films a video; the card uploads it
   straight to the PC (POST upload-video with the exercise, the card's date and slot, the pattern, whether the lift is on
   hold, and PROFILE.heightCm when set) and stores a `pending` record. The PC (form-check.py: MediaPipe Pose, no Claude)
   answers with ONE `form-check` inbox entry with the same id, which replaces the pending record. The card lists the
   newest result for its exercise under the set list: the reps with their lifting / pause / lowering times, range,
   torso swing and score, the one cue, how the rep count compares with the sets logged that day, what was left out, and
   the limits line. Nothing is shown as a number that the PC did not measure: `unreadable` and `unavailable` say why.
   dj-formchecks (FORM_KEY) = [{id, date, exercise, slot?, state, at, ...the PC's result}], newest first, at most
   FORM_CHECK.listMax. */
const FORM_ID_RX=/^fc-\d{8}T\d{6}-[0-9a-f]{6}$/,FORM_SLOT_RX=/^[a-z]{2,8}\d{1,2}$/;
const FORM_STATES=['pending','done','unreadable','unavailable'];
const _formUp={}; // card id -> {pct} | {err} while / after an upload from that card (this session only)
let _formState=null,_formStateAt=0,_formStateP=null; // form-state.json, fetched (network-only) only while a result is pending

/* The pattern key an exercise is measured by, or null. */
function formPatternOf(name){const k=Object.prototype.hasOwnProperty.call(PROGRAM_FORMS,name)?PROGRAM_FORMS[name]:null;
 return k&&Object.prototype.hasOwnProperty.call(FORM_PATTERNS,k)?k:null}
function formCheckOn(name){return !!formPatternOf(name)&&serverHas('form')}

/* The one validator for a stored or incoming record: why not, or null. fromInbox: a `pending` record is the phone's own,
   never sent by the PC. The same rules as form_common.result_problems on the PC (shape and ranges). */
function formCheckProblem(x,fromInbox){
 if(!x||typeof x!='object'||Array.isArray(x))return 'not an object';
 if(!FORM_ID_RX.test(x.id||''))return 'id';
 if(typeof x.date!='string'||!DATE_RX.test(x.date))return 'date';
 if(typeof x.exercise!='string'||!x.exercise||x.exercise.length>60)return 'exercise';
 if(x.slot!==undefined&&!FORM_SLOT_RX.test(x.slot))return 'slot';
 if(!FORM_STATES.includes(x.state)||(fromInbox&&x.state==='pending'))return 'state';
 if(x.state==='pending')return null;
 if(x.state!=='done')return typeof x.why=='string'&&x.why.length>=5&&x.why.length<=240&&x.reps===undefined&&x.score===undefined&&x.video===undefined?null:'why';
 if(x.video!==undefined&&x.video!==formReplayUrl(x.id))return 'video'; // v205: only its own replay
 if(!Object.prototype.hasOwnProperty.call(FORM_PATTERNS,x.pattern))return 'pattern';
 const num=(v,lo,hi)=>typeof v=='number'&&isFinite(v)&&v>=lo&&v<=hi,whole=(v,lo,hi)=>Number.isInteger(v)&&v>=lo&&v<=hi;
 if(!Array.isArray(x.reps)||!x.reps.length||x.reps.length>FORM_CHECK.maxReps)return 'reps';
 for(let i=0;i<x.reps.length;i++){const m=x.reps[i];
  if(!m||m.n!==i+1||!['liftS','pauseS','lowerS'].every(k=>num(m[k],0,60))||!['romDeg','torsoDeg'].every(k=>whole(m[k],0,360))
   ||!whole(m.score,0,100)||(m.upperArmDeg!==undefined&&!whole(m.upperArmDeg,0,360))
   ||(m.cm!==undefined&&!(x.cm===true&&whole(m.cm,0,300)))||(m.mps!==undefined&&!(x.cm===true&&num(m.mps,0,20))))return 'rep '+(i+1)}
 if(!whole(x.score,0,100))return 'score';
 if(!whole(x.partials,0,1000)||!whole(x.cut,0,1000))return 'partials';
 const f=x.frames;if(!f||!['total','used','noBody','hidden','drift'].every(k=>whole(f[k],0,1e7))||f.used+f.noBody+f.hidden+f.drift!==f.total)return 'frames';
 if(typeof x.held!='boolean')return 'held';
 if(x.held?x.cue!=null:!(typeof x.cue=='string'&&x.cue.length>=5&&x.cue.length<=160))return 'cue';
 if(x.fade!=null&&!(whole(x.fade.romPct,-1000,10000)&&whole(x.fade.liftPct,-1000,10000)))return 'fade';
 return null}

/* v205: a check's annotated replay on the PC (serve.py GET form-replay/<id>.mp4), kept FORM_CHECK.keepDays. */
function formReplayUrl(id){return 'form-replay/'+id+'.mp4'}
function formReplayKept(x){const t=Date.parse(x.at);return !!x.video&&isFinite(t)&&Date.now()-t<FORM_CHECK.keepDays*864e5}
function loadFormChecks(){return readList(FORM_KEY).filter(x=>!formCheckProblem(x,false))}
/* Store one record: replaces the record with its id, newest first by id (the id carries the upload time), capped. */
function storeFormCheck(rec){const list=inboxList(FORM_KEY);if(!list)return false;
 const out=[rec,...list.filter(x=>x&&x.id!==rec.id)].sort((a,b)=>String(b.id).localeCompare(String(a.id))).slice(0,FORM_CHECK.listMax);
 return lsSet(FORM_KEY,JSON.stringify(out))}
/* The inbox handler (INBOX_HANDLERS 'form-check'): stores, replaces by id (the pending record), idempotent. */
function inboxFormCheck(e){
 const why=formCheckProblem(e,true);
 if(why){console.error('shared-log: form-check '+e.id+' malformed ('+why+') — ignored');return inRejected('malformed: '+why)}
 const list=inboxList(FORM_KEY);if(!list)return inRetry('form checks unreadable');
 const rec={...e};delete rec.type;
 const old=list.find(x=>x&&x.id===e.id);
 if(old&&JSON.stringify(old)===JSON.stringify(rec))return inNoop('already stored');
 return storeFormCheck(rec)?inApplied({form:true}):inRetry('store full')}

/* ── The card ── */
function formCheckBtnHtml(name,cardId){if(!formCheckOn(name))return'';
 return `<div class="fchk"><label class="btn sec fcbtn" for="fcin-${cardId}">Check my form</label><input type="file" accept="video/*" id="fcin-${cardId}" class="vh" onchange="formCheckPick('${cardId}',this)"><div class="small fcmsg" id="fcm-${cardId}" role="status">${formUpMsg(cardId)}</div></div>`}
function formUpMsg(cardId){const u=_formUp[cardId];if(!u)return'';
 return u.err?`<span class="fcerr">${escHtml(u.err)}</span>`:`Uploading the video… ${u.pct||0}%`}
function formSay(cardId){const m=$("fcm-"+cardId);if(m)m.innerHTML=formUpMsg(cardId)}
/* The card's date: the date its day tab stands for. */
function formCardDate(cardId){const c=parseCardId(cardId);return c?tabDate(c.day):workoutDayKey()}
function formUploadUrl(cardId,name,fileName){const c=parseCardId(cardId),t=targetFor(name,c&&c.sec),h=PROFILE.heightCm;
 const q={name:fileName||'set.mov',ex:name,date:formCardDate(cardId),pattern:formPatternOf(name),held:t&&t.kind==='hold'?'1':'0'};
 if(c&&FORM_SLOT_RX.test(c.sec+c.idx))q.slot=c.sec+c.idx;
 if(typeof h=='number')q.h=String(h);
 return 'upload-video?'+Object.keys(q).map(k=>k+'='+encodeURIComponent(q[k])).join('&')}
/* What a failed upload says, by the PC's answer. */
function formUpError(status,body){const st=body&&body.state;
 if(status===503&&st==='form-off')return 'The form check is switched off on the PC (form.off).';
 if(status===400&&st==='bad-form-fields')return 'The PC refused the details: '+(body.problems||[]).join('; ');
 if(status===413)return 'That video is too big to send.';
 if(status===415)return 'That file is not a video the PC takes (.mp4, .m4v, .mov).';
 if(status===507)return 'The PC is out of space for uploads today.';
 if(status===200)return 'The PC saved the video but did not start a form check: its server needs a restart for this.';
 return status?'Upload failed (HTTP '+status+') — try again.':'Upload failed (no connection to the PC) — try again.'}
function formCheckPick(cardId,input){const f=input&&input.files&&input.files[0];if(!f)return;
 const name=exName(cardId);if(!name||!formCheckOn(name))return;
 _formUp[cardId]={pct:0};formSay(cardId);
 const xhr=new XMLHttpRequest();
 xhr.open('POST',formUploadUrl(cardId,name,f.name));
 Object.entries(CLIENT_HEADERS).forEach(([k,v])=>xhr.setRequestHeader(k,v));
 xhr.setRequestHeader('Content-Type',/^video\//.test(f.type)?f.type:'application/octet-stream');
 xhr.upload.onprogress=ev=>{if(ev.lengthComputable){_formUp[cardId]={pct:Math.round(ev.loaded/ev.total*100)};formSay(cardId)}};
 xhr.onload=()=>{let body=null;try{body=JSON.parse(xhr.responseText)}catch(e){}
  if(xhr.status===200&&body&&body.ok&&FORM_ID_RX.test(body.job||'')){delete _formUp[cardId];
   const c=parseCardId(cardId),rec={id:body.job,date:formCardDate(cardId),exercise:name,state:'pending',at:new Date().toISOString()};
   if(c&&FORM_SLOT_RX.test(c.sec+c.idx))rec.slot=c.sec+c.idx;
   if(!storeFormCheck(rec))_formUp[cardId]={err:'Sent, but the phone could not store it (storage full).'};
   formSay(cardId);renderFormChecks(name);schedulePush()}
  else{_formUp[cardId]={err:formUpError(xhr.status,body)};formSay(cardId)}};
 xhr.onerror=()=>{_formUp[cardId]={err:formUpError(0,null)};formSay(cardId)};
 xhr.send(f);input.value=''}

/* The newest record for an exercise (null without one). */
function latestFormCheck(name){return loadFormChecks().find(x=>x.exercise===name)||null}
/* The card's result block: only on a card that can check (or has a result), so every other card's markup is exactly
   what it was before v204. */
function formCheckResultHtml(name,cardId){const x=latestFormCheck(name);
 return x||formCheckOn(name)?`<div class="fcres" id="fcres-${cardId}">${x?formCheckBody(x):''}</div>`:''}
function formWhen(x){return x.date===workoutDayKey()?'today':fmtHistDate(x.date)}
function formSec(v){return (Math.round(v*10)/10).toFixed(1)}
function formCheckBody(x){
 const head=`<div class="exlogt">Form check · ${escHtml(formWhen(x))}</div>`;
 if(x.state==='pending'){formStateSoon();
  return head+`<div class="small">Video sent at ${escHtml(fmtClock(x.at))} — ${escHtml(formPendingWords(x.id))} The result appears here.</div>`}
 if(x.state==='unavailable')return head+`<div class="small fcerr">${escHtml(x.why.charAt(0).toUpperCase()+x.why.slice(1))}.</div>`;
 if(x.state==='unreadable')return head+`<div class="small fcerr">The PC could not measure this video: ${escHtml(x.why)}.</div><div class="small fclim">${escHtml(FORM_CHECK.limits)}</div>`;
 const P=FORM_PATTERNS[x.pattern],arm=x.reps.some(m=>m.upperArmDeg!==undefined),cm=x.cm===true&&x.reps.some(m=>m.cm!==undefined);
 const th=['Rep','Up s','Pause s','Down s','Range °','Torso °'].concat(arm?['Upper arm °']:[],cm?['Travel cm','m/s']:[],['Score']);
 const rows=x.reps.map(m=>[m.n,formSec(m.liftS),formSec(m.pauseS),formSec(m.lowerS),m.romDeg,m.torsoDeg].concat(arm?[m.upperArmDeg]:[],cm?[m.cm!==undefined?m.cm:'—',m.mps!==undefined?m.mps.toFixed(2):'—']:[],[m.score]));
 const tbl=`<div class="fctblw"><table class="fctbl"><caption class="vh">Each rep of the ${escHtml(P.label)}</caption><thead><tr>${th.map(h=>`<th scope="col">${h}</th>`).join('')}</tr></thead><tbody>${rows.map(r=>`<tr>${r.map(v=>`<td>${escHtml(String(v))}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
 const cue=x.held?`<div class="small fccue">On hold — numbers only, no cue.</div>`:`<div class="small fccue"><b>${x.cueKey==='ok'?'Good':'Fix'}:</b> ${escHtml(x.cue)}</div>`;
 // v205: the replay with the bones, rep counter and cue drawn on it, while the PC keeps it
 const play=formReplayKept(x)?`<button class="btn sec fcplay" onclick="playReel('${escAttr(x.video)}')">▶ Watch the replay</button>`:'';
 const lines=[formRepsVsLog(x),
  x.cut?`${x.cut} more rep${x.cut>1?'s were':' was'} partly out of view (counted, not measured).`:'',
  x.partials?`${x.partials} partial rep${x.partials>1?'s':''} (turned back before the top).`:'',
  x.fade?`Rep 1 → rep ${x.reps.length}: range ${formPct(x.fade.romPct)}, lifting time ${formPct(x.fade.liftPct)}.`:'',
  formFramesLine(x.frames,P),
  typeof x.tookS=='number'?`Checked in ${Math.round(x.tookS)} s on the PC.`:''].filter(Boolean);
 return head+`<div class="small"><b>${x.reps.length} rep${x.reps.length>1?'s':''} · score ${x.score}/100</b> (tempo and range against the ${escHtml(P.label)} checklist)</div>`
  +cue+play+tbl+lines.map(l=>`<div class="small fcline">${escHtml(l)}</div>`).join('')
  +`<div class="small fclim">${escHtml(FORM_CHECK.limits)}</div>`}
/* What the PC says about a pending upload (form-state.json): running it now, an error, or nothing heard yet. */
function formPendingWords(id){const s=_formState,j=s&&s.jobs&&s.jobs[id];
 if(s&&s.running===id)return 'the PC is checking it now.';
 if(j&&j.state==='write-error')return 'the PC checked it but could not send the result yet; it retries on the next upload.';
 if(s&&!j&&['crash','config-error'].includes(s.lastResult))return 'the PC\'s form check stopped ('+String(s.error||s.lastResult).slice(0,120)+').';
 return 'waiting for the PC to check it.'}
/* Fetch form-state.json at most every 20 s, and only while a card shows a pending check; re-render the cards after. */
function formStateSoon(){if(!serverHas('form')||_formStateP||Date.now()-_formStateAt<20000)return;
 _formStateAt=Date.now();
 _formStateP=fetch('form-state.json',{cache:'no-store'}).then(r=>r.ok?r.json():null).catch(()=>null)
  .then(s=>{_formStateP=null;if(s&&typeof s=='object'&&!Array.isArray(s)){_formState=s;renderFormChecks()}})}
function formPct(p){return (p>0?'+':p<0?'−':'±')+Math.abs(p)+'%'}
function formFramesLine(f,P){const out=f.total-f.used;if(!out)return `Tracked all ${f.total} frames.`;
 const why=[f.hidden?f.hidden+' with the '+P.label+"'s joints hidden":'',f.noBody?f.noBody+' with no body found':'',f.drift?f.drift+' tracking someone or something else':''].filter(Boolean).join(', ');
 return `Tracked ${f.used} of ${f.total} frames (${out} left out: ${why}).`}
/* The video's rep count against the working sets logged for that exercise on that date. */
function formRepsVsLog(x){const seen=x.reps.length+(x.cut||0);
 const sets=loadWorkoutLog().filter(e=>e&&e.exercise===x.exercise&&e.date===x.date&&isWorkSet(e)&&Number.isInteger(e.reps)).map(e=>e.reps);
 if(!sets.length)return `The video shows ${seen} rep${seen>1?'s':''} (no working sets logged for it that day).`;
 if(sets.includes(seen))return `The video shows ${seen} rep${seen>1?'s':''} — matches a logged set.`;
 return `The video shows ${seen} rep${seen>1?'s':''}; you logged ${sets.join(', ')}.`}
/* Re-render the result block of every card on screen showing that exercise (or every one). */
function renderFormChecks(name){const c=$("content");if(!c||!c.querySelectorAll)return;
 Array.from(c.querySelectorAll('.ex[data-n]')).forEach(card=>{if(name&&card.dataset.n!==name)return;
  const el=$("fcres-"+card.id.slice(3));if(el){const x=latestFormCheck(card.dataset.n);el.innerHTML=x?formCheckBody(x):''}})}

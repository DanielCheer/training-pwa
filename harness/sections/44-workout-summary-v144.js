/* Public harness section — v144 post-workout summary, the phone side. Logging a set and End Workout write
   dj-workout-ctx (today's lifts with the SAME targets the cards show, via targetFor; a guardrail lift carries its
   hold reason); a `workout-summary` inbox entry lands in dj-workout-summaries and renders as the Home card with
   every section, Food included, all model text escaped; a malformed one is skipped loudly; newest first, capped;
   the status line reads summary-state.json; no card without a summary or the server feature. */
module.exports=async({run,ok,MOD})=>{
console.log('\n=== P44. Post-workout summary (v144) ===');
const SRV=x=>x.replace(/const SERVER=null;/,'const SERVER={push:true,inbox:true,summary:true};').replace("const HAS_SERVER=!!SERVER&&location.protocol.startsWith('http');","const HAS_SERVER=!!SERVER;");
const probe=`(function(){var R={};var T=localDayKey(),wd=wdKeyOf(T);
 fetch=function(){return Promise.resolve({ok:false,status:503,json:function(){return Promise.resolve(null)}})};setTimeout=function(){return 1};
 var found=null,look=function(){var D=dayObj(wd);for(var s in D.secs){var l=D.secs[s]||[];for(var i=0;i<l.length;i++)if(l[i]&&Array.isArray(l[i].rx)&&ldOf(l[i].n)&&!isTimed(l[i].n))return {sec:s,i:i,n:l[i].n}}return null};
 found=look();if(!found)for(var g=0;g<GYM_SESSIONS.length&&!found;g++){setGymSession(GYM_SESSIONS[g].id);found=look();if(!found)setGymSession('')}
 R.found=found;if(!found)return R;
 setDay(wd);setSec(found.sec);var id=wd+found.sec+found.i;
 R.before=localStorage.getItem('dj-workout-ctx');
 var w=document.getElementById('setw-'+id);if(w)w.value='100';document.getElementById('setr-'+id).value='6';
 if(!w&&ldCfg(found.n).plates&&loadModeFor(found.n)==='plates')tapPlate(id,PLATE_SIZES[0]);
 addSet(id);R.ctx1=JSON.parse(localStorage.getItem('dj-workout-ctx')||'null');
 R.want=R.ctx1?R.ctx1.lifts.map(function(l){var t=targetFor(l.exercise,l.sec);return t?{kind:t.kind,weight:t.weight,unit:t.unit,text:t.text}:null}):null;
 R.holds=R.ctx1?R.ctx1.lifts.map(function(l){return [l.hold,holdReason(l.exercise)]}):null;
 var hk=Object.keys(TARGETS).filter(function(k){return TARGETS[k].hold})[0];R.holdKey=hk||null;R.holdReason=hk?holdReason(hk):null;R.holdRaw=hk?TARGETS[hk].hold:null;
 endDay();R.ctx2=JSON.parse(localStorage.getItem('dj-workout-ctx')||'null');
 // the inbox entry -> the card
 var sec=function(h){return {headline:h,progress:['Row 135 x 6 <b>'],improve:['Beat 6 on set 3'],add:['Face pulls'],goal:'On track & steady',
  next:['Row 140'],food:{verdict:'Protein short <script>',changes:['Add a shake']},flags:['Elbow note']}};
 applySharedEntries([{id:'ws-2026-10-25-1',type:'workout-summary',date:'2026-10-25',day:'sun',sess:null,sets:9,model:'m',at:'2026-10-25T20:00:00Z',sections:sec('Older day')},
  {id:'ws-'+T+'-1',type:'workout-summary',date:T,day:wd,sess:null,sets:12,model:'m',at:T+'T20:00:00Z',sections:sec('Great <i>session</i>')},
  {id:'ws-bad-1',type:'workout-summary',date:T,sets:3,sections:{headline:'x'}}]);
 R.stored=JSON.parse(localStorage.getItem('dj-workout-summaries')||'[]').map(function(x){return x.id});
 R.imported=JSON.parse(localStorage.getItem('dj-shared-imported-ids')||'[]');
 renderSummaryCard();R.card=document.getElementById('summarySlot').innerHTML;
 // cap: WORKOUT_SUMMARY_CAP newest kept
 var many=[];for(var i=0;i<WORKOUT_SUMMARY_CAP+3;i++){var d=fmtDayKey(new Date(2026,0,1+i));many.push({id:'ws-'+d+'-1',type:'workout-summary',date:d,sets:5,at:d+'T20:00:00Z',sections:sec('Day '+i)})}
 applySharedEntries(many);var all=JSON.parse(localStorage.getItem('dj-workout-summaries'));R.cap=all.length;R.newest=all[0].date;R.oldestKept=all[all.length-1].date;
 // status lines
 var fut=new Date(Date.now()+6*36e5).toISOString();
 R.st={running:summaryStatusLine({lastResult:'running',queued:{date:T}}),limit:summaryStatusLine({lastResult:'estimator-error',queued:{date:T},limit:true,autoRetryAt:fut,error:'claude error: hit your weekly limit'}),
  fail:summaryStatusLine({lastResult:'invalid-output',queued:{date:T},autoRetryAt:fut,error:'shape: next must be a list'}),done:summaryStatusLine({lastResult:'written',queued:null}),fut:fmtClock(Date.parse(fut))};
 setGymSession('');
 return R})()`;
const n=run(MOD,2026,9,26,{probe,patch:SRV,seed:[['dj-seeded','x']]});
if(n.fatal){ok(false,'threw '+n.fatal.split('\n').slice(0,3).join(' | '));return}
const R=n.probe;
if(!R.found){ok(false,'no loadable lift on today\'s tab');return}
const c1=R.ctx1||{};
ok(R.before===null&&c1.v===1&&c1.date&&c1.lastSetAt&&c1.endedAt===null,'logging a set writes dj-workout-ctx (v1, today, lastSetAt, not ended)');
ok(Array.isArray(c1.lifts)&&c1.lifts.some(l=>l.exercise===R.found.n&&l.slot===R.found.sec+R.found.i),'the context lists today\'s lifts by slot, '+R.found.n+' included');
ok(JSON.stringify(c1.lifts.map(l=>l.target))===JSON.stringify(R.want),'every lift\'s target is exactly targetFor() — the rule the card shows');
ok(R.holds.every(([a,b])=>a===b),'every lift carries its TARGETS hold reason (null when none)');
if(R.holdKey)ok(R.holdReason===(typeof R.holdRaw==='string'?R.holdRaw:'hold'),'a guardrail lift\'s hold reason is its TARGETS hold ("'+R.holdReason+'")');
ok(c1.phase&&typeof c1.phase.held==='boolean'&&c1.repCap>0&&c1.dayTargets&&Array.isArray(c1.nutrients)&&Array.isArray(c1.shakes),'it carries the phase (held or not), the rep cap, day targets, nutrient targets and shake presets');
ok(R.ctx2&&R.ctx2.endedAt&&R.ctx2.lastSetAt===c1.lastSetAt,'End Workout stamps endedAt and keeps lastSetAt');
ok(R.stored.join()===['ws-'+c1.date+'-1','ws-2026-10-25-1'].join(),'summaries are stored newest first, one per id: '+R.stored.join());
ok(R.imported.includes('ws-bad-1')&&n.errors.some(e=>/workout-summary ws-bad-1 malformed/.test(e))&&!R.stored.includes('ws-bad-1'),'a malformed summary is skipped with a console error and never retried');
ok(['Progress','Improve','Add next time','Next session','Goal','Food','Flags'].every(h=>R.card.includes('>'+h+'<')),'the card shows every section, Food included');
ok(R.card.includes('Great &lt;i&gt;session&lt;/i&gt;')&&R.card.includes('Protein short &lt;script&gt;')&&!/<script>|<i>session/.test(R.card),'all model text is escaped');
ok(/Earlier summaries \(1\)/.test(R.card)&&R.card.indexOf('Older day')>R.card.indexOf('Great'),'older summaries sit in a collapsed "Earlier summaries" list');
ok(R.cap===30&&R.oldestKept>'2026-01-03','at most WORKOUT_SUMMARY_CAP summaries are kept, the newest ('+R.cap+')');
ok(R.st.running==='Writing your workout summary…'&&R.st.limit==='Workout summary waiting for the Claude limit until ~'+R.st.fut+'.'&&/^Workout summary failed: shape: next must be a list · retrying ~/.test(R.st.fail)&&R.st.done==='','status lines: writing, waiting for the limit, failed + retry, nothing once written');
const none=run(MOD,2026,9,26,{seed:[['dj-seeded','x']],probe:`document.getElementById('summarySlot').innerHTML`});
ok(!none.fatal&&none.probe==='','no card when nothing is stored and the server has no summary feature');
const seeded=run(MOD,2026,9,26,{probe:`({seed:!!(SEED&&SEED['dj-workout-summaries']),card:document.getElementById('summarySlot').innerHTML})`});
if(!seeded.fatal&&seeded.probe.seed)ok(/Workout summary/.test(seeded.probe.card)&&/>Food</.test(seeded.probe.card),'the demo seed summary renders on Home');
};

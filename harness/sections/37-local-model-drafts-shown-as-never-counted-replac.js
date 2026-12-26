/* Public harness section — asserts only engine behaviour on fixtures it seeds itself (or values
   derived from the loaded data), so it passes on the demo and on a private overlay alike. */
module.exports=async({run,ok,MOD,ORIG,has,fs,path,DIR,PRIV})=>{{
// ---------- 37. Local-model drafts: count provisionally on the Today card only, replaced by the final (v119 → v132) ----------
console.log('\n=== 37. Local-model drafts — provisional ≈ on Today, final everywhere else (v132) ===');
{const D='2026-10-18',Y='2026-10-17';
 const pend=(id,n,at,x)=>Object.assign({id,n,at,pending:true,kcal:0,p:0,c:0,f:0},x||{});
 const seed=[['dj-foodlog-'+D,JSON.stringify([pend('f-A','pho','2026-10-18T15:40:00Z'),
   pend('f-B','','2026-10-18T15:58:00Z',{photoQueued:true}),
   {id:'f-C',n:'rice',kcal:500,p:10,c:100,f:2},
   pend('f-D','mystery bowl','2026-10-18T15:59:00Z'),
   pend('f-H','burger','2026-10-18T15:41:00Z'),
   pend('f-E','rice again','2026-10-18T15:42:00Z',{photo:'food-photos/e.jpg'})])],
  ['dj-foodlog-'+Y,JSON.stringify([{id:'f-Y2',n:'eggs',kcal:300,p:20,c:2,f:22},pend('f-Y','oats','2026-10-17T15:40:00Z')])]];
 const a=run(MOD,2026,9,18,{draft:true,seed,probe:'({srv:!!SERVER,drafts:serverHas("drafts"),autofill:serverHas("autofill")})'}); // noon local = 16:00Z
 ok(!a.fatal,'runs'+(a.fatal?': '+a.fatal.split('\n')[0]:''));
 const m=a.draft||{},T=a.cap&&a.cap.dayT;
 ok(m.r1&&m.r1.touched&&m.r1.touchedToday,'applyDrafts reports what it touched');
 ok(m.A1&&m.A1.pending===true&&m.A1.kcal===0&&m.A1.draft&&m.A1.draft.kcal===244,'draft lands on entry.draft; pending + 0 macros untouched');
 ok(m.C1&&m.C1.kcal===500&&m.C1.draft&&m.C1.draft.kcal===999&&m.tot1&&m.tot1.final.kcal===500,'a draft on a final meal never changes its counted macros');
 const t1=m.tot1||{};
 ok(t1.final&&t1.final.kcal===500&&t1.draft.kcal===724&&t1.draft.n===2&&t1.prov.kcal===1224&&t1.prov.p===10+16+10,
  'draft lands → prov = final + countable drafts (final 500 + ≈244 + ≈480 = 1224; '+JSON.stringify(t1.prov)+')');
 ok(t1.kcal===undefined&&t1.p===undefined,'no flat kcal/p on the totals: every consumer names final or prov');
 ok(m.H1&&m.H1.draft&&m.H1.draft.hold==='placeholder'&&t1.unsure===1&&t1.waiting===3,'a held draft keeps its number but is not counted (unsure 1, waiting '+t1.waiting+')');
 ok(/≈244 kcal/.test(m.list1)&&/draft, counted ≈/.test(m.list1),'row shows ≈244 kcal, counted ≈');
 ok(/≈1000 unsure — not counted/.test(m.list1),'held row says "≈1000 unsure — not counted"');
 ok(/photo waiting to upload/.test(m.list1),'queued-photo meal says photo waiting (no "drafting…")');
 ok(/draft: estimator-unsure/.test(m.list1),'reported skip shows its reason on the row');
 ok(/>≈1224<\/b>/.test(m.totals1)&&/>≈36g<\/b>/.test(m.totals1),'Today card numbers are the provisional total, marked ≈');
 ok(/incl\. ≈724 kcal · ≈26g protein from 2 local estimates: /.test(m.totals1)&&/>pho<\/b> ≈244 kcal \/ 16 g/.test(m.totals1)&&/>rice again<\/b> ≈480 kcal \/ 10 g/.test(m.totals1)&&/Claude's count replaces them/.test(m.totals1),'Today card names each estimated meal with its numbers (v145)');
 ok(!/run high/.test(m.totals1),'the old hardcoded "photo drafts run high" is gone (drafts ran LOW on real meals)');
 ok(/not counted above yet: .*mystery bowl/.test(m.totals1),'the not-counted line names the meals');
 ok(/class="sbf sbd"/.test(m.totals1),'the draft share is a lighter bar segment');
 ok(/⏳ 3 meals pending — not counted above yet/.test(m.totals1),'meals with no countable draft are still called out as not counted');
 // final-only consumers: Meal History, verdict, CSV
 ok(m.totY&&m.totY.final.kcal===300&&m.totY.prov.kcal===700,'an earlier day with a draft: final 300, prov 700');
 ok(/≈700 kcal · ≈40g P/.test(m.hist1)&&/includes 1 estimate: oats/.test(m.hist1)&&/≈400 · 20P <span[^>]*>local est\./.test(m.hist1),'Meal History: a past day keeps its estimate, ≈, named (v145)');
 const kl=T&&T.kcal[0];
 ok(m.verdict1&&/3 meals not counted yet/.test(m.verdict1)&&/Includes 2 local estimates \(pho, rice again\)/.test(m.verdict1)&&!/kcal under|short on protein/.test(m.verdict1),'verdict: names the estimates, no under call while meals are uncounted (v145)');
 ok(m.verdictDone&&/≈/.test(m.verdictDone)&&!/not counted yet/.test(m.verdictDone)&&(kl-200>1224?/≈\d+ kcal under/.test(m.verdictDone):true),'verdict with only estimates left judges prov, marked ≈ ('+m.verdictDone+')');
 const h1=(m.csv1||[[]])[0],rA=(m.csv1||[]).find(r=>r[2]==='pho');
 ok(rA&&rA[3]===''&&rA[h1.length-3]===244&&rA[h1.length-2]===16&&rA[h1.length-1]==='pending','CSV: a pending meal has blank macros (not 0), its estimate in the Draft columns, Status pending');
 // the final count reports a duplicate: that draft stops counting
 ok(m.totDup&&m.totDup.draft.n===1&&m.totDup.draft.kcal===244&&m.totDup.prov.kcal===744&&m.totDup.unsure===2,'a draft the final count calls a duplicate is not counted');
 ok(/≈480 duplicate — not counted/.test(m.listDup),'duplicate row says so');
 ok(!/⚠ Draft/.test(m.strip1),'no draft warning when nothing is overdue and the last run was ok');
 ok(m.tot2&&m.tot2.draft.n===1&&m.tot2.draft.kcal===480&&m.tot2.prov.kcal===980,'rename makes the draft stale: it stops counting');
 ok(/drafting…/.test(m.list2)===a.probe.drafts,'the stale row says "drafting…" only when a server makes drafts ('+a.probe.drafts+')');
 ok(a.probe.autofill?/counted by the nightly auto-fill/.test(m.list2):(/not counted until it has numbers/.test(m.list2)&&!/auto-fill|Count now/.test(m.list2)),'a pending row names what will count it (auto-fill only when the server has it)');
 ok(m.D_busy&&m.D_busy.pending===true&&/draft: PC GPU busy — retrying/.test(m.listBusy),'gpu-busy: the meal stays pending and the row says "PC GPU busy"');
 if(a.probe.srv){ // a companion server is configured: the draft line is live
  ok(/⚠ Draft \(PC local model\): 1 meal has waited 5\+ min/.test(m.strip2),'event-keyed freshness: a meal waiting too long turns the strip amber');
  ok(/⚠ Draft .*FAILED — ollama-down/.test(m.strip3),'worker error surfaces on the strip');
  ok(/⚠ Draft .*PC GPU busy — retrying \(no CPU fallback\)/.test(m.stripBusy),'gpu-busy on the strip, never "FAILED"');
 }else ok(/Static demo/.test(m.strip2)&&/Static demo/.test(m.strip3)&&/Static demo/.test(m.stripBusy),'SERVER=null: no draft line — the strip says the server features are off');
 ok(m.A3&&m.A3.draft.kcal===488&&m.A4&&m.A4.draft.kcal===488,'newer draft applies; an older one never overwrites');
 ok(m.tot4&&m.tot4.prov.kcal===500+488+480,'the new draft counts in its place');
 ok(m.A5&&m.A5.pending===undefined&&m.A5.kcal===500&&m.A5.draft&&m.A5.draft.kcal===488,'final food-update clears pending and keeps the draft');
 ok(m.tot5&&m.tot5.final.kcal===1000&&m.tot5.draft.n===1&&m.tot5.prov.kcal===1000+480,'the final replaces the draft: 1000 final + ≈480, never 500 + ≈488 twice ('+JSON.stringify(m.tot5&&m.tot5.prov)+')');
 ok(/local est\. 488 kcal \/ 32 g → Claude 500 \/ 33 \(local was 2% low\)/.test(m.list5),'final row: local estimate vs Claude, and which way it was off (v145)');
 ok(m.A5&&m.A5.countedBy==='claude','the food-update marks who counted it');
 const hdr=(m.csv||[[]])[0],row=(m.csv||[]).find(r=>r[2]==='pho large');
 ok(hdr[hdr.length-3]==='Draft kcal'&&hdr[hdr.length-2]==='Draft protein (g)'&&hdr[hdr.length-1]==='Status'&&row&&row[hdr.length-3]===488&&row[3]===500,'CSV: Draft kcal + Draft protein before Status');
 ok(m.moved&&m.moved.draft&&m.moved.draft.kcal===488,'food-move carries the draft with the meal');
 ok(m.unknownAdded===0&&!(m.imported||[]).includes('fut-1'),'unknown inbox type: not added as a meal, not marked imported');
 ok(!a.errors.length,'no console errors ('+a.errors.join(' | ')+')');

 // the same app on a server-backed install over http
 const SRV=x=>x.replace(/const SERVER=null;/,'const SERVER={push:true,inbox:true,autofill:true,drafts:true,photos:true};').replace("const HAS_SERVER=!!SERVER&&location.protocol.startsWith('http');","const HAS_SERVER=!!SERVER;");
 const failedAF=['af-state',JSON.stringify({lastRun:'2026-10-18T08:30:05Z',lastResult:'estimator-error',filled:[],skipped:[],error:"claude error: You've hit your weekly limit · resets 7am (America/Toronto)"})];
 const b=run(MOD,2026,9,18,{seed:seed.concat([failedAF]),patch:SRV,probe:'(function(){renderFoodLog();return {d:serverHas("drafts"),h:document.getElementById("logList").innerHTML,t:document.getElementById("logTotals").innerHTML}})()'});
 if(b.fatal)ok(false,'server-backed run threw '+String(b.fatal).slice(0,160));
 else{
  ok(b.probe.d&&(/drafting…/.test(b.probe.h)&&/counted by Claude as it lands, or “Count now”/.test(b.probe.h)),'server-backed: a pending row without a draft says "drafting…" and that Claude counts it as it lands');
  ok(/Last count failed — You&#39;ve hit your weekly limit · resets 7am \(America\/Toronto\)\. Tap Count now to retry\./.test(b.probe.t),'the last final run failed: the Today card shows why, with Count now to retry');
 }

 // adding a meal pushes immediately and retries a failed push after 5, 15, 45 s
 const PUSH_PROBE=`(function(){var c={calls:[],delays:[]};globalThis.__PUSHCAP=c;
  fetch=function(u){c.calls.push(String(u));return Promise.resolve({ok:false,status:503,json:function(){return Promise.resolve(null)}})};
  awaitFill=function(){return Promise.resolve()}; // v138: the count poll has its own timers; this probe is about the push retries
  setTimeout=function(fn,ms){if(PUSH_RETRY_S.indexOf(ms/1000)>=0){c.delays.push(ms);Promise.resolve().then(fn)}return 1};
  document.getElementById('mealText').value='protein shake';logTextMeal();
  c.atOnce=c.calls.filter(function(u){return u==='push-logs'}).length;return true})()`;
 const p=run(MOD,2026,9,18,{seed,patch:SRV,probe:PUSH_PROBE});
 if(p.fatal)ok(false,'push run threw '+String(p.fatal).slice(0,160));
 else{
  for(let i=0;i<20;i++)await new Promise(r=>setImmediate(r));
  const pc=p.ctx.__PUSHCAP;
  ok(pc.atOnce===1,'adding a meal pushes at once, not after the 4 s debounce ('+pc.atOnce+')');
  ok(pc.calls.filter(u=>u==='push-logs').length>=4&&pc.delays.join()==='5000,15000,45000','a failed push is retried after 5, 15 and 45 s, then left to the next trigger ('+pc.delays.join()+')');
 }
 const q=run(MOD,2026,9,18,{seed,probe:PUSH_PROBE}); // file:// (and SERVER=null on the demo): no server to reach
 if(q.fatal)ok(false,'plain push run threw '+String(q.fatal).slice(0,160));
 else{for(let i=0;i<20;i++)await new Promise(r=>setImmediate(r));
  ok(q.ctx.__PUSHCAP.calls.length===0,'no server (SERVER=null / file://): adding a meal makes no network call');}
}
}};

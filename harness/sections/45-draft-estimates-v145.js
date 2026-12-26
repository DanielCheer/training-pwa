/* Public harness section — v145: a local estimate stays visible (≈, named) on every day until the final count
   replaces it, and a counted meal that kept its estimate says how far off it was and which way. The local model's
   usual error shows only once DRAFT_BIAS_MIN_N meals have both numbers; held estimates are never compared. */
module.exports=async({run,ok,MOD})=>{
console.log('\n=== P45. Local estimates on every day + estimate vs final (v145) ===');
const D='2026-10-18',Y='2026-10-17',X='2026-10-16';
const fin=(id,n,kcal,p,dk,dp,x)=>Object.assign({id,n,kcal,p,c:10,f:10,draft:{kcal:dk,p:dp,c:1,f:1,of:{n,photo:''},at:'2026-10-16T12:00:00Z',src:'text'}},x||{});
const pend=(id,n,dk,dp)=>({id,n,pending:true,kcal:0,p:0,c:0,f:0,at:'2026-10-18T15:00:00Z',draft:{kcal:dk,p:dp,c:1,f:1,of:{n,photo:''},at:'2026-10-18T15:01:00Z',src:'text'}});
// compared meals (with the manual one, -50/-50): kcal -50,-34,-30,-20,-10,+5 → median -25; protein -50,-40,-25,-20,0,+10 → -22.5 → -22 (JS Math.round)
const five=[fin('f-1','a',1000,50,660,30),fin('f-2','b',500,40,400,30),fin('f-3','c',1000,50,700,40),fin('f-4','d',1000,50,900,50),fin('f-5','e',1000,50,1050,55),
 fin('f-H','held',1000,50,100,5,{draft:{kcal:100,p:5,c:1,f:1,of:{n:'held',photo:''},hold:'placeholder',at:'2026-10-16T12:00:00Z'}}),
 fin('f-M','typed',800,40,400,20,{countedBy:'manual'})];
const probe=`(function(){var R={};R.acc=draftAccuracy();R.bias=draftBiasTxt();renderFoodLog();renderMealHistory();
 R.totals=document.getElementById('logTotals').innerHTML;R.hist=document.getElementById('mealHistory').innerHTML;R.list=document.getElementById('logList').innerHTML;
 R.ty=dayFoodTotals('${Y}');return R})()`;
// with 7 compared (5 + held excluded + manual) — the manual one is still a comparison (-50/-50)
const seedA=[['dj-foodlog-'+X,JSON.stringify(five)],
 ['dj-foodlog-'+Y,JSON.stringify([{id:'f-y1',n:'eggs',kcal:300,p:20,c:2,f:22},pend('f-y2','beef rice',712,39),{id:'f-y3',n:'mystery',pending:true,kcal:0,p:0,c:0,f:0,at:'2026-10-17T20:00:00Z'}])],
 ['dj-foodlog-'+D,JSON.stringify([pend('f-d1','pho',244,16)])]];
const a=run(MOD,2026,9,18,{seed:seedA,probe});
ok(!a.fatal,'runs'+(a.fatal?': '+String(a.fatal).split('\n')[0]:''));
const r=a.probe||{};
ok(r.acc&&r.acc.n===6&&r.acc.ok===true,'held estimates are never compared; 6 meals have both numbers ('+JSON.stringify(r.acc)+')');
ok(r.acc&&r.acc.kcal===-25&&r.acc.p===-22,'median signed error over the compared meals ('+(r.acc&&r.acc.kcal)+'% kcal, '+(r.acc&&r.acc.p)+'% protein)');
ok(/local estimates usually run 25% low on calories, 22% low on protein \(6 meals\)/.test(r.totals||''),'Today card shows the usual error next to a live estimate');
ok(/local est\. 400 kcal \/ 20 g → you 800 \/ 40 \(local was 50% low\)/.test(r.hist||''),'a meal DJ typed by hand compares against "you", not Claude');
ok(/local est\. 1,050 kcal \/ 55 g → Claude 1,000 \/ 50 \(local was 5% high\)/.test(r.hist||''),'an estimate that ran high says "high"');
ok(!/local est\. 100 kcal/.test(r.hist||''),'a held estimate gets no comparison line');
ok(r.ty&&r.ty.est.length===1&&r.ty.est[0].label==='beef rice'&&r.ty.unknown.length===1&&r.ty.unknown[0].label==='mystery'&&r.ty.prov.kcal===1012&&r.ty.waiting===1,'dayFoodTotals names the estimated and the uncounted meals');
ok(/≈1012 kcal · ≈59g P/.test(r.hist||'')&&/includes 1 estimate: beef rice/.test(r.hist||'')&&/1 not counted: mystery/.test(r.hist||'')&&/⏳ not counted yet/.test(r.hist||''),'Meal History: ≈ total, the estimated meal named, the uncounted one says "not counted yet" (never 0)');
ok(!a.errors.length,'no console errors ('+(a.errors||[]).join(' | ')+')');
// below DRAFT_BIAS_MIN_N: no usual-error line, but each meal's own comparison still shows
const b=run(MOD,2026,9,18,{seed:[['dj-foodlog-'+X,JSON.stringify(five.slice(0,2))],['dj-foodlog-'+D,JSON.stringify([pend('f-d1','pho',244,16)])]],probe});
const s=b.probe||{};
ok(s.acc&&s.acc.n===2&&s.acc.ok===false&&s.bias==='','below DRAFT_BIAS_MIN_N the usual error is not shown ('+(s.acc&&s.acc.n)+' meals)');
ok(!/usually run/.test(s.totals||'')&&/local was 34% low/.test(s.hist||''),'…but each meal still shows how far off its estimate was');
// a manual count on a pending meal marks countedBy
const c=run(MOD,2026,9,18,{seed:[['dj-foodlog-'+D,JSON.stringify([pend('f-d1','pho',244,16)])]],probe:`(function(){
 setTimeout=function(){return 1};editFoodLogEntry(loadFoodLog()[0].id);[['kcal',300],['p',20],['c',30],['f',10]].forEach(function(kv){document.getElementById('fe-'+kv[0]).value=String(kv[1])});
 saveFoodEdit();var e=loadFoodLog()[0];renderFoodLog();return {e:e,list:document.getElementById('logList').innerHTML}})()`});
const m=c.probe||{};
ok(m.e&&!m.e.pending&&m.e.countedBy==='manual'&&/→ you 300 \/ 20 \(local was 19% low\)/.test(m.list||''),'typing all four numbers counts it as "you" and shows how far off the estimate was');
};

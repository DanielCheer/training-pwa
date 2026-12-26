/* Public harness section — a guardrail hold stays a hold after the lift has history (v161, decision 5).
   Before v161 the "logged history beats every seed" rule returned first, so a lift with TARGETS[name].hold and one
   prior set showed go-up / beat-reps and the guardrail vanished. Now a hold always returns kind 'hold' — with
   history at the last top weight ("hold ~<w> · <reason> — keep conservative"), without it at its seed — and it ends
   only when it is removed from TARGETS. A lift with no hold and the same history still progresses. Runs on whatever
   data is loaded: every TARGETS name with a hold, and the first loadable non-hold lift. */
module.exports=async({run,ok,MOD})=>{
console.log('\n=== P56. A guardrail hold stays a hold after the lift has history (v161) ===');
const probe=`(function(){var R={holds:[],plain:null};
 progPhase=BUILD_PHASE;
 var Y=fmtDayKey(new Date(Date.now()-864e5));
 var mk=function(name,w,r){var ld=ldOf(name);return {id:'w-h-'+name,date:Y,day:wdKeyOf(Y),exercise:name,weight:w,sets:1,reps:r,ld:ld,unit:(LOAD_TYPES[ld]&&LOAD_TYPES[ld].unit)||'lb'}};
 var at=function(name,hist){localStorage.setItem('dj-workout-log',JSON.stringify(hist?[hist]:[]));var t=targetFor(name,'main');return t&&{kind:t.kind,weight:t.weight,text:t.text}};
 Object.keys(TARGETS).forEach(function(name){var tg=TARGETS[name];if(!tg.hold||!ldOf(name))return;
  var c=LOAD_TYPES[ldOf(name)];if(c.effort)return;     // a timed hold progresses in time; none carries a guardrail
  var w=tg.t0!=null?tg.t0+20:100;
  R.holds.push({name:name,reason:typeof tg.hold=='string'?tg.hold:'',t0:tg.t0==null?null:tg.t0,w:w,
   none:at(name,null),earned:at(name,mk(name,w,REP_CAP+1)),short:at(name,mk(name,w,REP_CAP-2))})});
 var plain=Object.keys(TARGETS).find(function(n){var t=TARGETS[n],ld=ldOf(n);return !t.hold&&ld&&!LOAD_TYPES[ld].effort&&!LOAD_TYPES[ld].optionalLoad});
 if(plain)R.plain={name:plain,inc:incFor(plain),earned:at(plain,mk(plain,100,REP_CAP+1)),short:at(plain,mk(plain,100,REP_CAP-2))};
 localStorage.setItem('dj-workout-log','[]');
 return R})()`;
const n=run(MOD,2026,9,26,{probe});
if(n.fatal){ok(false,'threw '+n.fatal.split('\n')[0]);return}
const R=n.probe,J=JSON.stringify;
ok(R.holds.length>0,'the loaded TARGETS has at least one guardrail hold to test ('+R.holds.map(h=>h.name).join(', ')+')');
R.holds.forEach(h=>{
 ok(h.none&&h.none.kind==='hold'&&h.none.weight===h.t0,h.name+': with no history it holds its seed ('+(h.none&&h.none.text)+')');
 [['earned','REP_CAP+ reps'],['short','fewer reps']].forEach(([k,lab])=>{
  const t=h[k];
  ok(t&&t.kind==='hold'&&t.weight===h.w,h.name+': after a prior set of '+lab+' it is still a hold at the last top weight '+h.w+' (got '+J(t)+')');
  ok(t&&t.text.indexOf('hold ~')===0&&t.text.indexOf(h.reason)>=0&&/keep conservative/.test(t.text)&&!/go up|beat .* reps/.test(t.text),h.name+': the text reads "hold ~… · '+h.reason+' — keep conservative": "'+(t&&t.text)+'"');
 });
});
if(R.plain){
 ok(R.plain.earned.kind==='go-up'&&R.plain.earned.weight===100+R.plain.inc,R.plain.name+' (no hold) with the same REP_CAP+ rep history still goes up: '+J(R.plain.earned));
 ok(R.plain.short.kind==='beat-reps'&&R.plain.short.weight===100,R.plain.name+' (no hold) with fewer reps still says beat the reps: '+J(R.plain.short));
}else ok(false,'no loadable non-hold lift in TARGETS to compare against');
};

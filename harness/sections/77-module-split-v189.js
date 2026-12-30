/* Public harness section — v189: the module split and the shared helpers. app/util.js ($, escHtml, escAttr, DATE_RX,
   validPlates), app/server.js (the SERVER feature list and its key check, A13), app/body.js (the muscle map) and
   app/nutrition.js (a day's food totals and verdict) hold code that used to live in four other files; the card id,
   the session of a day, "is this today's tab" and a session's top set each have one helper. Runs on either data set:
   the SERVER patches match both spellings (null in the demo, an object in a private profile). */
module.exports=({run,ok,MOD})=>{
console.log('\n=== P77. Module split and shared helpers (v189) ===');
const J=JSON.stringify,SRV=/const SERVER=(null|\{[^}]*\});/;
{const n=run(MOD,2026,11,26,{hour:20,probe:`(function(){var D=dayObj(wdKeyOf(localDayKey())),sk=Object.keys(D.secs).find(function(k){return (D.secs[k]||[]).length})||'main';
 var id=cardId(D.k,sk,3);
 return {id:id,parsed:parseCardId(id),bad:[parseCardId(D.k+sk+'add'),parseCardId('xyz1'),parseCardId(D.k+'nosuch1')],
  sess:[sessOf({_sess:'a',sess:'b'}),sessOf({sess:'b'}),sessOf({})],today:(function(){var was=day,t=wdKeyOf(workoutDayKey()),o=DAYS.map(function(d){return d.k}).find(function(k){return k!==t});day=t;var a=isTodayTab();day=o;var b=isTodayTab();day=was;return [a,b]})(),
  top:[{weight:100,reps:5},{weight:110,reps:3},{weight:110,reps:4},{weight:null,reps:12}].reduce(topSet),
  topBw:[{reps:8},{reps:12},{reps:10}].reduce(topSet),topHold:[{sec:30},{sec:45}].reduce(topSet),
  plates:[validPlates({base:45,side:[45,10]}),validPlates({base:45,side:[]}),validPlates({base:'45',side:[]}),validPlates({base:45,side:['x']}),validPlates(null),validPlates({base:45})],
  date:[DATE_RX.test('2026-12-26'),DATE_RX.test('2026-1-26'),DATE_RX.test('x2026-12-26')],
  macros:MACROS,esc:escAttr('<a href="x">&</a>'),feats:SERVER_FEATURES,
  where:{util:typeof $,srv:typeof serverHas,body:typeof bodyMapHtml,also:typeof mapAlso,nut:typeof dayFoodTotals,verdict:typeof dayVerdict}}})()`});
 if(n.fatal){ok(false,'threw '+n.fatal.split('\n')[0]);return}
 const R=n.probe;
 ok(R.parsed&&R.parsed.idx===3&&R.id===R.parsed.day+R.parsed.sec+3,'cardId and parseCardId are inverses ('+J(R.parsed)+')');
 ok(R.bad.every(x=>x===null),'a picker pseudo id, a non-day and a non-section are not card ids');
 ok(J(R.sess)===J(['a','b',null]),'sessOf: the pick, else the base day\'s session, else null');
 ok(J(R.today)===J([true,false]),'isTodayTab(): true on today\'s weekday tab, false on another ('+J(R.today)+')');
 ok(R.top.weight===110&&R.top.reps===4&&R.topBw.reps===12&&R.topHold.sec===45,'topSet: max weight, ties by reps; bodyweight by reps; holds by seconds');
 ok(J(R.plates)===J([true,true,false,false,false,false]),'validPlates accepts only {base:number, side:[numbers]} ('+J(R.plates)+')');
 ok(J(R.date)===J([true,false,false]),'DATE_RX is a whole YYYY-MM-DD');
 ok(J(R.macros)===J(['kcal','p','c','f']),'MACROS is the shared block\'s list');
 ok(R.esc==='&lt;a href=&quot;x&quot;&gt;&amp;&lt;/a&gt;','escAttr (now in app/util.js) escapes as before');
 ok(Object.values(R.where).every(t=>t==='function'),'every moved name is defined from its new file ('+J(R.where)+')');
 ok(!n.errors.length,'no console errors ('+n.errors.slice(0,2).join(' | ')+')');
}
// A13: a SERVER key that is not a feature, or a non-boolean flag, is a CONFIG ERROR (a typo used to switch a feature off silently)
for(const [txt,want,what] of [['const SERVER={push:true,phots:true};','SERVER.phots is not a server feature','an unknown key'],
                               ['const SERVER={push:1};','SERVER.push must be true or false','a non-boolean flag'],
                               ['const SERVER=[];','SERVER must be null or an object','an array']]){
 const n=run(MOD,2026,11,26,{hour:20,probe:'1',patch:s=>s.replace(SRV,txt)});
 ok(!n.fatal&&n.errors.some(e=>e.includes('CONFIG ERROR')&&e.includes(want)),'SERVER with '+what+' is a CONFIG ERROR ('+(n.errors[0]||'none').slice(0,90)+')');
}
{const n=run(MOD,2026,11,26,{hour:20,probe:'serverHas("nosuch")',patch:s=>s.replace(SRV,'const SERVER={push:true};')});
 ok(n.probe===false&&n.errors.some(e=>e.includes('CONFIG ERROR')&&e.includes('serverHas("nosuch")')),'asking serverHas() about a non-feature is a CONFIG ERROR and false');}
{const n=run(MOD,2026,11,26,{hour:20,probe:'SERVER_FEATURES.length',patch:s=>s.replace(SRV,'const SERVER={'+['push','inbox','autofill','drafts','photos','money','summary','car','form','statements'].map(k=>k+':true').join(',')+'};')});
 ok(n.probe===10&&!n.errors.length,'every listed feature is accepted ('+n.errors.slice(0,1).join('')+')');}
};

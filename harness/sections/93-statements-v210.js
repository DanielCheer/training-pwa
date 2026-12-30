/* Public harness section — v210: the statement totals feed on the phone (app/statements.js). Fictional numbers.
   1. Without SERVER.statements nothing is fetched. With it, a good answer is kept under money-statements; a bad one
      keeps the last good copy and says why in words, one text per server state, and never stores the error.
   2. The kept copy never rides the device push: the payload is built the way pushDeviceLogs builds it. Renaming the key
      to a dj- one is shown to fail that check. */
module.exports=async({run,ok,MOD})=>{
console.log('\n=== P93. Statement totals (v210) ===');
const SRV=(features,more)=>x=>{const s=x.replace(/const SERVER=(null|\{[^;]*\});/,'const SERVER={'+features+'};')
 .replace("const HAS_SERVER=!!SERVER&&location.protocol.startsWith('http');","const HAS_SERVER=!!SERVER;");return more?more(s):s};
const FEED={v:1,generatedAt:'2026-12-02T18:00:00Z',currency:'CAD',needsYou:0,categoryNames:['Zz Marker'],months:[],typical:null,plan:null,otherCurrencies:[]};
const settle=async()=>{for(let i=0;i<20;i++)await Promise.resolve()};
const go=async(features,answer,seed,more)=>{const n=run(MOD,2026,11,4,{patch:SRV(features,more),seed:[['dj-seeded','x'],...(seed||[])],
  probe:`(function(){globalThis.__URLS=[];globalThis.fetch=function(u){if(!/statements/.test(u))return Promise.reject(new Error('x'));__URLS.push(u);return ${answer}};return true})()`});
 if(n.fatal)return {fatal:n.fatal.split('\n')[0]};
 n.ctx.fetchStatements();await settle();
 const get=e=>require('vm').runInContext(e,n.ctx);
 return {urls:n.ctx.__URLS,kept:n.store.get(get('STATEMENTS_KEY')),err:get('_stErr'),push:get('JSON.stringify(gatherDeviceLogs())'),key:get('STATEMENTS_KEY')}};
const reply=o=>'Promise.resolve({json:function(){return Promise.resolve('+JSON.stringify(o)+')}})',cached=JSON.stringify({fetchedAt:'2026-12-01T10:00:00Z',feed:{...FEED,needsYou:7}});
// 1
{const off=await go('push:true,money:true',reply({ok:true,feed:FEED}));
 ok(!off.fatal&&off.urls.length===0&&off.kept===undefined,'no SERVER.statements: nothing is fetched'+(off.fatal?' — '+off.fatal:''));
 const on=await go('push:true,money:true,statements:true',reply({ok:true,feed:FEED}));
 ok(!on.fatal&&on.urls.join()==='statements.json'&&JSON.parse(on.kept).feed.categoryNames[0]==='Zz Marker'&&on.err==='','with it: one GET of statements.json, the feed kept with its fetch time'+(on.fatal?' — '+on.fatal:''));
 const bad=[];for(const [name,answer,rx] of [['not set up',reply({ok:false,state:'not-configured'}),/not set up on the PC/],['settings broken',reply({ok:false,state:'config-error',error:'E1'}),/settings.*E1/],
   ['no file yet',reply({ok:false,state:'no-feed'}),/after the first import/],['bad file',reply({ok:false,state:'bad-feed',error:'months[0].x: E2'}),/could not be read: months\[0\]\.x: E2/],
   ['an old server','Promise.resolve({json:function(){return Promise.reject(new Error("html"))}})',/needs a restart/],['no PC','Promise.reject(new Error("net"))',/Tailscale/]]){
  const r=await go('push:true,money:true,statements:true',answer,[['money-statements',cached]]);
  if(r.fatal||!rx.test(r.err)||r.kept!==cached)bad.push(name+': '+(r.fatal||r.err))}
 ok(!bad.length,'six ways to fail: each says what is wrong and keeps the last good copy'+(bad.length?' — '+bad.join(' | '):''))}
// 2
{const r=await go('push:true,money:true,statements:true',reply({ok:true,feed:FEED})),renamed=await go('push:true,money:true,statements:true',reply({ok:true,feed:FEED}),[],s=>s.replace("STATEMENTS_KEY='money-statements'","STATEMENTS_KEY='dj-money-statements'"));
 const leaks=x=>x.push.includes('Zz Marker')||x.push.includes(x.key);
 ok(!r.fatal&&r.key==='money-statements'&&!!r.kept&&!leaks(r),'the feed is not in the device push'+(r.fatal?' — '+r.fatal:''));
 ok(!renamed.fatal&&!!renamed.kept&&leaks(renamed),'the check works: under a dj- key the same feed would ride the push')}
};

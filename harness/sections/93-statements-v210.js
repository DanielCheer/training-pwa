/* Public harness section — v210 the statement totals feed on the phone, v211 its view (app/statements.js). Fictional
   numbers.
   v211:
   3. One headline spending figure, from the statements. The sheet's own total for the month is only inside the sentence
      that compares the two. Budgets join by name; a category the sheet has no budget for is named, not hidden.
   4. "over" and "partial" are words. A figure nobody has is a dash: no $0.00 is shown for a missing one, with the PC off
      the kept numbers and their age stay, and with nothing kept there is no number at all.
   5. The switch exists only with SERVER.statements; "This month" is the tab as it was.
   v210:
   1. Without SERVER.statements nothing is fetched. With it, a good answer is kept under money-statements; a bad one
      keeps the last good copy and says why in words, one text per server state, and never stores the error.
   2. The kept copy never rides the device push: the payload is built the way pushDeviceLogs builds it. Renaming the key
      to a dj- one is shown to fail that check. */
const cat=(name,amount,count,fixed)=>({name,amount,count,fixed:!!fixed});
const month=(m,status,cats,o)=>{o=o||{};const s=cats.reduce((a,c)=>a+c.amount,0),u=o.u||0,fx=cats.filter(c=>c.fixed).reduce((a,c)=>a+c.amount,0),inc=o.inc==null?302000:o.inc;
 return {month:m,status,accountsMissing:o.miss||0,income:inc,spending:s+u,net:inc-s-u,savingsRate:status==='complete'?Math.round((inc-s-u)/inc*1e4)/1e4:null,savedIn:o.saved||35000,savedOut:o.out||0,
  fixed:fx,variable:s-fx,uncategorised:{amount:u,count:u?3:0,in:o.in||0},categories:cats}};
const VIEW={v:1,generatedAt:'2026-12-27T18:00:00Z',currency:'CAD',needsYou:6,categoryNames:['Rent','Phone','Groceries','Food out','Pharmacy','Transit','Hobby'],
 months:[month('2026-09','complete',[cat('Rent',95000,1,1),cat('Phone',4500,1,1),cat('Groceries',30110,8),cat('Food out',12040,6)]),
  month('2026-10','complete',[cat('Rent',95000,1,1),cat('Phone',4500,1,1),cat('Groceries',28745,7),cat('Food out',19980,9),cat('Hobby',6000,1)]),
  month('2026-11','complete',[cat('Rent',95000,1,1),cat('Phone',4500,1,1),cat('Groceries',31520,9),cat('Food out',24133,11),cat('Pharmacy',2317,2),cat('Transit',1800,4)],{u:4123,in:2500}),
  month('2026-12','partial',[cat('Rent',95000,1,1),cat('Groceries',9904,3)],{miss:2,inc:151000})],
 typical:{months:['2026-09','2026-10','2026-11'],categories:[{name:'Rent',median:95000,suggested:95000},{name:'Phone',median:4500,suggested:5000},{name:'Groceries',median:30110,suggested:31000},{name:'Food out',median:19980,suggested:20000}]},
 plan:{goal:'New bike',target:180000,saved:45000,needPerMonth:22500,typicalSurplus:138607,gap:-116107,reachedMonth:'2027-01'},otherCurrencies:[{currency:'USD',in:0,out:1999}]};
const SHEET={month:'2026-11',spent:1512.35,income:3000,leftOver:1487.65,categories:[{name:'Rent',budget:950,actual:950},{name:'Phone',budget:45,actual:45},{name:' groceries ',budget:300,actual:280},{name:'Food out',budget:200,actual:237.35},{name:'Hobby',budget:null,actual:0}],eatingOut:{},debts:[],errors:[]};
module.exports=async({run,ok,MOD,fs,path,DIR})=>{
console.log('\n=== P93. Statement totals (v210 feed, v211 view) ===');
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
// 3-4: the view, rendered from the fixture
const J=JSON.stringify,text=h=>h.replace(/<option[\s\S]*?<\/option>/g,' ').replace(/<[^>]*>/g,' ').replace(/&#39;/g,"'").replace(/\s+/g,' '),
 view=(st,sheet,err,busy,picked)=>`statementsHTML(${J(st)},${J(sheet||null)},${J(err||'')},${!!busy},'2026-12-29',${J(picked||null)})`;
const kept={fetchedAt:'2026-12-27T19:00:00Z',feed:VIEW},H={},want={full:view(kept,{summary:SHEET}),loading:view(kept,{loading:true}),sheetErr:view(kept,{err:true}),dec:view(kept,{summary:{...SHEET,month:'2026-12',spent:700.5}},'',false,'2026-12'),
 off:view(kept,null,'No PC'),nothing:view(null,null,'No PC'),first:view(null,null,''),bare:view({fetchedAt:'2026-12-27T19:00:00Z',feed:{...VIEW,months:[VIEW.months[3]],typical:null,plan:null,needsYou:0,otherCurrencies:[]}},{summary:SHEET}),
 less:view(kept,{summary:{...SHEET,spent:1700}}),blank:view(kept,{summary:{...SHEET,spent:null}}),plan:view({...kept,feed:{...VIEW,plan:{goal:'X',target:100,saved:0,needPerMonth:null,typicalSurplus:null,gap:null,reachedMonth:null}}},null),short:view({...kept,feed:{...VIEW,plan:{...VIEW.plan,gap:5000}}},null)};
const n=run(MOD,2026,11,29,{seed:[['dj-seeded','x']],probe:'({'+Object.entries(want).map(([k,e])=>k+':'+e).join(',')+'})'});
if(n.fatal){ok(false,'the view threw '+n.fatal.split('\n')[0]);return}
Object.assign(H,n.probe);const T=Object.fromEntries(Object.entries(H).map(([k,h])=>[k,text(h)]));
{const heads=[...H.full.matchAll(/data-headline="([^"]*)">([^<]*)</g)];
 ok(heads.length===1&&heads[0][1]==='spending'&&heads[0][2]==='$1,633.93','one headline figure: what was spent on the statements ('+heads.map(x=>x[2]).join()+')');
 const at=T.full.split('$1,512.35');
 ok(at.length===2&&/Sheet log for this month: $/.test(at[0])&&/^\. Statements: \$1,633\.93\. \$121\.58 was not in the sheet log\./.test(at[1]),'the sheet\'s total appears once, inside the comparing sentence');
 ok(/\$66\.07 more is in the sheet log/.test(T.less)&&!/Sheet log/.test(T.blank+T.dec+T.off),'the sentence turns round when the sheet has more; none without a sheet total, and none for an unfinished month');
 ok(!/950\.00 \/ —|leftOver|1,487/.test(T.full),'nothing else of the sheet\'s own actuals is shown');}
{ok(/Groceries \$315\.20 \/ \$300\.00 over/.test(T.full)&&/Food out \$241\.33 \/ \$200\.00 over/.test(T.full)&&/Rent \$950\.00 \/ \$950\.00 Phone/.test(T.full),'budgets join by name (spaces and case aside); over a budget says "over"');
 ok(/No budget in the sheet: Pharmacy, Transit\./.test(T.full)&&/Pharmacy \$23\.17 \/ —/.test(T.full),'a category the sheet does not have is named, and its budget is a dash');
 ok(!/No budget in the sheet/.test(T.loading+T.sheetErr+T.off)&&/Loading the sheet's budgets/.test(T.loading)&&/could not be read/.test(T.sheetErr),'a sheet that has not answered is not "no budget": it says loading, or could not be read');
 ok(/Uncategorised not sorted yet, counted in spending \$41\.23/.test(T.full)&&/\$25\.00 came in that is not sorted yet\. It is in no total\./.test(T.full),'what is not sorted is its own line, in and out');}
{ok(/Partial month: the downloads of 2 accounts do not cover all of it/.test(T.dec)&&/December 2026 \(partial\)/.test(H.dec)&&/Savings rate —/.test(T.dec),'an unfinished month says partial, in the picker too, and has no savings rate');
 ok(/<option value="2026-11" selected>/.test(H.full)&&[...H.full.matchAll(/<option value="([^"]*)"/g)].map(x=>x[1]).join()==='2026-12,2026-11,2026-10,2026-09','months newest first; the newest finished one opens');
 ok(/Typical month The middle figure of Sept?\.? 2026, Oct\.? 2026, Nov\.? 2026/.test(T.full)&&/Phone suggested \$50\.00 · sheet \$45\.00 \$45\.00/.test(T.full)&&/Not enough complete months yet/.test(T.bare),'typical figures name their months; too few months say so');
 ok(/To spare each month \$1,161\.07/.test(T.full)&&/Short each month \$50\.00/.test(T.short)&&/Reached January 2027/.test(T.full)&&/No growth is assumed/.test(T.full)&&/No savings goal is set/.test(T.bare),'the savings plan in words');
 ok(/6 transactions need you on the PC/.test(T.full)&&/Nothing needs you/.test(T.bare)&&/USD, not converted and in no total: 19\.99 out/.test(T.full),'the status line, and other currencies on their own');}
{ok(/⚠ No PC/.test(T.off)&&/\$1,633\.93/.test(T.off)&&/read \d+ (h|days) ago/.test(T.off),'PC off: the kept numbers stay, with their age and the reason');
 ok(/Nothing cached yet/.test(T.nothing)&&!/\d/.test(T.nothing.replace('No PC',''))&&!/\d/.test(T.first),'nothing kept: no number at all');
 const zero=Object.entries(T).filter(([k,x])=>/\$0\.00/.test(k==='plan'?x.replace('X $0.00 / $1.00',''):x)).map(([k])=>k);
 ok(!zero.length&&/Needed each month — Typically left each month — Reached —/.test(T.plan),'a missing figure is a dash, never $0.00'+(zero.length?' — '+zero:''));}
{const colours=Object.values(H).join('\n').match(/#[0-9a-f]{3,8}\b(?!;)|rgba?\(/gi),src=fs.readFileSync(path.join(DIR,'app','statements.js'),'utf8'),emoji=src.replace(/⚠/g,'').match(/\p{Extended_Pictographic}/u);
 ok(!(colours||[]).filter(x=>x!=='#39').length&&!emoji,'theme colours only, no emoji of its own');}
// 5: the switch
{const open=async(features)=>{const m=run(MOD,2026,11,29,{patch:SRV(features),seed:[['dj-seeded','x'],['money-statements',J(kept)]],
   probe:`(function(){globalThis.__URLS=[];globalThis.fetch=function(u){__URLS.push(u);return Promise.resolve({json:function(){return Promise.resolve(/statements/.test(u)?{ok:true,feed:${J(VIEW)}}:{ok:true,fetchedAt:'2026-12-29T10:00:00Z',summary:${J(SHEET)}})}})};openMoney();return 1})()`});
  if(m.fatal)return {fatal:m.fatal};await settle();const q=e=>require('vm').runInContext(e,m.ctx),s=id=>q(`document.getElementById('${id}').style.display`);
  const a={seg:s('moneySeg'),month:s('moneyBody'),car:s('carBody'),st:s('statementsBody'),urls:m.ctx.__URLS.slice(),segHtml:q("document.getElementById('moneySeg').innerHTML")};
  q("setMoneyView('statements')");await settle();
  return {a,b:{month:s('moneyBody'),car:s('carBody'),st:s('statementsBody'),html:q("document.getElementById('statementsBody').innerHTML"),urls:m.ctx.__URLS.slice(a.urls.length),seg:q("document.getElementById('moneySeg').innerHTML")},
   c:(q("setStatementsMonth('2026-10')"),await settle(),m.ctx.__URLS.slice(-1)[0]),d:(q("setMoneyView('month')"),s('moneyBody'))}};
 const w=await open('push:true,money:true,statements:true'),o=await open('push:true,money:true');
 ok(!w.fatal&&w.a.seg===''&&w.a.month===''&&w.a.car===''&&w.a.st==='none'&&/aria-pressed="true"[^>]*>This month/.test(w.a.segHtml),'the tab opens on This month, with the switch above it'+(w.fatal?' — '+w.fatal.split('\n')[0]:''));
 ok(!w.fatal&&w.b.month==='none'&&w.b.car==='none'&&w.b.st===''&&/aria-pressed="true"[^>]*>Statements/.test(w.b.seg)&&/\$1,633\.93/.test(w.b.html)&&w.b.urls.join()==='money.json?month=2026-11'&&/\/ \$300\.00/.test(w.b.html),'Statements: its cards instead, and the sheet asked for that month\'s budgets ('+(w.b&&w.b.urls)+')');
 ok(!w.fatal&&w.c==='money.json?month=2026-10'&&w.d==='','another month asks for its own budgets; back to This month');
 ok(!o.fatal&&o.a.seg==='none'&&o.b.st==='none'&&o.b.month===''&&!o.a.urls.some(u=>/statements/.test(u)),'without SERVER.statements: no switch, no view, no fetch');
 const page=fs.readFileSync(path.join(DIR,'index.html'),'utf8');ok(/id="moneySeg"[^>]*style="display:none"/.test(page)&&/id="statementsBody" style="display:none"/.test(page),'both ship hidden');}
};
module.exports.VIEW=VIEW;module.exports.SHEET=SHEET; // the same fixture for section 91 and the screenshots

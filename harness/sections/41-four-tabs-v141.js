/* Public harness section — v141 four tabs: Home · Workout · Meals · Money. Why and Fuel were folded into Home
   as collapsed sections (every container id kept, so their renders are unchanged); Plan/Log are renamed by
   label only (pg-plan / pg-log stay). nav() lands on Home for any other page id. The open/closed state of the
   Home sections round-trips through dj-home-open; a malformed value is ignored loudly (v174: quarantined by app/store.js). */
module.exports=({run,ok,MOD,fs,path,DIR})=>{
console.log('\n=== P41. Four tabs (v141): Home · Workout · Meals · Money ===');
const html=fs.readFileSync(path.join(DIR,'index.html'),'utf8');
const navHtml=(html.match(/<nav class="glass" aria-label="Main">([\s\S]*?)<\/nav>/)||[])[1]||'';
const btns=[...navHtml.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/g)].map(m=>({attrs:m[1],label:m[2].replace(/<[^>]*>/g,'').trim(),pg:(m[1].match(/data-page="(\w+)"/)||[])[1],oc:(m[1].match(/nav\('(\w+)',this\)/)||[])[1]}));
ok(btns.map(b=>b.label).join()==='Home,Workout,Meals,Money','nav has exactly four buttons in order: '+btns.map(b=>b.label).join(' · '));
ok(btns.map(b=>b.pg).join()==='home,plan,log,money'&&btns.every(b=>b.oc===b.pg),'they open home, plan, log, money (page ids unchanged); v171: each names its page in data-page, the same page its click opens');
ok(/^ id="navMoney" style="display:none"/.test((btns[3]||{}).attrs||'')&&/<svg viewBox="0 0 24 24" aria-hidden="true">[\s\S]*?<\/svg>Money<\/button>/.test(navHtml)&&!/\p{Extended_Pictographic}/u.test(navHtml),'Money is last, ships hidden; v171: its icon is a stroke SVG like the others (aria-hidden, label "Money"), no emoji in the tab bar');
{const css=fs.readFileSync(path.join(DIR,'styles.css'),'utf8'),sch=fs.readFileSync(path.join(DIR,'app','schedule.js'),'utf8');
 ok(/nav button\.on\{[^}]*font-weight:(7|8)00/.test(css)&&/nav button\.on \.fillable\{fill:currentColor\}/.test(css)&&/^\s*<span class="lens" aria-hidden="true"><\/span>/.test(navHtml)&&btns.length===4&&(navHtml.match(/class="fillable"/g)||[]).length>=4,'v171, v208: the active tab is the lens, weight and a filled icon, not colour alone');
 ok(/<button class="on" data-page="home" aria-current="page"/.test(navHtml)&&/function navButton\(p\)\{return [^\n]*b\.dataset\.page===p/.test(sch)&&!/getAttribute\('onclick'\)/.test(sch)&&/setAttribute\('aria-current','page'\)/.test(sch),'v171: navButton matches data-page (not the onclick text); the active tab is aria-current="page"');}
ok(!/id="pg-why"|id="pg-fuel"|nav\('why'|nav\('fuel'/.test(html),'no Why or Fuel page or button');
const home=html.slice(html.indexOf('id="pg-home"'),html.indexOf('id="pg-plan"'));
const MOVED=['whycontent','dailyTargets','dtSurplus','dtTee','dtKcalMid','dtPMid','mealSplits','mealTiming','sampleDayCard','shakesCard','stack','aptTitle','apt','scanCard'];
ok(MOVED.every(id=>(html.match(new RegExp('id="'+id+'"','g'))||[]).length===1&&home.includes('id="'+id+'"')),'every former Why/Fuel container id exists once, inside Home');
const n0HomeSecs=(()=>{const r=run(MOD,2026,9,18,{probe:'HOME_SECS.join()'});return r.probe})(); // v199: the markup's order is HOME_SECS'
const secs=[...home.matchAll(/<details class="hsec" id="hsec-(\w+)" data-sec="\1" ontoggle="homeSecToggled\(this\)">\s*<summary>/g)].map(m=>m[1]);
ok(secs.join()==='records,fuel,scan,why'&&secs.join()===n0HomeSecs&&!/<details class="hsec"[^>]*\bopen\b/.test(home),'Home has the collapsed sections records (v199), fuel, scan, why — in HOME_SECS order, each with a <summary>, closed in the markup');
ok(!/sheetUrlIn|hsec-sheet|syncToSheet/.test(html),'v185: the Google Sheet sync section, its URL field and its handler are gone');
ok(home.indexOf('id="summarySlot"')>home.indexOf('id="tlx"')&&home.indexOf('id="summarySlot"')<home.indexOf('id="goalCard"'),'the summary slot sits between the hero and the Goal card');
const probe=`(function(){var R={},T=DAY_TARGETS;window.scrollTo=function(){}; // the vm has no scrolling
 R.fuel=document.getElementById('fuelSummary').textContent;R.want=T.kcal[0]+'–'+T.kcal[1]+' kcal · '+T.p[0]+'–'+T.p[1]+' g protein';
 R.open=HOME_SECS.map(function(k){return document.getElementById('hsec-'+k).open===true});
 var qsa=document.querySelectorAll; // the stub DOM has no selector engine: hand nav() the four pages
 document.querySelectorAll=function(q){return q==='.pg'?['home','plan','log','money'].map(function(p){return document.getElementById('pg-'+p)}):qsa.call(document,q)};
 var pg=function(p){return document.getElementById('pg-'+p).classList.contains('on')};
 nav('plan');R.plan=pg('plan')&&!pg('home');
 nav('why');R.why=pg('home')&&!pg('plan');nav('log');nav('fuel');R.fuelNav=pg('home')&&!pg('log');
 homeSecToggled({dataset:{sec:'why'},open:true});homeSecToggled({dataset:{sec:'nope'},open:true});
 R.stored=localStorage.getItem('dj-home-open');
 return R})()`;
const n=run(MOD,2026,9,18,{seed:[['dj-seeded','x'],['dj-home-open','{"fuel":true,"scan":false,"sheet":true}']],probe}); // v185: a stored "sheet" (the removed section) is ignored
if(n.fatal){ok(false,'threw '+n.fatal.split('\n')[0]);return}
const R=n.probe;
ok(R.fuel===R.want,'the Fuel summary line shows the DAY_TARGETS bands: "'+R.fuel+'"');
ok(R.open.join()==='false,true,false,false','dj-home-open is applied at startup (fuel open, the rest closed)');
ok(R.plan&&R.why&&R.fuelNav,"nav('why') and nav('fuel') land on Home without throwing");
ok(R.stored==='{"fuel":true,"scan":false,"why":true}','a toggle writes dj-home-open (known sections only): '+R.stored);
ok(!n.errors.length,'no console errors ('+n.errors.join(' | ')+')');
const m=run(MOD,2026,9,18,{seed:[['dj-seeded','x'],['dj-home-open','[not json']],probe:`HOME_SECS.map(function(k){return document.getElementById('hsec-'+k).open===true}).join()`});
ok(!m.fatal&&m.probe==='false,false,false,false'&&m.errors.some(e=>/dj-home-open could not be read/.test(e)),'a malformed dj-home-open is ignored with a console error (all sections closed; v174: quarantined, app/store.js)');
};

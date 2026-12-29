/* Public harness section — v172: the body map, the call-outs, the banners, the money calendar.
   The map has three steps where the day has secondary-muscle data (a custom exercise's `regions`, v153) and two
   elsewhere; the middle step is only 2.27:1 against the card, so a legend in words and an aria-label naming the
   muscles carry it. cfgFail is a `.banner` like appBanner (no inline style). The v168 second shades are gone. */
module.exports=({run,ok,MOD,fs,path,DIR})=>{
console.log('\n=== P64. Body map, call-outs, banners, money calendar (v172) ===');
const probe=`(function(){var R={};var BM=typeof bodyMapHtml==='function'?bodyMapHtml:function(){return ''},MA=typeof mapAlso==='function'?mapAlso:function(){return []}; // a missing function fails its checks one by onevar T=localDayKey(),wd=wdKeyOf(T);
 var mk=DAYS.map(function(d){return d.k}).find(function(k){return (dayObj(k).map||[]).length});R.mapDay=mk;
 setDay(mk);R.today=$('mmap').innerHTML;R.emptyMap=BM([],[]);
 var keys=Object.keys(RG),main=[keys[0]],also=[keys[1],keys[2]];
 R.three=BM(main,also);R.two=BM(main,[]);R.dupe=BM(main,[keys[0]]);
 R.names=[RG_LABELS[keys[0]],RG_LABELS[keys[1]],RG_LABELS[keys[2]]];
 localStorage.setItem('dj-user-exercises',JSON.stringify([{n:'Map Test Row',ld:'stack',region:'lats',regions:['bic','deltR'],at:'2026-12-24T10:00:00.000Z'}]));
 var D={map:['lats','upback'],secs:{str:[{n:'Map Test Row'}],wu:[{n:'Not A Custom One'}]}};
 R.alsoOf=MA(D);R.alsoNone=MA({map:['lats'],secs:{str:[{n:'Not A Custom One'}]}});
 R.alsoMainDrop=MA({map:['lats','bic'],secs:{str:[{n:'Map Test Row'}]}});
 var got=null,b=document.body,orig=b.appendChild;b.appendChild=function(e){got=e};cfgFail('test');b.appendChild=orig;
 R.cfg=got?{cls:got.className,css:(got.style&&got.style.cssText)||'',txt:got.textContent}:null;
 var eo={days:['tue'],occasional:['sat'],entries:[{date:'2026-11-03',amount:20},{date:'2026-11-02',amount:12}]};
 R.cal=moneyCalendarHTML('2026-11',eo,'2026-11-17');
 return R})()`;
const n=run(MOD,2026,11,24,{probe});
if(n.fatal){ok(false,'threw '+n.fatal.split('\n')[0]);return}
const R=n.probe,cnt=(s,re)=>(s.match(re)||[]).length;
ok(/<div class="mmfig" role="img" aria-label="Muscles worked: [^"]+ \(main\)"/.test(R.today)&&/<div class="legend"><span><i class="lg1"><\/i>Main<\/span><\/div>/.test(R.today)&&!/ sec"/.test(R.today),'a programme day ('+R.mapDay+')\'s map: one named image, a "Main" legend, two steps (no "also works" without secondary data)');
ok(/aria-label="No muscle map for this day"/.test(R.emptyMap)&&!/legend/.test(R.emptyMap),'a day with no map says so in its label and shows no legend');
ok(cnt(R.today,/<svg [^>]*aria-hidden="true"/g)===2,'the two figures are hidden from a screen reader; the label names the muscles');
ok(new RegExp('aria-label="Muscles worked: '+R.names[0]+' \\(main\\); '+R.names[1]+', '+R.names[2]+' \\(also works\\)"').test(R.three)&&/class="rg sec"/.test(R.three)&&/<i class="lg2"><\/i>Also works/.test(R.three),'with secondary data: three steps, the label names both lists, the legend says "Also works"');
ok(!/Also works/.test(R.two)&&!/ sec"/.test(R.two)&&!/Also works/.test(R.dupe)&&!/ sec"/.test(R.dupe),'no secondary list (or one that is only the main muscles): no third step, no "Also works"');
ok(R.alsoOf.join()==='bic,deltR'&&R.alsoNone.length===0&&R.alsoMainDrop.join()==='deltR','mapAlso: a custom exercise\'s other muscles, minus the day\'s main ones; a programme exercise adds none');
ok(R.cfg&&R.cfg.cls==='banner cfgfail'&&!R.cfg.css&&/CONFIG ERROR: test/.test(R.cfg.txt),'cfgFail is a .banner (class "banner cfgfail", no inline style): '+JSON.stringify(R.cfg));
ok(!/class="mcal-d[^"]*"[^>]*style=/.test(R.cal)&&/class="mcal-d off spent" data-d="2026-11-02"><b>2<\/b><span>!\$12<\/span>/.test(R.cal)&&/class="mcal-d plan spent" data-d="2026-11-03"><b>3<\/b><span>\$20<\/span>/.test(R.cal),'money calendar: marks are classes (no inline style); off-day spending carries a "!" as well as its colour');
const css=fs.readFileSync(path.join(DIR,'styles.css'),'utf8').replace(/\/\*[\s\S]*?\*\//g,'');
const rule=sel=>[...css.matchAll(/([^{}]+)\{([^}]*)\}/g)].filter(m=>m[1].split(',').map(x=>x.trim()).includes(sel)).map(m=>m[2]).join(';');
ok(/border-left:3px solid var\(--accent\)/.test(rule('.toast'))&&/background:var\(--accent-fill\)/.test(rule('#tmr.run'))&&!/var\(--accent\)/.test(rule('#tmr').replace(/;?color:var\(--tx\)/,'')),'the toast\'s left rule and the running timer use the accent; the idle timer is plain');
{const px=(r,prop)=>{const m=r.match(new RegExp('(?:^|;)'+prop+':calc\\((\\d+)px \\+ env\\(safe-area-inset-bottom\\)\\)'));return m?+m[1]:null};
 const tb=px(rule('#tmr'),'bottom'),th=+((rule('#tmr').match(/min-height:(\d+)px/)||[])[1]||0),bp=px(rule('body'),'padding-bottom'),to=px(rule('.toast'),'bottom');
 ok(tb!=null&&bp!=null&&to!=null&&tb+th<=bp&&to>=tb+th,'the timer sits above the nav (and the home indicator); the page\'s last card scrolls clear of it; a toast shows above it (timer '+tb+'+'+th+', page end '+bp+', toast '+to+')')}
for(const c of ['.why','.cue','.note'])ok(/border-left:3px solid/.test(rule(c))&&/color:var\(--tx\)/.test(rule(c)),c+': a call-out with a 3 px left rule and body-colour text');
const all=['styles.css','index.html',...fs.readdirSync(path.join(DIR,'app')).map(f=>'app/'+f),...fs.readdirSync(path.join(DIR,'data')).map(f=>'data/'+f)].map(f=>fs.readFileSync(path.join(DIR,f),'utf8')).join('\n');
const gone=[...new Set([...all.matchAll(/--([a-z]+(?:-[a-z]+)*-(?:b|c|d|e)|[a-z]+-soft(?:-[bc])?|alert(?:-warn)?|on-strong(?:-line)?)\b/g)].map(m=>m[1]))];
ok(gone.length===0,'rule 7: the v168 second shades (-b/-c/…), the softened inks, --alert and --on-strong are gone'+(gone.length?': '+gone.join(' '):''));
};

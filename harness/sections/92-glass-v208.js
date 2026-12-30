/* Public harness section — v208: real glass (a tint over a backdrop blur) on the few things that float over the page: the
   tab bar, the rest timer, the top button, the toasts, the Settings sheet (section 94), the lightbox's close button. What it holds:
     1. contrast over anything: the tint composited over black and over white bounds every backdrop (blur and saturate
        cannot leave that range), so --tx >= 4.5:1 on regular glass and on the lens over it, every ink on thick glass,
        --on-scrim on clear — in every mode, accent and glass setting;
     2. a backdrop blur appears in the three glass rules only, each with Safari's prefixed twin, equal and literal;
     3. text on regular glass is --tx, or --on-accent on a solid fill; the glass is on the floating things only;
     4. the ways out: Solid (the setting, Increase Contrast and Reduce Transparency, one token block) and a browser without
        backdrop-filter leave opaque bars and no live filter;
     5. nothing animates a blur, a filter, or a glass element's opacity; the lens slides only without Reduce Motion;
     6. the lens sits under the selected tab, counted from the tabs that show. */
const {loadTheme,rulesOf,declsOf,over,cr}=require('../theme.js'),{parse,nodes,cascade}=require('../dom.js');
module.exports=({run,ok,MOD,fs,path,DIR})=>{
console.log('\n=== P92. Glass: the floating bars (v208) ===');
const css=fs.readFileSync(path.join(DIR,'styles.css'),'utf8'),html=fs.readFileSync(path.join(DIR,'index.html'),'utf8');
const T=loadTheme(css),rules=rulesOf(css),near=(a,b)=>Math.abs(a-b)<0.01;
// 1. contrast, and the maths against the plan's figures (§2.1)
const INKS=['tx','mu','dim','accent','gr','or','ye','pu','rd','info'],low=[];let min=[99,''];
for(const E of T.envs){if(!['glass','glass-thick','glass-clear','lens'].every(k=>E.c(k))){low.push(E.name+': a glass token is no colour');continue}
 for(const [ink,s] of [['tx','glass'],['tx','lens'],['on-scrim','glass-clear'],...INKS.map(i=>[i,'glass-thick'])]){const r=E.worst(ink,s);if(r<min[0])min=[r,'--'+ink+' on '+s+' ('+E.name+')'];if(r<4.5)low.push(E.name+': --'+ink+' on '+s+' '+r.toFixed(2))}}
ok(!low.length,'over black and over white: --tx on regular glass and on the lens, '+INKS.length+' inks on thick, --on-scrim on clear, all >= 4.5:1 in '+T.envs.length+' environments (lowest '+min[0].toFixed(2)+' '+min[1]+')'+(low.length?' — '+low.slice(0,6).join(' | '):''));
{const w=[255,255,255],D=T.envs.find(E=>E.name==='dark deep regular'),L=T.envs[0];
 ok(near(cr([15,19,26,1],over([...w,.62],[0,0,0,1])),6.95)&&near(L.worst('tx','glass'),5.02)&&near(L.worst('tx','lens'),12.13)&&near(D.worst('tx','glass'),6.21)&&near(D.worst('tx','lens'),4.84),'the maths, against the plan\'s figures: white .62 over black under #0F131A 6.95; the light bar 5.02 and its lens 12.13; dark 6.21 and 4.84');
 ok(near(cr([16,20,27,1],over([...w,.42],[0,0,0,1])),3.47),'and the first mockup\'s bar (white .42) is 3.47: clearer than .49 cannot be read');}
// 2. where a blur may be
const blur=rules.flatMap(r=>{const d=declsOf(r.body);return ['backdrop-filter','-webkit-backdrop-filter','filter'].filter(p=>p in d).map(p=>({sel:r.sels.join(','),p,v:d[p],d}))});
const live=blur.filter(b=>b.v!=='none'),off=blur.filter(b=>b.v==='none');
ok(live.length===6&&['.glass','.glass-thick','.glass-clear'].every(s=>live.filter(b=>b.sel===s).length===2)&&live.every(b=>b.p!=='filter'&&b.d['backdrop-filter']===b.d['-webkit-backdrop-filter']&&/^blur\(\d+px\)( saturate\(\d+%\))?$/.test(b.v)),'a backdrop blur is in .glass, .glass-thick and .glass-clear only, each with its -webkit- twin, equal and literal (no var())'+(live.length===6?'':' — '+live.map(b=>b.sel+' '+b.p).join(' | ')));
// 3. what is glass, and the text on it
const body=html.slice(html.indexOf('<body>')+6,html.indexOf('</body>')),tree=parse(body),C=cascade(css),all=nodes(tree),is=k=>all.filter(n=>n.cls.has(k)).map(n=>n.attrs.id||n.tag).join();
ok(is('glass')==='topbar,tmr,nav'&&is('glass-thick')==='gameToast,settings'&&all.filter(n=>n.cls.has('glass-clear')).map(n=>n.attrs['aria-label']).join()==='Close','glass in the markup: the top button (v213), the timer and the tab bar (regular), the game toast and the Settings sheet (thick), the lightbox\'s close button (clear)');
{const js=fs.readdirSync(path.join(DIR,'app')).map(f=>[f,fs.readFileSync(path.join(DIR,'app',f),'utf8').replace(/\/\*[\s\S]*?\*\//g,'')]).flatMap(([f,s])=>[...s.matchAll(/glass(?:-thick|-clear)?(?=[ '"`])/g)].filter(m=>/class(?:Name)?\s*=\s*["'`][^"'`;]*$/.test(s.slice(Math.max(0,m.index-80),m.index))).map(m=>f+' '+m[0]));
 ok(js.join()==='main.js glass-thick','a script makes one more: the update toast (thick)'+(js.length===1?'':' — '+js.join(' | ')));}
{const bad=[];for(const n of all)for(let p=n;p;p=p.parent)if(p.cls.has('glass')){const ink=C.ink(n);if(ink!=='tx')bad.push('--'+ink+' on <'+n.tag+(n.attrs.id?' id='+n.attrs.id:'')+'>');break}
 const on=rules.filter(r=>r.sels.some(s=>/^(nav|#tmr|\.topbar|\.glass)(?![\w-])/.test(s))&&'color' in declsOf(r.body)).map(r=>[r.sels.join(','),declsOf(r.body)]).filter(([,d])=>d.color!=='var(--tx)'&&!(d.color==='var(--on-accent)'&&/^var\(--accent-fill\)$/.test(d.background||'')));
 ok(!bad.length&&!on.length,'text on the bars is --tx, or --on-accent on a solid accent fill'+(bad.length||on.length?' — '+[...bad,...on.map(x=>x[0])].slice(0,5).join(' | '):''));}
{const wrap=all.filter(n=>n.cls.has('glass')||n.cls.has('glass-thick')).filter(n=>{for(let p=n.parent;p&&p.tag!=='#root';p=p.parent)if(p.cls.has('pg')||p.cls.has('card')||p.cls.has('ex'))return true;return false});
 ok(!wrap.length,'no glass inside a page, a card or an exercise: nothing that scrolls has a blur');}
// 4. the ways out
{const solid=T.envs.filter(E=>E.glass==='solid'||E.glass==='contrast');
 ok(solid.length===12&&solid.every(E=>E.c('glass')[3]===1&&E.c('glass-thick')[3]===1&&E.c('lens')[3]===1)&&solid.every(E=>cr(E.c('lens'),E.c('glass'))>1.15),'Solid and Increase Contrast: opaque bars, and a lens that can still be seen on them');
 const sol=off.filter(b=>/^:root\[data-glass="solid"\] \.glass,/.test(b.sel)).map(b=>b.p).sort().join(),run_=off.filter(b=>b.sel==='#tmr.run').map(b=>b.p).sort().join();
 ok(sol==='-webkit-backdrop-filter,backdrop-filter'&&['.glass','.glass-thick','.glass-clear'].every(k=>off.some(b=>b.sel.includes('[data-glass="solid"] '+k)))&&run_===sol,'Solid turns every blur off; so does the running timer (a solid fill)');
 const sup=T.blocks.filter(b=>b.at.some(a=>/^@supports not \(\(backdrop-filter:blur\(1px\)\) or \(-webkit-backdrop-filter:blur\(1px\)\)\)$/.test(a)));
 ok(sup.length===1&&sup[0].tokens.glass==='var(--raised)'&&sup[0].tokens['glass-thick']==='var(--raised)','a browser without backdrop-filter gets opaque bars');}
// 5. motion
{const bad=rules.flatMap(r=>{const d=declsOf(r.body);return ['transition','animation','transition-property'].filter(p=>p in d&&/filter|\ball\b/.test(d[p])).map(p=>r.sels.join(',')+' '+p)}),lens=rules.filter(r=>r.sels.includes('nav .lens')&&/transition/.test(r.body)),op=rules.filter(r=>r.sels.some(s=>/^(nav|#tmr|\.topbar|\.glass[\w-]*)$/.test(s))&&/transition|animation|opacity/.test(r.body)).map(r=>r.sels.join());
 ok(!bad.length&&!op.length&&lens.length===1&&/^transition:transform /.test(lens[0].body.trim())&&lens[0].at.join()==='@media (prefers-reduced-motion:no-preference)','nothing animates a blur, a filter or a bar; the lens slides by transform, and only without Reduce Motion'+(bad.length||op.length?' — '+[...bad,...op].join(' | '):''));}
{const nav=declsOf(rules.filter(r=>r.sels.includes('nav')).map(r=>r.body).join(';')),tmr=declsOf(rules.filter(r=>r.sels.includes('#tmr')).map(r=>r.body).join(';')),top=declsOf(rules.filter(r=>r.sels.includes('.topbar')).map(r=>r.body).join(';'));
 ok([nav,tmr,top].every(d=>d.position==='fixed'&&d.transform==='translateZ(0)'&&d['will-change']==='transform')&&!/position:sticky/.test(css),'the bar, the timer and the top button are fixed, each on its own GPU layer (v75); nothing is sticky');}
// 6. the lens
{const probe=`(function(){var tab=function(p,shown,on){return {dataset:{page:p},style:{display:shown?'':'none'},classList:{contains:function(){return on}}}};
  var at={},lens={style:{setProperty:function(k,v){at[k]=v}}},R=[];document.querySelector=function(q){return q==='nav .lens'?lens:null};
  [[1,0],[1,1],[1,2],[1,3],[0,2]].forEach(function(x){document.querySelectorAll=function(q){return q==='nav button'?['home','plan','log','money'].map(function(p,i){return tab(p,p!=='money'||x[0],i===x[1])}):[]};moveLens();R.push(at['--tab']+'/'+at['--tabs'])});return R.join(' ')})()`;
 const n=run(MOD,2026,9,26,{seed:[['dj-seeded','x']],probe});
 ok(!n.fatal&&n.probe==='0/4 1/4 2/4 3/4 2/3','the lens is under the selected tab, with four tabs and with three ('+(n.fatal?n.fatal.split('\n')[0]:n.probe)+')');
 ok(/moveLens\(\)/.test(fs.readFileSync(path.join(DIR,'app','money.js'),'utf8'))&&/setAttribute\('aria-current','page'\)\}moveLens\(\)/.test(fs.readFileSync(path.join(DIR,'app','schedule.js'),'utf8')),'it moves when a tab is picked and when Money is revealed');}
};

/* Public harness section — the theme is the stylesheet's token blocks and nothing else (v168; v207: two modes, three
   accents, the Solid theme). Since v167 the render comparisons ignore styling, so styling is tested here, by rules, on
   the demo and on the overlay (harness/theme.js reads the stylesheet):
     1. no colour literal (#hex, rgb()/rgba(), hsl()/hsla()) outside the token blocks (rules whose every selector is a bare
        :root) — in styles.css, in index.html (except the theme-color metas, which cannot read a var), in app/*.js, in
        data/*.js and in the private overlay's data files;
     2. every var(--name) used anywhere, and every token a script names, is defined in the first :root block; the other
        token blocks only re-value its tokens;
     3. contrast (WCAG), the whole matrix for 2 modes x 3 accents x 4 glass settings (Regular, Clear, Solid, Increase
        Contrast). A see-through card only ever sits on the ground, and the ground is a mix of four token colours (rule
        10, section 91), so an ink's worst case is the card, with and without its highlights, laid over each of the four
        and over the darkest and the lightest blend of them (v212): every text ink >= 4.5:1 there, on a well in that card,
        on control glass (--ctl over a ground, a card or a well), on --raised and on every tint; --on-accent >= 4.5:1 on
        every fill; --tx and --mu >= 4.5:1 straight on the ground; bars, control outlines and the focus ring >= 3:1. In
        Regular and Clear a well never makes text worse;
     4. the chrome colours are in step: the light theme-color meta and both manifests = the light --ground, the dark one =
        the dark --ground;
     5. color-scheme "light dark"; no black-translucent status bar;
     6. no button is green: no button rule, button style constant or rendered <button> has --gr as its background;
     8. every token is used somewhere (a var() or a token name a script passes to cssColor / getPropertyValue);
     9. every class in a styles.css selector is put on an element by index.html, app/*.js, data/*.js or the overlay's data
        (a word inside a class attribute, className or classList); classes built by concatenation are listed in BUILT, with
        the code that builds them.
   (Rule 7, "the v168 second shades are gone", is in section 64; rules 10-12, the ground and what sits on it, in 91.) */
const {loadTheme,parseColor,resolver,cr,over,hex,lum,blendEnds}=require('../theme.js');
module.exports=({run,ok,fs,path,DIR,PRIV,OVERLAY,MOD})=>{
console.log('\n=== P62. Theme tokens ===');
const read=f=>fs.readFileSync(f,'utf8');
const css=read(path.join(DIR,'styles.css')),T=loadTheme(css),TOK=T.root,REST=T.rest;
ok(/^:root\{/.test(css)&&T.blocks.length>=2,'styles.css opens with :root; '+T.blocks.length+' token blocks');
const LIT=/(?<![&\w])#(?:[0-9A-Fa-f]{8}|[0-9A-Fa-f]{6}|[0-9A-Fa-f]{3,4})\b|\b(?:rgba?|hsla?)\(/g;
const lits=(src,name)=>{const out=[];src.split('\n').forEach((l,i)=>{for(const m of l.matchAll(LIT))out.push(name+':'+(i+1)+' '+l.slice(Math.max(0,m.index-30),m.index+12).trim())});return out};
const jsFiles=d=>fs.existsSync(d)?fs.readdirSync(d).filter(f=>f.endsWith('.js')).map(f=>path.join(d,f)):[];
const html=read(path.join(DIR,'index.html'));
const files=[['styles.css (outside the token blocks)',REST],['index.html',html.replace(/<meta name="theme-color" media="[^"]*" content="#[0-9A-Fa-f]{6}">/g,'')],
 ...jsFiles(path.join(DIR,'app')).map(f=>['app/'+path.basename(f),read(f)]),...jsFiles(path.join(DIR,'data')).map(f=>['data/'+path.basename(f),read(f)]),
 ...(OVERLAY?jsFiles(OVERLAY).map(f=>['overlay data/'+path.basename(f),read(f)]):[])];
// rule 1
const found=files.flatMap(([n,s])=>lits(s,n));
ok(!found.length,'rule 1: no colour literal outside the token blocks in '+files.length+' files'+(found.length?' — '+found.length+': '+found.slice(0,6).join(' | '):''));
ok(lits('a{color:#00E5D0}b{background:rgba(0,0,0,.5)}c{x:hsl(1,2%,3%)}','t').length===3&&!lits('&#xFE0E; &#9654; &#x2715;','t').length,'rule 1 matcher: catches hex / rgba / hsl, ignores HTML character references');
// rule 2
const NAMED=/(?:cssColor|getPropertyValue|\bv)\('--([a-z0-9-]*[a-z0-9])'/g; // a script reading a token by name (app/util.js cssColor and its short form in the share card)
const uses=new Set();for(const [,s] of [...files,['css',css]])for(const m of s.matchAll(/var\(--([a-z0-9-]+)\s*\)/g))uses.add(m[1]); // a var(--local,fallback) names an element-local property (e.g. --dot); its fallback is checked on its own
for(const [,x] of files)for(const m of x.matchAll(NAMED))uses.add(m[1]);
const undef=[...uses].filter(k=>!(k in TOK)),stray=T.blocks.flatMap(b=>Object.keys(b.tokens)).filter(k=>!(k in TOK));
ok(!undef.length&&!stray.length,'rule 2: every var() is defined in :root ('+uses.size+' used, '+Object.keys(TOK).length+' defined) and the other token blocks only re-value its tokens'+([...undef,...stray].length?' — undefined: '+[...undef,...stray].join(', '):''));
// the value grammar: resolve(token, mode) -> [r,g,b,a] or null
{const G={a:'#102030',b:'rgba(255, 255, 255, .5)',c:'light-dark(#FFFFFF,rgba(0,0,0,.25))',d:'var(--c)',e:'light-dark(var(--a),var(--b))',f:'10px',g:'var(--nope)',h:'color-mix(in srgb,#000000 25%,#FFFFFF)',i:'transparent'},l=resolver(G,'light'),d=resolver(G,'dark');
 ok(l('a').join()==='16,32,48,1'&&l('b').join()==='255,255,255,0.5'&&l('c').join()==='255,255,255,1'&&d('c').join()==='0,0,0,0.25'&&d('d').join()==='0,0,0,0.25'&&l('e').join()==='16,32,48,1'&&d('e').join()==='255,255,255,0.5'&&hex(l('h'))==='#BFBFBF'&&l('i').join()==='0,0,0,0'&&l('f')===null&&l('g')===null,'value grammar: #rrggbb, rgba(), var(), light-dark(a,b), color-mix(in srgb) and transparent resolve per mode; anything else is no colour')}
// rule 3: the contrast matrix, one function run once per environment
const INKS=['tx','mu','dim','accent','gr','or','ye','pu','rd','info','pk','lm','am'],FILLS=['accent-fill','accent-press','gr','or','ye','pu','rd','info'],TINTS=['accent-tint','gr-tint','or-tint','ye-tint','info-tint'];
const lowest=[];
function matrix(E){const c=E.c,all=['ground','ground-1','ground-2','ground-3','card','well','ctl','raised','track','on-accent','bd-strong','focus',...INKS,...FILLS,...TINTS],none=all.filter(k=>!c(k)),solid=[...INKS,...FILLS,...TINTS,'raised','on-accent','bd-strong','focus'].filter(k=>c(k)&&c(k)[3]!==1);
 if(none.length||solid.length)return ['not a colour: '+none.join(', ')+(solid.length?' · not opaque: '+solid.join(', '):'')];
 const low=[];let min=[99,''];
 const chk=(ink,surf,need)=>{const r=E.worst(ink,surf),t='--'+ink+' on '+surf+' '+r.toFixed(2);if(r<need-0.005)low.push(t+' (needs '+need+')');if(need===4.5&&r<min[0])min=[r,t]};
 INKS.forEach(i=>['card','well','ctl','raised',...TINTS].forEach(s=>chk(i,s,4.5)));
 FILLS.forEach(f=>chk('on-accent',f,4.5));
 ['tx','mu'].forEach(i=>chk(i,'page',4.5));
 ['page','card'].forEach(s=>chk('focus',s,3));['card','ctl','raised'].forEach(s=>chk('bd-strong',s,3));
 ['accent-fill','accent','gr','or','ye','pu','rd','info'].forEach(f=>{const r=Math.min(...E.cards.map(x=>cr(c(f),over(c('track'),x))));if(r<3)low.push('--'+f+' bar on its track '+r.toFixed(2)+' (needs 3)')});
 if(E.glass==='regular'||E.glass==='clear')E.cards.forEach((x,i)=>{if(cr(c('dim'),E.wells[i])<cr(c('dim'),x))low.push('a well makes --dim worse than the card (ground '+i+')')});
 lowest.push([min[0],E.name+': '+min[1]]);
 return low}
for(const E of T.envs){const low=matrix(E);ok(!low.length,'rule 3 ('+E.name+'): '+INKS.length+' inks on card, well, control glass, raised and '+TINTS.length+' tints, --on-accent on '+FILLS.length+' fills, ground text, outlines, bars'+(low.length?' — '+low.slice(0,8).join(' | '):lowest.length?' — lowest text '+lowest[lowest.length-1][1].split(': ')[1]:''))}
if(lowest.length)console.log('    lowest text pair of all: '+lowest.sort((a,b)=>a[0]-b[0])[0][1]);
{const E=T.envs[0],near=(a,b)=>Math.abs(a-b)<0.015,ice=T.envs.find(x=>x.name==='light ice clear'); // the plan's figures (plan-v212 §4)
 ok(cr([255,255,255,1],[0,0,0,1])>20.9&&near(E.worst('accent','card'),5.09)&&near(cr(E.c('mu'),E.c('ground-1')),5.54)&&!!ice&&near(ice.worst('accent','card'),4.58),'rule 3 formula: white/black 21:1; the plan\'s figures: Deep on the worst light card 5.09, --mu on the light blue plate 5.54, Ice on the worst light Clear card 4.58');
 ok(T.envs.length===24&&T.envs.every(x=>x.grounds.length===6&&x.cards.length===12&&x.ctls.length===30),'rule 3 bound: '+T.envs.length+' environments; each has the four ground colours and the two ends of their blends, a card with and without its highlights, control glass on all three');
 const p=[[255,0,0,1],[0,255,0,1]],[lo,hi]=blendEnds(p);
 ok(lum(lo)<Math.min(...p.map(lum))-0.02&&hex(hi)==='#00FF00','rule 3 bound: the darkest blend of two colours can be darker than both ('+hex(lo)+' between red and green), and it is the one that counts')}
// rule 4: chrome colours in step
const G=['light','dark'].map(m=>hex(resolver(TOK,m)('ground')));
const meta=['light','dark'].map(m=>(html.match(new RegExp('<meta name="theme-color" media="\\(prefers-color-scheme: '+m+'\\)" content="(#[0-9A-Fa-f]{6})">'))||[])[1]);
const mans=[path.join(DIR,'manifest.json'),...(OVERLAY&&fs.existsSync(path.join(PRIV,'manifest.json'))?[path.join(PRIV,'manifest.json')]:[])].map(f=>[path.relative(DIR,f).replace(/\\/g,'/'),JSON.parse(read(f))]);
const bad4=[['light theme-color meta',meta[0],G[0]],['dark theme-color meta',meta[1],G[1]],...mans.flatMap(([n,m])=>[[n+' background_color',m.background_color,G[0]],[n+' theme_color',m.theme_color,G[0]]])].filter(([,v,w])=>!w||String(v).toUpperCase()!==w);
ok(!bad4.length&&(html.match(/name="theme-color"/g)||[]).length===2,'rule 4: the two theme-color metas = --ground '+G.join(' / ')+'; '+mans.length+' manifest(s) = the light one'+(bad4.length?' — differ: '+bad4.map(([n,v])=>n+' '+v).join(', '):''));
// rule 5
ok(!/black-translucent/.test(html)&&/<meta name="apple-mobile-web-app-status-bar-style" content="default">/.test(html),'rule 5: status bar style "default", no black-translucent');
ok(/<meta name="color-scheme" content="light dark">/.test(html)&&/^:root\{[\s\S]*?color-scheme:light dark;/.test(css)&&/:root\[data-theme="light"\]\{color-scheme:light\}/.test(css)&&/:root\[data-theme="dark"\]\{color-scheme:dark\}/.test(css),'rule 5: color-scheme "light dark" (meta + :root), one mode under data-theme');
// rule 6: no green button — CSS rules, style constants, rendered buttons
const GREEN=/background(?:-color)?\s*:\s*var\(--gr\)/;
const cssBad=[...REST.replace(/\/\*[\s\S]*?\*\//g,'').matchAll(/([^{}]+)\{([^}]*)\}/g)].filter(m=>GREEN.test(m[2])&&/button|btn|\.chk|\.efok|chip|\.toast|#tmr/.test(m[1])).map(m=>m[1].trim());
const constBad=files.flatMap(([n,s])=>[...s.matchAll(/const\s+([A-Z_]*(?:BTN|BUTTON)[A-Z_]*)\s*=\s*'([^']*)'/g)].filter(m=>GREEN.test(m[2])).map(m=>n+' '+m[1]));
const markBad=files.flatMap(([n,s])=>(s.match(/<button\b[^>]*>/g)||[]).filter(t=>GREEN.test(t)).map(t=>n+' '+t.slice(0,70)));
const probe=`(function(){var R=[],$=function(id){return document.getElementById(id)};
 DAYS.forEach(function(d){setDay(d.k);var D=dayObj(d.k);SECTIONS.forEach(function(s){if((D.secs[s.k]||[]).length||s.always){setSec(s.k);R.push($('content').innerHTML)}})});
 R.push($('logList').innerHTML,$('bwList').innerHTML,cardioSectionHtml());return R.join('\\n')})()`;
const n=run(MOD,2026,9,26,{probe,seed:[['dj-seeded','x']]});
const rendBad=n.fatal?['threw '+n.fatal.split('\n')[0]]:(n.probe.match(/<button\b[^>]*>/g)||[]).filter(t=>GREEN.test(t));
ok(!cssBad.length&&!constBad.length&&!markBad.length&&!rendBad.length,'rule 6: no button is green (CSS rules, *BTN* constants, markup, '+(n.probe?(n.probe.match(/<button\b/g)||[]).length:0)+' rendered buttons)'+([...cssBad,...constBad,...markBad,...rendBad].length?' — '+[...cssBad,...constBad,...markBad,...rendBad].slice(0,5).join(' | '):''));
ok(/\.chk\.on\{[^}]*background:var\(--accent-fill\)/.test(REST),'rule 6: the checked done circle is filled with the accent (--accent-fill)');
// rule 8: no token without a use
const strip=x=>x.replace(/\/\*[\s\S]*?\*\//g,'').replace(/<!--[\s\S]*?-->/g,'').replace(/(^|\s)\/\/ .*$/gm,'$1');
const unusedTokens=(tok,used)=>Object.keys(tok).filter(k=>!used.has(k));
{const used=new Set();for(const [,x] of [...files,['css',css]])for(const m of strip(x).matchAll(/var\(--([a-z0-9-]+)\s*[,)]/g))used.add(m[1]);
 for(const [,x] of files)for(const m of x.matchAll(NAMED))used.add(m[1]);
 const un=unusedTokens(TOK,used);
 ok(!un.length,'rule 8: every token defined in :root is used ('+Object.keys(TOK).length+')'+(un.length?' — unused: '+un.map(k=>'--'+k).join(', '):''));
 ok(unusedTokens({...TOK,'zz-probe':'#000000'},used).join()===[...un,'zz-probe'].join(),'rule 8 matcher: a token nobody uses is reported')}
// rule 9: no class selector without an element
const BUILT={ac:"app/diagrams.js: each part's class from its spec",hot:'app/body.js: a region the day works',
 e1:'app/gamecard.js: .ember e<weeks>',e2:'same',e3:'same',e4:'same','rk-new':'app/gamecard.js: a region that just ranked up',rkn6:'app/gamecard.js: .rkname rkn<tier>',
 rk0:'app/body.js + gamecard.js: rk<tier>',rk1:'same',rk2:'same',rk3:'same',rk4:'same',rk5:'same',rk6:'same'};
const classWords=src=>{const W=new Set(),add=x=>{for(const m of x.matchAll(/[a-zA-Z][\w-]*/g))W.add(m[0])};
 for(let i=0;(i=src.indexOf('class=',i))>=0;){let j=i+6;if(src[j]==='\\')j++;const q=src[j];if(q!=='"'&&q!=="'"){i=j;continue}
  let k=j+1,d=0;for(;k<src.length&&k<j+400;k++){if(src[k]==='$'&&src[k+1]==='{'){d++;k++}else if(d&&src[k]==='{')d++;else if(d&&src[k]==='}')d--;else if(!d&&src[k]===q)break}
  add(src.slice(j+1,k));i=k}
 for(const m of src.matchAll(/(?:classList\.(?:add|remove|toggle|contains)\(|className\s*=)([^;)]*)/g))add(m[1]);return W};
const cssClasses=x=>{const C=new Set();for(const m of strip(x).matchAll(/([^{}]+)\{/g))for(const c of m[1].matchAll(/\.([a-zA-Z][\w-]*)/g))C.add(c[1]);return C};
{const W=classWords(files.filter(([n])=>!/^styles/.test(n)).map(([,x])=>strip(x)).join('\n')),C=cssClasses(REST);
 const orphans=[...C].filter(c=>!W.has(c)&&!(c in BUILT)),stale=Object.keys(BUILT).filter(c=>!C.has(c));
 ok(!orphans.length,'rule 9: each of the '+C.size+' classes styles.css names is put on an element ('+Object.keys(BUILT).length+' of them built by concatenation, listed)'+(orphans.length?' — orphans: .'+orphans.join(' .'):''));
 ok(!stale.length,'rule 9: the list of built classes names only classes styles.css has'+(stale.length?' — stale: '+stale.join(' '):''));
 ok(classWords('<i class="a ${x?\'b-c\':""} d">').size===4&&!classWords('<i class="a">zz-old').has('zz-old')&&[...cssClasses('.zz-old:hover,.a .b{color:red}')].join()==='zz-old,a,b','rule 9 matcher: words in a class attribute (templates included) count, text does not')}
// v206: cssColor (app/util.js) hands painting code the computed colour of a token
{const m=run(MOD,2026,9,26,{seed:[['dj-seeded','x']],probe:`(function(){var made=0,kept=0,T={'--or':'light-dark(#111111,#222222)'};
  var none=cssColor('--or');
  T['--mixed']='x';getComputedStyle=function(el){var s=el&&el.style&&el.style.color||'';return {color:/--or/.test(s)?'rgb(17, 17, 17)':/--mixed/.test(s)?'color(srgb 1 0.5 0)':'rgb(1, 1, 1)',getPropertyValue:function(n){return T[n]||''}}};
  var ce=document.createElement;document.createElement=function(t){made++;return ce.call(document,t)};document.body.appendChild=function(){kept++};
  return {none:none,or:cssColor('--or'),again:cssColor('--or'),gone:cssColor('--nope'),mixed:cssColor('--mixed'),made:made,kept:kept}})()`});
 const P=m.probe||{};
 ok(!m.fatal&&P.or==='rgb(17, 17, 17)'&&P.again===P.or&&P.mixed==='rgb(255, 128, 0)'&&P.gone===null&&P.none===null&&P.made===1&&P.kept===1,'cssColor: the computed colour of the token, never its text, as rgb() (a color-mix token too); one probe element; an undefined token is null'+(m.fatal?' — '+m.fatal.split('\n')[0]:''));
 const raw=files.filter(([n,x])=>/^app\//.test(n)&&n!=='app/util.js').flatMap(([n,x])=>[...x.matchAll(/getPropertyValue\(([^)]*)\)/g)].map(q=>n+' '+q[0])).filter(q=>!/gamecard\.js getPropertyValue\('--sans'\)/.test(q));
 ok(!raw.length,'no other script reads a token\'s text as a colour (the share card reads the font stack by text)'+(raw.length?' — '+raw.join(', '):''))}
};

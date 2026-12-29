/* Public harness section — the theme is the stylesheet's :root and nothing else (v168). Since v167 the render
   comparisons ignore styling, so styling is tested here, by rules:
     1. no colour literal (#hex, rgb()/rgba(), hsl()/hsla()) outside :root — in styles.css, in index.html (except the
        theme-color meta, which cannot read a var), in app/*.js, in data/*.js and in the private overlay's data files;
     2. every var(--name) used anywhere (those files, and :root itself) is defined in :root;
   v169 (light only, warm paper, Bronze accent):
     3. contrast (WCAG): every text ink >= 4.5:1 on bg, card, card2, raised (and the nav's ink on --navbg);
        --on-accent >= 4.5:1 on every ink used as a fill; each ink >= 4.5:1 on its own tint; --bd-strong >= 3:1 on
        all four surfaces;
     4. the chrome colours are in step: the theme-color meta = both manifests' background_color and theme_color = --bg;
     5. no black-translucent status bar (light paper needs dark status-bar text);
     6. no button is green: no button rule, button style constant or rendered <button> has --gr as its background.
   v206 (groundwork for two modes): token values are parsed by one grammar (#rrggbb, rgb()/rgba(), var(), light-dark(a,b))
   and the contrast matrix is a function run once per mode in MODES; and nothing old can linger:
     8. every token defined in :root is used somewhere (a var() or a token name a script passes to cssColor / getPropertyValue);
     9. every class in a styles.css selector is put on an element by index.html, app/*.js, data/*.js or the overlay's data
        (a word inside a class attribute, className or classList); classes built by concatenation are listed in BUILT, with
        the code that builds them.
   (Rule 7, "the v168 second shades are gone", is in section 64.) Runs on the demo and on the overlay. */
module.exports=({run,ok,fs,path,DIR,PRIV,OVERLAY,MOD})=>{
console.log('\n=== P62. Theme tokens ===');
const read=f=>fs.readFileSync(f,'utf8');
const css=read(path.join(DIR,'styles.css'));
const rm=css.match(/^:root\{([\s\S]*?)\n\}/m);
ok(!!rm,'styles.css opens with one :root block');if(!rm)return;
const ROOT=rm[1],REST=css.slice(0,rm.index)+css.slice(rm.index+rm[0].length);
const TOK={};for(const m of ROOT.replace(/\/\*[\s\S]*?\*\//g,'').matchAll(/--([a-z0-9-]+)\s*:\s*([^;]+);/g))TOK[m[1]]=m[2].trim();
const LIT=/(?<![&\w])#(?:[0-9A-Fa-f]{8}|[0-9A-Fa-f]{6}|[0-9A-Fa-f]{3,4})\b|\b(?:rgba?|hsla?)\(/g;
const lits=(src,name)=>{const out=[];src.split('\n').forEach((l,i)=>{for(const m of l.matchAll(LIT))out.push(name+':'+(i+1)+' '+l.slice(Math.max(0,m.index-30),m.index+12).trim())});return out};
const jsFiles=d=>fs.existsSync(d)?fs.readdirSync(d).filter(f=>f.endsWith('.js')).map(f=>path.join(d,f)):[];
const html=read(path.join(DIR,'index.html'));
const files=[['styles.css (outside :root)',REST],['index.html',html.replace(/<meta name="theme-color" content="#[0-9A-Fa-f]{6}">/,'')],
 ...jsFiles(path.join(DIR,'app')).map(f=>['app/'+path.basename(f),read(f)]),...jsFiles(path.join(DIR,'data')).map(f=>['data/'+path.basename(f),read(f)]),
 ...(OVERLAY?jsFiles(OVERLAY).map(f=>['overlay data/'+path.basename(f),read(f)]):[])];
// rule 1
const found=files.flatMap(([n,s])=>lits(s,n));
ok(!found.length,'rule 1: no colour literal outside :root in '+files.length+' files'+(found.length?' — '+found.length+': '+found.slice(0,6).join(' | '):''));
ok(lits('a{color:#00E5D0}b{background:rgba(0,0,0,.5)}c{x:hsl(1,2%,3%)}','t').length===3&&!lits('&#xFE0E; &#9654; &#x2715;','t').length,'rule 1 matcher: catches hex / rgba / hsl, ignores HTML character references');
// rule 2
const uses=new Set();for(const [,s] of [...files,['root',ROOT],['css',css]])for(const m of s.matchAll(/var\(--([a-z0-9-]+)\s*\)/g))uses.add(m[1]); // a var(--local,fallback) names an element-local property (e.g. --dot); its fallback is checked on its own
const NAMED=/(?:cssColor|getPropertyValue|\bv|\bfont)\('--([a-z0-9-]*[a-z0-9])'/g; // a script reading a token by name (app/util.js cssColor and its short forms in the share card)
for(const [,x] of files)for(const m of x.matchAll(NAMED))uses.add(m[1]);
const undef=[...uses].filter(k=>!(k in TOK));
ok(!undef.length,'rule 2: every var() is defined in :root ('+uses.size+' used, '+Object.keys(TOK).length+' defined)'+(undef.length?' — undefined: '+undef.join(', '):''));
// the value grammar (v206): resolve(token, mode) -> [r,g,b,a] or null
const split=v=>{const out=[];let d=0,c='';for(const ch of v){if(ch==='(')d++;if(ch===')')d--;if(ch===','&&!d){out.push(c.trim());c=''}else c+=ch}out.push(c.trim());return out};
function parseColor(v,mode,look){let m;v=String(v||'').trim();
 if((m=v.match(/^#([0-9A-Fa-f]{6})$/)))return [0,2,4].map(i=>parseInt(m[1].slice(i,i+2),16)).concat(1);
 if((m=v.match(/^rgba?\(([^()]*)\)$/))){const p=m[1].split(',').map(x=>+x);return (p.length===3||p.length===4)&&p.every(x=>x>=0)?[p[0],p[1],p[2],p.length===4?p[3]:1]:null}
 if((m=v.match(/^light-dark\(([\s\S]*)\)$/))){const p=split(m[1]);return p.length===2?parseColor(p[mode==='dark'?1:0],mode,look):null}
 if((m=v.match(/^var\(--([a-z0-9-]+)\)$/)))return look(m[1]);
 return null}
const resolver=(tok,mode)=>{const go=(k,n)=>n>9||!(k in tok)?null:parseColor(tok[k],mode,x=>go(x,n+1));return k=>go(k,0)};
{const T={a:'#102030',b:'rgba(255, 255, 255, .5)',c:'light-dark(#FFFFFF,rgba(0,0,0,.25))',d:'var(--c)',e:'light-dark(var(--a),var(--b))',f:'10px',g:'var(--nope)'},l=resolver(T,'light'),d=resolver(T,'dark');
 ok(l('a').join()==='16,32,48,1'&&l('b').join()==='255,255,255,0.5'&&l('c').join()==='255,255,255,1'&&d('c').join()==='0,0,0,0.25'&&d('d').join()==='0,0,0,0.25'&&l('e').join()==='16,32,48,1'&&d('e').join()==='255,255,255,0.5'&&l('f')===null&&l('g')===null,'value grammar: #rrggbb, rgba(), light-dark(a,b) and var() resolve per mode; anything else is no colour')}
const Lum=c=>{const [r,g,b]=c.map(x=>x/255).map(x=>x<=0.03928?x/12.92:Math.pow((x+0.055)/1.055,2.4));return 0.2126*r+0.7152*g+0.0722*b};
const cr=(a,b)=>{const x=Lum(a),y=Lum(b);return (Math.max(x,y)+0.05)/(Math.min(x,y)+0.05)};
const HEX=c=>c&&c[3]===1?'#'+c.slice(0,3).map(x=>Math.round(x).toString(16).padStart(2,'0')).join('').toUpperCase():null;
// rule 3: the contrast matrix, one run per mode
const MODES=/light-dark\(/.test(ROOT)?['light','dark']:['light'];
const SURF=['bg','card','card2','raised'],INKS=['tx','mu','dim','accent','accent-press','gr','or','ye','pu','rd','info','pk','lm','am'],FILLS=['accent','accent-press','gr','or','ye','pu','rd','info'],TINTED=['accent','gr','or','ye','info'];
function matrix(mode){
 const c=resolver(TOK,mode),need=[...SURF,'navbg',...INKS,'on-accent','bd-strong',...TINTED.map(k=>k+'-tint')].filter(k=>!HEX(c(k)));
 ok(!need.length,'rule 3 ('+mode+'): every surface, ink, tint, --on-accent and --bd-strong resolves to an opaque colour'+(need.length?' — not: '+need.join(', '):''));if(need.length)return;
 const low=[];let min=[99,''];const chk=(a,b,need)=>{const r=cr(c(a),c(b)),t='--'+a+' on --'+b+' '+r.toFixed(2);if(r<need)low.push(t);if(need===4.5&&r<min[0])min=[r,t]};
 const say=m=>{ok(!low.length,'rule 3 ('+mode+'): '+m+(low.length?' — '+low.join(' | '):''));low.length=0};
 INKS.forEach(i=>SURF.forEach(b=>chk(i,b,4.5)));['accent','mu','tx'].forEach(i=>chk(i,'navbg',4.5));say(INKS.length+' inks >= 4.5:1 as text on '+SURF.join(', ')+' and the nav inks on --navbg');
 FILLS.forEach(i=>chk('on-accent',i,4.5));say('--on-accent >= 4.5:1 on every ink used as a fill ('+FILLS.join(', ')+')');
 TINTED.forEach(i=>{chk(i,i+'-tint',4.5);chk('tx',i+'-tint',4.5)});say('each ink and --tx >= 4.5:1 on its own tint');
 SURF.forEach(b=>chk('bd-strong',b,3));say('--bd-strong >= 3:1 on all four surfaces (control outlines)');
 console.log('    lowest text pair ('+mode+'): '+min[1])}
MODES.forEach(matrix);
{const c=resolver({w:'#FFFFFF',k:'#000000',b:'#7A5426',p:'#F3EEE4'},'light');
 ok(cr(c('w'),c('k'))>20.9&&Math.abs(cr(c('b'),c('p'))-5.81)<0.01,'rule 3 formula: white/black 21:1, bronze on paper 5.81:1 (the v155 plan\'s figure)')}
// rule 4: chrome colours in step
const BG=HEX(resolver(TOK,'light')('bg'));
const meta=(html.match(/<meta name="theme-color" content="(#[0-9A-Fa-f]{6})">/)||[])[1];
const mans=[path.join(DIR,'manifest.json'),...(OVERLAY&&fs.existsSync(path.join(PRIV,'manifest.json'))?[path.join(PRIV,'manifest.json')]:[])].map(f=>[path.relative(DIR,f).replace(/\\/g,'/'),JSON.parse(read(f))]);
const bad4=[['theme-color meta',meta],...mans.flatMap(([n,m])=>[[n+' background_color',m.background_color],[n+' theme_color',m.theme_color]])].filter(([,v])=>String(v).toUpperCase()!==BG);
ok(!!meta&&!bad4.length,'rule 4: theme-color meta = '+mans.length+' manifest(s) background/theme = --bg '+BG+(bad4.length?' — differ: '+bad4.map(([n,v])=>n+' '+v).join(', '):''));
// rule 5
ok(!/black-translucent/.test(html)&&/<meta name="apple-mobile-web-app-status-bar-style" content="default">/.test(html),'rule 5: status bar style "default" (dark text on the paper), no black-translucent');
ok(/<meta name="color-scheme" content="light">/.test(html)&&/color-scheme:\s*light/.test(ROOT),'rule 5: color-scheme light (meta + :root)');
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
ok(/\.chk\.on\{[^}]*background:var\(--accent\)/.test(REST),'rule 6: the checked done circle is filled with the accent (--accent)');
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
  getComputedStyle=function(el){return {color:el&&el.style&&/var\\(--or\\)/.test(el.style.color||'')?'rgb(17, 17, 17)':'rgb(1, 1, 1)',getPropertyValue:function(n){return T[n]||''}}};
  var ce=document.createElement;document.createElement=function(t){made++;return ce.call(document,t)};document.body.appendChild=function(){kept++};
  return {none:none,or:cssColor('--or'),again:cssColor('--or'),gone:cssColor('--nope'),made:made,kept:kept}})()`});
 const P=m.probe||{};
 ok(!m.fatal&&P.or==='rgb(17, 17, 17)'&&P.again===P.or&&P.gone===null&&P.none===null&&P.made===1&&P.kept===1,'cssColor: the computed colour of the token, never its text; one probe element; an undefined token is null'+(m.fatal?' — '+m.fatal.split('\n')[0]:''));
 const raw=files.filter(([n,x])=>/^app\//.test(n)&&n!=='app/util.js').flatMap(([n,x])=>[...x.matchAll(/getPropertyValue\(([^)]*)\)/g)].map(q=>n+' '+q[0])).filter(q=>!/gamecard\.js getPropertyValue\(n\)/.test(q));
 ok(!raw.length,'no other script reads a token\'s text as a colour (the share card reads the font stacks by text)'+(raw.length?' — '+raw.join(', '):''))}
};

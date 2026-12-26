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
   Runs on the demo and on the overlay. */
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
const undef=[...uses].filter(k=>!(k in TOK));
ok(!undef.length,'rule 2: every var() is defined in :root ('+uses.size+' used, '+Object.keys(TOK).length+' defined)'+(undef.length?' — undefined: '+undef.join(', '):''));
// rule 3: contrast, every token resolved to its hex
const hex=k=>{let v=TOK[k],n=0;while(v&&/^var\(--/.test(v)&&n++<9)v=TOK[v.slice(6,-1)];return /^#[0-9A-Fa-f]{6}$/.test(v||'')?v:null};
const Lum=h=>{const c=[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)/255).map(x=>x<=0.03928?x/12.92:Math.pow((x+0.055)/1.055,2.4));return 0.2126*c[0]+0.7152*c[1]+0.0722*c[2]};
const cr=(a,b)=>{const x=Lum(a),y=Lum(b);return (Math.max(x,y)+0.05)/(Math.min(x,y)+0.05)};
const SURF=['bg','card','card2','raised'],INKS=['tx','mu','dim','cy','cy-press','gr','or','ye','pu','rd','info','pk','lm','am'],FILLS=['cy','cy-press','gr','or','ye','pu','rd','info'],TINTED=['cy','gr','or','ye','pu','rd','info'];
const need=[...SURF,'navbg',...INKS,'on-accent','bd-strong',...TINTED.map(k=>k+'-tint')].filter(k=>!hex(k));
ok(!need.length,'rule 3: every surface, ink, tint, --on-accent and --bd-strong resolves to a #rrggbb'+(need.length?' — not: '+need.join(', '):''));
if(!need.length){
 const low=[];const chk=(a,b,min)=>{const r=cr(hex(a),hex(b));if(r<min)low.push('--'+a+' on --'+b+' '+r.toFixed(2));return r};
 INKS.forEach(i=>SURF.forEach(b=>chk(i,b,4.5)));['cy','mu','tx'].forEach(i=>chk(i,'navbg',4.5));
 ok(!low.length,'rule 3: '+INKS.length+' inks >= 4.5:1 as text on '+SURF.join(', ')+' and the nav inks on --navbg'+(low.length?' — '+low.join(' | '):''));
 low.length=0;FILLS.forEach(i=>chk('on-accent',i,4.5));
 ok(!low.length,'rule 3: --on-accent >= 4.5:1 on every ink used as a fill ('+FILLS.join(', ')+')'+(low.length?' — '+low.join(' | '):''));
 low.length=0;TINTED.forEach(i=>{chk(i,i+'-tint',4.5);chk('tx',i+'-tint',4.5)});
 ok(!low.length,'rule 3: each ink and --tx >= 4.5:1 on its own tint'+(low.length?' — '+low.join(' | '):''));
 low.length=0;SURF.forEach(b=>chk('bd-strong',b,3));
 ok(!low.length,'rule 3: --bd-strong >= 3:1 on all four surfaces (control outlines)'+(low.length?' — '+low.join(' | '):''));
 ok(cr('#FFFFFF','#000000')>20.9&&Math.abs(cr('#7A5426','#F3EEE4')-5.81)<0.01,'rule 3 formula: white/black 21:1, Bronze on paper 5.81:1 (the plan\'s figure)');
}
// rule 4: chrome colours in step
const meta=(html.match(/<meta name="theme-color" content="(#[0-9A-Fa-f]{6})">/)||[])[1];
const mans=[path.join(DIR,'manifest.json'),...(OVERLAY&&fs.existsSync(path.join(PRIV,'manifest.json'))?[path.join(PRIV,'manifest.json')]:[])].map(f=>[path.relative(DIR,f).replace(/\\/g,'/'),JSON.parse(read(f))]);
const bad4=[['theme-color meta',meta],...mans.flatMap(([n,m])=>[[n+' background_color',m.background_color],[n+' theme_color',m.theme_color]])].filter(([,v])=>String(v).toUpperCase()!==String(hex('bg')).toUpperCase());
ok(!!meta&&!bad4.length,'rule 4: theme-color meta = '+mans.length+' manifest(s) background/theme = --bg '+hex('bg')+(bad4.length?' — differ: '+bad4.map(([n,v])=>n+' '+v).join(', '):''));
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
ok(/\.chk\.on\{[^}]*background:var\(--cy\)/.test(REST),'rule 6: the checked done circle is filled with the accent (--cy)');
};

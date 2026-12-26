/* Public harness section — the theme is the stylesheet's :root and nothing else (v168). Since v167 the render
   comparisons ignore styling, so styling is tested here, by rules:
     1. no colour literal (#hex, rgb()/rgba(), hsl()/hsla()) outside :root — in styles.css, in index.html (except the
        theme-color meta, which cannot read a var), in app/*.js, in data/*.js and in the private overlay's data files;
     2. every var(--name) used anywhere (those files, and :root itself) is defined in :root.
   Runs on the demo and on the overlay. */
module.exports=({ok,fs,path,DIR,OVERLAY})=>{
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
const uses=new Set();for(const [,s] of [...files,['root',ROOT],['css',css]])for(const m of s.matchAll(/var\(--([a-z0-9-]+)/g))uses.add(m[1]);
const undef=[...uses].filter(k=>!(k in TOK));
ok(!undef.length,'rule 2: every var() is defined in :root ('+uses.size+' used, '+Object.keys(TOK).length+' defined)'+(undef.length?' — undefined: '+undef.join(', '):''));
};

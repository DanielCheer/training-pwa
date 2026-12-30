/* The stylesheet as data, for the sections that test the look (62 the tokens, 91 the surfaces, 92 the glass). v207.
   loadTheme(css) finds the TOKEN BLOCKS — rules whose every selector is a bare :root (with attribute selectors) — and
   gives, per environment {mode, accent, glass}, a resolver from a token to the colour a browser would compute, plus the
   WCAG maths and the compositing of see-through fills over the ground. */
const MODES=['light','dark'],ACCENTS=['deep','bright','ice'],GLASS=['regular','clear','solid','contrast'];
const noComments=s=>s.replace(/\/\*[\s\S]*?\*\//g,m=>m.replace(/[^\n]/g,' ')); // same length and lines, so positions still match
/* Top-level split on a separator, ignoring what is inside parentheses. */
function split(v,sep){const out=[];let d=0,c='';for(const ch of v){if(ch==='(')d++;if(ch===')')d--;if(ch===sep&&!d){out.push(c.trim());c=''}else c+=ch}out.push(c.trim());return out}
/* Every style rule: {sels:[…], body, at:[the @media / @supports conditions around it], from, to}. @keyframes are skipped. */
function rulesOf(css){const s=noComments(css),out=[];
 const walk=(i,end,at)=>{let start=i;for(;i<end;i++){
  if(s[i]===';'){start=i+1;continue}
  if(s[i]!=='{')continue;
  const head=s.slice(start,i).trim();let d=1,j=i+1;for(;j<end&&d;j++){if(s[j]==='{')d++;if(s[j]==='}')d--}
  if(/^@(-webkit-)?keyframes/.test(head)){}
  else if(head[0]==='@')walk(i+1,j-1,[...at,head]);
  else out.push({sels:split(head.replace(/\s+/g,' '),','),body:s.slice(i+1,j-1),at,from:start+s.slice(start,i).search(/\S/),to:j});
  i=j-1;start=j}};
 walk(0,s.length,[]);return out}
const declsOf=body=>Object.fromEntries(split(body,';').filter(x=>x.includes(':')).map(x=>{const i=x.indexOf(':');return [x.slice(0,i).trim(),x.slice(i+1).replace(/!important/,'').trim()]}));
/* ── colours ── */
const mixIn=(a,b,p)=>{const A=a[3]*p+b[3]*(1-p);return A?[0,1,2].map(i=>(a[i]*a[3]*p+b[i]*b[3]*(1-p))/A).concat(A):[0,0,0,0]};
/* The value grammar: #rrggbb, rgb()/rgba(), transparent, var(--x), light-dark(a,b), color-mix(in srgb,a N%,b). Anything else is null. */
function parseColor(v,mode,look){let m;v=String(v||'').trim();
 if((m=v.match(/^#([0-9A-Fa-f]{6})$/)))return [0,2,4].map(i=>parseInt(m[1].slice(i,i+2),16)).concat(1);
 if(v==='transparent')return [0,0,0,0];
 if((m=v.match(/^rgba?\(([^()]*)\)$/))){const p=m[1].split(',').map(x=>+x);return (p.length===3||p.length===4)&&p.every(x=>x>=0)?[p[0],p[1],p[2],p.length===4?p[3]:1]:null}
 if((m=v.match(/^light-dark\(([\s\S]*)\)$/))){const p=split(m[1],',');return p.length===2?parseColor(p[mode==='dark'?1:0],mode,look):null}
 if((m=v.match(/^color-mix\(in srgb,([\s\S]*)\)$/))){const p=split(m[1],','),a=(p[0]||'').match(/^([\s\S]*?)\s+([0-9.]+)%$/);if(p.length!==2||!a)return null;
  const x=parseColor(a[1],mode,look),y=parseColor(p[1],mode,look);return x&&y?mixIn(x,y,a[2]/100):null}
 if((m=v.match(/^var\(--([a-z0-9-]+)\)$/)))return look(m[1]);
 return null}
const resolver=(tok,mode)=>{const go=(k,n)=>n>9||!(k in tok)?null:parseColor(tok[k],mode,x=>go(x,n+1));return k=>go(k,0)};
const lum=c=>{const [r,g,b]=c.map(x=>x/255).map(x=>x<=0.03928?x/12.92:Math.pow((x+0.055)/1.055,2.4));return 0.2126*r+0.7152*g+0.0722*b};
const cr=(a,b)=>{const x=lum(a),y=lum(b);return (Math.max(x,y)+0.05)/(Math.min(x,y)+0.05)};
/* top painted over an opaque colour */
const over=(top,under)=>[0,1,2].map(i=>top[i]*top[3]+under[i]*(1-top[3])).concat(1);
/* the darkest and the lightest of every blend of the given opaque colours, in steps of 1/16 */
function blendEnds(cols,n=16){let lo=null,hi=null;const add=(acc,i,left)=>{const mix=w=>acc.map((v,ch)=>v+cols[i][ch]*w/n);
  if(i===cols.length-1){const m=mix(left).concat(1),l=lum(m);if(!lo||l<lo.l)lo={m,l};if(!hi||l>hi.l)hi={m,l};return}
  for(let w=0;w<=left;w++)add(mix(w),i+1,left-w)};
 add([0,0,0],0,n);return [lo.m,hi.m]}
const hex=c=>c&&c[3]===1?'#'+c.slice(0,3).map(x=>Math.round(x).toString(16).padStart(2,'0')).join('').toUpperCase():null;
const BARE_ROOT=/^:root(\[[^\]]+\])*$/;
function loadTheme(css){
 const rules=rulesOf(css),blocks=rules.filter(r=>r.sels.every(s=>BARE_ROOT.test(s))).map(r=>({...r,tokens:Object.fromEntries(Object.entries(declsOf(r.body)).filter(([k])=>k.startsWith('--')).map(([k,v])=>[k.slice(2),v]))}));
 let rest='',at=0;for(const b of blocks){rest+=css.slice(at,b.from)+css.slice(b.from,b.to).replace(/[^\n]/g,' ');at=b.to}rest+=css.slice(at);
 const pick=(sel,cond)=>Object.assign({},...blocks.filter(b=>b.sels.includes(sel)&&(cond?b.at.some(a=>a.includes(cond)):!b.at.length)).map(b=>b.tokens));
 const root=pick(':root');
 /* env: glass 'contrast' = Increase Contrast, which app/theme.js turns into data-glass="solid" plus its own media block; 'regular' has no block */
 const tokens=({accent,glass})=>({...root,...pick(':root[data-accent="'+accent+'"]'),...pick(':root[data-glass="'+(glass==='contrast'?'solid':glass)+'"]'),...(glass==='contrast'?pick(':root[data-glass]','prefers-contrast'):{})});
 const env=e=>{const c=resolver(tokens(e),e.mode);
  /* v212: a pixel of the ground is any blend of the four ground colours (gradients blend in sRGB). Luminance is convex in each
     channel, so the lightest blend is one of the four, but the darkest can lie between two: both ends of the blends are grounds too */
  const four=['ground','ground-1','ground-2','ground-3'].map(c),grounds=four.every(Boolean)?[...four,...blendEnds(four)]:four;
  /* the highlights lie under text too: a surface counts with and without its sheen and glow (a rim is 1 px and carries no text) */
  const lay=(k,x)=>c(k)?over(c(k),x):x,lit=x=>[x,lay('card-glow',lay('card-sheen',x))];
  const cards=c('card')&&grounds.every(Boolean)?grounds.flatMap(g=>lit(over(c('card'),g))):[],wells=c('well')?cards.map(x=>over(c('well'),x)):[],ctls=c('ctl')&&cards.length?[...grounds,...cards,...wells].map(x=>over(c('ctl'),x)):[];
  /* v208 real glass: whatever scrolls under it, each pixel behind it lies between black and white, and contrast is monotonic
     in the backdrop's luminance, so the tint over those two bounds every case */
  const onGlass=k=>c(k)?[[0,0,0,1],[255,255,255,1]].map(x=>over(c(k),x)).flatMap(x=>k==='glass'?lit(x):[x]):[],lens=c('lens')?onGlass('glass').map(x=>over(c('lens'),x)):[];
  /* every colour a surface can show: see-through ones over each ground, glass over black and white */
  const surface=k=>k==='page'?grounds:k==='card'?cards:k==='well'?wells:k==='ctl'?ctls:/^glass(-thick|-clear)?$/.test(k)?onGlass(k):k==='lens'?lens:[c(k)];
  const worst=(ink,k)=>Math.min(...surface(k).map(s=>cr(c(ink),s)));
  return {...e,name:e.mode+' '+e.accent+' '+e.glass,glass:e.glass,c,grounds,cards,wells,ctls,surface,worst}};
 const envs=MODES.flatMap(mode=>ACCENTS.flatMap(accent=>GLASS.map(glass=>env({mode,accent,glass}))));
 return {rules,blocks,root,rest,envs,tokens}}
module.exports={MODES,ACCENTS,GLASS,loadTheme,rulesOf,declsOf,parseColor,resolver,split,cr,over,hex,lum,blendEnds,noComments};

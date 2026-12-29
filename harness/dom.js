/* Rendered markup as a tree with the stylesheet's cascade on it (v207), for checks that need to know what an element
   actually sits on. Not a browser: it resolves two things only, the winning `color` and `background` declaration of an
   element (specificity, order, inline style), for the selectors this stylesheet uses (tag, class, id, attribute,
   descendant and child combinators). A selector with a state or position pseudo-class never matches here. */
const {rulesOf,declsOf}=require('./theme.js');
const VOID=new Set(['input','img','br','hr','meta','link','path','circle','line','rect','ellipse','polyline','polygon']);
const ATTR=/([a-zA-Z_:][-\w:.]*)(?:\s*=\s*("([^"]*)"|'([^']*)'|[^\s"'>]+))?/g;
/* parse(html, fill?) -> root node. fill(id) gives the markup of an empty container (what the app rendered into it). */
function parse(html,fill){const root={tag:'#root',attrs:{},cls:new Set(),kids:[],text:'',parent:null};
 const add=(src,into,depth)=>{let cur=into;const re=/<!--[\s\S]*?-->|<(\/?)([a-zA-Z][\w-]*)((?:"[^"]*"|'[^']*'|[^>"'])*?)(\/?)>|([^<]+)/g;let m;
  while((m=re.exec(src))){if(m[5]!=null){cur.text+=m[5];continue}if(!m[2])continue;const tag=m[2].toLowerCase();
   if(m[1]){let n=cur;while(n&&n!==into&&n.tag!==tag)n=n.parent;if(n&&n!==into){close(n,depth);cur=n.parent}continue}
   const attrs={};for(const a of m[3].matchAll(ATTR))attrs[a[1]]=a[3]!=null?a[3]:a[4]!=null?a[4]:a[2]!=null?a[2]:'';
   const n={tag,attrs,cls:new Set((attrs.class||'').split(/\s+/).filter(Boolean)),kids:[],text:'',parent:cur};cur.kids.push(n);
   if(!VOID.has(tag)&&!m[4])cur=n}};
 const close=(n,depth)=>{if(fill&&depth<6&&n.attrs.id&&!n.kids.length&&!n.text.trim()){const h=fill(n.attrs.id);if(h)add(h,n,depth+1);else n.dynamic=true}};
 add(html,root,0);return root}
const nodes=n=>n.kids.flatMap(k=>[k,...nodes(k)]);
/* ── the cascade ── */
function compile(sel){const parts=[];let spec=[0,0,0],i=0,comb=' ';const s=sel.trim();
 while(i<s.length){const w=s.slice(i).match(/^\s*([>+~])\s*|^\s+/);if(w&&w[0]){comb=w[1]||' ';i+=w[0].length;continue}
  const c={comb,tests:[]};let m;
  while((m=s.slice(i).match(/^(\*|[a-zA-Z][\w-]*|\.[\w-]+|#[\w-]+|\[[^\]]+\]|::?[\w-]+(?:\((?:[^()]|\([^()]*\))*\))?)/))){const t=m[1];i+=t.length;
   if(t==='*'){}else if(t[0]==='.'){spec[1]++;c.tests.push(n=>n.cls.has(t.slice(1)))}else if(t[0]==='#'){spec[0]++;c.tests.push(n=>n.attrs.id===t.slice(1))}
   else if(t[0]==='['){spec[1]++;const a=t.slice(1,-1).match(/^([\w-]+)(?:=(?:"([^"]*)"|(.*)))?$/);c.tests.push(n=>a[1] in n.attrs&&(a[2]==null&&a[3]==null||n.attrs[a[1]]===(a[2]!=null?a[2]:a[3])))}
   else if(t[0]===':')return null;
   else{spec[2]++;c.tests.push(n=>n.tag===t.toLowerCase())}}
  if(!m&&s[i]&&!/[\s>+~]/.test(s[i]))throw new Error('dom.js cannot read the selector '+sel);
  parts.push(c)}
 return {spec:spec[0]*1e4+spec[1]*100+spec[2],match:n=>{const go=(n,k)=>{if(!n||!parts[k].tests.every(t=>t(n)))return false;if(!k)return true;const cb=parts[k].comb;
  if(cb==='>')return go(n.parent,k-1);if(cb===' '){for(let p=n.parent;p;p=p.parent)if(go(p,k-1))return true;return false}return false};return go(n,parts.length-1)}}}
function cascade(css){const R=[];rulesOf(css).filter(r=>!r.at.length).forEach((r,o)=>{const d=declsOf(r.body),color=d.color,bg=d.background||d['background-color'];if(color==null&&bg==null)return;
  r.sels.forEach(s=>{const c=compile(s);if(c)R.push({...c,o,color,bg,sel:s})})});
 const win=(n,k)=>{const st=declsOf(n.attrs.style||''),i=k==='bg'?st.background||st['background-color']:st.color;if(i)return i;
  let b=null;for(const r of R)if(r[k]!=null&&(!b||r.spec>b.spec||(r.spec===b.spec&&r.o>=b.o))&&r.match(n))b=r;return b?b[k]:null};
 const memo=new Map(),get=(n,k)=>{let m=memo.get(n);if(!m)memo.set(n,m={});return k in m?m[k]:(m[k]=win(n,k))};
 const token=v=>{const m=String(v||'').match(/var\(--([a-z0-9-]+)\)/);return m?m[1]:v||null};
 return {
  /* the token of the text colour, inherited like a browser would */
  ink(n){for(let p=n;p&&p.tag!=='#root';p=p.parent){const c=get(p,'color');if(c&&c!=='inherit')return token(c)}return 'tx'},
  /* this element's own paint: a token name, or null when it paints nothing */
  paint(n){const b=get(n,'bg');return !b||/^(none|transparent)/.test(b)?null:token(b)},
  /* the nearest painted ancestor (itself excluded): a node, or null = the ground */
  under(n){for(let p=n.parent;p&&p.tag!=='#root';p=p.parent)if(this.paint(p))return p;return null}}}
module.exports={parse,nodes,cascade,compile};

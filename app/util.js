/* app/util.js — small helpers every module uses (v189). Loaded right after app/store.js. */
const $=id=>document.getElementById(id);
/* v190: escHtml also escapes both quotes, so one function is safe in text and in a quoted attribute alike. */
function escHtml(s){return s.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
function escAttr(s){return escHtml(String(s))}
/* A YYYY-MM-DD local day key (shape only; isRealDay() in app/schedule.js also checks the calendar). */
const DATE_RX=/^\d{4}-\d{2}-\d{2}$/;
/* A string's size in UTF-8 bytes (what a request body costs on the wire). */
function utf8Bytes(s){let n=0;for(const ch of s){const c=ch.codePointAt(0);n+=c<0x80?1:c<0x800?2:c<0x10000?3:4}return n}
/* A logged set's plate stack, as the app stores it: {base: number, side: [numbers]}. */
function validPlates(p){return !!p&&typeof p=='object'&&typeof p.base=='number'&&Array.isArray(p.side)&&p.side.every(n=>typeof n=='number')}
/* v206: a theme colour for code that paints outside CSS (the 3D player, the share card's canvas): the token's COMPUTED
   colour, as the rgb string the browser resolves it to, read through one hidden probe element. The custom property's own
   text is not a colour once a token has a light and a dark value. null = no such token. */
let _colorProbe=null;
function cssColor(token){
 if(!getComputedStyle(document.documentElement).getPropertyValue(token).trim())return null; // undefined: var() would silently inherit
 if(!_colorProbe){_colorProbe=document.createElement('i');_colorProbe.hidden=true;document.body.appendChild(_colorProbe)}
 _colorProbe.style.color='var('+token+')';
 const c=getComputedStyle(_colorProbe).color,mix=c.match(/^color\(srgb ([0-9.e-]+) ([0-9.e-]+) ([0-9.e-]+)\)$/); // how a browser prints a color-mix()
 return mix?'rgb'+'('+mix.slice(1).map(x=>Math.round(x*255)).join(', ')+')':c||null}

/* app/util.js — small helpers every module uses (v189). Loaded right after app/store.js. */
const $=id=>document.getElementById(id);
function escHtml(s){return s.replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]))}
function escAttr(s){return escHtml(String(s)).replace(/"/g,'&quot;')}
/* A YYYY-MM-DD local day key (shape only; isRealDay() in app/schedule.js also checks the calendar). */
const DATE_RX=/^\d{4}-\d{2}-\d{2}$/;
/* A logged set's plate stack, as the app stores it: {base: number, side: [numbers]}. */
function validPlates(p){return !!p&&typeof p=='object'&&typeof p.base=='number'&&Array.isArray(p.side)&&p.side.every(n=>typeof n=='number')}

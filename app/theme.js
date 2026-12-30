/* app/theme.js — how the app looks (v207): light or dark, how see-through, which blue. Loaded in <head> after
   app/config.js and app/store.js, so <html> carries data-theme / data-glass / data-accent before the first paint;
   styles.css turns those three into colours (its token blocks) and nothing else reads them.
   The owner's choices live in dj-ui {theme, glass, accent}; each list's first value is the default and any other value
   falls back to it. Read with readCache: a bad value must not stop the page from painting (the Settings sheet, v213,
   is the one writer). */
const UI_KEY=LS_NS+'ui',UI_PREFS={theme:['auto','light','dark'],glass:['regular','clear','solid'],accent:['deep','bright','ice']};
function uiPrefs(raw){const o=isPlainObj(raw)?raw:{};return Object.fromEntries(Object.entries(UI_PREFS).map(([k,v])=>[k,v.includes(o[k])?o[k]:v[0]]))}
/* The phone settings that ask for the Solid theme. Safari reports Increase Contrast; it does not report Reduce
   Transparency yet (that is why Glass is also a setting), so the second query is ready for the day it does. */
const UI_SOLID_MEDIA=['(prefers-contrast: more)','(prefers-reduced-transparency: reduce)'].map(q=>matchMedia(q));
function applyUi(){const p=uiPrefs(readCache(UI_KEY)),d=document.documentElement.dataset;
 d.theme=p.theme;d.accent=p.accent;d.glass=p.glass==='solid'||UI_SOLID_MEDIA.some(m=>m.matches)?'solid':p.glass}
applyUi();
UI_SOLID_MEDIA.forEach(m=>m.addEventListener('change',applyUi));

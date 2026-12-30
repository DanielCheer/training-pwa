/* app/theme.js — how the app looks (v207): light or dark, how see-through, which blue. Loaded in <head> after
   app/config.js and app/store.js, so <html> carries data-theme / data-glass / data-accent before the first paint;
   styles.css turns those three into colours (its token blocks) and nothing else reads them.
   The owner's choices live in dj-ui {theme, glass, accent}: UI_PREFS lists what each may be, in the order the Settings
   sheet (v213, app/settings.js) shows them; anything else falls back to UI_DEFAULT. Read with readCache: a bad value must
   not stop the page from painting. setUiPref is the one writer. */
const UI_KEY=LS_NS+'ui',UI_PREFS={theme:['auto','light','dark'],glass:['clear','regular','solid'],accent:['deep','bright','ice']},UI_DEFAULT={theme:'auto',glass:'regular',accent:'deep'};
function uiPrefs(raw){const o=isPlainObj(raw)?raw:{};return Object.fromEntries(Object.entries(UI_PREFS).map(([k,v])=>[k,v.includes(o[k])?o[k]:UI_DEFAULT[k]]))}
/* The phone settings that ask for the Solid theme. Safari reports Increase Contrast; it does not report Reduce
   Transparency yet (that is why Glass is also a setting), so the second query is ready for the day it does. */
const UI_SOLID_MEDIA=[['Increase Contrast','(prefers-contrast: more)'],['Reduce Transparency','(prefers-reduced-transparency: reduce)']].map(([name,q])=>({name,m:matchMedia(q)}));
function uiSolidWhy(){return UI_SOLID_MEDIA.filter(s=>s.m.matches).map(s=>s.name)}
/* v213: the two theme-color metas (light and dark ground; the bar around the app) each apply under their own media query.
   A forced Light or Dark makes one of them apply always and the other never, so the bar follows the app, not the phone. */
const UI_BAR_METAS=Array.from(document.querySelectorAll('meta[name="theme-color"]')).map(el=>({el,media:el.getAttribute('media')}));
function applyUi(){const p=uiPrefs(readCache(UI_KEY)),d=document.documentElement.dataset;
 d.theme=p.theme;d.accent=p.accent;d.glass=p.glass==='solid'||uiSolidWhy().length?'solid':p.glass;
 UI_BAR_METAS.forEach(({el,media})=>el.setAttribute('media',p.theme==='auto'?media:media.includes(p.theme)?'all':'not all'))}
/* Store one choice, then apply what is stored. false = not one of the choices, or not stored (a full store: lsSet's
   banner): the look never says something the next launch would not. */
function setUiPref(k,v){if(!(UI_PREFS[k]||[]).includes(v)||!lsSet(UI_KEY,JSON.stringify({...uiPrefs(readCache(UI_KEY)),[k]:v})))return false;
 applyUi();return true}
applyUi();
UI_SOLID_MEDIA.forEach(s=>s.m.addEventListener('change',applyUi));

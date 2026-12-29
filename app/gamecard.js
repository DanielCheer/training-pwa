/* app/gamecard.js — the game layer's cards on Home (v195): the Progress card (level, XP bar, weekly streak with its
   shields, PR count, this week's XP) and the XP ledger it opens (the latest events, each saying why it was earned).
   Reads gameNow() (app/game.js); writes nothing. Loaded after app/game.js. */
const XP_LEDGER_N=20;
let _xpLedgerOpen=false;
const gameNum=n=>Math.round(n).toLocaleString('en-US');
const gameLb=v=>Math.round(v*10)/10;
/* An exercise set in words, the way the history prints it ("155lb×5", "40lb asst×8", "45/hand×6"). */
function gameSetTxt(ev){return fmtSetShortW({weight:ev.weight,reps:ev.reps,ld:ev.ld,unit:'lb'})}
/* One ledger line: what happened, in words. Never colour alone: the kind is a word. */
function xpEventText(ev){
 switch(ev.kind){
  case 'set':return ev.n+' set'+(ev.n==1?'':'s')+' · '+escHtml(ev.ref);
  case 'session':return 'Session · '+ev.n+' working sets';
  case 'pr':return 'PR · '+escHtml(ev.exercise)+' '+gameSetTxt(ev)+' (est. 1RM '+gameLb(ev.e1rm)+' lb, was '+gameLb(ev.prev)+')';
  case 'newWeight':return 'New weight · '+escHtml(ev.exercise)+' '+gameSetTxt(ev);
  case 'weighIn':return 'Weigh-in · '+ev.w+' lb (the number never matters)';
  case 'activity':return 'Activity · '+escHtml((ev.what||[]).join(', ')||'logged');
  case 'week':return 'Week kept · '+ev.streak+' in a row';
  default:return escHtml(ev.kind)}}
/* The ember: a small original mark that brightens one step per week of streak, up to 4 (the word says the number). */
function emberSvg(weeks){const s=Math.min(4,Math.max(0,weeks|0));
 return `<svg class="ember e${s}" viewBox="0 0 20 24" aria-hidden="true"><path class="ember-o" d="M10 1C11 6 16 8 16 14a6 6 0 0 1-12 0c0-3 2-5 3-7 1 2 1 3 3 4C10 8 9 5 10 1z"/><path class="ember-i" d="M10 12c1 2 3 3 3 5a3 3 0 0 1-6 0c0-1 1-2 1.5-3 .5 1 .7 1.4 1.5 1.8C10 15 9.6 13.6 10 12z"/></svg>`}
function progressCardHtml(G){
 const L=G.level,pct=L.need?Math.max(0,Math.min(100,Math.round(L.into/L.need*100))):0,S=G.streak,T=S.thisWeek;
 const wk=weekKeyOf(G.today),wkXp=G.events.filter(e=>e.date>=wk).reduce((s,e)=>s+e.xp,0);
 const streakTxt=S.weeks+'-week streak'+(S.shields?' · '+S.shields+' shield'+(S.shields==1?'':'s'):'');
 const weekTxt='This week: '+T.done+' of '+T.need+' training day'+(T.need==1?'':'s')+(T.kept?' — kept':'')+(T.planned?'':' (no gym days planned)');
 return `<div class="stitle prog-t">The Forge</div>
 <button type="button" class="prog-main" onclick="toggleXpLedger()" aria-expanded="${_xpLedgerOpen}" aria-controls="xpLedger">
  <span class="lvl" aria-hidden="true"><span class="lvl-n">${L.level}</span><span class="lvl-l">Level</span></span>
  <span class="prog-body">
   <span class="prog-row"><b>Level ${L.level}</b><span><b>${gameNum(L.into)}</b> / ${gameNum(L.need)} XP to Level ${L.level+1}</span></span>
   <span class="xpbar" role="img" aria-label="${gameNum(L.into)} of ${gameNum(L.need)} XP to Level ${L.level+1}"><span class="xpfill" style="width:${pct}%"></span></span>
   <span class="prog-row prog-streak">${emberSvg(S.weeks)}<span>${streakTxt}</span></span>
   <span class="prog-sub">${weekTxt} · ${G.prs.length} PR${G.prs.length==1?'':'s'} · this week +${gameNum(wkXp)} XP · ${gameNum(G.xp)} XP in all</span>
  </span>
 </button>
 <div id="xpLedger"${_xpLedgerOpen?'':' hidden'}>${_xpLedgerOpen?xpLedgerHtml(G):''}</div>`}
function xpLedgerHtml(G){const ev=G.events.slice(-XP_LEDGER_N).reverse();
 if(!ev.length)return '<div class="small">Nothing earned yet — log a working set and it shows here.</div>';
 return `<div class="small xpl-h">The last ${ev.length} XP events, newest first. XP comes from the logs, so a corrected or deleted set corrects it.</div>`+
  ev.map(e=>`<div class="xpl"><span class="xpl-d">${fmtHistDate(e.date)}</span><span class="xpl-t">${xpEventText(e)}</span><b class="xpl-x">+${e.xp}</b></div>`).join('')}
/* The card when GAME has a config error: the game is off, and the card says so in words (the banner names the error). */
const GAME_OFF_HTML='<div class="stitle prog-t">The Forge</div><div class="small" role="status">The game is off: its settings (GAME in app/config.js) have an error — see the CONFIG ERROR banner.</div>';
function renderProgressCard(){const el=$("progressCard");if(!el)return;el.innerHTML=GAME_OK?progressCardHtml(gameNow()):GAME_OFF_HTML}
function toggleXpLedger(){_xpLedgerOpen=!_xpLedgerOpen;renderProgressCard()}
function openXpLedger(){_xpLedgerOpen=true;renderProgressCard()}
/* After a set is added or deleted: the Home cards only re-render while Home is the visible page (every visit to Home
   renders them anyway, nav('home')). */
function refreshGameIfHome(){const h=$("pg-home");if(h&&h.classList.contains('on'))renderGameCards()}
/* Every game card on Home. */
function renderGameCards(){renderProgressCard()}

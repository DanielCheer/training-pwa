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
/* v196 the Ranks card: both figures filled by tier, how ranks work (in words: a game's own calibration, not population
   data), then one row per ranked region — its tier in words, a bar toward the next tier, the set that drives it (or
   "via" a lift that also works it), the next tier's weight × reps at today's bodyweight or, for a held lift, the hold
   and no number — and the regions still unranked, named. */
const RANKS_HOW='How ranks work: your best estimated 1-rep max on a lift ÷ your bodyweight at the time, against a rough calibration made for this game (not population data). Ranks never go down: a rest week, a deload or a rehab hold keeps them.';
function rankRowHtml(k,R){const F=GAME.rank.tierFracs,i=R.tier,top=i>=F.length-1,d=R.driving;
 const pct=top?100:Math.max(0,Math.min(100,Math.round((R.frac-F[i])/(F[i+1]-F[i])*100)));
 const nextName=top?null:RANK_TIERS[i+1].name;
 const set=escHtml(d.exercise)+' '+gameSetTxt(d)+' on '+fmtHistDate(d.date)+' at '+d.bw+' lb';
 const tail=R.hold?`<div class="small rkhold">On hold: ${escHtml(R.hold)} — rank kept</div>`
  :top?`<div class="small">Top tier.</div>`
  :R.next?`<div class="small">Next: ${nextName} at ${gameSetTxt({weight:R.next.weight,reps:R.next.reps,ld:d.ld})}</div>`:'';
 return `<div class="rkrow"><div class="rkh"><b>${RG_LABELS[k]}</b><span class="rkname rkn${i}">${R.name}</span></div>`+
  `<span class="xpbar rkbar" role="img" aria-label="${top?'Top tier':pct+'% of the way from '+R.name+' to '+nextName}"><span class="xpfill" style="width:${pct}%"></span></span>`+
  `<div class="small">${R.via?'via ':''}${set}</div>${tail}${R.last?`<div class="small rklast">last trained ${fmtHistDate(R.last)}</div>`:''}</div>`}
function ranksCardHtml(G){const R=G.ranks,keys=Object.keys(RG),ranked=keys.filter(k=>R[k]),un=keys.filter(k=>!R[k]);
 return `<div class="stitle rk-t">Strength ranks</div><div class="mm rkmap">${bodyRankHtml(R)}</div><div class="small rkhow">${RANKS_HOW}</div>`+
  (ranked.length?ranked.map(k=>rankRowHtml(k,R[k])).join(''):'<div class="small">No ranked lift logged yet.</div>')+
  (un.length?`<div class="small rkun">Unranked (no ranked lift logged): ${un.map(k=>RG_LABELS[k]).join(', ')}</div>`:'')}
function renderRanksCard(){const el=$("ranksCard");if(!el)return;el.innerHTML=GAME_OK?ranksCardHtml(gameNow()):''}
/* Every game card on Home. */
function renderGameCards(){renderProgressCard();renderRanksCard()}

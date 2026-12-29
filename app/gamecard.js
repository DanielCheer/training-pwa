/* app/gamecard.js — the game layer's cards on Home (v195): the Progress card (level, XP bar, weekly streak with its
   shields, PR count, this week's XP) and the XP ledger it opens (the latest events, each saying why it was earned);
   v196 the Ranks card; v197 the moments — the PR badge on a set, the toast for a PR / new weight / level-up /
   rank-up, the End Workout recap and the card animations. Reads gameNow() (app/game.js). Its one write is
   dj-game-seen (gameSeenSync): what the owner has already been shown, so a moment fires once. Loaded after app/game.js. */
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
  case 'proteinDay':return 'Protein day · '+gameLb(ev.p)+' g (every meal counted)';
  case 'quest':return 'Quest · '+escHtml(ev.text);
  default:return escHtml(ev.kind)}}
/* The ember: a small original mark that brightens one step per week of streak, up to 4 (the word says the number). */
function emberSvg(weeks){const s=Math.min(4,Math.max(0,weeks|0));
 return `<svg class="ember e${s}" viewBox="0 0 20 24" aria-hidden="true"><path class="ember-o" d="M10 1C11 6 16 8 16 14a6 6 0 0 1-12 0c0-3 2-5 3-7 1 2 1 3 3 4C10 8 9 5 10 1z"/><path class="ember-i" d="M10 12c1 2 3 3 3 5a3 3 0 0 1-6 0c0-1 1-2 1.5-3 .5 1 .7 1.4 1.5 1.8C10 15 9.6 13.6 10 12z"/></svg>`}
function xpPct(L){return L.need?Math.max(0,Math.min(100,Math.round(L.into/L.need*100))):0}
function progressCardHtml(G,shown){
 const L=G.level,pct=xpPct(L),S=G.streak,T=S.thisWeek;
 // v197 animation (CSS, off under reduced motion): the bar grows from the value shown last time this session; a new
 // level draws the medallion's ring once and pops the number. Nothing animates on the first render of a session.
 const up=!!(shown&&L.level>shown.level),grow=!!(shown&&!up&&shown.pct!==pct),from=up?0:shown?shown.pct:pct;
 const wk=weekKeyOf(G.today),wkXp=G.events.filter(e=>e.date>=wk).reduce((s,e)=>s+e.xp,0);
 const streakTxt=S.weeks+'-week streak'+(S.shields?' · '+S.shields+' shield'+(S.shields==1?'':'s'):'');
 const weekTxt='This week: '+T.done+' of '+T.need+' training day'+(T.need==1?'':'s')+(T.kept?' — kept':'')+(T.planned?'':' (no gym days planned)');
 return `<div class="stitle prog-t">The Forge</div>
 <button type="button" class="prog-main" onclick="toggleXpLedger()" aria-expanded="${_xpLedgerOpen}" aria-controls="xpLedger">
  <span class="lvl${up?' lvl-up':''}" aria-hidden="true">${up?'<svg class="lvl-ring" viewBox="0 0 58 58"><circle cx="29" cy="29" r="27"/></svg>':''}<span class="lvl-n">${L.level}</span><span class="lvl-l">Level</span></span>
  <span class="prog-body">
   <span class="prog-row"><b>Level ${L.level}</b><span><b>${gameNum(L.into)}</b> / ${gameNum(L.need)} XP to Level ${L.level+1}</span></span>
   <span class="xpbar" role="img" aria-label="${gameNum(L.into)} of ${gameNum(L.need)} XP to Level ${L.level+1}"><span class="xpfill${grow||up?' xp-grow':''}" style="width:${pct}%;--xp-from:${from}%"></span></span>
   <span class="prog-row prog-streak">${emberSvg(S.weeks)}<span>${streakTxt}</span></span>
   <span class="prog-sub">${weekTxt} · ${G.prs.length} PR${G.prs.length==1?'':'s'} · this week +${gameNum(wkXp)} XP · ${gameNum(G.xp)} XP in all</span>
  </span>
 </button>${questStripHtml(G.quests)}${_gameFirstRun?`<div class="small prog-first" role="status">Your history so far: Level ${L.level} — from here on, new PRs, weights, levels and ranks are announced as you earn them.</div>`:''}
 <div id="xpLedger"${_xpLedgerOpen?'':' hidden'}>${_xpLedgerOpen?xpLedgerHtml(G):''}</div>`}
/* v198 the "This week" strip: the week's three quests, each with its state in words ("done", "1 of 2") and its XP. */
function questStripHtml(qs){if(!qs||!qs.length)return '';
 return `<div class="quests"><div class="small q-h">This week's quests · +${GAME.xp.quest} XP each</div>${qs.map(q=>{
  const care=q.id==='care'&&q.lifts&&q.lifts.length?`<span class="q-l">${q.lifts.map(escHtml).join(', ')}</span>`:'';
  return `<div class="q${q.done?' q-done':''}"><span class="q-s">${q.done?'Done':q.have+' of '+q.need}</span><span class="q-t">${escHtml(q.text)}${care}</span></div>`}).join('')}</div>`}
function xpLedgerHtml(G){const ev=G.events.slice(-XP_LEDGER_N).reverse();
 if(!ev.length)return '<div class="small">Nothing earned yet — log a working set and it shows here.</div>';
 return `<div class="small xpl-h">The last ${ev.length} XP events, newest first. XP comes from the logs, so a corrected or deleted set corrects it.</div>`+
  ev.map(e=>`<div class="xpl"><span class="xpl-d">${fmtHistDate(e.date)}</span><span class="xpl-t">${xpEventText(e)}</span><b class="xpl-x">+${e.xp}</b></div>`).join('')}
/* The card when GAME has a config error: the game is off, and the card says so in words (the banner names the error). */
const GAME_OFF_HTML='<div class="stitle prog-t">The Forge</div><div class="small" role="status">The game is off: its settings (GAME in app/config.js) have an error — see the CONFIG ERROR banner.</div>';
let _gameShown=null; // v197: {level, pct, tiers} as last rendered this session — the animations run on what changed since
function renderProgressCard(){const el=$("progressCard");if(!el)return;if(!GAME_OK){el.innerHTML=GAME_OFF_HTML;return}
 const G=gameNow();el.innerHTML=progressCardHtml(G,_gameShown);_gameShown={...(_gameShown||{tiers:gameSeenTiers(G)}),level:G.level.level,pct:xpPct(G.level)}}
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
function rankRowHtml(k,R,isUp){const F=GAME.rank.tierFracs,i=R.tier,top=i>=F.length-1,d=R.driving;
 const pct=top?100:Math.max(0,Math.min(100,Math.round((R.frac-F[i])/(F[i+1]-F[i])*100)));
 const nextName=top?null:RANK_TIERS[i+1].name;
 const set=escHtml(d.exercise)+' '+gameSetTxt(d)+' on '+fmtHistDate(d.date)+' at '+d.bw+' lb';
 const tail=R.hold?`<div class="small rkhold">On hold: ${escHtml(R.hold)} — rank kept</div>`
  :top?`<div class="small">Top tier.</div>`
  :R.next?`<div class="small">Next: ${nextName} at ${gameSetTxt({weight:R.next.weight,reps:R.next.reps,ld:d.ld})}</div>`:'';
 return `<div class="rkrow"><div class="rkh"><b>${RG_LABELS[k]}</b><span class="rkname rkn${i}${isUp?' rk-stamp':''}">${R.name}</span></div>`+
  `<span class="xpbar rkbar" role="img" aria-label="${top?'Top tier':pct+'% of the way from '+R.name+' to '+nextName}"><span class="xpfill" style="width:${pct}%"></span></span>`+
  `<div class="small">${R.via?'via ':''}${set}</div>${tail}${R.last?`<div class="small rklast">last trained ${fmtHistDate(R.last)}</div>`:''}</div>`}
function ranksCardHtml(G,shownTiers){const R=G.ranks,keys=Object.keys(RG),ranked=keys.filter(k=>R[k]),un=keys.filter(k=>!R[k]);
 // v197: a region whose tier rose since the last render this session fades to its new fill and its tier is stamped
 const up=shownTiers?ranked.filter(k=>R[k].tier>(shownTiers[k]==null?-1:shownTiers[k])):[];
 return `<div class="stitle rk-t">Strength ranks</div><div class="mm rkmap">${bodyRankHtml(R,up)}</div><div class="small rkhow">${RANKS_HOW}</div>`+
  (ranked.length?ranked.map(k=>rankRowHtml(k,R[k],up.includes(k))).join(''):'<div class="small">No ranked lift logged yet.</div>')+
  (un.length?`<div class="small rkun">Unranked (no ranked lift logged): ${un.map(k=>RG_LABELS[k]).join(', ')}</div>`:'')}
function renderRanksCard(){const el=$("ranksCard");if(!el)return;if(!GAME_OK){el.innerHTML='';return}
 const G=gameNow();el.innerHTML=ranksCardHtml(G,_gameShown&&_gameShown.rkShown?_gameShown.tiers:null);
 _gameShown={...(_gameShown||{level:G.level.level,pct:xpPct(G.level)}),tiers:gameSeenTiers(G),rkShown:true}}
/* Every game card on Home. */
function renderGameCards(){renderProgressCard();renderRanksCard();renderRecords();renderWeeksBoard()}

/* ── v197 Moments ─────────────────────────────────────────────────────────────────────────────────────────────────
   dj-game-seen = {v:1, level, xp, tiers:{region: tier index}, prs:[record keys, the newest GAME_SEEN_KEEP], at}: what
   the owner has been shown. level and tiers are high-water marks and the record keys only accumulate, so deleting a
   PR set and logging the same set again (or a level lost to a deletion and regained) never fires twice. A record's
   key is what it IS, not the set's id: "pr|<date>|<exercise>|<e1RM to 0.1>" and "nw|<date>|<exercise>|<weight>".
   The key is a derived high-water mark, read as a cache (readCache, app/store.js): unreadable or the wrong shape means
   "start fresh" — seeded silently from the current state, never a burst of old celebrations. */
const GAME_SEEN_KEY='dj-game-seen',GAME_SEEN_KEEP=200,GAME_TOAST_MS=8000;
let _gameFirstRun=false,_gameToastTO=null;
function gamePrKey(p){return 'pr|'+p.date+'|'+p.exercise+'|'+(Math.round(p.e1rm*10)/10)}
function gameNwKey(ev){return 'nw|'+ev.date+'|'+ev.exercise+'|'+ev.weight}
function gameSeenTiers(G){const t={};Object.entries(G.ranks||{}).forEach(([k,r])=>{if(r)t[k]=r.tier});return t}
/* The seen-shape state of a game result. */
function gameSeenState(G){
 const keys=[...G.prs.map(gamePrKey),...G.events.filter(e=>e.kind==='newWeight').map(gameNwKey)];
 return {v:1,level:G.level.level,xp:G.xp,tiers:gameSeenTiers(G),prs:keys.slice(-GAME_SEEN_KEEP)}}
function validGameSeen(s){return isPlainObj(s)&&s.v===1&&Number.isInteger(s.level)&&s.level>=1&&isPlainObj(s.tiers)&&
 Object.values(s.tiers).every(i=>Number.isInteger(i)&&i>=0)&&Array.isArray(s.prs)&&s.prs.every(k=>typeof k=='string')}
function loadGameSeen(){const s=readCache(GAME_SEEN_KEY);return validGameSeen(s)?s:null}
/* Pure: what changed between what was shown (prev) and now, as moments. prev null (first run, or unreadable) → none.
   A record moment is today's news only (its date is `today`): an older record new to the list (a set the PC added,
   a record that fell out of the kept window) is merged silently. */
function gameMoments(prev,now,today){if(!prev)return [];
 const out=[],had=new Set(prev.prs);
 now.prs.forEach(k=>{if(had.has(k))return;const p=k.split('|');if(p[1]===today)out.push({kind:p[0]==='pr'?'pr':'newWeight',key:k,date:p[1],exercise:p[2]})});
 if(now.level>prev.level)out.push({kind:'level',from:prev.level,to:now.level});
 Object.keys(now.tiers).forEach(r=>{const a=prev.tiers[r];if(now.tiers[r]>(a==null?-1:a))out.push({kind:'rank',region:r,from:a==null?null:a,to:now.tiers[r]})});
 return out}
/* Pure: the state to store after showing `now` — level and tiers at their high-water marks, the record keys merged. */
function gameSeenMerge(prev,now,at){if(!prev)return {...now,at};
 const tiers={...prev.tiers};Object.entries(now.tiers).forEach(([r,i])=>{if(!(tiers[r]>=i))tiers[r]=i});
 const prs=[...prev.prs];const have=new Set(prs);now.prs.forEach(k=>{if(!have.has(k)){prs.push(k);have.add(k)}});
 return {v:1,level:Math.max(prev.level,now.level),xp:now.xp,tiers,prs:prs.slice(-GAME_SEEN_KEEP),at}}
/* Compare, store (only when something changed), return the moments. announce=false merges silently (boot, inbox). */
function gameSeenSync(announce){if(!GAME_OK)return [];
 const G=gameNow(),prev=loadGameSeen(),now=gameSeenState(G),moments=announce?gameMoments(prev,now,G.today):[];
 if(!prev)_gameFirstRun=true;
 const next=gameSeenMerge(prev,now,new Date().toISOString()),strip=o=>JSON.stringify({...o,at:0});
 if(!prev||strip(prev)!==strip(next))lsSet(GAME_SEEN_KEY,JSON.stringify(next));
 return moments}
/* One moment in words, with the XP it earned (never colour alone). */
function momentText(m,G){
 if(m.kind==='pr'){const p=G.prs.find(x=>gamePrKey(x)===m.key);return p?'PR · '+escHtml(p.exercise)+' '+gameSetTxt(p)+' · +'+GAME.xp.pr+' XP':null}
 if(m.kind==='newWeight'){const e=G.events.find(x=>x.kind==='newWeight'&&gameNwKey(x)===m.key);return e?'New weight · '+escHtml(e.exercise)+' '+gameSetTxt(e)+' · +'+GAME.xp.newWeight+' XP':null}
 if(m.kind==='level')return 'Level '+m.to+' reached';
 if(m.kind==='rank')return 'Rank up · '+RG_LABELS[m.region]+': '+RANK_TIERS[m.to].name+(m.from==null?' (first rank)':' (was '+RANK_TIERS[m.from].name+')');
 return null}
/* After a set is logged: the moments it earned, in one dismissable toast (role=status, the update toast's look). */
function announceMoments(){const ms=gameSeenSync(true);if(!ms.length)return ms;
 const G=gameNow(),lines=ms.map(m=>momentText(m,G)).filter(Boolean);if(!lines.length)return ms;
 const t=$("gameToast");if(!t)return ms;
 t.innerHTML=`<span class="gt-t">${lines.map(l=>`<span>${l}</span>`).join('')}</span><span class="toastbtns"><button type="button" class="toastx" aria-label="Dismiss" onclick="dismissGameToast()">✕</button></span>`;
 clearTimeout(_gameToastTO);_gameToastTO=setTimeout(dismissGameToast,GAME_TOAST_MS);return ms}
function dismissGameToast(){clearTimeout(_gameToastTO);_gameToastTO=null;const t=$("gameToast");if(t)t.innerHTML=''}
/* The PR badge: the ids of the sets that set a PR (a word, on the set's line in the card). */
function gamePrIds(){return GAME_OK?new Set(gameNow().prs.map(p=>p.id).filter(Boolean)):new Set()}

/* ── v197 the End Workout recap ── today's XP by kind (the same events as the ledger), its PRs and new weights, the
   level bar and this week's training days. Shown under the End Workout button until closed. */
const GAME_KIND_LABEL={set:'Working sets',session:'Session',pr:'PRs',newWeight:'New weights',activity:'Activity',weighIn:'Weigh-in',proteinDay:'Protein day',quest:'Quests',week:'Week kept'};
function recapHtml(G){const d=G.today,ev=G.events.filter(e=>e.date===d),L=G.level,T=G.streak.thisWeek;
 const by=GAME_KIND_ORDER.map(k=>[k,ev.filter(e=>e.kind===k).reduce((s,e)=>s+e.xp,0)]).filter(x=>x[1]>0),total=ev.reduce((s,e)=>s+e.xp,0);
 const recs=ev.filter(e=>e.kind==='pr'||e.kind==='newWeight');
 return `<div class="card recap"><div class="recap-h"><div class="stitle prog-t">Workout recap</div><button type="button" class="toastx" aria-label="Close the recap" onclick="closeRecap()">✕</button></div>
 <div class="recap-tot"><b>+${gameNum(total)} XP</b> today</div>
 ${by.map(([k,x])=>`<div class="xpl"><span class="xpl-t">${GAME_KIND_LABEL[k]||escHtml(k)}</span><b class="xpl-x">+${gameNum(x)}</b></div>`).join('')}
 ${recs.length?`<div class="recap-recs">${recs.map(e=>`<div class="small">${xpEventText(e)}</div>`).join('')}</div>`:''}
 <div class="prog-row" style="margin-top:8px"><b>Level ${L.level}</b><span>${gameNum(L.into)} / ${gameNum(L.need)} XP to Level ${L.level+1}</span></div>
 <span class="xpbar" role="img" aria-label="${gameNum(L.into)} of ${gameNum(L.need)} XP to Level ${L.level+1}"><span class="xpfill" style="width:${xpPct(L)}%"></span></span>
 <div class="small" style="margin-top:6px">This week: ${T.done} of ${T.need} training day${T.need==1?'':'s'}${T.kept?' — kept':''} · ${G.streak.weeks}-week streak</div></div>`}
function renderRecap(){const el=$("recapSlot");if(!el)return;el.innerHTML=GAME_OK?recapHtml(gameNow()):''}
function closeRecap(){const el=$("recapSlot");if(el)el.innerHTML=''}

/* ── v199 the Records section on Home: the Weeks board, the Records ladder, the Share card ── */
const ordinal=n=>n+(n%100>=11&&n%100<=13?'th':['th','st','nd','rd'][n%10]||'th');
function weeksBoardHtml(G){const B=weeksBoard(G.events,G.today),me=B.weeks[0],max=Math.max(1,...B.weeks.map(w=>w.xp));
 const head=!B.enough?'Not enough history yet to rank this week — it needs two weeks.'
  :(B.tied?'Tied ':'')+(B.place===1?(B.tied?'best':'Best'):ordinal(B.place)+' best')+' of the last '+B.of+' weeks';
 return `<div class="stitle prog-t">Weeks board</div><div class="small wb-h">This week: <b>+${gameNum(me.xp)} XP</b> — ${head}. Your rivals are your own weeks.</div>`+
  B.weeks.map(w=>`<div class="wb${w.cur?' wb-cur':''}"><span class="wb-d">${fmtHistDate(w.wk)}${w.cur?' · this week':''}</span><span class="xpbar wb-bar" aria-hidden="true"><span class="xpfill" style="width:${Math.round(w.xp/max*100)}%"></span></span><b class="wb-x">${gameNum(w.xp)}</b></div>`).join('')}
function recordsHtml(G){const R=G.records;
 if(!R.length)return '<div class="stitle prog-t">Records ladder</div><div class="small">No lift with an estimated 1RM logged yet.</div>';
 return `<div class="stitle prog-t">Records ladder</div><div class="small rl-h">Each lift's best estimated 1RM, the set it came from and its PRs — the lift trained last comes first. Tap a lift for its PRs.</div>`+
  R.map(r=>{const prs=G.prs.filter(p=>p.exercise===r.exercise).slice().reverse();
   return `<details class="rl"${histOpenAttrs('records',r.exercise)}><summary><span class="rl-n">${escHtml(r.exercise)}</span><span class="rl-s">est. 1RM ${gameLb(r.e1rm)} lb · ${gameSetTxt(r)} on ${fmtHistDate(r.date)} · ${r.prs} PR${r.prs==1?'':'s'}</span></summary>`+
    (prs.length?prs.map(p=>`<div class="small rl-p">${fmtHistDate(p.date)} · ${gameSetTxt(p)} · est. 1RM ${gameLb(p.e1rm)} lb (was ${gameLb(p.prev)})</div>`).join(''):'<div class="small rl-p">No PR yet: the first sessions set the baseline.</div>')+
    `<div class="small rl-p">Last trained ${fmtHistDate(r.last)}</div></details>`}).join('')}
function renderWeeksBoard(){const el=$("weeksBoard");if(!el)return;el.innerHTML=GAME_OK?weeksBoardHtml(gameNow()):''}
function renderRecords(){const el=$("recordsCard"),s=$("recordsSummary");if(!el)return;if(!GAME_OK){el.innerHTML='';if(s)s.textContent='';return}
 const G=gameNow();el.innerHTML=recordsHtml(G);if(s)s.textContent=G.records.length+' lift'+(G.records.length==1?'':'s')+' · '+G.prs.length+' PR'+(G.prs.length==1?'':'s')}
/* The Share card: a PNG of the level, the streak, the PRs and the ranks, drawn on a canvas in the theme's own colours
   (read from the CSS tokens, so no colour literal is in this file) and handed to the share sheet (Web Share with a
   file); where that is not offered, the image opens in the viewer to be saved. The words are shareCardLines (pure). */
function shareCardLines(G){const S=G.streak,L=G.level;
 return {title:'The Forge',level:'Level '+L.level,xp:gameNum(G.xp)+' XP · '+gameNum(L.into)+' / '+gameNum(L.need)+' to Level '+(L.level+1),
  streak:S.weeks+'-week streak'+(S.shields?' · '+S.shields+' shield'+(S.shields==1?'':'s'):''),prs:G.prs.length+' PR'+(G.prs.length==1?'':'s'),
  ranks:Object.keys(RG).filter(k=>G.ranks[k]).map(k=>({label:RG_LABELS[k],tier:G.ranks[k].tier,name:G.ranks[k].name})),date:fmtHistDate(G.today)}}
function shareMsg(t){const el=$("shareMsg");if(el)el.textContent=t}
function shareCard(){if(!GAME_OK)return shareMsg('The game is off (a settings error), so there is no card to share.');
 const W=1080,H=1350,c=document.createElement('canvas');c.width=W;c.height=H;const x=c.getContext&&c.getContext('2d');
 if(!x)return shareMsg('This browser cannot draw the card.');
 const L=shareCardLines(gameNow()),v=cssColor,font=n=>getComputedStyle(document.documentElement).getPropertyValue(n).trim(),serif=font('--serif'),sans=font('--sans');
 x.fillStyle=v('--bg');x.fillRect(0,0,W,H);x.fillStyle=v('--card');x.fillRect(48,48,W-96,H-96);x.strokeStyle=v('--accent');x.lineWidth=6;x.strokeRect(48,48,W-96,H-96);
 x.textAlign='left';x.fillStyle=v('--accent');x.font='700 44px '+sans;x.fillText(L.title.toUpperCase(),100,150);
 x.fillStyle=v('--tx');x.font='700 120px '+serif;x.fillText(L.level,100,290);
 x.font='500 40px '+sans;x.fillStyle=v('--mu');x.fillText(L.xp,100,350);
 x.fillStyle=v('--tx');x.font='700 46px '+sans;x.fillText(L.streak+' · '+L.prs,100,440);
 x.fillStyle=v('--accent');x.font='700 38px '+sans;x.fillText('Strength ranks',100,540);
 L.ranks.forEach((r,i)=>{const col=i%2,row=Math.floor(i/2),px=100+col*450,py=600+row*72;
  x.fillStyle=v('--rank-'+r.tier);x.fillRect(px,py-34,40,40);x.strokeStyle=v('--bd');x.lineWidth=2;x.strokeRect(px,py-34,40,40);
  x.fillStyle=v('--tx');x.font='600 34px '+sans;x.fillText(r.label+': '+r.name,px+56,py)});
 x.fillStyle=v('--mu');x.font='500 30px '+sans;x.fillText(L.date,100,H-100);
 c.toBlob(blob=>{if(!blob)return shareMsg('The card could not be drawn.');
  const file=typeof File=='function'?new File([blob],'forge.png',{type:'image/png'}):null;
  if(file&&navigator.canShare&&navigator.canShare({files:[file]})){navigator.share({files:[file],title:L.title}).then(()=>shareMsg('Shared.'),e=>shareMsg(e&&e.name==='AbortError'?'':'Could not share: '+(e&&e.message||e)))}
  else{playImg(URL.createObjectURL(blob));shareMsg('Sharing is not offered here: the card is open — press and hold it to save.')}},'image/png')}


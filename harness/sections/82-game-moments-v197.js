/* Public harness section — v197: the game's moments. dj-game-seen holds what the owner has been shown (level and
   tiers as high-water marks, record keys that only accumulate). Checked: the first run seeds it silently and says
   "Your history so far: Level N" (no toasts); a PR set logged on the card gives one PR moment, the toast and the
   word-badge; replaying the same state gives none; deleting the PR set removes the badge, and logging the same set
   again does not fire a second time (a record's key is what it is, not the set's id); level-up and rank-up moments
   (pure, and the level one end to end); an unreadable or wrong-shaped dj-game-seen starts fresh without moments and
   without a quarantine; an older record new to the list never toasts; the End Workout recap's totals equal the
   ledger for the date; every animation is inside prefers-reduced-motion:no-preference. Runs on either data set: it
   uses the first plain loaded exercise it can put on today's tab, with a history it seeds. */
module.exports=({run,ok,MOD,fs,path,DIR})=>{
console.log('\n=== P82. Moments: PR badge, toasts, End Workout recap, animations (v197) ===');
const J=JSON.stringify;
const probe=FIND_ONLY=>`(function(){var FIND_ONLY=${FIND_ONLY};var R={},J=JSON.stringify,t=function(k,f){try{R[k]=f()}catch(e){R[k]='threw: '+String(e&&e.stack||e).split('\\n').slice(0,2).join(' | ')}};
 var wd=wdKeyOf(localDayKey()),T=localDayKey(),ago=function(n){return fmtDayKey(new Date(Date.now()-n*864e5))};
 R.seen0=localStorage.getItem('dj-game-seen');R.toast0=document.getElementById('gameToast').innerHTML;
 renderProgressCard();R.card0=document.getElementById('progressCard').innerHTML;
 var place=function(name){var find=function(){var D=dayObj(wd);for(var s in D.secs){var l=D.secs[s]||[];for(var i=0;i<l.length;i++)if(l[i]&&l[i].n===name)return {sec:s,i:i}}return null};
  var f=find();if(!f){var S=GYM_SESSIONS.find(function(x){return Object.keys(x.secs).some(function(s){return (x.secs[s]||[]).some(function(e){return e&&e.n===name})})});if(!S)return null;setGymSession(S.id);f=find()}
  if(!f)return null;setDay(wd);setSec(f.sec);return wd+f.sec+f.i};
 var id=null;R.name=Object.keys(LD_BY_NAME).find(function(n){var c=ldCfg(n);if(!c||c.effort||c.optionalLoad||c.perHand||!c.plates&&c.unit&&c.unit!=='lb'||incFor(n)==null)return false;id=place(n);if(!id)setGymSession('');return !!id})||null;
 if(!R.name)return R;
 if(FIND_ONLY)return R;
 var add=function(w,r){ // the harness DOM's setw- box is always present, so addSet reads the typed total
  document.getElementById('setw-'+id).value=String(w);document.getElementById('setr-'+id).value=String(r);addSet(id);
  var log=loadWorkoutLog();return log[log.length-1]};
 R.ld=ldOf(R.name);
 t('pr',function(){dismissGameToast();var e=add(200,6);var tt=document.getElementById('gameToast').innerHTML;
  return {e:{w:e.weight,r:e.reps,d:e.date},toast:tt,prLines:(tt.match(/PR · /g)||[]).length,nw:/New weight · /.test(tt),badge:/<span class="prbadge">PR<\\/span>/.test(document.getElementById('setlist-'+id).innerHTML),id:e.id}});
 t('replay',function(){dismissGameToast();var m=announceMoments();return [m.length,document.getElementById('gameToast').innerHTML]});
 t('del',function(){var pid=R.pr.id;delSet(id,pid);var noBadge=!/prbadge/.test(document.getElementById('setlist-'+id).innerHTML);
  dismissGameToast();var e=add(200,6);var again=document.getElementById('gameToast').innerHTML;
  return {noBadge:noBadge,again:again,badgeBack:/<span class="prbadge">PR<\\/span>/.test(document.getElementById('setlist-'+id).innerHTML),newId:e.id!==pid}});
 // a level the owner has not seen: lower the stored high-water mark and log a set → "Level N reached"
 t('levelUp',function(){var s=JSON.parse(localStorage.getItem('dj-game-seen'));s.level=1;localStorage.setItem('dj-game-seen',J(s));dismissGameToast();
  add(150,6);var tt=document.getElementById('gameToast').innerHTML;return {toast:tt,lvl:gameNow().level.level,stored:JSON.parse(localStorage.getItem('dj-game-seen')).level}});
 t('pure',function(){var prev={v:1,level:3,xp:100,tiers:{chest:1,lats:4},prs:['pr|2030-01-01|A|100']},
  now={v:1,level:4,xp:900,tiers:{chest:2,quad:0,lats:3},prs:['pr|2030-01-01|A|100','pr|'+T+'|B|120','nw|'+T+'|B|100','pr|2029-12-01|C|90']};
  var m=gameMoments(prev,now,T),merged=gameSeenMerge(prev,now,'x');
  return {m:m,first:gameMoments(null,now,T),merged:{level:merged.level,tiers:merged.tiers,prs:merged.prs.length},
   txt:[momentText({kind:'rank',region:'chest',from:1,to:2},gameNow()),momentText({kind:'rank',region:'quad',from:null,to:0},gameNow()),momentText({kind:'level',from:3,to:4},gameNow())]}});
 t('bad',function(){var out=[];['{bad',J({v:2,level:3}),J([1,2])].forEach(function(raw){localStorage.setItem('dj-game-seen',raw);dismissGameToast();
  var m=announceMoments();out.push([m.length,validGameSeen(JSON.parse(localStorage.getItem('dj-game-seen'))),document.getElementById('gameToast').innerHTML===''])});
  return {out:out,corrupt:keysWithPrefix('dj-corrupt-dj-game-seen').length}});
 // the recap: its total and per-kind lines equal today's ledger
 t('recap',function(){renderRecap();var h=document.getElementById('recapSlot').innerHTML,G=gameNow(),ev=G.events.filter(function(e){return e.date===G.today});
  var tot=ev.reduce(function(s,e){return s+e.xp},0),lines=(h.match(/<b class="xpl-x">\\+([\\d,]+)<\\/b>/g)||[]).map(function(x){return Number(x.replace(/[^\\d]/g,''))});
  var by={};ev.forEach(function(e){by[e.kind]=(by[e.kind]||0)+e.xp});
  return {tot:tot,shown:Number((h.match(/<b>\\+([\\d,]+) XP<\\/b> today/)||[])[1].replace(/,/g,'')),lines:lines,sum:lines.reduce(function(a,b){return a+b},0),kinds:Object.keys(by).length,
   txt:h.replace(/<[^>]*>/g,'|').replace(/\\|[\\s|]*/g,'|'),closed:(closeRecap(),document.getElementById('recapSlot').innerHTML)}});
 // the cards' animation classes follow what changed since the last render
 t('anim',function(){renderProgressCard();var a=document.getElementById('progressCard').innerHTML;
  var log=loadWorkoutLog();log.push({id:'w-anim',date:T,day:wd,exercise:R.name,weight:100,sets:1,reps:5,ld:R.ld,unit:'lb'});localStorage.setItem('dj-workout-log',J(log));
  renderProgressCard();var b=document.getElementById('progressCard').innerHTML;return {firstGrow:/xp-grow/.test(a),secondGrow:/xp-grow|lvl-up/.test(b)}});
 return R})()`;
// the history needs the lift's name, which the probe finds: one run finds it, the next seeds two earlier sessions of it
// (the PR baseline) and a weigh-in
const n=run(MOD,2026,9,26,{probe:probe(true),seed:[['dj-seeded','x']]});
if(n.fatal){ok(false,'threw '+n.fatal.split('\n')[0]);return}
const name=n.probe&&n.probe.name;
if(!name){ok(false,'no plain loaded exercise could be placed on today\'s tab');return}
const ld=n.probe.ld;
// eight earlier sessions of six sets (enough XP for a level above 1, so a level not yet seen can be staged)
const dates=['2026-09-28','2026-10-01','2026-10-05','2026-10-08','2026-10-12','2026-10-15','2026-10-19','2026-10-22'];
const hist=[];dates.forEach((d,i)=>{for(let k=0;k<6;k++)hist.push({id:'w-h'+i+'-'+k,date:d,day:['sun','mon','tue','wed','thu','fri','sat'][new Date(d+'T12:00:00').getDay()],exercise:name,weight:150,sets:1,reps:6,ld,unit:'lb'})});
const m=run(MOD,2026,9,26,{probe:probe(false),seed:[['dj-seeded','x'],['dj-bw-log',J([{d:'2026-10-01',w:150}])],['dj-workout-log',J(hist)]]});
if(m.fatal){ok(false,'threw '+m.fatal.split('\n')[0]);return}
const R=m.probe;
const s0=(()=>{try{return JSON.parse(R.seen0)}catch(e){return null}})();
ok(s0&&s0.v===1&&Number.isInteger(s0.level)&&Array.isArray(s0.prs)&&R.toast0==='','first run: boot seeds dj-game-seen silently (no toast) ('+String(R.seen0).slice(0,120)+')');
ok(/Your history so far: Level \d+/.test(R.card0),'first run: the Progress card says "Your history so far: Level N" once');
const P=R.pr||{};
ok(P.prLines===1&&/PR · [^<]+ 200lb×6 · \+\d+ XP/.test(P.toast||''),'a PR set logged on the card: one PR moment in the toast, in words with its XP ('+J(P.toast||P).slice(0,220)+')');
ok(P.nw===true,'the same set is a new weight (heavier than every earlier set at 5+ reps): its moment is in the same toast');
ok(P.badge===true,'the set carries the word-badge "PR" on its line');
ok(Array.isArray(R.replay)&&R.replay[0]===0&&R.replay[1]==='','replaying the same state gives no moment and no toast ('+J(R.replay)+')');
const D=R.del||{};
ok(D.noBadge===true,'deleting the PR set removes the badge');
ok(D.again===''&&D.newId===true,'logging the same set again (a new id) does not fire a second time ('+J(D).slice(0,200)+')');
ok(D.badgeBack===true,'… and the badge is back on the new set (the badge reads the live PR list)');
const L=R.levelUp||{};
ok(L.lvl>1&&new RegExp('Level '+L.lvl+' reached').test(L.toast||'')&&L.stored===L.lvl,'a level not yet seen: "Level N reached" in the toast, and the stored mark moves up ('+J(L).slice(0,200)+')');
const U=R.pure||{};
const kinds=(U.m||[]).map(x=>x.kind+(x.region?':'+x.region+':'+x.from+'>'+x.to:x.from!=null&&x.kind==='level'?':'+x.from+'>'+x.to:''));
ok(J(kinds)===J(['pr','newWeight','level:3>4','rank:chest:1>2','rank:quad:null>0']),'gameMoments: today\'s new records, a level up, rank ups (a first rank included); a tier lower than seen and an older new record are not moments ('+J(kinds)+')');
ok(Array.isArray(U.first)&&U.first.length===0,'gameMoments with no previous state (first run) → no moments');
ok(U.merged&&U.merged.level===4&&J(U.merged.tiers)===J({chest:2,lats:4,quad:0})&&U.merged.prs===4,'the stored state keeps high-water marks: Lats stays at its seen tier after a lower one; the record keys merge ('+J(U.merged)+')');
ok(Array.isArray(U.txt)&&/Rank up · Chest: \w+ \(was \w+\)/.test(U.txt[0])&&/Rank up · Quads: \w+ \(first rank\)/.test(U.txt[1])&&U.txt[2]==='Level 4 reached','moments in words ('+J(U.txt)+')');
const B=R.bad||{};
ok(B.out&&B.out.every(x=>x[0]===0&&x[1]===true&&x[2]===true)&&B.corrupt===0,'an unreadable or wrong-shaped dj-game-seen starts fresh: no moments, rewritten valid, never quarantined ('+J(B)+')');
const C=R.recap||{};
ok(C.tot>0&&C.shown===C.tot&&C.sum===C.tot&&C.lines.length===C.kinds,'the recap: "+N XP today" and its per-kind lines equal today\'s ledger ('+J({tot:C.tot,shown:C.shown,sum:C.sum,lines:C.lines})+')');
ok(/\|Workout recap\|/.test(C.txt||'')&&/\|PR · /.test(C.txt||'')&&/\|Level \d+\|/.test(C.txt||'')&&/This week: \d+ of \d+ training days?/.test(C.txt||'')&&C.closed==='','the recap names its PRs, the level bar and this week\'s training days, and closes ('+J(C.txt||'').slice(0,300)+')');
const A=R.anim||{};
ok(A.secondGrow===true,'the XP bar grows from the value shown last when the XP changes between renders ('+J(A)+')');
// every animation is gated by the motion preference; the keyframes exist
const css=fs.readFileSync(path.join(DIR,'styles.css'),'utf8');
const mq=(css.match(/@media \(prefers-reduced-motion:no-preference\)\{[\s\S]*?\n\}/g)||[]).join('\n');
const anims=[...css.matchAll(/animation:\s*([a-z]+)/g)].map(x=>x[1]);
const outside=css.replace(/@media \(prefers-reduced-motion:no-preference\)\{[\s\S]*?\n\}/g,'').replace(/@media \(prefers-reduced-motion:no-preference\)\{[^\n]*\}\}/g,'');
const mine=['xpgrow','lvlring','lvlpop','rkfade','rkstamp','gtin'];
ok(mine.every(k=>new RegExp('animation:'+k+'\\b').test(mq)&&new RegExp('@keyframes '+k+'\\{').test(css)),'the six game animations are declared inside prefers-reduced-motion:no-preference, each with its keyframes');
ok(!mine.some(k=>new RegExp('animation:'+k+'\\b').test(outside)),'none of them runs outside the motion preference (Reduce Motion → no animation, same words)');
};

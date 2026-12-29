/* Public harness section — v199: the Records section on Home (a fourth collapsed section, P41). Checked: the Records
   ladder matches the PR list (each lift's PR count and best e1RM) and is ordered by last trained; a lift's row stays
   open across re-renders (HIST_OPEN.records); the Weeks board sums XP per Mon–Sun week, ranks this week with ties
   sharing a place, never reaches before the first week, and with fewer than two weeks says "not enough history"
   instead of a rank; the Share card's words; with no canvas it says so; the section summary; the config rule. The
   image itself and the share sheet are checked on the phone. */
module.exports=({run,ok,MOD})=>{
console.log('\n=== P84. Records ladder, Weeks board, Share card (v199) ===');
const J=JSON.stringify;
const UX=[{n:'V199 A',ld:'bar',region:'chest',at:'2030-01-01T00:00:00Z'},{n:'V199 B',ld:'bar',region:'quad',at:'2030-01-01T00:00:00Z'}];
const probe=`(function(){var R={},J=JSON.stringify,t=function(k,f){try{R[k]=f()}catch(e){R[k]='threw: '+String(e&&e.stack||e).split('\\n').slice(0,2).join(' | ')}};
 var id=0,S=function(d,n,w,r){return {id:'r'+(++id),date:d,day:wdKeyOf(d),exercise:'V199 '+n,weight:w,sets:1,reps:r,ld:'bar',unit:'lb'}};
 var log=[S('2030-02-04','A',100,5),S('2030-02-06','A',100,5),S('2030-02-11','A',110,5),S('2030-02-13','A',120,5),S('2030-02-18','A',115,5),
  S('2030-02-05','B',200,5),S('2030-02-07','B',200,5),S('2030-02-12','B',210,5),S('2030-02-20','B',205,6)];
 var src={log:log,bw:[],cardio:[]};
 t('rec',function(){var G=gameCompute(src,'2030-03-06');return {rec:G.records.map(function(r){return [r.exercise,Math.round(r.e1rm*10)/10,r.weight+'x'+r.reps,r.date,r.prs,r.last]}),
  prs:G.prs.map(function(p){return [p.exercise,Math.round(p.e1rm*10)/10]})}});
 t('board',function(){var ev=function(d,x){return {date:d,kind:'set',xp:x}};var B=weeksBoard([ev('2030-02-04',100),ev('2030-02-12',300),ev('2030-02-13',50),ev('2030-02-18',100),ev('2030-03-04',100)],'2030-03-06');
  return {weeks:B.weeks.map(function(w){return w.wk+':'+w.xp+(w.cur?'*':'')}),place:B.place,of:B.of,tied:B.tied,enough:B.enough}});
 t('board1',function(){var B=weeksBoard([{date:'2030-03-04',kind:'set',xp:40}],'2030-03-06');return {enough:B.enough,place:B.place,of:B.of}});
 t('cap',function(){var ev=[];for(var i=0;i<30;i++)ev.push({date:addDaysKey('2029-08-06',7*i),kind:'set',xp:10+i});ev.push({date:'2030-03-05',kind:'set',xp:1000});var B=weeksBoard(ev,'2030-03-06');return [B.of,GAME.board.weeks,B.place]});
 localStorage.setItem('dj-workout-log',J(log));
 t('ui',function(){renderRecords();renderWeeksBoard();var h=document.getElementById('recordsCard').innerHTML;
  histToggled('records',{dataset:{d:'V199 B'},open:true});renderRecords();var h2=document.getElementById('recordsCard').innerHTML;
  return {closed:!/<details class="rl" open data-d="V199 B"/.test(h),open:/<details class="rl" open data-d="V199 B"/.test(h2),aClosed:!/<details class="rl" open data-d="V199 A"/.test(h2),
   txt:h2.replace(/<[^>]*>/g,'|').replace(/\\|+/g,'|'),sum:document.getElementById('recordsSummary').textContent,
   wb:document.getElementById('weeksBoard').innerHTML.replace(/<[^>]*>/g,'|').replace(/\\|+/g,'|')}});
 t('share',function(){var G=gameNow();var L=shareCardLines(G);shareCard();return {L:L,msg:document.getElementById('shareMsg').textContent}});
 return R})()`;
const n=run(MOD,2030,2,6,{probe,seed:[['dj-seeded','x'],['dj-user-exercises',J(UX)]]});
if(n.fatal){ok(false,'threw '+n.fatal.split('\n')[0]);return}
const R=n.probe,rec=(R.rec||{}).rec||[],prs=(R.rec||{}).prs||[];
ok(rec.length===2&&rec[0][0]==='V199 B'&&rec[1][0]==='V199 A','the ladder lists each lift with an e1RM, the lift trained last first ('+J(rec)+')');
ok(rec.every(r=>r[4]===prs.filter(p=>p[0]===r[0]).length),'each lift\'s PR count equals its entries in the PR list ('+J(prs)+')');
ok(rec.every(r=>prs.filter(p=>p[0]===r[0]).every(p=>p[1]<=r[1])),'each lift\'s best e1RM is at least every PR it set');
const A=rec.find(r=>r[0]==='V199 A')||[],B=rec.find(r=>r[0]==='V199 B')||[];
ok(A[2]==='120x5'&&A[3]==='2030-02-13'&&A[5]==='2030-02-18'&&B[2]==='205x6'&&B[3]==='2030-02-20','the best is the set it came from (a lighter later set never replaces it; 205×6 beats 210×5 on e1RM); last trained is the latest date');
const Bd=R.board||{};
ok(J(Bd.weeks)===J(['2030-03-04:100*','2030-02-25:0','2030-02-18:100','2030-02-11:350','2030-02-04:100'])&&Bd.of===5,'the board: XP per Mon–Sun week, this week first, back to the first week with an event, empty weeks shown as 0 ('+J(Bd.weeks)+')');
ok(Bd.place===2&&Bd.tied===true&&Bd.enough===true,'this week\'s place: ties share it (100 = 100 = 100 → tied 2nd of 5) ('+J(Bd)+')');
ok(J(R.board1)===J({enough:false,place:null,of:1}),'one week of history → no place ('+J(R.board1)+')');
ok(Array.isArray(R.cap)&&R.cap[0]===R.cap[1]&&R.cap[2]===1,'the board holds GAME.board.weeks weeks; the best of them is 1st ('+J(R.cap)+')');
const U=R.ui||{};
ok(U.closed===true&&U.open===true&&U.aClosed===true,'a lift\'s row stays open across a re-render (HIST_OPEN.records), the others stay closed');
ok(/\|Records ladder\|/.test(U.txt||'')&&/\|V199 B\|est\. 1RM [\d.]+ lb · 205lb×6 on [^|]+ · \d+ PRs?\|/.test(U.txt||'')&&/Last trained/.test(U.txt||''),'a ladder row in words: est. 1RM, the set, the date, the PR count; inside, its PRs and last trained ('+J(U.txt||'').slice(0,260)+')');
ok(U.sum==='2 lifts · '+prs.length+' PR'+(prs.length==1?'':'s'),'the section summary: "'+U.sum+'"');
ok(/\|Weeks board\|This week: \|\+\d+ XP\| — /.test(U.wb||'')&&/· this week\|/.test(U.wb||''),'the board in words, this week marked "this week" ('+J(U.wb||'').slice(0,200)+')');
const Sh=R.share||{},L=Sh.L||{};
ok(/^Level \d+$/.test(L.level)&&/ XP · /.test(L.xp)&&/-week streak/.test(L.streak)&&/PRs?$/.test(L.prs)&&Array.isArray(L.ranks)&&L.ranks.every(r=>r.label&&r.name&&Number.isInteger(r.tier)),'the Share card\'s words: level, XP, streak, PRs, each ranked region with its tier name ('+J(L).slice(0,200)+')');
ok(Sh.msg==='This browser cannot draw the card.','with no canvas, the Share button says so in words instead of failing silently ("'+Sh.msg+'")');
const cfg=run(MOD,2030,2,6,{probe:'1',patch:s=>s.replace('board:{weeks:12}','board:{weeks:1}')});
ok(/GAME\.board\.weeks must be a whole number >= 2/.test(cfg.fatal||cfg.errors.join('\n')),'GAME.board.weeks below 2 → a CONFIG ERROR');
};

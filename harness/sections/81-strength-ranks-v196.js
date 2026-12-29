/* Public harness section — v196: strength ranks and the rank body map. A region's score is its best all-time e1RM ÷
   the bodyweight at the time ÷ its lift's class `top`; the tier is the highest GAME.rank.tierFracs step reached (so
   each class's thresholds are top × tierFracs). Checked: the thresholds; per hand ×2 and hands:1; a bodyweight class
   reads bwAt plus the signed load (assisted is lower); no weigh-in → unranked; a region with no classed lift is null
   and drawn in the neutral shade; the "via" fallback through a lift that also works the region; a lighter later set
   never lowers a rank; a hold on the driving lift shows the hold and no next-tier number; the next tier's weight;
   sanityCheck on STD_BY_NAME and a custom exercise's `std`; the day map's markup unchanged by the bodySVG change; the
   card in words; the config rules; the inbox sets a custom exercise's `std`.
   The section's lifts are custom exercises (each names its region and class), so it reads the same on the demo and
   on the owner's program. */
module.exports=({run,ok,MOD})=>{
console.log('\n=== P81. Strength ranks and the rank body map (v196) ===');
const J=JSON.stringify;
const UX=[{n:'V196 Press',ld:'bar',region:'chest',std:'benchBar',at:'2030-01-01T00:00:00Z'},{n:'V196 Fly',ld:'stack',region:'chest',std:'fly',at:'2030-01-01T00:00:00Z'},
 {n:'V196 DB',ld:'db',region:'deltF',std:'pressDb',at:'2030-01-01T00:00:00Z'},{n:'V196 Row1',ld:'db',region:'upback',std:'rowDb',at:'2030-01-01T00:00:00Z'},
 {n:'V196 Pull',ld:'bw',region:'lats',std:'pullupBw',at:'2030-01-01T00:00:00Z'},{n:'V196 Ext',ld:'bw',region:'lowback',regions:['glute'],std:'backExtBw',at:'2030-01-01T00:00:00Z'},
 {n:'V196 Plain',ld:'stack',region:'calf',at:'2030-01-01T00:00:00Z'}];
const seed=[['dj-seeded','x'],['dj-user-exercises',J(UX)]];
const holdPatch=s=>s.replace(/const TARGETS=\{/,'const TARGETS={"V196 Press":{hold:"test hold"},');
const probe=`(function(){var R={},J=JSON.stringify,t=function(k,f){try{R[k]=f()}catch(e){R[k]='threw: '+String(e&&e.stack||e).split('\\n').slice(0,2).join(' | ')}};
 R.F=GAME.rank.tierFracs.slice();R.T=RANK_TIERS.map(function(x){return x.name});R.C=JSON.parse(J(STRENGTH_CLASSES));R.RR=REP_RANGE.slice();
 var id=0,S=function(d,ex,w,r){return {id:'r'+(++id),date:d,day:wdKeyOf(d),exercise:ex,weight:w,sets:1,reps:r,ld:userEx(ex).ld,unit:'lb'}};
 var BW=[{d:'2030-01-01',w:100}],rk=function(log,bw,today){return regionRanks({log:log,bw:bw||BW,cardio:[]},today||'2030-03-10')};
 // the thresholds: e1RM ÷ bw = top × F[i] reached at 6 reps (×1.2) by load = top·F[i]·100/1.2
 t('thr',function(){return GAME.rank.tierFracs.map(function(f,i){var L=STRENGTH_CLASSES.benchBar.top*f*100/1.2;
  var at=rk([S('2030-03-01','V196 Press',L+0.01,6)]).chest,below=i?rk([S('2030-03-01','V196 Press',L-0.5,6)]).chest:null;return [at.tier,below?below.tier:null]})});
 t('hands',function(){var r=rk([S('2030-03-01','V196 DB',40,6),S('2030-03-01','V196 Row1',40,6)]);return [Math.round(r.deltF.score*1000)/1000,Math.round(r.deltF.frac*1000)/1000,Math.round(r.upback.score*1000)/1000]});
 t('bwLift',function(){var bw=[{d:'2030-01-01',w:150}];var a=rk([S('2030-03-01','V196 Pull',null,6)],bw).lats,b=rk([S('2030-03-01','V196 Pull',-30,6)],bw).lats,c=rk([S('2030-03-01','V196 Pull',30,6)],bw).lats;
  return [Math.round(a.score*1000)/1000,Math.round(b.score*1000)/1000,Math.round(c.score*1000)/1000]});
 t('bwAtSet',function(){var bw=[{d:'2030-01-01',w:100},{d:'2030-03-05',w:200}];var r=rk([S('2030-03-01','V196 Press',100,6)],bw);return [r.chest.driving.bw,Math.round(r.chest.score*100)/100]});
 t('noBw',function(){var r=rk([S('2030-03-01','V196 Pull',null,6),S('2030-03-01','V196 Press',100,6)],[]);return [r.lats,r.chest]});
 t('none',function(){var r=rk([S('2030-03-01','V196 Press',100,6),S('2030-03-01','V196 Plain',100,6)]);return [r.hipfx,r.calf,bodyRankHtml(r)]});
 t('via',function(){var r=rk([S('2030-03-01','V196 Ext',20,10)]);return [r.lowback&&r.lowback.via,r.glute&&r.glute.via,r.glute&&r.glute.driving.exercise]});
 t('keep',function(){var a=rk([S('2030-03-01','V196 Press',150,6)]).chest,b=rk([S('2030-03-01','V196 Press',150,6),S('2030-03-08','V196 Press',100,6)]).chest;return [a.tier,b.tier,b.driving.date,b.last]});
 t('next',function(){var r=rk([S('2030-03-01','V196 Press',80,6)]).chest;return {tier:r.tier,next:r.next,inc:incFor('V196 Press')}});
 t('top',function(){var r=rk([S('2030-03-01','V196 Press',300,6)]).chest;return [r.tier,r.next]});
 t('cls',function(){return [gameClassFor('V196 Row1'),gameClassFor('V196 Plain'),Object.keys(PROGRAM_STDS).length>=0]});
 t('uxStd',function(){return [validUserExercise({n:'V196 Z',ld:'bar',region:'chest',std:'nope'}),validUserExercise({n:'V196 Z',ld:'hold',region:'abs',std:'benchBar'}),
  validUserExercise({n:'V196 Z',ld:'box',region:'quad',std:'squatBar'}),validUserExercise({n:'V196 Z',ld:'bar',region:'chest',std:'benchBar'})]});
 // the day map: bodySVG(view, clsFor) gives the same markup the v195 bodySVG(view, hot, also) did
 var oldSVG=function(view,hot,also){also=also||[];var r='';Object.keys(RG).forEach(function(k){var v=RG[k];if(v[0]!=view)return;var h=hot.indexOf(k)>=0?' hot':also.indexOf(k)>=0?' sec':'';
  if(v[1]=='e')r+='<ellipse class="rg'+h+'" cx="'+v[2]+'" cy="'+v[3]+'" rx="'+v[4]+'" ry="'+v[5]+'"/>';
  else r+='<ellipse class="rg'+h+'" cx="'+v[2]+'" cy="'+v[3]+'" rx="'+v[4]+'" ry="'+v[5]+'"/><ellipse class="rg'+h+'" cx="'+v[6]+'" cy="'+v[7]+'" rx="'+v[8]+'" ry="'+v[9]+'"/>'});
  return r};
 t('daymap',function(){var cases=[[[],[]],[['chest','quad'],[]],[['lats','glute'],['ham','tri']],[Object.keys(RG),[]]];
  return cases.every(function(c){var h=bodyMapHtml(c[0],c[1]),o=[0,1].map(function(v){return oldSVG(v,c[0],c[1].filter(function(k){return c[0].indexOf(k)<0}))});
   return h.indexOf(o[0])>=0&&h.indexOf(o[1])>=0&&(h.match(/<svg/g)||[]).length===2})});
 // the card
 t('card',function(){localStorage.setItem('dj-workout-log',J([S('2030-03-01','V196 Press',100,6),S('2030-03-02','V196 Pull',-20,6)]));localStorage.setItem('dj-bw-log',J(BW));
  renderRanksCard();var h=document.getElementById('ranksCard').innerHTML;return {h:h,txt:h.replace(/<[^>]*>/g,'|').replace(/\\|+/g,'|')}});
 // the inbox sets a custom exercise's std; an edit that names none keeps it; null clears it
 t('inbox',function(){applySharedEntries([{id:'eu-1',type:'exercise-update',date:'2030-03-10',target:'V196 Plain',std:'calfRaise'}]);var a=userEx('V196 Plain').std;
  var why=updateUserExercise('V196 Plain',{ld:'stack',region:'calf',rx:'3x8'});var b=userEx('V196 Plain').std;
  applySharedEntries([{id:'eu-2',type:'exercise-update',date:'2030-03-10',target:'V196 Plain',std:null}]);var c=userEx('V196 Plain').std;
  applySharedEntries([{id:'eu-3',type:'exercise-update',date:'2030-03-10',target:'V196 Plain',std:'nope'}]);
  return [a,why,b,c===undefined,userEx('V196 Plain').std===undefined]});
 return R})()`;
const n=run(MOD,2030,2,10,{probe,seed});
if(n.fatal){ok(false,'threw '+n.fatal.split('\n')[0]);return}
const R=n.probe,F=R.F,T=R.T,C=R.C;
ok(!n.errors.some(e=>/CONFIG ERROR/.test(e)),'the rank config and the section\'s custom lifts load without a config error'+(n.errors.length?' — '+n.errors.slice(0,2).join(' | '):''));
ok(T.length===F.length&&T.join()==='Raw,Ore,Cast,Wrought,Tempered,Forged,Masterwork','seven tiers, one name per threshold ('+T.join(', ')+')');
ok(Array.isArray(R.thr)&&R.thr.every((x,i)=>x[0]===i&&(i===0||x[1]===i-1)),'tier i is reached exactly at e1RM ÷ bw = top × tierFracs[i], and 0.5 lb under it is tier i−1 ('+J(R.thr)+')');
ok(J(R.hands)===J([0.96,0.768,0.48]),'per hand ×2 (40/hand × 6 = 96 ÷ 100 → '+C.pressDb.top+' top → 0.768); a class with hands:1 counts one dumbbell (0.48) ('+J(R.hands)+')');
ok(J(R.bwLift)===J([1.2,0.96,1.44]),'a bodyweight class: bwAt + the signed load — bodyweight 1.2, assisted −30 lower (0.96), +30 higher (1.44) ('+J(R.bwLift)+')');
ok(J(R.bwAtSet)===J([100,1.2]),'the ratio is against the weigh-in at the time of the set, not today\'s ('+J(R.bwAtSet)+')');
ok(J(R.noBw)===J([null,null]),'no weigh-in at all → unranked, never guessed ('+J(R.noBw)+')');
ok(Array.isArray(R.none)&&R.none[0]===null&&R.none[1]===null,'a region with no classed lift logged is null (an unclassed lift there does not rank it)');
ok(Array.isArray(R.none)&&/aria-label="Strength ranks: Chest: \w+, [^"]*Hip flexors: Unranked/.test(R.none[2])&&/class="rg rku"/.test(R.none[2])&&/class="rg rk\d"/.test(R.none[2]),'the figure draws an unranked region in the neutral shade (rku) and names every region\'s tier in its label');
ok(J(R.via)===J([null,'V196 Ext','V196 Ext']),'a region with no classed primary lift is ranked "via" a lift that also works it ('+J(R.via)+')');
ok(Array.isArray(R.keep)&&R.keep[0]===R.keep[1]&&R.keep[2]==='2030-03-01'&&R.keep[3]==='2030-03-08','a lighter later set never lowers a rank (the driving set stays the best one); last trained moves on ('+J(R.keep)+')');
const nx=R.next||{},want=nx.tier!=null?Math.ceil(F[nx.tier+1]*C.benchBar.top*100/(1+R.RR[0]/30)/nx.inc-1e-9)*nx.inc:null;
ok(nx.next&&nx.next.reps===R.RR[0]&&nx.next.weight===want&&nx.next.tier===nx.tier+1,'next tier: the weight × REP_RANGE[0] reps that reaches it at today\'s bodyweight, rounded up to the lift\'s step ('+J(nx)+', want '+want+')');
ok(Array.isArray(R.top)&&R.top[0]===F.length-1&&R.top[1]===null,'the top tier has no next ('+J(R.top)+')');
ok(Array.isArray(R.cls)&&R.cls[0]&&R.cls[0].key==='rowDb'&&R.cls[0].hands===1&&R.cls[1]===null,'a custom exercise\'s std names its class; none → not ranked ('+J(R.cls)+')');
ok(Array.isArray(R.uxStd)&&/"nope" is not a strength class/.test(R.uxStd[0])&&/timed hold has no strength class/.test(R.uxStd[1])&&/logged in inches has no strength class/.test(R.uxStd[2])&&R.uxStd[3]===null,'validUserExercise refuses an unknown class, a timed hold and a height; a good std passes ('+J(R.uxStd)+')');
ok(R.daymap===true,'the day map\'s markup is unchanged by bodySVG(view, clsFor) (four main / also cases against the v195 code)');
const cd=R.card||{};
ok(/\|Strength ranks\|/.test(cd.txt||'')&&/How ranks work: [^|]*not population data/.test(cd.txt||'')&&/\|Chest\|\w+\|V196 Press 100lb×6 on [^|]* at 100 lb\|Next: \w+ at \d+lb×5\|/.test(cd.txt||''),'the card: the title, how ranks work (not population data), a row with the region, its tier in words, the driving set and the next tier ('+J(cd.txt||'').slice(0,300)+')');
ok(/\|Lats\|\w+\|V196 Pull 20lb asst×6/.test(cd.txt||'')&&/Unranked \(no ranked lift logged\): [^|]*Hip flexors/.test(cd.txt||''),'an assisted lift reads as assistance; the unranked regions are named');
ok(T.every(x=>(cd.txt||'').includes('|'+x+'|'))&&/\|Unranked\|/.test(cd.txt||''),'the legend lists every tier name and Unranked, in words');
ok(J(R.inbox)===J(['calfRaise',null,'calfRaise',true,true]),'the inbox sets a custom exercise\'s std; an edit that names none keeps it; null clears it; an unknown class is refused ('+J(R.inbox)+')');
// a hold on the driving lift: the hold, no next-tier number
const h=run(MOD,2030,2,10,{seed,patch:holdPatch,probe:`(function(){var r=regionRanks({log:[{id:'h1',date:'2030-03-01',day:'fri',exercise:'V196 Press',weight:100,sets:1,reps:6,ld:'bar',unit:'lb'}],bw:[{d:'2030-01-01',w:100}],cardio:[]},'2030-03-10').chest;
 localStorage.setItem('dj-workout-log',JSON.stringify([{id:'h1',date:'2030-03-01',day:'fri',exercise:'V196 Press',weight:100,sets:1,reps:6,ld:'bar',unit:'lb'}]));localStorage.setItem('dj-bw-log','[{"d":"2030-01-01","w":100}]');
 renderRanksCard();return {hold:r.hold,next:r.next,tier:r.tier,txt:document.getElementById('ranksCard').innerHTML.replace(/<[^>]*>/g,'|').replace(/\\|+/g,'|')}})()`});
ok(!h.fatal&&h.probe&&h.probe.hold==='test hold'&&h.probe.next===null&&/On hold: test hold — rank kept/.test(h.probe.txt)&&!/\|Chest\|[^|]*\|[^|]*\|Next:/.test(h.probe.txt),'a TARGETS hold on the driving lift: "On hold: <reason> — rank kept" and no next-tier number ('+J(h.probe||h.fatal).slice(0,200)+')');
// sanityCheck: STD_BY_NAME entries
const withStd=entries=>s=>{s=s.replace('const LD_BY_NAME={','const LD_BY_NAME={"V196 PBar":"bar","V196 PHold":"hold","V196 PBox":"box",');
 return /const STD_BY_NAME=\{/.test(s)?s.replace('const STD_BY_NAME={','const STD_BY_NAME={'+entries+','):s.replace('const LD_BY_NAME={','const STD_BY_NAME={'+entries+'};\nconst LD_BY_NAME={')};
const good=run(MOD,2030,2,10,{probe:'[gameClassFor("V196 PBar"),PROGRAM_STDS["V196 PBar"]]',patch:withStd('"V196 PBar":"squatBar"')});
ok(!good.fatal&&!good.errors.some(e=>/CONFIG ERROR/.test(e))&&good.probe[0]&&good.probe[0].key==='squatBar','a good STD_BY_NAME entry loads and names the lift\'s class ('+J(good.probe)+')');
const bad=run(MOD,2030,2,10,{probe:'1',patch:withStd('"V196 PBar":"nope","V196 PHold":"benchBar","V196 PBox":"squatBar","V196 Nope":"benchBar"')});
const E=bad.fatal||bad.errors.join('\n');
ok(/STD_BY_NAME "V196 PBar": "nope" is not a strength class/.test(E)&&/STD_BY_NAME "V196 PHold": a timed hold has no strength class/.test(E)&&/STD_BY_NAME "V196 PBox": a lift logged in inches has no strength class/.test(E)&&/STD_BY_NAME "V196 Nope" is not a program exercise/.test(E),'sanityCheck refuses an unknown class, a timed exercise, a height and a non-program name');
const old=run(MOD,2030,2,10,{probe:'JSON.stringify(PROGRAM_STDS)',patch:s=>s.replace('const STD_BY_NAME=','const STD_BY_NAME_RETIRED=')});
ok(!old.fatal&&old.probe==='{}'&&!old.errors.some(e=>/CONFIG ERROR|missing required/.test(e)),'a data file without STD_BY_NAME still runs (nothing ranked from the program)');
// the config rules
const cfg=run(MOD,2030,2,10,{probe:'1',patch:s=>s.replace("{k:'master',name:'Masterwork'}];","];").replace('benchDb:{top:1.6}','benchDb:{top:0}')});
const CE=cfg.fatal||cfg.errors.join('\n');
ok(/RANK_TIERS has 6 tiers but GAME\.rank\.tierFracs has 7/.test(CE)&&/STRENGTH_CLASSES\.benchDb\.top must be a ratio above 0/.test(CE),'RANK_TIERS and tierFracs must pair up; a class needs a top above 0 (CONFIG ERRORs)');
const asc=run(MOD,2030,2,10,{probe:'1',patch:s=>s.replace('tierFracs:[0,0.30,0.45,','tierFracs:[0,0.45,0.30,')});
ok(/GAME\.rank\.tierFracs must rise strictly from 0/.test(asc.fatal||asc.errors.join('\n')),'tierFracs out of order → a CONFIG ERROR');
};

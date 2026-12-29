/* Public harness section — v205: the form check's annotated replay on the card. A done check whose entry names its own
   replay (form-replay/<its id>.mp4) shows "▶ Watch the replay", which opens it in the lightbox (playReel); the button
   is gone once the PC no longer keeps it (FORM_CHECK.keepDays after the check), and a check without a replay has none.
   An entry naming another job's replay, or a replay on an unreadable result, is rejected. Fictional data. */
module.exports=({run,ok,MOD})=>{
console.log('\n=== P90. Form check replay on the card (v205) ===');
const J=JSON.stringify;
const D='2026-12-29',ID='fc-20261229T150501-a1b2c3';
const rep=n=>({n,liftS:1.1,pauseS:0.3,lowerS:0.8,romDeg:64,torsoDeg:18,score:82});
const done=o=>Object.assign({id:ID,type:'form-check',date:D,exercise:'Barbell Row',state:'done',pattern:'row',side:'left',held:false,
 reps:[rep(1),rep(2)],partials:0,cut:0,score:82,cue:'Lower slower: 0.8 s down, aim for 1.5 s',cueKey:'eccMinS',fade:{romPct:-2,liftPct:5},
 frames:{total:100,used:100,noBody:0,hidden:0,drift:0},video:'form-replay/'+ID+'.mp4'},o||{});
const probe=`(function(){var R={},t=function(k,f){try{R[k]=f()}catch(e){R[k]='threw: '+String(e&&e.message||e)}};
 var now=new Date().toISOString(),old=new Date(Date.now()-(FORM_CHECK.keepDays*864e5+60000)).toISOString();
 t('fresh',function(){return formCheckBody(Object.assign(${J(done())},{at:now}))});
 t('old',function(){return formCheckBody(Object.assign(${J(done())},{at:old}))});
 t('none',function(){var x=${J(done())};delete x.video;x.at=now;return formCheckBody(x)});
 t('played',function(){var got=null,o=playReel;playReel=function(s){got=s};try{var h=formCheckBody(Object.assign(${J(done())},{at:now}));
  var m=/onclick="playReel\\('([^']*)'\\)"/.exec(h);if(m)(new Function(m[0].slice(9,-1)))();}finally{playReel=o}return got});
 t('rejOther',function(){return inboxFormCheck(Object.assign(${J(done({video:'form-replay/fc-20261229T150501-ffffff.mp4'}))},{at:now})).r});
 t('rejUnread',function(){return inboxFormCheck({id:'${ID}',type:'form-check',date:'${D}',exercise:'Barbell Row',state:'unreadable',why:'no reps found',video:'form-replay/${ID}.mp4',at:now}).r});
 t('applied',function(){return inboxFormCheck(Object.assign(${J(done())},{at:now})).r});
 t('url',function(){return formReplayUrl('${ID}')});
 return R})()`;
const n=run(MOD,2026,11,29,{probe});
if(n.fatal){ok(false,'threw '+n.fatal.split('\n')[0]);return}
const R=n.probe;
ok(/<button class="btn sec fcplay" onclick="playReel\('form-replay\/fc-20261229T150501-a1b2c3\.mp4'\)">▶ Watch the replay<\/button>/.test(R.fresh||''),'a fresh check with its replay shows "▶ Watch the replay" ('+String(R.fresh).slice(0,80)+')');
ok(R.played==='form-replay/'+ID+'.mp4','the button plays its own replay in the lightbox ('+J(R.played)+')');
ok(typeof R.old=='string'&&!/fcplay/.test(R.old)&&/3 reps|2 reps/.test(R.old.replace(/<[^>]*>/g,' ')),'past FORM_CHECK.keepDays the PC has deleted it: no button, the numbers stay');
ok(typeof R.none=='string'&&!/fcplay/.test(R.none),'a check without a replay (no ffmpeg, a failed render) has no button');
ok(R.rejOther==='rejected'&&R.rejUnread==='rejected','another job\'s replay, or a replay on an unreadable result, is rejected ('+J([R.rejOther,R.rejUnread])+')');
ok(R.applied==='applied','the entry with its own replay is stored');
ok(R.url==='form-replay/'+ID+'.mp4','the replay URL is form-replay/<id>.mp4, as serve.py serves it');
};

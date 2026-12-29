/* Public harness section — v204: the video form check, phone side. "Check my form" shows only on a card whose exercise
   the program maps to a pattern (FORM_BY_NAME) AND only when the PC runs the check (SERVER.form); every other card's
   markup is unchanged. The upload URL carries the exercise, the card's date and slot, the pattern, whether the lift is
   on hold, and PROFILE.heightCm when set. The PC's `form-check` inbox entry replaces the phone's pending record (same
   id), re-applies as a noop, a `pending` from the inbox is rejected, the list is capped at FORM_CHECK.listMax; done /
   unreadable / unavailable / pending / held all render, the PC's text is escaped, the rep count is compared with the
   logged sets, and a bad FORM_BY_NAME entry or height is a config error. Uses "Barbell Row", mapped in the demo and the
   owner's program alike. Fictional data. */
module.exports=({run,ok,MOD})=>{
console.log('\n=== P89. Video form check on the cards: button, upload, inbox, rendering (v204) ===');
const J=JSON.stringify;
const SRV=x=>x.replace(/const SERVER=(null|\{[^;]*\});/,'const SERVER={push:true,inbox:true,form:true};')
 .replace("const HAS_SERVER=!!SERVER&&location.protocol.startsWith('http');","const HAS_SERVER=!!SERVER;");
// the profile's height, set by the section (the owner's profile already has one: it is replaced, never doubled)
const HEIGHT=cm=>x=>x.replace(/\bheightCm:\d+(\.\d+)?,?/,'').replace(/const PROFILE=\{\n?\s*name:/,m=>m.replace('name:','heightCm:'+cm+',name:'));
const TALL=HEIGHT(168);
const D='2026-12-29',ID='fc-20261229T150501-a1b2c3';
const rep=(n,o)=>Object.assign({n,liftS:1.1,pauseS:0.3,lowerS:0.8,romDeg:64,torsoDeg:18,score:82},o||{});
const done=o=>Object.assign({id:ID,type:'form-check',date:D,exercise:'Barbell Row',slot:'main2',state:'done',at:'2026-12-29T20:06:00Z',
 pattern:'row',side:'left',held:false,reps:[rep(1),rep(2),rep(3,{lowerS:0.6,score:70})],partials:1,cut:1,score:78,
 cue:'Lower slower: 0.8 s down, aim for 1.5 s',cueKey:'eccMinS',fade:{romPct:-6,liftPct:20},
 frames:{total:300,used:280,noBody:5,hidden:15,drift:0},tookS:41.2},o||{});
const probe=`(function(){var R={},t=function(k,f){try{R[k]=f()}catch(e){R[k]='threw: '+String(e&&e.message||e)}};
 var dk=wdKeyOf(workoutDayKey()),card=cardId(dk,'main',2);
 t('btn',function(){return [formCheckBtnHtml('Barbell Row',card),formCheckBtnHtml('No Such Lift V204',card)]});
 t('res',function(){return [formCheckResultHtml('Barbell Row',card),formCheckResultHtml('No Such Lift V204',card)]});
 t('url',function(){return formUploadUrl(card,'Barbell Row','IMG 1.MOV')});
 t('want',function(){return {date:tabDate(dk),slot:'main2'}});
 t('pend',function(){return storeFormCheck({id:'${ID}',date:'${D}',exercise:'Barbell Row',slot:'main2',state:'pending',at:'2026-12-29T20:05:01Z'})
  &&[loadFormChecks().length,formCheckBody(loadFormChecks()[0]).replace(/<[^>]*>/g,' ').replace(/\\s+/g,' ')]});
 t('apply',function(){var e=${J(done())};return [inboxFormCheck(e),inboxFormCheck(JSON.parse(JSON.stringify(e)))].map(function(r){return r&&r.r})});
 t('stored',function(){var l=JSON.parse(localStorage.getItem(FORM_KEY));return [l.length,l[0].state,'type' in l[0]]});
 t('rejPending',function(){return inboxFormCheck({id:'fc-20261229T150502-a1b2c3',type:'form-check',date:'${D}',exercise:'Barbell Row',state:'pending'}).r});
 t('rejScore',function(){var e=${J(done({id:'fc-20261229T150503-a1b2c3',score:140}))};return inboxFormCheck(e).r});
 t('rejUnreadScore',function(){return inboxFormCheck({id:'fc-20261229T150504-a1b2c3',type:'form-check',date:'${D}',exercise:'Barbell Row',state:'unreadable',why:'no reps found',score:3}).r});
 t('log',function(){localStorage.setItem('dj-workout-log',JSON.stringify([{id:'w1',date:'${D}',exercise:'Barbell Row',weight:135,sets:1,reps:5,unit:'lb'},{id:'w2',date:'${D}',exercise:'Barbell Row',weight:135,sets:1,reps:4,unit:'lb'}]));
  return formRepsVsLog(loadFormChecks()[0])});
 t('body',function(){return formCheckBody(loadFormChecks()[0])});
 t('held',function(){return formCheckBody(${J(Object.assign(done({held:true,cue:null}),{cueKey:undefined}))}).replace(/<[^>]*>/g,' ')});
 t('esc',function(){return formCheckBody(${J(done({cue:'<img src=x onerror=alert(1)> lower slower'}))})});
 t('unread',function(){return formCheckBody({id:'${ID}',date:'${D}',exercise:'Barbell Row',state:'unreadable',why:'only 20 usable frames (need 45)'}).replace(/<[^>]*>/g,' ')});
 t('unavail',function(){return formCheckBody({id:'${ID}',date:'${D}',exercise:'Barbell Row',state:'unavailable',why:'form check unavailable: the pose engine is not installed on the PC'}).replace(/<[^>]*>/g,' ')});
 t('cap',function(){for(var i=0;i<FORM_CHECK.listMax+5;i++)storeFormCheck({id:'fc-20261201T0000'+String(i).padStart(2,'0')+'-aaaaaa',date:'2026-12-01',exercise:'Barbell Row',state:'unavailable',why:'form check unavailable: x'});
  var l=JSON.parse(localStorage.getItem(FORM_KEY));return [l.length,l[0].id]});
 t('err',function(){return [formUpError(503,{state:'form-off'}),formUpError(400,{state:'bad-form-fields',problems:['date must be a real YYYY-MM-DD']}),formUpError(200,{ok:true,saved:'x.mov'}),formUpError(0,null)]});
 t('handler',function(){return [INBOX_HANDLERS['form-check']===inboxFormCheck,INBOX_TOUCH.form]});
 return R})()`;
const off=run(MOD,2026,11,29,{probe});
if(off.fatal){ok(false,'threw '+off.fatal.split('\n')[0]);return}
ok(J(off.probe.btn)==='["",""]'&&J(off.probe.res)==='["",""]','no SERVER.form: no button and no result block on any card (markup unchanged) ('+J([off.probe.btn,off.probe.res]).slice(0,120)+')');
const n=run(MOD,2026,11,29,{probe,patch:x=>TALL(SRV(x))});
if(n.fatal){ok(false,'threw '+n.fatal.split('\n')[0]);return}
const R=n.probe,cfg=n.errors.filter(e=>/CONFIG ERROR/.test(e));
ok(!cfg.length,'the owner\'s height (168) and the form server feature load without a config error'+(cfg.length?' — '+cfg[0]:''));
ok(Array.isArray(R.btn)&&/Check my form/.test(R.btn[0])&&/type="file" accept="video\/\*"/.test(R.btn[0])&&R.btn[1]==='','"Check my form" (a video picker) only on a mapped exercise ('+J(R.btn).slice(0,140)+')');
ok(/<label class="btn sec fcbtn" for="fcin-/.test(R.btn[0])&&/role="status"/.test(R.btn[0]),'the button is a real label for the picker; the upload progress is a status line');
ok(Array.isArray(R.res)&&/^<div class="fcres" id="fcres-/.test(R.res[0])&&R.res[1]==='','an empty result block only where a check can happen ('+J(R.res)+')');
const W=R.want||{};
ok(R.url==='upload-video?name=IMG%201.MOV&ex=Barbell%20Row&date='+W.date+'&pattern=row&held=0&slot=main2&h=168','the upload carries exercise, card date, pattern, hold flag, slot and height ('+R.url+')');
ok(Array.isArray(R.pend)&&R.pend[0]===1&&/Form check/.test(R.pend[1])&&/waiting for the PC to check it/.test(R.pend[1]),'a pending record shows "waiting for the PC" ('+J(R.pend).slice(0,160)+')');
ok(J(R.apply)==='["applied","noop"]','the PC\'s entry replaces the pending record; the same entry again is a noop ('+J(R.apply)+')');
ok(J(R.stored)==='[1,"done",false]','one record (the pending one replaced by id), stored without its inbox type ('+J(R.stored)+')');
ok(R.rejPending==='rejected'&&R.rejScore==='rejected'&&R.rejUnreadScore==='rejected','rejected: a pending sent by the PC, a score of 140, a score on an unreadable video ('+J([R.rejPending,R.rejScore,R.rejUnreadScore])+')');
ok(R.log==='The video shows 4 reps — matches a logged set.','3 measured + 1 cut = 4 reps, compared with the sets logged that day ('+R.log+')');
const B=String(R.body||''),Bt=B.replace(/<[^>]*>/g,' ').replace(/\s+/g,' ');
ok(/3 reps · score 78\/100/.test(Bt)&&/Fix: Lower slower: 0\.8 s down, aim for 1\.5 s/.test(Bt),'done: reps, score and the one cue ('+Bt.slice(0,160)+')');
ok(/<th scope="col">Down s<\/th>/.test(B)&&(B.match(/<tr>/g)||[]).length===4&&!/Upper arm/.test(B)&&!/Travel cm/.test(B),'a table of the reps (Up / Pause / Down / Range / Torso / Score); no upper-arm or travel column when not measured');
ok(/1 more rep was partly out of view/.test(Bt)&&/1 partial rep/.test(Bt)&&/range −6%, lifting time \+20%/.test(Bt),'cut, partial and fade lines ('+Bt.slice(Bt.indexOf('partly')-20,Bt.indexOf('partly')+160)+')');
ok(/Tracked 280 of 300 frames \(20 left out: 15 with the .+ joints hidden, 5 with no body found\)/.test(Bt)&&/Checked in 41 s on the PC/.test(Bt),'what was left out, in words, and how long it took');
ok(/On hold — numbers only, no cue/.test(R.held||'')&&!/Fix:/.test(R.held||''),'a lift on hold gets numbers only, no cue');
ok(!/<img/.test(R.esc||'')&&/&lt;img/.test(R.esc||''),'the PC\'s text is escaped, never markup');
ok(/could not measure this video: only 20 usable frames/.test(R.unread||'')&&!/score/.test(R.unread||''),'unreadable says why, with the limits line and no score ('+String(R.unread).slice(0,120)+')');
ok(/Form check unavailable: the pose engine is not installed/.test(R.unavail||'')&&!/score/.test(R.unavail||''),'unavailable says why, never a score');
ok(Array.isArray(R.cap)&&R.cap[0]===50,'the list is capped at FORM_CHECK.listMax (50) ('+J(R.cap)+')');
ok(Array.isArray(R.err)&&/switched off/.test(R.err[0])&&/date must be a real/.test(R.err[1])&&/needs a restart/.test(R.err[2])&&/no connection/.test(R.err[3]),'an upload failure says what to do: off, refused fields, an old server, no connection');
ok(J(R.handler)==='[true,"touchedForm"]','the inbox handler and its re-render flag are wired ('+J(R.handler)+')');
// config: a mapping to an unknown pattern, and a height out of range, are config errors
const bad=run(MOD,2026,11,29,{probe:'1',patch:x=>HEIGHT(20)(x.replace('"Barbell Row":"row"','"Barbell Row":"squat"'))});
const be=bad.errors.filter(e=>/CONFIG ERROR/.test(e)).join(' | ');
ok(/FORM_BY_NAME "Barbell Row"/.test(be)&&/PROFILE\.heightCm must be a height in cm from 120 to 230/.test(be),'a bad FORM_BY_NAME pattern and a 20 cm height are config errors ('+be.slice(0,200)+')');
};

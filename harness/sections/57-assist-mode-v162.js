/* Public harness section — assist is a mode, not a typed minus (v162). Before v162 "− assist" put a "-" into a
   number input: a number input drops a lone "-" and the iOS decimal keypad has no minus key, so on the phone an
   assisted set was stored as ADDED load. Now the bodyweight row has a two-state control ("+ add load" / "− assist"),
   the box takes a magnitude (min 0) whose label and placeholder follow the mode, and addSet applies the sign. The drop
   form on a bodyweight set has the same control, starting at the parent's sign. Storage is unchanged (one signed
   number, negative = assist). Runs on whatever data is loaded: the first bodyweight (not timed) exercise it can put
   on today's tab. */
module.exports=async({run,ok,MOD})=>{
console.log('\n=== P57. Assist is a mode, not a typed minus (v162) ===');
const probe=`(function(){var R={};
 var wd=wdKeyOf(localDayKey());
 var place=function(name){var find=function(){var D=dayObj(wd);for(var s in D.secs){var l=D.secs[s]||[];for(var i=0;i<l.length;i++)if(l[i]&&l[i].n===name)return {sec:s,i:i}}return null};
  var f=find();if(!f){var S=GYM_SESSIONS.find(function(x){return Object.keys(x.secs).some(function(s){return (x.secs[s]||[]).some(function(e){return e&&e.n===name})})});if(!S)return null;setGymSession(S.id);f=find()}
  if(!f)return null;setDay(wd);setSec(f.sec);return wd+f.sec+f.i};
 var id=null;R.name=Object.keys(LD_BY_NAME).find(function(n){var c=ldCfg(n);if(!c||c.effort||!c.optionalLoad)return false;id=place(n);if(!id)setGymSession('');return !!id})||null;
 if(!R.name)return R;R.id=id;
 localStorage.setItem('dj-workout-log','[]');renderDay();
 R.content=document.getElementById('content').innerHTML;
 var w=function(){return document.getElementById('setw-'+id)},r=function(){return document.getElementById('setr-'+id)};
 var last=function(){return JSON.parse(JSON.stringify(loadWorkoutLog().slice(-1)[0]||null))};
 R.sl=[signedLoad('40','assist'),signedLoad('40','add'),signedLoad('','assist'),signedLoad('0','assist'),signedLoad('-40','add'),signedLoad('-','assist'),signedLoad('x','add')];
 // assist mode: type a magnitude, the stored weight is negative
 showLoad(id,1);R.assistPh=w().placeholder;R.assistLbl=document.getElementById('setwl-'+id).textContent;R.assistShown=w().style.display;
 R.assistOn=[document.getElementById('bwm-assist-'+id).classList.contains('on'),document.getElementById('bwm-add-'+id).classList.contains('on')];
 w().value='40';r().value='8';addSet(id);R.asst=last();R.list=setListHtml(id);R.modeKept=bwModeOf(id);
 // the mode survives a re-render (the card shows the box in assist mode)
 renderDay();R.rerender=document.getElementById('content').innerHTML;
 // added mode
 showLoad(id);R.addPh=w().placeholder;w().value='40';r().value='6';addSet(id);R.add=last();
 // empty box = plain bodyweight; a typed negative (a desktop keyboard) is refused, nothing logged
 w().value='';r().value='10';addSet(id);R.bw=last();
 var n0=loadWorkoutLog().length;w().value='-25';r().value='5';addSet(id);R.negRefused=loadWorkoutLog().length===n0;
 // a drop on the assisted set starts in assist mode and stores a negative
 openDrop(id,R.asst.id);R.dropForm=document.getElementById('setlist-'+id).innerHTML;
 document.getElementById('dw-'+R.asst.id).value='60';document.getElementById('dr-'+R.asst.id).value='5';addDrop(id,R.asst.id);
 R.dropA=JSON.parse(JSON.stringify(loadWorkoutLog().find(function(x){return x.id===R.asst.id}).drops));
 // a drop on the added set, switched to assist in the form, stores a negative too; the typed value survives the switch
 openDrop(id,R.add.id);document.getElementById('dw-'+R.add.id).value='20';dropMode(id,R.add.id,1);R.keptVal=document.getElementById('dw-'+R.add.id).value;
 document.getElementById('dr-'+R.add.id).value='4';addDrop(id,R.add.id);
 R.dropB=JSON.parse(JSON.stringify(loadWorkoutLog().find(function(x){return x.id===R.add.id}).drops));
 // a negative typed into the drop box is refused
 openDrop(id,R.add.id);document.getElementById('dw-'+R.add.id).value='-20';document.getElementById('dr-'+R.add.id).value='4';addDrop(id,R.add.id);
 R.dropNegErr=document.getElementById('dw-err-'+R.add.id).textContent;closeDrop(id,R.add.id);
 setGymSession('');
 return R})()`;
const n=run(MOD,2026,9,26,{probe});
if(n.fatal){ok(false,'threw '+n.fatal.split('\n')[0]);return}
const R=n.probe,J=JSON.stringify;
if(!R.name){ok(false,'no bodyweight exercise could be put on today\'s tab to test assist on');return}
const id=R.id;
ok(R.sl[0]===-40&&R.sl[1]===40&&R.sl[2]===null&&R.sl[3]===0&&R.sl.slice(4).every(x=>Number.isNaN(x)),
 'signedLoad: 40 assist → -40, 40 add → 40, empty → null, 0 → 0, a negative / "-" / text → NaN');
ok(new RegExp('<input id="setw-'+id+'" type="number" inputmode="decimal" min="0"').test(R.content),'the box is a magnitude (min 0) on '+R.name);
ok(R.content.indexOf('id="bwm-add-'+id+'" aria-pressed="false"')>=0&&R.content.indexOf('id="bwm-assist-'+id+'" aria-pressed="false"')>=0&&/role="group" aria-label="Bodyweight load"/.test(R.content),'the row has a two-state "+ add load" / "− assist" control (buttons, neither picked yet)');
ok(R.content.indexOf('negative = assist')<0,'nothing asks for a typed minus any more');
ok(R.assistPh==='assist (lb)'&&R.assistLbl==='Assist (lb)'&&R.assistShown===''&&J(R.assistOn)===J([true,false]),'"− assist": the box shows, its label and placeholder say assist, the button is marked');
ok(R.asst&&R.asst.weight===-40&&R.asst.reps===8,'assist on, type 40, + Set → stored weight -40: '+J(R.asst&&{weight:R.asst.weight,reps:R.asst.reps}));
ok(/40 lb assist × 8 reps/.test(R.list.replace(/<[^>]*>/g,'')),'the set row reads "40 lb assist × 8 reps"');
ok(R.modeKept==='assist'&&R.rerender.indexOf('placeholder="assist (lb)"')>=0&&!new RegExp('id="setw-'+id+'"[^>]*display:none').test(R.rerender)&&R.rerender.indexOf('id="bwm-assist-'+id+'" aria-pressed="true"')>=0,'the mode stays after a re-render (box shown in assist mode)');
ok(R.addPh==='added load (lb)'&&R.add&&R.add.weight===40,'"+ add load": type 40 → stored +40');
ok(R.bw&&R.bw.weight===null&&R.bw.reps===10,'an empty box logs plain bodyweight (weight null)');
ok(R.negRefused,'a typed negative is refused (the mode carries the sign), nothing logged');
ok(/Drop set — assist × reps/.test(R.dropForm)&&R.dropForm.indexOf('id="bwm-assist-'+R.asst.id+'" aria-pressed="true"')>=0,'the drop form on an assisted set starts in assist mode');
ok(J(R.dropA)===J([{weight:-60,reps:5}]),'a drop in assist mode stores a negative: '+J(R.dropA));
ok(R.keptVal==='20'&&J(R.dropB)===J([{weight:-20,reps:4}]),'switching the drop form to assist keeps the typed 20 and stores -20: '+J(R.dropB));
ok(/isn't a weight from 0 to/.test(R.dropNegErr),'a negative typed into the drop box is refused: "'+R.dropNegErr+'"');
};

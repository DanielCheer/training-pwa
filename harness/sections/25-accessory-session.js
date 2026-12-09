/* Public harness section — accessory sessions. A GYM_SESSIONS entry with `accessory:true` (a short add-on
   such as a core circuit) keeps its chip and can be picked like any session, but it is outside the
   rotation: nextSession() never suggests it, and a day it was picked on does not count as the last
   session trained. Runs on whatever data is loaded: the last session is flagged for the run, so the demo
   (which has no accessory session) exercises the rule too. Skips when today's epoch has no picker or
   fewer than three sessions. */
module.exports=({run,ok,MOD})=>{
console.log('\n=== P25. Accessory sessions stay out of the rotation ===');
const probe=`(function(){var R={};var ep=epochFor();R.has=!!ep.sessionPicker&&GYM_SESSIONS.length>=3;if(!R.has)return R;
 var today=localDayKey(),wd=wdKeyOf(today),p=today.split('-');
 var back=function(n){var d=new Date(+p[0],+p[1]-1,+p[2],12);d.setDate(d.getDate()-n);return fmtDayKey(d)};
 var acc=GYM_SESSIONS[GYM_SESSIONS.length-1],was=acc.accessory;acc.accessory=true;
 var rot=GYM_SESSIONS.filter(function(s){return !s.accessory}),z=rot[0];
 var after=function(id){var i=rot.findIndex(function(s){return s.id===id});for(var st=1;st<=rot.length;st++){var s=rot[(i+st)%rot.length];if((s.avoid||[]).indexOf(wd)<0)return s.id}return null};
 // every possible "last trained" session: the suggestion is never the accessory one
 R.never=rot.every(function(s){localStorage.setItem('dj-session-'+back(1),s.id);return nextSession()!==acc.id});
 // two days ago = a rotation session, yesterday = the accessory pick → the suggestion follows the rotation session
 localStorage.setItem('dj-session-'+back(2),z.id);localStorage.setItem('dj-session-'+back(1),acc.id);
 R.want=after(z.id);R.got=nextSession();R.accId=acc.id;
 // it is still a chip, and still pickable
 setDay(wd);var row=document.getElementById('sessRow').innerHTML;R.chip=row.indexOf('>'+acc.lbl+'<')>=0;R.chipNext=row.indexOf('>'+acc.lbl+' ·next<')>=0;
 setGymSession(acc.id);R.picked=dayObj(wd)._sess===acc.id&&dayObj(wd).focus===acc.focus;setGymSession('');
 localStorage.removeItem('dj-session-'+back(1));localStorage.removeItem('dj-session-'+back(2));
 if(was===undefined)delete acc.accessory;else acc.accessory=was;
 return R})()`;
const n=run(MOD,2026,9,26,{probe});
if(n.fatal){ok(false,'threw '+n.fatal.split('\n')[0]);return}
const R=n.probe;
if(!R.has){ok(true,'no session picker with three or more sessions today (nothing to check)');return}
ok(R.never,'an accessory session ("'+R.accId+'") is never the suggested next session');
ok(R.want&&R.got===R.want,'a day it was picked on is skipped when finding the last session trained (suggests "'+R.want+'" — got '+R.got+')');
ok(R.chip&&!R.chipNext,'it still has a chip, never marked ·next');
ok(R.picked,'picking it resolves today to that session');
};

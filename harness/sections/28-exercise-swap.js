/* Public harness section — exercise swap (v137). On today's tab each programmed exercise has a ⇄ button:
   the picker offers the program's exercises that hit the same body-map region (MUSCLE_GROUPS), then a search
   over all of them; exercises already in today's workout are disabled. A swap is stored per date and
   applied by dayObj only while the slot still holds what was swapped out. Sets, the target, the load type and
   history follow the swapped name; undo restores the card and keeps logged sets; the CSV lists swaps; the
   inbox accepts a `swap`. Runs on whatever data is loaded: the first card on today's tab with same-muscle
   options. */
module.exports=({run,ok,MOD})=>{
console.log('\n=== P28. Exercise swap ===');
const probe=`(function(){var R={};var T=localDayKey(),wd=wdKeyOf(T),Y=fmtDayKey(new Date(Date.now()-864e5));
 R.lib=exLibrary().size;
 // find a slot on today's tab with options (picking a session when the weekday has none)
 var found=null,tryDay=function(){var D=dayObj(wd);for(var s in D.secs){var l=D.secs[s]||[];for(var i=0;i<l.length;i++)if(l[i]&&exLibrary().has(l[i].n)&&swapOptions(l[i].n).length)return {sec:s,i:i,n:l[i].n}}return null};
 found=tryDay();if(!found)for(var g=0;g<GYM_SESSIONS.length&&!found;g++){setGymSession(GYM_SESSIONS[g].id);found=tryDay();if(!found)setGymSession('')}
 R.found=found;if(!found)return R;
 setDay(wd);setSec(found.sec);var id=wd+found.sec+found.i,slot=found.sec+found.i;
 var h=document.getElementById('content').innerHTML;
 R.btn=h.indexOf("toggleSwap('"+id+"')")>=0&&h.indexOf('aria-label="Swap ')>=0;
 // other tabs have no ⇄
 var other=DAYS.map(function(d){return d.k}).find(function(k){return k!==wd});setDay(other);R.noBtnElsewhere=['warm','power','main','core','prep'].every(function(s){setSec(s);return document.getElementById('content').innerHTML.indexOf('swapbtn')<0});
 setDay(wd);setSec(found.sec);
 // options: same primary region, not itself, every one in the library
 R.opts=swapOptions(found.n);R.prim=primaryRegion(found.n);
 R.optsOk=R.opts.length>0&&R.opts.indexOf(found.n)<0&&R.opts.every(function(n){return exLibrary().has(n)&&regionsOf(n).indexOf(R.prim)>=0});
 // the picker: disabled for names already in today's workout
 toggleSwap(id);var pk=document.getElementById('swap-'+id).innerHTML;R.picker=pk.indexOf('Same muscles:')>=0&&pk.indexOf('Search all exercises')>=0;
 var taken=todaysNames(),firstTaken=R.opts.find(function(n){return taken.has(n)});
 R.takenDisabled=!firstTaken||pk.indexOf('in today\\'s workout')>=0;
 var to=R.opts.find(function(n){return !taken.has(n)});R.to=to;if(!to)return R;
 // log a set under the original first, then swap
 localStorage.setItem('dj-workout-log',JSON.stringify([{id:'w-pre',date:T,day:wd,exercise:found.n,weight:100,sets:1,reps:5,ld:ldOf(found.n)},
  {id:'w-y',date:Y,day:wdKeyOf(Y),exercise:to,weight:77,sets:1,reps:6,ld:ldOf(to),unit:'lb'}]));
 pickSwap(id,'same',_swapOpts[id].same.indexOf(to));
 R.stored=JSON.parse(localStorage.getItem('dj-swap-'+T)||'[]');
 var ex=dayObj(wd).secs[found.sec][found.i];R.nowName=ex.n;R.swapFor=ex._swapFor;R.exName=exName(id);
 renderContent();var h2=document.getElementById('content').innerHTML;
 R.card=h2.indexOf('swapped from '+escHtml(found.n))>=0&&h2.indexOf("undoSwap('"+id+"')")>=0;
 R.lastLine=lastLine(id);R.also=setListHtml(id).indexOf('also in this slot today: '+escHtml(found.n))>=0;
 // a set logged now carries the slot and what it replaced
 var w=document.getElementById('setw-'+id);if(w)w.value='50';document.getElementById('setr-'+id).value='8';
 if(!w&&ldCfg(to)&&ldCfg(to).plates&&loadModeFor(to)==='plates')tapPlate(id,PLATE_SIZES[PLATE_SIZES.length-1]);
 addSet(id);R.set=loadWorkoutLog().slice(-1)[0];
 R.csv=workoutCSVRows();
 // the slot no longer holding "from" (another day's session, a program edit) leaves the swap inert
 R.inert=(function(){var D={k:wd,secs:{}};D.secs[found.sec]=[{n:'Something Else',rx:['3×5']}];return applySwaps(D,T).secs[found.sec][0].n})();
 // undo: card back, sets kept
 undoSwap(id);R.afterUndo=exName(id);R.setsKept=loadWorkoutLog().length;R.swapKeyGone=localStorage.getItem('dj-swap-'+T)===null;
 // inbox swap
 applySharedEntries([{id:'c-sw1',type:'swap',date:T,slot:slot,from:found.n,to:to},{id:'c-sw2',type:'swap',date:T,slot:slot,from:found.n,to:'No Such Exercise'}]);
 R.inbox=exName(id);R.inboxBad=JSON.parse(localStorage.getItem('dj-swap-'+T)).length===1;
 setGymSession('');
 return R})()`;
const n=run(MOD,2026,9,26,{probe});
if(n.fatal){ok(false,'threw '+n.fatal.split('\n')[0]);return}
const R=n.probe;
ok(R.lib>5,'exLibrary() maps every programmed exercise by name ('+R.lib+')');
if(!R.found){ok(false,'no card on today\'s tab has same-muscle options');return}
ok(R.btn&&R.noBtnElsewhere,'⇄ shows on today\'s cards ('+R.found.n+') and on no other tab');
ok(R.optsOk,'same-muscle options all work the primary region "'+R.prim+'": '+R.opts.slice(0,5).join(', '));
ok(R.picker&&R.takenDisabled,'the picker lists the same-muscle options and a search; exercises already in today\'s workout are disabled');
if(!R.to){ok(false,'every option is already in today\'s workout');return}
ok(R.stored.length===1&&R.stored[0].slot===R.found.sec+R.found.i&&R.stored[0].from===R.found.n&&R.stored[0].to===R.to&&R.stored[0].at,'the swap is stored for today: '+JSON.stringify(R.stored[0]));
ok(R.nowName===R.to&&R.exName===R.to&&R.swapFor===R.found.n,'dayObj resolves the slot to '+R.to+' (swapped for '+R.swapFor+')');
ok(R.card,'the card says "swapped from '+R.found.n+' · ↩ undo"');
ok(/last: 77lb×6|last: 77\/hand×6|last: \+77lb×6|last: 77″×6/.test(R.lastLine),'the "last" line follows the new exercise ('+R.lastLine.replace(/<[^>]+>/g,'')+')');
ok(R.also,'the set logged before the swap shows as "also in this slot today"');
ok(R.set.exercise===R.to&&R.set.slot===R.found.sec+R.found.i&&R.set.swapFor===R.found.n,'a set logged after the swap is filed under '+R.to+', with slot + swapFor');
const si=R.csv.findIndex(r=>r[0]==='SWAPS:');
ok(si>0&&R.csv[si+2]&&R.csv[si+2][2]===R.found.n&&R.csv[si+2][3]===R.to,'the workout CSV carries a SWAPS: block');
ok(R.inert==='Something Else','a slot that no longer holds the swapped-out exercise is left alone');
ok(R.afterUndo===R.found.n&&R.setsKept===3&&R.swapKeyGone,'undo restores '+R.found.n+' and keeps both sets');
ok(R.inbox===R.to&&R.inboxBad,'an inbox `swap` applies; one naming an exercise outside the program is refused');
ok(n.errors.some(e=>/swap malformed or "No Such Exercise"/.test(e)),'the refused inbox swap fails loud');
const bad=run(MOD,2026,9,26,{patch:s=>s.replace(/const MUSCLE_GROUPS=\{/,'const MUSCLE_GROUPS={nowhere:["Chest"],')});
ok(!bad.fatal&&bad.errors.some(e=>/MUSCLE_GROUPS region "nowhere"/.test(e)),'sanityCheck fail-louds on a MUSCLE_GROUPS region that is not on the body map');
};

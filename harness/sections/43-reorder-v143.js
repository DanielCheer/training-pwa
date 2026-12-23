/* Public harness section — drag to reorder (v143). The order of a section's cards is display-only and kept in
   dj-order per session (or weekday) + epoch + section: card ids stay day + section + programmed index, so the
   checkmark, notes and sets stay with their exercise. A stored order is used only while it is a permutation and
   its signature (the programmed names; a swapped slot counts as what it replaced) still matches. The ▲/▼ path and
   the drag both go through moveCard. Runs on whatever data is loaded: the first section with 3+ exercise cards. */
module.exports=({run,ok,MOD})=>{
console.log('\n=== P43. Reorder exercises (v143) ===');
const probe=`(function(){var R={};var T=localDayKey(),wd=wdKeyOf(T);
 var ids=function(){return (document.getElementById('content').innerHTML.match(/id="ex-[a-z]+[0-9]+"/g)||[]).map(function(s){return s.slice(7,-1)})};
 var found=null,look=function(k){var D=dayObj(k);for(var s in D.secs){var sd=SECTIONS.find(function(x){return x.k==s});if(sd&&!sd.special&&!sd.chkOnly&&(D.secs[s]||[]).length>=3)return {day:k,sec:s,n:D.secs[s].length}}return null};
 found=look(wd);if(!found)for(var g=0;g<GYM_SESSIONS.length&&!found;g++){setGymSession(GYM_SESSIONS[g].id);found=look(wd);if(!found)setGymSession('')}
 R.found=found;if(!found)return R;
 setDay(found.day);setSec(found.sec);var D=dayObj(day),p=day+sec,list=D.secs[sec];R.names=list.map(function(e){return e.n});
 R.before=ids();R.bar=document.getElementById('reorderBar').innerHTML;
 // state that must follow the exercise: a checkmark, a logged set, a note
 done[p+'0']=true;localStorage.setItem('dj-workout-log',JSON.stringify([{id:'w-o',date:T,day:day,exercise:list[0].n,weight:100,sets:1,reps:6,ld:ldOf(list[0].n)}]));
 // ▲/▼ mode
 toggleReorder();R.modeHtml=document.getElementById('content').innerHTML;R.modeBar=document.getElementById('reorderBar').innerHTML;
 R.mv=moveCard(p+'0',1);R.stored=JSON.parse(localStorage.getItem('dj-order')||'{}');R.key=orderKey(D,sec);
 R.barCustom=document.getElementById('reorderBar').innerHTML;
 toggleReorder();R.after=ids();
 var h=document.getElementById('content').innerHTML,seg=h.slice(h.indexOf('id="ex-'+p+'0"'));seg=seg.slice(0,seg.indexOf('id="ex-',10)>0?seg.indexOf('id="ex-',10):seg.length);
 R.keeps=/aria-checked="true"/.test(seg)&&todaySets(p+'0').length===1&&exName(p+'0')===list[0].n;
 R.noop=moveCard(p+R.after[0].slice(p.length),-1);
 // a swap after the reorder stays in its slot and the order survives (sig counts the slot as what it replaced)
 var opts=swapOptions(list[1].n).filter(function(n){return !todaysNames().has(n)});R.swapTo=opts[0]||null;
 if(R.swapTo){_swapOpts[p+'1']={same:opts};pickSwap(p+'1','same',0);renderContent();R.afterSwap=ids();R.swapName=exName(p+'1');undoSwap(p+'1')}
 // another session/weekday key is untouched
 R.otherKey=orderKey(Object.assign({},D,{_sess:'some-other',sess:null}),sec);R.otherOrder=sectionOrder(Object.assign({},D,{_sess:'some-other'}),sec).join();
 // changed program (signature) -> inert
 var all=JSON.parse(localStorage.getItem('dj-order'));all[R.key].sig[0]='Renamed Lift';localStorage.setItem('dj-order',JSON.stringify(all));renderContent();R.inert=ids();
 // non-permutation -> ignored, console error
 all[R.key]={sig:orderSig(list),order:[0,0,1].concat(list.slice(3).map(function(_,i){return i+3}))};localStorage.setItem('dj-order',JSON.stringify(all));renderContent();R.bad=ids();
 // Reset
 all[R.key]={sig:orderSig(list),order:[2,1,0].concat(list.slice(3).map(function(_,i){return i+3}))};localStorage.setItem('dj-order',JSON.stringify(all));renderContent();R.custom=ids();
 resetCardOrder();R.reset=ids();R.resetGone=!(R.key in JSON.parse(localStorage.getItem('dj-order')||'{}'));
 setGymSession('');
 return R})()`;
const n=run(MOD,2026,9,26,{probe});
if(n.fatal){ok(false,'threw '+n.fatal.split('\n').slice(0,3).join(' | '));return}
const R=n.probe;
if(!R.found){ok(false,'no section has 3+ exercise cards');return}
const p=R.found.day+R.found.sec,P=i=>p+i;
ok(R.before.slice(0,3).join()===[0,1,2].map(P).join(),'with no stored order the cards render in programmed order');
ok(/⇅ Reorder/.test(R.bar)&&!/Reset order/.test(R.bar),'the section has a "⇅ Reorder" toggle (no Reset while the order is the program\'s)');
ok(R.modeHtml.includes('aria-label="Move '+R.names[0].replace(/"/g,'&quot;')+' up"')&&R.modeHtml.includes('aria-label="Move '+R.names[1].replace(/"/g,'&quot;')+' down"')&&/long-press a card/.test(R.modeBar),'Reorder mode puts ▲/▼ on every card ("Move '+R.names[0]+' up") and mentions the long-press');
const rec=R.stored[R.key]||{};
ok(R.mv&&rec.order&&rec.order.slice(0,2).join()==='1,0'&&rec.sig&&rec.sig.join('|')===R.names.join('|'),'moveCard stores the order with the programmed names as its signature: '+JSON.stringify(rec));
ok(/Reset order/.test(R.barCustom),'"Reset order" appears once a custom order exists');
ok(R.after.slice(0,3).join()===[P(1),P(0),P(2)].join(),'a fresh render shows the new order with the same card ids: '+R.after.slice(0,3).join());
ok(R.keeps,'the checkmark, the logged set and the name stay with '+R.names[0]+' after it moves');
ok(R.noop===null,'moving the top card up does nothing');
if(R.swapTo)ok(R.swapName===R.swapTo&&R.afterSwap.slice(0,3).join()===[P(1),P(0),P(2)].join(),'a swap after the reorder lands in its slot ('+R.swapTo+') and the order survives');
ok(R.otherOrder===R.before.map((_,i)=>i).join()&&R.otherKey!==R.key,'the order is per session: another session\'s key is untouched');
ok(R.inert.slice(0,3).join()===[0,1,2].map(P).join(),'a stored order whose signature no longer matches the program is inert');
ok(R.bad.slice(0,3).join()===[0,1,2].map(P).join()&&n.errors.some(e=>/dj-order ".*" is malformed/.test(e)),'a stored order that is not a permutation is ignored with a console error');
ok(R.custom.slice(0,3).join()===[P(2),P(1),P(0)].join()&&R.reset.slice(0,3).join()===[0,1,2].map(P).join()&&R.resetGone,'Reset order restores the program order and drops the stored one');
};

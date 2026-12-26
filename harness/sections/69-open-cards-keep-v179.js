/* Public harness section — v179: inbox changes reach open cards without wiping what is typed. Before, a set sent from
   the PC never showed on the open card (only the history re-rendered), and an inbox swap re-rendered the whole day:
   every open card closed and every typed note and weight was gone. The probe models a real DOM rebuild: setting
   #content's innerHTML makes every element it names new (empty, closed), as a browser does. */
module.exports=({run,ok,MOD})=>{
console.log('\n=== P69. Open cards keep their state through inbox changes (v179) ===');
// the first date from 12/26 whose today shows two swappable cards (the demo and the owner's programs differ)
const DATES=[...Array(7)].map((_,i)=>{const d=new Date(2026,11,26+i);return [d.getFullYear(),d.getMonth(),d.getDate()]});
const DOM=`(function(){var c=document.getElementById('content'),h='';
 function fresh(html){var fields=[],card=null,re=/<(div|textarea|input)\\b([^>]*)>/g,m;
  while((m=re.exec(html))){var a=m[2],id=(a.match(/\\sid="([^"]+)"/)||[])[1];if(!id)continue;
   var el=document.getElementById(id),tag=m[1].toUpperCase();
   el.tagName=tag;el.innerHTML='';el.classList._s.clear();el.defaultValue=(a.match(/\\svalue="([^"]*)"/)||[])[1]||'';el.value=el.defaultValue;
   el.type=tag==='INPUT'?((a.match(/\\stype="([^"]+)"/)||[])[1]||'text'):undefined;
   if(tag==='DIV'&&/\\sclass="ex"/.test(a)){card=el;el.dataset={n:(a.match(/\\sdata-n="([^"]*)"/)||[])[1]}}
   if(tag!=='DIV'){el._card=card;el.closest=function(){return this._card};fields.push(el)}}
  c._fields=fields}
 Object.defineProperty(c,'innerHTML',{get:function(){return h},set:function(v){h=v;fresh(v)}});
 c.querySelectorAll=function(){return c._fields||[]};})();`;
const probe=T=>`(function(){var R={};${DOM}
 day=wdKeyOf(localDayKey());
 var opts=function(id){return swapOptions(exName(id)).filter(function(n){return !todaysNames().has(n)})};
 // two cards that can swap; the second (the one swapped) has an option to swap to
 var swappable=function(){var c=cardIdsShown().filter(function(id){return exAt(id)&&!exAt(id)._rm&&canSwap(exAt(id))}),b=c.slice(1).find(function(id){return opts(id).length})||c.find(function(id){return opts(id).length});
  return b?[c.find(function(id){return id!==b}),b].filter(Boolean):[]};
 var tab=segTabs(dayObj(day)).map(function(t){return t[0]}).find(function(k){sec=k;return swappable().length>=2});
 if(!tab)return {n:0};sec=tab;renderDay();
 var ids=swappable();R.n=ids.length;R.sec=sec;
 var a=ids[0],b=ids[1],na=exName(a),nb=exName(b),w=function(id){return document.getElementById('setw-'+id)};
 tog(a);
 document.getElementById('exlog-in-'+a).value='felt strong';document.getElementById('exlog-in-'+b).value='left knee ok';
 w(a).value='185';w(b).value='95';
 // 1. a set for the open card, sent from the PC
 var c=ldOf(na)?LOAD_TYPES[ldOf(na)]:{},wt=c.optionalLoad?null:Math.min(100,c.wMax||100);
 var t=applySharedEntries([{id:'p69-set',type:'workout',date:'${T}',exercise:na,weight:wt,reps:7,sets:1}]);
 R.setR=t.results.map(function(r){return r.r}).join();renderAfterInbox(t);
 R.setShown=/7/.test(document.getElementById('setlist-'+a).innerHTML)&&setListHtml(a)===document.getElementById('setlist-'+a).innerHTML;
 R.openAfterSet=document.getElementById('ex-'+a).classList.contains('open');
 // 2. a swap of the OTHER card
 var to=opts(b)[0];R.to=!!to;
 t=applySharedEntries([{id:'p69-swap',type:'swap',date:'${T}',slot:swapSlot(b),from:nb,to:to}]);
 R.swapR=t.results.map(function(r){return r.r}).join();renderAfterInbox(t);
 R.swapped=exName(b)===to;
 R.openA=document.getElementById('ex-'+a).classList.contains('open');R.openB=document.getElementById('ex-'+b).classList.contains('open');
 R.noteA=document.getElementById('exlog-in-'+a).value;R.noteB=document.getElementById('exlog-in-'+b).value;
 R.wA=w(a).value;R.wB=w(b).value;
 return R})()`;
let n=null,R={};
for(const [y,m,d] of DATES){const T=y+'-'+String(m+1).padStart(2,'0')+'-'+String(d).padStart(2,'0');
 n=run(MOD,y,m,d,{probe:probe(T)});if(n.fatal){ok(false,T+' threw '+n.fatal.split('\n')[0]);return}
 R=n.probe||{};if(R.n>=2)break}
if(!(R.n>=2)){ok(false,'no date in the week from 12/26 has two swappable cards in its first section');return}
ok(R.setR==='applied'&&R.setShown,'an inbox set for today shows on the open card\'s set list');
ok(R.openAfterSet,'the card stays open after the set lands');
ok(R.to&&R.swapR==='applied'&&R.swapped,'an inbox swap of another card applies');
ok(R.openA&&!R.openB,'after the swap re-render the open card is open again; the closed one stays closed');
ok(R.noteA==='felt strong'&&R.noteB==='left knee ok','typed notes survive the swap re-render (both cards, the swapped one too)');
ok(R.wA==='185','a weight typed on an unchanged card survives');
ok(R.wB==='','a weight typed for the swapped-out exercise is dropped, never carried to the new one');
ok(!n.errors.length,'no console errors ('+n.errors.slice(0,2).join(' | ')+')');
};

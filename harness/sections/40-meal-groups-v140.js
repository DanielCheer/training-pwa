/* Public harness section — v140 multi-photo meal groups. Several photos staged together become ONE group:
   one pending meal per photo sharing g (group id), gi (0-based), gn (size) and gd (the shared description),
   n '' on every member until Claude names each photo. One photo = no group (n = the text, as before). Rows
   label a nameless member "Photo i of N" with the description under it; deleting a member leaves the rest;
   food-move + food-update reach a member like any meal; a pre-v140 nameless photo meal renders as before.
   Runs on fixtures it seeds itself. */
module.exports=async({run,ok,MOD})=>{
console.log('\n=== P40. Meal groups (v140): one description over several photos ===');
const D='2026-10-18',Y='2026-10-17';
const seed=[['dj-seeded','x'],['dj-foodlog-'+D,JSON.stringify([{id:'m-old',n:'',pending:true,photoQueued:true,kcal:0,p:0,c:0,f:0,at:'2026-10-18T14:00:00Z'}])]];
const probe=`(function(){var R={};
 fetch=function(){return Promise.resolve({ok:false,status:503,json:function(){return Promise.resolve(null)}})};
 setTimeout=function(){return 1};
 var L=function(d){return JSON.parse(localStorage.getItem('dj-foodlog-'+(d||'${D}'))||'[]')};
 renderFoodLog();R.oldRow=document.getElementById('logList').innerHTML;
 // 1. three photos staged with one description -> one group of three
 onFoodPhotoPicked({files:[{},{},{}]});R.note=document.getElementById('mealStage').innerHTML;
 document.getElementById('stageText').value='burger <b>, fries & a shake';addStagedMeal();
 R.grp=L().slice(1);
 // 2. one photo -> no group, the text is its name
 onFoodPhotoPicked({files:[{}]});document.getElementById('stageText').value='oatmeal';addStagedMeal();
 R.single=L()[L().length-1];
 renderFoodLog();R.list=document.getElementById('logList').innerHTML;
 // 4. deleting one member leaves the other two in the group
 var idx=L().findIndex(function(e){return e.id===R.grp[1].id});delFoodLogEntry(idx);
 R.afterDel=L().filter(function(e){return e.g===R.grp[0].g}).map(function(e){return e.gi});
 // 5. its photo uploads (a move waits for that), then food-move + Claude's per-photo food-update land on it
 patchFoodEntry('${D}',R.grp[0].id,function(e){e.photo='food-photos/${D}-'+e.id+'.jpg';delete e.photoQueued});
 applySharedEntries([{id:'mv-g',type:'food-move',date:'${Y}',from:'${D}',target:R.grp[0].id},
  {id:'u-g',type:'food-update',date:'${Y}',target:R.grp[0].id,kcal:650,p:35,c:50,f:30,n:'Burger'}]);
 R.moved=L('${Y}').find(function(e){return e.id===R.grp[0].id});
 renderMealHistory();R.hist=document.getElementById('mealHistory').innerHTML;
 return R})()`;
const n=run(MOD,2026,9,18,{seed,probe,patch:x=>x.replace("const HAS_SERVER=!!SERVER&&location.protocol.startsWith('http');","const HAS_SERVER=!!SERVER;")});
if(n.fatal){ok(false,'threw '+n.fatal.split('\n')[0]);return}
const R=n.probe,G=R.grp||[];
ok(/One meal per photo — Claude matches your description to each photo\./.test(R.note),'the staging note says Claude matches the description to each photo');
ok(G.length===3&&G.every(e=>e.g===G[0].g&&/^g-\d+-[a-z0-9]+$/.test(e.g)),'3 staged photos -> 3 meals sharing one group id ('+(G[0]||{}).g+')');
ok(G.map(e=>e.gi).join()==='0,1,2'&&G.every(e=>e.gn===3),'gi 0..2, gn 3 on each');
ok(G.every(e=>e.gd==='burger <b>, fries & a shake'&&e.n===''&&e.pending===true&&e.photoQueued===true),'the description is gd on every member; n starts empty; pending + photoQueued');
ok(R.single&&R.single.n==='oatmeal'&&!('g' in R.single)&&!('gd' in R.single),'a single photo is not a group: the text is its name');
ok(['Photo 1 of 3','Photo 2 of 3','Photo 3 of 3'].every(s=>R.list.indexOf('>'+s+'<')>=0),'nameless members read "Photo i of 3"');
ok(R.list.indexOf('burger &lt;b&gt;, fries &amp; a shake')>=0&&R.list.indexOf('burger <b>')<0,'the shared description shows under a pending member, escaped');
ok(R.oldRow.indexOf('>Photo meal<')>=0,'a pre-v140 nameless photo meal still reads "Photo meal"');
ok(R.afterDel&&R.afterDel.join()==='0,2','deleting one member leaves the other two in the group');
ok(R.moved&&R.moved.n==='Burger'&&R.moved.kcal===650&&R.moved.pending===undefined&&R.moved.g===G[0].g,'a moved member takes its own food-update (named, counted, still in its group)');
ok(R.hist.indexOf('>Burger<')>=0,'Meal History shows the name Claude gave the photo');
ok(!n.errors.length,'no console errors ('+n.errors.join(' | ')+')');
};

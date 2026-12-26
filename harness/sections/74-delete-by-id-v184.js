/* Public harness section — v184: delete and edit by id, and history days stay open. The weigh-in and today's-meal rows
   passed their list INDEX to delBW / editBW / delFoodLogEntry / editFoodLogEntry; anything that changed the list
   between the render and the tap (a sync adding a weigh-in, the inbox deleting a meal) made the tap act on another
   row. Workout History closed every day on each re-render. */
module.exports=({run,ok,MOD})=>{
console.log('\n=== P74. Delete / edit by id; history days stay open (v184) ===');
const F='2026-12-26';
const seed=[['dj-bw-log',JSON.stringify([{d:'2026-12-20',w:171.4},{d:'2026-12-13',w:172}])],
 ['dj-foodlog-'+F,JSON.stringify([{id:'m1',n:'oats',kcal:400,p:20,c:60,f:8},{id:'m2',n:'rice',kcal:500,p:10,c:100,f:3},{id:'m3',n:'eggs',kcal:300,p:20,c:2,f:22}])],
 ['dj-foodlog-2026-12-24',JSON.stringify([{id:'h1',n:'pho',kcal:600,p:30,c:80,f:12}])],
 ['dj-workout-log',JSON.stringify([{id:'w1',date:'2026-12-24',day:'thu',exercise:'Barbell Bench Press',weight:135,sets:1,reps:6,ld:'bar',unit:'lb'},
                                   {id:'w2',date:'2026-12-22',day:'tue',exercise:'Barbell Bench Press',weight:135,sets:1,reps:5,ld:'bar',unit:'lb'}])]];
const probe=`(function(){var R={};
 var call=function(html,rx){var m=html.match(rx);if(!m)return false;(new Function(m[1].replace(/&quot;/g,'"').replace(/&amp;/g,'&')))();return true};
 // 1. a weigh-in row's delete, then a sync adds a newer weigh-in (the list shifts) before the tap lands
 renderBW();var bw=document.getElementById('bwList').innerHTML;
 var del13=(bw.match(/onclick="(delBW\\([^"]*\\))"/g)||[])[1];R.del13=del13;
 lsSet('dj-bw-log',JSON.stringify([{d:'2026-12-25',w:170.9}].concat(loadBW())));
 R.delRan=call(del13||'',/onclick="([^"]*)"/);R.bwAfter=loadBW().map(function(e){return e.d}).join();
 // 2. meal m2's edit, then the inbox deletes m1 (m2 is now index 0)
 renderFoodLog();var fl=document.getElementById('logList').innerHTML;
 var ed=(fl.match(/onclick="(editFoodLogEntry\\([^"]*\\))"/g)||[])[1];R.ed=ed;
 applySharedEntries([{id:'x-del-m1',type:'food-delete',date:'${F}',target:'m1'}]);
 call(ed||'',/onclick="([^"]*)"/);R.editing=_foodEdit;
 cancelFoodEdit();renderFoodLog();fl=document.getElementById('logList').innerHTML;
 // 3. the second row's delete (m3), then the inbox deletes m2 (m3 is now index 0)
 var dl=(fl.match(/onclick="(delFoodLogEntry\\([^"]*\\))"/g)||[])[1];R.dl=dl;
 applySharedEntries([{id:'x-del-m2',type:'food-delete',date:'${F}',target:'m2'}]);
 call(dl||'',/onclick="([^"]*)"/);R.foodAfter=loadFoodLog().map(function(e){return e.id}).join();
 // 4. history days stay open across re-renders (a parent without histToggled reports failures, not a throw)
 if(typeof histToggled!='function')return R;
 renderWorkoutHistory();var wh=document.getElementById('workoutHistory').innerHTML;R.whClosed=!/<details open/.test(wh);
 histToggled('workout',{dataset:{d:'2026-12-22'},open:true});renderWorkoutStats();wh=document.getElementById('workoutHistory').innerHTML;
 R.whOpen=/<details open data-d="2026-12-22"/.test(wh)&&!/<details open data-d="2026-12-24"/.test(wh);
 histToggled('workout',{dataset:{d:'2026-12-22'},open:false});renderWorkoutHistory();R.whReclosed=!/<details open/.test(document.getElementById('workoutHistory').innerHTML);
 histToggled('meal',{dataset:{d:'2026-12-24'},open:true});renderMealHistory();R.mhOpen=/<details open data-d="2026-12-24"/.test(document.getElementById('mealHistory').innerHTML);
 return R})()`;
const n=run(MOD,2026,11,26,{probe,seed});
if(n.fatal){ok(false,'threw '+n.fatal.split('\n')[0]);return}
const R=n.probe;
ok(R.delRan&&R.bwAfter==='2026-12-25,2026-12-20','the 12-13 weigh-in\'s delete removes 12-13 even after a newer weigh-in shifted the list ('+R.bwAfter+')');
ok(R.editing==='m2','meal m2\'s edit opens m2 even after the inbox removed the meal before it ('+R.editing+')');
ok(R.dl&&R.foodAfter==='','m3\'s delete removes m3 after the inbox removed the meal before it (left: "'+R.foodAfter+'")');
ok(R.whClosed,'Workout History starts with every day closed');
ok(R.whOpen,'a day opened in Workout History stays open through a re-render (and only that day)');
ok(R.whReclosed,'closing it is remembered too');
ok(R.mhOpen,'a day opened in Meal History stays open through a re-render');
ok(!n.errors.length,'no console errors ('+n.errors.slice(0,2).join(' | ')+')');
};

/* Public harness section — v183: the workout CSV is a full backup of the training record, and both exports open
   correctly in Excel. Before, weigh-ins, cardio and the custom exercises were not in any export (a set logged under a
   custom exercise was a bare name), the export refused to run with no sets even when there was other data, and
   neither file had a byte-order mark (Excel on Windows read "×" and "″" in the system code page). */
module.exports=({run,ok,MOD})=>{
console.log('\n=== P73. CSV exports: weigh-ins, cardio, custom exercises; BOM (v183) ===');
const seed=[['dj-bw-log',JSON.stringify([{d:'2026-12-20',w:171.4},{d:'2026-12-13',w:172}])],
 ['dj-cardio-log',JSON.stringify([{id:'k1',date:'2026-12-24',activity:'Bike, easy',min:20}])],
 ['dj-user-exercises',JSON.stringify([{n:'Back Extension 45',ld:'bw',region:'lowback',regions:['glute'],rx:'3 × 12',at:'2026-12-01T00:00:00.000Z'}])],
 ['dj-foodlog-2026-12-24',JSON.stringify([{id:'m1',n:'Pho "large"',kcal:600,p:30,c:80,f:12}])]];
const probe=`(function(){var R={},blobs=[];
 Blob=function(parts,o){this.parts=parts;this.type=o&&o.type;blobs.push(this)};
 lsSet('dj-workout-log','[]'); // no sets at all (the demo seeds some)
 var rows=workoutCSVRows(),at=function(h){var i=rows.findIndex(function(r){return r[0]===h});return i<0?null:rows.slice(i+2).filter(function(r,j,a){return j<a.findIndex(function(x){return !x.length})||a.findIndex(function(x){return !x.length})<0})};
 R.bw=at('WEIGH-INS:');R.cardio=at('CARDIO:');R.ux=at('CUSTOM EXERCISES:');
 R.noSets=!loadWorkoutLog().length;
 exportWorkoutCSV();exportFoodCSV();
 R.files=blobs.map(function(b){return b.parts.join('')});
 return R})()`;
const n=run(MOD,2026,11,26,{probe,seed});
if(n.fatal){ok(false,'threw '+n.fatal.split('\n')[0]);return}
const R=n.probe,J=JSON.stringify;
ok(R.bw&&J(R.bw)===J([['2026-12-13',172],['2026-12-20',171.4]]),'a WEIGH-INS row per weigh-in, oldest first ('+J(R.bw)+')');
ok(R.cardio&&J(R.cardio)===J([['2026-12-24','Bike, easy',20]]),'a CARDIO row per entry ('+J(R.cardio)+')');
ok(R.ux&&R.ux.length===1&&R.ux[0][0]==='Back Extension 45'&&R.ux[0][1]==='bw'&&R.ux[0][3]==='glute'&&R.ux[0][4]==='3 × 12','a CUSTOM EXERCISES row per exercise DJ made ('+J(R.ux)+')');
ok(R.noSets&&R.files.length===2,'with no sets logged, the workout export still runs (there is other data), and the food export runs');
ok(R.files.every(f=>f.charCodeAt(0)===0xFEFF),'both files start with a UTF-8 byte-order mark');
ok(R.files[0]&&R.files[0].includes('2026-12-24,"Bike, easy",20'),'a comma in a field is quoted');
ok(R.files[1]&&R.files[1].includes('"Pho ""large"""'),'a quote in a field is doubled');
ok(!n.errors.length,'no console errors ('+n.errors.slice(0,2).join(' | ')+')');
};

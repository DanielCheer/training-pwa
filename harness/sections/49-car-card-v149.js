/* Public harness section — the Car card (v149). carHTML renders the budget script's car summary as it comes:
   spend is what DJ paid (unpaid fills are named, never priced), every null is "—" (never $0.00 or 0 km), an old
   script (no `car`) says how to update it, a Gas Log error is shown and never breaks the card, the oil line
   turns red once due, and everything from the sheet is escaped. renderMoney() also fills #carCard (v150: inside
   #carBody) from the same cached summary. Fictional numbers. */
module.exports=({run,ok,MOD})=>{
console.log('\n=== P49. Car card renders the Gas Log summary, never invented numbers (v149) ===');
const probe=`(function(){var R={};
 var car=function(o){return Object.assign({ok:true,month:'2027-03',
  thisMonth:{fills:3,litres:80,spend:52.4,km:null,costPerKm:null,unpaidFills:1},prevMonth:{fills:2,litres:60,spend:73,km:300,costPerKm:0.243,unpaidFills:0},
  avgCentsPerL:130.5,odometer:{km:10900,date:'2027-03-12',src:'reading'},kmPerDay:30,readings:[],
  l100:{last:{value:20,date:'2027-03-09'},avg:12.5,check:12.5,stretches:2},tankL:50,
  oil:{intervalKm:5000,lastAtKm:9000,dueAtKm:14000,kmLeft:3100},
  lastFill:{date:'2027-03-09',total:39.6,litres:30,centsPerL:132,odometer:10800,filledTo:1},lastFullFill:{date:'2027-03-09',odometer:10800},
  recent:[{date:'2027-03-09',total:39.6,litres:30,centsPerL:132,odometer:10800,filledTo:1,unpaid:false},
          {date:'2027-03-02',total:0,litres:40,centsPerL:130,odometer:10600,filledTo:1,unpaid:true},
          {date:'2027-02-20',total:25,litres:20,centsPerL:125,odometer:10300,filledTo:0.5,unpaid:false}],errors:[]},o||{})};
 R.full=carHTML(car(),'2027-03-14',new Date(Date.now()-3*6e4).toISOString());
 R.nulls=carHTML(car({thisMonth:{fills:0,litres:null,spend:null,km:null,costPerKm:null,unpaidFills:0},prevMonth:null,odometer:null,kmPerDay:null,
  l100:{last:null,avg:null,check:null,stretches:0},oil:{intervalKm:5000,lastAtKm:9000,dueAtKm:14000,kmLeft:null},recent:[]}),'2027-03-14');
 R.old=carHTML(undefined,'2027-03-14');
 R.bad=carHTML({ok:false,error:'no "Gas Log" tab <b>x</b>'},'2027-03-14');
 R.due=carHTML(car({oil:{intervalKm:5000,lastAtKm:9000,dueAtKm:14000,kmLeft:-120}}),'2027-03-14');
 R.esc=carHTML(car({errors:['<img src=x onerror=alert(1)>']}),'2027-03-14');
 R.noMonth=carHTML(car({thisMonth:null}),'2027-03-14');
 localStorage.setItem('money-state',JSON.stringify({fetchedAt:new Date().toISOString(),summary:{month:'2027-03',income:1,spent:1,leftOver:0,categories:[],eatingOut:{days:[],occasional:[],entries:[]},debts:[],errors:[],car:car()}}));
 renderMoney();R.body=document.getElementById('carCard').innerHTML;R.money=document.getElementById('moneyBody').innerHTML;
 localStorage.removeItem('money-state');renderMoney();R.bodyEmpty=document.getElementById('carCard').innerHTML;
 return R})()`;
const n=run(MOD,2027,2,14,{probe});
if(n.fatal){ok(false,'threw '+n.fatal.split('\n')[0]);return}
const R=n.probe;
ok(/Gas this month/.test(R.full)&&/\$52\.40/.test(R.full)&&/3 fills · 80\.0 L · 1 paid by someone else/.test(R.full)&&/last month \$73\.00/.test(R.full),'gas this month: what DJ paid, fills, litres, the unpaid count, last month');
ok(/what you paid/.test(R.full),'the spend caption says it is what DJ paid');
ok(/10,900 km/.test(R.full)&&/Mar 12 · ~30 km\/day/.test(R.full),'odometer: km, its date, the recent pace');
ok(/last tank <b>20\.0<\/b> · average <b>12\.5<\/b> L\/100 km/.test(R.full)&&/total litres ÷ total km, full tank to full tank/.test(R.full),'fuel economy: last tank + the sheet average, with how it is computed');
ok(/due at 14,000 km/.test(R.full)&&/3,100 km left · ≈ Jun 24/.test(R.full)&&!/var\(--rd\)/.test(R.full),'oil: due km, km left, the date at the recent pace (Mar 12 + 104 days), not red');
ok(/paid by someone else/.test(R.full.split('Recent fills')[1])&&!/\$0\.00/.test(R.full),'a fill someone else paid for says so and is never shown as $0.00');
ok((R.full.match(/class="cartag">full</g)||[]).length===2,'full-tank fills carry the "full" tag (2 of 3)');
ok(/as of 3 min ago/.test(R.full),'the card says how old the cached copy is');
ok(!/\$0\.00/.test(R.nulls)&&!/ 0 km/.test(R.nulls)&&/<b>—<\/b>/.test(R.nulls)&&/no reading yet/.test(R.nulls)&&/km left unknown/.test(R.nulls),'nulls render "—" (never $0.00 or 0 km); no odometer -> "no reading yet"');
ok(/None in the Gas Log yet/.test(R.nulls),'no fills -> an explicit empty line');
ok(/Update the budget script to see the car summary/.test(R.old)&&!/\$/.test(R.old),'an old script (no car) -> the update message, no numbers');
ok(/⚠ Couldn't read the Gas Log: no &quot;Gas Log&quot; tab &lt;b&gt;x&lt;\/b&gt;/.test(R.bad),'car ok:false -> the error line (escaped)');
ok(/color:var\(--rd\)">120 km overdue/.test(R.due)&&/<b style="color:var\(--rd\)">due at 14,000 km/.test(R.due),'oil due (km left ≤ 0) is red and says how far over');
ok(!/<img/.test(R.esc)&&/&lt;img src=x onerror=alert\(1\)&gt;/.test(R.esc),'sheet text is escaped');
ok(/no row for this month in Gas by Month/.test(R.noMonth)&&/<b>—<\/b>/.test(R.noMonth),'no Gas by Month row -> "—" and the reason, never zeros');
ok(/Gas this month/.test(R.body)&&/Left this month/.test(R.money),'renderMoney() also fills the car card (#carCard, v150) from the same cached summary');
ok(R.bodyEmpty==='','no cached summary -> the car slot stays empty (the money card says what is happening)');
const html=require('fs').readFileSync(require('path').join(__dirname,'..','..','index.html'),'utf8');
ok(/<div id="carBody"><div id="carCapture"><\/div><div id="carPending"><\/div><div id="carCard"><\/div><\/div>\s*<input type="file" id="carPhotoInput"[^>]*>\s*<div id="moneyBody"><\/div>/.test(html)&&/<script src="app\/money\.js"><\/script>\s*<script src="app\/car\.js"><\/script>/.test(html),'#carBody (capture, pending, card — v150) sits above #moneyBody; car.js loads right after money.js');
};

/* Public harness section — budget-apps-script.gs pure functions (v128). The web app finds every block by
   its column-A label and every column by header text, so a sheet whose rows moved still summarizes; a
   missing label is an error, never a guessed number; blank cells are null, never 0. planAppend dedups by
   Id, flags a hand-typed twin as manual-match, and appends after the last filled column-A row even when a
   Settings block sits beside the data (the Gas Log). Fixture values are fictional. */
module.exports=({ok})=>{
const fs=require('fs'),vm=require('vm'),path=require('path');
console.log('\n=== P24. Budget web app: label-driven summary + append planning ===');
const ctx={};vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(__dirname,'..','..','budget-apps-script.gs'),'utf8'),ctx);
const B=(pad)=>[
 ...Array.from({length:pad},()=>['']),
 ['Category','Monthly budget ($)','2026-10-01','2026-11-01'],
 ['Gas',100,10,20],
 ['Food out',200,'',55.5],
 ['Fees','',0,3],
 ['Total spending',300,10,78.5],
 [''],
 ['Income (take-home)',1000,900,950],
 ['Left over',700,890,871.5],
 [''],['Debts'],
 ['Debt','Balance ($)','Interest rate (%)','Minimum payment per month ($)','Months to pay off at this payment'],
 ['Card A',1000,9,50,'22'],
 ['Family','','',20,''],
 ['Line B',500,8,3.33,'never (interest only)'],
 [''],
 ['Eat-out days per week',2],
 ['Average spend per eat-out day ($)',25],
 ['Eat-out weekdays','Mon, Thu'],
 ['Occasional weekdays',''],
 ['Budget category','Food out'],
];
const E=[['Date','Category','Amount ($)','Notes'],['2026-11-03','Food out',20,''],['2026-11-06','Food out',35.5,''],['2026-11-06','Fees',3,''],['2026-10-30','Food out',9,'']];
const s=ctx.summarize(B(0),E,['Food out','Fees'],'2026-11');
ok(s.ok&&s.income===950&&s.spent===78.5&&s.leftOver===871.5,'month column + income/spent/left found by label (950 / 78.5 / 871.5)');
ok(s.categories.length===3&&s.categories[2].budget===null&&s.categories[1].actual===55.5,'categories between the header and the total; a blank budget is null, not 0');
ok(JSON.stringify(s.eatingOut.days)==='["mon","thu"]'&&s.eatingOut.occasional.length===0,'eat-out weekdays come from the sheet cells (Mon, Thu here), not code');
ok(s.eatingOut.entries.length===2&&s.eatingOut.entries[1].amount===35.5,'eat-out entries = that category in that month only');
ok(s.debts.length===3&&s.debts[1].balance===null&&s.debts[2].months==='never (interest only)'&&s.debts[0].months==='22','debts: blank balance null, payoff text passed through');
const moved=ctx.summarize(B(4),E,[],'2026-11');
ok(moved.leftOver===871.5&&moved.debts.length===3,'the same sheet shifted down 4 rows still summarizes identically');
let threw='';try{ctx.summarize(B(0).filter(r=>r[0]!=='Left over'),E,[],'2026-11')}catch(e){threw=e.message}
ok(/Left over/.test(threw),'a missing label is an error ("'+threw+'"), never a guessed value');
threw='';try{ctx.summarize(B(0),E,[],'2027-05')}catch(e){threw=e.message}
ok(/no month column/.test(threw),'a month with no column is an error');
threw='';try{const b=B(0);b.find(r=>r[0]==='Eat-out weekdays')[1]='Tues, Funday';ctx.summarize(b,E,[],'2026-11')}catch(e){threw=e.message}
ok(/not a weekday/.test(threw),'an unreadable weekday is an error');
const bad=B(0);bad.find(r=>r[0]==='Fees')[3]='#REF!';
const sb=ctx.summarize(bad,E,[],'2026-11');
ok(sb.categories[2].actual===null&&sb.errors.length===1,'an error cell becomes null + an errors[] entry');

// planAppend: Gas Log shape with a Settings block in O:P, Id in column N (index 13)
const G=[['Date','Odometer (km)','Price (¢/L)','Gauge before (0-1)','Filled to (0-1)','Litres (receipt)','Total $ (receipt)','Litres','Total $','Source','km since last fill','L/100 km','Notes','Id','Setting','Value'],
 ['2026-11-01','','','','','',40,'',40,'receipt','','','','','Tank capacity (L)',55],
 ['2026-11-05','','','','','',30,'',30,'receipt','','','','r-old','Total spent ($)',70],
 ['','','','','','','','','','','','','','','Avg price',130],
 ['','','','','','','','','','','','','','','','']];
const p=ctx.planAppend('Gas Log',G,13,[{id:'r-old',date:'2026-11-09',total:12},{id:'r-a',date:'2026-11-01',total:40},{id:'r-b',date:'2026-11-09',total:50},{id:'r-c',date:'2026-11-09',total:51}]);
ok(p[0].state==='duplicate','an id already in the Id column is a duplicate');
ok(p[1].state==='manual-match','a hand-typed row (no Id, same date + total) is a manual-match');
ok(p[2].state==='added'&&p[2].row===3&&p[3].row===4,'new rows land after the last filled column-A row (3, 4), ignoring the Settings block');
const pf=ctx.planAppend('Gas Log',G,13,[{id:'r-f',date:'2026-11-01',total:40,force:true}]);
ok(pf[0].state==='added','force files a manual-match anyway');
const pe=ctx.planAppend('Expenses',[['Date','Category','Amount ($)','Notes','Id'],['2026-11-03','Food out',20,'','']],4,[{id:'r-x',date:'2026-11-03',category:'Fees',amount:20},{id:'r-y',date:'2026-11-03',category:'Food out',amount:20}]);
ok(pe[0].state==='added'&&pe[1].state==='manual-match','Expenses manual-match also needs the same category');
};

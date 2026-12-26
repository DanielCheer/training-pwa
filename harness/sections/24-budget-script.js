/* Public harness section — budget-apps-script.gs pure functions (v128). The web app finds every block by
   its column-A label and every column by header text, so a sheet whose rows moved still summarizes; a
   missing label is an error, never a guessed number; blank cells are null, never 0. planAppend dedups by
   Id, flags a hand-typed twin as manual-match, and appends after the last filled column-A row even when a
   Settings block sits beside the data (the Gas Log).
   v149: carSummary (month numbers from Gas by Month, the odometer across the Gas Log and the Odometer tab,
   L/100 km as total litres ÷ total km cross-checked against the sheet's own average, oil, unpaid fills found
   structurally), rowCells (total 0, the gauge fields), planAppend's litres-aware manual-match, out-of-order and
   the Odometer tab, planOdometerFill, findIdColumn. Fixture values are fictional. */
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
const pf=ctx.planAppend('Expenses',[['Date','Category','Amount ($)','Notes','Id'],['2026-11-03','Food out',20,'','']],4,[{id:'r-f',date:'2026-11-03',category:'Food out',amount:20,force:true}]);
ok(pf[0].state==='added','force files a manual-match anyway');
const pe=ctx.planAppend('Expenses',[['Date','Category','Amount ($)','Notes','Id'],['2026-11-03','Food out',20,'','']],4,[{id:'r-x',date:'2026-11-03',category:'Fees',amount:20},{id:'r-y',date:'2026-11-03',category:'Food out',amount:20}]);
ok(pe[0].state==='added'&&pe[1].state==='manual-match','Expenses manual-match also needs the same category');
// ---- v149: the car (Gas Log + Odometer + Gas by Month), fictional grids ----
const H=['Date','Odometer (km)','Price (¢/L)','Gauge before (0-1)','Filled to (0-1)','Litres (receipt)','Total $ (receipt)','Litres','Total $','Source','km since last fill','L/100 km','Notes','','Setting','Value']; // N is the blank spacer the Id column will take
const SET=[['Tank capacity (L)',50],['Avg L/100 km',12.5],['Oil change interval (km)',5000],['Last oil change (km)',9000]];
// [date, odo, ¢/L, gauge before, filled to, litres, total, L/100]
const FILLS=[['2027-02-10',10000,120,0.2,1,40,48,''],['2027-02-20',10300,125,'',0.5,20,25,''],['2027-03-02',10600,130,'',1,40,0,10],
 ['2027-03-05','',128,'','',10,12.8,''],['2027-03-09',10800,132,'',1,30,39.6,20]];
const gasGrid=(o)=>{o=o||{};const set=o.set||SET,fills=o.fills||FILLS,n=Math.max(fills.length,set.length)+2,g=[H.slice()];
 for(let i=0;i<n;i++){const f=fills[i],s=set[i]||['',''];
  g.push(f?[f[0],f[1],f[2],f[3],f[4],f[5],f[6],f[5],f[6],'receipt','',f[7],'','',s[0],s[1]]:['','','','','','','','','','','','','','',s[0],s[1]])}
 if(o.shift)g.forEach(r=>r.splice(13,0,''));   // a column inserted before the settings block
 return g};
const BM=[['Month','Fills','Litres (where known)','Spent ($)','km logged','Cost per km ($)'],['2027-02-01',2,60,73,300,0.243],['2027-03-01',3,80,52.4,'','']];
const ODO=[['Date','Odometer (km)','Notes','Id'],['2027-03-12',10900,'','o-1']];
const cs=ctx.carSummary(gasGrid(),ODO,BM,'2027-03');
ok(cs.ok&&cs.errors.length===0,'carSummary on a clean grid: ok, no errors ('+JSON.stringify(cs.errors)+')');
ok(ctx.settingsOf(gasGrid())['Tank capacity (L)']===50&&ctx.settingsOf(gasGrid({shift:true}))['Avg L/100 km']===12.5,'settingsOf finds the Setting | Value block by its header, also when a column shifts it right');
ok(Object.keys(ctx.settingsOf([H.slice(0,13)])).length===0,'no Setting | Value header -> {} (the caller records the error)');
const tm=cs.thisMonth,pm=cs.prevMonth;
ok(tm.fills===3&&tm.litres===80&&tm.spend===52.4&&pm.spend===73&&pm.fills===2,'month numbers come from Gas by Month by header: this month 3 fills / 80 L / $52.40, last month $73');
ok(tm.km===null&&tm.costPerKm===null,'a blank Gas by Month cell is null, never 0');
ok(tm.unpaidFills===1&&pm.unpaidFills===0&&cs.recent.filter(r=>r.unpaid).map(r=>r.date).join()==='2027-03-02','unpaid = total 0 with litres (structural, never a Notes match): 1 this month');
ok(cs.avgCentsPerL===130.5,'avg ¢/L this month is litre-weighted (130.5, not the plain mean 130)');
ok(cs.odometer&&cs.odometer.km===10900&&cs.odometer.src==='reading'&&cs.odometer.date==='2027-03-12','the latest odometer by date wins across fills and the Odometer tab (10,900 reading)');
ok(cs.kmPerDay===30,'km/day = (latest − earliest) ÷ days over last month..this month (900 km / 30 days = 30)');
ok(cs.l100.check===12.5&&cs.l100.stretches===2,'l100.check = total litres ÷ total km over full-to-full stretches (100 L / 800 km = 12.5), not the mean of the tanks (15)');
ok(cs.l100.last.value===20&&cs.l100.last.date==='2027-03-09'&&cs.l100.avg===12.5,'l100.last = the last L/100 km cell; avg = the sheet\'s own setting');
ok(cs.oil&&cs.oil.dueAtKm===14000&&cs.oil.kmLeft===3100&&cs.tankL===50,'oil due = last + interval (14,000), km left from the latest odometer (3,100); tank from the settings');
ok(cs.lastFill.date==='2027-03-09'&&cs.lastFill.total===39.6&&cs.lastFullFill.odometer===10800&&cs.recent.length===5&&cs.recent[0].date==='2027-03-09','lastFill / lastFullFill / recent (newest first, ≤5)');
ok(cs.readings.length===5&&cs.readings[cs.readings.length-1].src==='reading','readings: every fill odometer + every Odometer-tab reading, by date');
const bad1=ctx.carSummary(gasGrid({set:SET.map(s=>s[0]==='Avg L/100 km'?[s[0],15]:s)}),ODO,BM,'2027-03');
ok(bad1.errors.some(e=>/Avg L\/100 km: sheet says 15, rows give 12\.5/.test(e)),'the sheet average disagreeing with the rows is an error line (the row-61 range rot made visible)');
const nolit=ctx.carSummary(gasGrid({fills:FILLS.map(f=>f[0]==='2027-03-05'?[f[0],f[1],f[2],f[3],f[4],'',12.8,'']:f)}),ODO,BM,'2027-03');
ok(nolit.errors.some(e=>/03\/05 has no litres: L\/100 km is understated/.test(e)),'a fill inside a full-to-full stretch without litres is an error line');
const nooil=ctx.carSummary(gasGrid({set:SET.filter(s=>!/oil/i.test(s[0]))}),ODO,BM,'2027-03');
ok(nooil.oil===null&&!nooil.errors.some(e=>/oil/i.test(e)),'no oil labels -> oil null, no error (the feature is off)');
const oneoil=ctx.carSummary(gasGrid({set:SET.filter(s=>s[0]!=='Last oil change (km)')}),ODO,BM,'2027-03');
ok(oneoil.oil===null&&oneoil.errors.some(e=>/Last oil change/.test(e)),'one oil label missing -> oil null + an error line');
const one=ctx.carSummary(gasGrid({fills:[FILLS[3]]}),null,BM,'2027-03');
ok(one.kmPerDay===null&&one.odometer===null&&one.oil.kmLeft===null,'no odometer reading -> odometer null, km/day null, oil km left null');
const oneR=ctx.carSummary(gasGrid({fills:[FILLS[2],FILLS[3]]}),null,BM,'2027-03');
ok(oneR.kmPerDay===null&&oneR.odometer.km===10600,'one reading -> km/day null');
const ref=ctx.carSummary(gasGrid({fills:FILLS.map(f=>f[0]==='2027-03-09'?f.slice(0,7).concat(['#REF!']):f)}),ODO,BM,'2027-03');
ok(ref.l100.last.value===10&&ref.errors.some(e=>/#REF!/.test(e)),'a #REF! cell becomes null + an error line');
const nobm=ctx.carSummary(gasGrid(),ODO,null,'2027-03');
ok(nobm.thisMonth===null&&nobm.prevMonth===null&&nobm.errors.some(e=>/Gas by Month/.test(e)),'Gas by Month absent -> month blocks null (never zeros) + an error line');
const norow=ctx.carSummary(gasGrid(),ODO,BM.slice(0,2),'2027-03');
ok(norow.thisMonth===null&&norow.prevMonth.spend===73&&norow.errors.some(e=>/no row for 2027-03/.test(e)),'this month missing from Gas by Month -> null + error; last month still read');
threw='';try{ctx.carSummary([H.filter(h=>h!=='Litres')],null,BM,'2027-03')}catch(e){threw=e.message}
ok(/no "Litres" column/.test(threw),'a missing Gas Log column throws (doGet turns it into car:{ok:false}, the budget still answers)');

// rowCells: total 0 is written, the gauge fields are, a row with neither total nor litres throws
const rc=ctx.rowCells('Gas Log',{id:'c-1',date:'2027-03-12',total:0,litres:41.5,centsPerL:131.9,gaugeBefore:0.25,filledTo:1,notes:'n'});
ok(rc['Total $ (receipt)']===0&&rc['Gauge before (0-1)']===0.25&&rc['Filled to (0-1)']===1&&rc['Litres (receipt)']===41.5,'rowCells writes total 0 (an unpaid fill) and both gauge fields');
ok(!('Litres' in rc)&&!('Total $' in rc)&&!('L/100 km' in rc)&&!('Source' in rc),'rowCells never names a formula column');
threw='';try{ctx.rowCells('Gas Log',{id:'c-2',date:'2027-03-12',centsPerL:130})}catch(e){threw=e.message}
ok(/neither a total nor litres/.test(threw),'a Gas Log row with neither total nor litres throws');
threw='';try{ctx.rowCells('Gas Log',{id:'c-3',date:'2027-03-12',total:'58'})}catch(e){threw=e.message}
ok(/not a number/.test(threw),'a non-number value throws (never written as text)');
const ro=ctx.rowCells('Odometer',{id:'o-2',date:'2027-03-13',odometer:10950});
ok(JSON.stringify(ro)==='{"Date":"2027-03-13","Odometer (km)":10950,"Notes":""}','Odometer row cells: Date, Odometer (km), Notes');

// planAppend v149: litres-aware manual-match, out-of-order, the Odometer tab
const GL=gasGrid(),idc=ctx.findIdColumn(ctx.headRow(GL).concat(['']));
ok(idc.col===13&&idc.exists===false,'findIdColumn takes the spacer before the settings block (N), not after it');
ok(ctx.findIdColumn(['Date','Id','x','']).col===1&&ctx.findIdColumn(['Date','Id','x','']).exists,'an existing Id header is found where it is');
const un=ctx.gasRows(GL,[]).length;
const pl=ctx.planAppend('Gas Log',GL,13,[{id:'n-1',date:'2027-03-02',total:0,litres:12},{id:'n-2',date:'2027-03-02',total:0,litres:40},{id:'n-3',date:'2027-03-04',total:5},
 {id:'n-4',date:'2027-03-09',total:1,force:true},{id:'n-5',date:'2027-03-10',total:2},{id:'n-6',date:'2027-03-09',total:3}]);
ok(pl[0].state==='out-of-order'&&pl[1].state==='manual-match'&&pl[1].row===3,'two total-0 fills on one day: litres tell them apart (12 L is not the 40 L row; 40 L is its hand-typed twin)');
ok(pl[2].state==='out-of-order'&&pl[2].lastDate==='2027-03-09','a fill dated before the last row is out-of-order (K and L are positional)');
ok(pl[3].state==='added'&&pl[3].row===un+1,'a fill on the last date files (row '+(un+1)+')');
ok(pl[4].state==='added'&&pl[5].state==='out-of-order','rows added in the same post move the last date (3/09 after 3/10 is out-of-order)');
ok(ctx.planAppend('Gas Log',GL,13,[{id:'n-7',date:'2027-03-01',total:1,force:true}])[0].state==='out-of-order','force never files an out-of-order fill');
const OD=[['Date','Odometer (km)','Notes','Id'],['2027-03-12',10900,'',''],['2027-03-13',10950,'','o-9']];
const po=ctx.planAppend('Odometer',OD,3,[{id:'o-a',date:'2027-03-12',odometer:10900},{id:'o-9',date:'2027-03-13',odometer:10950},{id:'o-b',date:'2027-03-12',odometer:10920},{id:'o-c',date:'2027-03-11',odometer:10800}]);
ok(po[0].state==='manual-match'&&po[1].state==='duplicate'&&po[2].state==='added'&&po[3].state==='added','Odometer tab: manual-match = same date + km; never out-of-order (it has no positional formulas)');
ok(ctx.planAppend('Odometer',[ctx.ODO_HEAD.slice()],3,[{id:'o-d',date:'2027-03-12',odometer:1}])[0].row===1,'an Odometer tab that does not exist yet plans its first row as row 1');
threw='';try{ctx.planAppend('Service',OD,3,[])}catch(e){threw=e.message}
ok(/unknown tab/.test(threw),'an unknown tab still throws');
threw='';try{ctx.groupRows([{tab:'Expenses',id:'a'},{tab:'Settings',id:'b'}])}catch(e){threw=e.message}
ok(/unknown tab Settings/.test(threw),'groupRows refuses an unknown tab before anything is read or written');

// planOdometerFill: the four outcomes
const PF=[H.slice(),['2027-03-02',10600,'','','','','','','','','','','','','',''],['2027-03-05','','','','','','','','','','','','','','',''],
 ['2027-03-07','','','','','','','','','','','','','','',''],['2027-03-07','','','','','','','','','','','','','','','']];
ok(ctx.planOdometerFill(PF,'2027-03-05').row===2,'planOdometerFill: one row that day with a blank odometer -> that row');
ok(ctx.planOdometerFill(PF,'2027-03-02').skip==='has-odometer'&&ctx.planOdometerFill(PF,'2027-03-07').skip==='ambiguous'&&ctx.planOdometerFill(PF,'2027-03-08').skip==='no-row','planOdometerFill: has-odometer / ambiguous / no-row');
ok(ctx.SCRIPT_V===2&&s.v===2,'the reply version is 2 (the app posts only to a v2 script)');
// v185: text a sheet would run as a formula is written quoted; numbers, dates and plain text untouched
const cellsSet=[];const fake={getRange(r,c){return{setValue(v){cellsSet.push([r,c,v])},getFormulas(){return [[]]},getValues(){return [[]]}}},getLastColumn(){return 4}};
ctx.copyFormulasDown=function(){};
ctx.writeRow(fake,['Date','Category','Amount ($)','Notes'],4,7,{'Date':'2027-03-12','Category':'@SUM','Amount ($)':-5,'Notes':'=HYPERLINK("http://x","y")'},'+id',ctx.POST_TABS[0]);
const got=Object.fromEntries(cellsSet.map(([r,c,v])=>[c,v]));
ok(got[2]==="'@SUM"&&got[4]==="'=HYPERLINK(\"http://x\",\"y\")"&&got[5]==="'+id",'writeRow quotes text that starts with @ = + (and the id): Sheets keeps it as text');
ok(got[3]===-5&&Object.prototype.toString.call(got[1])==='[object Date]','a negative NUMBER and the Date are written as they are');
['=1+1','+1','-x','@a','\tx','\rx'].forEach(v=>ok(ctx.sheetText(v)==="'"+v,'sheetText quotes '+JSON.stringify(v)));
ok(ctx.sheetText('rice -2 tbsp')==='rice -2 tbsp'&&ctx.sheetText(12)===12&&ctx.sheetText('')==='','sheetText leaves plain text, numbers and empty text alone');
};

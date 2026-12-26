/* Public harness section — Money tab (v128). moneyHTML renders whatever the budget sheet's summary says:
   the eat-out weekdays come from the summary (change them and the calendar marks move — nothing about
   Tue/Sun is in code), a null from a blank cell shows "—" (never $0.00), a failed fetch shows the error
   above the cached copy with its age, and with no server feature the nav button stays hidden. Fictional
   fixture numbers. */
module.exports=({run,ok,MOD})=>{
console.log('\n=== P22. Money tab renders the sheet summary, never invented numbers ===');
const probe=`(function(){var R={};
 var sum=function(days,occ){return {fetchedAt:new Date(Date.now()-5*6e4).toISOString(),summary:{month:'2026-11',income:1000,spent:300,leftOver:700,
  categories:[{name:'Food out',budget:200,actual:250},{name:'Fees',budget:null,actual:3}],
  eatingOut:{category:'Food out',budget:200,actual:250,daysPerWeek:2,perDay:25,days:days,occasional:occ,entries:[{date:'2026-11-02',amount:20},{date:'2026-11-07',amount:30.5}]},
  debts:[{name:'Card A',balance:1000,rate:9,monthly:50,months:'22'},{name:'Family',balance:null,rate:null,monthly:20,months:null}],
  expenseCategories:['Food out','Fees'],errors:[]}}};
 var grab=function(h,cls){var re=new RegExp('class="mcal-d[^"]*\\\\b'+cls+'\\\\b[^"]*" data-d="([0-9-]+)"','g'),m,o=[];while((m=re.exec(h)))o.push(m[1]);return o};
 var h1=moneyHTML(sum(['tue','sun'],['sat']),'',false,'2026-11-17');
 R.plan1=grab(h1,'plan').map(wdKeyOf);R.occ1=grab(h1,'occ').map(wdKeyOf);R.off1=grab(h1,'off');
 var h2=moneyHTML(sum(['mon','thu'],[]),'',false,'2026-11-17');
 R.plan2=grab(h2,'plan').map(wdKeyOf);R.off2=grab(h2,'off');
 R.dash=/Family[\\s\\S]*?<b>—<\\/b>/.test(h1);R.noZeroDebt=!/Family[\\s\\S]*?\\$0\\.00/.test(h1.split('This month by category')[0].split('Debts')[1]||'');
 R.over=/color:var\\(--rd\\)">\\$250\\.00/.test(h1);
 R.feesBudget=/Fees<\\/span><span><b[^>]*>\\$3\\.00<\\/b><span[^>]*> \\/ —/.test(h1);
 var he=moneyHTML(sum(['tue'],[]),'Couldn\\'t read the budget sheet: http-500',false,'2026-11-17');
 R.errStale=/⚠ Couldn&#39;t read the budget sheet/.test(he)&&/as of 5 min ago/.test(he)&&/\\$700\\.00/.test(he);
 R.empty=moneyHTML(null,'Couldn\\'t reach the PC',false,'2026-11-17');
 R.hasServer=typeof serverHas==='function'&&serverHas('money');
 return R})()`;
const n=run(MOD,2026,10,17,{probe});
if(n.fatal){ok(false,'threw '+n.fatal.split('\n')[0]);return}
const R=n.probe;
const only=(a,ks)=>a.length>0&&a.every(k=>ks.includes(k));
ok(only(R.plan1,['tue','sun'])&&only(R.occ1,['sat']),'calendar outlines Tue/Sun and dashes Sat when the sheet says so');
ok(only(R.plan2,['mon','thu'])&&!R.plan2.includes('tue'),'change the sheet to Mon/Thu and the marks move (no weekday rule in code)');
ok(R.off1.join()==='2026-11-02'&&R.off2.join()==='2026-11-07','spending on an unplanned weekday is flagged (Mon 11/02 under Tue/Sun; Sat 11/07 under Mon/Thu)');
ok(R.dash&&R.noZeroDebt,'a blank debt balance shows "—", never $0.00');
ok(R.feesBudget,'a blank category budget shows "—"');
ok(R.over,'a category over its budget is in the warning colour');
ok(R.errStale,'a failed fetch shows the error above the cached copy, labelled with its age');
ok(/Nothing cached yet/.test(R.empty)&&!/\$/.test(R.empty),'no cache + an error renders no numbers at all');
const html=require('fs').readFileSync(require('path').join(__dirname,'..','..','index.html'),'utf8');
ok(/<button id="navMoney" style="display:none"/.test(html),'the Money nav button ships hidden; only money.js reveals it, when serverHas(money) (here: '+R.hasServer+')');
};

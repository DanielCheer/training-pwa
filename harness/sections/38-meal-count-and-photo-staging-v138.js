/* Public harness section — v138 meal flow on the phone. Photos picked for a new meal are STAGED (no meal, no
   push) with an optional description; "Add meal" creates the meal(s) photoQueued from creation and pushes;
   ✕ leaves nothing. Adding a photo to an existing row is unchanged. A food-update finds a meal re-dated by
   food-move; a typed inbox entry without a date fails loud; when Claude's count failed and backed off, the
   Today card and the meal row say so, with the retry time. Runs on fixtures it seeds itself. */
module.exports=async({run,ok,MOD})=>{
console.log('\n=== P38. Meal count (v138): photo staging, re-dated updates, the failsafe text ===');
const SRV=x=>x.replace(/const SERVER=null;/,'const SERVER={push:true,inbox:true,autofill:true,drafts:true,photos:true};').replace("const HAS_SERVER=!!SERVER&&location.protocol.startsWith('http');","const HAS_SERVER=!!SERVER;");
const D='2026-10-18',Y='2026-10-17';
const seed=[['dj-seeded','x'],['dj-foodlog-'+D,JSON.stringify([{id:'m-row',n:'lunch',pending:true,kcal:0,p:0,c:0,f:0,at:'2026-10-18T15:00:00Z'}])]];
const probe=`(function(){var R={},pushes=0;
 fetch=function(u){if(String(u)==='push-logs')pushes++;return Promise.resolve({ok:false,status:503,json:function(){return Promise.resolve(null)}})};
 setTimeout=function(){return 1}; // no retries or polls run inside the probe
 var L=function(d){return JSON.parse(localStorage.getItem('dj-foodlog-'+(d||'${D}'))||'[]')};
 // 1. picking stages: no meal, no push; the typed text prefills the description
 document.getElementById('mealText').value='chipotle bowl';
 onFoodPhotoPicked({files:[{}]});
 R.stagedNoMeal=L().length===1;R.stagedNoPush=pushes===0;var h=document.getElementById('mealStage').innerHTML;
 R.stageHtml=h.indexOf('chipotle bowl')>=0&&h.indexOf("placeholder=\\"Describe it (optional): brand, portion, what&#39;s in it\\"")>=0
  &&h.indexOf('onclick="addStagedMeal()"')>=0&&h.indexOf('onclick="cancelStage()"')>=0&&/aria-label="Cancel — drop this photo"/.test(h)&&/alt="Photo 1 of 1"/.test(h);
 // the staged state survives a re-render (renderFoodLog never touches it)
 renderFoodLog();R.survives=document.getElementById('mealStage').innerHTML===h;
 // 2. Add: the meal carries the description, is photoQueued from creation, and is pushed
 document.getElementById('stageText').value='chipotle bowl, double chicken';addStagedMeal();
 var lg=L(),m=lg[lg.length-1];R.added=lg.length===2&&m.n==='chipotle bowl, double chicken'&&m.pending===true&&m.photoQueued===true;
 R.pushed=pushes===1;R.cleared=document.getElementById('mealStage').innerHTML===''&&document.getElementById('mealText').value==='';
 // 3. cancel leaves nothing behind
 onFoodPhotoPicked({files:[{},{}]});var n0=L().length,p0=pushes;cancelStage();
 R.cancelled=L().length===n0&&pushes===p0&&document.getElementById('mealStage').innerHTML===''&&_staged.length===0;
 // 4. the add-a-photo-to-a-row path is unchanged: no new meal, nothing staged
 pickFoodPhoto('m-row');onFoodPhotoPicked({files:[{}]});
 R.target=L().length===n0&&_staged.length===0&&_photoTarget===null&&_localThumbs.has('m-row');
 // 5. a food-update finds a meal re-dated by food-move after the count was written
 applySharedEntries([{id:'mv-1',type:'food-move',date:'${Y}',from:'${D}',target:'m-row'},
  {id:'u-1',type:'food-update',date:'${D}',target:'m-row',kcal:700,p:40,c:80,f:20}]);
 var moved=L('${Y}').find(function(e){return e.id==='m-row'});R.redated=!!moved&&moved.kcal===700&&moved.pending===undefined;
 // 6. a typed inbox entry without a date fails loud
 applySharedEntries([{id:'u-nodate',type:'food-update',target:'m-row',kcal:1,p:1,c:1,f:1}]);
 // 7. the failsafe text: Claude hit its limit and backed off until a minute after the reset
 var now=Date.now(),reset=new Date(now+6*36e5),at=new Date(now+6*36e5+6e4);
 localStorage.setItem('dj-foodlog-${D}',JSON.stringify([{id:'m-p',n:'shake',pending:true,kcal:0,p:0,c:0,f:0,at:'2026-10-18T15:00:00Z'}]));
 localStorage.setItem('af-state',JSON.stringify({v:3,lastRun:'2026-10-18T15:00:00Z',lastResult:'estimator-error',filled:[],skipped:[],
  error:"claude error: You've hit your weekly limit · resets 7am (America/Toronto)",failures:1,limit:true,limitReset:reset.toISOString(),autoRetryAt:at.toISOString()}));
 renderFoodLog();R.card=document.getElementById('logTotals').innerHTML;R.row=document.getElementById('logList').innerHTML;
 R.wantCard='Claude limit hit · local estimate (≈) until ~'+fmtClock(reset.getTime());R.wantRow='Claude count failed: weekly limit · retrying ~'+fmtClock(at.getTime())+' · Count now';
 // a non-limit error says the reason and the retry time
 localStorage.setItem('af-state',JSON.stringify({v:3,lastRun:'2026-10-18T15:00:00Z',lastResult:'estimator-error',filled:[],skipped:[],error:'claude timed out after 600s',failures:2,limit:false,limitReset:null,autoRetryAt:at.toISOString()}));
 renderFoodLog();R.card2=document.getElementById('logTotals').innerHTML;R.want2='Claude count failed — claude timed out after 600s · local estimate (≈) · retrying ~'+fmtClock(at.getTime());
 // a running count is healthy on the strip
 R.runningOk=AUTOFILL_OK.indexOf('running')>=0&&afSummary({lastResult:'running'})==='counting…';
 return R})()`;
const n=run(MOD,2026,9,18,{seed,patch:SRV,probe});
if(n.fatal){ok(false,'threw '+n.fatal.split('\n')[0]);return}
const R=n.probe;
ok(R.stagedNoMeal&&R.stagedNoPush,'picking photos stages them: no meal, no push');
ok(R.stageHtml,'the staging panel shows the thumbnail, the description prefilled from the meal box, Add and a labelled ✕');
ok(R.survives,'the staged panel survives a re-render of the meal list');
ok(R.added&&R.pushed&&R.cleared,'"Add meal" creates the meal with the description, photoQueued from creation, pushes it, and clears the panel');
ok(R.cancelled,'✕ leaves nothing behind (no meal, no push)');
ok(R.target,'adding a photo to an existing meal row is unchanged (no new meal, nothing staged)');
ok(R.redated,'a food-update finds a meal re-dated by food-move and counts it');
ok(n.errors.some(e=>/food-update u-nodate has no valid date/.test(e)),'a typed inbox entry without a date fails loud');
ok(R.card.indexOf(R.wantCard)>=0,'Today card: "'+R.wantCard+'"');
ok(R.row.indexOf(R.wantRow)>=0,'meal row: "'+R.wantRow+'"');
ok(R.card2.indexOf(R.want2)>=0,'another error says the reason and the retry time');
ok(R.runningOk,'a running count is healthy on the status strip ("counting…")');
};

/* Public harness section — v175: the phone tells the PC what it did with each inbox entry, and its ledger stops
   growing forever. Root cause: the PC could see only "imported or not" (the ledger), never "rejected" or "waiting",
   and the ledger kept every id ever sent. (1) every result path writes one dj-inbox-status row (applied, superseded,
   waiting, rejected), and the row's time stays while its state does not change; (2) rows whose entry left the inbox
   are dropped; (3) a ledger from before v175 (a list) converts on first read; (4) an id leaves the ledger only once
   its entry has left shared-log.json AND it is older than INBOX_LEDGER_KEEP_DAYS, and a replay of the inbox after
   that changes nothing. */
module.exports=({run,ok,MOD})=>{
console.log('\n=== P66. Inbox status rows + ledger compaction (v175) ===');
const probe=`(function(){var R={};var T=localDayKey(),F=todayKey();
 var st=function(){return JSON.parse(localStorage.getItem(INBOX_STATUS_KEY)||'{}')};
 var L=function(k){return JSON.parse(localStorage.getItem(k)||'[]')};
 localStorage.setItem('dj-bw-log',JSON.stringify([{d:T,w:170}]));
 var batch=[
  {id:'s-ok',date:F,n:'oats',kcal:400,p:20,c:60,f:8},
  {id:'s-sup',type:'weigh',date:T,w:171},
  {id:'s-new',type:'brand-new-type',date:T},
  {id:'s-nodate',type:'cardio',activity:'Bike',min:10},
  {id:'s-bad',type:'weigh',date:T,w:-3}];
 applySharedEntries(batch);var a=st();R.first=a;
 R.ledgerFirst=JSON.parse(localStorage.getItem(IMPORTED_KEY));
 // (1b) the next sync: the waiting row keeps its time
 // (entries not in the ledger are looked at on every sync: the waiting one and the one without a date)
 var b=st();b['s-nodate'].at='2026-01-01T00:00:00.000Z';b['s-new'].at='2026-01-01T00:00:00.000Z';b['s-new'].state='applied';localStorage.setItem(INBOX_STATUS_KEY,JSON.stringify(b));
 applySharedEntries(batch);var c=st();R.keptAt=c['s-nodate'].at==='2026-01-01T00:00:00.000Z';R.newAt=c['s-new'].at!=='2026-01-01T00:00:00.000Z'&&c['s-new'].state==='waiting';
 // (2) entries leave the inbox: their rows go
 applySharedEntries([batch[0]]);R.afterLeave=Object.keys(st()).sort();
 // (3) a ledger from before v175: a list of ids
 localStorage.setItem(IMPORTED_KEY,JSON.stringify(['old-1','old-2','s-ok']));_lsMemo.clear();
 R.legacyIds=importedIds().sort();
 applySharedEntries([batch[0]]);R.converted=JSON.parse(localStorage.getItem(IMPORTED_KEY));
 // (4) ageing: an id gone from the file and older than the keep window leaves; one still in the file stays
 var old=new Date();old.setDate(old.getDate()-INBOX_LEDGER_KEEP_DAYS-1);var od=fmtDayKey(old);
 var edge=new Date();edge.setDate(edge.getDate()-INBOX_LEDGER_KEEP_DAYS+1);var ed=fmtDayKey(edge);
 localStorage.setItem(IMPORTED_KEY,JSON.stringify({'gone-old':od,'gone-recent':ed,'s-ok':od}));_lsMemo.clear();
 var meals=L('dj-foodlog-'+F).length;
 var out=applySharedEntries([batch[0]]);R.compacted=JSON.parse(localStorage.getItem(IMPORTED_KEY));R.ledgerSize=out.ledgerSize;
 applySharedEntries([batch[0]]);R.replayMeals=L('dj-foodlog-'+F).length-meals;
 return R})()`;
const n=run(MOD,2026,9,26,{probe,seed:[['dj-seeded','x']]});
if(n.fatal){ok(false,'threw '+n.fatal.split('\n')[0]);return}
const R=n.probe,J=JSON.stringify,S=R.first;
const want={'s-ok':'applied','s-sup':'superseded','s-new':'waiting','s-nodate':'rejected','s-bad':'rejected'};
ok(Object.keys(want).every(k=>S[k]&&S[k].state===want[k]&&typeof S[k].at=='string'),'(1) one status row per result: applied, superseded, waiting, rejected '+J(S));
ok(/newer app/.test((S['s-new']||{}).why||'')&&/date/.test((S['s-nodate']||{}).why||'')&&/malformed/.test((S['s-bad']||{}).why||''),'(1) each row says why');
ok(R.ledgerFirst&&!Array.isArray(R.ledgerFirst)&&R.ledgerFirst['s-ok']===R.ledgerFirst['s-bad']&&!('s-new' in R.ledgerFirst),'the ledger is {id: day}; a waiting entry is not in it '+J(R.ledgerFirst));
ok(R.keptAt,'(1) a row keeps its time while its state stays the same');
ok(R.newAt,'(1) a row whose state changes is re-stamped');
ok(J(R.afterLeave)===J(['s-ok']),'(2) rows whose entry left the inbox are dropped '+J(R.afterLeave));
ok(J(R.legacyIds)===J(['old-1','old-2','s-ok'])&&R.converted&&!Array.isArray(R.converted)&&J(Object.keys(R.converted).sort())===J(['old-1','old-2','s-ok']),'(3) a list ledger converts on first read, every id kept '+J(R.converted));
ok(R.compacted&&!('gone-old' in R.compacted)&&('gone-recent' in R.compacted)&&('s-ok' in R.compacted)&&R.ledgerSize===2,'(4) only an id gone from the inbox and older than INBOX_LEDGER_KEEP_DAYS leaves the ledger '+J(R.compacted));
ok(R.replayMeals===0,'(4) a replay after compaction changes nothing');
};

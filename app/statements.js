/* app/statements.js — monthly totals from the owner's own statement downloads (v210 feed, v211 view), for the Money tab. A
   separate program on the PC works them out and writes one feed file; serve.py checks its shape and hands it over (GET
   statements.json). The feed holds totals per month and category, never a payment, a merchant or an account.
   The last good copy is kept under `money-statements`, like money-state NOT a dj- key, so it never rides the device push
   (harness P93 fails if the key is renamed to one). A failed fetch keeps that copy and says why above it.
   v211 THE VIEW: a second view of the Money tab. The budget sheet owns the budgets and the month in progress; statements
   own what was really spent in a finished month. So the view has ONE headline spending figure, from the statements; the
   sheet's own total appears only inside the sentence that compares the two. For the chosen month the sheet summary is
   fetched only for its budgets and that sentence. A figure nobody has shows "—", never $0.00. */
const STATEMENTS_KEY='money-statements';
let _stErr='',_stBusy=false;
let _moneyView='month',_stMonth=null;   // which view of the tab is open; the month picked (null = the newest finished one)
let _stSheets={};                       // the sheet's month summaries read since the tab opened: month -> {summary} | {err:true} | {loading:true}

function loadStatementsState(){return readCache(STATEMENTS_KEY)}
const STATEMENTS_ERR={
 'not-configured':'The statement totals are not set up on the PC yet.',
 'config-error':'The PC\'s settings for the statement totals are broken',
 'no-feed':'The PC has no statement totals yet. They appear after the first import there.',
 'bad-feed':'The PC\'s statement totals could not be read'};
/* reply = the server's answer, null = no answer at all, {} = an answer that is not ours (a server from before v210). */
function statementsErrText(reply){
 if(!reply)return 'Couldn\'t reach the PC — is Tailscale on?';
 const t=STATEMENTS_ERR[reply.state];
 return t?t+(reply.error?': '+reply.error:''):'The PC\'s server does not send statement totals yet (it needs a restart).'}
function fetchStatements(){
 if(!serverHas('statements')||_stBusy)return Promise.resolve(null);
 _stBusy=true;
 return fetch('statements.json',{cache:'no-store',headers:CLIENT_HEADERS})
  .then(r=>r.json().catch(()=>({})))
  .then(j=>{
   if(j&&j.ok&&j.feed){_stErr='';lsSet(STATEMENTS_KEY,JSON.stringify({fetchedAt:new Date().toISOString(),feed:j.feed}))}
   else _stErr=statementsErrText(j||{});
   return j})
  .catch(()=>{_stErr=statementsErrText(null);return null})
  .finally(()=>{_stBusy=false;renderStatements()})}
/* The sheet's summary for one month (its budgets, and its own total for the comparison). Kept for as long as the tab is
   open, in memory only. */
function fetchStatementBudgets(month){
 if(!month||!serverHas('money')||(_stSheets[month]&&!_stSheets[month].err))return Promise.resolve(null);
 const sheets=_stSheets;sheets[month]={loading:true};
 return fetch('money.json?month='+month,{cache:'no-store',headers:CLIENT_HEADERS})
  .then(r=>r.json())
  .then(j=>{sheets[month]=j&&j.ok&&j.summary?{summary:j.summary}:{err:true}})
  .catch(()=>{sheets[month]={err:true}})
  .finally(()=>renderStatements())}

/* ── the view ── */
const fmtCents=c=>fmtMoney(c==null?null:c/100);
function stMonthName(m,short){return new Date(+m.slice(0,4),+m.slice(5)-1,1).toLocaleDateString('en-CA',{month:short?'short':'long',year:'numeric'})}
/* The month shown: the one picked while the feed still has it, else the newest finished one, else the newest. */
function stPickMonth(feed,picked){const ms=(feed&&feed.months||[]).slice().reverse();
 return ms.find(m=>m.month===picked)||ms.find(m=>m.status==='complete')||ms[0]||null}
function stStatusText(m,today){
 if(m.status==='complete')return 'Complete month.';
 const n=m.accountsMissing;
 return 'Partial month: '+(n?`the downloads of ${n} account${n===1?' do':'s do'} not cover all of it`:m.month===today.slice(0,7)?'it is not over':'not finished')+'. It is left out of every average.'}
/* The one sentence where the sheet's own total appears, as a difference between two records of the same month. */
function stSheetLine(m,sum){
 if(!sum||sum.spent==null||m.status!=='complete')return '';
 const gap=m.spending-Math.round(sum.spent*100);
 return `<div class="small" style="margin-top:6px">Sheet log for this month: ${fmtMoney(sum.spent)}. Statements: ${fmtCents(m.spending)}. ${
  gap>0?fmtCents(gap)+' was not in the sheet log.':gap<0?fmtCents(-gap)+' more is in the sheet log than on the statements.':'They agree.'}</div>`}
function stRow(name,value,sub){return `<div class="mrow"><span>${escHtml(name)}${sub?`<br><span class="small">${escHtml(sub)}</span>`:''}</span><b>${value}</b></div>`}
function stBar(label,cents,of,col){const w=of>0&&cents>0?Math.min(100,Math.round(cents/of*100)):0;
 return `<div class="sb"><div class="sbt"><span style="color:var(--mu)">${escHtml(label)}</span><span><b>${fmtCents(cents)}</b><span style="color:var(--mu)"> · ${w}%</span></span></div><div class="sbg"><div class="sbf" style="width:${w}%;background:var(--${col})"></div></div></div>`}

/* Pure: (kept feed, the month's sheet entry from _stSheets, error text, busy, today, picked month) → HTML, so the harness can
   render fixtures. */
function statementsHTML(st,sheet,err,busy,today,picked){
 const errLine=err?`<div class="small" style="color:var(--ye);margin-bottom:8px">⚠ ${escHtml(err)}</div>`:'';
 const f=st&&st.feed,m=stPickMonth(f,picked);
 if(!m)return `<div class="card">${errLine}<div class="small">${busy?'Loading the statement totals…':f?'No months yet. They appear after the first import on the PC.':err?'Nothing cached yet.':'Open this tab with the PC reachable to load the statement totals.'}</div></div>`;
 const sum=sheet&&sheet.summary||null,key=n=>String(n).trim().toLowerCase();
 const budgets=new Map((sum&&sum.categories||[]).map(c=>[key(c.name),c.budget])),budget=n=>{const b=budgets.get(key(n));return b==null?null:Math.round(b*100)};
 const months=f.months.slice().reverse().map(x=>`<option value="${x.month}"${x===m?' selected':''}>${escHtml(stMonthName(x.month))}${x.status==='complete'?'':' (partial)'}</option>`).join('');
 const u=m.uncategorised,rate=m.savingsRate==null?'—':(m.savingsRate*100).toFixed(1)+'%';
 const cats=m.categories.map(c=>{const b=budget(c.name),o=b!=null&&c.amount>b;
  return `<div class="mrow"><span>${escHtml(c.name)}</span><span><b style="color:${o?'var(--rd)':'var(--tx)'}">${fmtCents(c.amount)}</b><span style="color:var(--mu)"> / ${fmtCents(b)}</span>${o?' <span class="over">over</span>':''}</span></div>`}).join('');
 const none=sum?m.categories.filter(c=>!budgets.has(key(c.name))).map(c=>c.name):[];
 const budgetNote=sum?(none.length?'No budget in the sheet: '+none.join(', ')+'.':''):sheet&&sheet.err?'The sheet\'s budgets for this month could not be read, so they show as —.':'Loading the sheet\'s budgets…';
 const t=f.typical,p=f.plan;
 const typ=t?`<div class="small" style="margin-bottom:6px">The middle figure of ${escHtml(t.months.map(x=>stMonthName(x,true)).join(', '))}. The suggestion is that figure rounded up to the next $10. The budgets themselves stay in the sheet.</div>`+
   t.categories.map(c=>stRow(c.name,fmtCents(c.median),`suggested ${fmtCents(c.suggested)} · sheet ${fmtCents(budget(c.name))}`)).join('')
  :'<div class="empty">Not enough complete months yet.</div>';
 const gap=p&&p.gap;
 const plan=p?`<div class="sb"><div class="sbt"><span style="color:var(--mu)">${escHtml(p.goal)}</span><span><b>${fmtCents(p.saved)}</b><span style="color:var(--mu)"> / ${fmtCents(p.target)}</span></span></div><div class="sbg"><div class="sbf" style="width:${Math.min(100,Math.max(0,Math.round(p.saved/p.target*100)))}%;background:var(--gr)"></div></div></div>`+
   stRow('Needed each month',fmtCents(p.needPerMonth))+stRow('Typically left each month',fmtCents(p.typicalSurplus))+
   (gap==null?'':`<div class="mrow"><span>${gap>0?'Short each month':'To spare each month'}</span><b style="color:${gap>0?'var(--rd)':'var(--gr)'}">${fmtCents(Math.abs(gap))}</b></div>`)+
   stRow('Reached',p.reachedMonth?escHtml(stMonthName(p.reachedMonth)):'—')+'<div class="small" style="margin-top:6px">At the typical amount left. No growth is assumed.</div>'
  :'<div class="empty">No savings goal is set on the PC.</div>';
 return `<div class="card">${errLine}
  <label class="vh" for="stMonth">Month</label><select id="stMonth" class="inp" style="width:100%;margin-bottom:12px" onchange="setStatementsMonth(this.value)">${months}</select>
  <div class="stitle" style="color:var(--accent)">Spending</div>
  <div style="font-size:30px;font-weight:800" data-headline="spending">${fmtCents(m.spending)}</div>
  <div class="small">${escHtml(stStatusText(m,today))}</div>${stSheetLine(m,sum)}
  <div style="margin-top:8px">${stRow('Income',fmtCents(m.income))}${stRow('Income minus spending',fmtCents(m.net))}${stRow('Savings rate',rate)}${stRow('Moved to savings',fmtCents(m.savedIn))}${m.savedOut?stRow('Taken out of savings',fmtCents(m.savedOut)):''}</div>
  ${u.in?`<div class="small" style="color:var(--ye);margin-top:6px">⚠ ${fmtCents(u.in)} came in that is not sorted yet. It is in no total.</div>`:''}</div>
 <div class="card"><div class="stitle" style="color:var(--accent)">By category</div>${cats||'<div class="empty">Nothing spent.</div>'}${
  u.amount?`<div class="mrow"><span>Uncategorised<br><span class="small">not sorted yet, counted in spending</span></span><b>${fmtCents(u.amount)}</b></div>`:''}${
  budgetNote?`<div class="small" style="margin-top:6px">${escHtml(budgetNote)}</div>`:''}</div>
 <div class="card"><div class="stitle" style="color:var(--pu)">Fixed and variable</div>${stBar('Fixed bills',m.fixed,m.spending,'pu')}${stBar('Variable',m.variable,m.spending,'accent')}${u.amount?stBar('Uncategorised',u.amount,m.spending,'ye'):''}</div>
 <div class="card"><div class="stitle" style="color:var(--or)">Typical month</div>${typ}</div>
 <div class="card"><div class="stitle" style="color:var(--gr)">Savings plan</div>${plan}</div>
 <div class="card"><div class="small">${f.needsYou?`<b style="color:var(--tx)">${f.needsYou} transaction${f.needsYou===1?' needs':'s need'} you on the PC.</b> `:'Nothing needs you on the PC. '}Feed written ${agoTxt(f.generatedAt)}${busy?' · refreshing…':st.fetchedAt?' · read '+agoTxt(st.fetchedAt):''}.${
  f.otherCurrencies.map(c=>`<br>${escHtml(c.currency)}, not converted and in no total: ${escHtml((c.out/100).toFixed(2))} out, ${escHtml((c.in/100).toFixed(2))} in.`).join('')}</div></div>`}

/* The switch at the top of the tab and the view it opens. Without SERVER.statements there is no switch and the tab is as it
   was. The Car and budget cards keep their place in "This month". */
function renderStatements(){const seg=$('moneySeg'),el=$('statementsBody');if(!seg||!el)return;
 const has=serverHas('statements'),on=has&&_moneyView==='statements';
 seg.style.display=has?'':'none';
 if(has)seg.innerHTML=[['month','This month'],['statements','Statements']].map(([v,t])=>`<button type="button" class="${_moneyView===v?'on':''}" aria-pressed="${_moneyView===v}" onclick="setMoneyView('${v}')">${t}</button>`).join('');
 $('carBody').style.display=$('moneyBody').style.display=on?'none':'';el.style.display=on?'':'none';
 if(!on)return;
 const st=loadStatementsState(),m=stPickMonth(st&&st.feed,_stMonth);
 el.innerHTML=statementsHTML(st,m&&_stSheets[m.month],_stErr,_stBusy,localDayKey(),_stMonth);
 if(m&&!_stSheets[m.month])fetchStatementBudgets(m.month)}
function setMoneyView(v){_moneyView=v;renderStatements()}
function setStatementsMonth(m){_stMonth=m;renderStatements()}
function openStatements(){_stSheets={};renderStatements();return fetchStatements()}

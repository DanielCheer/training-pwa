/* Money tab (v128) — a READ-ONLY view of DJ's budget Google Sheet, which stays the source of truth.
   serve.py proxies GET money.json → the sheet's web app (budget-apps-script.gs); the URL + key never reach
   the phone. Everything shown comes from that summary: the eat-out weekdays, the category list, budgets and
   debts are read from sheet cells, never written here.
   The last good copy is kept under `money-state` — deliberately NOT a dj- key, so finances never ride the
   device-logs push. A failed fetch shows the error line above the cached copy, labelled with its age; it
   never renders zeros in place of numbers it doesn't have (blank sheet cells arrive as null → "—"). */
const MONEY_KEY='money-state';
let _moneyErr='',_moneyBusy=false;

function loadMoneyState(){try{return JSON.parse(localStorage.getItem(MONEY_KEY)||'null')}catch(e){return null}}
function fmtMoney(v){return v==null||!isFinite(v)?'—':(v<0?'−':'')+'$'+Math.abs(v).toLocaleString('en-CA',{minimumFractionDigits:2,maximumFractionDigits:2})}
function moneyMonthNow(){return localDayKey().slice(0,7)}
function moneyErrText(state,error){
 if(state==='not-configured')return 'The budget sheet isn\'t connected on the PC yet.';
 if(state==='config-error')return 'The PC\'s budget settings file is broken: '+(error||'');
 if(state==='upstream-error')return 'Couldn\'t read the budget sheet: '+(error||'unknown error');
 return 'Couldn\'t reach the PC — is Tailscale on?'}

function fetchMoney(){
 if(!serverHas('money')||_moneyBusy)return Promise.resolve(null);
 _moneyBusy=true;renderMoney();
 return fetch('money.json?month='+moneyMonthNow(),{cache:'no-store',headers:CLIENT_HEADERS})
  .then(r=>r.json().catch(()=>({ok:false})))
  .then(j=>{
   if(j&&j.ok&&j.summary){_moneyErr='';lsSet(MONEY_KEY,JSON.stringify({fetchedAt:j.fetchedAt,summary:j.summary}))}
   else _moneyErr=moneyErrText(j&&j.state,j&&j.error);
   return j})
  .catch(()=>{_moneyErr=moneyErrText(null);return null})
  .finally(()=>{_moneyBusy=false;renderMoney()})}

/* Month calendar: weeks start at DAYS[0].k (the program's own week). Planned eat-out weekdays are outlined,
   occasional ones dashed, a day with eat-out spending is filled with the amount — in the warning colour when
   it falls on a weekday the sheet doesn't plan for. */
function moneyCalendarHTML(month,eo,today){
 const keys=DAYS.map(d=>d.k),p=month.split('-'),y=+p[0],m=+p[1];
 const nDays=new Date(y,m,0).getDate(),first=month+'-01';
 const spend={};(eo.entries||[]).forEach(e=>{spend[e.date]=(spend[e.date]||0)+e.amount});
 const lead=keys.indexOf(wdKeyOf(first));
 const cells=[];for(let i=0;i<lead;i++)cells.push('<div></div>');
 for(let d=1;d<=nDays;d++){
  const dk=month+'-'+String(d).padStart(2,'0'),wd=wdKeyOf(dk);
  const plan=(eo.days||[]).includes(wd),occ=(eo.occasional||[]).includes(wd),amt=spend[dk];
  const off=amt!=null&&!plan&&!occ;
  const bd=plan?'2px solid var(--cy)':occ?'2px dashed var(--cy)':'1px solid var(--bd)';
  const bg=amt!=null?(off?'var(--ye)':'var(--cy)'):'transparent';
  const col=amt!=null?'var(--on-accent)':(dk===today?'var(--tx)':'var(--mu)');
  cells.push(`<div class="mcal-d${dk===today?' today':''}${off?' off':''}${plan?' plan':''}${occ?' occ':''}" data-d="${dk}" style="border:${bd};background:${bg};color:${col}"><b>${d}</b>${amt!=null?`<span>$${Math.round(amt)}</span>`:''}</div>`)}
 const head=DAYS.map(x=>`<div class="mcal-h">${x.l.slice(0,2)}</div>`).join('');
 return `<div class="mcal">${head}${cells.join('')}</div>`}

/* Pure: (cached state, error text, busy, today) → HTML. Kept separate from the DOM so the harness can
   render fixtures. */
function moneyHTML(st,err,busy,today){
 const errLine=err?`<div class="small" style="color:var(--ye);margin-bottom:8px">⚠ ${escHtml(err)}</div>`:'';
 if(!st||!st.summary)return `<div class="card">${errLine}<div class="small">${busy?'Loading the budget sheet…':err?'Nothing cached yet.':'Open this tab with the PC reachable to load the budget.'}</div></div>`;
 const s=st.summary,eo=s.eatingOut||{},mo=new Date(+s.month.slice(0,4),+s.month.slice(5)-1,1).toLocaleDateString('en-CA',{month:'long',year:'numeric'});
 const asOf=`<div class="small" style="margin-bottom:10px">${escHtml(mo)} · ${busy?'refreshing…':'as of '+agoTxt(st.fetchedAt)}</div>`;
 const pct=(a,b)=>a!=null&&b?Math.min(100,Math.round(a/b*100)):0;
 const over=eo.actual!=null&&eo.budget!=null&&eo.actual>eo.budget;
 const left=s.leftOver;
 const days=(eo.days||[]).map(k=>k[0].toUpperCase()+k.slice(1)).join(' + ')+((eo.occasional||[]).length?', sometimes '+eo.occasional.map(k=>k[0].toUpperCase()+k.slice(1)).join('/'):'');
 const cats=(s.categories||[]).map(c=>{const o=c.actual!=null&&c.budget!=null&&c.actual>c.budget;
  return `<div class="mrow"><span>${escHtml(c.name)}</span><span><b style="color:${o?'var(--rd)':'var(--tx)'}">${fmtMoney(c.actual)}</b><span style="color:var(--mu)"> / ${fmtMoney(c.budget)}</span></span></div>`}).join('');
 const debts=(s.debts||[]).map(d=>`<div class="mrow"><span>${escHtml(d.name)}<br><span class="small">${d.rate!=null?d.rate+'% · ':''}${fmtMoney(d.monthly)}/mo${d.months!=null?' · '+escHtml(d.months)+(/^\d+$/.test(d.months)?' months left':''):''}</span></span><b>${fmtMoney(d.balance)}</b></div>`).join('');
 const warn=(s.errors||[]).length?`<div class="small" style="color:var(--ye);margin-top:6px">⚠ ${s.errors.length} sheet cell${s.errors.length==1?'':'s'} unreadable: ${escHtml(s.errors.join('; '))}</div>`:'';
 return `${errLine}
 <div class="card">${asOf}
  <div class="stitle" style="color:var(--gr)">Left this month</div>
  <div style="font-size:30px;font-weight:800;color:${left!=null&&left<0?'var(--rd)':'var(--gr)'}">${fmtMoney(left)}</div>
  <div class="small">${fmtMoney(s.income)} in · ${fmtMoney(s.spent)} spent</div>${warn}</div>
 <div class="card">
  <div class="stitle" style="color:var(--or)">Eating out</div>
  <div class="sb"><div class="sbt"><span style="color:var(--mu)">${escHtml(eo.category||'')}</span><span><b style="color:${over?'var(--rd)':'var(--or)'}">${fmtMoney(eo.actual)}</b><span style="color:var(--mu)"> / ${fmtMoney(eo.budget)}</span></span></div>
   <div class="sbg"><div class="sbf" style="width:${pct(eo.actual,eo.budget)}%;background:${over?'var(--rd)':'var(--or)'}"></div></div></div>
  <div class="small" style="margin-bottom:8px">Plan: ${escHtml(days||'—')}${eo.perDay!=null?' · ~'+fmtMoney(eo.perDay)+'/day':''}</div>
  ${moneyCalendarHTML(s.month,eo,today)}
  <div class="small" style="margin-top:6px"><span style="color:var(--cy)">▢</span> eat-out day · <span style="color:var(--cy)">┅</span> sometimes · <span style="color:var(--ye)">■</span> spent on an off day</div></div>
 <div class="card"><div class="stitle" style="color:var(--pu)">Debts</div>${debts||'<div class="small">None listed.</div>'}</div>
 <div class="card"><div class="stitle" style="color:var(--cy)">This month by category</div>${cats}</div>`}

function renderMoney(){const el=$("moneyBody");if(!el)return;el.innerHTML=moneyHTML(loadMoneyState(),_moneyErr,_moneyBusy,localDayKey());renderCar()} // v149: the Car card rides the same summary (app/car.js)
function openMoney(){renderMoney();fetchMoney()}
{const b=$("navMoney");if(b&&serverHas('money'))b.style.display=''}

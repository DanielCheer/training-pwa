/* app/statements.js — monthly totals from the owner's own statement downloads (v210), for the Money tab. A separate
   program on the PC works them out and writes one feed file; serve.py checks its shape and hands it over (GET
   statements.json). The feed holds totals per month and category, never a payment, a merchant or an account.
   The last good copy is kept under `money-statements`, like money-state NOT a dj- key, so it never rides the device push
   (harness P93 fails if the key is renamed to one). A failed fetch keeps that copy and says why above it. */
const STATEMENTS_KEY='money-statements';
let _stErr='',_stBusy=false;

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
  .finally(()=>{_stBusy=false;renderMoney()})}

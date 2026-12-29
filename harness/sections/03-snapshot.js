/* Public harness section — render snapshot. Captures what the app renders (timeline, phase row,
   banner, week list, Fuel numbers, every day tab's focus/meta/note/tabs/content) at fixed pinned
   dates and compares it with the saved baseline for the active data set:
     demo data       → harness/baseline/demo.json            (committed)
     private overlay → <private>/harness/baseline/snapshot.json
   Any difference fails. After an INTENDED change, re-run with --rebaseline and review the diff.
   v167: the snapshot holds normRender()ed markup (inline style values dropped, display:none kept), so it
   proves structure and text; styling is section 62's job. */
module.exports=({run,ok,fs,path,DIR,PRIV,OVERLAY,REBASELINE,MOD,normRender})=>{
console.log('\n=== P3. Render snapshot vs baseline ===');
// the normaliser itself: style values go, display:none stays, nothing else moves
ok(normRender('<b class="on" style="color:var(--accent);font-weight:800">x</b>')==='<b class="on">x</b>','normRender drops a style value and keeps the class');
ok(normRender('<div id="a" style="position:fixed; display: none ;top:0">')==='<div id="a" style="display:none">'&&normRender("<i style='display:none'>")==='<i style="display:none">','normRender keeps display:none (behaviour), in either quote style');
ok(normRender('<div style="display:flex">')==='<div>'&&normRender('<p data-style="x" title="a">s</p>')==='<p data-style="x" title="a">s</p>','normRender drops display:flex too and leaves other attributes alone');
const norm=x=>typeof x==='string'?normRender(x):Array.isArray(x)?x.map(norm):x&&typeof x==='object'?Object.fromEntries(Object.entries(x).map(([k,v])=>[k,norm(v)])):x;
const file=OVERLAY?path.join(PRIV,'harness','baseline','snapshot.json'):path.join(DIR,'harness','baseline','demo.json');
const pins=[[2026,6,25],[2026,8,20],[2026,9,26],[2027,0,10]];
const snap={};
for(const [y,m,d] of pins){const n=run(MOD,y,m,d,{});const k=y+'-'+(m+1)+'-'+d;
 snap[k]=n.fatal?{fatal:n.fatal.split('\n')[0]}:norm({phase:n.cap.phase,phasesD:n.cap.phasesD,ids:n.cap.ids,days:n.cap.days,errors:n.errors})}
if(REBASELINE){
 fs.mkdirSync(path.dirname(file),{recursive:true});
 fs.writeFileSync(file,JSON.stringify(snap,null,1)+'\n');
 ok(true,'baseline rewritten: '+file);return}
if(!fs.existsSync(file)){ok(false,'no snapshot baseline at '+file+' — run with --rebaseline once, then commit/keep it');return}
const base=JSON.parse(fs.readFileSync(file,'utf8')); // stored normalised (v167 rebaseline): a styled baseline fails on purpose
for(const k of Object.keys(snap)){
 const a=base[k],b=snap[k],diffs=[];
 const walk=(x,y,p)=>{if(diffs.length>4)return;
  if(x&&y&&typeof x=='object'&&typeof y=='object'){for(const kk of new Set([...Object.keys(x),...Object.keys(y)]))walk(x[kk],y[kk],p+'.'+kk)}
  else if(JSON.stringify(x)!==JSON.stringify(y))diffs.push(p)};
 walk(a,b,k);
 ok(!diffs.length,k+': render matches the baseline'+(diffs.length?' — differs at '+diffs.join(', '):''));
}
};

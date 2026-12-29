/* Public harness section — v201: the "3D form" button on mapped exercise cards. Checked: with no index (the harness has
   no server, like a phone whose PC has not fetched the pack) every card renders byte-for-byte what v200 rendered; with
   an index, a mapped + installed exercise gets the button right after its diagram and before its video link, while an
   unmapped one, or a mapped one that is not installed, is unchanged; a wrong-shaped index (the other body, a bad file
   path, a bad id) installs nothing; cards already on screen get the same button in place when the index lands; one
   player at a time (opening a second card disposes the first; the button toggles it; closing the card, a re-render,
   leaving the page and the app going to the background each dispose it; coming back re-opens it); an import failure,
   no WebGL or a failed load leave the card as it was plus one muted "3D demo unavailable: …" line, and a later tap can
   succeed; pause and half speed; the credit names the upstream from config; sanityCheck refuses a non-program name and a
   non-id; a program file without the optional global still runs. The real player, on a real phone, is checked by hand. */
module.exports=async({run,ok,MOD})=>{
console.log('\n=== P86. 3D form demos on the exercise cards (v201) ===');
const J=JSON.stringify,settle=async()=>{for(let i=0;i<20;i++)await new Promise(r=>setImmediate(r))};
const BTN='${form3dBtnHtml(e.n,id)}';
// v200's exRow, for the byte comparison: the same files with the one new call taken out
const v200=s=>s.includes(BTN)?s.replace(BTN,''):s;
const cards=`(function(){var R={};R.names=Object.keys(PROGRAM_FORM3D);R.n1=R.names[0];R.i1=PROGRAM_FORM3D[R.n1];
 R.n0=Object.keys(LD_BY_NAME).filter(function(n){return !PROGRAM_FORM3D[n]})[0];R.n2=R.names.filter(function(n){return PROGRAM_FORM3D[n]!==R.i1})[0];
 R.c1=exRow({n:R.n1,rx:['3x5']},0);R.c0=exRow({n:R.n0,rx:['3x5']},1);R.c2=exRow({n:R.n2,rx:['3x5']},2);R.day=day;R.sec=sec;R.inst=form3dInstalled();return R})()`;
const base=run(MOD,2026,11,29,{probe:cards,seed:[['dj-seeded','x']],patch:v200});
const none=run(MOD,2026,11,29,{probe:cards,seed:[['dj-seeded','x']]});
if(base.fatal||none.fatal){ok(false,'threw '+(base.fatal||none.fatal).split('\n')[0]);return}
const B=base.probe,N=none.probe;
ok(B.names.length>0&&!!B.n0&&!!B.n2,'the loaded program maps '+B.names.length+' exercises (first "'+B.n1+'" → '+B.i1+'), and has unmapped ones ("'+B.n0+'")');
ok(N.inst===false&&N.c1===B.c1&&N.c0===B.c0&&N.c2===B.c2,'no index (nothing fetched): every card is byte-for-byte the v200 card');
const ex=(id,extra)=>Object.assign({name:id,muscles:[{name:'Chest',share:1},{name:'Triceps',share:0.5}],mistakes:[{id:'flare',label:'Elbows flare out',region:'elbows'}],frames:90,fps:30,
 files:[['data/clips/'+id+'-male.bin',1000],['data/rigs/body-grip-male.json',300],['data/rigs/body-grip-male.bin',2000]]},extra||{});
const IX=id=>({commit:'c',sex:'male',exercises:{[id]:ex(id)},shared:[['data/skins/male.jpg',500]],code:[['player/index.js',100]]});
const probe=`(function(){var R={},J=JSON.stringify,base=${J(B)},IX=${J(IX(B.i1))},t=function(k,f){try{R[k]=f()}catch(e){R[k]='threw: '+String(e&&e.stack||e).split('\\n').slice(0,2).join(' | ')}};
 var bad=function(m){var x=JSON.parse(J(IX));m(x);return form3dUseIndex(x)};
 t('bad',function(){return [bad(function(x){x.sex='female'}),bad(function(x){x.exercises[base.i1].files[0][0]='../x.bin'}),bad(function(x){x.exercises['Bad Id']=x.exercises[base.i1]}),
  bad(function(x){x.exercises[base.i1].muscles=null}),bad(function(x){x.shared=[['.hidden.jpg',1]]}),form3dUseIndex(null),form3dInstalled()]});
 // the index lands while a card is on screen: the same button goes in before its video link
 var cap=[];document.getElementById('content').querySelectorAll=function(){return [{id:'ex-zz9',dataset:{n:base.n1},querySelector:function(q){return q==='.f3d'?null:{insertAdjacentHTML:function(p,h){cap.push([p,h,q])}}}},
  {id:'ex-zz8',dataset:{n:base.n0},querySelector:function(q){return q==='.f3d'?null:{insertAdjacentHTML:function(p,h){cap.push([p,h,q])}}}}]};
 // after the boot's own fetch has settled (the harness has no server: it installs nothing)
 form3dIndex().then(function(){t('use',function(){return form3dUseIndex(IX)});R.cap=cap;R.capWant=form3dBtnHtml(base.n1,'zz9');
  t('cards',function(){return {c1:exRow({n:base.n1,rx:['3x5']},0),c0:exRow({n:base.n0,rx:['3x5']},1),c2:exRow({n:base.n2,rx:['3x5']},2),id1:cardId(day,sec,0)}})});
 R.credit=form3dCredit();R.cr0=FORM3D.credits[0].name;
 // the player: a fake module that counts
 var P={made:0,loads:[],disposed:0,paused:0,played:0,urls:[],fail:null,loadFail:null};globalThis.__P=P;globalThis.__env=FORM3D_ENV;
 globalThis.__open=function(){return _f3d?_f3d.cardId:null};if(typeof scrollTo!='function')globalThis.scrollTo=function(){};
 FORM3D_ENV.webgl=function(){return true};document.baseURI='https://phone.example/app/';
 FORM3D_ENV.import=function(u){P.urls.push(u);if(P.fail)return Promise.reject(new Error(P.fail));return Promise.resolve({ExercisePlayer:function(canvas,opts){P.made++;P.opts=opts;this.speed=1;
  this.load=function(id,sex,op){P.loads.push([id,sex,op]);return P.loadFail?Promise.reject(new Error(P.loadFail)):Promise.resolve(true)};this.dispose=function(){P.disposed++};
  this.pause=function(){P.paused++};this.play=function(){P.played++}}})};
 ['A','B'].forEach(function(k){var c=document.getElementById('ex-'+k);c.dataset.n=base.n1;c.classList.add('open')});
 return R})()`;
const n=run(MOD,2026,11,29,{probe,seed:[['dj-seeded','x']]});
if(n.fatal){ok(false,'threw '+n.fatal.split('\n')[0]);return}
await settle();
const R=n.probe,C=n.ctx,P=C.__P,el=id=>C.document.getElementById(id);
C.URL=URL; // the sandbox's URL is a stub (createObjectURL only); the module URL needs the real resolver
ok(J(R.bad)===J([false,false,false,false,false,false,false]),'a wrong-shaped index installs nothing: the other body, a path that climbs or hides, a non-id, no muscles, a dot file, null ('+J(R.bad)+')');
const K=R.cards||{},btn=`<div class="f3d" id="f3d-${K.id1}"><button type="button" class="btn sec f3dbtn" id="f3db-${K.id1}" aria-expanded="false" onclick="event.stopPropagation();toggleForm3d('${K.id1}')">3D form</button><div class="small f3dmsg" id="f3dm-${K.id1}" role="status"></div></div>`;
ok(R.use===true&&K.c1===B.c1.replace(/(<div class="exb">\n  [^\n]*)\n/,(m,a)=>a+btn+'\n'),'mapped + installed: the card is the v200 card plus the "3D form" button right after its diagram, before the video link');
ok(K.c0===B.c0,'an unmapped exercise ("'+B.n0+'") is byte-for-byte the v200 card');
ok(K.c2===B.c2,'a mapped exercise whose id is not installed ("'+B.n2+'") is byte-for-byte the v200 card');
ok(J(R.cap)===J([['beforebegin',R.capWant,'.exb > .vbtn']]),'cards already on screen get the same button, in place before the video link, when the index lands (the unmapped one gets none)');
ok(R.credit==='3D: '+R.cr0+' (MIT)','the credit under the canvas comes from FORM3D.credits ("'+R.credit+'")');
// one player at a time
let a=C.openForm3d('A');await settle();
ok(await a===true&&P.made===1&&J(P.loads)===J([[B.i1,'male',[1,0.5]]])&&P.opts.data==='vendor/form3d/data'&&P.opts.background===null,'tapping the button imports the player once, loads the mapped clip with the male body and the catalogue shares ('+J(P.loads)+')');
ok(J(P.urls)===J(['https://phone.example/app/vendor/form3d/player/index.js']),'the module URL is resolved against the page, not app/form3d.js ('+J(P.urls)+')');
ok(el('f3db-A').textContent==='Hide 3D'&&el('f3dm-A').textContent==='Drag to turn it.','the button reads "Hide 3D" and the card says "Drag to turn it."');
await C.openForm3d('B');
ok(P.disposed===1&&P.made===2&&P.urls.length===1&&el('f3db-A').textContent==='3D form'&&el('f3dm-A').textContent==='','opening a second card disposes the first (one player at a time; the module is imported once)');
await C.toggleForm3d('B');
ok(P.disposed===2&&C.__open()===null&&el('f3db-B').textContent==='3D form','the button toggles its own demo off');
await C.openForm3d('A');C.tog('A');
ok(P.disposed===3,'closing the card disposes its demo');
C.document.getElementById('ex-A').classList.add('open');await C.openForm3d('A');C.nav('home');
ok(P.disposed===4,'leaving the Workout page disposes it');
await C.openForm3d('A');C.form3dHidden();
ok(P.disposed===5,'the app going to the background disposes it');
await C.form3dVisible();
ok(P.made===6&&C.__open()==='A','coming back to the foreground re-opens it in its card (still open)');
C.form3dSlow('A');C.form3dPause('A');
ok(el('f3ds-A').textContent==='Normal speed'&&el('f3dp-A').textContent==='Play'&&P.paused===1,'half speed and pause, each a button whose text says its state');
el('f3dc-A').isConnected=false;C.form3dGone();
ok(P.disposed===6,'a re-render that replaced its card disposes it');
// failures (a fresh app: the module was never imported): the card stays as it was plus one muted line
const m=run(MOD,2026,11,29,{probe,seed:[['dj-seeded','x']]});
if(m.fatal){ok(false,'threw '+m.fatal.split('\n')[0]);return}
await settle();
const M=m.ctx,Q=M.__P,el2=id=>M.document.getElementById(id);M.URL=URL;
Q.fail='Importing a module script failed.';
const f=await M.openForm3d('A');
ok(f===false&&M.__open()===null&&el2('f3dm-A').textContent==='3D demo unavailable: Importing a module script failed.'&&el2('f3db-A').textContent==='3D form','an import failure: "3D demo unavailable: <reason>", the button back to "3D form" (the diagram is never touched)');
Q.fail=null;
ok(await M.openForm3d('A')===true&&Q.urls.length===2,'a later tap can succeed (a failed import is not remembered)');
Q.loadFail='404 for vendor/form3d/data/clips/x-male.bin';const d0=Q.disposed;
ok(await M.openForm3d('B')===false&&Q.disposed===d0+2&&M.__open()===null&&el2('f3dm-B').textContent==='3D demo unavailable: 404 for vendor/form3d/data/clips/x-male.bin','a failed download disposes the player and names the file');
Q.loadFail=null;M.__env.webgl=()=>false;const made=Q.made;
ok(await M.openForm3d('A')===false&&Q.made===made&&el2('f3dm-A').textContent==='3D demo unavailable: this browser cannot draw 3D (no WebGL).','no WebGL: says so, makes nothing');
// sanityCheck and the optional global
const cfg=run(MOD,2026,11,29,{probe:'1',patch:s=>s.replace('const FORM3D_BY_NAME={','const FORM3D_BY_NAME={"Not A Program Lift":"x-y","'+B.n0.replace(/"/g,'\\"')+'":"Bad Id",')});
const errs=(cfg.fatal||'')+cfg.errors.join('\n');
ok(/FORM3D_BY_NAME "Not A Program Lift" is not a program exercise/.test(errs)&&/is not a catalogue id/.test(errs),'sanityCheck: a name that is no program exercise and a value that is no catalogue id are CONFIG ERRORs');
const off=run(MOD,2026,11,29,{probe:`[form3dId(${J(B.n1)}),Object.keys(PROGRAM_FORM3D).length]`,patch:s=>s.replace(/const FORM3D_BY_NAME=\{[\s\S]*?\n\};\n/,'')});
ok(!off.fatal&&!off.errors.length&&J(off.probe)===J([null,0]),'a program file without FORM3D_BY_NAME still runs: no demo anywhere, no error');
};

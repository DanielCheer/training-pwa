/* Public harness section — v203: the 3D demo's mistakes and muscles, and a custom exercise's own demo. Checked with a
   fake player that records its calls: the chips come from the catalogue entry ("Good form" + one per mistake, "All
   muscles" + one per muscle), each a button with its text and aria-pressed; a mistake chip calls compare with the
   mistake's id and region and says it in words, "Good form" calls compare(null); a muscle chip calls select (1-based,
   0 = all), and a tap on the body (onMuscle) presses the matching chip; labels are escaped. A custom exercise with a
   `form3d` gets the "3D form" button and plays its own clip; the one validator (validUserExercise) refuses a non-id in
   the form, the edit (updateUserExercise) and the inbox (exercise-update); the form offers a search over the installed
   demos only, saves the pick, the edit keeps it unless removed, and a null from the inbox clears it; the CSV export
   carries it; with nothing installed the form has no 3D field. */
module.exports=async({run,ok,MOD})=>{
console.log('\n=== P88. 3D demo mistakes, muscles, and a custom exercise\'s own demo (v203) ===');
const J=JSON.stringify,settle=async()=>{for(let i=0;i<20;i++)await new Promise(r=>setImmediate(r))};
const probe=`(function(){var R={},J=JSON.stringify,n1=Object.keys(PROGRAM_FORM3D)[0],i1=PROGRAM_FORM3D[n1],reg=Object.keys(MUSCLE_GROUPS)[0],ld=Object.keys(LOAD_TYPES)[0];
 R.n1=n1;R.i1=i1;R.reg=reg;R.ld=ld;
 var ex=function(id,name){return {name:name||id,muscles:[{name:'Chest',share:1},{name:'Triceps',share:0.6}],
  mistakes:[{id:'flare',label:'Elbows <b>flare</b> out',region:'elbows'},{id:'half',label:'Only half way down',region:'chest'}],frames:90,fps:30,files:[['data/clips/'+id+'-male.bin',10]]}};
 var ix={commit:'c',sex:'male',exercises:{},shared:[],code:[]};ix.exercises[i1]=ex(i1,'Barbell Bench Press');ix.exercises['cable-curl']=ex('cable-curl','Cable Curl');ix.exercises['cable-crossover']=ex('cable-crossover','Cable Crossover');
 globalThis.__ix=ix;
 var P={calls:[],opts:null};globalThis.__P=P;
 FORM3D_ENV.webgl=function(){return true};document.baseURI='https://phone.example/';
 FORM3D_ENV.import=function(){return Promise.resolve({ExercisePlayer:function(c,o){P.opts=o;var me=this;this.speed=1;
  this.load=function(id){P.calls.push(['load',id]);return Promise.resolve(true)};this.dispose=function(){};this.play=function(){};this.pause=function(){};
  this.compare=function(m,w){P.calls.push(['compare',m,w])};this.select=function(i){P.calls.push(['select',i])}}})};
 if(typeof scrollTo!='function')globalThis.scrollTo=function(){};
 globalThis.__open=function(){return _f3d?_f3d.cardId:null};
 var c=document.getElementById('ex-A');c.dataset.n=n1;c.classList.add('open');
 // before the index: the custom-exercise form has no 3D field
 R.formNoIx=(function(){_userExForm.F0={n:'Zz',ld:null};return userExFormHtml('F0')})();
 return R})()`;
const n=run(MOD,2026,11,29,{probe,seed:[['dj-seeded','x']]});
if(n.fatal){ok(false,'threw '+n.fatal.split('\n')[0]);return}
await settle();
const C=n.ctx,R=n.probe,P=C.__P,el=id=>C.document.getElementById(id);C.URL=URL;
ok(!/3D demo/.test(R.formNoIx),'nothing installed: the new-exercise form has no 3D field');
C.form3dUseIndex(C.__ix);
ok(await C.openForm3d('A')===true,'the demo opens ('+R.n1+' → '+R.i1+')');
const all=C.form3dViewHtml('A',C.form3dEntry(R.n1));
// the harness's stub elements keep no attributes: give the chips real ones
for(const k of ['k','u'])for(let j=0;j<3;j++){const e=el('f3d'+k+'-A-'+j),at={'aria-pressed':j===0?'true':'false'};e.setAttribute=(x,y)=>{at[x]=String(y)};e.getAttribute=x=>x in at?at[x]:null}
ok(/>Good form<\/button>/.test(all)&&all.includes('>Elbows &lt;b&gt;flare&lt;/b&gt; out</button>')&&/>Only half way down<\/button>/.test(all),'the mistake chips come from the catalogue entry: "Good form" + one per mistake, labels escaped');
ok(/>All muscles<\/button>/.test(all)&&/>Chest<\/button>/.test(all)&&/>Triceps<\/button>/.test(all)&&/aria-pressed="true"[^>]*>Good form/.test(all)&&/aria-pressed="true"[^>]*>All muscles/.test(all),'the muscle chips: "All muscles" + one per muscle; "Good form" and "All muscles" pressed at first');
P.calls.length=0;C.form3dMistake('A',0);
ok(J(P.calls)===J([['compare',{id:'flare',region:'elbows'},true]])&&el('f3dk-A-1').getAttribute('aria-pressed')==='true'&&el('f3dk-A-0').getAttribute('aria-pressed')==='false'&&el('f3dn-A').textContent==='Showing the mistake: Elbows <b>flare</b> out (the spot is marked on the body).','a mistake chip shows that mistake (compare with its id and region), is pressed, and the line says it in words');
P.calls.length=0;C.form3dMistake('A',-1);
ok(J(P.calls)===J([['compare',null,false]])&&el('f3dk-A-0').getAttribute('aria-pressed')==='true'&&el('f3dn-A').textContent==='Showing good form.','"Good form" goes back (compare(null))');
P.calls.length=0;C.form3dMuscle('A',1);C.form3dMuscle('A',-1);
ok(J(P.calls)===J([['select',2],['select',0]])&&el('f3du-A-0').getAttribute('aria-pressed')==='true','a muscle chip selects it (1-based); "All muscles" selects 0');
P.calls.length=0;P.opts.onMuscle(1);
ok(J(P.calls)===J([['select',1]])&&el('f3du-A-1').getAttribute('aria-pressed')==='true'&&el('f3dn-A').textContent==='Showing one muscle: Chest.','a tap on the body picks its muscle and presses that chip');
P.calls.length=0;C.form3dMistake('A',9);C.form3dMuscle('B',0);
ok(P.calls.length===0,'a chip for no mistake, or for another card, does nothing');
// a custom exercise's own demo: the form
C.closeForm3d();
const form=run(MOD,2026,11,29,{seed:[['dj-seeded','x']],probe:`(function(){var R={},reg=Object.keys(MUSCLE_GROUPS)[0],ld=Object.keys(LOAD_TYPES)[0],V=function(x){return validUserExercise(x)};
 form3dUseIndex({commit:'c',sex:'male',exercises:{'cable-curl':{name:'Cable Curl',muscles:[],mistakes:[],files:[]},'cable-crossover':{name:'Cable Crossover',muscles:[],mistakes:[],files:[]},'barbell-curl':{name:'Barbell Curl',muscles:[],mistakes:[],files:[]}},shared:[],code:[]});
 R.val={ok:V({n:'Cable Bicep Curl',ld:ld,region:reg,form3d:'cable-curl'}),bad:V({n:'Cable Bicep Curl',ld:ld,region:reg,form3d:'Cable Curl'}),num:V({n:'Cable Bicep Curl',ld:ld,region:reg,form3d:3})};
 _userExForm.F={n:'Cable Bicep Curl',ld:ld};var id='F';
 document.getElementById('uxf-'+id).innerHTML=userExFormHtml(id);R.form=userExFormHtml(id);
 document.getElementById('ux3q-'+id).value='cable';userEx3dSearch(id);R.found=document.getElementById('ux3r-'+id).innerHTML;
 R.choices=form3dChoices('curl',8);R.none=form3dChoices('',8);
 userEx3dSet(id,'cable-curl');R.picked=document.getElementById('ux3-'+id).innerHTML;
 document.getElementById('uxn-'+id).value='Cable Bicep Curl';document.getElementById('uxl-'+id).value=ld;document.getElementById('uxr-'+id).value=reg;document.getElementById('uxx-'+id).value='';
 R.saved=null;try{saveUserExercise(id)}catch(e){R.saveErr=String(e)}
 R.stored=JSON.parse(localStorage.getItem('dj-user-exercises')||'[]');
 R.lib=exLibrary().get('Cable Bicep Curl');R.id=form3dId('Cable Bicep Curl');
 R.card=exRow({n:'Cable Bicep Curl',rx:['3x8']},0);
 // the edit keeps it; Remove clears it
 R.editKeep=updateUserExercise('Cable Bicep Curl',{ld:ld,region:reg,regions:[],rx:''});R.afterKeep=userEx('Cable Bicep Curl').form3d;
 R.editBad=updateUserExercise('Cable Bicep Curl',{ld:ld,region:reg,regions:[],rx:'',form3d:'Not An Id'});R.afterBad=userEx('Cable Bicep Curl').form3d;
 // the inbox: a bad id refused, a good one set, null clears
 R.inBad=inboxExerciseUpdate({id:'c-3a',type:'exercise-update',date:'2026-12-29',target:'Cable Bicep Curl',form3d:'Bad Id'});R.afterInBad=userEx('Cable Bicep Curl').form3d;
 R.inGood=inboxExerciseUpdate({id:'c-3b',type:'exercise-update',date:'2026-12-29',target:'Cable Bicep Curl',form3d:'cable-crossover'});R.afterInGood=userEx('Cable Bicep Curl').form3d;
 R.csv=workoutCSVRows().filter(function(r){return r[0]==='Name'||r[0]==='Cable Bicep Curl'});
 R.inNull=inboxExerciseUpdate({id:'c-3c',type:'exercise-update',date:'2026-12-29',target:'Cable Bicep Curl',form3d:null});R.afterNull=userEx('Cable Bicep Curl').form3d;
 R.cardAfter=exRow({n:'Cable Bicep Curl',rx:['3x8']},0);
 return R})()`});
if(form.fatal){ok(false,'threw '+form.fatal.split('\n')[0]);return}
const F=form.probe;
ok(F.val.ok===null&&F.val.bad==='the 3D demo must be a catalogue id (lower-case words joined by "-")'&&F.val.bad===F.val.num,'the one validator takes a catalogue id and refuses anything else ('+F.val.bad+')');
ok(/3D demo \(optional\)/.test(F.form)&&/placeholder="Search the 3D demos"/.test(F.form),'with demos installed, the form has a "3D demo (optional)" search');
ok(/>Cable Crossover<\/button>/.test(F.found)&&/>Cable Curl<\/button>/.test(F.found)&&!/Barbell Curl/.test(F.found)&&J(F.choices.map(x=>x.id))===J(['barbell-curl','cable-curl'])&&J(F.none)==='[]','the search lists installed demos whose name has every word typed (none for an empty search)');
ok(/3D demo: <b>Cable Curl<\/b>/.test(F.picked)&&/Remove the 3D demo/.test(F.picked),'picking one shows it by name, with Remove');
ok(!F.saveErr&&F.stored.length===1&&F.stored[0].form3d==='cable-curl'&&F.lib&&F.lib.form3d==='cable-curl'&&F.id==='cable-curl','saving stores form3d on the custom exercise; the library and form3dId see it'+(F.saveErr?' ('+F.saveErr+')':''));
ok(/<div class="f3d" id="f3d-[^"]+"><button[^>]*>3D form<\/button>/.test(F.card),'the custom exercise\'s card gets the "3D form" button');
ok(F.editKeep===null&&F.afterKeep==='cable-curl','an edit that names no form3d keeps it');
ok(F.editBad==='the 3D demo must be a catalogue id (lower-case words joined by "-")'&&F.afterBad==='cable-curl','the edit refuses a non-id (same validator), nothing written');
ok(F.inBad&&F.inBad.r==='rejected'&&/catalogue id/.test(F.inBad.why)&&F.afterInBad==='cable-curl','the inbox refuses a non-id (same validator)');
ok(F.inGood&&F.inGood.r==='applied'&&F.afterInGood==='cable-crossover','the inbox sets a new one');
const hdr=(F.csv.find(r=>r[0]==='Name')||[]),row=(F.csv.find(r=>r[0]==='Cable Bicep Curl')||[]);
ok(hdr[hdr.length-1]==='3D demo'&&row[row.length-1]==='cable-crossover','the CSV export carries it (last column "3D demo")');
ok(F.inNull&&F.inNull.r==='applied'&&F.afterNull===undefined&&!/3D form/.test(F.cardAfter),'null from the inbox clears it: the card has no button again');
};

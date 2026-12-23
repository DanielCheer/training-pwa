/* Public harness section — v150 gas fills and odometer readings by photo, phone side. Picking photos STAGES them
   (no entry, no push); a fill can't be added until DJ says who paid (rule 1, never defaulted); two photos make ONE
   entry; the date comes from the earliest photo's EXIF (a crafted JPEG, both byte orders), else today with a
   caption, and a date DJ edits is 'typed'; "Type it instead" makes an entry from the form alone. The photo queue
   is kind-aware: a car photo is KEPT (up:true) after upload for its thumbnail, an orphan meal photo is still
   deleted, a done entry's photo is freed, and `remaining` stays meal-only. Every car-state.json state renders;
   the confirm form writes `confirmed` (and refuses a typed non-number); the full-hint and suggestion buttons; a
   trip-only read asks for the odometer; the PC's text is escaped; done entries are marked and trimmed; the
   Money tab gets a dot while DJ is needed; the oil line turns yellow within the PC's oilSoonKm. Fictional data. */
const vm=require('vm');
module.exports=async({run,ok,MOD})=>{
console.log('\n=== P50. Car fills by photo: staging, who paid, EXIF date, queue, states, confirm (v150) ===');
const SRV=x=>x.replace(/const SERVER=(null|\{[^;]*\});/,'const SERVER={push:true,inbox:true,autofill:true,drafts:true,photos:true,money:true,car:true};')
 .replace("const HAS_SERVER=!!SERVER&&location.protocol.startsWith('http');","const HAS_SERVER=!!SERVER;");
const settle=async()=>{for(let i=0;i<30;i++)await new Promise(r=>setImmediate(r))};
const D='2027-03-14';

// a JPEG whose only APP1 is EXIF with DateTimeOriginal = dt, in either byte order
function jpeg(dt,le){
 const t=new DataView(new ArrayBuffer(64));
 t.setUint16(0,le?0x4949:0x4D4D);t.setUint16(2,42,le);t.setUint32(4,8,le);
 t.setUint16(8,1,le);t.setUint16(10,0x8769,le);t.setUint16(12,4,le);t.setUint32(14,1,le);t.setUint32(18,26,le);t.setUint32(22,0,le);
 t.setUint16(26,1,le);t.setUint16(28,0x9003,le);t.setUint16(30,2,le);t.setUint32(32,20,le);t.setUint32(36,44,le);t.setUint32(40,0,le);
 for(let i=0;i<19;i++)t.setUint8(44+i,dt.charCodeAt(i));
 const out=new Uint8Array(2+4+6+64+4);let o=0;
 out.set([0xFF,0xD8,0xFF,0xE1,0,2+6+64],0);o=6;out.set([0x45,0x78,0x69,0x66,0,0],o);o+=6;out.set(new Uint8Array(t.buffer),o);o+=64;out.set([0xFF,0xDA,0,2],o);
 return out.buffer}
const noExif=()=>new Uint8Array([0xFF,0xD8,0xFF,0xE0,0,4,0,0,0xFF,0xDA,0,2]).buffer;
const file=buf=>({slice:()=>({arrayBuffer:()=>Promise.resolve(buf)})});

const n=run(MOD,2027,2,14,{patch:SRV,seed:[['dj-seeded','x'],['dj-foodlog-'+D,JSON.stringify([{id:'m-1',n:'',pending:true,photoQueued:true,kcal:0,p:0,c:0,f:0,at:'2027-03-14T15:00:00Z'}])]]});
if(n.fatal){ok(false,'threw '+n.fatal.split('\n')[0]);return}
await settle();
const C=n.ctx,ev=s=>vm.runInContext(s,C),LOG=()=>JSON.parse(C.localStorage.getItem('dj-car-log')||'[]');
const sent=[];
C.fetch=(u,o)=>{u=String(u);sent.push(u);
 if(u==='push-logs')return Promise.resolve({ok:true,status:200,json:()=>Promise.resolve({ok:true})});
 let m=/^upload-car\?id=([^&]+)&i=(\d)$/.exec(u);
 if(m)return Promise.resolve({ok:true,status:200,json:()=>Promise.resolve({ok:true,saved:'car-'+decodeURIComponent(m[1])+'-'+m[2]+'.jpg'})});
 if(/^upload-food/.test(u))return Promise.resolve({ok:true,status:200,json:()=>Promise.resolve({ok:true,saved:'food-photos/2027-03-14-m-1.jpg'})});
 return Promise.resolve({ok:false,status:404,json:()=>Promise.resolve(null)})};
const pushes=()=>sent.filter(u=>u==='push-logs').length;

// 1. exifDate: both byte orders; no EXIF → null
const a=C.exifDate(jpeg('2027:03:13 23:41:07',true)),b=C.exifDate(jpeg('2027:03:14 00:05:00',false));
ok(a&&a.date==='2027-03-13'&&a.time==='23:41'&&b&&b.date==='2027-03-14'&&b.time==='00:05','exifDate reads DateTimeOriginal in both byte orders ('+JSON.stringify([a,b])+')');
ok(C.exifDate(noExif())===null&&C.exifDate(new ArrayBuffer(3))===null&&C.exifDate(jpeg('0000:00:00 00:00:00',true))===null,'no EXIF, a truncated file or a zero date → null (never a guessed date)');

// 2. picking stages: nothing created, nothing pushed; who paid is required
C.renderCar();
const cap0=C.document.getElementById('carCapture').innerHTML;
ok(/onclick="carPick\('fill'\)">⛽ Log a fill/.test(cap0)&&/onclick="carPick\('odometer'\)">🔢 Odometer only/.test(cap0)&&/onclick="carTypeIt\(\)">Type it instead/.test(cap0),'the capture card offers ⛽ Log a fill, 🔢 Odometer only and Type it instead');
const p0=pushes();
C.carPick('fill');await C.onCarPhotoPicked({files:[file(jpeg('2027:03:14 00:05:00',true)),file(jpeg('2027:03:13 23:41:07',true))]});
let h=C.document.getElementById('carCapture').innerHTML;
ok(LOG().length===0&&pushes()===p0,'picking two photos stages them: no entry, no push');
ok(/class="stage-add" onclick="carAddStaged\(\)" disabled>Pick who paid first/.test(h)&&/I paid/.test(h)&&/Someone else paid/.test(h),'✓ Add is disabled until who paid is picked (two chips, none selected)');
ok(/value="2027-03-13"/.test(h)&&/from the photo, 11:41 PM/.test(h)&&/different days/.test(h),'the date is the earliest photo\'s (11:41 PM the night before, not shifted), with a warning that they span two days');
C.carAddStaged();await settle();
ok(LOG().length===0,'carAddStaged() without who paid creates nothing');
C.document.getElementById('carStageText').value='from a quarter';
C.carSetPaid('other');h=C.document.getElementById('carCapture').innerHTML;
ok(!/disabled/.test(h.split('carAddStaged')[1].slice(0,40))&&/✓ Add fill/.test(h)&&/aria-pressed="true" onclick="carSetPaid\('other'\)"/.test(h)&&/from a quarter/.test(h),'after "Someone else paid" ✓ Add fill is enabled, the chip shows pressed and the typed note survives the re-render');
C.carSetFull(true);
C.carAddStaged();await settle();
let L=LOG(),e=L[0];
ok(L.length===1&&e.kind==='fill'&&e.paidBy==='other'&&e.full===true&&e.text==='from a quarter'&&e.photos.length===2&&e.photos.every((p,i)=>p.i===i&&p.queued===true)&&/^c-\d+-[a-z0-9]+$/.test(e.id),'✓ Add: ONE entry for both photos, paidBy other, full, the note, photos queued');
ok(e.date==='2027-03-13'&&e.dateSrc==='exif'&&e.shotAt==='23:41'&&e.v===1,'the entry keeps the EXIF date and time (dateSrc exif)');
ok(pushes()===p0+1&&C.document.getElementById('carCapture').innerHTML.indexOf('Log a fill')>=0,'it is pushed at once and the stage closes');

// 3. no EXIF → today with the caption; a date DJ edits is "typed"
C.carPick('odometer');await C.onCarPhotoPicked({files:[file(noExif())]});
h=C.document.getElementById('carCapture').innerHTML;
ok(/today — the photo has no date/.test(h)&&/value="2027-03-14"/.test(h)&&/✓ Add odometer reading/.test(h)&&!/Who paid/.test(h),'no EXIF → today, captioned "today — the photo has no date"; an odometer entry needs no who-paid');
C.document.getElementById('carStageDate').value='2027-03-12';C.carStageDateChanged();
C.carAddStaged();await settle();
L=LOG();
ok(L.length===2&&L[1].kind==='odometer'&&L[1].date==='2027-03-12'&&L[1].dateSrc==='typed'&&L[1].paidBy===undefined,'a date DJ edits is dateSrc "typed"');
C.carPick('fill');await C.onCarPhotoPicked({files:[file(noExif())]});C.carCancelStage();
ok(LOG().length===2&&ev('_carStage')===null,'✕ drops the stage, nothing created');

// 4. Type it instead: an entry from the form alone (no photos, confirmed)
C.carTypeIt();C.carSetPaid('me');
const g=id=>C.document.getElementById(id);
g('cs-date').value='2027-03-14';g('cs-pumpTotal').value='$41.20';g('cs-paid').value='';g('cs-litres').value='31.5';g('cs-centsPerL').value='130.8';g('cs-odometer').value='10950';g('cs-full').value='yes';g('cs-gauge').value='0.25';g('cs-to').value='';g('cs-lcalc').value='';
C.carAddStaged();await settle();
L=LOG();let t=L[2];
ok(L.length===3&&t.photos.length===0&&t.paidBy==='me'&&t.dateSrc==='typed'&&t.confirmed&&t.confirmed.pumpTotal===41.2&&t.confirmed.paid===null&&t.confirmed.litres===31.5&&t.confirmed.odometer===10950&&t.confirmed.full===true&&t.full===true&&t.confirmed.gaugeBefore===0.25&&t.confirmed.filledTo===null,'Type it instead: an entry with no photos and the typed numbers as `confirmed` ($ and blanks handled, blank = null)');
C.carTypeIt();C.carSetPaid('me');g('cs-date').value='2027-03-14';g('cs-pumpTotal').value='forty';g('cs-odometer').value='10950.5';
C.carAddStaged();await settle();
ok(LOG().length===3&&/Check: odometer km, pump total/.test(C.document.getElementById('carCapture').innerHTML),'a typed non-number (or a decimal odometer) is refused with its name, never sent as 0');
C.carCancelStage();

// 5. the photo queue is kind-aware (a fake IndexedDB)
const store=new Map();
C.indexedDB={open(){const r={result:{transaction(){const tx={objectStore:()=>({put(v){store.set(v.id,v);return{}},get(id){return{result:store.get(id)}},getAll(){return{result:[...store.values()]}},delete(id){store.delete(id);return{}}})};
 setImmediate(()=>tx.oncomplete&&tx.oncomplete());return tx}}};setImmediate(()=>r.onsuccess&&r.onsuccess());return r}};
const eid=LOG()[0].id;
C.localStorage.setItem('dj-car-log',JSON.stringify(LOG().concat([{id:'c-1-done',v:1,at:'2027-03-01T10:00:00Z',kind:'odometer',date:'2027-03-01',dateSrc:'exif',text:'',photos:[{i:0,saved:'car-c-1-done-0.jpg'}],done:{state:'logged',at:'2027-03-01T10:05:00Z'}}])));
[{id:eid+'#0',kind:'car',entry:eid,i:0,blob:{type:'image/jpeg'},at:'2027-03-14T05:00:01Z'},
 {id:eid+'#1',kind:'car',entry:eid,i:1,blob:{type:'image/jpeg'},at:'2027-03-14T05:00:02Z',up:true},
 {id:'c-1-done#0',kind:'car',entry:'c-1-done',i:0,blob:{},at:'2027-03-01T10:00:00Z',up:true},
 {id:'m-gone',date:D,blob:{},at:'2027-03-14T04:00:00Z'},
 {id:'m-1',date:D,blob:{type:'image/jpeg'},at:'2027-03-14T04:30:00Z'}].forEach(r=>store.set(r.id,r));
let res;C.flushPhotoQueue().then(x=>{res=x});await settle();
ok(res&&res.uploaded===2&&res.remaining===0&&res.carRemaining===0,'flush: the meal photo and the car photo upload; remaining stays meal-only ('+JSON.stringify(res)+')');
ok(store.has(eid+'#0')&&store.get(eid+'#0').up===true&&store.has(eid+'#1')&&!sent.some(u=>u==='upload-car?id='+eid+'&i=1'),'a car photo is KEPT with up:true after upload (its thumbnail), one already up is not sent again');
ok(!store.has('m-gone')&&!store.has('m-1')&&!store.has('c-1-done#0'),'an orphan meal photo, an uploaded meal photo and a done entry\'s car photo are deleted');
e=LOG().find(x=>x.id===eid);
ok(e.photos[0].saved==='car-'+eid+'-0.jpg'&&e.photos[0].queued===undefined&&e.photos[1].queued===true,'the upload\'s answer marks photos[0] saved (queued dropped)');

// 6. every car-state.json state renders; the form; escaping
const E=(id,o)=>Object.assign({id,v:1,at:'2027-03-14T05:00:00Z',kind:'fill',date:'2027-03-13',dateSrc:'exif',paidBy:'other',full:null,text:'',photos:[{i:0,saved:'car-'+id+'-0.jpg'},{i:1,saved:'car-'+id+'-1.jpg'}]},o||{});
const READ={pump:{total:null,litres:44.076,centsPerL:131.9,confidence:'high'},odometer:null,trip:{km:374.2,label:'A',confidence:'high'},gauge:null,receiptDate:null,photos:[]};
const entries=[E('c-1-new',{photos:[{i:0,queued:true}]}),E('c-1-rd'),E('c-1-nc'),E('c-1-mm'),E('c-1-oo'),E('c-1-pf'),E('c-1-so'),E('c-1-rf'),E('c-1-inv'),E('c-1-ps'),E('c-1-sent',{confirmed:{date:'2027-03-13',at:'2027-03-14T06:00:00Z'}})];
const st={v:1,lastRun:'2027-03-14T05:30:00Z',lastResult:'checked',cfg:{oilSoonKm:1000},entries:{
 'c-1-rd':{state:'reading'},'c-1-ps':{state:'posting'},
 'c-1-nc':{state:'needs-confirm',read:READ,hint:true,values:{date:'2027-03-13',pumpTotal:null,paid:0,litres:44.076,centsPerL:131.9,odometer:null,full:null,gaugeBefore:0.25,filledTo:null,noOdometer:false,litresCalc:false},
  problems:[{field:'pumpTotal',code:'no-amount',msg:'<b>pump</b> & "x"',hard:true},{field:'odometer',code:'odometer-missing',msg:'No odometer in the photos (only the trip meter): type it, or log without it.',hard:false},
   {field:'full',code:'full-hint',msg:'Looks like a full tank: was it?',hard:false},{field:'centsPerL',code:'price-label',msg:'wrong price?',hard:false,suggest:131.9},{field:'odometer',code:'x',msg:'y',hard:false,suggest:"1');alert(1)//"}]},
 'c-1-mm':{state:'manual-match',posted:{row:14,state:'manual-match'},values:{date:'2027-03-13',litres:44.076,paid:0}},
 'c-1-oo':{state:'out-of-order',posted:{lastDate:'2027-03-10'}},
 'c-1-pf':{state:'post-failed',error:'budget sheet: HTTP 500',read:READ},'c-1-so':{state:'script-old'},
 'c-1-rf':{state:'read-failed',error:'invalid-output: wrong id',values:{date:'2027-03-13',gaugeBefore:null}},'c-1-inv':{state:'invalid',error:'fill without who paid'},
 'c-1-sent':{state:'needs-confirm',problems:[]}}};
const ph=C.carPendingHTML(entries,st,D),seg=id=>ph.split('data-car="'+id+'"')[1].split('data-car=')[0];
ok(/Uploading 1 photo…/.test(seg('c-1-new'))&&/Reading the photos…/.test(seg('c-1-rd'))&&/Sending to the sheet…/.test(seg('c-1-ps'))&&/the PC checks it next/.test(seg('c-1-sent')),'new / reading / posting / sent-after-the-last-run each say what the PC is doing');
ok(/Check these, then confirm/.test(seg('c-1-nc'))&&/onclick="carConfirm\('c-1-nc'\)"/.test(seg('c-1-nc'))&&/id="cf-c-1-nc-litres" inputmode="decimal" value="44.076"/.test(seg('c-1-nc'))&&/id="cf-c-1-nc-paid" inputmode="decimal" value="0"/.test(seg('c-1-nc'))&&/<option value="0.25" selected>¼/.test(seg('c-1-nc')),'needs-confirm: the form starts from the PC\'s values (litres, paid 0, gauge ¼)');
ok(/Read: 44.076 L · 131.9¢\/L · trip 374.2 km/.test(seg('c-1-nc'))&&/id="cf-c-1-nc-odometer" inputmode="numeric" value=""/.test(seg('c-1-nc'))&&/only the trip meter/.test(seg('c-1-nc')),'a trip-only read: the odometer field is empty and the PC asks for it (the trip is shown as the trip)');
ok(/onclick="carSetSelect\('c-1-nc','full','yes'\)">Yes, full/.test(seg('c-1-nc'))&&/onclick="carUseSuggest\('c-1-nc','centsPerL','131.9'\)">Use 131.9/.test(seg('c-1-nc'))&&!/alert\(1\)/.test(ph),'the full-hint asks Yes/No; a price suggestion offers "Use 131.9"; a suggestion for an unknown field is never a button');
ok(ph.indexOf('<b>pump</b>')<0&&ph.indexOf('&lt;b&gt;pump&lt;/b&gt; &amp; &quot;x&quot;')>=0,'the PC\'s text is escaped');
ok(/already typed into the sheet \(row 14\)/.test(seg('c-1-mm'))&&/onclick="carForce\('c-1-mm'\)">Different fill — add it/.test(seg('c-1-mm'))&&/Same fill — remove/.test(seg('c-1-mm')),'manual-match: names the row, offers add-anyway or remove');
ok(/Older than the last fill in the sheet \(Mar 10\): add it there by hand/.test(seg('c-1-oo'))&&/Not in the sheet yet: budget sheet: HTTP 500/.test(seg('c-1-pf'))&&/budget script needs updating/.test(seg('c-1-so'))&&/refused this entry: fill without who paid/.test(seg('c-1-inv')),'out-of-order / post-failed / script-old / invalid each say so');
ok(/Couldn&#39;t read the photos: invalid-output: wrong id|Couldn't read the photos: invalid-output: wrong id/.test(seg('c-1-rf'))&&/onclick="carConfirm\('c-1-rf'\)"/.test(seg('c-1-rf')),'read-failed: the error and the same form to type the numbers');
ok(C.carPendingHTML([E('c-1-x',{done:{state:'logged'}}),E('c-1-y',{cancelled:true})],st,D)==='','done and cancelled entries are not shown');

// 7. confirm writes `confirmed`; force; cancel
C.localStorage.setItem('dj-car-log',JSON.stringify(entries));C.localStorage.setItem('car-state',JSON.stringify(st));C.renderCar();
g('cf-c-1-nc-date').value='2027-03-13';g('cf-c-1-nc-pumpTotal').value='58.14';g('cf-c-1-nc-paid').value='0';g('cf-c-1-nc-litres').value='44.076';g('cf-c-1-nc-centsPerL').value='131.9';
g('cf-c-1-nc-odometer').value='';g('cf-c-1-nc-noOdo').checked=true;g('cf-c-1-nc-full').value='yes';g('cf-c-1-nc-gauge').value='0.25';g('cf-c-1-nc-to').value='';g('cf-c-1-nc-lcalc').value='';
const p1=pushes();C.carConfirm('c-1-nc');await settle();
let c=LOG().find(x=>x.id==='c-1-nc').confirmed;
ok(c&&c.pumpTotal===58.14&&c.paid===0&&c.litres===44.076&&c.odometer===null&&c.noOdometer===true&&c.full===true&&c.gaugeBefore===0.25&&c.litresCalc===false&&typeof c.at==='string'&&pushes()===p1+1,'✓ Confirm writes `confirmed` (log without odometer, full) and pushes');
C.carUseSuggest('c-1-rf','litres','44.08');g('cf-c-1-rf-date').value='2027-03-13';g('cf-c-1-rf-pumpTotal').value='58.14';g('cf-c-1-rf-paid').value='0';g('cf-c-1-rf-centsPerL').value='131.9';g('cf-c-1-rf-odometer').value='10950';g('cf-c-1-rf-noOdo').checked=false;g('cf-c-1-rf-full').value='';g('cf-c-1-rf-gauge').value='';g('cf-c-1-rf-to').value='0.75';
C.carConfirm('c-1-rf');c=LOG().find(x=>x.id==='c-1-rf').confirmed;
ok(c&&c.litres===44.08&&c.litresCalc===true&&c.filledTo===0.75&&c.full===null&&c.odometer===10950,'an accepted litres suggestion is flagged litresCalc (the Notes say "pump total ÷ price")');
C.carForce('c-1-mm');c=LOG().find(x=>x.id==='c-1-mm').confirmed;
ok(c&&c.force===true&&c.litres===44.076&&c.date==='2027-03-13','"Different fill — add it" re-sends the same values with force');
C.carCancel('c-1-inv');ok(LOG().find(x=>x.id==='c-1-inv').cancelled===true,'✕ cancels the entry (the PC drops it, its photos are freed)');

// 8. the nav dot; done is marked and trimmed; oil soon
C.renderCarNavDot();const nav=C.document.getElementById('navMoney');
ok(nav.classList.contains('navdot'),'the Money tab shows a dot while an entry needs DJ');
const many=[];for(let i=0;i<25;i++)many.push(E('c-'+(100+i)+'-z',{cancelled:true}));
C.localStorage.setItem('dj-car-log',JSON.stringify(many.concat([E('c-1-ok'),E('c-1-dup')])));
const r=C.applyCarState({v:1,lastRun:'2027-03-14T07:00:00Z',entries:{'c-1-ok':{state:'logged',posted:{at:'2027-03-14T07:00:00Z',row:15}},'c-1-dup':{state:'duplicate',posted:{at:'2027-03-14T07:00:00Z'}}}});
L=LOG();
ok(r.newlyDone===2&&L.find(x=>x.id==='c-1-ok').done.state==='logged'&&L.find(x=>x.id==='c-1-dup').done.state==='duplicate','logged and duplicate entries are marked done');
ok(L.length===ev('CAR_LOG_KEEP')&&!L.some(x=>x.id==='c-100-z')&&L.some(x=>x.id==='c-1-ok'),'done and cancelled entries are trimmed to the newest CAR_LOG_KEEP (by count)');
C.renderCarNavDot();ok(!nav.classList.contains('navdot'),'no dot once nothing needs DJ');
const oil=(left,soon)=>C.carOilHTML({dueAtKm:14000,kmLeft:left},{km:13000,date:D},30,D,soon);
ok(/color:var\(--ye\)/.test(oil(900,1000))&&!/color:var\(--ye\)/.test(oil(1100,1000))&&!/color:var\(--ye\)/.test(oil(900,null))&&/color:var\(--rd\)/.test(oil(-5,1000)),'oil: yellow within the PC\'s oilSoonKm (none without it), red once due');

// 9. off without SERVER.car
const off=run(MOD,2027,2,14,{patch:x=>x.replace(/const SERVER=(null|\{[^;]*\});/,'const SERVER={push:true,money:true};').replace("const HAS_SERVER=!!SERVER&&location.protocol.startsWith('http');","const HAS_SERVER=!!SERVER;"),
 probe:`(function(){renderCar();return document.getElementById('carCapture').innerHTML+'|'+document.getElementById('carPending').innerHTML})()`});
ok(!off.fatal&&off.probe==='|','without SERVER.car there is no capture card and no pending list');
ok(!n.errors.length,'no console errors along the way'+(n.errors.length?' ('+n.errors.slice(0,2).join(' | ')+')':''));
};

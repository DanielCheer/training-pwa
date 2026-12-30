/* Public harness section — v200: the Licences line for the 3D form demos (v213: at the end of the Settings sheet, before that of Home). Checked: the line lists the three credits
   from FORM3D.credits in words (name, what, MIT, holder), each with a button that loads its licence text from the file
   that ships with it (FORM3D.base + file) into a <pre> as text, never markup; an unreachable file says so and names
   the file; a second tap hides it; the markup is a plain <details>, not one of HOME_SECS (its
   open state is not remembered). The credits name the upstream for attribution only (the button and line never use
   it as a brand). */
module.exports=async({run,ok,MOD,fs,path,DIR})=>{
console.log('\n=== P85. Licences for the 3D form demos (v200) ===');
const J=JSON.stringify,settle=async()=>{for(let i=0;i<20;i++)await new Promise(r=>setImmediate(r))};
const html=fs.readFileSync(path.join(DIR,'index.html'),'utf8');
const home=html.slice(html.indexOf('id="pg-home"'),html.indexOf('id="pg-plan"')),sheet=html.slice(html.indexOf('<dialog id="settings"'),html.indexOf('</dialog>'));
ok(/<details class="lic" id="licences">\s*<summary>Licences<\/summary>\s*<div id="licenceList"><\/div>\s*<\/details>\s*<\/div>\s*$/.test(sheet)&&!/id="licences"|id="demos3d"/.test(home),'v213: the Settings sheet ends with the Licences line, a plain <details>, its list filled from config; Home has neither it nor the offline demos');
const probe=`(function(){var R={};
 R.credits=FORM3D.credits.map(function(c){return [c.name,c.holder,c.licence,c.file]});
 R.list=document.getElementById('licenceList').innerHTML;
 R.secs=HOME_SECS.slice();
 var urls=[];globalThis.fetch=function(u){urls.push(u);return Promise.resolve(u.indexOf('gym3d')>=0?{ok:false,status:404}:{ok:true,text:function(){return Promise.resolve('MIT License\\n<b>Copyright</b> © 2026 x')}})};
 [0,1,2].forEach(function(i){document.getElementById('lict-'+i).hidden=true});
 R.p0=showLicence(0);R.p1=showLicence(1);R.urls=urls;
 return R})()`;
const n=run(MOD,2026,11,29,{probe,seed:[['dj-seeded','x']]});
if(n.fatal){ok(false,'threw '+n.fatal.split('\n')[0]);return}
const R=n.probe;
ok(J(R.credits.map(c=>c[0]))===J(['TalktoFit 3D Exercises','gym3d','three.js'])&&R.credits.every(c=>c[2]==='MIT'&&/^LICENSE-[a-z0-9]+\.txt$/.test(c[3])),'three credits, each MIT with its own licence file ('+J(R.credits)+')');
const txt=String(R.list).replace(/<[^>]*>/g,'|').replace(/\|+/g,'|');
ok(['TalktoFit 3D Exercises|','gym3d|','three.js|'].every(s=>txt.includes(s))&&/MIT licence · © 2026 Mustafa Cihat Aykaş/.test(txt)&&/MIT licence · © 2026 devteamdrew/.test(txt)&&/MIT licence · © 2010–2026 three\.js authors/.test(txt),'the line lists each credit in words: name, what it is, licence, year and holder ('+J(txt).slice(0,220)+')');
ok((R.list.match(/<button type="button" class="efno" aria-expanded="false" id="licb-\d" onclick="showLicence\(\d\)">Show the licence text<\/button><pre class="lictext" id="lict-\d" hidden><\/pre>/g)||[]).length===3,'one "Show the licence text" button per credit, each with its own hidden <pre>');
ok(!R.secs.includes('licences'),'the Licences line is not a Home section (HOME_SECS: '+R.secs.join(',')+')');
ok(J(R.urls)===J(['vendor/form3d/LICENSE-talktofit.txt','vendor/form3d/LICENSE-gym3d.txt']),'each text is loaded from FORM3D.base + its file, relative to the page ('+J(R.urls)+')');
await settle();
const C=n.ctx,el=id=>C.document.getElementById(id);
ok(el('lict-0').textContent==='MIT License\n<b>Copyright</b> © 2026 x'&&el('lict-0').hidden===false&&!el('lict-0').innerHTML,'the text lands as text, never markup');
ok(/^Could not load the licence text \(HTTP 404\)\. It ships as vendor\/form3d\/LICENSE-gym3d\.txt\.$/.test(el('lict-1').textContent),'an unreachable file says so and names it ("'+el('lict-1').textContent+'")');
C.showLicence(0);
ok(el('lict-0').hidden===true,'a second tap hides the text again');
const src=fs.readFileSync(path.join(DIR,'app','main.js'),'utf8');
ok(!/TalktoFit/.test(src)&&!/TalktoFit/.test(html),'the upstream\'s name appears only as a credit (config), never in the markup or the Home code as a brand');
};

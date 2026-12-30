/* Public harness section — v213: the top button, the sheet and Settings (app/settings.js, app/sheet.js, app/theme.js).
     1. the button: one, named "Settings", outside the pages, so it is on every tab; each page opens with its title in
        words and leaves the button's width free;
     2. the rows come from UI_PREFS: every choice is a named button with aria-pressed, one picked per row, and each blue
        has a swatch in its own fill beside its name;
     3. every choice reaches <html> at once, is stored in dj-ui, and is there after a relaunch;
     4. an unknown, torn or wrong-shaped dj-ui is the default, and the next pick repairs it; what is not a choice is refused;
     5. Increase Contrast / Reduce Transparency: Solid whatever is stored, and the Glass row says which one and why; the
        pick is kept;
     6. a write that fails is said in the sheet, and neither the look nor the picked button moves;
     7. the bar's colour (theme-color) follows a forced Light or Dark, and the phone on Auto;
     8. Sync: when the PC last got this phone's data, and "Sync now" = inbox, photos, push, each result in words;
     9. the sheet: a labelled <dialog>; Close, a tap outside, a swipe down and Escape all give the focus back to the button;
    10. what it costs: at most three blurs; and every text in the sheet is >= 4.5:1 on what it lies on, in every
        environment, computed layer by layer over the thick glass over black and over white. */
const {loadTheme,rulesOf,declsOf,over,cr,resolver}=require('../theme.js'),{parse,nodes,cascade}=require('../dom.js');
module.exports=async({run,ok,MOD,fs,path,DIR})=>{
console.log('\n=== P94. Settings, the sheet and the top button (v213) ===');
const J=JSON.stringify,css=fs.readFileSync(path.join(DIR,'styles.css'),'utf8'),html=fs.readFileSync(path.join(DIR,'index.html'),'utf8');
const body=html.slice(html.indexOf('<body>')+6,html.indexOf('</body>')).replace(/<script\b[\s\S]*?<\/script>/g,''),tree=nodes(parse(body)),rules=rulesOf(css);
const decl=sel=>Object.assign({},...rules.filter(r=>!r.at.length&&r.sels.includes(sel)).map(r=>declsOf(r.body)));
const up=(n,t)=>{for(let p=n.parent;p;p=p.parent)if(t(p))return true;return false},settle=async()=>{for(let i=0;i<20;i++)await new Promise(r=>setImmediate(r))};
// 1. the button, on every tab
{const pages=tree.filter(n=>n.cls.has('pg')),gear=tree.filter(n=>n.tag==='button'&&n.attrs['aria-label']==='Settings'),g=gear[0];
 ok(gear.length===1&&g.attrs.type==='button'&&g.attrs['aria-haspopup']==='dialog'&&g.attrs.onclick==='openSettings(this)'&&nodes(g).some(x=>x.tag==='svg'&&x.attrs['aria-hidden']==='true'),'one button named "Settings", a gear, opens the sheet and hands itself over as the opener');
 ok(!!g&&!up(g,p=>p.cls.has('pg'))&&up(g,p=>p.attrs.id==='topbar'&&p.cls.has('glass'))&&pages.length===4,'it stands outside the '+pages.length+' pages, so it is there on every one of them');
 const hides=rules.filter(r=>r.sels.some(s=>/topbar/.test(s))&&/display:none|visibility:hidden|opacity:0/.test(r.body)).flatMap(r=>r.sels.filter(s=>/topbar/.test(s)));
 ok(hides.join()==='body.covered .topbar','only a sheet or the lightbox (body.covered) hides it: '+hides.join());
 const first=pages.map(p=>p.kids[0]),h1=first.map(f=>f&&f.cls.has('pgh')?f.kids.filter(k=>k.tag==='h1').length:0),d=decl('.topbar'),t=decl('.pgh');
 ok(pages.length===4&&h1.every(x=>x===1)&&tree.filter(n=>n.tag==='h1').length===4,'every page opens with one large title ('+pages.map((p,i)=>p.attrs.id+' '+h1[i]).join(', ')+')');
 ok(d.position==='fixed'&&d.top==='calc(22px + env(safe-area-inset-top))'&&/^calc\(22px \+ env\(safe-area-inset-top\)\) /.test(decl('.pg').padding||'')&&t['min-height']==='var(--top-h)'&&t['padding-right']==='calc(var(--top-h) + 12px)','the button sits beside the title, under the status bar; the title leaves its width free');}
// a run whose phone asks for nothing (opts.media) unless told
const go=(seed,o)=>run(MOD,2026,9,26,Object.assign({seed:[['dj-seeded','x'],...seed],media:()=>false},o));
const HTML='[document.documentElement.dataset.theme,document.documentElement.dataset.glass,document.documentElement.dataset.accent].join()';
const base=go([],{probe:`(function(){if(typeof openSettings!=='function')return null;openSettings({});return {prefs:UI_PREFS,def:UI_DEFAULT,html:$('settingsLook').innerHTML,solid:$('setSolid').innerHTML,sync:$('settingsSync').innerHTML,at:${HTML}}})()`});
if(base.fatal||!base.probe){ok(false,'openSettings: '+(base.fatal?base.fatal.split('\n')[0]:'there is no Settings sheet'));return}
const B=base.probe,PREFS=B.prefs,KEYS=Object.keys(PREFS),ALL=KEYS.flatMap(k=>PREFS[k].map(v=>[k,v])),cap=s=>s[0].toUpperCase()+s.slice(1);
const T=loadTheme(css);
// 2. the rows
{const N=nodes(parse(B.html)),segs=N.filter(n=>n.cls.has('seg')),btn=N.filter(n=>n.tag==='button'),txt=n=>(n.text+n.kids.map(txt).join('')).trim();
 ok(J(PREFS)===J({theme:['auto','light','dark'],glass:['clear','regular','solid'],accent:['deep','bright','ice']})&&J(B.def)===J({theme:'auto',glass:'regular',accent:'deep'})&&B.at==='auto,regular,deep','the lists are '+ALL.length+' choices in '+KEYS.length+' rows; the defaults are still Auto, Regular, Deep');
 ok(segs.length===KEYS.length&&segs.every((s,i)=>s.attrs.role==='group'&&s.attrs['aria-labelledby']==='setl-'+KEYS[i]&&txt(N.find(x=>x.attrs.id==='setl-'+KEYS[i])).length>3)&&J(segs.map(s=>s.kids.map(txt)))===J(KEYS.map(k=>PREFS[k].map(cap))),'one named group per list, one button per value, each with its name in words: '+segs.map(s=>s.kids.map(txt).join(' / ')).join(' · '));
 const on=btn.filter(b=>b.attrs['aria-pressed']==='true').map(b=>b.attrs.id);
 ok(btn.every(b=>/^(true|false)$/.test(b.attrs['aria-pressed'])&&b.cls.has('on')===(b.attrs['aria-pressed']==='true'))&&on.join()==='set-theme-auto,set-glass-regular,set-accent-deep','one is pressed in each row (aria-pressed, and the picked look): '+on.join(', '));
 const sw=btn.filter(b=>/^set-accent-/.test(b.attrs.id)).map(b=>[b.attrs.id.slice(11),((nodes(b).find(x=>x.cls.has('swatch'))||{attrs:{}}).attrs.style||'').match(/^background:var\(--(sw-[a-z]+)\)$/)]);
 ok(sw.length===3&&sw.every(([a,m])=>m&&m[1]==='sw-'+a&&['light','dark'].every(mode=>{const c=resolver(T.tokens({accent:a,glass:'regular'}),mode);return c(m[1])&&J(c(m[1]))===J(c('accent-fill'))})),'each blue shows a swatch in its own fill, light and dark, whichever blue is on');
 const src=fs.readFileSync(path.join(DIR,'app','settings.js'),'utf8').replace(/\/\*[\s\S]*?\*\//g,'');
 ok(!ALL.some(([,v])=>v!=='solid'&&new RegExp("['\"`]"+v+"['\"`]",'i').test(src))&&/Object\.entries\(UI_PREFS\)/.test(src),'app/settings.js names none of the values: it reads the lists');
 const more=go([],{patch:s=>s.replace("accent:['deep','bright','ice']","accent:['deep','bright','ice','slate']"),probe:"(openSettings({}),$('settingsLook').innerHTML)"});
 ok(/id="set-accent-slate"[^>]*>.*?Slate<\/button>/.test(more.probe||''),'a value added to a list is a button with its name, nothing else to edit');}
// 3. each choice: at once, stored, and after a relaunch
{const bad=[];for(const [k,v] of ALL){const n=go([],{probe:`(openSettings({}),pickUi('${k}','${v}'),{at:${HTML},raw:localStorage.getItem('dj-ui'),on:UI_PREFS.${k}.filter(function(x){return $('set-${k}-'+x).getAttribute('aria-pressed')==='true'&&$('set-${k}-'+x).classList.contains('on')}).join(),msg:$('settingsMsg').textContent})`});
  const want=KEYS.map(x=>x===k?v:B.def[x]).join(),P=n.probe||{};
  const again=go([['dj-ui',P.raw||'']],{probe:HTML});
  if(P.at!==want||P.on!==v||P.msg||J(JSON.parse(P.raw||'null'))!==J({...B.def,[k]:v})||again.probe!==want)bad.push(k+' '+v+' -> '+J(P)+' then '+again.probe)}
 ok(!bad.length,'each of the '+ALL.length+' choices sets its data attribute at once, marks its button, is stored in dj-ui and is there after a relaunch'+(bad.length?' — '+bad.slice(0,2).join(' | '):''));
 const n=go([],{probe:`(openSettings({}),['theme.dark','glass.clear','accent.ice'].forEach(function(x){pickUi.apply(null,x.split('.'))}),{at:${HTML},raw:localStorage.getItem('dj-ui'),push:Object.keys(gatherDeviceLogs().ls).includes('dj-ui')})`});
 ok(n.probe.at==='dark,clear,ice'&&n.probe.raw==='{"theme":"dark","glass":"clear","accent":"ice"}'&&n.probe.push,'three picks add up ('+n.probe.at+'), and dj-ui travels with the push, so a restore brings it back');}
// 4. bad stored values
{const bad=[];for(const raw of ['{bad','[1]','"dark"','null','7','{"theme":"sepia","glass":1,"accent":"toString"}','{"theme":["dark"],"glass":{"a":1},"accent":null}']){
  const n=go([['dj-ui',raw]],{probe:`(function(){var a=${HTML};openSettings({});var on=(($('settingsLook').innerHTML).match(/id="[a-z-]+" class="on"/g)||[]).join();pickUi('theme','light');return [a,on,${HTML},localStorage.getItem('dj-ui')]})()`});
  if(n.fatal||J(n.probe)!==J(['auto,regular,deep','id="set-theme-auto" class="on",id="set-glass-regular" class="on",id="set-accent-deep" class="on"','light,regular,deep','{"theme":"light","glass":"regular","accent":"deep"}']))bad.push(raw+' -> '+(n.fatal||J(n.probe)).slice(0,200))}
 ok(!bad.length,'an unreadable, wrong-shaped or unknown dj-ui: the defaults on the page and in the sheet, and the next pick writes a whole valid value'+(bad.length?' — '+bad.join(' | '):''));
 const n=go([['dj-ui','{"theme":"dark"}']],{probe:`[setUiPref('theme','sepia'),setUiPref('nope','x'),setUiPref('glass',undefined),setUiPref('theme','constructor'),${HTML},localStorage.getItem('dj-ui')]`});
 ok(J(n.probe)===J([false,false,false,false,'dark,regular,deep','{"theme":"dark"}']),'what is not a choice is refused and nothing is written');}
// 5. Solid forced by the phone
{const bad=[],see={};for(const [name,q] of [['Increase Contrast',/contrast/],['Reduce Transparency',/transparency/],['both',/contrast|transparency/]])for(const g of PREFS.glass){
  const n=go([['dj-ui',J({glass:g})]],{media:x=>q.test(x),probe:`(openSettings({}),{at:document.documentElement.dataset.glass,say:$('setSolid').innerHTML.replace(/<[^>]*>/g,''),on:$('settingsLook').innerHTML.match(/id="set-glass-([a-z]+)" class="on"/)[1],after:(pickUi('glass','clear'),[document.documentElement.dataset.glass,uiPrefs(readCache(UI_KEY)).glass].join())})`}),P=n.probe||{};see[name]=P.say;
  const names=name==='both'?['Increase Contrast','Reduce Transparency']:[name];
  if(P.at!=='solid'||P.on!==g||P.after!=='solid,clear'||!names.every(x=>String(P.say).includes(x))||(name!=='both'&&['Increase Contrast','Reduce Transparency'].some(x=>x!==name&&P.say.includes(x)))||!/stays Solid whatever you pick here/.test(P.say))bad.push(name+' '+g+' '+J(P))}
 ok(!bad.length,'Increase Contrast, Reduce Transparency or both: Solid whatever is stored; the pick is kept and marked'+(bad.length?' — '+bad.slice(0,2).join(' | '):''));
 ok(B.solid===''&&/^Reduce Transparency is on in your phone's settings, so the app stays Solid/.test(see['Reduce Transparency']),'and the Glass row says so, only then: "'+see['Reduce Transparency']+'"');}
// 6. a write that fails
{const bad=[];for(const [what,err] of [['a full store',"Object.assign(new Error('x'),{name:'QuotaExceededError'})"],['a store that refuses',"new Error('denied')"]]){
  const n=go([['dj-ui','{"theme":"dark"}']],{probe:`(function(){openSettings({});var s=localStorage.setItem;localStorage.setItem=function(k){if(k==='dj-ui')throw ${err};return s.apply(localStorage,arguments)};pickUi('theme','light');var r={at:${HTML},raw:localStorage.getItem('dj-ui'),msg:$('settingsMsg').textContent,on:$('set-theme-dark').getAttribute('aria-pressed')+$('set-theme-light').getAttribute('aria-pressed')};localStorage.setItem=s;pickUi('theme','light');r.then=${HTML}+$('settingsMsg').textContent;return r})()`}),P=n.probe||{};
  if(P.at!=='dark,regular,deep'||P.raw!=='{"theme":"dark"}'||!/^Not saved, so nothing changed: .+\.$/.test(P.msg)||P.on!=='truefalse'||P.then!=='light,regular,deep')bad.push(what+' '+(n.fatal||J(P)))}
 ok(!bad.length,'a pick that cannot be stored is said in the sheet; the look and the picked button stay on what is stored; the next good one clears it'+(bad.length?' — '+bad.join(' | '):''));
 ok(tree.some(n=>n.attrs.id==='settingsMsg'&&n.attrs.role==='alert'&&up(n,p=>p.attrs.id==='settings')),'the message is an alert inside the sheet (the storage banner is under it)');}
// 7. the colour of the bar around the app
{const metas=()=>['light','dark'].map(m=>{const a={media:'(prefers-color-scheme: '+m+')'};return {m,getAttribute:k=>a[k],setAttribute(k,v){a[k]=v},get media(){return a.media}}}),R=[];
 for(const phone of ['light','dark']){const M=metas(),live=()=>M.filter(x=>x.media==='all'||x.media==='(prefers-color-scheme: '+phone+')').map(x=>x.m).join('+');
  const n=go([],{query:q=>q==='meta[name="theme-color"]'?M:null});const s=[live()];for(const v of ['light','dark','auto']){n.ctx.setUiPref('theme',v);s.push(live())}
  const M2=metas(),re=go([['dj-ui',J({theme:phone==='light'?'dark':'light'})]],{query:q=>q==='meta[name="theme-color"]'?M2:null});s.push(M2.filter(x=>x.media==='all').map(x=>x.m).join('+'));R.push(phone+': '+s.join(' '))}
 ok(J(R)===J(['light: light light dark light dark','dark: dark light dark dark light']),'theme-color: the phone\'s on Auto, the chosen one when Light or Dark is forced, at once and after a relaunch ('+R.join(' · ')+')');}
// 8. sync
const SRV=s=>s.replace(/const SERVER=(null|\{[^}]*\});/,'const SERVER={push:true,inbox:true,photos:true};').replace("const HAS_SERVER=!!SERVER&&location.protocol.startsWith('http');","const HAS_SERVER=!!SERVER;");
{const text=(C)=>C.document.getElementById('settingsSync').innerHTML.replace(/<[^>]*>/g,'|').replace(/\|+/g,'|');
 const at=(iso,extra)=>{const n=go([...(iso?[['dj-push-last',iso]]:[]),...(extra||[])],{patch:SRV,probe:"(openSettings({}),1)"});return n.fatal||text(n.ctx)},D=(d,h)=>new Date(2026,9,d,h,5).toISOString();
 const S=[at(null),at(D(26,11)),at(D(24,21)),at('junk'),at(D(26,11),[['push-fail',J({at:D(26,11),status:413})]])];
 ok(/^\|Never synced with the PC\|Sync now\|$/.test(S[0])&&S[3]===S[0]&&/^\|Synced at 11:05 AM \(55 min ago\)\|Sync now\|$/.test(S[1])&&/^\|Synced Sat, Oct 24 at 9:05 PM \(39 h ago\)\|/.test(S[2])&&/⚠ Phone → PC: last push failed/.test(S[4]),'when the PC last got this phone\'s data, in words: '+S.join(' · '));
 ok(/runs without a PC, so there is nothing to sync/.test(base.probe.sync||'')&&!/<button/.test(base.probe.sync),'a copy without a PC says so and has no button');
 const press=async(reply)=>{const n=go([['dj-push-last',D(24,21)]],{patch:SRV});await settle();const C=n.ctx,calls=[];C.fetch=(u,o)=>{calls.push(u);return reply(u)};
  C.openSettings({});C.syncNow();const busy=text(C),dis=/<button[^>]* disabled/.test(C.document.getElementById('settingsSync').innerHTML);C.syncNow();await settle();return {calls:calls.join(),busy:/Syncing…/.test(busy)&&dis,t:text(C)}};
 const rep=(status,b)=>Promise.resolve({ok:status===200,status,json:()=>Promise.resolve(b||{entries:[]})});
 const good=await press(()=>rep(200)),off=await press(()=>Promise.reject(new Error('offline'))),big=await press(u=>u==='push-logs'?rep(413):rep(200)),other=await press(u=>u==='push-logs'?rep(409,{state:'foreign-device'}):rep(200));
 ok(good.calls==='shared-log.json,push-logs'&&good.busy&&/Synced at 12:00 PM \(just now\)/.test(good.t)&&/\|Synced\.\|$/.test(good.t),'"Sync now" reads the inbox, then pushes, once however often it is tapped; the time moves and it says "Synced."');
 ok(/Oct 24.*Could not reach the PC\./.test(off.t)&&/Oct 24.*The PC refused it \(HTTP 413\)\./.test(big.t)&&/This browser is not the paired device/.test(other.t),'no answer, a refusal and the wrong device each say so, and the time stays');
 const m=fs.readFileSync(path.join(DIR,'app','main.js'),'utf8');ok(/fgSync=\(\)=>\{syncPhone\(\);/.test(m),'the foreground sync runs the same function');}
// 9. the sheet
{const dlg=tree.find(n=>n.tag==='dialog'),N=dlg?nodes(dlg):[],t=N.find(n=>n.attrs.id===(dlg&&dlg.attrs['aria-labelledby'])),x=N.find(n=>n.attrs['aria-label']==='Close');
 ok(!!dlg&&dlg.attrs.id==='settings'&&!up(dlg,p=>p.cls.has('pg'))&&t&&t.tag==='h2'&&t.text==='Settings'&&x&&x.cls.has('iconbtn')&&x.attrs.onclick==="closeSheet('settings')",'a <dialog> labelled by its title, outside the pages, with a named 44 px Close');
 const n=go([],{probe:`(function(){var R=[],back=0,op={focus:function(){back++}},d=$('settings'),h={},cov=function(){return document.body.classList.contains('covered')};
  d.querySelector=function(q){return q==='.sheet-h'?h:null};d.getBoundingClientRect=function(){return {top:300,bottom:800,left:8,right:385}};
  var ways={close:function(){closeSheet('settings')},escape:function(){d.close()},outside:function(){d.onclick({target:d,clientX:200,clientY:100})},swipe:function(){h.onpointerdown({clientY:310});h.onpointerup({clientY:360})}};
  Object.keys(ways).forEach(function(w){back=0;openSettings(op);var o=d.open&&cov();ways[w]();R.push(w+' '+(o&&!d.open&&!cov()&&back===1))});
  openSettings(op);d.onclick({target:h,clientX:200,clientY:100});d.onclick({target:d,clientX:200,clientY:500});h.onpointerdown({clientY:310});h.onpointerup({clientY:320});R.push('stays '+d.open);R.push('twice '+openSheet('settings',op));closeSheet('settings');
  playImg('x.jpg');R.push('lightbox '+cov());closeLightbox();R.push('gone '+cov());return R.join()})()`});
 ok(n.probe==='close true,escape true,outside true,swipe true,stays true,twice false,lightbox true,gone false','Close, Escape, a tap outside and a swipe down each close it and give the focus back; a tap or a drag inside, or a short one, does not ('+(n.fatal||n.probe)+')');
 ok(/\.showModal\(\)/.test(fs.readFileSync(path.join(DIR,'app','sheet.js'),'utf8'))&&decl('.sheet-b')['overflow-y']==='auto'&&decl('.sheet-b')['overscroll-behavior']==='contain'&&/safe-area-inset-top/.test(decl('.sheet')['max-height']||'')&&/safe-area-inset-bottom/.test(decl('.sheet-b').padding||'')&&decl('body.covered').overflow==='hidden','modal (showModal), its body scrolls inside the safe areas, the page behind does not');
 const anim=rules.filter(r=>/sheetin/.test(r.body)),kf=(css.match(/@keyframes sheetin\{from\{([^}]*)\}\}/)||[])[1];
 ok(anim.length===1&&anim[0].at.join()==='@media (prefers-reduced-motion:no-preference)'&&/^transform:translateY\([^;]*\)$/.test(kf||''),'it rises by transform only, and not under Reduce Motion');}
// a 3D demo open while the mode changes gets the new muscle colour
{const n=go([],{probe:`(function(){var c=0;form3dRepaint=function(){c++};openSettings({});pickUi('accent','ice');pickUi('glass','clear');var a=c;pickUi('theme','dark');return [a,c].join()})()`});
 ok(n.probe==='0,1','a change of mode re-opens a 3D demo that is showing (its muscle colour is read once); a blue or a glass does not ('+n.probe+')');}
// 10. the cost, and the contrast
{const glass=tree.filter(n=>n.cls.has('glass')).map(n=>n.attrs.id||n.tag),hid=rules.find(r=>r.sels.includes('body.covered nav')&&r.sels.includes('body.covered #tmr')&&r.sels.includes('body.covered .topbar')),toast=rules.find(r=>r.sels.includes('body:has(.toast:not(:empty)) .topbar')&&r.sels.includes('.gtoast:not(:empty)~.toast')),td=toast?declsOf(toast.body):{};
 ok(glass.length===3&&!!hid&&/visibility:hidden/.test(hid.body)&&td['backdrop-filter']==='none'&&td['-webkit-backdrop-filter']==='none'&&td.background==='var(--glass-thick)','at most three blurs: '+glass.join(', ')+'; a toast takes the top button\'s, a second toast has none, a sheet or the lightbox hides all three');
 const fill={settingsLook:B.html,setSolid:'<div class="callout warn"><b>x</b> y</div>',settingsMsg:'Not saved',settingsSync:'<div class="small">a<b style="color:var(--tx)">b</b></div><div class="small" style="color:var(--ye)">c</div><button class="btn sec block">d</button>',licenceList:base.ctx.document.getElementById('licenceList').innerHTML,demos3dBody:'<div class="small">a</div><button class="btn sec">b</button>',demos3dStatus:'c'};
 const dlg=nodes(parse(body,id=>fill[id])).find(n=>n.tag==='dialog'),C=cascade(css);dlg.parent=null;
 const pairs=new Map();for(const x of [dlg,...nodes(dlg)]){if(!x.text.trim())continue;const st=[];for(let p=x;p;p=p.parent){const t=C.paint(p);if(t)st.unshift(t)}pairs.set(C.ink(x)+' on '+st.join(' > '),x)}
 const low=[];let min=[99,''];for(const E of T.envs)for(const k of pairs.keys()){const [ink,s]=k.split(' on ');for(const b of [[0,0,0,1],[255,255,255,1]]){let c=b;for(const t of s.split(' > ')){if(!E.c(t)){low.push(k+': no colour '+t);break}c=over(E.c(t),c)}const r=cr(E.c(ink),c);if(r<min[0])min=[r,'--'+k+' ('+E.name+')'];if(r<4.5)low.push('--'+k+' '+r.toFixed(2)+' ('+E.name+')')}}
 ok(pairs.size>=8&&[...pairs.keys()].every(k=>/ on glass-thick/.test(k))&&!low.length,'every text in the sheet is >= 4.5:1 on its layers, over black and over white, in '+T.envs.length+' environments ('+pairs.size+' pairs; lowest '+min[0].toFixed(2)+' '+min[1]+')'+(low.length?' — '+[...new Set(low)].slice(0,5).join(' | '):''));
 const non=[];for(const E of T.envs)for(const b of [[0,0,0,1],[255,255,255,1]]){const g=over(E.c('glass-thick'),b),tr=over(E.c('track'),g),on=over(E.c('ctl'),tr);for(const [w,a,c] of [['the picked edge',E.c('accent-fill'),on],...['deep','bright','ice'].flatMap(a=>[['swatch '+a,E.c('sw-'+a),tr],['picked swatch '+a,E.c('sw-'+a),on]]),['the grabber',E.c('bd-strong'),g],['a button outline',E.c('bd-strong'),over(E.c('ctl'),g)],['the focus ring',E.c('focus'),g]]){const r=cr(a,c);if(r<3)non.push(w+' '+r.toFixed(2)+' ('+E.name+')')}}
 ok(!non.length,'the picked edge, the swatches, the grabber, the outlines and the focus ring are >= 3:1 there'+(non.length?' — '+non.slice(0,5).join(' | '):''));}
};

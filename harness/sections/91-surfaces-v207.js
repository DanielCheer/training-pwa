/* Public harness section — v207: what sits on what. Section 62 proves every ink's contrast on a see-through card from one
   premise: a card only ever sits on the ground, and the ground is a mix of the four --ground* colours. This section
   holds the premise, on the markup the app renders (harness/dom.js: a tree with the stylesheet's cascade on it):
     10. the ground art is one fixed pseudo-element, gradients of --ground, --ground-1/2/3 only, on its own layer: no
         image, no filter, no background-attachment, no animation; the page itself paints nothing over it;
     11. text straight on the ground is --tx or --mu;
     12. a card (see-through) sits on the ground, never inside another painted box; a well sits in a card or on a solid;
     and every (ink, surface) pair the app really renders is >= 4.5:1 in every mode, accent and glass setting.
   Also app/theme.js: the owner's dj-ui choices reach <html> as data-theme / data-glass / data-accent, anything unknown
   is the default, and Increase Contrast or Reduce Transparency means Solid. */
const {VIEW,SHEET}=require('./93-statements-v210.js');// the statements view's fixture
const {loadTheme,rulesOf,declsOf,split}=require('../theme.js'),{parse,nodes,cascade}=require('../dom.js');
module.exports=({run,ok,MOD,fs,path,DIR})=>{
console.log('\n=== P91. Surfaces: the ground, cards and wells (v207) ===');
const css=fs.readFileSync(path.join(DIR,'styles.css'),'utf8'),html=fs.readFileSync(path.join(DIR,'index.html'),'utf8');
const T=loadTheme(css),rules=rulesOf(css);
const decl=sel=>Object.assign({},...rules.filter(r=>!r.at.length&&r.sels.includes(sel)).map(r=>declsOf(r.body)));
// rule 10
{const g=decl('body::before'),used=[...new Set([...(g.background||'').matchAll(/var\(--([a-z0-9-]+)\)/g)].map(m=>m[1]))].sort(),layers=split(g.background||'',',');
 ok(used.join()==='ground-1,ground-2,ground-3'&&layers.length===3&&layers.every(l=>/^radial-gradient\(circle /.test(l))&&!/url\(|#|\brgba?\(/.test(g.background),'rule 10: the ground art is '+layers.length+' radial gradients of '+used.map(k=>'--'+k).join(', ')+' and nothing else');
 ok(g.position==='fixed'&&g['z-index']==='-1'&&g['pointer-events']==='none'&&g.transform==='translateZ(0)'&&!Object.keys(g).some(k=>/filter|attachment|animation|transition|image/.test(k)),'rule 10: one fixed element behind the page on its own layer; no image, filter, background-attachment or animation');
 ok(/height:100vh;\s*height:100lvh/.test(css.slice(css.indexOf('body::before'))),'rule 10: 100lvh (the keyboard does not resize it), 100vh where that is unknown');
 ok(decl('html').background==='var(--ground)'&&!decl('body').background&&!decl('.pg').background,'rule 10: <html> paints the base colour; <body> and the pages paint nothing over the ground');}
// the markup, rendered: the whole page once, and #content / the pickers / the forms in each state
const probe=`(function(){var $=function(id){return document.getElementById(id)},R=[],H=function(where,id){R.push({where:where,id:id,html:$(id).innerHTML})};
 renderFoodLog();renderMealHistory();renderGameCards();renderSummaryCard();
 applySharedEntries([{id:'ws-2026-10-26-1',type:'workout-summary',date:'2026-10-26',day:'mon',sess:null,sets:9,model:'m',at:'2026-10-26T20:00:00Z',sections:{headline:'H',progress:['a'],improve:['b'],add:['c'],goal:'g',next:['n'],food:{verdict:'v',changes:['x']},flags:['f']}}]);renderSummaryCard();
 DAYS.forEach(function(d){setDay(d.k);var D=dayObj(d.k);H(d.k+' banner','pban');SECTIONS.forEach(function(s){if((D.secs[s.k]||[]).length||s.always){setSec(s.k);H(d.k+' '+s.k,'content');H(d.k+' '+s.k+' add','addBar');H(d.k+' '+s.k+' reorder','reorderBar')}})});
 var wd=wdKeyOf(workoutDayKey());setDay(wd);var sk=SECTIONS.map(function(s){return s.k}).find(function(k){return EDIT_SECS.includes(k)&&(dayObj(wd).secs[k]||[]).length});
 if(!sk&&GYM_SESSIONS.length){setGymSession(GYM_SESSIONS[0].id);sk=SECTIONS.map(function(s){return s.k}).find(function(k){return EDIT_SECS.includes(k)&&(dayObj(wd).secs[k]||[]).length})}
 if(sk){setSec(sk);var id=wd+sk+'0';toggleSwap(id);H('swap picker open','content');openUserExForm(id,null);H('new exercise form','content');toggleSwap(id);
  toggleAddPicker(addPickId());H('add picker open','addBar')}
 startCustom();H('custom workout bar','customBar');H('custom workout','content');cancelCustom();
 var money={month:'2026-10',income:1000,spent:1200,leftOver:-200,categories:[{name:'Food out',budget:200,actual:250},{name:'Fees',budget:null,actual:3}],eatingOut:{category:'Food out',budget:200,actual:250,daysPerWeek:2,perDay:25,days:['tue','sun'],occasional:['sat'],entries:[{date:'2026-10-02',amount:20},{date:'2026-10-06',amount:30}]},debts:[],expenseCategories:[],errors:['x']};
 R.push({where:'money',id:'moneyBody',html:moneyHTML({fetchedAt:new Date().toISOString(),summary:money},'offline',false,'2026-10-26')});
 var ST={fetchedAt:new Date().toISOString(),feed:${JSON.stringify(VIEW)}};
 R.push({where:'statements',id:'statementsBody',html:statementsHTML(ST,{summary:${JSON.stringify(SHEET)}},'offline',false,'2026-12-29',null)},{where:'statements, nothing kept',id:'statementsBody',html:statementsHTML(null,null,'offline',false,'2026-12-29',null)});
 R.push({where:'staged photos',id:'mealStage',html:stageHtml('x')});
 var fe=JSON.parse(localStorage.getItem('dj-foodlog-'+todayKey()))[0];_foodEdit=fe.id;renderFoodLog();H('meal edit form','logList');_foodEdit=null;
 endDay();H('day review','dayReview');H('workout recap','recapSlot');
 return R})()`;
const D='2026-10-26',seed=[['dj-seeded','x'],['dj-bw-log','[{"d":"2026-10-18","w":149},{"d":"2026-10-25","w":150}]'],
 ['dj-foodlog-'+D,'[{"id":"f1","n":"Bowl","kcal":900,"p":40,"c":90,"f":30,"sugar":120,"fiber":10,"satf":40,"src":"c"},{"id":"f2","n":"y","pending":true}]'],['dj-foodlog-2026-10-25','[{"id":"f3","n":"z","kcal":3000,"p":190,"c":300,"f":100}]'],
 ['dj-workout-log',JSON.stringify([20,22,24,26].flatMap((d,k)=>[1,2,3].map(i=>({id:'w'+d+i,date:'2026-10-'+d,day:'mon',exercise:'Barbell Bench Press',weight:135+5*k,reps:6,ld:'plate'}))))]];
const n=run(MOD,2026,9,26,{probe,seed});
if(n.fatal){ok(false,'threw '+n.fatal.split('\n').slice(0,2).join(' '));return}
const dyn=id=>n.ctx.document.getElementById(id),el=id=>dyn(id).innerHTML||'',body=html.slice(html.indexOf('<body>')+6,html.indexOf('</body>')).replace(/<script\b[\s\S]*?<\/script>/g,'');
/* a background a script sets on the element itself (the phase banner's) is part of its look */
const styled=t=>{for(const x of nodes(t))if(x.attrs.id&&dyn(x.attrs.id).style.background)x.attrs.style=(x.attrs.style||'')+';background:'+dyn(x.attrs.id).style.background;return t};
const C=cascade(css),views=[{where:'page',tree:styled(parse(body,el))}];
const shell=parse(body);// where each container stands, without its content
for(const v of n.probe){const host=nodes(shell).find(x=>x.attrs.id===v.id);if(!host){ok(false,'no #'+v.id+' in index.html');continue}
 const chain=[];for(let p=host;p&&p.tag!=='#root';p=p.parent)chain.unshift(p);
 const at=p=>Object.entries(p.attrs).map(([k,x])=>' '+k+'="'+x.replace(/"/g,'&quot;')+'"').join('');
 views.push({where:v.where,tree:styled(parse(chain.map(p=>'<'+p.tag+at(p)+'>').join('')+v.html+chain.slice().reverse().map(p=>'</'+p.tag+'>').join('')))})}
const say=(v,x)=>v.where+': <'+x.tag+(x.attrs.id?' id='+x.attrs.id:'')+(x.attrs.class?' class="'+x.attrs.class+'"':'')+'> '+x.text.trim().slice(0,24);
const inSvg=x=>{for(let p=x;p;p=p.parent)if(p.tag==='svg'||p.tag==='head')return true;return false},FLOAT=new Set(['nav','lightbox','gameToast','tmr']);
const floating=x=>{for(let p=x;p;p=p.parent)if(p.tag==='nav'||FLOAT.has(p.attrs.id))return true;return false};// layers above the page (section 92)
const bad11=[],bad12=[],pairs=new Map();let texts=0,cards=0,wells=0;
for(const v of views)for(const x of nodes(v.tree)){if(inSvg(x)||floating(x))continue;
 const paint=C.paint(x),under=C.under(x),on=under?C.paint(under):null;
 if(paint==='card'){cards++;if(under)bad12.push('a card inside '+on+' — '+say(v,x))}
 if(paint==='well'){wells++;if(!under||on==='well')bad12.push('a well '+(under?'inside a well':'on the ground')+' — '+say(v,x))}
 const own=x.text.replace(/&nbsp;/g,'').trim()||(x.dynamic&&!['div','input','select','textarea'].includes(x.tag))||x.tag==='textarea'||x.tag==='input'||x.tag==='select';
 if(!own||['option','style'].includes(x.tag))continue;texts++;
 const ink=C.ink(x),surf=paint||on;
 if(!surf){if(ink!=='tx'&&ink!=='mu')bad11.push('--'+ink+' — '+say(v,x))}
 const k=ink+' on '+(surf||'page');if(!pairs.has(k))pairs.set(k,say(v,x))}
ok(texts>800&&cards>60&&wells>60,'the probe reads the app: '+views.length+' views, '+texts+' texts, '+cards+' cards, '+wells+' wells');
ok(!bad11.length,'rule 11: text straight on the ground is --tx or --mu'+(bad11.length?' — '+bad11.length+': '+[...new Set(bad11)].slice(0,5).join(' | '):''));
ok(!bad12.length,'rule 12: every card stands on the ground, every well in a card'+(bad12.length?' — '+bad12.length+': '+[...new Set(bad12)].slice(0,5).join(' | '):''));
{const low=[];let min=[99,''];for(const [k,ex] of pairs){const [ink,surf]=k.split(' on ');for(const E of T.envs){if(!E.c(ink)||(surf!=='page'&&!E.c(surf))){low.push(k+' is no colour pair — '+ex);break}
  const r=E.worst(ink,surf);if(r<min[0])min=[r,'--'+k+' ('+E.name+')'];if(r<4.5){low.push('--'+k+' '+r.toFixed(2)+' ('+E.name+') — '+ex);break}}}
 ok(!low.length,'every rendered (ink, surface) pair is >= 4.5:1 in all '+T.envs.length+' environments ('+pairs.size+' pairs; lowest '+min[0].toFixed(2)+' '+min[1]+')'+(low.length?' — '+low.slice(0,6).join(' | '):''))}
// the checker itself: a card in a card, a well on the page and an accent word on the page are all caught
{const t=nodes(parse('<div class="card"><div class="ex"><div class="exlog">a</div></div></div><div class="mini">b</div><span style="color:var(--accent)">c</span>'));
 ok(C.paint(t[1])==='card'&&C.paint(C.under(t[1]))==='card'&&C.paint(t[2])==='well'&&C.paint(t[3])==='well'&&!C.under(t[3])&&C.ink(t[4])==='accent'&&!C.under(t[4]),'checker self-test: the cascade sees a nested card, a well on the ground and an accent word on the ground')}
// app/theme.js
{const go=(seed,on)=>{const m=run(MOD,2026,9,26,{seed:[['dj-seeded','x'],...seed],patch:s=>s.replace('.map(q=>matchMedia(q))','.map(q=>({matches:'+JSON.stringify(on||'')+'.length>0&&q.includes('+JSON.stringify(on||'')+'),addEventListener(){}}))'),probe:'JSON.stringify([document.documentElement.dataset.theme,document.documentElement.dataset.glass,document.documentElement.dataset.accent])'});return m.fatal?m.fatal.split('\n')[0]:JSON.parse(m.probe).join()};
 const none=go([]),set=go([['dj-ui','{"theme":"dark","glass":"solid","accent":"ice"}']]),odd=go([['dj-ui','{"theme":"sepia","glass":1,"accent":"toString"}']]),torn=go([['dj-ui','{bad']]),list=go([['dj-ui','[1]']]),more=go([],'contrast'),less=go([['dj-ui','{"accent":"bright"}']],'reduced-transparency');
 ok(none==='auto,regular,deep','dj-ui absent: follow the phone, Regular glass, Deep ('+none+')');
 ok(set==='dark,solid,ice','the owner\'s choices reach <html> ('+set+')');
 ok(odd==='auto,regular,deep'&&torn===odd&&list===odd,'an unknown value, an unreadable or a wrong-shaped dj-ui is the default ('+[odd,torn,list].join(' · ')+')');
 ok(more==='auto,solid,deep'&&less==='auto,solid,bright','Increase Contrast and Reduce Transparency mean Solid ('+more+' · '+less+')');
 const head=html.slice(0,html.indexOf('</head>'));ok(/styles\.css"[\s\S]*app\/config\.js"[\s\S]*app\/store\.js"[\s\S]*app\/theme\.js"/.test(head),'theme.js runs in <head>, after the stylesheet link, config and store: the first paint is already themed');}
};

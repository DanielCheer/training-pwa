/* app/settings.js — the Settings sheet (v213), opened by the gear in the top corner of every tab. How the app looks (one
   row per UI_PREFS list, app/theme.js; setUiPref is the one write), when this phone last synced with the PC and a button
   to do it now, and the 3D demos / licences that used to end Home (their markup is in the sheet, index.html). */
const UI_TITLE={accent:'Blue'},UI_NOTE={theme:'Auto follows your phone.'};
const uiWord=s=>s[0].toUpperCase()+s.slice(1);
/* The swatch is the accent's own fill (--sw-<accent>, styles.css), always beside its name. */
function settingsLookHtml(){const p=uiPrefs(readCache(UI_KEY));
 return Object.entries(UI_PREFS).map(([k,vals])=>`<div class="setrow"><h3 class="setl" id="setl-${k}">${UI_TITLE[k]||uiWord(k)}</h3><div class="seg" role="group" aria-labelledby="setl-${k}">${vals.map(v=>`<button type="button" id="set-${k}-${v}" class="${p[k]===v?'on':''}" aria-pressed="${p[k]===v}" onclick="pickUi('${k}','${v}')">${k==='accent'?`<i class="swatch" style="background:var(--sw-${v})" aria-hidden="true"></i>`:''}${uiWord(v)}</button>`).join('')}</div>${UI_NOTE[k]?`<div class="small">${UI_NOTE[k]}</div>`:''}${k==='glass'?'<div id="setSolid" role="status"></div>':''}</div>`).join('')}
/* Mark the stored picks in place (the tapped button keeps its focus) and say why Glass is Solid when the phone asks for it. */
function paintSettings(){const p=uiPrefs(readCache(UI_KEY));
 Object.entries(UI_PREFS).forEach(([k,vals])=>vals.forEach(v=>{const b=$('set-'+k+'-'+v);if(b){b.classList.toggle('on',p[k]===v);b.setAttribute('aria-pressed',String(p[k]===v))}}));
 const n=$('setSolid'),why=uiSolidWhy();
 if(n)n.innerHTML=why.length?`<div class="callout warn"><b>${why.join(' and ')}</b> ${why.length>1?'are':'is'} on in your phone's settings, so the app stays <b>Solid</b> whatever you pick here. Your pick is kept for when you turn ${why.length>1?'them':'it'} off (iPhone Settings app › Accessibility › Display &amp; Text Size).</div>`:''}
/* A pick that could not be stored changes nothing and says so here: the storage-full banner (lsSet) is under the sheet. */
function pickUi(k,v){let bad='';
 try{if(!setUiPref(k,v))bad='the phone\'s storage for this app is full'}catch(e){bad=String(e&&e.message||e);console.error('dj-ui: '+bad)}
 if(!bad){schedulePush();if(k==='theme')form3dRepaint()}
 paintSettings();$('settingsMsg').textContent=bad?'Not saved, so nothing changed: '+bad+'.':''}

/* ── Sync ── The same freshness the Meals strip shows (dj-push-last, the last failed push, the inbox), and one button. */
let _syncBusy=false,_syncMsg='';
function syncedAtTxt(iso){const ms=Date.parse(iso||'');if(!isFinite(ms))return 'Never synced with the PC';
 const day=fmtDayKey(new Date(ms));return 'Synced '+(day===localDayKey()?'':fmtHistDate(day)+' ')+'at '+fmtClock(ms)+' ('+agoTxt(iso)+')'}
function renderSettingsSync(){const el=$('settingsSync');if(!el)return;
 if(!serverHas('push')){el.innerHTML='<div class="small">This copy of the app runs without a PC, so there is nothing to sync.</div>';return}
 const line=(warn,t)=>`<div class="small"${warn?' style="color:var(--ye)"':''}>${warn?'⚠ ':''}${t}</div>`;
 el.innerHTML=line(false,`<b style="color:var(--tx)">${syncedAtTxt(localStorage.getItem('dj-push-last'))}</b>`)+pushFailLine(line)+inboxSyncLine(line)
  +`<button type="button" class="btn sec block" onclick="syncNow()"${_syncBusy?' disabled':''}>${_syncBusy?'Syncing…':'Sync now'}</button><div class="small" role="status">${escHtml(_syncMsg)}</div>`}
async function syncNow(){if(_syncBusy)return;_syncBusy=true;_syncMsg='';renderSettingsSync();
 try{const r=await syncPhone(),left=r.photos,fail=loadPushFail();
  _syncMsg=pushBlocked?FOREIGN_DEVICE_MSG:!r.ok?(fail&&fail.status?'The PC refused it (HTTP '+fail.status+').':'Could not reach the PC. Is it on, and is Tailscale on?'):left?'Synced, but '+left+' photo'+(left===1?' is':'s are')+' still waiting to upload.':'Synced.'}
 catch(e){_syncMsg='Sync failed: '+String(e&&e.message||e);console.error(_syncMsg)}
 finally{_syncBusy=false;renderSettingsSync()}}

function openSettings(opener){$('settingsLook').innerHTML=settingsLookHtml();$('settingsMsg').textContent='';_syncMsg='';
 paintSettings();renderSettingsSync();renderForm3dOffline();openSheet('settings',opener)}
UI_SOLID_MEDIA.forEach(s=>s.m.addEventListener('change',paintSettings)); // the phone's own setting changed under an open sheet (theme.js has re-applied it)

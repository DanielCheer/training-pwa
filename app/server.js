/* app/server.js — the companion server's features (v189: moved from app/food.js). SERVER (data/profile.js) lists
   the features this install has; null = a static checkout (the public demo) with none. The network paths also need
   an http(s) origin: file:// has no server behind it. Computed once.
   v189 (A13): the features are one list, SERVER_FEATURES. A SERVER key that is not on it is a config error (a typo
   used to switch a feature off silently), and so is asking serverHas() about one. */
const SERVER_FEATURES=['push','inbox','autofill','drafts','photos','money','summary','car','form','statements']; // v204: form = the video form check (form-check.py); v210: statements = the statement totals feed (serve.py)
if(SERVER!==null&&(typeof SERVER!='object'||Array.isArray(SERVER)))cfgFail('SERVER must be null or an object of feature flags.');
else if(SERVER)Object.keys(SERVER).forEach(k=>{if(!SERVER_FEATURES.includes(k))cfgFail('SERVER.'+k+' is not a server feature ('+SERVER_FEATURES.join(', ')+').');
 else if(typeof SERVER[k]!='boolean')cfgFail('SERVER.'+k+' must be true or false.')});
const HAS_SERVER=!!SERVER&&location.protocol.startsWith('http');
function serverHas(f){if(!SERVER_FEATURES.includes(f)){cfgFail('serverHas("'+f+'"): not a server feature.');return false}
 return HAS_SERVER&&!!SERVER[f]}

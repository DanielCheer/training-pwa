/* Public harness section — the "New version ready" toast can be dismissed (v148). The sandbox DOM is a stub
   (getElementById always returns an element), so this checks the toast's markup and the dismiss function's
   behaviour on a stub element rather than a real render. */
module.exports=({run,ok,MOD})=>{
console.log('\n=== P48. Dismissable update toast (v148) ===');
const probe=`(function(){var R={};
 R.fns=typeof showUpdateToast=='function'&&typeof dismissUpdateToast=='function';
 R.src=String(showUpdateToast);
 var removed=0,orig=document.getElementById;document.getElementById=function(id){return id=='swToast'?{remove:function(){removed++}}:orig.call(document,id)};
 dismissUpdateToast();R.removed=removed;
 document.getElementById=function(id){return id=='swToast'?null:orig.call(document,id)};
 try{dismissUpdateToast();R.noToastOk=true}catch(e){R.noToastOk=false}
 document.getElementById=orig;
 return R})()`;
const n=run(MOD,2026,9,26,{probe});
if(n.fatal){ok(false,'threw '+n.fatal.split('\n').slice(0,3).join(' | '));return}
const R=n.probe;
ok(R.fns,'showUpdateToast and dismissUpdateToast exist');
ok(/onclick="location\.reload\(\)"[^>]*>Reload</.test(R.src),'the Reload button still reloads');
ok(/class="toastx"[^>]*onclick="dismissUpdateToast\(\)"[^>]*>✕</.test(R.src)&&/aria-label="Dismiss/.test(R.src),'a labelled ✕ button calls dismissUpdateToast()');
ok(R.removed===1,'dismissUpdateToast removes the toast element');
ok(R.noToastOk,'dismissing with no toast on screen is a no-op');
};

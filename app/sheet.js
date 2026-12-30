/* app/sheet.js — the sheet (v213): a half sheet that rises over the page, the app's one modal pattern (the media lightbox
   keeps its own). A sheet is a <dialog class="sheet glass-thick"> in index.html with a title it is labelled by, a Close
   button and a .sheet-b that scrolls; its owner renders the content, then calls openSheet. showModal gives the focus trap,
   Escape and the inert page; this file adds what it does not: a tap outside or a downward swipe on the head closes it, and
   focus goes back to the button that opened it.
   coverPage: while a sheet or the lightbox covers the page, body.covered hides the tab bar, the timer and the top button
   (the sheet is then the only blur, and they do not show through it) and stops the page behind from scrolling. */
const SHEET_SWIPE_PX=40;
let _sheetOpener=null;
function coverPage(on){document.body.classList.toggle('covered',on)}
function openSheet(id,opener){const d=$(id);if(!d||d.open)return false;
 _sheetOpener=opener||document.activeElement; // passed in by the button: iOS does not focus a tapped one
 d.onclick=e=>{if(e.target!==d)return;const r=d.getBoundingClientRect(); // a tap on the backdrop lands on the dialog; so does a drag from one part of the sheet to another
  if(e.clientY<r.top||e.clientY>r.bottom||e.clientX<r.left||e.clientX>r.right)closeSheet(id)};
 d.onclose=()=>{coverPage(false);const o=_sheetOpener;_sheetOpener=null;if(o&&o.focus)o.focus({preventScroll:true})}; // every way out ends here, Escape included
 const h=d.querySelector('.sheet-h');let y=null;
 if(h){h.onpointerdown=e=>{y=e.clientY};h.onpointerup=e=>{if(y!==null&&e.clientY-y>SHEET_SWIPE_PX)closeSheet(id);y=null}}
 d.showModal();coverPage(true);return true}
function closeSheet(id){const d=$(id);if(d&&d.open)d.close()}

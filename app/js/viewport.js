/* RecallHSC · the on-screen keyboard (iPad, phones). iPadOS Safari keeps the layout viewport the same size when the
   keyboard opens and only shrinks the visual viewport, so anything pinned to the bottom (the dock with Check) ends up
   under the keyboard, and the line being typed can slide out of view. This keeps both visible:
   - --vvh / --vvt / --kb hold the visible height, its offset and the keyboard height (CSS uses them);
   - body.kb is set while a keyboard covers part of the screen; the dock then sits right on top of the keyboard;
   - after every keystroke and on every viewport change, the caret is scrolled into the visible part of the page.
   The source of the measurements can be swapped in tests (RecallViewport._source), since a desktop browser has no
   on-screen keyboard to open. */
(function(){
'use strict';
const root=document.documentElement,body=document.body,$=id=>document.getElementById(id);
let source=()=>{const v=window.visualViewport;return v?{h:v.height,top:v.offsetTop,ih:innerHeight}:{h:innerHeight,top:0,ih:innerHeight}};
let raf=0,kb=0,open=false,last='',dockY=null;
const editing=()=>{const a=document.activeElement;return !!a&&((a.id==='ta'&&!body.classList.contains('hw'))||a.matches&&a.matches('input[type=text],input:not([type]),input[type=email],textarea,[contenteditable=true]'))};
function measure(){
  raf=0;
  const v=source(),h=Math.round(v.h),top=Math.max(0,Math.round(v.top));
  kb=Math.max(0,Math.round(v.ih-h-top));
  // a real on-screen keyboard (at least 260px), not Safari's bars or the small floating shortcut/AutoFill bar that
  // iPadOS shows with a Pencil or hardware keyboard: the dock only rides up for a real keyboard
  const now=kb>260&&editing();
  // written only when they change: a new value on the root restyles the whole page, and Safari sends viewport events
  // all the time while the keyboard is up
  const vals=h+'|'+top+'|'+(now?kb:0);
  if(vals!==last){last=vals;root.style.setProperty('--vvh',h+'px');root.style.setProperty('--vvt',top+'px');root.style.setProperty('--kb',(now?kb:0)+'px')}
  if(now!==open){open=now;body.classList.toggle('kb',open)}
  placeDock(v);
  if(open)keepCaret();
}
function placeDock(v){
  const d=$('dock');if(!d)return;
  if(!open){if(dockY!==null){dockY=null;d.style.transform=''}return}
  // fixed to the top of the layout viewport, moved down to sit on the keyboard (iOS ignores bottom:0 here)
  const y=Math.round(v.top+v.h-d.offsetHeight);
  if(y!==dockY){dockY=y;d.style.transform=`translateY(${y}px)`}
}
/* scroll the page so the caret (or the focused field) is inside the visible part, clear of the top bar and the dock */
function keepCaret(){
  const v=source(),a=document.activeElement;if(!a)return;
  const target=a.id==='ta'?($('caret')&&$('caret').offsetParent?$('caret'):$('typebox')):a;
  if(!target||!target.getBoundingClientRect)return;
  const r=target.getBoundingClientRect();if(!r.height&&!r.width)return;
  const topBar=document.querySelector('.top'),dock=$('dock');
  const minY=v.top+(topBar?topBar.offsetHeight:0)+12;
  const maxY=v.top+v.h-(a.id==='ta'&&dock&&open?dock.offsetHeight:0)-16;
  let dy=0;
  if(r.bottom>maxY)dy=r.bottom-maxY;else if(r.top<minY)dy=r.top-minY;
  if(Math.abs(dy)>1)window.scrollBy({top:dy,behavior:'auto'});
}
const kick=()=>{if(!raf)raf=requestAnimationFrame(measure)};
if(window.visualViewport){visualViewport.addEventListener('resize',kick);visualViewport.addEventListener('scroll',kick)}
addEventListener('resize',kick);
addEventListener('orientationchange',()=>setTimeout(kick,250));
document.addEventListener('focusin',kick);document.addEventListener('focusout',()=>setTimeout(kick,60));
// the answer box: the app calls keepCaret() after placing its caret (js/app.js placeCaret), in the same frame;
// other fields here
document.addEventListener('input',e=>{if(open&&e.target&&e.target.id!=='ta')requestAnimationFrame(keepCaret)},true);
measure();
self.RecallViewport={measure,keepCaret,state:()=>({kb,open}),_source(fn){source=fn;measure()}};
})();

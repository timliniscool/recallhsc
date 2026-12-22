/* RecallHSC · the banner that points people to HSC Question Bank (https://timliniscool.github.io/hsc/). It stays until
   it's opened or dismissed, once per device, and never shows during onboarding. */
(function(){
'use strict';
const P='essayRecall2.',KEY=P+'hscBanner',URL_='https://timliniscool.github.io/hsc/';
const get=k=>{try{return localStorage.getItem(k)}catch(_){return null}};
const $=id=>document.getElementById(id);
// onboarding: a first visit, until how it works, adding an essay and where to start are all closed
const onboarding=()=>get(P+'seen')==null||['howto','upModal','modal'].some(id=>{const e=$(id);return e&&!e.hidden})||!!$('intro');
let waiting=0;
function banner(){
  if($('hscBanner')||get(KEY)==='no'||(navigator.webdriver&&!self.__hscBanner))return;
  if(onboarding()){clearTimeout(waiting);waiting=setTimeout(banner,400);return}
  const d=document.createElement('div');d.id='hscBanner';d.className='hscbar';d.setAttribute('role','region');d.setAttribute('aria-label','HSC Question Bank');
  d.innerHTML='<span>New: <b>HSC Question Bank</b>. Thousands of HSC maths questions, sorted by topic and difficulty.</span><a class="btn small primary" id="hscGo" href="'+URL_+'" target="_blank" rel="noopener">Open it</a><button type="button" class="btn small" id="hscNo">Not now</button>';
  document.body.appendChild(d);
  // sit just above the toolbar, whatever its height (it wraps to two rows on phones)
  const dock=document.querySelector('.dock'),fit=()=>{if(dock&&dock.offsetHeight)d.style.setProperty('--dockh',dock.offsetHeight+'px')};
  fit();const ro=dock&&self.ResizeObserver?new ResizeObserver(fit):null;if(ro)ro.observe(dock);
  const close=()=>{if(ro)ro.disconnect();try{localStorage.setItem(KEY,'no')}catch(_){}d.remove()};
  $('hscGo').addEventListener('click',()=>setTimeout(close,0));$('hscNo').onclick=close;
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',banner);else setTimeout(banner,0);
})();

/* RecallHSC · first paint. Runs in <head>, before the page is drawn, so the first frame already has the right theme,
   text size and sidebar state: no flash of the light theme on a dark iPad, and nothing jumps when app.js starts.
   app.js (applyA11y) keeps these classes in step afterwards. Storage is read defensively: it is untrusted input. */
(function(){
'use strict';
try{if(localStorage.getItem('essayRecall2.design')==='legacy'&&!/[?&]new(=|&|$)/.test(location.search)&&!/\/(beta|music|legacy)(\/|$)/.test(location.pathname)){location.replace('legacy/'+location.search+location.hash);return}}catch(e){}
var d=document.documentElement,s={};
d.classList.add('booting');setTimeout(function(){d.classList.remove('booting')},2500); // boot.js lifts it as soon as the page is ready
try{s=JSON.parse(localStorage.getItem('essayRecall2.settings')||'{}')||{}}catch(e){s={}}
var mq=function(q){try{return matchMedia(q).matches}catch(e){return false}};
var dark=s.theme==='dark'||(s.theme!=='light'&&mq('(prefers-color-scheme: dark)'))||s.gamify===true;
if(dark)d.classList.add('dark');
var fs=Number(s.fs);if(isFinite(fs)&&fs>=.9&&fs<=1.4)d.style.setProperty('--fs',String(fs));
try{if(localStorage.getItem('essayRecall2.sideOff')==='1')d.classList.add('side-off')}catch(e){}
var m=document.querySelector('meta[name=theme-color]');if(m)m.setAttribute('content',dark?'#121212':'#f4f9ff');
})();

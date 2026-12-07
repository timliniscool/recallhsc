/* RecallHSC · load on demand. Features that aren't switched on or opened don't load at startup: their scripts and styles
   are added here the first time they're needed (in order, once each). The service worker caches each file the first time
   it's fetched, so a feature used once keeps working offline.
     lazyScript(src | [src…])  → Promise (scripts run one after another, in the order given)
     lazyStyle(href)           → Promise
     whenIdle(fn)              runs fn when the page is idle (or after 3 s at most) */
(function(){
'use strict';
const done=new Map();
function one(src){
  if(done.has(src))return done.get(src);
  const p=new Promise((res,rej)=>{
    if(document.querySelector('script[src="'+src+'"]')){res();return}
    const s=document.createElement('script');s.src=src;s.async=false;
    s.onload=()=>res();s.onerror=()=>{done.delete(src);rej(new Error('Couldn’t load '+src+' (offline?)'))};
    document.body.appendChild(s);
  });
  done.set(src,p);return p;
}
function lazyScript(list){
  list=Array.isArray(list)?list:[list];
  return list.reduce((p,src)=>p.then(()=>one(src)),Promise.resolve());
}
function lazyStyle(href){
  if(done.has(href))return done.get(href);
  const p=new Promise((res,rej)=>{
    if(document.querySelector('link[href="'+href+'"]')){res();return}
    const l=document.createElement('link');l.rel='stylesheet';l.href=href;
    l.onload=()=>res();l.onerror=()=>{done.delete(href);rej(new Error('Couldn’t load '+href))};
    document.head.appendChild(l);
  });
  done.set(href,p);return p;
}
// after the page has loaded and been shown, when nothing else is happening
const idle=fn=>{if('requestIdleCallback' in self)requestIdleCallback(fn,{timeout:3000});else setTimeout(fn,300)};
const whenIdle=fn=>{if(document.readyState==='complete')idle(fn);else addEventListener('load',()=>idle(fn),{once:true})};
self.lazyScript=lazyScript;self.lazyStyle=lazyStyle;self.whenIdle=whenIdle;

/* stand-ins for Don (js/pet.js) and arcade mode (js/game.js) until they load: app.js calls them directly. Each script
   declares the real one (const Pet / const Game), which takes over the name from then on. */
const noop=()=>{};
self.Pet={_stub:true,event:noop};
let gameP=null;
self.loadGame=()=>gameP||(gameP=Promise.all([lazyStyle('https://fonts.googleapis.com/css2?family=Press+Start+2P&display=swap').catch(noop),lazyScript('js/game.js')])
  // (Game and SET here are the page's globals: the real Game once js/game.js has run)
  .then(()=>{if(Game._stub)return;Game.set(!!SET.gamify);if(typeof task!=='undefined'&&task)Game.task(task)}).catch(e=>{gameP=null;throw e}));
self.Game={_stub:true,set(on){if(on)loadGame().catch(e=>self.toast&&toast(e.message))},task:noop,progress:noop,pass:noop,fail:noop};
// arcade mode already on: load it here, in the page's order (this file runs after app.js, before the start-up), so the
// first paint is already the arcade
if(typeof SET!=='undefined'&&SET.gamify){
  document.write('<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Press+Start+2P&display=swap"><script src="js/game.js"><\/script>');
  gameP=Promise.resolve();
}
})();

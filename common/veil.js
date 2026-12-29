// Veil browser helper. Keep this file beside the veil/ runtime directory.
// It never submits an image, contacts an inference service or records a URL.
(()=>{
  'use strict';
  if(window.Veil)return;
  const url=new URL('./veil/engine.mjs',document.currentScript.src);
  const engine=()=>import(url.href);
  const states=new WeakMap();
  const selector='img,[data-veil-src]';
  const locationOf=el=>el.dataset.veilSrc||el.currentSrc||el.getAttribute('src')||'';
  const busy=new Set(), todo=new Map();
  function restore(el){
    const state=states.get(el);
    if(state?.blocked){
      if(state.visibility)el.style.setProperty('visibility',state.visibility,state.priority);
      else el.style.removeProperty('visibility');
      if(state.aria==null)el.removeAttribute('aria-hidden');
      else el.setAttribute('aria-hidden',state.aria);
    }
    states.delete(el);
    delete el.dataset.veilStatus;
    todo.delete(el);
  }
  function block(el,state,reason){
    state.visibility=el.style.getPropertyValue('visibility');
    state.priority=el.style.getPropertyPriority('visibility');
    state.aria=el.getAttribute('aria-hidden');
    state.blocked=true;
    el.dataset.veilStatus=reason;
    el.style.setProperty('visibility','hidden','important');
    el.setAttribute('aria-hidden','true');
    el.dispatchEvent(new CustomEvent('veil-blocked',{bubbles:true,detail:{reason}}));
  }
  async function pixels(el,src){
    if(!el.isConnected)throw Error('Detached');
    if(/^(blob|data):/i.test(src)){
      // Read the same local bytes, including animation markers. Revoked
      // ObjectURLs remain drawable after the application decoded its image.
      try{
        const response=await fetch(src,{credentials:'omit',redirect:'error'});
        if(response.ok)return await response.blob();
      }catch{}
    }
    let img=el;
    if(!(img instanceof HTMLImageElement)){
      img=new Image();
      img.crossOrigin='anonymous';
      img.src=src;
      await img.decode();
    }
    // Inspect the displayed pixels without a second network request. Never
    // reveal uninspectable cross-origin content after a failed check.
    if(!img.naturalWidth||!img.naturalHeight)throw Error('Unreadable image');
    const scale=Math.min(1,1024/Math.max(img.naturalWidth,img.naturalHeight));
    const canvas=document.createElement('canvas');
    canvas.width=Math.max(1,Math.round(scale*img.naturalWidth));
    canvas.height=Math.max(1,Math.round(scale*img.naturalHeight));
    canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height);
    return await new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error('Unreadable image')),'image/png'));
  }
  async function review(el,state){
    const current=()=>el.isConnected&&states.get(el)===state&&locationOf(el)===state.src;
    if(!current())return;
    try{
      const image=await pixels(el,state.src);
      if(!current())return;
      const visible=await (await engine()).allowDisplay(image);
      if(!current())return;
      if(visible)el.dataset.veilStatus='pass';
      else block(el,state,'blocked');
    }catch{if(current())block(el,state,'unavailable');}
  }
  function pump(){
    // Avoid retaining hundreds of full decoded images on long pages.
    while(todo.size && busy.size<3){
      const [el,state]=todo.entries().next().value;
      todo.delete(el);
      busy.add(state);
      review(el,state).finally(()=>{busy.delete(state);pump();});
    }
  }
  function watch(el){
    const src=locationOf(el);
    if(!src||el.hasAttribute('data-veil-static')&&new URL(src,document.baseURI).origin===location.origin&&/\.svg$/i.test(src))return;
    if(states.get(el)?.src===src)return;
    restore(el);
    if(el instanceof HTMLImageElement&&(!el.complete||!el.naturalWidth))return;
    const state={src};
    states.set(el,state);
    el.dataset.veilStatus='checking';
    todo.set(el,state);
    queueMicrotask(pump);
  }
  function subtree(root){
    if(root.matches?.(selector))watch(root);
    root.querySelectorAll?.(selector).forEach(watch);
  }
  const changes=new MutationObserver(records=>{
    for(const change of records){
      if(change.type==='attributes'){
        const el=change.target;
        if(el.matches(selector)||states.has(el)){
          restore(el);
          watch(el);
        }
      }else for(const node of change.addedNodes)if(node.nodeType===1)subtree(node);
    }
  });
  document.addEventListener('load',e=>{
    if(e.target instanceof HTMLImageElement){
      restore(e.target);
      watch(e.target);
    }
  },true);
  changes.observe(document,{subtree:true,childList:true,attributes:true,attributeFilter:['src','srcset','data-veil-src']});
  subtree(document);
  window.Veil=Object.freeze({
    async check(input){return (await engine()).check(input);},
    async requireUpload(input){return (await engine()).requireUpload(input);},
    async requireFile(input,name){return (await engine()).requireFile(input,name);},
    watch
  });
})();

import {evaluate} from './inference.mjs';
self.onmessage=async({data})=>{
  if(typeof createImageBitmap!=='function'||typeof OffscreenCanvas!=='function'){
    self.postMessage({needsWindow:true});
    return;
  }
  try{self.postMessage({pass:await evaluate(data,phase=>self.postMessage({phase}))});}
  catch(error){self.postMessage({error:error.message||'Image check unavailable.',needsWindow:error.name==='NotSupportedError'});}
};

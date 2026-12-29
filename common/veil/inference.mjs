import {decide,tensorBytes} from './policy.mjs';
export const hashes=Object.freeze({
  'nudenet.onnx.bin':'c15d8273adad2d0a92f014cc69ab2d6c311a06777a55545f2c4eb46f51911f0f',
  'marqo.onnx.bin':'50256dde930a4ceeb8953246ba7345158e02cc0a201a173402ab3e6e3a76f40a',
  'ort-wasm-simd-threaded.wasm':'45eaee27761ad883742a8d4b8fce1538d60ce43b51adf1726fafccc59b8c1a15'
});
export async function digest(bytes){
  const hash=await crypto.subtle.digest('SHA-256',bytes);
  return Array.from(new Uint8Array(hash),v=>v.toString(16).padStart(2,'0')).join('');
}
export async function init(ort,read){
  async function checked(name){
    const data=await read(name);
    if(await digest(data)!==hashes[name])throw Error('Local model package failed verification.');
    return data;
  }
  ort.env.logLevel='error';
  ort.env.wasm.numThreads=1;
  ort.env.wasm.proxy=false;
  const [wasm,nude,marqo]=await Promise.all(['ort-wasm-simd-threaded.wasm','nudenet.onnx.bin','marqo.onnx.bin'].map(checked));
  ort.env.wasm.wasmBinary=wasm;
  const create=data=>ort.InferenceSession.create(data,{executionProviders:['wasm']});
  const detector=await create(nude),classifier=await create(marqo);
  async function infer(session,size,rgba){
    const input=new ort.Tensor('float32',tensorBytes(rgba,size),[1,3,size,size]);
    const result=await session.run({[session.inputNames[0]]:input});
    return result[session.outputNames[0]].data;
  }
  return async raster=>{
    const boxes=await infer(detector,320,await raster(320));
    const logits=await infer(classifier,384,await raster(384));
    return decide(boxes,logits);
  };
}

import {inspect,dimensions} from './formats.mjs';
import {fit} from './policy.mjs';

// A host may omit the local runtime. Only a definite absence is optional
// for display. A timeout, invalid digest or failed scan is a different error.
export class MissingModel extends Error {
  constructor(){super('Local image models are not installed. Upload requires a fresh scan.');}
}
function absent(response){return response.status===404||response.status===410;}
async function runtime(){
  try{return await import('./ort.wasm.bundle.min.mjs');}
  catch{
    // Dynamic imports do not expose the HTTP status. Confirm absence only
    // on the error path, without downloading a second copy of the runtime.
    const url=new URL('./ort.wasm.bundle.min.mjs',import.meta.url);
    const response=await fetch(url,{method:'HEAD',credentials:'omit',redirect:'error',signal:AbortSignal.timeout(10000)});
    if(absent(response))throw new MissingModel();
    throw Error('Could not load the local ONNX runtime. Reload Veil.');
  }
}

let session;
async function asset(name){
  let response;
  try{
    response=await fetch(new URL('./'+name,import.meta.url),{
      credentials:'omit',redirect:'error',signal:AbortSignal.timeout(90000)
    });
    if(response.ok)return new Uint8Array(await response.arrayBuffer());
  }catch{}
  if(response&&absent(response))throw new MissingModel();
  throw Error('Could not load '+name+' from this site. Reload the page and try again.');
}

async function decode(bytes,type){
  const blob=new Blob([bytes],{type});
  if(typeof document==='undefined')return createImageBitmap(blob,{imageOrientation:'from-image'});
  const image=new Image(),src=URL.createObjectURL(blob);
  try{
    image.src=src;
    await image.decode();
    return image;
  }catch{throw Error('This browser could not read the image. Try a still JPEG or PNG.');}
  finally{URL.revokeObjectURL(src);}
}

// The window path is for embedded browsers that restrict module workers or
// OffscreenCanvas. Both paths require the same verified models and verdict.
export async function evaluate(bytes,phase=()=>{}){
  const source=await decode(bytes,inspect(bytes));
  const width=source.naturalWidth||source.width,height=source.naturalHeight||source.height;
  try{
    dimensions(width,height);
    if(!session){
      phase('Preparing local models');
      if(!globalThis.crypto?.subtle)throw Error('Open Veil on HTTPS or localhost to verify the models.');
      if(typeof WebAssembly==='undefined')throw Error('Enable WebAssembly to check images locally.');
      const ort=await runtime();
      try{session=await init(ort,asset);}
      catch(error){
        if(error instanceof MissingModel||/verification|Could not load/i.test(error.message))throw error;
        throw Error('Could not start WebAssembly. Try a current browser with WebAssembly SIMD enabled.');
      }
    }
    phase('Checking both models');
    return await session(size=>{
      const canvas=typeof document==='undefined'?new OffscreenCanvas(size,size):document.createElement('canvas');
      canvas.width=canvas.height=size;
      const ctx=canvas.getContext('2d',{alpha:false,willReadFrequently:true});
      if(!ctx)throw new DOMException('Canvas rendering unavailable.','NotSupportedError');
      ctx.imageSmoothingQuality=size===384?'high':'low';
      const [w,h]=fit(width,height,size);
      ctx.fillStyle='#fff';
      ctx.fillRect(0,0,w,h);
      ctx.drawImage(source,0,0,w,h);
      return ctx.getImageData(0,0,size,size).data;
    });
  }finally{source.close?.();}
}

// Decode non-interactively, never attach vector markup to the page. Some
// browsers have no SVG decoder in workers, so send a local raster instead.
export async function renderIcon(bytes){
  const img=await decode(bytes,'image/svg+xml');
  dimensions(img.naturalWidth,img.naturalHeight);
  const canvas=document.createElement('canvas');
  const scale=1024/Math.max(img.naturalWidth,img.naturalHeight);
  canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));
  canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));
  canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height);
  return new Promise((ok,fail)=>canvas.toBlob(b=>b?ok(b):fail(Error('Unreadable SVG icon.')),'image/png'));
}

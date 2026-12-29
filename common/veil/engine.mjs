import {MAX_BYTES,looksLikeImage,inspect} from './formats.mjs';
import {digest,evaluate,renderIcon} from './inference.mjs';

// Serialize inference in one reusable worker. Cached verdicts apply only
// to display, never to a new upload. No persistent store is used.
let worker,timer,queue=Promise.resolve(),waiting=0,useWindow=false;
const verdicts=new Map(),pending=new Map();
function dispose(){worker?.terminate();worker=undefined;clearTimeout(timer);}
async function infer(data,notify,original){
  if(useWindow)return evaluate(data,notify);
  const verdict=await new Promise((resolve,reject)=>{
    clearTimeout(timer);
    let handle;
    try{handle=worker??=new Worker(new URL('./worker.mjs',import.meta.url),{type:'module'});}
    catch{return resolve(null);}
    function finish(error,value){
      clearTimeout(timer);
      handle.onmessage=handle.onerror=handle.onmessageerror=null;
      if(error||value===null)dispose();
      else timer=setTimeout(dispose,120000);
      if(error)reject(error);
      else resolve(value);
    }
    handle.onerror=event=>{event.preventDefault();finish(null,null);};
    handle.onmessageerror=()=>finish(null,null);
    handle.onmessage=({data})=>{
      if(data?.phase){notify?.(data.phase);return;}
      if(data?.needsWindow)return finish(null,null);
      if(typeof data?.pass!=='boolean')finish(Error(data?.error||'Incomplete local verdict.'));
      else finish(null,data.pass);
    };
    timer=setTimeout(()=>finish(Error('Local scanner timed out. Try again.')),115000);
    // Transfer the buffer. The caller still holds the immutable source for retries.
    try{handle.postMessage(data,[data.buffer]);}catch{finish(null,null);}
  });
  if(verdict!==null)return verdict;
  useWindow=true;
  notify?.('Retrying locally in this tab');
  const retry=original instanceof Blob?new Uint8Array(await original.arrayBuffer()):original;
  return evaluate(retry,notify);
}
export async function check(input,{display=false,onPhase}={}){
  if(!(input instanceof Blob || input instanceof Uint8Array))throw Error('Expected an image file or Uint8Array.');
  if((input.size??input.length)>MAX_BYTES)throw Error('Maximum image size is 16 MiB.');
  if(waiting>=32)throw Error('Local scanner is busy. Try again.');
  waiting++;
  try{
    let bytes=input instanceof Blob?new Uint8Array(await input.arrayBuffer()):new Uint8Array(input);
    if(inspect(bytes)==='image/svg+xml'){
      input=await renderIcon(bytes);
      bytes=new Uint8Array(await input.arrayBuffer());
      inspect(bytes);
    }
    const key=display?await digest(bytes):null;
    if(key && verdicts.has(key))return verdicts.get(key);
    if(key && pending.has(key))return await pending.get(key);
    const original=input instanceof Blob?input:new Blob([bytes]);
    const work=queue.then(()=>infer(bytes,onPhase,original));
    queue=work.catch(()=>{});
    if(key)pending.set(key,work);
    try{
      const pass=await work;
      if(key){
        verdicts.set(key,pass);
        if(verdicts.size>512)verdicts.delete(verdicts.keys().next().value);
      }
      return pass;
    }finally{if(key)pending.delete(key);}
  }finally{waiting--;}
}
export async function requireUpload(input){
  if(!await check(input))throw Error('Veil blocked this image. Choose a different image.');
}
export async function requireFile(input,name=input.name??''){
  const head=input instanceof Blob?new Uint8Array(await input.slice(0,512).arrayBuffer()):input.subarray(0,512);
  if(looksLikeImage(head,name,input.type||''))await requireUpload(input);
}

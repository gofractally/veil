// node tests/display.mjs [chromium|webkit] — local Playwright only, no models or server.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const pw=await import(process.env.PLAYWRIGHT_MODULE||'playwright-core');
const origin='https://veil.test';

async function test(browser,scenario,expected){
  const page=await browser.newPage({serviceWorkers:'block'});
  const requests=[],errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.route('**/*',route=>{
    const url=new URL(route.request().url());
    if(url.origin===origin&&url.protocol==='blob:')return route.continue();
    if(url.origin!==origin||!['GET','HEAD'].includes(route.request().method())){
      errors.push(url.href);return route.abort();
    }
    const path=url.pathname;
    const js=body=>route.fulfill({contentType:'text/javascript',body});
    if(path==='/')return route.fulfill({contentType:'text/html',body:'<!doctype html><script defer src="/common/veil.js"></script><body>'});
    // Exercise the real engine's negative-verdict path without shipping a classifier.
    if(path.endsWith('/worker.mjs')&&scenario==='negative')return js('self.onmessage=()=>postMessage({pass:false})');
    if(/^\/common\/veil(?:\.js|\/(engine|worker|formats|policy|inference)\.mjs)$/.test(path))
      return js(readFileSync(new URL('..'+path,import.meta.url)));
    requests.push(route.request().method()+' '+path);
    if(path.endsWith('/ort.wasm.bundle.min.mjs')){
      if(scenario.startsWith('runtime'))return route.fulfill({status:Number(scenario.slice(7))});
      return js('export const env={wasm:{}}');
    }
    if(scenario==='corrupt')return route.fulfill({body:'wrong bytes'});
    return route.fulfill({status:scenario==='model410'?410:500});
  });
  await page.goto(origin);
  await page.evaluate(()=>{
    const canvas=document.createElement('canvas');
    canvas.width=canvas.height=20;
    window.display=async color=>{
      const node=document.createElement(color?'img':'span');
      if(color){
        const ctx=canvas.getContext('2d');
        ctx.fillStyle=color;ctx.fillRect(0,0,20,20);
        node.src=canvas.toDataURL();
      }else node.dataset.veilSrc='data:image/png,invalid';
      document.body.append(node);
      for(let i=0;i<500;i++){
        const state=node.dataset.veilStatus;
        if(state&&state!=='checking')return [state,getComputedStyle(node).visibility];
        await new Promise(r=>setTimeout(r,10));
      }
      throw Error('No display verdict');
    };
  });
  const view=color=>page.evaluate(c=>window.display(c),color);
  const result=[expected,expected==='pass'?'visible':'hidden'];
  assert.deepEqual(await view('blue'),result,scenario);
  const count=requests.length;
  if(scenario.startsWith('runtime'))assert.ok(requests.includes('HEAD /common/veil/ort.wasm.bundle.min.mjs'));
  else if(scenario!=='negative')assert.ok(requests.some(path=>path.endsWith('.onnx.bin')),scenario);
  if(expected==='pass'){
    assert.deepEqual(await view('red'),result,scenario);
    assert.equal(requests.length,count,'A second image retried unavailable models');
    assert.deepEqual(await view(null),['unavailable','hidden'],'Malformed PNG');
  }
  const attempts=await page.evaluate(async()=>{
    const bytes=await (await fetch(document.images[0].src)).blob();
    const outcomes=await Promise.allSettled([Veil.check(bytes),Veil.requireUpload(bytes),Veil.requireFile(bytes,'test.png')]);
    return outcomes.map(x=>x.status==='rejected'?'rejected':x.value);
  });
  assert.deepEqual(attempts,[scenario==='negative'?false:'rejected','rejected','rejected'],scenario);
  if(expected==='pass')assert.ok(requests.length>count,'Explicit scans must retry absent assets');
  assert.deepEqual(errors,[]);
  await page.close();
}
for(const name of process.argv[2]?[process.argv[2]]:['chromium','webkit']){
  const browser=await pw[name].launch();
  try{
    for(const [scenario,expected] of Object.entries({negative:'blocked',runtime500:'unavailable',model500:'unavailable',corrupt:'unavailable',runtime404:'pass',model410:'pass'})){
      await test(browser,scenario,expected);
      console.log(name,scenario,expected);
    }
  }finally{await browser.close();}
}

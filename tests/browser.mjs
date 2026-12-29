import assert from 'node:assert/strict';
const pw=await import(process.env.PLAYWRIGHT_MODULE||'playwright-core');
const engine=process.argv[2]||'chromium',url=process.argv[3]||'http://127.0.0.1:4196/';
const browser=await pw[engine].launch({headless:true});
try{
 const page=await browser.newPage({viewport:{width:1280,height:840}});
 const requests=[],errors=[];
 page.on('request',r=>requests.push([r.method(),r.url()]));
 page.on('pageerror',e=>{console.log('Page error',e.message);errors.push(e.message)});
 page.on('console',m=>{if(m.type()==='error')console.log('Console',m.text().slice(0,250));});
 await page.goto(url);
 if(process.env.SNAP)await page.screenshot({path:process.env.SNAP+'-home.png'});
 assert(!requests.some(([,p])=>p.endsWith('.onnx.bin')));
 const file=await page.evaluate(async()=>{
   const c=document.createElement('canvas');c.width=270;c.height=135;
   c.getContext('2d').fillStyle='#2679aa';c.getContext('2d').fillRect(0,0,270,135);
   return c.toDataURL('image/png');
 });
 const pick=async(name,buffer)=>page.setInputFiles('#files',{name,mimeType:'image/png',buffer});
 await pick('local.png',Buffer.from(file.split(',')[1],'base64'));
 await page.waitForSelector('strong[data-result]',{timeout:100000});
 console.log(engine,'actual image',await page.innerText('#list'));
 assert.equal(await page.innerText('strong'),'PASS');
 assert.equal(requests.filter(([,p])=>p.endsWith('.onnx.bin')).length,2);
 await pick('invalid.png',Buffer.from('invalid'));
 await page.waitForSelector('strong[data-result="ERROR"]');
 if(process.env.SNAP)await page.screenshot({path:process.env.SNAP+'-checked.png'});
 await page.click('#clear');
 assert(await page.isHidden('#results'));
 assert(!requests.some(([method,path])=>method!=='GET'||(!path.startsWith(url)&&!path.startsWith('blob:'+url))));
 await page.addScriptTag({url:url+'common/veil.js'});
 await page.evaluate(async file=>{
   const image=document.createElement('img');image.id='preview';image.src=file;document.body.append(image);
   await window.Veil.requireFile(new File(['hello'],'message.txt'));
 },file);
 await page.waitForSelector('#preview[data-veil-status="pass"]',{timeout:30000});
 assert.equal(requests.filter(([,p])=>p.endsWith('.onnx.bin')).length,2);
 assert.equal(await page.evaluate(async()=>window.Veil.check(await (await fetch('/icon.svg')).blob())),true);
 assert(!requests.some(([method,path])=>method!=='GET'||(!path.startsWith(url)&&!path.startsWith('blob:'+url)&&!path.startsWith('data:'))));
 assert.deepEqual(errors,[]);
 console.log(engine,'passed, no remote requests or uploads');
}finally{await browser.close();}

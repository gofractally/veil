import {test} from 'node:test';
import assert from 'node:assert/strict';
import {decide,fit,tensorBytes} from '../common/veil/policy.mjs';
import {inspect,looksLikeImage,dimensions,MAX_BYTES} from '../common/veil/formats.mjs';
import {init} from '../common/veil/inference.mjs';
import sharp from 'sharp';
const scores=()=>new Float32Array(22*2100);
test('both classifiers must pass, either one can block',()=>{
  assert.equal(decide(scores(),[-4,4]),true);
  assert.equal(decide(scores(),[4,-4]),false);
  for(const id of [2,3,4,6,14]){
    const boxes=scores();
    boxes[(4+id)*2100+165]=0.9;
    assert.equal(decide(boxes,[-6,6]),false);
  }
  const boxes=scores();
  boxes[(4+1)*2100+165]=0.9;
  assert.equal(decide(boxes,[-5,5]),true);
});
test('reject invalid tensors and nonfinite scores',()=>{
  assert.throws(()=>decide([],[0,1]));
  assert.throws(()=>decide(scores(),[NaN,0]));
  assert.throws(()=>decide(scores(),[0]));
  const boxes=scores();boxes[10000]=NaN;
  assert.throws(()=>decide(boxes,[0,1]));
});
test('non-square scaling, planes, channel order and normalization',()=>{
  assert.deepEqual(fit(12,6,320),[320,160]);
  assert.deepEqual(fit(12,6,384),[384,384]);
  for(const size of [320,384]){
    const rgba=new Uint8Array(4*size*size);
    rgba[0]=255;
    const data=tensorBytes(rgba,size);
    assert.equal(data[0],size===320?0:1);
    assert.equal(data[2*size*size],size===320?1:-1);
  }
});
test('identify by type, name or signature, skip ordinary site source',()=>{
  assert(looksLikeImage(Buffer.from('GIF89a'),'blob.data'));
  assert(looksLikeImage(Buffer.alloc(0),'image.PnG.br'));
  assert(looksLikeImage(Buffer.alloc(0),'data','image/webp'));
  assert(looksLikeImage(Buffer.from('<?xml version="1.0"?><svg/>')));
  assert(!looksLikeImage(Buffer.from('<html><svg viewBox="">...</svg></html>'),'index.html'));
  assert(!looksLikeImage(Buffer.from('example'),'article.txt'));
});
test('supported static formats and misleading animation headers',async()=>{
  const square=sharp({create:{width:12,height:8,channels:3,background:'#007dcc'}});
  for(const format of ['jpeg','webp','gif','png']){
    const data=await square.clone().toFormat(format).toBuffer();
    assert.equal(inspect(data),'image/'+format);
    if(format==='png'){
      const chunk=Buffer.alloc(12);chunk.write('acTL',4);
      assert.throws(()=>inspect(Buffer.concat([data.subarray(0,33),chunk,data.subarray(33)])));
    }
    if(format==='gif'){
      const offset=13+((data[10]&128)?6<<(data[10]&7):0);
      assert.throws(()=>inspect(Buffer.concat([data.subarray(0,-1),data.subarray(offset)])));
    }
  }
});
test('invalid or oversized input fails before inference',()=>{
  assert.throws(()=>dimensions(16000,16000));
  assert.throws(()=>dimensions(0,10));
  assert.throws(()=>inspect(new Uint8Array(MAX_BYTES+1)));
  assert.throws(()=>inspect(Buffer.from('INVALID IMAGE')));
});
test('wrong model package digest is rejected',async()=>{
  await assert.rejects(init({env:{wasm:{}}},async()=>new Uint8Array(10)),/verification/);
});
test('simple static icons go through the models, other SVG is refused',()=>{
  const svg=s=>Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40">'+s+'</svg>');
  assert.equal(inspect(svg('<circle r="4"/>')),'image/svg+xml');
  for(const tag of ['<animate/>','<image/>','<script/>','<rect fill="url(https://example.invalid)"/>','<g onload="empty()"/>','<foreignObject/>']){
    assert.throws(()=>inspect(svg(tag)));
  }
});

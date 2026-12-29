// Locked local setup. Downloads are limited to build time and contain no user data.
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdtempSync,readFileSync,writeFileSync,rmSync,mkdirSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {hashes} from '../common/veil/inference.mjs';

const [folder, mode, cache] = process.argv.slice(2);
if (!folder || !['--download','--offline','--check'].includes(mode) ||
    ((mode === '--offline') !== Boolean(cache))) {
  throw Error('Usage: node tools/assets.mjs PATH/TO/common (--download | --offline CACHE | --check)');
}
const source = fileURLToPath(new URL('../common/', import.meta.url));
const target = resolve(folder);
const dir = join(target, 'veil');
const scripts = ['veil.js', ...['formats','policy','engine','inference','worker'].map(n=>'veil/'+n+'.mjs')];
const ort = JSON.parse(readFileSync(new URL('../package-lock.json', import.meta.url))).packages['node_modules/onnxruntime-web'];
const expected={...hashes,'ort.wasm.bundle.min.mjs':'cace3b98bee45c1c40ed04e07b984fb66012acacb702e6aecd9008239bf35e99'};
const nude='https://files.pythonhosted.org/packages/1c/ee/1aa02d44ba958cc77e16ff1e41a0aac5e721037db7bf62b9c9d124917f87/nudenet-3.4.2-py3-none-any.whl';
const marqo='https://huggingface.co/ICIJ/nsfw-image-detection-384-onnx/resolve/4f63fac119fb24a9d98393e57549b1427530ca52/marqo-nsfw-384.onnx';
const hash=b=>createHash('sha256').update(b).digest('hex');
const temp=mkdtempSync(join(tmpdir(),'veil-'));
function download(url,file){
  const path=join(temp,file);
  execFileSync('curl',['-fsSL','--retry','3','--max-time','240','--proto','=https','--proto-redir','=https',url,'-o',path],{stdio:'inherit'});
  return path;
}
let archive;
function asset(name){
  if (mode === '--offline') return readFileSync(join(cache, name));
  if(name==='marqo.onnx.bin')return readFileSync(download(marqo,name));
  if(name==='nudenet.onnx.bin'){
    const wheel=download(nude,'nude.whl');
    if(hash(readFileSync(wheel))!=='5937dbd84e5d8e5de038f08ffea5a1bb50a08475776bf2b4795914ce0eaf0331')throw Error('Unexpected NudeNet package.');
    return execFileSync('unzip',['-p',wheel,'nudenet/320n.onnx'],{maxBuffer:16*1024*1024});
  }
  if (!archive) {
    archive = download(ort.resolved, 'runtime.tgz');
    const digest = createHash('sha512').update(readFileSync(archive)).digest('base64');
    if ('sha512-' + digest !== ort.integrity) throw Error('Unexpected ONNX Runtime archive.');
  }
  return execFileSync('tar', ['-xzOf', archive, 'package/dist/'+name], {maxBuffer:16*1024*1024});
}
try {
  // Acquire and check all external inputs before writing anything to the host tree.
  const ready = new Map();
  for (const [name,digest] of Object.entries(expected)) {
    const bytes = mode === '--check' ? readFileSync(join(dir, name)) : asset(name);
    if (hash(bytes) !== digest) throw Error('Unexpected content for ' + name);
    ready.set('veil/' + name, bytes);
  }
  for (const name of scripts) {
    const bytes = readFileSync(join(source, name));
    if (mode === '--check' && !bytes.equals(readFileSync(join(target, name)))) {
      throw Error('Runtime module changed: ' + name);
    }
    ready.set(name, bytes);
  }
  if (mode !== '--check') {
    // Add to a staging directory only. Never overwrite live assets.
    mkdirSync(target, {recursive:true});
    mkdirSync(dir);
    for (const [name,bytes] of ready) writeFileSync(join(target, name), bytes, {flag:'wx'});
  }
  for (const [name,bytes] of ready) console.log(hash(bytes), name);
} finally {
  rmSync(temp, {recursive:true,force:true});
}

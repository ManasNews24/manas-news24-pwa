// Fetch the pinned official Mithi Tiny browser runtime and model assets.
import {mkdir,writeFile} from 'node:fs/promises';
import {dirname,join} from 'node:path';
const root='mithi';
const space='https://huggingface.co/spaces/Oomni/mithi-tiny-demo/resolve/3638bcfb4a32ba0c0953e0fae7bfbfcb48b8c587/';
const model='https://huggingface.co/Oomni/mithi-tiny/resolve/b56ed156bbcbd059bc70985542c01c16ed1d06ef/';
const files=[
 ...['worker.mjs','decoder_worker.mjs','engine.mjs','espeak_g2p.mjs','mithi_en.zip','mithi_py.zip','vendor/espeak/COPYING','vendor/espeak/espeak-ng.data','vendor/espeak/espeak-ng.js','vendor/ort/ort-wasm-simd-threaded.mjs','vendor/ort/ort.wasm.min.mjs'].map(p=>[space+p,p]),
 ['https://cdn.jsdelivr.net/npm/onnxruntime-web@1.20.1/dist/ort-wasm-simd-threaded.wasm','vendor/ort/ort-wasm-simd-threaded.wasm'],
 ...['decoder.onnx.gz','reader.onnx.gz','word_encoder.onnx.gz','writer_kv.onnx.gz','writer_mem.onnx.gz','depth.bin.gz','depth.json','files.json','mithi.json','old2new.npy.gz','spiece.model.gz','voices.json'].map(p=>[model+'onnx/'+p,'onnx/'+p]),
 ['https://huggingface.co/Oomni/mithi-tiny/resolve/b56ed156bbcbd059bc70985542c01c16ed1d06ef/LICENSE','LICENSE-MITHI']
];
for(const [url,path] of files){
 const res=await fetch(url,{signal:AbortSignal.timeout(120000)});
 if(!res.ok)throw new Error(path+': HTTP '+res.status);
 let data=Buffer.from(await res.arrayBuffer());
 if(path==='worker.mjs'){
  const from='url.endsWith(".gz")&&(body=';
  if(!data.toString().includes(from))throw new Error('Upstream worker gzip handling changed; review before patching.');
  let source=data.toString().replace(from,'url.endsWith(".gz")&&!/gzip/i.test(r.headers.get("content-encoding")||"")&&(body=');
  const remoteWasm='wasm:"https://cdn.jsdelivr.net/npm/onnxruntime-web@1.20.1/dist/ort-wasm-simd-threaded.wasm"';
  if(!source.includes(remoteWasm))throw new Error('Upstream ONNX WASM path changed; review before patching.');
  source=source.replace(remoteWasm,'wasm:here("./vendor/ort/ort-wasm-simd-threaded.wasm")');
  data=Buffer.from(source);
 }
 const target=join(root,path);await mkdir(dirname(target),{recursive:true});await writeFile(target,data);
 console.log('Fetched',path,data.length);
}

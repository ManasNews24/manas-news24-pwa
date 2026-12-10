/* Mithi Tiny browser adapter for Manas News-24.
 * Upstream model/runtime: Oomni/mithi-tiny and Oomni/mithi-tiny-demo.
 * Apache-2.0 model/runtime; see ./LICENSE-MITHI and ./vendor/espeak/COPYING.
 */
(function(){
 'use strict';
 if(window.mithi)return;
 const ROOT=new URL('./',document.currentScript?.src||location.href).href;
 let worker=null,initStarted=false,nextId=0;
 const pending=new Map();
 function start(){
  if(worker)return;
  worker=new Worker(new URL('worker.mjs',ROOT),{type:'module'});
  worker.onmessage=e=>{
   const m=e.data||{},p=pending.get(m.id);
   if(m.type==='chunk'&&p){p.parts.push(m.audio);p.samples+=m.audio.length;return}
   if(m.type==='done'&&p){pending.delete(m.id);p.resolve({take:{audio(){const out=new Float32Array(p.samples);let at=0;for(const part of p.parts){out.set(part,at);at+=part.length}return out}},stats:m.stats||{}});return}
   if(m.type==='error'){if(p){pending.delete(m.id);p.reject(new Error(m.message||'Charvi ऑडियो तैयार नहीं हुआ।'))}else console.error('Mithi worker:',m.message)}
  };
  worker.onerror=e=>{for(const p of pending.values())p.reject(new Error(e.message||'Charvi worker बंद हो गया।'));pending.clear();worker=null;initStarted=false};
  worker.postMessage({type:'init',base:ROOT,threads:Math.max(1,Math.min(2,(navigator.hardwareConcurrency||2)-1)),frontend:true});
  initStarted=true;
 }
 window.mithi={
  get ready(){return !!worker&&initStarted},
  synth(text,lang,voice){
   start();
   return new Promise((resolve,reject)=>{
    const id=++nextId;pending.set(id,{resolve,reject,parts:[],samples:0});
    worker.postMessage({type:'synth',id,text:String(text||''),lang:lang||'hi',voice:voice||'charvi',opts:{},pieces:null});
   });
  },
  terminate(){if(worker)worker.terminate();worker=null;initStarted=false;for(const p of pending.values())p.reject(new Error('Charvi इंजन बंद किया गया।'));pending.clear()}
 };
 window.addEventListener('pagehide',()=>{try{window.mithi?.terminate()}catch(_){}});
})();
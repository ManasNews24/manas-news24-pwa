/* Manas News-24 — in-place Newsroom clipping integration */
(function(){
 "use strict";
 const $=id=>document.getElementById(id);
 const mount=$("mnNewsroomClippingMount");
 if(!mount||!window.ManasSmartPressEngine)return;
 let lastPage=null,lastData=null,lastImageUrl=null;
 const status=$("mnClipStatus"),preview=$("mnClipPreview");
 function value(id){return ($(id)?.value||"").trim();}
 function paragraphs(text){
  return String(text||"").replace(/\r/g,"").split(/\n+/).map(x=>x.trim()).filter(Boolean);
 }
 function collect(){
  const title=value("title");
  const text=value("body")||value("generatedBody")||value("rawFacts");
  if(!title)throw new Error("पहले खबर की हेडलाइन लिखें।");
  if(!text)throw new Error("पहले खबर का पूरा पाठ तैयार करें।");
  let blocks=[],sourceText="";
  if(/<\\/?[a-z][^>]*>/i.test(text)){
   const parsed=new DOMParser().parseFromString("<article>"+text+"</article>","text/html");
   const collected=window.ManasSmartPressEngine.collectArticle(parsed.querySelector("article"));
   blocks=collected.blocks;sourceText=collected.sourceText;
  }else{
   blocks=paragraphs(text).map((t,i)=>({id:"p"+i,type:"paragraph",text:t}));
   sourceText=blocks.map(b=>b.text).join(" ");
  }
  const img=$("articleImagePreview")?.querySelector("img")||$("existingArticleMedia")?.querySelector("img");
  const file=$("articleImageFile")?.files?.[0];
  let src=img?.currentSrc||img?.src||"";
  if(!src&&file){if(lastImageUrl)URL.revokeObjectURL(lastImageUrl);lastImageUrl=URL.createObjectURL(file);src=lastImageUrl;}
  if(src&&!blocks.some(b=>b.type==="figure"))blocks.splice(Math.min(1,blocks.length),0,{id:"photo0",type:"figure",src,alt:"समाचार फोटो",caption:value("articleImageCaption"),credit:"फोटो : मानस न्यूज-24"});
  return {blocks,sourceText,sourceLength:sourceText.length};
 }
 function build(){
  try{
   if(!window.ManasSmartPressEngine)throw new Error("कतरन इंजन लोड नहीं हुआ। पेज रीफ्रेश करके दोबारा प्रयास करें।");
   lastData=collect();
   const design=$("mnClipDesign").value,cols=$("mnClipColumns").value;
   const mode=design==="auto"||cols==="auto"?"auto":"manual";
   const auto=window.ManasSmartPressEngine.chooseAutoLayout(lastData);
   lastPage=window.ManasSmartPressEngine.createPreview(preview,lastData,{
    title:value("title"),subtitle:value("summary"),
    dateLine:[value("dateline"),"मानस न्यूज-24"].filter(Boolean).join(" | "),
    mode,columns:cols==="auto"?auto.columns:Number(cols),
    design:design==="auto"?auto.design:design
   });
   const report=window.ManasSmartPressEngine.inspectPreview(lastPage,lastData);
   status.textContent=(report.ok?"प्रारंभिक जांच सफल":"जांच में सुधार आवश्यक")+
    " · "+report.renderedBlocks+" सामग्री खंड · "+lastData.sourceLength+" अक्षर"+
    (report.problems.length?"\n"+report.problems.join(" | "):"");
   $("mnClipPng").disabled=!report.ok;
   $("mnClipPrint").disabled=!report.ok;
   if(!report.ok)throw new Error(report.problems.join("। "));
  }catch(e){status.textContent="कतरन तैयार नहीं हुई: "+(e.message||e);$("mnClipPng").disabled=true;$("mnClipPrint").disabled=true;}
 }
 $("mnClipBuild").addEventListener("click",build);
 $("mnClipDesign").addEventListener("change",()=>{if(lastPage)build();});
 $("mnClipColumns").addEventListener("change",()=>{if(lastPage)build();});
 $("mnClipPng").addEventListener("click",async()=>{
  const btn=$("mnClipPng");btn.disabled=true;btn.textContent="तैयार हो रहा है…";
  try{const out=await window.ManasSmartPressEngine.exportPng(lastPage,"manas-news24-khabar-katran.png");status.textContent="PNG डाउनलोड तैयार · "+out.width+" × "+out.height+" px";}
  catch(e){status.textContent="PNG निर्यात नहीं हुआ: "+(e.message||e);}
  finally{btn.disabled=false;btn.textContent="PNG डाउनलोड";}
 });
 $("mnClipPrint").addEventListener("click",()=>{
  if(!lastPage)return;
  const w=window.open("","_blank");
  if(!w){status.textContent="प्रिंट विंडो ब्राउज़र ने रोकी। पॉप-अप अनुमति दें।";return;}
  const styles=Array.from(document.querySelectorAll('link[rel="stylesheet"]')).map(x=>'<link rel="stylesheet" href="'+x.href+'">').join("");
  w.document.write('<!doctype html><html lang="hi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'+styles+'<style>body{background:#fff}.mn-press-page{margin:0 auto;box-shadow:none}</style></head><body>'+lastPage.outerHTML+'</body></html>');
  w.document.close();w.onload=()=>w.print();
 });
 const refreshIds=["title","body","rawFacts","summary","dateline","articleImageCaption","articleImageFile"];
 refreshIds.forEach(id=>$(id)?.addEventListener("input",()=>{if(lastPage){$("mnClipPng").disabled=true;$("mnClipPrint").disabled=true;status.textContent="खबर में बदलाव हुआ है। नई कतरन बनाने के लिए फिर से बटन दबाएं।";}}));
})();

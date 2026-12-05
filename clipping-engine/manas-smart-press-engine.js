/* Manas News-24 Smart Press Engine — DOM-first editorial prototype */
(function (root) {
  "use strict";
  const VERSION = "0.2.0-prototype";
  const BLOCK_SELECTOR = "p,h2,h3,h4,blockquote,ul,ol,figure,.separator,.tr-caption-container";
  const clean = value => (value || "").normalize("NFC").replace(/[\\t\\r\\n ]+/gu, " ").trim();
  const hashText = value => {
    let h = 2166136261;
    for (let i = 0; i < value.length; i++) { h ^= value.charCodeAt(i); h = Math.imul(h, 16777619); }
    return (h >>> 0).toString(16);
  };
  function collectArticle(article) {
    if (!article) throw new Error("खबर का मूल भाग नहीं मिला।");
    const clone = article.cloneNode(true);
    clone.querySelectorAll("script,style,button,iframe,video,audio,nav,.share-buttons,.post-footer,.related-posts,[data-no-clip]").forEach(n => n.remove());
    const blocks = [];
    const candidates = Array.from(clone.querySelectorAll(BLOCK_SELECTOR));
    candidates.forEach((node, index) => {
      if (node.parentElement && node.parentElement.closest(BLOCK_SELECTOR)) return;
      const tag = node.tagName.toLowerCase();
      const isFigure = tag === "figure" || node.classList.contains("separator") || node.classList.contains("tr-caption-container");
      if (isFigure) {
        const img = node.querySelector("img");
        if (!img) return;
        const captionNode = node.querySelector("figcaption,.tr-caption,[itemprop='caption'],.caption");
        const creditNode = node.querySelector("[data-photo-credit],.photo-credit,.image-credit");
        blocks.push({ id:"b"+index, type:"figure", src:img.currentSrc || img.src || img.getAttribute("data-src") || "", alt:clean(img.alt), caption:clean(captionNode && captionNode.textContent), credit:clean(creditNode && creditNode.textContent) });
        return;
      }
      if (tag === "ul" || tag === "ol") {
        const items = Array.from(node.querySelectorAll(":scope > li")).map(li => clean(li.textContent)).filter(Boolean);
        if (items.length) blocks.push({ id:"b"+index, type:"list", ordered:tag==="ol", items });
        return;
      }
      const value = clean(node.textContent);
      if (!value) return;
      blocks.push({ id:"b"+index, type:/^h[234]$/.test(tag)?"subhead":tag==="blockquote"?"quote":"paragraph", text:value });
    });
    const text = blocks.filter(b=>b.type!=="figure").map(b=>b.type==="list"?b.items.join(" "):b.text).join(" ");
    return { blocks, sourceText:text, sourceHash:hashText(text), sourceLength:text.length };
  }
  function validateBlocks(blocks) {
    const errors=[], warnings=[], ids=new Set();
    (blocks||[]).forEach(b=>{
      if(ids.has(b.id)) errors.push("एक ही सामग्री खंड की दोहरी पहचान: "+b.id);
      ids.add(b.id);
      if(b.type==="figure" && !b.src) errors.push("फोटो का स्रोत उपलब्ध नहीं: "+b.id);
      if(b.type==="list" && !(b.items||[]).length) errors.push("सूची खाली है: "+b.id);
      if(!["figure","list"].includes(b.type) && !clean(b.text)) errors.push("खाली पाठ खंड: "+b.id);
      if(b.type==="figure" && !b.caption) warnings.push("फोटो का कैप्शन नहीं दिया गया: "+b.id);
    });
    return { ok:errors.length===0, errors, warnings, blockCount:blocks.length, imageCount:blocks.filter(b=>b.type==="figure").length };
  }
  function createPreview(container, article, options) {
    if(!container) throw new Error("पूर्वावलोकन स्थान नहीं मिला।");
    const data=Array.isArray(article)?{blocks:article}:article;
    const blocks=data.blocks||[];
    const cfg=Object.assign({columns:2,design:"classic",title:"",subtitle:"",dateLine:""},options||{});
    const page=document.createElement("article");
    page.className="mn-press-page mn-press-"+cfg.design;
    page.style.setProperty("--mn-columns",String(Math.max(1,Math.min(4,Number(cfg.columns)||2))));
    const head=document.createElement("header"); head.className="mn-press-head";
    const brand=document.createElement("div"); brand.className="mn-press-brand"; brand.textContent="मानस न्यूज-24";
    const strap=document.createElement("div"); strap.className="mn-press-strap"; strap.textContent="विश्वसनीय खबर • जनसरोकार";
    head.append(brand,strap);
    if(cfg.title){const h=document.createElement("h1");h.textContent=cfg.title;head.appendChild(h);}
    if(cfg.subtitle){const s=document.createElement("p");s.className="mn-press-subtitle";s.textContent=cfg.subtitle;head.appendChild(s);}
    if(cfg.dateLine){const d=document.createElement("div");d.className="mn-press-dateline";d.textContent=cfg.dateLine;head.appendChild(d);}
    page.appendChild(head);
    const flow=document.createElement("section");flow.className="mn-press-flow";
    blocks.forEach(b=>{
      let n;
      if(b.type==="figure"){
        n=document.createElement("figure");n.className="mn-press-figure";
        const img=document.createElement("img");img.src=b.src;img.alt=b.alt||"समाचार फोटो";img.loading="eager";n.appendChild(img);
        if(b.caption){const c=document.createElement("figcaption");c.textContent=b.caption;n.appendChild(c);}
        if(b.credit){const cr=document.createElement("small");cr.className="mn-press-credit";cr.textContent=b.credit;n.appendChild(cr);}
      } else if(b.type==="list"){
        n=document.createElement(b.ordered?"ol":"ul");n.className="mn-press-list";
        (b.items||[]).forEach(value=>{const li=document.createElement("li");li.textContent=value;n.appendChild(li);});
      } else {
        n=document.createElement(b.type==="subhead"?"h2":b.type==="quote"?"blockquote":"p");n.textContent=b.text;
      }
      n.dataset.sourceBlockId=b.id;n.classList.add("mn-press-block");flow.appendChild(n);
    });
    page.append(head,flow);container.replaceChildren(page);return page;
  }
  function inspectPreview(page, data) {
    const problems=[],warnings=[];
    if(!page)return{ok:false,problems:["पूर्वावलोकन उपलब्ध नहीं"]};
    const blocks=data.blocks||data;
    const rendered=Array.from(page.querySelectorAll("[data-source-block-id]"));
    const ids=rendered.map(n=>n.dataset.sourceBlockId);
    if(ids.join("|")!==blocks.map(b=>b.id).join("|"))problems.push("मूल खबर के खंडों का क्रम या संख्या बदल गई");
    const failed=Array.from(page.querySelectorAll("figure img")).filter(i=>!i.complete||i.naturalWidth===0).length;
    if(failed)problems.push("फोटो लोड नहीं हुए: "+failed);
    if(page.scrollWidth>page.clientWidth+2)problems.push("पेज की चौड़ाई से सामग्री बाहर जा रही है");
    const title=page.querySelector("h1");
    if(title && title.getBoundingClientRect().height>title.scrollHeight+2)problems.push("शीर्षक कट रहा है");
    const expected=(data.sourceText||"").replace(/\\s+/gu," ").trim();
    const actual=blocks.filter(b=>b.type!=="figure").map(b=>b.type==="list"?(b.items||[]).join(" "):b.text).join(" ").replace(/\\s+/gu," ").trim();
    if(expected && expected!==actual)problems.push("मूल खबर के पाठ में अंतर मिला");
    if(!page.querySelector("h1"))warnings.push("मुख्य शीर्षक उपलब्ध नहीं");
    return{ok:problems.length===0,problems,warnings,renderedBlocks:rendered.length,failedImages:failed,textVerified:expected===actual};
  }
  root.ManasSmartPressEngine={VERSION,collectArticle,validateBlocks,createPreview,inspectPreview};
})(window);

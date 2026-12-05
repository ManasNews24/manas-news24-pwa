/* Manas News-24 Smart Press Engine — isolated prototype
 * DOM-first article parsing. This module deliberately does not replace the live
 * Blogger clipping tool until browser/device tests and PNG export validation pass.
 */
(function (root) {
  "use strict";
  const VERSION = "0.1.0-prototype";
  const BLOCK_SELECTOR = "p, h2, h3, blockquote, ul, ol, figure, .separator, .tr-caption-container";
  const normalize = value => (value || "").normalize("NFC").replace(/\s+/gu, " ").trim();

  function collectArticle(article) {
    if (!article) throw new Error("खबर का मूल भाग नहीं मिला।");
    const clone = article.cloneNode(true);
    clone.querySelectorAll("script,style,button,iframe,video,audio,.share-buttons,.post-footer,.related-posts").forEach(n => n.remove());
    const blocks = [];
    const candidates = Array.from(clone.querySelectorAll(BLOCK_SELECTOR));
    const seen = new WeakSet();
    candidates.forEach((node, index) => {
      if (seen.has(node) || node.parentElement?.closest(BLOCK_SELECTOR)) return;
      seen.add(node);
      const tag = node.tagName.toLowerCase();
      if (tag === "figure" || node.classList.contains("separator") || node.classList.contains("tr-caption-container")) {
        const img = node.querySelector("img");
        if (!img) return;
        const captionNode = node.querySelector("figcaption,.tr-caption,[itemprop='caption'],.caption");
        const creditNode = node.querySelector("[data-photo-credit],.photo-credit,.image-credit");
        blocks.push({
          id: "b" + index, type: "figure",
          src: img.currentSrc || img.src || img.getAttribute("data-src") || "",
          alt: img.alt || "",
          caption: normalize(captionNode?.textContent),
          credit: normalize(creditNode?.textContent)
        });
        return;
      }
      const text = normalize(node.textContent);
      if (!text) return;
      blocks.push({ id: "b" + index, type: tag === "h2" || tag === "h3" ? "subhead" : tag === "blockquote" ? "quote" : tag === "ul" || tag === "ol" ? "list" : "paragraph", text });
    });
    if (!blocks.length) {
      const text = normalize(clone.textContent);
      if (text) blocks.push({ id: "b0", type: "paragraph", text });
    }
    return blocks;
  }

  function validateBlocks(blocks) {
    const errors = [];
    const ids = new Set();
    blocks.forEach(block => {
      if (ids.has(block.id)) errors.push("duplicate-block-id:" + block.id);
      ids.add(block.id);
      if (block.type === "figure" && !block.src) errors.push("image-source-missing:" + block.id);
      if (block.type !== "figure" && !normalize(block.text)) errors.push("empty-text-block:" + block.id);
    });
    return { ok: errors.length === 0, errors, blockCount: blocks.length, imageCount: blocks.filter(b => b.type === "figure").length };
  }

  function createPreview(container, blocks, options) {
    if (!container) throw new Error("पूर्वावलोकन स्थान नहीं मिला।");
    const config = Object.assign({ columns: 2, design: "classic", title: "", subtitle: "", dateLine: "" }, options || {});
    const rootNode = document.createElement("article");
    rootNode.className = "mn-press-page mn-press-" + config.design;
    rootNode.style.setProperty("--mn-columns", String(Math.max(1, Math.min(4, Number(config.columns) || 2))));
    const head = document.createElement("header");
    head.className = "mn-press-head";
    const brand = document.createElement("div"); brand.className = "mn-press-brand"; brand.textContent = "मानस न्यूज-24";
    head.appendChild(brand);
    if (config.title) { const h = document.createElement("h1"); h.textContent = config.title; head.appendChild(h); }
    if (config.subtitle) { const sub = document.createElement("p"); sub.className = "mn-press-subtitle"; sub.textContent = config.subtitle; head.appendChild(sub); }
    if (config.dateLine) { const date = document.createElement("div"); date.className = "mn-press-dateline"; date.textContent = config.dateLine; head.appendChild(date); }
    rootNode.appendChild(head);
    const flow = document.createElement("section"); flow.className = "mn-press-flow";
    blocks.forEach(block => {
      let node;
      if (block.type === "figure") {
        node = document.createElement("figure");
        const img = document.createElement("img"); img.src = block.src; img.alt = block.alt; img.loading = "eager";
        node.appendChild(img);
        if (block.caption) { const cap = document.createElement("figcaption"); cap.textContent = block.caption; node.appendChild(cap); }
        if (block.credit) { const credit = document.createElement("small"); credit.className = "mn-press-credit"; credit.textContent = block.credit; node.appendChild(credit); }
      } else {
        node = document.createElement(block.type === "subhead" ? "h2" : block.type === "quote" ? "blockquote" : "p");
        node.textContent = block.text;
        if (block.type === "list") node.className = "mn-press-list-text";
      }
      node.dataset.sourceBlockId = block.id;
      node.classList.add("mn-press-block");
      flow.appendChild(node);
    });
    rootNode.appendChild(flow);
    container.replaceChildren(rootNode);
    return rootNode;
  }

  function inspectPreview(page, expectedBlocks) {
    const problems = [];
    if (!page) return { ok: false, problems: ["preview-missing"] };
    const rendered = Array.from(page.querySelectorAll("[data-source-block-id]"));
    const ids = rendered.map(n => n.dataset.sourceBlockId);
    const expected = expectedBlocks.map(b => b.id);
    if (ids.join("|") !== expected.join("|")) problems.push("block-order-or-count-mismatch");
    const missingImages = Array.from(page.querySelectorAll("figure img")).filter(img => !img.complete || img.naturalWidth === 0).length;
    if (missingImages) problems.push("image-load-failed:" + missingImages);
    const overflow = page.scrollWidth > page.clientWidth + 2;
    if (overflow) problems.push("horizontal-overflow");
    return { ok: problems.length === 0, problems, renderedBlocks: rendered.length, missingImages, overflow };
  }

  root.ManasSmartPressEngine = { VERSION, collectArticle, validateBlocks, createPreview, inspectPreview };
})(window);

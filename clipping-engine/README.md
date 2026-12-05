# Manas Smart Press Engine — isolated prototype

Status: **prototype only; not connected to the live Blogger theme**.

## Purpose
Replace the old canvas word-wrapping approach with a DOM-first editorial layout. The browser performs Hindi glyph shaping and line wrapping. Source blocks retain stable IDs and order; figures keep image, caption, and credit together.

## Files
- `manas-smart-press-engine.js`: semantic block collection, basic structural validation, DOM preview, and preview inspection.
- `manas-smart-press-engine.css`: four style directions and responsive newspaper layout.
- `test-lab.html`: isolated sample preview; it does not modify Blogger or production PWA.

## Current limitations
- This is not production-ready.
- It does not yet implement PNG export, image CORS handling, robust article-specific caption association, one-to-four-column visual regression, source/output text checksum, or complete preflight gating.
- CSS multi-column balancing differs by browser; visual checks on real Android Chrome and desktop browsers are required.
- No live Blogger theme is changed by this branch.

## Acceptance gates before integration
1. Preserve every source text block in exact order (normalized only for whitespace/NFC).
2. Preserve every image and its linked caption/credit; no image distortion.
3. Test one, two, three, and four columns with short/long Hindi stories and 0/1/multiple photos.
4. No clipped text, duplicate blocks, horizontal overflow, failed image loads, or missing final paragraph.
5. Preview and exported PNG must be the same rendered artifact.
6. Verify on Android Chrome and desktop Chrome before enabling AutoMode in the live theme.

## Next step
Implement the real Blogger article adapter and PNG export pipeline, then run the acceptance matrix. Only after passing those gates should this engine be merged and wired into the live clipping buttons.

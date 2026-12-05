# Manas Smart Press Engine — isolated prototype

Status: **prototype only; not connected to the live Blogger theme**.

## What is now in the test branch
- DOM-first semantic article collection for paragraphs, subheads, quotations, lists and figures.
- Photo, caption and credit remain one visual block.
- Basic source-text integrity comparison, block-order check, image-load check and horizontal-overflow check.
- Four editorial design directions and one-to-four-column controls in the test lab.
- Hindi newspaper-style masthead, headline, subtitle, dateline, typography and print stylesheet.
- The test lab uses a clearly marked symbolic sample image, not a real news photograph.

## Test page
Open `clipping-engine/test-lab.html` from this branch in a static web server. Change column count and design style; use Print/PDF preview to inspect page flow. The page is isolated and does not modify Blogger.

## Important limitations
- No PNG export yet. Print/PDF is only a temporary inspection aid, not the requested final image output.
- No robust Blogger-specific caption association for every theme markup variant.
- No cross-browser visual regression or Android Chrome / desktop Chrome validation has been performed.
- No automatic page-height / multi-page clipping decision or final whitespace-balancing engine.
- CSS multi-column balance can vary by browser.
- No CORS-safe image export pipeline or preview/export pixel-parity guarantee.
- The prototype is not production-ready and must not be connected to the live clipping buttons yet.

## Acceptance gates before live integration
1. Preserve every source text block in exact order; do not silently omit or duplicate text.
2. Preserve every image with its correct caption and credit; never distort a photo.
3. Test 1–4 columns with short/long Hindi stories and 0/1/multiple photos.
4. Block output for clipped text, duplicate blocks, horizontal overflow, failed image loads or missing ending.
5. Preview and exported PNG must be the same rendered artifact.
6. Verify on Android Chrome and desktop Chrome.
7. Only then connect AutoMode to the live Blogger theme.

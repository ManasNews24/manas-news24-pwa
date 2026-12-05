# Manas Smart Press Engine — isolated prototype

Status: **advanced prototype; not connected to the live Blogger theme**.

## Implemented in this branch
- DOM-first semantic collection for paragraphs, subheads, quotations, ordered/unordered lists and figures.
- Photo, caption and credit remain together as one figure block.
- Basic source-text integrity, block-order, image-load and horizontal-overflow checks.
- AutoMode chooses an initial design and 1–4 column count from story length and photo count; manual design controls remain available in the test lab.\n- Four editorial directions and one-to-four-column controls.
- Hindi newspaper masthead, headline, subtitle, dateline, typography and print styling.
- Guarded PNG export from a clone of the same rendered preview DOM. Fonts and images are awaited; external images must allow CORS. If an image cannot be fetched safely, export stops with an error rather than silently producing a broken image.
- The test lab has a PNG download control and print/PDF inspection control.

## Test page
Open `clipping-engine/test-lab.html` from this branch using a static web server. Change column count and design style, inspect the result, then try PNG download. The page is isolated and does not modify Blogger. Its sample photograph is a clearly labeled illustration, not a real news photograph.

## Known limitations — not production-ready
- The PNG renderer uses SVG foreignObject + browser canvas. It needs real browser validation on Android Chrome and desktop Chrome; browser/font differences may affect fidelity.
- Cross-origin images without CORS permission are intentionally blocked from export.
- Blogger-specific photo/caption markup has not yet been validated against the live theme's real article DOM.
- Multi-column balance, long-story overflow, image placement and headline line limits still need visual regression and preflight rules. AutoMode's current thresholds are a first-pass heuristic, not a trained editorial paginator.
- No automatic layout selection / AutoMode decision engine yet.
- Preview/export parity is designed around the same DOM snapshot, but pixel parity is not yet verified on devices.
- No live Blogger theme is changed by this branch.

## Acceptance gates before live integration
1. Preserve every source text block in exact order; do not silently omit or duplicate text.
2. Preserve every image with its correct caption and credit; never distort a photo.
3. Test 1–4 columns with short/long Hindi stories and 0/1/multiple photos.
4. Block output for clipped text, duplicate blocks, horizontal overflow, failed image loads or missing ending.
5. Verify PNG export, typography and preview/export parity.
6. Verify on Android Chrome and desktop Chrome.
7. Only then connect AutoMode to the live Blogger theme.

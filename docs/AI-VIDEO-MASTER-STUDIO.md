# MANAS AI VIDEO MASTER STUDIO

## Product goal
Build a low-touch, Hindi-first newsroom video workflow for Manas News-24. The system should produce polished, readable, mobile-first news videos while preserving factual accuracy, source footage, editorial control, and Manas News-24's visual identity.

## Brand system (must remain consistent)
- Use only the approved Manas News-24 logo asset from the repository/profile brand configuration. Never generate a substitute logo or distort the original.
- Keep the brand mark clear, proportionate, and inside safe margins. Do not cover faces, evidence, signs, or important action.
- Use a restrained newsroom palette: deep navy, white, and the established Manas News-24 gold/red accents. Do not imitate another broadcaster's logo, lower-third, or signature package.
- Hindi typography must render correctly (Noto Sans Devanagari/system fallback), with high contrast, safe margins, and line lengths that remain readable on a phone.
- Lower thirds must use verified reporter display name/designation and approved profile photo only. If profile data is unavailable, use a neutral Manas News-24 desk credit; never invent a reporter identity.
- Ticker text must be factual, short, typo-checked, and never obscure subtitles or important footage.
- No stock/AI-generated visual may be presented as actual incident footage. AI-generated illustrations, if ever enabled, must be explicitly labeled and kept separate from documentary footage.

## Target automatic workflow
1. Select a published/approved news article and its original video/photo assets.
2. Validate article facts and rights/consent metadata; block missing or restricted rights where required.
3. Draft a concise Hindi narration strictly from approved article facts. Preserve names, locations, dates, numbers, attributions, and allegation language.
4. Generate Hindi voiceover using an authorized provider and enforce server-side quota/consent controls.
5. Transcribe/align the actual narration audio to create time-accurate Hindi captions; allow SRT/VTT override.
6. Analyze video scenes, detect shot boundaries, blur/black frames, silence, shake, and unusable intervals; propose cuts without inventing footage.
7. Select footage segments based on article relevance and human-approved source metadata. Never fabricate scene context.
8. Apply conservative color/exposure correction, audio cleanup, loudness normalization, voiceover ducking, and restore original audio smoothly after narration.
9. Compose branded graphics: opening title, lower third, reporter identity, location, ticker, subtitles, optional maps/charts only when facts support them, and closing brand slate.
10. Render approved formats: 16:9 landscape, 9:16 vertical, and 1:1 square; target MP4/H.264 + AAC for broad compatibility, with WebM fallback only where needed.
11. Run preflight checks: playback, audio peak/clipping, caption timing, safe margins, logo integrity, spelling, output duration, format, file size, rights, and metadata.
12. Save source and rendered masters separately; only publish/download/share the final approved render. Provide clear download and share controls on the live story page.

## Short footage / long narration and AI anchor
- The system must handle a short reporter clip with a much longer narration (e.g. 20 seconds of footage and 90 seconds of narration) using an AI-anchor-led, footage-supported, branded-desk composition.
- Original footage must appear only where it supports the narration. Do not loop or stretch it to fill time; use verified fact cards, anchor/presenter segments, maps/charts where supported, and approved stills or additional footage for the remaining timeline.
- If no authorized AI presenter asset/provider is configured, use a branded voice-led desk layout rather than implying a presenter video exists.
- See `docs/AI-VIDEO-ANCHOR-TIMELINE.md` for timeline planning, example composition, and synthetic-presenter safeguards.

## User interaction principle
Default to one-click "ऑटोमोड से वीडियो तैयार करें". Only interrupt for genuinely necessary choices: article selection, rights/voice cost consent, missing source footage, uncertain factual details, or final editorial approval. Never hide errors or silently publish an unchecked render.

## Delivery phases
- Phase 0: backups, isolated development branch, baseline audit, no production changes.
- Phase 1: repair current voice/transcription workflow, accurate narration caption timing, brand toggle, audio ducking, preserve source files, enforce consent/quota.
- Phase 2: scene analysis, shot selection, auto-cut suggestions, stabilization/quality checks, conservative color and noise correction.
- Phase 3: full Manas News-24 graphics package and branded templates.
- Phase 4: AI video director and story-type presets (accident, civic issue, event, education, politics, weather, sports, public notice).
- Phase 5: multi-aspect render, MP4 delivery, download/share, live-page integration.
- Phase 6: mobile/network stress tests, longer videos, queue recovery, observability, cost controls.

## Current development status (2026-12-05)
- Separate backup and feature branches created; production branch unchanged.
- Transcription function Bearer token parsing corrected in the development branch; original source backed up under docs/backups/2026-12-05/.
- Newsroom editor now uses voiceover audio duration for caption cue timing.
- Newsroom brand toggle now controls the reporter lower third and logo while leaving the ticker/captions independent.
- Newsroom editor and Media Library restore original footage audio smoothly after the AI narration finishes.
- Newsroom editor and Media Library video recorders now continue to the longer of source-footage duration or AI narration duration; after short source footage ends, a branded Manas News-24 desk/title card carries the remaining narration and subtitles without looping the source clip.
- Both updated page scripts passed a JavaScript syntax parse check. Browser playback/rendering and Android regression tests have not yet been run.
- No production Edge Function has been deployed and no live database/storage policy has been changed.
- Actual AI presenter video, scene detection, FFmpeg rendering, MP4 encoding, private source archive, server-side quota enforcement, and live-page download integration remain to be implemented and tested before production release.

## Release gate
Do not merge or deploy until authenticated transcription, Hindi voice generation, caption sync, brand rendering, audio behavior, source retention, private storage access, output playback, download/share, and mobile testing pass. Never claim a feature is complete before a test confirms it.


## Free-only operating policy (2026-12-05)
- No paid API, subscription, paid render worker, paid hosting, trial-to-paid plan, credit-card-gated service, or billable overage is permitted.
- The current Hindi voiceover and automatic transcription Edge Functions call the Google Gemini API. Their zero-cost commercial use has not been verified; the browser clients therefore disable these calls until terms and billing are conclusively verified. Do not treat a configured API key or a quota response as proof of free use.
- Manual SRT subtitles remain available. Original video audio is preserved; local browser graphics and branding remain available.
- Current browser rendering exports WebM through MediaRecorder, not MP4. It must be labelled WebM and must not be described as MP4.
- An AI presenter is excluded unless a provider offers explicit free commercial-use rights with no paid-tier, card, or overage risk.
- This is a free-only safe fallback, not a complete MP4/AI-presenter release. Browser and Android playback/export testing remains mandatory.

## Development pass (2026-12-15)
- Work is isolated on `feature/auto-video-professional-pass-2026-12-15`; production `main` is unchanged.
- Fixed the logo/reporter toggle wiring: it now has its own brand setting and no longer controls the unrelated automatic voiceover setting. Both lower-third branding and the corner logo honor the same toggle.
- Updated the short-footage/long-narration behavior per editorial direction: when a voiceover exists, source footage loops until the voiceover finishes; no static desk filler is shown. The main segment lasts for the longer of source footage or narration.
- Replaced the unconditional “ब्रेकिंग न्यूज़” ticker label with the neutral “समाचार” label so ordinary stories are not falsely presented as breaking news.
- Static source assertions passed for the separate brand control, both brand-rendering gates, voiceover-loop behavior, max-duration planning, and neutral ticker text. Browser playback, audio timing, and Android regression tests are still required; this branch is not deployed or merged.


## Continuous-scene rendering safeguard (2026-12-15)
- Added a canvas frame cache to the auto-video renderer. Every valid intro, main-footage, or outro frame is retained; if the next scene has not decoded its first frame yet, the last valid frame is held instead of exposing a black canvas.
- Main footage continues looping while a voiceover is active. Temporary decode/readiness gaps also reuse the cached frame; the old static desk/title fallback is removed.
- Static source assertions confirm cache creation, valid-frame capture, cached-frame fallback in intro/outro and main phases, voiceover looping, and removal of the static desk fallback. These are source-level checks only. Browser/Android playback, frame-by-frame transition checks, audio continuity, and actual export tests remain release gates.


## Automatic video thumbnail and player poster (2026-12-15)
- Auto mode now extracts a representative frame from the combined news footage and generates a branded 16:9-style cover image locally in the browser. The cover uses the actual video frame, the story headline, and Manas News-24 branding; it does not call a paid/AI image API.
- The generated JPEG is uploaded to the existing `news-media` storage bucket and its URL is attached to the corresponding video `media_assets.ai_metadata.processing.thumbnail_url`. It is deliberately not inserted as an ordinary story photo, so the story's original featured image and photo order are preserved.
- The newsroom's prepared-video preview uses the generated image as its `poster`. Blogger's primary featured video and linked video media renderers use the stored poster URL, so readers see the cover before pressing play.
- Static source checks passed for generation, upload, metadata association, newsroom preview poster, both Blogger video renderers, voiceover looping, and cached-frame safeguards. Real browser/Android rendering, storage policy permission, actual Blogger publication, poster load, and export playback still require end-to-end testing. No production deployment is claimed.

## Thumbnail quality refinement (2026-12-15)
- The automated newsroom safety workflow now checks the neutral “समाचार” ticker label and verifies that the thumbnail generator and Blogger poster integration remain present.
- Thumbnail extraction now waits for video metadata, seeks to a representative early frame (rather than blindly using the opening frame), and handles metadata/seek/frame timeouts with cleanup.
- Corrected Hindi headline whitespace splitting so the thumbnail headline wraps on actual word boundaries. This reduces the chance of a black opening frame or malformed one-line headline becoming the cover.
- This is a source-level correction; the generated JPEG still needs visual inspection against real source clips, especially clips whose first 1–2 seconds contain fades or black frames.


## Narration audio finishing refinement (2026-12-15)
- Added a dedicated dynamics-compression stage to the generated Hindi narration path before it reaches the final audio stream. This helps control sudden loud syllables and reduce peak distortion without changing the source narration file.
- Added a short smooth narration fade-in and fade-out; when narration ends, original footage audio returns with the existing gradual gain restoration.
- This is browser Web Audio processing and uses no paid service. The result still needs listening tests on phone speakers, headphones, and clips with loud original sound; no claim of broadcast loudness certification is made.


## Mobile-first visual clarity refinement (2026-12-15)
- Video overlay sizing now follows the output's shorter pixel dimension rather than width alone. This keeps the newsroom ticker and reporter lower-third text legible on both portrait and landscape footage, including phone-oriented 9:16 clips.
- Increased the minimum height of the top ticker and lower-third band so Hindi labels, reporter details, and date/time have more breathing room on small screens.
- Voiceover word captions now render in a high-contrast, rounded dark caption panel above the lower-third, with larger bold Devanagari type and up to two wrapped lines rather than a small single-line caption near the screen edge.
- These are source-level layout improvements. Actual Android playback, text legibility at common phone sizes, and portrait/landscape visual review remain required before claiming final mobile quality.

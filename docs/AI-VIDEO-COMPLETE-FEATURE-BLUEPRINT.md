# MANAS AI VIDEO MASTER STUDIO — Complete Feature Blueprint

This blueprint expands the approved product scope into buildable, testable capabilities. It is a development specification, not a claim that every capability is already implemented.

## A. One-touch newsroom workflow
- Entry points from approved story, newsroom editor, and Media Library.
- One primary action: **ऑटोमोड से वीडियो तैयार करें**.
- Automatically collect approved headline, story body, reporter credit, location, date, approved media, captions, and brand profile.
- Show a compact preflight summary and estimated output duration; remember safe defaults per user/role.
- Resume interrupted jobs; prevent duplicate jobs from repeated taps; show clear progress and retry only failed stages.
- Never auto-publish an unreviewed render.

## B. AI editorial director
- Detect story type: incident, civic issue, public service, event, education, politics, weather, sports, interview, obituary, explainer.
- Produce a fact-locked narration script from approved copy only.
- Protect names, places, dates, figures, designations, attribution, allegation language, and uncertainty.
- Generate a scene-by-scene storyboard with narration ranges, visual source, lower-third, graphic, and transition.
- Score each visual for relevance, quality, rights, face/action safety, and duplication.
- Prefer real reporter footage and approved photos; use branded information graphics when evidence is missing.
- Detect repeated shots and avoid filler loops, stretched footage, misleading B-roll, and fabricated event scenes.
- Offer short / standard / detailed narration only when the editor chooses; never silently remove material facts.

## C. AI anchor and voice
- Hindi voice selection with preview, pronunciation dictionary, speed, pitch, and pause controls.
- AI presenter options only through an authorized provider and licensed/consented avatar; clear disclosure where needed.
- Anchor intro, transitions, desk-led explanation, and closing; avoid an unchanging talking head for the entire video.
- If presenter generation is unavailable, render a branded voice-led newsroom desk with typography and verified fact cards.
- Correct pronunciation for local village names, people, institutions, acronyms, numbers, dates, and Hindi abbreviations.
- Preserve original reporter voice where explicitly selected and consented.
- Narration loudness, breath/pause cleanup, de-essing, clipping checks, and smooth source-audio duck/restore.

## D. Visual timeline and short-footage intelligence
- Build timeline from actual voice audio and word/sentence-level alignment, not estimated full-video duration.
- Analyze clips for shot boundaries, blur, shake, darkness, silence, orientation, and usable intervals.
- Match footage only to narration passages supported by verified metadata or editor-approved context.
- Place short original footage at the strongest matching moment; do not loop or stretch it just to fill the narration.
- Fill remaining time with AI anchor, verified fact cards, location/date panels, quotes with attribution, simple charts/maps when supported, approved stills, and clean branded desk layouts.
- Recompose independently for landscape, portrait, and square; protect faces, text, and action with safe-area checks.
- Transitions should be restrained, consistent, and avoid flashy effects during serious incidents.

## E. Manas News-24 visual identity
- Use only approved logo and approved brand assets; preserve proportions and clear space.
- Brand palette: deep navy, white, established gold/red accents.
- Consistent Hindi type hierarchy: headline, strap, location, ticker, captions, source credit.
- Templates for breaking news, incident, civic issue, event, interview, explainer, public alert, and obituary.
- Reporter identity and photograph must come from approved profile data; otherwise use neutral desk credit.
- No imitation of another broadcaster's logo, package, sound identity, or lower-third.

## F. Graphics and accessibility
- Accurate Hindi subtitles with sentence/word alignment, punctuation, safe margins, and line-length limits.
- Optional SRT/VTT import/export and editor correction.
- High-contrast captions, optional caption background, readable ticker speed, and mute-friendly story cards.
- Fact cards, timelines, quote cards, number callouts, charts, maps, weather cards, and public-service information panels.
- Avoid showing personal information, minors, graphic injury, or sensitive visuals without editorial/legal review.

## G. Render and export
- Server-side FFmpeg worker for reliable long renders; browser rendering only as a fallback/preview.
- MP4 H.264/AAC primary, WebM fallback; configurable quality presets and bitrate.
- 16:9, 9:16, 1:1, plus thumbnail/poster and optional short teaser.
- Render master, compressed share copy, and thumbnail generated as linked but distinct outputs.
- Resume/retry, progress reporting, render logs, queue limits, file-size checks, and cleanup policy.
- No arbitrary URL fetching; allowlisted storage paths only; signed private source access.

## H. Media safety, rights, and archive
- Keep original source files immutable and private; store rendered outputs separately.
- Rights/consent fields for uploader, subject, location, license, restrictions, and expiry where applicable.
- Block restricted media from public publication; signed URLs for private review.
- Maintain provenance linking every shot in the final timeline to its source asset and time range.
- Never use generated/stock visuals as documentary evidence. Label illustrative visuals clearly.
- Retention, deletion, and access audit trail with role-based permissions.

## I. Automated quality control
- Verify file decodes and plays, expected duration, audio track, video track, dimensions, aspect ratio, and size.
- Detect black/frozen frames, abrupt audio gaps, clipping, loudness imbalance, subtitle overflow, logo distortion, and unsafe margins.
- Compare final captions to generated narration; flag low-confidence names/numbers for review.
- Check duplicate/repeated shots, unsupported visual matches, and missing source credits.
- Verify download link and mobile playback before marking render ready.
- QC status: pass, pass-with-warning, or blocked; explain every warning in plain Hindi.

## J. Live story and distribution
- Story page shows poster, duration, quality, accessible play controls, download, WhatsApp share, and copy link.
- Share copy optimized for mobile data without replacing the archival master.
- Correct Open Graph/social preview metadata and fallback thumbnail.
- Respect story publication status and media rights; private/unapproved render must never become public.
- Track render/download/share events without exposing personal data.

## K. Roles and editorial governance
- Reporter: upload original footage, add factual notes, confirm consent/rights, request draft video.
- Editor: correct script, choose voice/avatar, approve storyboard, captions, and final render.
- Chief editor: approve publication, brand package, sensitive content, and exceptional overrides.
- Every override is recorded with user, time, reason, and asset/job reference.
- No AI system may invent facts, quotes, attendance, casualty figures, or eyewitness claims.

## L. Performance, resilience, and operations
- Mobile-first UI, low-bandwidth upload, resumable uploads, clear storage meter, and upload retry.
- Queue concurrency, quotas, cost estimates, provider failure fallback, and abuse prevention.
- Idempotent jobs, timeout recovery, dead-letter/error state, and operator diagnostics.
- Browser compatibility checks and fallback for devices without required media APIs.
- Monitor job latency, failure rate, provider spend, storage, and export success.

## Delivery order and release gates

### Phase 1 — Stabilize current pipeline
Fix authenticated transcription, voice generation, accurate captions, branding toggle, audio ducking, upload error handling, and source/output separation. Browser and Android regression tests required.

### Phase 2 — Timeline intelligence
Create a deterministic timeline planner, shot metadata model, clip analysis, scene matching, no-loop policy, and branded gap-fill layouts. Test short source clips against long narration.

### Phase 3 — Anchor and graphics
Integrate an authorized AI presenter/voice provider only after consent, pricing, data handling, and fallback are verified. Build reusable Hindi graphics templates.

### Phase 4 — Reliable rendering
Build isolated FFmpeg worker, private source bucket, signed access, MP4 exports, aspect-ratio variants, thumbnails, and resumable jobs.

### Phase 5 — QC and publishing
Automated QC, editor approval, live story player/download/share, and access-control tests.

### Phase 6 — Scale and polish
Advanced story presets, analytics, cost controls, localization pronunciation dictionary, accessibility, and mobile/network stress testing.

## Non-negotiable production gates
- Production DB, Storage, Edge Functions, and live website remain unchanged during development.
- No provider integration without checking availability, pricing, data retention, consent, and API credentials.
- No private source footage in a public bucket.
- No publication without editor approval and rights checks.
- No feature marked complete until tested on Android mobile and desktop with real sample media.

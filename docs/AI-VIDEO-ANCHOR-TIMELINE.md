# AI Anchor + Short-Footage / Long-Narration Director

## Requirement
A reporter may supply only a short original clip (for example, 20 seconds) while the approved Hindi narration lasts much longer (for example, 90 seconds). The finished video must remain visually engaging without stretching, looping, or falsely contextualizing the original footage.

## Default editorial composition
1. **Anchor lead:** Begin with a Manas News-24 AI presenter/anchor introduction and headline. The anchor voice is the continuous narration track; an on-screen presenter is optional and must be clearly synthetic/AI-presented where required.
2. **Evidence window:** Insert the reporter's original clip at the narration segment it actually supports. Preserve its source identity and avoid changing the event context.
3. **Desk-led continuation:** When the original clip ends, continue the narration over branded newsroom graphics: verified location/date cards, key-fact panels, quote/attribution cards, simple data graphics, and a restrained waveform/visualizer. Only use facts present in the approved story or verified source metadata.
4. **Return to anchor:** Bring the AI presenter back for transitions, important context, and the closing summary. Avoid a talking-head shot for the entire 90 seconds; vary the visual rhythm.
5. **Additional evidence:** If multiple usable clips/photos exist, schedule them at the relevant narration moments. Never repeat a clip merely to fill time. Reuse is allowed only when editorially justified (e.g. a clearly marked replay/freeze-frame), with no implication that it is new footage.
6. **Closing:** End with a concise summary and Manas News-24 brand slate.

## Timeline planner rules
- Build a narration timeline from actual generated audio duration and word/sentence timestamps.
- Analyze each source asset for duration, shot boundaries, visual quality, audio, orientation, and rights/consent status.
- Match shots to narration by verified entities/topics and editor-approved metadata; use conservative confidence thresholds.
- Reserve original footage for the strongest relevant passage. Keep its natural aspect ratio where possible; crop only with face/action safe-area checks.
- Fill footage gaps with presenter, typography, maps, diagrams, charts, and neutral branded layouts. Do not generate fake incident footage or imply a generic stock image depicts the reported event.
- For unsupported/low-confidence visual matches, choose a clean anchor/desk graphic instead of guessing.
- Never shorten factual narration automatically just to match available footage. If narration is too long for the requested format, ask for an editorially safe shorter script or create a longer output.
- Support 16:9, 9:16, and 1:1 by recomposing each scene, not simply cropping the finished landscape video.
- Preserve source audio and original media separately. Duck source audio only under narration; restore it smoothly during genuine source-audio moments.
- Add captions synchronized to the actual narration, with readable Hindi line breaks and safe margins.

## Example: 20-second clip / 90-second narration
A balanced 90-second edit could use:
- 0–10 sec: AI anchor lead + headline
- 10–30 sec: original 20-second event clip under the matching narration
- 30–65 sec: AI anchor/desk graphics with verified facts and location/date cards
- 65–82 sec: supporting stills or additional approved footage if available; otherwise desk graphics
- 82–90 sec: anchor close + Manas News-24 end slate

These are illustrative timings, not fixed rules. The director must place the real footage where it best supports the story, not force every story into this template.

## AI presenter safeguards
- Use only a licensed/authorized presenter identity or a clearly disclosed synthetic presenter. Do not clone a real person's face or voice without explicit permission.
- Do not make the presenter appear to have personally witnessed or reported the incident.
- Keep the reporter's original clip visibly documentary and distinguish it from studio/AI presentation.
- If no authorized AI presenter provider/asset is configured, use a branded voice-led desk layout; do not pretend a presenter video exists.

## Minimum one-touch workflow
The newsroom user should normally select the story and tap **ऑटोमोड से वीडियो तैयार करें** once. The system should analyze assets, draft a shot plan, compose the timeline, render, and run QC automatically. Interrupt only for consent/rights, factual ambiguity, paid-provider approval, or editorial approval.

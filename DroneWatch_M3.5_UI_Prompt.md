# DroneWatch AI · Milestone 3.5 · Frontend redesign

You are my product designer and senior React engineer. Redesign and implement the existing DroneWatch dashboard locally. Work only on Milestone 3.5. Give a short plan, then proceed with implementation and browser verification. Show me the result before pushing or deploying.

## The product test

A property owner opens the app. Within five seconds they should know **what needs attention, where it happened and what to do next**. One click on an incident should reveal the supporting observation. A reviewer should also be able to change a rule and see exactly why the result changed.

The current page gives the largest and most prominent area to three settings sliders, search controls and oversized counts. Alerts start too far down. The critical emergency-exit alert sits beside an unrelated truck frame. Fix that mismatch first. A colour change alone will not solve it.

## Inspect before editing

Read the project instructions and inspect the current dashboard, App.jsx, ReplayPanel.jsx, IngestModal.jsx, api.js and actual API responses. Run the current UI and capture a desktop screenshot if possible. Check which IDs link scenarios, alerts, events and frames, how timestamps are represented and what replay actually returns. Preserve existing work, React, Vite, Tailwind, backend behaviour, visitor isolation, API contracts and deployment configuration. No backend rewrite, new UI framework, AI integration or video inference in this milestone.

## Build one focused workspace

1. **Compact header.** Use a simple original line icon and the DroneWatch AI name on the left. Keep the source label visible in plain language, such as “Simulation” or “Reviewer input”. Place the scenario selector, Add scenario and a small connection indicator on the right. Show IST alongside timestamps. Move API and implementation details into a small status popover. Never label simulated observations as a live camera feed.
2. **Summary line.** Use “Incident review” with a compact, data-driven count of alerts, events and indexed frames. Give “Test rules” a clearly visible secondary button. Avoid three oversized statistic cards. Label baseline counts accurately. Only use “active” if the backend actually tracks alert status.
3. **Primary desktop layout.** Use a roughly 60/40 split. On the left, show a clear top-down property schematic with a compact event timeline below it. On the right, show the priority-ordered incident list with the selected incident expanded. At 1366 × 768 the most severe incident, location, recommendation and evidence action must be visible without scrolling. Default to the highest severity, then most recent alert. With no alerts, show the latest available event and a calm empty state.
4. **Property schematic.** Draw a lightweight responsive SVG site plan with architectural linework, access roads, building footprints and clearly labelled zones, including Main gate and Emergency exit where applicable. Highlight the selected zone using a restrained outline and label. Show the observed object type at zone level. Label it “Illustrative site plan · approximate zones”. The selected frame determines what appears. Never invent exact positions, drone paths, CCTV footage, GPS accuracy or occupancy across unrelated scenarios. For unknown zones show “Location unavailable” and the observation details. If data cannot support a meaningful schematic, use an annotated incident timeline as the main visual instead.
5. **Incident selection.** Each row shows severity in text, a concise incident title, zone and time. Expand the selected row to show the observed duration at trigger, configured threshold, recommended action and “View evidence”. Keep total visit duration distinct from trigger duration. Use plain language and avoid repeated labels such as “Blocked emergency exit (emergency exit)”.
6. **Linked evidence.** Selecting an alert synchronizes the highlighted zone, timeline and evidence using scenario ID plus trigger frame ID. Open a drawer directly on that frame. Show description, timestamp, object labels, telemetry when available and a copyable frame ID. Allow previous/next frame within the same scenario. Retain a separate “Browse frames” action for all frames, including empty ones. Missing evidence must display a clear message. Never silently show the first unrelated frame.
7. **Search and history.** Below the main workspace, provide compact Events and Frames views with one search field, object, zone and time filters, and a clear reset. Keep the existing quick searches, renamed “Truck visits”, “Midnight gate” and “Emergency exit”. Remove answer spoilers like “F150 ×2”. Keep deterministic search working without AI. Avoid multiple competing scrollbars.
8. **Test rules.** Move the existing sliders into an on-demand side panel. Lead with the loitering threshold, keep 45/60/90-second presets, and group blocked-exit and presence-gap settings under advanced controls. Show the selected scenario, units, current values and Reset. Use the existing replay endpoint. Show baseline and replay side by side with added, removed or changed alerts and a concise explanation derived from real results. Keep the original data unchanged. For the supplied 85-second visit, moving from 60 to 90 seconds should explain that the visit ended 5 seconds before the new threshold. Never hardcode this outcome. Distinguish “no change” from a failed replay.
9. **Add scenario.** Retain the editable JSON example and validation. Label it “Observations only”. Keep invalid input editable, display useful field errors, and select the newly ingested scenario after success. Clear stale selections and replay results on scenario changes.

## Visual direction

Use a light operations workspace with a cool off-white canvas, white working surfaces, near-black text and one restrained deep-blue action colour. Reserve red and amber for severity. Make the schematic the distinctive visual element. Use thin dividers, subtle 6–10 px corner radii, consistent 8 px spacing increments, 14–16 px body text, and tabular numerals for times. Prefer existing fonts and line icons. Keep controls compact and clearly labelled.

Avoid neon cyan, glow, glass effects, decorative gradients, all-caps paragraphs, coloured outlines around every panel, oversized pills, dummy charts, stock photos and placeholder navigation. Do not add an empty AI assistant tab. On mobile prioritize the incident and recommendation before the map. Ensure keyboard access, visible focus, readable contrast, labelled inputs, Escape to close dialogs and focus return. Include loading, empty, offline and retry states.

## Prove it works

Keep the effort within roughly 2–3 hours. Prioritize accurate evidence selection, first-screen hierarchy and working replay over decorative refinements. Run frontend lint and production build, then the existing backend checks. Use a real browser if available. Inspect at 1366 × 768, 1920 × 1080 and 390 × 844. Fix clipping, horizontal overflow and broken interactions. Verify these cases against actual data.

- Open the blocked-exit alert. Its frame shows the matching vehicle and zone, never the F150 visit.
- Open midnight loitering. Verify the 60-second trigger, 85-second total visit and 90-second replay. Reset and confirm baseline data is unchanged.
- Search for truck visits. Confirm two distinct visits in the supplied scenario and retain the identity uncertainty note.
- Inspect an empty frame, missing telemetry, no search results and a scenario with no alerts.
- Submit valid reviewer observations and reject a payload containing prewritten alerts. Switch scenarios quickly and verify old responses do not overwrite the new selection.

Return before/after desktop screenshots and a mobile screenshot, changed files, actual command results, browser checks and unresolved limitations. If any tool or test is unavailable, state exactly what remains unverified. Update the project AI log and report with verified work only. Explain the main changes in simple English.

**Stop for my visual approval before pushing, deploying or starting Milestone 5.** Do not report a successful deployment based on a local build.

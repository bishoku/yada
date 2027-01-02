# Developing YADA

[Setup and build commands](../README.md#run-locally)

## Source map

YADA uses React, TypeScript, Tailwind CSS and React Flow. Zustand manages the document and editor state. Vite builds the web app, and Tauri hosts the desktop app.

| Directory | Responsibility |
| --- | --- |
| [Canvas](../src/components/canvas) | Nodes, connections, ports and animation |
| [Sequence](../src/components/sequence) | Lifelines, messages and sequence layout |
| [Timeline](../src/components/timeline) | Timing edits, playback and navigation |
| [Component Studio](../src/components/studio) | Reusable SVG components |
| [Adapters](../src/adapters) | Mermaid and Tempo imports |
| [Registry](../src/registry) | Architecture components and technology icons |
| [Store](../src/store) | Document state, history and scheduling |
| [Storage](../src/services/storage) | Browser, filesystem and host storage |

## Home previews

The Home page uses [yada-preview](https://www.npmjs.com/package/yada-preview) to read the checkout PNG, build a share URL and load the local YADA player in a read-only iframe. The iframe receives the selected YADA theme by name and applies the same theme classes as the editor. **Try an example** copies the selected project into a new workspace. The API request uses the same localized starter as the blank canvas.

When updating the checkout example, replace both [the project](../assets/checkout/checkout.dproj) and [the PNG with embedded data](../src/features/onboarding/checkout.png). The onboarding test compares their contents and checks the share URL round trip. Keep the checkout image in the offline cache.

## Playback performance profiling

With the development server running, open `/scripts/playback-profile.html` to measure the real freeform or sequence canvas using disposable 25/250/1,000-message fixtures. Select a view and size, then choose **Measure playback**. Results include frame intervals, React rendering time and browser heap usage when available. The page does not persist fixtures and is excluded from the production application entry point. Short development samples are diagnostic. See `evaluation.md` for measured results and limitations.

For production playback measurements, run `npm run build:profile` and `npm run preview:profile`, then open `http://127.0.0.1:1422/scripts/playback-profile.html`. This separate build is excluded from the shipped application and its PWA cache. The profiler defaults to five 30-second samples, each after a one-second warmup, with looping enabled only during measurement. Keep the tab visible. Background samples are rejected. Results include browser, viewport, hardware concurrency, pixel ratio and sample time. Record the device model, power mode and browser version alongside the output when comparing changes. A 2-second/1-run option is for smoke checks only.

Standard production React builds do not expose Profiler callbacks, so React commit/render metrics are `null` in production results. Frame intervals remain available. Optional heap readings are browser-specific and are not leak proofs. The harness uses 20 participants with parallel edges and round trips, not every real-world diagram shape. Do not compare its initial download size with the application entry point.

Large sequence diagrams render messages near the viewport while retaining the complete participant layout for **Fit View**. PNG/SVG and DOM video capture temporarily render all messages, then restore viewport rendering. This is a display optimization. Existing files, timing and seeking semantics are unchanged. The profiling page includes paused-seek and PNG/SVG capture checks.

Editor and shared/embed simulation playback share one clock-driven loop. Canvas media rendering caches document geometry across frames. These caches are derived and do not change saved files. The development profiler also provides **Shared freeform**, **Seek visible message**, and **Check Canvas 2D renderer** checks. Dense live freeform rendering still has known performance limits described in [the evaluation](../evaluation.md).

## Localization and compact editor layout

TR/EN UI text lives in typed catalogs under `src/i18n/`, including accessible canvas labels and exported HTML player controls. Catalog checks validate non-empty entries and matching interpolation parameters. The UI text coverage test flags uncatalogued JSX copy except explicit technical terms. User-authored diagram names, notes and protocol values retain their original content when switching language.

Below 1,024 px, the component library, properties and timeline open as individual drawers. Components can be added by touch or keyboard as well as desktop drag-and-drop. Closing properties before applying reverts its temporary preview. Advanced toolbar actions live in the labeled tools menu. Modal surfaces manage focus, Escape and focus restoration. The desktop timeline divider also supports arrow keys, Home and End.

## Loading and large freeform diagrams

Technology icon variants load when used. The collapsed icon picker does not mount its catalog. PWA installations cache these optional variants on demand (up to 400 entries for 30 days) instead of downloading the full icon collection with the shell. An icon variant not previously cached needs a connection on first use. DOM image/video capture waits for the selected document icons before cloning the canvas.

Import parsers, automatic layout, host viewers and media/HTML export implementations load at their feature boundaries. Freeform edges share document-revision topology indexes and sample single cubic particle paths numerically. Compound/orthogonal paths retain SVG sampling. The host viewer uses the shared frame clock, preserving its automatic looping without changing the editor's loop preference.

Run `node scripts/bundle-report.mjs dist` after a production build to report the static JavaScript import closure and the default welcome route. Sizes are summed raw/gzip file bytes, not measured network transfers or Core Web Vitals. See [the evaluation](../evaluation.md) for paired production playback results and remaining limits.

## Shared controls, local fonts and getting started

Reusable controls live in `src/components/ui/`: Button, IconButton, Field/Input/Textarea/Select, Menu, Tooltip, Tabs, Toast, EmptyState and Dialog. Supply translated labels from the catalogs, preserve native field attributes, and use Field for associated labels, hints and validation errors. Menus support arrow keys, Home/End, locale-aware typeahead and Escape. Tabs use a single keyboard tab stop. Shared styles define focus, disabled/busy states, mobile touch sizes and reduced motion.

Outfit and Plus Jakarta Sans are served locally from `public/fonts/`, including Latin Extended subsets for Turkish. Caveat and Kalam load when drawing content or tools need them. UI fonts are included in the PWA shell. Drawing fonts are cached on use, so their first offline use requires a previous online load. Font licenses and provenance are alongside the assets. Standalone HTML players embed their UI fonts and do not request Google Fonts. Media capture waits for requested fonts before cloning the document.

The welcome screen offers a blank diagram, two playable examples, import and named workspaces. A genuinely empty editable canvas explains adding components, connecting them and playing the flow. The empty-canvas example inserts three localized components and two round-trip steps as one undoable edit. It preserves canvas preferences and never replaces authored content, read-only documents, previews or collaborative sessions. Changing language leaves existing diagram content intact. Creating a workspace starts an independent undo history.

## Editing and startup measurements

`npm run measure:editing` runs the isolated store CPU/retained-history benchmark with forced GC. `npm run build:startup-profile` and `npm run preview:startup-profile` enable the visible local startup probe. The probe is absent from normal production builds, and service-worker installation is disabled in the startup profile. Methodology, paired reports, limits and compact-control acceptance are in [the 2026-10-16 report](../performance/2026-10-16/editing-and-startup.md). These local measurements do not establish real-user Core Web Vitals or large-simulation performance.

## Architecture showcase

`/diagram.html` is a separate React entry built by Vite alongside the application. The public URL is unchanged. Host builds (Forge and Data Center) retain their single application entry. The gallery and localized descriptions live in `src/features/showcase/`; selecting an example updates `?example=checkout|saga|bff|cache|retry|outbox|trace&lang=en|tr`, including browser Back and Forward support.

Gallery cards load static PNGs. Only the selected detail mounts `YadaPreview`; an iframe is created after the visitor chooses Play. Expanding moves the player into a native dialog, and selecting another example unmounts the previous player. Playback and editing use the current deployment, including its configured base path.

The PNGs in `public/showcase/` contain the complete YADA diagram. The corresponding `.json` scene and `.dproj` download must match that embedded data. The seven examples cover checkout projection delay, SAGA inventory compensation, parallel BFF calls, cache-aside miss/hit, bounded retry and DLQ routing, a polling transactional outbox, and a synthetic OpenTelemetry trace. The trace is processed by the actual OTLP adapter, with its source downloadable as `trace-source.json`. The timing tests check actual scheduler output, including compensation completion before order rejection.

To update the examples:

1. Edit `scripts/build-showcase-projects.mjs` and run `node scripts/build-showcase-projects.mjs` to regenerate scene JSON and project archives. This does not regenerate the PNGs.
2. Start the development server, then open `/scripts/showcase-assets.html`. Select each example and use **Export PNG** to render the actual YADA components with embedded data. Save the resulting PNG in `public/showcase/` with its matching example ID. The asset authoring page is not included in production builds.
3. Inspect the complete diagrams for clipped labels, overlapping routes and annotations. Check both playback and the independent editor session.
4. Run `npx vitest run src/features/showcase/showcase.test.js src/features/onboarding/checkout.test.js` and `VITE_BASE=/yada/ npm run build`. The tests reject stale PNG/project pairs and invalid handles.

**Edit a copy** opens an isolated embedded editor. The parent accepts messages only from that frame and the current deployment's origin. **Download edited project** waits for the editor's save acknowledgement, then packages the returned diagram in a new `.dproj`; it never updates the published example or an existing workspace. The temporary editing session is discarded when its dialog closes. Export failures retain the editor and offer another attempt.

The **Follow the flow** list uses per-example narrative mappings, rather than assuming a description row is the same as a message number. The read-only embed offers an opt-in same-origin playback feed to the current preview frame. Both sides validate the message source; each mount has a new subscription session so messages from replaced frames are ignored. The feed is throttled to approximately eight updates per second and does not send diagram contents. Narrative intervals use YADA's scheduler, including nested round-trip phases, so the two BFF call descriptions highlight together while the outer request waits. Returning to PNG clears highlights, and replay resets completion styles. Reduced-motion preferences disable decorative transitions.


The gallery is a single horizontal rail at every breakpoint: three cards on desktop, two at intermediate widths, and one with a neighboring preview on mobile. Previous/next buttons, touch scrolling and Arrow/Home/End keyboard navigation move through it without selecting a new example. Selecting a card moves focus to the detail heading and scrolls the detail section into view. Playback controls sit above the diagram so they remain visible with project downloads after selection. Reduced-motion preferences use immediate scrolling. Language changes do not trigger the selection scroll.

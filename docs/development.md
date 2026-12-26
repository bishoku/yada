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

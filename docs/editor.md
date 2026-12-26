# YADA editor guide

[Back to YADA](../README.md)

## Start a project

Choose **Create a named workspace** on the home screen. Enter a name and select **Create and Launch Workspace**. YADA opens a blank diagram. In **Diagrams**, hover over the first diagram and choose **Rename**. Use the plus button for additional diagrams.

To follow the [checkout example](../README.md#why-is-a-saved-order-missing-from-order-history), set **More tools → New components → Card**. Add a Client, a Server and a Database. Drag from the right port on the client to the left port on the server. Enter `Place order` in **Protocol** and apply the change. Repeat for the server and database with `Save order`.

The example uses separate stores and a queue to demonstrate a delay. CQRS separates the responsibilities of commands and queries. You can also model both sides using one database.

## Local folders in the browser

Open **App Preferences → Storage → Choose a new folder** and select the parent directory that holds your workspaces, such as `.yada`. Check the selected folder name and click **Grant access and use folder**. YADA looks for `workspace.json` in each immediate subfolder. A workspace contains a `diagrams/` directory. Changing a workspace’s display name leaves its directory name intact.

**Current location** shows the active folder and access status. Select a saved folder to switch, or choose **This browser** to use browser storage. Switching leaves files in place. Folder handles and optional labels stay in IndexedDB for this browser profile and site. If the browser cannot remember a selection, YADA shows a warning and uses the folder for this tab only. Files saved there remain on disk. A label helps distinguish folders with identical names. Earlier versions remembered only the most recent folder. Clearing site data removes remembered locations and can erase browser-only diagrams.

If access expires, use **Grant access** or start a diagram to request read and write access. If the folder stops responding, choose **Reconnect folder** and select the parent directory again. Quick starts skip occupied names, including folders missing from the workspace list.

## Saving and browser navigation

Standalone YADA records workspace, diagram and freeform/sequence view changes in browser history. Back/Forward and reload restore locally available diagrams. These local navigation URLs require the original workspace and are not share links. Forge, Confluence Data Center and embedded hosts retain their own navigation.

Navigation waits for unsaved diagram changes to save. Failed writes display retry controls, and edits made while saving remain unsaved until the next successful save. Closing a browser with unsaved changes requests the browser's standard warning where supported. Crash recovery is not provided. Existing diagram formats are unchanged.

## Component appearance

Choose **Detail**, **Card**, or **Icon** in component properties. Card puts the icon above the name. The editable Home example uses this layout. Existing diagrams keep their saved appearance and use Detail when no mode is stored.

- Select multiple components to change their appearance in one undo step.
- Right-click to copy or paste a style, or use `Ctrl/⌘ + Alt/Option + C` and `Ctrl/⌘ + Alt/Option + V`. The target retains its name, type, logo, properties, ports, and connections.
- Use **More tools → New components** to set the default for future additions to the current diagram. Sections, notes, and freeform drawings keep their own layouts.

## Timeline editing

The timeline supports zoom (1×–8×), horizontal scrolling, **Fit timeline**, **Go to playhead**, previous/next step navigation, and a keyboard-operable playback-position slider. Play resumes from the current position. Stop returns to the beginning. These are playback controls and do not change saved step timing.

Select a step to see its calculated start/end times, then use **Edit step** for precise duration, delay and internal-process values in milliseconds. Delay is added according to the existing scheduler's predecessor rules. It is not an absolute start time. Concurrent steps and nested round trips retain their existing behavior. Fractional timing values are retained.

Sequence timing bars accept mouse, touch and pen pointer input. Dragging previews delay changes. Resizing previews duration changes. Release applies one undoable edit, while Escape cancels the preview. Editing is disabled during playback and in read-only views. A stale edit cannot overwrite a different active document.

Timeline and sequence controls share English/Turkish domain terminology. Number formatting follows the selected language. Diagram labels, schema keys and stored numeric values remain unchanged. Remaining older UI areas may still use legacy translation patterns.

## Import an existing diagram or trace

On Home, open **Import**. Drop a file, paste text, or enter a shared reference and its PIN if required. For Markdown files with multiple fenced Mermaid or PlantUML blocks, select the block to import. Check the detected format and choose **Preview**. Use **Edit source** to correct the input before saving.

**Add to workspace** creates a new diagram. If its name is taken, YADA adds a suffix. If the destination index cannot be read, check folder access or choose another workspace. For a legacy workspace without an index, open the workspace from Home once so YADA can validate the default diagram and rebuild the index. A malformed index needs recovery from a valid copy.

A `.dproj` file or a PNG or SVG with embedded YADA data opens in a new workspace. A workspace export includes the diagram list, individual diagrams and the custom components they use. It also includes the default diagram (or first diagram) as `diagram.json` for older readers. Older single-diagram packages still open.

### PlantUML Sequence

Drop a .puml, .plantuml or .pu file, paste a sequence wrapped in @startuml and @enduml, or select a PlantUML block from Markdown. YADA reads common participant roles, aliases, forward and reverse messages, asynchronous arrows, activations, single-line notes and nested branches. Switch to **Sequence** to inspect lifelines. Choose alternatives and loop counts before saving.

Only a subset of sequence syntax is supported. Styling can differ, and unsupported statements appear in the preview. YADA parses locally and rejects preprocessor directives, including external includes. Save an editable YADA project or export the sequence as Mermaid.

### HTTP Archive (HAR)

Export a recording from the browser network panel, then import the .har file or paste its JSON. Choose a page to replay requests from the browser to each host. Change **Group by** to separate paths on the same host. Request timing bars show overlaps and highlight failures. Measured timing keeps the gaps between visible calls. Presentation mode stretches short recordings.

Static assets are hidden initially. API and analytics filters use request types, paths, response media types and known analytics domains as hints. Failed requests include status 0 and HTTP errors. A HAR captures browser traffic and cannot reveal internal service calls.

YADA excludes credentials in the URL authority, query strings, fragments, headers, cookies and bodies from the generated diagram. The source remains visible in **Edit source** during preview. Check hostnames and paths for sensitive identifiers before sharing.

### OpenTelemetry and Grafana Tempo

Load OTLP JSON with `resourceSpans` or a Tempo export with `batches`. Pick one trace and choose services, infrastructure or detailed spans. Filter on attributes and decide whether to include parent calls. An empty match disables saving. The summary flags errors and missing parent spans.

**Measured** at 1× keeps recorded offsets and concurrent calls. **Presentation** stretches short traces for easier playback. A span records an operation's duration. The animated return path is illustrative and cannot reveal separate network transit times. Repeated calls can be retries or distinct requests.

The saved diagram contains derived labels, timing and call information. Detailed mode can include event names. Review service names, operation paths and event names for sensitive data before sharing.

### Mermaid Flowchart and Architecture

Import `flowchart` or `graph` with LR, RL, TD, TB or BT direction, common node labels, decisions, labeled links, cycles and subgraphs. Import `architecture-beta` to map services, groups, icons and edge ports. YADA draws its own component cards. Junctions become components, and unknown icons use a fallback. Custom styling and interactive directives have limited support.

Both formats open as static maps. Use **Add hop** to choose a first connection and follow outgoing links. Add a cycle again to repeat it. Only chosen steps play. Each starts with an editable one-second duration.

## Mermaid sequence import and export

Import `sequenceDiagram` text or a `.mmd` or `.mermaid` file. Preview warnings identify unsupported lines. Invalid block nesting prevents saving.

YADA supports actors, participants, aliases, common JSON participant types, creation and destruction, repeated, reverse and self messages, notes, activations, boxes, title, autonumber and nested fragments. Use **Sequence** to inspect lifelines. Parallel branches start together. Choose an `alt` branch, skip an `opt` block or set a loop count for playback. The original branches remain available for Mermaid export. Conditions are never evaluated as code. Actor menus, configuration directives and some arrow variants are unsupported.

Use **Export → Mermaid sequence diagram (.mmd)** to preview, copy or download text. The exporter uses current participant names, messages and notes. It warns if referenced elements are deleted or if the retained block order differs from the edited timeline. Round trips become forward and return messages. Keep `.dproj` to preserve YADA styling, custom assets, timing and playback choices. Existing diagrams keep their saved schedules.

See the [Mermaid syntax reference](https://mermaid.js.org/syntax/sequenceDiagram.html).

## Updates, offline use and output recovery

The standalone production web app installs a service worker. Forge and Data Center builds do not generate one, and desktop/embedded sessions do not register it. Updates wait for **Save and update**. Saving is checked before activation and again before reloading, so failed writes or edits made while saving keep the document open. Other tabs receive a prompt and keep their form drafts. Updates are blocked during component editing, import previews and live collaboration. Finish those sessions first. This follows the plugin's [prompt update lifecycle](https://vite-pwa-org.netlify.app/guide/prompt-for-update), with explicit save checks instead of automatic reload.

The cached shell and saved local diagrams can reopen without a connection after offline installation completes. TR/EN notices explain connection loss, recovery and setup/update failure. Optional icons and drawing fonts must have been loaded previously to be available offline. Missing icon loads retry after an online event. **Save and reload** on reconnection provides a guarded recovery if a browser still retains a failed module load. Cloud storage, external references, sharing and live collaboration require their respective services. The browser's online/offline signal is a connection hint, not a guarantee that a cloud service is reachable.

Serve `sw.js` without a long-lived HTTP cache and retain the preceding release's hashed assets during rolling deployments: open tabs can still request their older lazy modules. Verify upgrades from the deployed production version on a staging origin before release. A local waiting-worker check does not cover every previously installed version. Resource URLs such as SVG, images, video and project archives are excluded from SPA navigation fallback.

PNG/SVG capture restores the actual viewport, UI display styles, capture mode and playback position after completion or failure. Capture failures propagate to the existing localized error dialog. Broken project JSON is rejected before workspace/component writes. Archive regression tests include both supported envelope shapes and a fixture downloaded through the production export menu. Tests retain names, round trips and timing. Complex-document output and live host acceptance remain tracked in [the UI plan](../YADA-UI-UX-PLAN.md).

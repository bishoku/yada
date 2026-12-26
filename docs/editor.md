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

## Mermaid sequence import and export

Import Mermaid text or `.mmd`/`.mermaid` files from the welcome screen's import menu. The preview lists unsupported statements with source line numbers and explains playback approximations. Invalid block nesting prevents saving the preview.

Supported interchange includes participants/actors and aliases, declaration order, repeated/reverse/self messages, solid/dashed/open/cross/bidirectional arrows, notes and line breaks, explicit and shorthand activations, boxes, title/autonumber, and nested `alt`/`else`, `opt`, `loop`, `par`/`and`, `critical`/`option`, `break`, and `rect` blocks. This is a supported subset, not a claim of complete Mermaid syntax compatibility. Participant JSON configurations, creation/destruction, actor menus, newer half-arrow/central-connection syntax, and configuration directives are not interpreted.

Use **Export → Mermaid sequence diagram (.mmd)** to preview, copy or download text. Current participant names, connection descriptions and note text are exported. Imported block structure and activation directives are retained through saving/reloading. Deleting referenced content produces an export warning, and new steps are appended to imported structure. If step ordering has changed, the exporter warns that the retained block order may differ. Existing YADA round trips export as forward and return messages using their scheduled order.

Mermaid does not encode YADA timing, animation, custom SVG assets or canvas styling. Keep `.dproj` for a lossless editable project. Imported blocks/activations are preserved semantically for Mermaid re-export. YADA playback presents all messages and does not evaluate alternatives, repeat loops or reproduce full Mermaid activation semantics. Notes remain sticky notes on the topology canvas. New imports receive authored-order playback defaults. Existing diagrams keep their stored IDs, durations, delays and round-trip behavior. Optional metadata uses schema v2 and requires no migration of existing files.

See the [Mermaid syntax reference](https://mermaid.js.org/syntax/sequenceDiagram.html).

## Updates, offline use and output recovery

The standalone production web app installs a service worker. Forge and Data Center builds do not generate one, and desktop/embedded sessions do not register it. Updates wait for **Save and update**. Saving is checked before activation and again before reloading, so failed writes or edits made while saving keep the document open. Other tabs receive a prompt and keep their form drafts. Updates are blocked during component editing, import previews and live collaboration. Finish those sessions first. This follows the plugin's [prompt update lifecycle](https://vite-pwa-org.netlify.app/guide/prompt-for-update), with explicit save checks instead of automatic reload.

The cached shell and saved local diagrams can reopen without a connection after offline installation completes. TR/EN notices explain connection loss, recovery and setup/update failure. Optional icons and drawing fonts must have been loaded previously to be available offline. Missing icon loads retry after an online event. **Save and reload** on reconnection provides a guarded recovery if a browser still retains a failed module load. Cloud storage, external references, sharing and live collaboration require their respective services. The browser's online/offline signal is a connection hint, not a guarantee that a cloud service is reachable.

Serve `sw.js` without a long-lived HTTP cache and retain the preceding release's hashed assets during rolling deployments: open tabs can still request their older lazy modules. Verify upgrades from the deployed production version on a staging origin before release. A local waiting-worker check does not cover every previously installed version. Resource URLs such as SVG, images, video and project archives are excluded from SPA navigation fallback.

PNG/SVG capture restores the actual viewport, UI display styles, capture mode and playback position after completion or failure. Capture failures propagate to the existing localized error dialog. Broken project JSON is rejected before workspace/component writes. Archive regression tests include both supported envelope shapes and a fixture downloaded through the production export menu. Tests retain names, round trips and timing. Complex-document output and live host acceptance remain tracked in [the UI plan](../YADA-UI-UX-PLAN.md).

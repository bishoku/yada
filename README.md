# YADA · Yet Another Diagram App

**Draw the system. Play back a request.** YADA is an open-source architecture editor for the browser and desktop. Connect services, set the order and timing of their messages, then press Play to follow a request across the system.

[Open YADA](https://bishoku.github.io/yada/) · [Explore architecture patterns](https://bishoku.github.io/yada/diagram.html) · [Download the desktop app](https://github.com/bishoku/yada/releases) · [Run locally](#run-locally)

[Watch the CQRS walkthrough on YouTube](https://www.youtube.com/watch?v=KPFoNc9Kumg) · Build and play the checkout flow below in 2 minutes 24 seconds.

[![YADA plays a checkout in three stages. A command saves the order, a queued event updates the read model, and a query retrieves the order history.](assets/checkout/checkout.gif)](https://bishoku.github.io/yada/)

## Try it in a minute

Open [YADA](https://bishoku.github.io/yada/), select **API request** in the live preview, then choose **Try an example** and press **Play**. Watch the client call an API and the API query a database. Switch to **Sequence diagram** to see the calls and responses in order. Both views use the same editable diagram.

### Why is a saved order missing from order history?

The checkout above uses **Command Query Responsibility Segregation (CQRS)**. In this design, the command handler saves the order in one database. A background worker updates a second database that serves order history. Between those two writes, the shopper can refresh the page and still see the old list.

1. Select **CQRS checkout** and choose **Try an example** to edit a copy. Alternatively, [download checkout.dproj](https://github.com/bishoku/yada/raw/refs/heads/main/assets/checkout/checkout.dproj) and choose **Import → File → Browse files** on the home screen, then open **Untitled diagram**.
2. Press **Play** and pause around **5.4 seconds**. The order has been saved, and the event is on its way to the projector.
3. Resume playback. Watch the projector update the read model before the shopper asks for their history.
4. Open **Timing**, select **Deliver event**, and use **Edit** to increase its delay. Replay the flow to see how long the two stores disagree.

The timings are part of the example. YADA simulates the messages you define without connecting to a running checkout service.

## Build and explain a flow

![YADA editor with the component library, checkout architecture, highlighted delivery step and timing controls](assets/checkout/editor.png)

- **Sketch the architecture.** Drag clients, services, queues and databases onto the canvas. Choose Detail, Card or Icon, apply a style to a selection, or build reusable SVG components in Component Studio.
- **Define the interaction.** Drag between ports, label each connection and assign a step. Model parallel calls, asynchronous delivery, internal processing and round trips.
- **Adjust the timing.** Drag a bar to change its delay or resize it to change its duration. Scrub through the timeline, step between messages or slow down playback during a review.
- **Start from existing work.** Turn [Mermaid diagrams, PlantUML sequences, OpenTelemetry traces or HAR recordings](docs/editor.md#import-an-existing-diagram-or-trace) into editable flows. Choose a branch, build a route through a service map, or replay parallel calls at their recorded times.
- **Work together.** Invite teammates to a live collaboration session, or organize diagrams in workspaces stored in [the browser or a local folder](docs/editor.md#local-folders-in-the-browser).

### Switch views without redrawing

Use **Free Style** to show which services communicate. Switch to **Sequence diagram** to check which message arrives first. Here, the same delivery from the order queue to the projector is highlighted in both views.

![Sequence diagram showing the checkout messages in time order, with step four highlighted](assets/checkout/sequence.png)

## Share the result

| What your audience needs | Choose |
| --- | --- |
| A diagram for a design document | PNG or SVG |
| A short walkthrough for a pull request or a presentation | Animated GIF or video |
| Playback controls without installing YADA | Interactive Player (HTML) |
| A project they can edit in YADA | Export (.dproj) from the workspace menu on the home screen |
| A text diagram for version control | Mermaid sequence diagram (.mmd) |
| A text summary for an AI assistant | More tools → Copy for AI |
| An editor inside another application | [Iframe and messaging guide](docs/embedding.md) |

Keep the editable project if you need YADA styling and timing. Mermaid preserves a [supported subset](docs/editor.md#mermaid-sequence-import-and-export) of sequence notation.

## Run locally

Use Node.js 22.12+ and npm.

```sh
git clone https://github.com/bishoku/yada.git
cd yada
npm ci
npm run dev
```

Open [localhost:1420](http://localhost:1420). Run `npm test` for the test suite and `npm run build` for the production web build.

For the desktop app, install [Rust and the Tauri prerequisites](https://v2.tauri.app/start/prerequisites/), then run `npm run tauri dev`. Use `npm run tauri build` to create a release build.

## Documentation and contributions

- [Editor guide](docs/editor.md) covers component styles, timeline editing, Mermaid support, local folders, saving and offline use.
- [Embedding guide](docs/embedding.md) explains how a host application can load and save diagrams.
- [Developer guide](docs/development.md) maps the source tree and describes the profiling tools.

Found a problem? [Open an issue](https://github.com/bishoku/yada/issues) with reproduction steps and a small example if possible. For a pull request, describe the behavior you changed and how you tested it.

[MIT license](LICENSE)

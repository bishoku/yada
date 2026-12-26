# Embed YADA in another application

Use the iframe editor when the host application owns the document. For a read-only demonstration, export the [standalone HTML player](../README.md#share-the-result) instead.

## Connect the host

Set up the listener before loading the iframe so the host receives `READY`. Replace `logicalData`, `visualData`, `saveDocument`, and `closeEditor` with your host's data and handlers.

```html
<iframe id="yada" title="YADA diagram editor" width="100%" height="600"></iframe>
```

```js
const frame = document.getElementById('yada');
const editor = new URL('https://bishoku.github.io/yada/?embed=true');
const send = message => frame.contentWindow.postMessage(message, editor.origin);
let pendingSave = Promise.resolve();

window.addEventListener('message', async event => {
  if (event.source !== frame.contentWindow || event.origin !== editor.origin) return;
  const { type, payload } = event.data ?? {};
  if (type === 'READY') {
    send({
      type: 'LOAD_DIAGRAM',
      payload: {
        logicalJson: JSON.stringify(logicalData),
        visualJson: JSON.stringify(visualData)
      }
    });
  } else if (type === 'SAVE_DIAGRAM') {
    const { logicalJson, visualJson, previewDataUri } = payload;
    pendingSave = pendingSave.then(() => saveDocument(logicalJson, visualJson, previewDataUri));
  } else if (type === 'CLOSE_DIAGRAM') {
    await pendingSave;
    closeEditor();
  }
});

frame.src = editor.href;

function requestSaveAndClose() {
  send({ type: 'REQUEST_SAVE_AND_CLOSE' });
}
```

## Save and close

The embedded editor hides standalone workspace controls. It sends a PNG preview with the logical and visual JSON on save. Store both JSON documents to reopen the editable diagram. The preview alone is for display.

Wire your host's close button to `requestSaveAndClose()`. YADA sends `CLOSE_DIAGRAM` only after its save succeeds and the editor has no pending changes. The host is responsible for validating payloads, reporting persistence errors and retrying failed writes before closing. The example assumes successful writes.

The current [iframe driver](../src/services/storage/drivers/EmbedIframeDriver.ts) accepts incoming messages without checking their origin and sends messages to its parent with a wildcard target. Use it in a trusted embedding context and review those boundaries before handling sensitive content.

import { useEffect, useState, type RefObject } from 'react';
const initial = { time: 0, duration: 1, connected: false };
/** Subscribe only to the currently mounted preview, rejecting stale frame sessions. */
export function useNarrativePlayback(root: RefObject<HTMLElement | null>, enabled: boolean, exampleId: string) {
  const [clock, setClock] = useState(initial);
  useEffect(() => {
    setClock(initial);
    if (!enabled) return;
    const session = crypto.randomUUID();
    const frame = () => root.current?.querySelector<HTMLIFrameElement>('.yada-preview-iframe');
    const subscribe = () => frame()?.contentWindow?.postMessage({ type: 'YADA_SHOWCASE_SUBSCRIBE', session }, location.origin);
    const receive = (event: MessageEvent) => {
      if (event.origin !== location.origin || !frame()?.contentWindow || event.source !== frame()?.contentWindow) return;
      if (event.data?.type === 'YADA_SHOWCASE_READY') subscribe();
      if (event.data?.type === 'YADA_SHOWCASE_PLAYBACK' && event.data.session === session &&
          Number.isFinite(event.data.time) && event.data.time >= 0 && Number.isFinite(event.data.duration) && event.data.duration > 0) {
        setClock({ time: event.data.time, duration: event.data.duration, connected: true });
      }
    };
    const element = root.current;
    element?.addEventListener('load', subscribe, true);
    addEventListener('message', receive);
    subscribe();
    return () => { element?.removeEventListener('load', subscribe, true); removeEventListener('message', receive); };
  }, [enabled, exampleId, root]);
  return clock;
}

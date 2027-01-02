import { useEffect } from 'react';
import { useAppStore } from '../../store/useAppStore';

/** Opt-in, same-origin clock feed. No document data is sent to the parent. */
export function useShowcasePlaybackBridge(enabled: boolean) {
  useEffect(() => {
    if (!enabled || window.parent === window) return;
    const origin = location.origin;
    let unsubscribe: (() => void) | undefined;
    const receive = (event: MessageEvent) => {
      if (event.source !== window.parent || event.origin !== origin ||
          event.data?.type !== 'YADA_SHOWCASE_SUBSCRIBE' || typeof event.data.session !== 'string') return;
      unsubscribe?.();
      const session: string = event.data.session;
      let lastTime = -Infinity;
      let lastPlaying: boolean | undefined;
      const publish = () => {
        const state = useAppStore.getState();
        if (state.currentTime >= lastTime && state.currentTime - lastTime < 120 && state.isPlaying === lastPlaying) return;
        lastTime = state.currentTime; lastPlaying = state.isPlaying;
        const duration = Math.max(0, ...Object.values(state.schedules).map(item => item.end)) + 500;
        window.parent.postMessage({ type: 'YADA_SHOWCASE_PLAYBACK', session, time: state.currentTime, playing: state.isPlaying, duration }, origin);
      };
      unsubscribe = useAppStore.subscribe(publish);
      publish();
    };
    addEventListener('message', receive);
    window.parent.postMessage({ type: 'YADA_SHOWCASE_READY' }, origin);
    return () => { unsubscribe?.(); removeEventListener('message', receive); };
  }, [enabled]);
}

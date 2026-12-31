import { useEffect, useRef, useState } from 'react';
import { useAppStore } from '../../store/useAppStore';
import { applySavedUpdate, ensureSavedForUpdate } from '../../services/pwa/updateGuard';
import { reliabilityCopy } from '../../i18n/reliabilityCopy';
import { Toast } from '../ui/Toast';
import { Button } from '../ui/Button';

export function PwaStatus() {
  const language = useAppStore((s) => s.language);
  const t = reliabilityCopy[language];
  const [offline, setOffline] = useState(!navigator.onLine);
  const [error, setError] = useState(false);
  const [update, setUpdate] = useState(false);
  const [busy, setBusy] = useState(false);
  const registration = useRef<ServiceWorkerRegistration | null>(null);
  const dismissed = useRef<ServiceWorker | null>(null);
  const activating = useRef(false);
  const activationTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const running = useRef(false);
  const enabled =
    import.meta.env.PROD &&
    import.meta.env.VITE_PROFILE_STARTUP !== 'true' &&
    !import.meta.env.VITE_TARGET &&
    !(window as any).__TAURI_INTERNALS__ &&
    window.parent === window;
  useEffect(() => {
    if (!enabled || !('serviceWorker' in navigator)) return;
    let disposed = false;
    let watched: ServiceWorker | null = null;
    let reg: ServiceWorkerRegistration | undefined;
    const status = () => {
      if (disposed) return;
      // A first installation can briefly be waiting before claiming its first client.
      if (reg?.waiting && reg.active && reg.waiting !== reg.active && reg.waiting !== dismissed.current)
        setUpdate(true);
    };
    const watch = () => {
      watched?.removeEventListener('statechange', status);
      watched = reg?.installing ?? null;
      watched?.addEventListener('statechange', status);
      status();
    };
    const check = () => {
      if (navigator.onLine && document.visibilityState === 'visible')
        void reg
          ?.update()
          .then(status)
          .catch(() => {});
    };
    const online = () => {
      setOffline(false);
      if (reg) check();
      else void register();
    };
    const offline = () => {
      setOffline(true);
    };
    let controlled = !!navigator.serviceWorker.controller;
    const control = async () => {
      if (disposed) return;
      // Other open tabs retain their unsaved document and request their own safe reload.
      if (!controlled) {
        controlled = true;
        return;
      }
      setUpdate(true);
      if (!activating.current) return;
      activating.current = false;
      clearTimeout(activationTimer.current);
      try {
        if (!(await applySavedUpdate(ensureSavedForUpdate, () => window.location.reload()))) setError(true);
      } catch {
        setError(true);
      } finally {
        setBusy(false);
        running.current = false;
      }
    };
    navigator.serviceWorker.addEventListener('controllerchange', control);
    window.addEventListener('online', online);
    window.addEventListener('offline', offline);
    document.addEventListener('visibilitychange', check);
    const interval = window.setInterval(check, 30 * 60 * 1000);
    const register = () =>
      navigator.serviceWorker
        .register(`${import.meta.env.BASE_URL}sw.js`, { updateViaCache: 'none' })
        .then((value) => {
          if (disposed) return;
          reg = value;
          registration.current = value;
          reg.addEventListener('updatefound', watch);
          watch();
          check();
        })
        .catch((err) => console.warn('Offline setup unavailable', err));
    void register();
    return () => {
      disposed = true;
      window.clearInterval(interval);
      clearTimeout(activationTimer.current);
      watched?.removeEventListener('statechange', status);
      reg?.removeEventListener('updatefound', watch);
      navigator.serviceWorker.removeEventListener('controllerchange', control);
      window.removeEventListener('online', online);
      window.removeEventListener('offline', offline);
      document.removeEventListener('visibilitychange', check);
    };
  }, [enabled]);
  if (!enabled) return null;
  const apply = async () => {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setError(false);
    try {
      const saved = await applySavedUpdate(ensureSavedForUpdate, () => {
        const waiting = registration.current?.waiting;
        if (waiting) {
          activating.current = true;
          activationTimer.current = setTimeout(() => {
            activating.current = false;
            running.current = false;
            setBusy(false);
            setError(true);
          }, 15000);
          waiting.postMessage({ type: 'SKIP_WAITING' });
        } else window.location.reload();
      });
      if (!saved) setError(true);
    } catch {
      activating.current = false;
      setError(true);
    } finally {
      if (!activating.current) {
        setBusy(false);
        running.current = false;
      }
    }
  };
  if (!update) return null;
  return (
    <div className="fixed bottom-4 left-4 right-4 z-[9000] flex flex-col gap-2 pointer-events-none [&>*]:pointer-events-auto max-w-xl mx-auto">
      <Toast
        variant={error ? 'error' : 'success'}
        onDismiss={() => {
          dismissed.current = registration.current?.waiting ?? null;
          setError(false);
          setUpdate(false);
        }}
        action={
          <Button busy={busy} disabled={offline} onClick={() => void apply()}>
            {t.apply}
          </Button>
        }
      >
        {error ? t.updateFailed : t.update}
      </Toast>
    </div>
  );
}

import { useCallback, useEffect, useRef, useState } from 'react';
import { StorageService } from '../../../services/storage';
import { FolderError } from '../../../services/storage/folderAccess';
import { useAppStore } from '../../../store/useAppStore';
import { useExperienceCopy } from '../../../i18n/useExperienceCopy';

export type FolderStatus = 'checking' | 'ready' | 'prompt' | 'reconnect' | 'failed' | 'timeout';

export function useFolderAccess() {
  const copy = useExperienceCopy();
  const [status, setStatus] = useState<FolderStatus>(StorageService.getLocalFolder() ? 'checking' : 'ready');
  const generation = useRef(0);
  const [waiting, setWaiting] = useState(false);
  const cancel = useRef<() => void>(undefined);
  const refresh = useCallback(async () => {
    const id = ++generation.current;
    const folder = StorageService.getLocalFolder();
    setStatus(folder ? 'checking' : 'ready');
    try {
      if (folder) {
        const permission = await folder.checkPermission();
        if (id !== generation.current) return;
        if (permission !== 'granted') {
          setStatus(permission === 'prompt' ? 'prompt' : 'reconnect');
          return;
        }
      }
      await useAppStore.getState().fetchRecentWorkspaces(true);
      if (id === generation.current) setStatus('ready');
    } catch (error) {
      if (id === generation.current && folder) {
        setStatus(error instanceof FolderError && error.code === 'timeout' ? 'timeout' : 'failed');
      }
    }
  }, []);

  useEffect(() => {
    void refresh();
    return () => { generation.current++; };
  }, [refresh]);

  // Call from a click, while the browser still has transient user activation.
  async function authorize() {
    const folder = StorageService.getLocalFolder();
    if (!folder) return;
    ++generation.current;
    setWaiting(true);
    try {
      const cancelled = new Promise<never>((_, reject) => {
        cancel.current = () => reject(new DOMException('Cancelled', 'AbortError'));
      });
      if (await Promise.race([folder.requestPermission(), cancelled])) {
        if (folder !== StorageService.getLocalFolder()) throw new FolderError('permission');
        setStatus('ready');
        return;
      }
      setStatus('reconnect');
      throw new FolderError('permission');
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') void refresh();
      else if (error instanceof FolderError && error.code === 'timeout') setStatus('timeout');
      else if (!(error instanceof FolderError)) setStatus('reconnect');
      throw error;
    } finally {
      setWaiting(false);
      cancel.current = undefined;
    }
  }

  function describe(error: unknown, fallback: string) {
    if (error instanceof FolderError) {
      return { timeout: copy.folderTimeout, permission: copy.folderReconnect, exists: copy.folderExists,
        invalid: copy.folderInvalid, busy: copy.folderBusy }[error.code];
    }
    if (error instanceof DOMException && ['NotAllowedError', 'SecurityError'].includes(error.name)) return copy.folderReconnect;
    return fallback;
  }

  return { status, refresh, authorize, describe, waiting, cancel: () => cancel.current?.() };
}

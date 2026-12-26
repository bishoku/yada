import { experienceCopy } from '../../../i18n/experienceCopy';
import { useHomeExample } from '../../../features/onboarding/useHomeExample';
import { insertStarterDiagram } from '../../../features/onboarding/insertStarterDiagram';
import { message } from '../../../i18n/messages';
import { useFolderAccess } from './useFolderAccess';
import { FolderError } from '../../../services/storage/folderAccess';
import { useState, useRef } from 'react';
import { useAppStore } from '../../../store/useAppStore';
import { isTauri, StorageService } from '../../../services/storage';
import type { ImportConflict, ConflictResolution } from '../../../utils/workspaceZip';
import { translations } from '../../../i18n/translations';
import { DiagramAdapter } from '../../../adapters/types';
import { WorkspaceMeta } from '../../../types';

export const useWelcome = () => {
  const recentWorkspaces = useAppStore((s) => s.recentWorkspaces);
  const createWorkspace = useAppStore((s) => s.createWorkspace);
  const loadWorkspace = useAppStore((s) => s.loadWorkspace);
  const deleteWorkspace = useAppStore((s) => s.deleteWorkspace);
  const fetchRecentWorkspaces = useAppStore((s) => s.fetchRecentWorkspaces);
  const language = useAppStore((s) => s.language);
  const theme = useAppStore((s) => s.theme);
  const changeLanguage = useAppStore((s) => s.changeLanguage);
  const changeTheme = useAppStore((s) => s.changeTheme);
  const homeExample = useHomeExample(language, theme);
  const googleUser = useAppStore((s) => s.googleUser);

  const t = translations[language];
  const creationPending = useRef(false);

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [showPrefModal, setShowPrefModal] = useState(false);
  const [showImportMenu, setShowImportMenu] = useState(false);
  const [activeTextModalAdapter, setActiveTextModalAdapter] = useState<DiagramAdapter | null>(null);

  const setImportState = useAppStore((s) => s.setImportState);
  const setViewMode = useAppStore((s) => s.setViewMode);

  // Workspace Deletion/Import/Rename States
  const [workspaceToDelete, setWorkspaceToDelete] = useState<WorkspaceMeta | null>(null);
  const [workspaceToRename, setWorkspaceToRename] = useState<WorkspaceMeta | null>(null);
  const [renameName, setRenameName] = useState('');
  const folder = useFolderAccess();
  const [creating, setCreating] = useState<'blank' | 'example' | null>(null);
  const [importConflicts, setImportConflicts] = useState<ImportConflict[]>([]);

  const handleGrantPermission = async () => {
    setLoading(true);
    setError(null);
    try {
      await folder.authorize();
      await folder.refresh();
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return;
      setError(folder.describe(error, experienceCopy[language].folderFailed));
    } finally {
      setLoading(false);
    }
  };
  const [conflictResolver, setConflictResolver] = useState<{
    resolve: (resolutions: Record<string, ConflictResolution>) => void;
    reject: (err: any) => void;
  } | null>(null);

  const handleExport = async (ws: WorkspaceMeta) => {
    try {
      setLoading(true);
      await (await import('../../../utils/workspaceZip')).exportWorkspace(ws, language);
    } catch (err: any) {
      setError(t.exportFailedMsg + err);
    } finally {
      setLoading(false);
    }
  };

  const importFromExtractedData = async (extracted: any, baseName: string) => {
    const logData = extracted.logicalData || extracted.logical;
    const visData = extracted.visualData || extracted.visual;
    if (!logData) throw new Error('No diagram data found in file.');

    const repaired = (await import('../../../utils/workspaceZip')).repairDiagram(logData, visData);
    const wsName = baseName.replace(/\.[^/.]+$/, '');
    const ws = await createWorkspace(wsName, 'Imported from embedded diagram image');

    await StorageService.save_diagram(
      ws.path,
      'default',
      JSON.stringify(repaired.logicalData),
      JSON.stringify(repaired.visualData)
    );

    await loadWorkspace(ws.path);
  };

  const handleImport = async () => {
    try {
      if (StorageService.getLocalFolder()) {
        setLoading(true);
        try { await folder.authorize(); } finally { setLoading(false); }
      }
      if (isTauri()) {
        const { open } = await import('@tauri-apps/plugin-dialog');
        const { readFile } = await import('@tauri-apps/plugin-fs');
        const selected = await open({
          multiple: false,
          filters: [
            { name: 'YADA Supported Files (*.dproj, *.png, *.svg)', extensions: ['dproj', 'png', 'svg'] },
          ],
          title: t.selectProjectFile,
        });
        if (!selected || typeof selected !== 'string') return;
        setLoading(true);

        const lower = selected.toLowerCase();
        if (lower.endsWith('.png')) {
          const rawBytes = await readFile(selected);
          const extracted = (await import('../../../utils/imageMetadata')).extractPngMetadata(rawBytes.buffer) as any;
          if (extracted) {
            await importFromExtractedData(extracted, selected.split('/').pop() || 'Diagram');
            return;
          }
          throw new Error(message(language, "useWelcome.noEmbeddedYADADataInPNGFile"));
        } else if (lower.endsWith('.svg')) {
          const rawBytes = await readFile(selected);
          const text = new TextDecoder().decode(rawBytes);
          const extracted = (await import('../../../utils/imageMetadata')).extractSvgMetadata(text) as any;
          if (extracted) {
            await importFromExtractedData(extracted, selected.split('/').pop() || 'Diagram');
            return;
          }
          throw new Error(message(language, "useWelcome.noEmbeddedYADADataInSVGFile"));
        } else {
          const zipData = await readFile(selected);
          await runImport(zipData);
        }
      } else {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = '.dproj,.png,.svg';
        input.onchange = async (e: any) => {
          const file = e.target.files?.[0];
          if (!file) return;
          setLoading(true);
          const fileName = file.name.toLowerCase();

          if (fileName.endsWith('.png')) {
            const reader = new FileReader();
            reader.onload = async (event: any) => {
              try {
                const buf = event.target.result as ArrayBuffer;
                const extracted = (await import('../../../utils/imageMetadata')).extractPngMetadata(buf) as any;
                if (extracted) {
                  await importFromExtractedData(extracted, file.name);
                } else {
                  throw new Error(message(language, "useWelcome.noEmbeddedYADADataInPNGFile"));
                }
              } catch (err: any) {
                setError(err.message || err.toString());
                setLoading(false);
              }
            };
            reader.readAsArrayBuffer(file);
          } else if (fileName.endsWith('.svg')) {
            const reader = new FileReader();
            reader.onload = async (event: any) => {
              try {
                const text = event.target.result as string;
                const extracted = (await import('../../../utils/imageMetadata')).extractSvgMetadata(text) as any;
                if (extracted) {
                  await importFromExtractedData(extracted, file.name);
                } else {
                  throw new Error(message(language, "useWelcome.noEmbeddedYADADataInSVGFile"));
                }
              } catch (err: any) {
                setError(err.message || err.toString());
                setLoading(false);
              }
            };
            reader.readAsText(file);
          } else {
            const reader = new FileReader();
            reader.onload = async (event: any) => {
              try {
                const zipData = event.target.result as ArrayBuffer;
                await runImport(zipData);
              } catch (err: any) {
                setError(err.message || err.toString());
                setLoading(false);
              }
            };
            reader.readAsArrayBuffer(file);
          }
        };
        input.click();
        return;
      }
    } catch (err: any) {
      if (err.name !== 'AbortError') setError(folder.describe(err, err.message || err.toString()));
      setLoading(false);
    }
  };

  const runImport = async (zipData: ArrayBuffer | Uint8Array) => {
    try {
      const saveDiagramFn = async (path: string, diagramId: string, logicalJson: string, visualJson: string) => {
        await StorageService.save_diagram(path, diagramId, logicalJson, visualJson);
      };

      const resolveConflictsFn = (conflictsList: ImportConflict[]) => {
        return new Promise<Record<string, ConflictResolution>>((resolve, reject) => {
          setImportConflicts(conflictsList);
          setConflictResolver({ resolve, reject });
        });
      };

      const ws = await (await import('../../../utils/workspaceZip')).importWorkspace(
        zipData,
        createWorkspace,
        saveDiagramFn,
        resolveConflictsFn,
        language
      );

      await loadWorkspace(ws.path);
    } catch (err: any) {
      setError(err.message || err.toString());
    } finally {
      setLoading(false);
    }
  };

  const handleResolveConflicts = (resolutions: Record<string, ConflictResolution>) => {
    if (conflictResolver) {
      conflictResolver.resolve(resolutions);
      setImportConflicts([]);
      setConflictResolver(null);
    }
  };

  const handleCancelConflicts = () => {
    if (conflictResolver) {
      conflictResolver.reject(new Error(t.importCancelled));
      setImportConflicts([]);
      setConflictResolver(null);
    }
  };

  const confirmDelete = async () => {
    if (!workspaceToDelete) return;
    setLoading(true);
    try {
      await deleteWorkspace(workspaceToDelete.path);
      setWorkspaceToDelete(null);
    } catch (err: any) {
      setError(t.deletionFailed + err);
    } finally {
      setLoading(false);
    }
  };

  const handleRenameWorkspace = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!workspaceToRename || !renameName.trim()) return;
    setLoading(true);
    try {
      const updatedWs = {
        ...workspaceToRename,
        name: renameName.trim(),
        lastAccessed: new Date().toISOString()
      };
      await StorageService.save_workspace(JSON.stringify(updatedWs));
      await fetchRecentWorkspaces();
      setWorkspaceToRename(null);
      setRenameName('');
    } catch (err: any) {
      setError(t.renameFailed + err);
    } finally {
      setLoading(false);
    }
  };

  const create = async (workspaceName: string, workspaceDescription: string, quick?: 'blank' | 'example') => {
    if (creationPending.current) return;
    creationPending.current = true;
    setCreating(quick ?? null);
    setLoading(true);
    setError(null);
    const copy = experienceCopy[language];
    try {
      await folder.authorize();
      let next = workspaceName;
      let count = 2;
      const taken = new Set(useAppStore.getState().recentWorkspaces.map(ws => ws.name));
      for (;;) {
        while (quick && taken.has(next)) next = `${workspaceName} ${count++}`;
        try {
          await createWorkspace(next, workspaceDescription);
          break;
        } catch (error) {
          // The scan may be stale, or the workspace may have been renamed.
          if (!quick || !(error instanceof FolderError) || error.code !== 'exists') throw error;
          taken.add(next);
        }
      }
      if (quick === 'example' && !insertStarterDiagram(homeExample.diagram ?? undefined)) useAppStore.getState().openAlert({ title: message(language, "TopBar.error"), message: copy.exampleFailed });
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      console.error('Workspace creation failed:', err);
      setError(folder.describe(err, copy.createFailed));
      if (StorageService.getLocalFolder()) void folder.refresh();
      if (useAppStore.getState().currentWorkspace) useAppStore.getState().openAlert({ title: message(language, "TopBar.error"), message: copy.createFailed });
    } finally { creationPending.current = false; setCreating(null); setLoading(false); }
  };

  const handleCreate = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!name.trim()) { setError(t.workspaceNamePlaceholder); return; }
    await create(name.trim(),description.trim());
  };
  const handleQuickStart = async (example = false) => {
    const copy = experienceCopy[language];
    if (example && !homeExample.diagram) return;
    const base = example ? (homeExample.checkoutSelected ? copy.checkout : copy.exampleWorkspaceName) : copy.newWorkspaceName;
    await create(base, '', example ? 'example' : 'blank');
  };

  const handleLoadRecent = async (wsPath: string) => {
    setLoading(true);
    setError(null);
    try {
      await folder.authorize();
      await loadWorkspace(wsPath);
    } catch (err: any) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setError(folder.describe(err, `${t.workspaceLoadError} ${err}`));
      if (StorageService.getLocalFolder()) void folder.refresh();
    } finally {
      setLoading(false);
    }
  };

  const onGoogleSignIn = async () => {
    const { GoogleDriveService } = await import('../../../services/googleDriveAPI');
    await GoogleDriveService.signIn();
  };

  return {
    homeExample, recentWorkspaces,
    createWorkspace,
    loadWorkspace,
    deleteWorkspace,
    fetchRecentWorkspaces,
    language,
    theme,
    changeLanguage,
    changeTheme,
    googleUser,
    t,
    name,
    setName,
    description,
    setDescription,
    error,
    setError,
    loading,
    setLoading,
    showPrefModal,
    setShowPrefModal,
    showImportMenu,
    setShowImportMenu,
    activeTextModalAdapter,
    setActiveTextModalAdapter,
    setImportState,
    setViewMode,
    workspaceToDelete,
    setWorkspaceToDelete,
    workspaceToRename,
    setWorkspaceToRename,
    renameName,
    setRenameName,
    importConflicts,
    setImportConflicts,
    handleExport,
    handleImport,
    confirmDelete,
    handleRenameWorkspace,
    handleCreate,
    handleQuickStart,
    handleLoadRecent,
    onGoogleSignIn,
    folder,
    creating,
    handleGrantPermission,
    handleResolveConflicts,
    handleCancelConflicts,
  };
};

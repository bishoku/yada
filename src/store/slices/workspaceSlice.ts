import { applyTheme, isAppTheme } from '../../utils/themeUtils';
import { FolderError } from '../../services/storage/folderAccess';
import { workspaceCopy } from '../../i18n/workspaceCopy';
import { ensureSavedForNavigation, saveCurrentDiagram } from '../../services/saveCoordinator';
import { simulationClock } from '../simulationClock';
import { getPlatformCapabilities, assertCanCreateDiagram } from '../../services/platformCapabilities';
import { StateCreator } from 'zustand';
import { AppState, WorkspaceMeta } from '../../types';
import { Language, Theme } from '../../i18n/translations';
import { StorageService, isTauri } from '../../services/storage';
import { migratePortFormat } from '../../utils/portMigration';
import { migrateToSchemaV2 } from '../../utils/schemaMigration';
import { encryptCredential, decryptCredential } from '../../services/ai/cryptoVault';

let latestDiagramLoad = 0;

export interface WorkspaceSlice {
  currentWorkspace: WorkspaceMeta | null;
  recentWorkspaces: WorkspaceMeta[];
  diagrams: import('../../types').DiagramMeta[];
  activeDiagramId: string | null;
  openDiagramIds: string[];
  isDirty: boolean;
  isCreateDiagramModalOpen: boolean;
  language: Language;
  theme: Theme;
  maxSteps: number;
  llmPreferences: import('../../types').LlmPreferences;
  saveLlmPreferences: (prefs: import('../../types').LlmPreferences) => Promise<void>;
  leftSidebarOpen: boolean;
  rightSidebarOpen: boolean;
  isSaving: boolean;
  saveError: string | null;
  navigationPending: boolean;
  navigationError: string | null;
  isReadOnly: boolean;
  isEmbed: boolean;
  isFullscreen: boolean;


  toggleFullscreen: () => Promise<void>;
  exitFullscreen: () => Promise<void>;
  initFullscreenListener: () => () => void;

  setWorkspace: (ws: WorkspaceMeta | null) => Promise<boolean>;
  setDiagrams: (diagrams: import('../../types').DiagramMeta[]) => void;
  setActiveDiagramId: (id: string | null) => void;
  setOpenDiagramIds: (ids: string[]) => void;
  createDiagram: (name: string) => Promise<import('../../types').DiagramMeta>;
  renameDiagram: (id: string, name: string) => Promise<void>;
  deleteDiagram: (id: string) => Promise<void>;
  switchDiagram: (id: string) => Promise<void>;
  closeDiagram: (id: string) => Promise<void>;
  setDirty: (status: boolean) => void;
  setRecentWorkspaces: (workspaces: WorkspaceMeta[]) => void;
  setCreateDiagramModalOpen: (open: boolean) => void;
  createWorkspace: (name: string, description: string) => Promise<WorkspaceMeta>;
  loadWorkspace: (path: string) => Promise<WorkspaceMeta>;
  fetchRecentWorkspaces: (reportFailure?: boolean) => Promise<void>;
  saveWorkspaceDetails: (name: string, description: string) => Promise<void>;
  changeLanguage: (lang: Language) => Promise<void>;
  changeTheme: (theme: Theme) => Promise<void>;
  changeMaxSteps: (max: number) => Promise<void>;
  loadAppPreferences: () => Promise<void>;
  toggleLeftSidebar: () => void;
  toggleRightSidebar: () => void;
  openRightSidebar: () => void;
  viewMode: 'freeform' | 'sequence' | 'import-preview';
  toggleViewMode: () => void;
  setViewMode: (mode: 'freeform' | 'sequence' | 'import-preview') => void;
  importRawData: string | null;
  importAdapterId: string | null;
  setImportState: (adapterId: string | null, data: string | null) => void;

  setReadOnly: (isReadOnly: boolean) => void;
  loadSharedDiagram: (logicalData: import('../../types').LogicalDiagram, visualData: import('../../types').VisualDiagram) => void;
  loadImportPreview: (logicalData: import('../../types').LogicalDiagram, visualData: import('../../types').VisualDiagram) => void;
  cloneSharedToWorkspace: (name: string) => Promise<import('../../types').WorkspaceMeta>;
  saveSharedToWorkspace: (
    targetWorkspacePath: string | null,
    isNew: boolean,
    newWorkspaceName?: string,
    targetDiagramName?: string
  ) => Promise<import('../../types').WorkspaceMeta>;
  copyDiagramToWorkspace: (diagramId: string, targetWorkspacePath: string, newName?: string) => Promise<string>;
  moveDiagramToWorkspace: (diagramId: string, targetWorkspacePath: string, newName?: string) => Promise<string>;
  importPreviewToWorkspace: (targetWorkspacePath: string, diagramName: string) => Promise<string>;
  importPreviewToNewWorkspace: (workspaceName: string, diagramName: string) => Promise<{ ws: WorkspaceMeta; diagramId: string }>;
  manualSave: () => Promise<boolean>;
  deleteWorkspace: (path: string) => Promise<void>;
}

export const createWorkspaceSlice: StateCreator<AppState, [], [], WorkspaceSlice> = (set, get) => ({
  currentWorkspace: null,
  recentWorkspaces: [],
  diagrams: [],
  activeDiagramId: null,
  openDiagramIds: [],
  isDirty: false,
  isEmbed: false,
  isCreateDiagramModalOpen: false,
  language: 'en',
  theme: 'light',
  maxSteps: 30,
  llmPreferences: {
    provider: 'openrouter',
    apiUrl: 'https://openrouter.ai/api/v1',
    apiKey: '',
    model: 'anthropic/claude-3.5-sonnet',
    shortTermMemoryLimit: 20,
  },
  saveLlmPreferences: async (prefs) => {
    try {
      set({ llmPreferences: prefs });

      // Encrypt API keys for storage
      const encryptedApiKey = prefs.apiKey ? await encryptCredential(prefs.apiKey) : '';
      const encryptedProfiles = prefs.profiles
        ? await Promise.all(
            prefs.profiles.map(async (p) => ({
              ...p,
              apiKey: p.apiKey ? await encryptCredential(p.apiKey) : '',
            }))
          )
        : undefined;

      const encryptedPrefs = {
        ...prefs,
        apiKey: encryptedApiKey,
        profiles: encryptedProfiles,
      };

      const currentPrefStr = await StorageService.load_preferences();
      const prefObj = JSON.parse(currentPrefStr || '{}');
      prefObj.language = get().language;
      prefObj.theme = get().theme;
      prefObj.maxSteps = get().maxSteps;
      prefObj.llm = encryptedPrefs;
      await StorageService.save_preferences(JSON.stringify(prefObj));
    } catch (err) {
      console.error('Error saving LLM preferences:', err);
    }
  },


  leftSidebarOpen: true,
  rightSidebarOpen: false,
  isSaving: false,
  saveError: null,
  navigationPending: false,
  navigationError: null,
  isReadOnly: false,
  isFullscreen: false,

  setWorkspace: async (ws) => {
    if (get().isCollabActive && ws === null) {
      console.warn('[Workspace] Leaving workspace is disabled during active collaboration.');
      return false;
    }
    if (!await ensureSavedForNavigation()) return false;
    set({ currentWorkspace: ws, isReadOnly: false, navigationError: null });
    return true;
  },
  setDiagrams: (diagrams) => set({ diagrams }),
  setActiveDiagramId: (id) => set({ activeDiagramId: id }),
  setOpenDiagramIds: (ids) => set({ openDiagramIds: ids }),
  setCreateDiagramModalOpen: (open) => set({ isCreateDiagramModalOpen: open && getPlatformCapabilities().canCreateDiagram }),
  setDirty: (status) => set({ isDirty: status }),
  setRecentWorkspaces: (workspaces) => set({ recentWorkspaces: workspaces }),

  createDiagram: async (name: string) => {
    assertCanCreateDiagram();
    if (get().isCollabActive) {
      throw new Error('Diagram creation is disabled during active collaboration.');
    }
    const state = get();
    if (!state.currentWorkspace) throw new Error("No active workspace");

    const newId = `diagram_${Date.now()}`;
    const newDiagram: import('../../types').DiagramMeta = {
      id: newId,
      name,
      updatedAt: new Date().toISOString()
    };

    // Save new diagram
    const logicalJson = JSON.stringify({ schemaVersion: 2, nodes: [], edges: [], sequences: [] });
    const visualJson = JSON.stringify({ canvas: { zoom: 1, pan: { x: 0, y: 0 } }, layoutNodes: {}, layoutEdges: {}, timelines: {} });
    await StorageService.save_diagram(state.currentWorkspace.path, newId, logicalJson, visualJson);

    // Update index
    const updatedDiagrams = [...state.diagrams, newDiagram];
    await StorageService.save_text_file(`${state.currentWorkspace.path}/diagrams/index.json`, JSON.stringify({ diagrams: updatedDiagrams }));

    set({ diagrams: updatedDiagrams });
    return newDiagram;
  },

  renameDiagram: async (id: string, name: string) => {
    if (get().isCollabActive) {
      throw new Error('Diagram renaming is disabled during active collaboration.');
    }
    const state = get();
    if (!state.currentWorkspace) throw new Error("No active workspace");

    const updatedDiagrams = state.diagrams.map(d => d.id === id ? { ...d, name, updatedAt: new Date().toISOString() } : d);
    await StorageService.save_text_file(`${state.currentWorkspace.path}/diagrams/index.json`, JSON.stringify({ diagrams: updatedDiagrams }));

    set({ diagrams: updatedDiagrams });
  },

  deleteDiagram: async (id: string) => {
    if (get().isCollabActive) {
      throw new Error('Diagram deletion is disabled during active collaboration.');
    }
    const state = get();
    if (!state.currentWorkspace) throw new Error("No active workspace");

    const updatedDiagrams = state.diagrams.filter(d => d.id !== id);
    await StorageService.save_text_file(`${state.currentWorkspace.path}/diagrams/index.json`, JSON.stringify({ diagrams: updatedDiagrams }));

    set({ diagrams: updatedDiagrams });

    // If the active diagram is deleted, close it
    if (state.activeDiagramId === id) {
      const remainingIds = state.openDiagramIds.filter(did => did !== id);
      set({
        activeDiagramId: remainingIds.length > 0 ? remainingIds[0] : null,
        openDiagramIds: remainingIds
      });
      if (remainingIds.length > 0) {
        await get().switchDiagram(remainingIds[0]);
      } else {
        set({
          logicalData: { schemaVersion: 2, nodes: [], edges: [], sequences: [] },
          visualData: { canvas: { zoom: 1, pan: { x: 0, y: 0 } }, layoutNodes: {}, layoutEdges: {}, timelines: {} }
        });
      }
    } else {
      set({ openDiagramIds: state.openDiagramIds.filter(did => did !== id) });
    }
  },

  switchDiagram: async (id: string) => {
    const request = ++latestDiagramLoad;
    const state = get();
    if (state.isCollabActive && state.activeDiagramId !== id) {
      console.warn('[Workspace] Diagram switching is locked during live collaboration.');
      return;
    }
    if (!state.currentWorkspace || state.activeDiagramId === id) return;

    if (!await ensureSavedForNavigation()) return;

    const baseline = get();
    const ws = baseline.currentWorkspace;
    if (!ws || request !== latestDiagramLoad) return;
    try {
      const diagJson = await StorageService.load_diagram(ws.path, id);
      const current = get();
      if (request !== latestDiagramLoad || current.currentWorkspace?.path !== ws.path || current.activeDiagramId !== baseline.activeDiagramId) return;
      if (current.logicalData !== baseline.logicalData || current.visualData !== baseline.visualData) {
        set({ saveError: 'CHANGES_NOT_SAVED' });
        return;
      }
      const diag = JSON.parse(diagJson);

      let logicalData: import('../../types').LogicalDiagram = { schemaVersion: 2, nodes: [], edges: [], sequences: [] };
      let visualData: import('../../types').VisualDiagram = { canvas: { zoom: 1, pan: { x: 0, y: 0 } }, layoutNodes: {}, layoutEdges: {}, timelines: {} };

      if (diag.logicalData && Array.isArray(diag.logicalData.nodes) && Array.isArray(diag.logicalData.edges)) {
        logicalData = {
          ...diag.logicalData,
          schemaVersion: diag.logicalData.schemaVersion ?? 1,
          nodes: diag.logicalData.nodes,
          edges: diag.logicalData.edges,
          sequences: Array.isArray(diag.logicalData.sequences) ? diag.logicalData.sequences : []
        };
      } else if (diag.logical) {
        logicalData = {
          ...diag.logical,
          schemaVersion: diag.logical.schemaVersion ?? diag.schemaVersion ?? 1,
          nodes: diag.logical.nodes || [],
          edges: diag.logical.edges || [],
          sequences: diag.logical.sequences || []
        };
      }
      if (diag.visualData) {
        visualData = { layoutEdges: {}, ...diag.visualData };
      } else if (diag.visual) {
         visualData = {
          canvas: {
            ...diag.visual.canvas,
            zoom: diag.visual.canvas?.zoom ?? 1,
            pan: {
              x: diag.visual.canvas?.pan?.x ?? 0,
              y: diag.visual.canvas?.pan?.y ?? 0
            }
          },
          layoutNodes: diag.visual.layoutNodes || {},
          layoutEdges: diag.visual.layoutEdges || {},
          timelines: diag.visual.timelines || {},
          annotations: diag.visual.annotations || {}
        };
      }

      const migratedPort = migratePortFormat(logicalData, visualData);
      const migrated = migrateToSchemaV2(migratedPort.logicalData, migratedPort.visualData);

      const openIds = new Set(state.openDiagramIds);
      openIds.add(id);

      simulationClock.reset();
      set({
        activeDiagramId: id,
        openDiagramIds: Array.from(openIds),
        logicalData: migrated.logicalData,
        visualData: migrated.visualData,
        isDirty: false,
        pastStates: [],
        futureStates: [],
        rightSidebarOpen: false,
        timelineOpen: false,
        isPlaying: false,
        currentTime: 0,
        activeSequenceIds: [],
        selectedSequenceId: null,
      });
    } catch (err) {
      console.error('Error switching diagram:', err);
    }
  },

  closeDiagram: async (id: string) => {
    if (get().isCollabActive) {
      console.warn('[Workspace] Diagram closing is locked during live collaboration.');
      return;
    }
    const state = get();
    const remainingIds = state.openDiagramIds.filter(did => did !== id);
    if (state.activeDiagramId === id) {
      if (!await ensureSavedForNavigation()) return;
      if (remainingIds.length > 0) {
        await get().switchDiagram(remainingIds[remainingIds.length - 1]);
        if (get().activeDiagramId === id) return;
        set({ openDiagramIds: remainingIds }); // switchDiagram will set activeDiagramId
      } else {
        set({
          activeDiagramId: null,
          openDiagramIds: [],
          logicalData: { schemaVersion: 2, nodes: [], edges: [], sequences: [] },
          visualData: { canvas: { zoom: 1, pan: { x: 0, y: 0 } }, layoutNodes: {}, layoutEdges: {}, timelines: {} },
          rightSidebarOpen: false,
          timelineOpen: false,
        });
      }
    } else {
      set({ openDiagramIds: remainingIds });
    }
  },


  createWorkspace: async (name: string, description: string) => {
    if (get().isCollabActive) {
      throw new Error('Workspace creation is disabled during active collaboration.');
    }
    if (!await ensureSavedForNavigation()) throw new Error('CHANGES_NOT_SAVED');
    try {
      const resJson = await StorageService.create_workspace(name, description);
      const ws: WorkspaceMeta = JSON.parse(resJson);

      const logicalJson = JSON.stringify({ schemaVersion: 2, nodes: [], edges: [], sequences: [] });
      const visualJson = JSON.stringify({ canvas: { zoom: 1, pan: { x: 0, y: 0 } }, layoutNodes: {}, layoutEdges: {}, timelines: {} });

      // Create default diagram and diagrams directory
      await StorageService.save_diagram(ws.path, 'default', logicalJson, visualJson);

      const defaultDiagram = { id: 'default', name: workspaceCopy[get().language].newDiagram, updatedAt: new Date().toISOString() };
      try {
        await StorageService.save_text_file(`${ws.path}/diagrams/index.json`, JSON.stringify({ diagrams: [defaultDiagram] }));
      } catch (e) {
        if (StorageService.getLocalFolder()) throw e;
      }

      set({
        currentWorkspace: ws,
        diagrams: [defaultDiagram],
        activeDiagramId: 'default',
        openDiagramIds: ['default'],
        logicalData: { schemaVersion: 2, nodes: [], edges: [], sequences: [] },
        visualData: { canvas: { zoom: 1, pan: { x: 0, y: 0 } }, layoutNodes: {}, layoutEdges: {}, timelines: {} },
        isReadOnly: false,
        isDirty: false,
        isPlaying: false,
        currentTime: 0,
        activeSequenceIds: [],
        pastStates: [],
        futureStates: [],
        selectedSequenceId: null,
        rightSidebarOpen: false,
        timelineOpen: false
      });
      if (StorageService.getLocalFolder()) {
        // A slow directory listing must not delay insertion of the starter diagram.
        void get().fetchRecentWorkspaces();
        void get().loadLibrary();
      } else {
        await get().fetchRecentWorkspaces();
        await get().loadLibrary();
      }
      return ws;
    } catch (err) {
      if (!(err instanceof FolderError && err.code === 'exists')) console.error('Error creating workspace:', err);
      throw err;
    }
  },
  loadWorkspace: async (path: string) => {
    if (get().isCollabActive) {
      console.warn('[Workspace] Workspace switching is locked during active collaboration.');
      return get().currentWorkspace!;
    }
    if (!await ensureSavedForNavigation()) throw new Error('CHANGES_NOT_SAVED');
    try {
      const resJson = await StorageService.load_workspace(path);
      const ws: WorkspaceMeta = JSON.parse(resJson);

      let diagrams: import('../../types').DiagramMeta[] = [];
      try {
        const indexStr = await StorageService.read_text_file(`${path}/diagrams/index.json`);
        diagrams = JSON.parse(indexStr).diagrams || [];
      } catch (e) {
        // Only a missing index signals a legacy folder. Never replace an
        // existing index on a timeout, permission failure or invalid JSON.
        if (StorageService.getLocalFolder() && !(e instanceof DOMException && e.name === 'NotFoundError')) throw e;
        // Fallback for old workspaces
        diagrams = [{ id: 'default', name: 'Default Diagram', updatedAt: ws.createdAt || new Date().toISOString() }];
        try {
           await StorageService.save_text_file(`${path}/diagrams/index.json`, JSON.stringify({ diagrams }));
        } catch (_) {}
      }

      set({
        currentWorkspace: ws,
        diagrams,
        activeDiagramId: null,
        openDiagramIds: [],
        logicalData: { schemaVersion: 2, nodes: [], edges: [], sequences: [] },
        visualData: { canvas: { zoom: 1, pan: { x: 0, y: 0 } }, layoutNodes: {}, layoutEdges: {}, timelines: {} },
        isReadOnly: false,
        isDirty: false,
        isPlaying: false,
        currentTime: 0,
        activeSequenceIds: [],
        selectedSequenceId: null,
        rightSidebarOpen: false,
        timelineOpen: false
      });
      await get().fetchRecentWorkspaces();
      await get().loadLibrary();
      return ws;
    } catch (err) {
      console.error('Error loading workspace:', err);
      throw err;
    }
  },
  fetchRecentWorkspaces: async (reportFailure = false) => {
    const folder = StorageService.getLocalFolder();
    try {
      const resJson = await StorageService.get_recent_workspaces();
      const list: WorkspaceMeta[] = JSON.parse(resJson);
      if (folder === StorageService.getLocalFolder()) set({ recentWorkspaces: list });
    } catch (err) {
      if (reportFailure) throw err;
      console.error('Error fetching recent workspaces:', err);
    }
  },

  saveWorkspaceDetails: async (name: string, description: string) => {
    const ws = get().currentWorkspace;
    if (!ws) return;
    const updatedWs = { ...ws, name, description, lastAccessed: new Date().toISOString() };
    set({ currentWorkspace: updatedWs, isDirty: true });
  },

  changeLanguage: async (lang: Language) => {

    try {
      set({ language: lang });
      const currentPrefStr = await StorageService.load_preferences();
      const prefObj = JSON.parse(currentPrefStr || '{}');
      prefObj.language = lang;
      prefObj.theme = get().theme;
      prefObj.maxSteps = get().maxSteps;
      prefObj.llm = get().llmPreferences;
      await StorageService.save_preferences(JSON.stringify(prefObj));
    } catch (err) {
      console.error('Error saving language preference:', err);
    }
  },

  changeTheme: async (theme: Theme) => {
    try {
      set({ theme });
      applyTheme(theme);
      const currentPrefStr = await StorageService.load_preferences();
      const prefObj = JSON.parse(currentPrefStr || '{}');
      prefObj.language = get().language;
      prefObj.theme = theme;
      prefObj.maxSteps = get().maxSteps;
      prefObj.llm = get().llmPreferences;
      await StorageService.save_preferences(JSON.stringify(prefObj));
    } catch (err) {
      console.error('Error saving theme preference:', err);
    }
  },

  changeMaxSteps: async (max: number) => {
    try {
      set({ maxSteps: max });
      const currentPrefStr = await StorageService.load_preferences();
      const prefObj = JSON.parse(currentPrefStr || '{}');
      prefObj.language = get().language;
      prefObj.theme = get().theme;
      prefObj.maxSteps = max;
      prefObj.llm = get().llmPreferences;
      await StorageService.save_preferences(JSON.stringify(prefObj));
    } catch (err) {
      console.error('Error saving maxSteps preference:', err);
    }
  },

  loadAppPreferences: async () => {
    try {
      const resJson = await StorageService.load_preferences();
      const prefObj = JSON.parse(resJson);

      let finalLang: Language = 'en';
      if (prefObj.language === 'system') {
        const sysLang = navigator.language || 'en';
        finalLang = sysLang.toLowerCase().startsWith('tr') ? 'tr' : 'en';
      } else if (prefObj.language === 'tr' || prefObj.language === 'en') {
        finalLang = prefObj.language;
      }

      let finalTheme: Theme = isAppTheme(prefObj.theme)
        ? prefObj.theme
        : 'light';

      const urlParams = new URLSearchParams(window.location.search);
      const paramTheme = urlParams.get('theme');
      const paramLang = urlParams.get('lang');

      const isEmbedOrModal =
        urlParams.get('mode') === 'modal' ||
        urlParams.get('integration') === 'iframe' ||
        urlParams.get('embed_editor') === 'true' ||
        urlParams.get('embed') === 'true' ||
        urlParams.get('embed') === '1' ||
        window.location.href.includes('mode=modal') ||
        window.location.href.includes('embed=true');

      if (isAppTheme(paramTheme)) {
        finalTheme = paramTheme;
      } else if (isEmbedOrModal && !paramTheme) {
        finalTheme = 'light';
      }

      if (paramLang && (paramLang === 'tr' || paramLang === 'en')) {
        finalLang = paramLang as Language;
      }
      const finalMaxSteps: number = typeof prefObj.maxSteps === 'number' ? prefObj.maxSteps : 30;
      const rawLlmPrefs = prefObj.llm || {
        provider: 'openrouter',
        apiUrl: 'https://openrouter.ai/api/v1',
        apiKey: '',
        model: 'anthropic/claude-3.5-sonnet',
        shortTermMemoryLimit: 20,
      };

      // Decrypt API keys for in-memory use
      const decryptedApiKey = rawLlmPrefs.apiKey ? await decryptCredential(rawLlmPrefs.apiKey) : '';
      const decryptedProfiles = rawLlmPrefs.profiles
        ? await Promise.all(
            rawLlmPrefs.profiles.map(async (p: any) => ({
              ...p,
              apiKey: p.apiKey ? await decryptCredential(p.apiKey) : '',
            }))
          )
        : undefined;

      const llmPrefs = {
        ...rawLlmPrefs,
        apiKey: decryptedApiKey,
        profiles: decryptedProfiles,
      };

      set({
        language: finalLang,
        theme: finalTheme,
        maxSteps: finalMaxSteps,
        llmPreferences: llmPrefs,
        ...(isEmbedOrModal ? { timelineOpen: false } : {}),
      });

      applyTheme(finalTheme);

      await get().loadLibrary();
    } catch (err) {
      console.error('Error loading app preferences:', err);
      const sysLang = navigator.language || 'en';
      const finalLang: Language = sysLang.toLowerCase().startsWith('tr') ? 'tr' : 'en';
      set({ language: finalLang, theme: 'light', maxSteps: 30 });
      applyTheme('light');

      try {
        await get().loadLibrary();
      } catch (_) {}
    }
  },

  toggleLeftSidebar: () => set((state) => ({ leftSidebarOpen: !state.leftSidebarOpen })),
  toggleRightSidebar: () => set((state) => ({ rightSidebarOpen: !state.rightSidebarOpen })),
  openRightSidebar: () => set({ rightSidebarOpen: true }),

  initFullscreenListener: () => {
    let disposed = false;
    let unlisten: (() => void) | undefined;
    if (isTauri()) {
      import('@tauri-apps/api/window').then(async ({ getCurrentWindow }) => {
        if (disposed) return;
        const appWindow = getCurrentWindow();
        const sync = async () => {try {const value=await appWindow.isFullscreen();if(!disposed)set({isFullscreen:value});}catch{}};
        await sync();
        if (disposed) return;
        const cleanup=await appWindow.onResized(sync);
        if (disposed) cleanup(); else unlisten=cleanup;
      }).catch(()=>{});
    } else {
      const handleFsChange=()=>set({isFullscreen:!!document.fullscreenElement});
      document.addEventListener('fullscreenchange',handleFsChange);
      unlisten=()=>document.removeEventListener('fullscreenchange',handleFsChange);
    }
    return ()=>{disposed=true;unlisten?.();};
  },

  toggleFullscreen: async () => {
    const nextFs = !get().isFullscreen;
    set({ isFullscreen: nextFs });

    if (isTauri()) {
      try {
        const appWindow = (await import('@tauri-apps/api/window')).getCurrentWindow();
        await appWindow.setFullscreen(nextFs);
      } catch (err) {
        console.warn('Error toggling Tauri window fullscreen:', err);
      }
    } else {
      try {
        if (nextFs) {
          if (!document.fullscreenElement) {
            await document.documentElement.requestFullscreen();
          }
        } else {
          if (document.fullscreenElement && document.exitFullscreen) {
            await document.exitFullscreen();
          }
        }
      } catch (err) {
        console.warn('Error toggling browser fullscreen:', err);
      }
    }
  },

  exitFullscreen: async () => {
    set({ isFullscreen: false });

    if (isTauri()) {
      try {
        const appWindow = (await import('@tauri-apps/api/window')).getCurrentWindow();
        await appWindow.setFullscreen(false);
      } catch (err) {
        console.warn('Error exiting Tauri window fullscreen:', err);
      }
    } else {
      try {
        if (document.fullscreenElement && document.exitFullscreen) {
          await document.exitFullscreen();
        }
      } catch (err) {
        console.warn('Error exiting browser fullscreen:', err);
      }
    }
  },
  viewMode: 'freeform' as const,
  toggleViewMode: () => set((state) => ({
    viewMode: state.viewMode === 'freeform' ? 'sequence' as const : 'freeform' as const
  })),
  setViewMode: (mode) => set({ viewMode: mode }),
  importRawData: null,
  importAdapterId: null,
  setImportState: (adapterId, data) => set({ importAdapterId: adapterId, importRawData: data }),

  setReadOnly: (isReadOnly: boolean) => set({ isReadOnly }),

  loadSharedDiagram: (logicalData: import('../../types').LogicalDiagram, visualData: import('../../types').VisualDiagram, title?: string, isEmbed: boolean = false) => {
    // Shared diagrams are loaded without a workspace context, in read-only mode
    set({
      currentWorkspace: {
        id: 'shared-diagram',
        name: title || 'Shared Diagram',
        path: 'memory://shared',
        description: 'A read-only shared diagram',
        createdAt: new Date().toISOString(),
        lastAccessed: new Date().toISOString()
      },
      logicalData,
      visualData,
      isReadOnly: true,
      isEmbed,
      isDirty: false,
      leftSidebarOpen: false, // hide toolbox
      rightSidebarOpen: false, // hide properties by default
      activeNodeProperties: null,
      activeEdgeProperties: null,
      pastStates: [],
      futureStates: []
    });
  },

  loadImportPreview: (logicalData: import('../../types').LogicalDiagram, visualData: import('../../types').VisualDiagram) => {
    set({
      currentWorkspace: {
        id: 'import-preview',
        name: 'Import Preview',
        path: 'memory://preview',
        description: 'Temporary diagram preview',
        createdAt: new Date().toISOString(),
        lastAccessed: new Date().toISOString()
      },
      logicalData,
      visualData,
      isReadOnly: false, // Allow playback/simulation in preview
      isDirty: false,
      isPlaying: false,
      currentTime: 0,
      activeSequenceIds: [],
      selectedSequenceId: null,
      leftSidebarOpen: true, // Show filter sidebar
      rightSidebarOpen: false,
      activeNodeProperties: null,
      activeEdgeProperties: null,
      pastStates: [],
      futureStates: []
    });
  },


  cloneSharedToWorkspace: async (name: string) => {
    assertCanCreateDiagram();
    return get().saveSharedToWorkspace(null, true, name, 'Default Diagram');
  },

  saveSharedToWorkspace: async (
    targetWorkspacePath: string | null,
    isNew: boolean,
    newWorkspaceName?: string,
    targetDiagramName?: string
  ) => {
    assertCanCreateDiagram();
    try {
      const state = get();
      const diagName = targetDiagramName || state.currentWorkspace?.name || 'Shared Diagram';

      let ws: WorkspaceMeta;
      let targetPath: string;

      if (isNew && newWorkspaceName) {
        // 1. Create a new workspace metadata record
        const resJson = await StorageService.create_workspace(newWorkspaceName, state.currentWorkspace?.description || '');
        ws = JSON.parse(resJson);
        targetPath = ws.path;
      } else if (targetWorkspacePath) {
        targetPath = targetWorkspacePath;
        const resJson = await StorageService.load_workspace(targetPath);
        ws = JSON.parse(resJson);
      } else {
        throw new Error('No target workspace specified');
      }

      // 2. Determine diagram ID and save diagram files
      const diagramId = isNew ? 'default' : `diag_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
      const logicalJson = JSON.stringify(state.logicalData);
      const visualJson = JSON.stringify(state.visualData);
      await StorageService.save_diagram(targetPath, diagramId, logicalJson, visualJson);

      // 3. Read and update diagrams index.json in target workspace
      let existingDiagrams: import('../../types').DiagramMeta[] = [];
      try {
        const indexStr = await StorageService.read_text_file(`${targetPath}/diagrams/index.json`);
        existingDiagrams = JSON.parse(indexStr).diagrams || [];
      } catch (e) {
        if (!isNew) {
          existingDiagrams = [{ id: 'default', name: 'Default Diagram', updatedAt: ws.createdAt || new Date().toISOString() }];
        }
      }

      const newDiagMeta = { id: diagramId, name: diagName, updatedAt: new Date().toISOString() };
      const updatedDiagrams = [...existingDiagrams.filter(d => d.id !== diagramId), newDiagMeta];
      await StorageService.save_text_file(`${targetPath}/diagrams/index.json`, JSON.stringify({ diagrams: updatedDiagrams }));

      // 4. Load target workspace & switch active diagram
      await get().loadWorkspace(targetPath);
      await get().switchDiagram(diagramId);

      // 5. Exit read-only mode & refresh state
      set({
        isReadOnly: false,
        isDirty: false,
        leftSidebarOpen: true,
        rightSidebarOpen: false,
      });

      await get().fetchRecentWorkspaces();
      await get().loadLibrary();

      return ws;
    } catch (err) {
      console.error('Error saving shared diagram to workspace:', err);
      throw err;
    }
  },

  manualSave: () => saveCurrentDiagram(),
  deleteWorkspace: async (path: string) => {
    if (get().isCollabActive) {
      throw new Error('Workspace deletion is disabled during active collaboration.');
    }
    try {
      await StorageService.delete_workspace(path);
      await get().fetchRecentWorkspaces();
      if (get().currentWorkspace?.path === path) {
        set({
          currentWorkspace: null,
          diagrams: [],
          activeDiagramId: null,
          openDiagramIds: []
        });
      }
    } catch (err) {
      console.error('Error deleting workspace:', err);
      throw err;
    }
  },

  copyDiagramToWorkspace: async (diagramId: string, targetWorkspacePath: string, newName?: string) => {
    assertCanCreateDiagram();
    const state = get();
    if (!state.currentWorkspace) throw new Error("No active workspace");
    const sourceWorkspacePath = state.currentWorkspace.path;

    let logicalData: any;
    let visualData: any;

    if (state.activeDiagramId === diagramId) {
      logicalData = state.logicalData;
      visualData = state.visualData;
    } else {
      const diagJson = await StorageService.load_diagram(sourceWorkspacePath, diagramId);
      const diag = JSON.parse(diagJson);
      if (diag.logicalData) {
        logicalData = diag.logicalData;
        visualData = diag.visualData;
      } else if (diag.logical) {
        logicalData = diag.logical;
        visualData = diag.visual;
      } else {
        logicalData = diag;
        visualData = {};
      }
    }

    const sourceDiagMeta = state.diagrams.find(d => d.id === diagramId);
    const baseName = newName || sourceDiagMeta?.name || "Copied Diagram";

    let targetDiagrams: import('../../types').DiagramMeta[] = [];
    try {
      const targetIndexStr = await StorageService.read_text_file(`${targetWorkspacePath}/diagrams/index.json`);
      targetDiagrams = JSON.parse(targetIndexStr).diagrams || [];
    } catch (e) {
      // Fallback
    }

    let finalName = baseName;
    let counter = 1;
    const existingNames = new Set(targetDiagrams.map(d => d.name));
    while (existingNames.has(finalName)) {
      finalName = `${baseName} (copy ${counter})`;
      counter++;
    }

    const newId = `diagram_${Date.now()}`;
    const newDiagramMeta: import('../../types').DiagramMeta = {
      id: newId,
      name: finalName,
      updatedAt: new Date().toISOString()
    };

    await StorageService.save_diagram(
      targetWorkspacePath,
      newId,
      JSON.stringify(logicalData),
      JSON.stringify(visualData)
    );

    targetDiagrams.push(newDiagramMeta);
    await StorageService.save_text_file(
      `${targetWorkspacePath}/diagrams/index.json`,
      JSON.stringify({ diagrams: targetDiagrams })
    );

    if (state.currentWorkspace.path === targetWorkspacePath) {
      set({ diagrams: targetDiagrams });
    }
    return newId;
  },

  moveDiagramToWorkspace: async (diagramId: string, targetWorkspacePath: string, newName?: string) => {
    const state = get();
    if (!state.currentWorkspace) throw new Error("No active workspace");
    const sourceWorkspacePath = state.currentWorkspace.path;

    const newId = await get().copyDiagramToWorkspace(diagramId, targetWorkspacePath, newName);

    if (state.currentWorkspace.path === sourceWorkspacePath) {
      await get().deleteDiagram(diagramId);
    } else {
      try {
        const sourceIndexStr = await StorageService.read_text_file(`${sourceWorkspacePath}/diagrams/index.json`);
        const sourceDiagrams = JSON.parse(sourceIndexStr).diagrams || [];
        const updatedSourceDiagrams = sourceDiagrams.filter((d: any) => d.id !== diagramId);
        await StorageService.save_text_file(`${sourceWorkspacePath}/diagrams/index.json`, JSON.stringify({ diagrams: updatedSourceDiagrams }));
      } catch (e) {
        console.error("Failed to clean up source workspace diagrams index:", e);
      }
    }
    return newId;
  },

  importPreviewToWorkspace: async (targetWorkspacePath: string, diagramName: string) => {
    assertCanCreateDiagram();
    const state = get();
    const logicalJson = JSON.stringify(state.logicalData);
    const visualJson = JSON.stringify(state.visualData);

    let targetDiagrams: import('../../types').DiagramMeta[] = [];
    try {
      const targetIndexStr = await StorageService.read_text_file(`${targetWorkspacePath}/diagrams/index.json`);
      targetDiagrams = JSON.parse(targetIndexStr).diagrams || [];
    } catch (e) {
      // Fallback
    }

    const baseName = diagramName || "Imported Diagram";
    let finalName = baseName;
    let counter = 1;
    const existingNames = new Set(targetDiagrams.map(d => d.name));
    while (existingNames.has(finalName)) {
      finalName = `${baseName} (copy ${counter})`;
      counter++;
    }

    const newId = `diagram_${Date.now()}`;
    const newDiagramMeta: import('../../types').DiagramMeta = {
      id: newId,
      name: finalName,
      updatedAt: new Date().toISOString()
    };

    await StorageService.save_diagram(targetWorkspacePath, newId, logicalJson, visualJson);

    targetDiagrams.push(newDiagramMeta);
    await StorageService.save_text_file(
      `${targetWorkspacePath}/diagrams/index.json`,
      JSON.stringify({ diagrams: targetDiagrams })
    );

    return newId;
  },

  importPreviewToNewWorkspace: async (workspaceName: string, diagramName: string) => {
    assertCanCreateDiagram();
    const state = get();
    const resJson = await StorageService.create_workspace(workspaceName, state.currentWorkspace?.description || '');
    const ws: WorkspaceMeta = JSON.parse(resJson);

    const logicalJson = JSON.stringify(state.logicalData);
    const visualJson = JSON.stringify(state.visualData);

    const diagramId = 'default';
    await StorageService.save_diagram(ws.path, diagramId, logicalJson, visualJson);

    const defaultDiagram = { id: diagramId, name: diagramName || 'Default Diagram', updatedAt: new Date().toISOString() };
    await StorageService.save_text_file(`${ws.path}/diagrams/index.json`, JSON.stringify({ diagrams: [defaultDiagram] }));

    await get().fetchRecentWorkspaces();
    return { ws, diagramId };
  }
});

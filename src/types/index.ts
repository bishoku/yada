import type { MermaidSequenceMetadata } from './mermaid';
import { Language, Theme } from '../i18n/translations';
import { ParticleType } from '../config/particles';
export type { ParticleType };


// --- GOOGLE SYNC ---
export interface GoogleUser {
  email: string;
  name: string;
  avatar: string;
  accessToken: string;
  expiresAt: number;
}

// --- LLM & AI CHAT ---
export type LlmProviderType = 'openrouter' | 'openai' | 'gemini' | 'anthropic' | 'ollama' | 'custom';

export interface LlmProfile {
  contextWindow?: number;
  toolCalling?: boolean;
  streaming?: boolean;
  id: string;
  name: string;
  provider: LlmProviderType;
  apiUrl: string;
  apiKey: string;
  model: string;
}

export interface LlmPreferences {
  activeProfileId?: string;
  profiles?: LlmProfile[];
  provider: LlmProviderType;
  apiUrl: string;
  apiKey: string;
  model: string;
  shortTermMemoryLimit?: number;
}

export interface ChatSource {
  kind?: 'node' | 'edge' | 'step' | 'note';
  diagramId: string;
  diagramName: string;
  id?: string;
  name?: string;
  details?: string;
}

export interface ChatMessage {
  sources?: ChatSource[];
  coverage?: string;
  id: string;
  sender: 'user' | 'assistant' | 'system';
  text: string;
  timestamp: string;
}

export interface ChatMemory {
  diagramSummary: string;
  shortTermMessages: ChatMessage[];
}

// --- PORT / HANDLE SYSTEM ---
export type PortSide = 'top' | 'right' | 'bottom' | 'left';

export interface HandleConfig {
  id: string;       // Unique handle ID, e.g. 'top:50', 'right:33'
  side: PortSide;   // Which edge of the node
  offset: number;   // Percentage position along the edge (0-100)
  originalId?: string; // Tracks the original ID when loaded to allow stable keying/dragging
}

// --- LOGICAL DATA (Semantic/Topology Layer — AI Readable & Portable) ---
// This layer answers: "What components exist and how do they communicate?"
// It contains ZERO visual, coordinate, or animation data.
export interface LogicalNode {
  id: string;            // E.g., 'node-client-1'
  type: string;          // E.g., 'client', 'gateway', 'server', 'database', 'cache', 'queue', 'section'
  name: string;          // User-defined name
  parentId?: string;     // Section parent reference (for grouped nodes)
  properties?: Record<string, unknown>; // Extensible metadata: technology stack, capacity, etc.
}

export interface LogicalEdge {
  id: string;              // E.g., 'edge-1'
  sourceId: string;        // Source Node ID (formerly: from)
  targetId: string;        // Target Node ID (formerly: to)
  isAsync: boolean;        // true = event/fire-and-forget; false = sync
  protocol?: string;
  description?: string;
  properties?: Record<string, unknown>; // Extensible metadata: timeout, payload schema, etc.
}

export interface SequenceStep {
  id: string;              // E.g., 'seq-1'
  stepNumber: number;      // Step execution order group (1, 2, 3...)
  edgeId: string;          // Foreign Key → LogicalEdge.id
  isAsync: boolean;        // True = fire and forget, don't block subsequent stepNumbers
  isRoundTrip?: boolean;   // True = round-trip A→B→A for sync responses (request+response)
}

export interface LogicalDiagram {
  sequenceDiagram?: MermaidSequenceMetadata;
  schemaVersion: number;   // Schema version for future-proof migrations (current: 2)
  nodes: LogicalNode[];
  edges: LogicalEdge[];
  sequences: SequenceStep[];
}

// --- VISUAL DATA (Presentation & Layout Layer — Canvas-specific) ---
// This layer answers: "How is the logical model drawn and animated on the canvas?"
export type NodeDisplayMode = 'default' | 'card' | 'icon-only';
export type NodeAppearance = Required<Pick<VisualNode, 'displayMode' | 'theme' | 'rotation' | 'customStyles'>>;

export interface VisualNode {
  id: string;              // Matches LogicalNode.id
  x: number;
  y: number;
  width?: number;
  height?: number;
  handles?: HandleConfig[]; // Custom connection points (moved from LogicalNode)
  theme?: string;           // Optional color palette
  zIndex?: number;          // Render order (sections use -1 to appear behind children)
  displayMode?: NodeDisplayMode;
  rotation?: number;
  customStyles?: {
    customType?: string;
    backgroundColor?: string;
    bgOpacity?: number;
    borderColor?: string;
    borderStyle?: 'solid' | 'dashed' | 'dotted';
    borderRadius?: number;
    borderOnly?: boolean;
    iconColor?: string;
    productIcon?: string;
    productIconColored?: boolean;
    productIconWordmark?: boolean;
    iconLabelPosition?: 'none' | 'top' | 'bottom' | 'left' | 'right';
    sectionTitleMode?: 'inline' | 'header' | 'none';
    sectionTitleEdge?: 'top' | 'right' | 'bottom' | 'left';
    sectionTitleAlign?: 'left' | 'center' | 'right';
    headerBgImage?: string;
    headerBgColor?: string;
  };
  freeformContent?: FreeFormContent;
}

export type EdgeConnectionType = 'bezier' | 'smoothstep' | 'step' | 'straight';
export type EdgeLineStyle = 'solid' | 'dashed' | 'dotted' | 'longDash' | 'dashDot';
export type EdgeArrowType = 'none' | 'triangle' | 'open' | 'diamond' | 'circle';
export type EdgeGlowIntensity = 'none' | 'subtle' | 'strong' | 'neon';

// NEW: Visual edge layer (moved from LogicalEdge)
export interface VisualEdge {
  id: string;              // Matches LogicalEdge.id
  sourceHandle?: string;   // Port ID for source (formerly: fromPort)
  targetHandle?: string;   // Port ID for target (formerly: toPort)
  particleType?: ParticleType;
  showArrow?: boolean;
  color?: string;          // Custom hex color for the edge line and arrowhead
  connectionType?: EdgeConnectionType;
  strokeWidth?: number;
  lineStyle?: EdgeLineStyle;
  arrowStart?: EdgeArrowType;
  arrowEnd?: EdgeArrowType;
  gradientColor?: string;
  labelPosition?: number;  // 0-100 percentage offset along path
  glowIntensity?: EdgeGlowIntensity;
  waypoints?: Array<{ x: number, y: number }>;
}

export interface TimelineTiming {
  /** For imported parallel spans, delay is relative to the diagram origin. */
  absoluteDelay?: boolean;
  measured?: { start: number; duration: number; traceEnd: number };
  sequenceId: string;      // Foreign Key → SequenceStep.id
  duration: number;        // Transition duration in milliseconds
  delay: number;           // Transition start delay in milliseconds
  animationMode?: 'normal' | 'roundTrip' | 'repeat';  // Visual animation mode for simulation
  repeatParticleCount?: number;  // How many particles in repeat mode
  internalProcess?: {
    text: string;          // Text to show in tooltip bubble
    duration: number;      // Tooltip display duration in milliseconds
  };
}

// --- STICKY NOTE (Visual Annotation Layer) ---
export interface StickyNoteStyle {
  backgroundColor: string;    // Not arka plan rengi
  borderColor: string;        // Kenarlık rengi
  headerColor?: string;       // Header arka plan rengi
  textColor: string;          // Yazı rengi
  fontFamily: string;         // 'Inter', 'Roboto Mono', vb.
  fontSize: number;           // px
  borderRadius: number;       // px
  opacity: number;            // 0-1
  shadow?: boolean;           // Gölge efekti
}

export interface StickyNote {
  id: string;                 // 'note-{timestamp}'
  header: string;             // Header başlığı
  body: string;               // Body içeriği (markdown veya plain text)
  style: StickyNoteStyle;     // Stil yapılandırması
  // Timeline visibility
  startTime: number;          // Görünür olduğu başlangıç zamanı (ms)
  endTime: number;            // Görünür olduğu bitiş zamanı (ms)
  alwaysVisible?: boolean;    // True ise timeline'dan bağımsız her zaman görünür
}

export type CanvasRenderStyle = 'clean' | 'sketchy';

// --- FREEHAND / ANNOTATION LAYER ---
export type DrawingToolType = 
  | 'select' 
  | 'rectangle' 
  | 'ellipse' 
  | 'diamond' 
  | 'line' 
  | 'arrow' 
  | 'pen' 
  | 'highlighter' 
  | 'text' 
  | 'eraser';

export interface FreehandPoint {
  x: number;
  y: number;
  pressure?: number;
}

export interface FreehandStroke {
  id: string;
  tool: DrawingToolType;
  points: FreehandPoint[];
  color: string;
  size: number;
  opacity: number;
  text?: string;
  fontSize?: number;
  fontFamily?: string;
  roughness?: number;
  fill?: string;
  fillStyle?: 'solid' | 'hachure' | 'none';
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  startTime?: number;
  endTime?: number;
  alwaysVisible?: boolean;
}

// --- FREEFORM CANVAS NODE (Excalidraw-based) ---
export interface FreeFormContent {
  /** Excalidraw elements JSON (serialized ExcalidrawElement[]) */
  elements: any[];
  /** Excalidraw app state subset (theme, zoom, scroll, etc.) */
  appState?: Record<string, any>;
  /** Excalidraw binary files (images, etc.) keyed by file ID */
  files?: Record<string, any>;
  /** SVG string cache for preview rendering */
  svgCache?: string;
}

export interface VisualDiagram {
  canvas: {
    zoom: number;
    pan: { x: number; y: number };
    gridVisible?: boolean;
    bgColor?: string;
    renderStyle?: CanvasRenderStyle;
    defaultDisplayMode?: NodeDisplayMode;
  };
  layoutNodes: Record<string, VisualNode>;      // Quick record access by Node ID
  layoutEdges: Record<string, VisualEdge>;      // NEW: Visual edge data by Edge ID
  timelines: Record<string, TimelineTiming>;    // Visual details & timings of animation sequences
  annotations?: Record<string, StickyNote>;     // Visual annotations (e.g. sticky notes)
  freehandStrokes?: Record<string, FreehandStroke>; // Visual freehand drawings & annotations
}

export interface WorkspaceMeta {
  id: string;
  name: string;
  description: string;
  createdAt: string;
  lastAccessed: string;
  path: string; // Absolute directory path on the OS
}

export interface DiagramMeta {
  id: string;
  name: string;
  updatedAt: string;
}

// --- ACTIVE SELECTION (Properties Panel) ---
export interface ActiveNodeProperties {
  id: string;
  name: string;
  type: string;
  theme: string;
  handles?: HandleConfig[];
  displayMode?: NodeDisplayMode;
  rotation?: number;
  customStyles?: VisualNode['customStyles'];
  isNew?: boolean;
  properties?: Record<string, unknown>;
}

export interface ActiveEdgeProperties {
  id: string;
  protocol: string;
  isAsync: boolean;
  stepNumber: number;
  duration: number;
  delay: number;
  tooltipText: string;
  tooltipDuration: number;
  description?: string;
  particleType?: ParticleType;
  showArrow?: boolean;
  color?: string;
  connectionType?: EdgeConnectionType;
  strokeWidth?: number;
  lineStyle?: EdgeLineStyle;
  arrowStart?: EdgeArrowType;
  arrowEnd?: EdgeArrowType;
  gradientColor?: string;
  labelPosition?: number;
  glowIntensity?: EdgeGlowIntensity;
  isNew?: boolean;
  properties?: Record<string, unknown>;
}

// --- CUSTOM COMPONENT STUDIO DATA ---
export type ShapeType = 'rectangle' | 'circle' | 'text' | 'image' | 'triangle' | 'star' | 'polygon' | 'line';

export interface ShapeLayer {
  id: string;
  type: ShapeType;
  name: string;
  zIndex: number;
  x: number;
  y: number;
  width: number;
  height: number;
  locked?: boolean;
  visible?: boolean;
  style: {
    fill?: string;
    stroke?: string;
    strokeWidth?: number;
    opacity?: number;
    rx?: number;
    rotation?: number;
    // Text-specific
    fontSize?: number;
    fontFamily?: string;
    fontWeight?: string;
    textAlign?: 'left' | 'center' | 'right';
    letterSpacing?: number;
    // Polygon-specific
    sides?: number;
    // Star-specific
    points?: number;
    innerRadius?: number;
  };
  content?: string;
}

export interface CustomComponentTemplate {
  componentId: string;
  name: string;
  category: string;
  dimensions: { width: number; height: number };
  editDimensions?: { width: number; height: number };
  layers: ShapeLayer[];
  createdAt: string;
}

export interface AppState {
  currentWorkspace: WorkspaceMeta | null;
  recentWorkspaces: WorkspaceMeta[];
  diagrams: DiagramMeta[];
  activeDiagramId: string | null;
  openDiagramIds: string[];
  isDirty: boolean;
  isCreateDiagramModalOpen: boolean;
  
  // Canvas View Mode
  viewMode: 'freeform' | 'sequence' | 'import-preview';
  importRawData: string | null;
  importAdapterId: string | null;

  // Phase 5 Studio State
  currentView: 'diagram' | 'studio';
  activeComponent: CustomComponentTemplate | null;
  selectedLayerId: string | null;
  libraryComponents: CustomComponentTemplate[];

  // Phase 6 History Stacks
  pastStates: Array<{ logicalData: LogicalDiagram; visualData: VisualDiagram }>;
  futureStates: Array<{ logicalData: LogicalDiagram; visualData: VisualDiagram }>;
  layoutVersion: number;
  autoLayoutVersion: number;
  
  // App Preferences
  language: Language;
  theme: Theme;
  maxSteps: number;
  llmPreferences: LlmPreferences;
  saveLlmPreferences: (prefs: LlmPreferences) => Promise<void>;

  
  // Phase 2 Canvas State
  logicalData: LogicalDiagram;
  visualData: VisualDiagram;
  focusedNodeId: string | null; // Focused node ID to trigger canvas centering
  
  // Custom Drag State (WKWebView doesn't support HTML5 drop)
  pendingDrop: { type: string; name: string } | null;

  // Active Selection State (drives the context-sensitive Properties panel)
  activeNodeProperties: ActiveNodeProperties | null;
  activeEdgeProperties: ActiveEdgeProperties | null;

  // Phase 3 Playback State
  isPlaying: boolean;
  currentTime: number; // Current playback playhead time in ms
  playbackRate: number; // Rate: 0.5, 1, 1.5, 2
  activeSequenceIds: string[]; // Active animating sequence IDs
  schedules: Record<string, { start: number; end: number }>; // Pre-calculated schedules
  derivedConnectedPorts: Record<string, string[]>; // Pre-indexed connected ports by node ID
  derivedNodeSchedules: Record<string, Array<{
    seqId: string;
    stepNumber: number;
    start: number;
    end: number;
    isSource: boolean;
    isTarget: boolean;
    isRoundTrip: boolean;
    duration: number;
    internalProcess?: { text: string; duration: number };
  }>>;
  selectedSequenceId: string | null; // Selected/focused sequence ID
  loopPlayback: boolean; // Loop playback when timeline reaches the end

  // Dynamic Layout State (Splitters & Toggle Sidebars)
  leftSidebarOpen: boolean;
  rightSidebarOpen: boolean;
  timelineOpen: boolean;
  timelineHeight: number;
  isFullscreen: boolean;

  toggleFullscreen: () => Promise<void>;
  exitFullscreen: () => Promise<void>;
  initFullscreenListener: () => () => void;

  // Actions
  setWorkspace: (ws: WorkspaceMeta | null) => Promise<boolean>;
  setDiagrams: (diagrams: DiagramMeta[]) => void;
  setActiveDiagramId: (id: string | null) => void;
  setOpenDiagramIds: (ids: string[]) => void;
  setDirty: (status: boolean) => void;
  setRecentWorkspaces: (workspaces: WorkspaceMeta[]) => void;
  setCreateDiagramModalOpen: (open: boolean) => void;
  createDiagram: (name: string) => Promise<DiagramMeta>;
  renameDiagram: (id: string, name: string) => Promise<void>;
  deleteDiagram: (id: string) => Promise<void>;
  switchDiagram: (id: string) => Promise<void>;
  closeDiagram: (id: string) => Promise<void>;
  
  // Async Operations
  createWorkspace: (name: string, description: string) => Promise<WorkspaceMeta>;
  loadWorkspace: (path: string) => Promise<WorkspaceMeta>;
  fetchRecentWorkspaces: (reportFailure?: boolean) => Promise<void>;
  saveWorkspaceDetails: (name: string, description: string) => Promise<void>;
  deleteWorkspace: (path: string) => Promise<void>;
  copyDiagramToWorkspace: (diagramId: string, targetWorkspacePath: string, newName?: string) => Promise<string>;
  moveDiagramToWorkspace: (diagramId: string, targetWorkspacePath: string, newName?: string) => Promise<string>;
  importPreviewToWorkspace: (targetWorkspacePath: string, diagramName: string) => Promise<string>;
  importPreviewToNewWorkspace: (workspaceName: string, diagramName: string) => Promise<{ ws: WorkspaceMeta; diagramId: string }>;
  
  // Preferences Operations
  changeLanguage: (lang: Language) => Promise<void>;
  changeTheme: (theme: Theme) => Promise<void>;
  changeMaxSteps: (max: number) => Promise<void>;
  loadAppPreferences: () => Promise<void>;
  
  // Phase 2 Canvas Actions
  updateDiagramFromAi: (logical: LogicalDiagram, visual: VisualDiagram) => void;
  addNode: (logical: LogicalNode, visual: VisualNode) => void;

  cloneNode: (id: string) => void;
  updateNodePosition: (id: string, x: number, y: number) => void;
  updateNodeDimensions: (id: string, width: number, height: number) => void;
  
  // Sticky Note Actions
  addStickyNote: (visual: VisualNode, annotation: StickyNote) => void;
  updateStickyNote: (id: string, updates: Partial<StickyNote>) => void;
  deleteStickyNote: (id: string) => void;
  addEdge: (logical: LogicalEdge, visual: VisualEdge) => void;
  reconnectEdge: (
    edgeId: string,
    sourceId: string,
    targetId: string,
    sourceHandle: string,
    targetHandle: string
  ) => void;
  swapEdgeDirection: (edgeId: string) => void;
  deleteNode: (id: string) => void;
  deleteEdge: (id: string) => void;
  updateCanvasViewport: (zoom: number, pan: { x: number; y: number }) => void;
  setGridVisible: (visible: boolean) => void;
  setCanvasBgColor: (color: string | null) => void;
  styleClipboard: NodeAppearance | null;
  copyNodeStyle: (id: string) => void;
  applyNodeAppearance: (ids: string[], value: NodeDisplayMode | NodeAppearance) => void;
  setDefaultDisplayMode: (mode: NodeDisplayMode) => void;
  setCanvasRenderStyle: (style: CanvasRenderStyle) => void;

  // Freehand / Annotation Drawing
  activeDrawingTool: DrawingToolType | null;
  drawingColor: string;
  drawingSize: number;
  drawingOpacity: number;
  setActiveDrawingTool: (tool: DrawingToolType | null) => void;
  setDrawingColor: (color: string) => void;
  setDrawingSize: (size: number) => void;
  setDrawingOpacity: (opacity: number) => void;
  addFreehandStroke: (stroke: FreehandStroke) => void;
  updateFreehandStroke: (id: string, updates: Partial<FreehandStroke>) => void;
  deleteFreehandStroke: (id: string) => void;
  clearFreehandStrokes: () => void;

  // FreeForm Canvas Node
  updateFreeformContent: (nodeId: string, content: FreeFormContent | null) => void;

  startDrag: (type: string, name: string) => void;
  cancelDrag: () => void;
  setFocusedNodeId: (id: string | null) => void;

  // Phase 3 Actions
  startPlayback: () => void;
  resumePlayback: () => void;
  pausePlayback: () => void;
  stopPlayback: () => void;
  setCurrentTime: (time: number) => void;
  setPlaybackRate: (rate: number) => void;
  setSelectedSequenceId: (id: string | null) => void;
  toggleLoopPlayback: () => void;

  addSequenceStep: (step: SequenceStep, timing: TimelineTiming) => void;
  updateSequenceTiming: (seqId: string, duration: number, delay: number) => void;
  updateSequenceProcess: (seqId: string, text: string, duration: number) => void;
  deleteSequenceStep: (seqId: string) => void;
  setSequenceStepOrder: (seqId: string, stepNumber: number) => void;
  setSequenceStepRoundTrip: (seqId: string, isRoundTrip: boolean) => void;
  setSequenceStepAnimationMode: (seqId: string, mode: 'normal' | 'roundTrip' | 'repeat', particleCount?: number) => void;
  toggleSequenceAsync: (seqId: string) => void;
  clearCanvas: () => void;
  updateNodeDetails: (id: string, name: string, type: string, theme?: string, handles?: HandleConfig[], displayMode?: NodeDisplayMode, rotation?: number, customStyles?: any, properties?: Record<string, unknown>, previewOrigin?: VisualNode) => void;
  updateNodeHandles: (nodeId: string, handles: HandleConfig[]) => void;
  updateEdgeDetails: (
    edgeId: string,
    // Logical fields:
    protocol: string,
    isAsync: boolean,
    description?: string,
    // Visual/timeline fields:
    duration?: number,
    delay?: number,
    tooltipText?: string,
    tooltipDuration?: number,
    particleType?: ParticleType,
    showArrow?: boolean,
    color?: string,
    properties?: Record<string, unknown>,
    connectionType?: EdgeConnectionType,
    strokeWidth?: number,
    lineStyle?: EdgeLineStyle,
    arrowStart?: EdgeArrowType,
    arrowEnd?: EdgeArrowType,
    gradientColor?: string,
    labelPosition?: number,
    glowIntensity?: EdgeGlowIntensity
  ) => void;
  updateEdgeWaypoints: (edgeId: string, waypoints: Array<{x: number, y: number}> | undefined) => void;

  // Active Selection Actions
  setActiveNodeProperties: (props: ActiveNodeProperties | null) => void;
  setActiveEdgeProperties: (props: ActiveEdgeProperties | null) => void;
  clearActiveProperties: () => void;

  // View Mode
  toggleViewMode: () => void;
  isReadOnly: boolean;
  isEmbed: boolean;
  setReadOnly: (isReadOnly: boolean) => void;
  loadSharedDiagram: (logicalData: LogicalDiagram, visualData: VisualDiagram, title?: string, isEmbed?: boolean) => void;
  loadImportPreview: (logicalData: LogicalDiagram, visualData: VisualDiagram) => void;
  cloneSharedToWorkspace: (name: string) => Promise<WorkspaceMeta>;
  saveSharedToWorkspace: (
    targetWorkspacePath: string | null,
    isNew: boolean,
    newWorkspaceName?: string,
    targetDiagramName?: string
  ) => Promise<WorkspaceMeta>;
  setImportState: (adapterId: string | null, data: string | null) => void;
  setViewMode: (mode: 'freeform' | 'sequence' | 'import-preview') => void;


  // Layout Actions
  toggleLeftSidebar: () => void;
  toggleRightSidebar: () => void;
  openRightSidebar: () => void;
  toggleTimeline: () => void;
  setTimelineHeight: (height: number) => void;

  // Phase 5 Component Studio Actions
  setView: (view: 'diagram' | 'studio') => void;
  setActiveComponent: (comp: CustomComponentTemplate | null) => void;
  setSelectedLayerId: (id: string | null) => void;
  addLayer: (layer: ShapeLayer) => void;
  updateLayer: (id: string, updates: Partial<ShapeLayer>) => void;
  deleteLayer: (id: string) => void;
  duplicateLayer: (id: string) => void;
  toggleLayerLock: (id: string) => void;
  toggleLayerVisibility: (id: string) => void;
  reorderLayers: (sourceIndex: number, destinationIndex: number) => void;
  saveComponentToLibrary: () => Promise<void>;
  loadLibrary: () => Promise<void>;
  deleteComponentFromLibrary: (componentId: string) => Promise<void>;

  // Phase 6 Actions
  applyAutoLayout: (direction: 'TB' | 'LR') => void;
  pushToHistory: () => void;
  pushStateToHistory: (logicalData: LogicalDiagram, visualData: VisualDiagram) => void;
  undo: () => void;
  redo: () => void;

  // Phase 7 Section Actions
  setNodeParent: (nodeId: string, parentId: string | null) => void;
  autoResizeSection: (sectionId: string) => void;
  deleteSectionWithChoice: (sectionId: string, deleteChildren: boolean) => void;

  // Multi-Selection Actions
  alignSelectedNodes: (nodeIds: string[], alignment: 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom') => void;
  distributeSelectedNodes: (nodeIds: string[], direction: 'horizontal' | 'vertical') => void;
  packNodesIntoSection: (nodeIds: string[], title?: string) => void;
  deleteSelectedNodes: (nodeIds: string[]) => void;


  // Save Actions
  isSaving: boolean;
  saveError: string | null;
  navigationPending: boolean;
  navigationError: string | null;
  manualSave: () => Promise<boolean>;

  // Google Drive Sync State
  googleUser: GoogleUser | null;
  syncState: 'idle' | 'syncing' | 'error' | 'conflict';
  lastSyncedAt: number | null;
  hasUnsyncedChanges: boolean;

  // Google Drive Sync Actions
  setGoogleUser: (user: GoogleUser | null) => void;
  setSyncState: (state: 'idle' | 'syncing' | 'error' | 'conflict') => void;
  setLastSyncedAt: (timestamp: number | null) => void;
  setHasUnsyncedChanges: (hasUnsynced: boolean) => void;

  // Confirm/Alert state
  confirmState: {
    isOpen: boolean;
    title: string;
    message: any;
    confirmText?: string;
    cancelText?: string;
    type?: 'danger' | 'info' | 'warning';
    resolve: (value: boolean) => void;
  } | null;
  alertState: {
    isOpen: boolean;
    title: string;
    message: any;
    okText?: string;
    resolve: () => void;
  } | null;

  // Confirm/Alert Actions
  openConfirm: (options: ConfirmOptions) => Promise<boolean>;
  closeConfirm: (value: boolean) => void;
  openAlert: (options: AlertOptions) => Promise<void>;
  closeAlert: () => void;

  // Collaboration State
  isCollabActive: boolean;
  collabRoomId: string | null;
  collabMyPeerId: string | null;
  collabRole: 'host' | 'guest' | null;
  collabDiagramId: string | null;
  collabDiagramName: string | null;
  collabWorkspaceName: string | null;
  collabPeers: Record<string, import('../services/collab/types').CollabPeer>;
  collabTimeRemainingMs: number;
  isStartCollabModalOpen: boolean;
  isJoinCollabModalOpen: boolean;
  pendingJoinRoomId: string | null;

  // Collaboration Actions
  setCollabActive: (active: boolean, roomId: string | null, myPeerId: string | null, role: 'host' | 'guest' | null) => void;
  setCollabTimeRemaining: (ms: number) => void;
  addCollabPeer: (peer: import('../services/collab/types').CollabPeer) => void;
  removeCollabPeer: (peerId: string) => void;
  updateCollabPeer: (peerId: string, updates: Partial<import('../services/collab/types').CollabPeer>) => void;
  setStartCollabModalOpen: (open: boolean) => void;
  setJoinCollabModalOpen: (open: boolean, roomId?: string | null) => void;
  startCollabSession: (durationMinutes?: number) => Promise<string>;
  joinCollabSession: (roomId: string, name: string, color: string) => Promise<void>;
  leaveCollabSession: () => void | Promise<void>;
}

export interface ConfirmOptions {
  title: string;
  message: any;
  confirmText?: string;
  cancelText?: string;
  type?: 'danger' | 'info' | 'warning';
}

export interface AlertOptions {
  title: string;
  message: any;
  okText?: string;
}

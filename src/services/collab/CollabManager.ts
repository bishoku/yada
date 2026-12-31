import { createStore } from 'zustand/vanilla';
import { assertCanCollaborate } from '../platformCapabilities';
import { CollabMessage, ServerToClientSignalingMsg, OutgoingCollabMessage } from './types';
import { CollabSignalingClient } from './CollabSignalingClient';
import { useAppStore, setDiagramDataInStore } from '../../store/useAppStore';
import { StorageService } from '../storage';
import { DiagramMeta, WorkspaceMeta } from '../../types';

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ],
};

export type RemoteDragListener = (id: string, x: number, y: number, peerId: string) => void;
export type RemoteDropListener = (id: string, x: number, y: number, peerId: string) => void;

type RelayDecision = 'direct' | 'pending' | 'allowed' | 'declined';
type PeerRoute = {
  fallback: boolean;
  timer?: ReturnType<typeof setTimeout>;
  initialized: boolean;
  remoteReady?: boolean;
};

export class CollabManagerService {
  // This state is local to the participant, never persisted or shared with peers.
  readonly relay = createStore((): { decision: RelayDecision; needed: boolean; waiting: boolean; awaitingSnapshot: boolean } =>
    ({ decision: 'direct', needed: false, waiting: false, awaitingSnapshot: false }));
  private signaling: CollabSignalingClient | null = null;
  private peerConnections = new Map<string, RTCPeerConnection>();
  private reliableChannels = new Map<string, RTCDataChannel>();
  private unreliableChannels = new Map<string, RTCDataChannel>();
  private peerMeta = new Map<string, PeerRoute>();

  public myPeerId: string = '';
  public myName: string = 'Architect';
  public myColor: string = '#3B82F6';
  public roomId: string = '';
  public isHost: boolean = false;
  public isActive: boolean = false;

  private dragListeners = new Set<RemoteDragListener>();
  private dropListeners = new Set<RemoteDropListener>();

  private lastCursorSent = 0;
  private lastDragSent = new Map<string, number>();

  /**
   * Initializes and connects to a collaboration room
   */
  async joinRoom(
    roomId: string,
    name: string,
    color: string,
    durationMinutes: number = 30
  ): Promise<void> {
    assertCanCollaborate();
    this.leaveRoom();

    this.roomId = roomId;
    this.myName = name;
    this.myColor = color;
    this.myPeerId = `peer-${Math.random().toString(36).substring(2, 9)}`;

    this.signaling = new CollabSignalingClient(
      undefined,
      roomId,
      this.myPeerId,
      name,
      color,
      durationMinutes
    );

    const client = this.signaling;
    client.onMessage((msg) => {
      if (this.signaling === client) void this.handleSignalingMessage(msg);
    });

    await client.connect();
    if (this.signaling !== client) return;
    this.isActive = true;
  }

  /**
   * Closes the active room and tears down all connections
   */
  leaveRoom() {
    this.isActive = false;

    for (const id of this.peerMeta.keys()) this.closePeer(id);
    this.relay.setState({ decision: 'direct', needed: false, waiting: false, awaitingSnapshot: false });
    this.isHost = false;
    this.lastDragSent.clear();

    if (this.signaling) {
      this.signaling.close();
      this.signaling = null;
    }

    useAppStore.getState().setCollabActive(false, null, null, null);
  }

  // ── Signaling Handler ───────────────────────────────────────────────────────

  private async handleSignalingMessage(msg: ServerToClientSignalingMsg) {
    switch (msg.type) {
      case 'room_welcome': {
        this.myPeerId = msg.yourPeerId;
        this.isHost = msg.isHost;
        this.relay.setState({ awaitingSnapshot: !msg.isHost });

        useAppStore.getState().setCollabActive(true, this.roomId, this.myPeerId, this.isHost ? 'host' : 'guest');
        useAppStore.getState().setCollabTimeRemaining(msg.timeRemainingMs);

        // Add existing peers to store
        for (const p of msg.peers) {
          this.peerMeta.set(p.peerId, { fallback: false, initialized: false });
          useAppStore.getState().addCollabPeer({
            peerId: p.peerId,
            name: p.name,
            color: p.color,
          });
          // Initiate WebRTC connection to existing peers
          this.initiatePeerConnection(p.peerId, true);
        }
        break;
      }

      case 'peer_joined': {
        const { peerId, name, color } = msg.peer;
        this.peerMeta.set(peerId, { fallback: false, initialized: false });
        useAppStore.getState().addCollabPeer({ peerId, name, color });

        // Existing peer prepares to receive connection from joining peer
        this.initiatePeerConnection(peerId, false);

        break;
      }

      case 'peer_left': {
        this.closePeer(msg.peerId);
        useAppStore.getState().removeCollabPeer(msg.peerId);
        break;
      }

      case 'signal': {
        await this.handleRemoteSignal(msg.fromPeerId, msg.data);
        break;
      }

      case 'relay': {
        // The worker broadcasts to the room. Ignore messages delivered to
        // other peers (including peers already served by the direct channel).
        const peer = this.peerMeta.get(msg.fromPeerId);
        if (!peer || msg.data.senderId !== msg.fromPeerId) break;
        if (!msg.data.relayTargets?.includes(this.myPeerId)) break;
        if (msg.data.type === 'RELAY_READY') {
          if (peer.remoteReady) break;
          peer.remoteReady = true;
          if (peer.fallback && this.relay.getState().decision === 'allowed' && this.isHost)
            this.sendSnapshot(msg.fromPeerId);
          this.refreshConsent();
          break;
        }
        if (!peer.fallback || !peer.remoteReady || this.relay.getState().decision !== 'allowed') break;
        if (msg.data.type === 'SYNC_SNAPSHOT' && this.isHost) break;
        this.handleCollabMessage(msg.data);
        break;
      }
    }
  }

  // ── WebRTC Peer Connection ──────────────────────────────────────────────────

  private initiatePeerConnection(targetPeerId: string, isInitiator: boolean) {
    if (this.peerConnections.has(targetPeerId)) {
      return;
    }

    const peer = this.peerMeta.get(targetPeerId);
    if (!peer) return;
    let pc: RTCPeerConnection;
    try { pc = new RTCPeerConnection(RTC_CONFIG); }
    catch { this.needRelay(targetPeerId); return; }
    this.peerConnections.set(targetPeerId, pc);
    const current = () => this.peerConnections.get(targetPeerId) === pc;
    pc.onicecandidate = (event) => {
      if (current() && event.candidate) this.signaling?.sendSignal(targetPeerId, event.candidate.toJSON());
    };
    pc.onconnectionstatechange = () => {
      if (!current()) return;
      if (pc.connectionState === 'connected') this.directReady(targetPeerId);
      else if (['failed', 'disconnected', 'closed'].includes(pc.connectionState)) this.needRelay(targetPeerId);
    };
    peer.timer = setTimeout(() => {
      if (current() && !this.directChannel(targetPeerId)) this.needRelay(targetPeerId);
    }, 4000);

    if (isInitiator) {
      // Create Reliable DataChannel (mutations)
      const rel = pc.createDataChannel('reliable', { ordered: true });
      this.setupDataChannel(targetPeerId, rel, 'reliable');

      // Create Unreliable DataChannel (cursors / live drags)
      const unrel = pc.createDataChannel('unreliable', { ordered: false, maxRetransmits: 0 });
      this.setupDataChannel(targetPeerId, unrel, 'unreliable');

      pc.createOffer()
        .then((offer) => pc.setLocalDescription(offer))
        .then(() => {
          if (current() && pc.localDescription && this.signaling) {
            this.signaling.sendSignal(targetPeerId, pc.localDescription);
          }
        })
        .catch((err) => console.error('[CollabManager] Error creating offer:', err));
    } else {
      pc.ondatachannel = (event) => {
        if (!current()) return;
        const channel = event.channel;
        this.setupDataChannel(targetPeerId, channel, channel.label as 'reliable' | 'unreliable');
      };
    }
  }

  private setupDataChannel(targetPeerId: string, channel: RTCDataChannel, type: 'reliable' | 'unreliable') {
    const channels = type === 'reliable' ? this.reliableChannels : this.unreliableChannels;
    channels.set(targetPeerId, channel);
    channel.onopen = () => {
      if (type === 'reliable' && channels.get(targetPeerId) === channel) this.directReady(targetPeerId);
    };

    channel.onmessage = (event) => {
      if (channels.get(targetPeerId) !== channel) return;
      try {
        const data = JSON.parse(event.data) as CollabMessage;
        if (data.senderId !== targetPeerId || (this.isHost && data.type === 'SYNC_SNAPSHOT')) return;
        this.handleCollabMessage(data);
      } catch (err) {
        console.error('[CollabManager] Error parsing data channel message:', err);
      }
    };

    channel.onclose = () => {
      if (channels.get(targetPeerId) !== channel) return;
      channels.delete(targetPeerId);
      if (type === 'reliable') this.needRelay(targetPeerId);
    };
  }

  private async handleRemoteSignal(fromPeerId: string, data: RTCSessionDescriptionInit | RTCIceCandidateInit) {
    let pc = this.peerConnections.get(fromPeerId);
    if (!pc) {
      this.initiatePeerConnection(fromPeerId, false);
      pc = this.peerConnections.get(fromPeerId);
      if (!pc) return;
    }

    try {
      if ('sdp' in data) {
        await pc.setRemoteDescription(new RTCSessionDescription(data));
        if (data.type === 'offer') {
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          if (this.peerConnections.get(fromPeerId) === pc) this.signaling?.sendSignal(fromPeerId, answer);
        }
      } else if ('candidate' in data) {
        await pc.addIceCandidate(new RTCIceCandidate(data));
      }
    } catch (err) {
      console.error('[CollabManager] Error handling remote signal:', err);
    }
  }

  private closePeer(peerId: string) {
    const pc = this.peerConnections.get(peerId);
    clearTimeout(this.peerMeta.get(peerId)?.timer);
    this.peerMeta.delete(peerId);
    this.peerConnections.delete(peerId);
    this.reliableChannels.delete(peerId);
    this.unreliableChannels.delete(peerId);
    try { pc?.close(); } catch {}
    this.refreshConsent();
  }

  // ── Message Dispatch & Store Synchronization ───────────────────────────────

  private handleCollabMessage(msg: CollabMessage) {
    if (msg.senderId === this.myPeerId) return;
    if (this.relay.getState().awaitingSnapshot && msg.type !== 'SYNC_SNAPSHOT') return;

    const store = useAppStore.getState();

    switch (msg.type) {
      case 'SYNC_SNAPSHOT': {
        // Initial snapshot from host
        const diagramId = msg.diagramId || 'collab-diagram';
        const diagramName = msg.diagramName || 'Live Architecture Diagram';
        const workspaceName = msg.workspaceName || 'Live Collaboration Workspace';

        const curWs = store.currentWorkspace;
        const targetWs: WorkspaceMeta = curWs
          ? {
              ...curWs,
              name: workspaceName,
              lastAccessed: new Date().toISOString(),
            }
          : {
              id: `collab-ws-${this.roomId}`,
              name: workspaceName,
              path: `virtual://workspace/collab-${this.roomId}`,
              description: 'Live Collaboration Workspace',
              createdAt: new Date().toISOString(),
              lastAccessed: new Date().toISOString(),
            };

        const targetDiagrams: DiagramMeta[] = [
          { id: diagramId, name: diagramName, updatedAt: new Date().toISOString() },
        ];

        setDiagramDataInStore(msg.logicalData, msg.visualData, false);

        useAppStore.setState({
          currentWorkspace: targetWs,
          diagrams: targetDiagrams,
          activeDiagramId: diagramId,
          openDiagramIds: [diagramId],
          collabDiagramId: diagramId,
          collabDiagramName: diagramName,
          collabWorkspaceName: workspaceName,
          isReadOnly: false,
          isDirty: false,
          currentView: 'diagram',
          viewMode: 'freeform',
        });

        this.relay.setState({ awaitingSnapshot: false });
        // Immediately persist snapshot to storage
        (async () => {
          try {
            await StorageService.save_workspace(JSON.stringify(targetWs));
            await StorageService.save_text_file(
              `${targetWs.path}/diagrams/index.json`,
              JSON.stringify({ diagrams: targetDiagrams })
            );
            const diagramFile = {
              schemaVersion: msg.logicalData.schemaVersion ?? 2,
              logical: msg.logicalData,
              visual: msg.visualData,
            };
            await StorageService.save_diagram(
              targetWs.path,
              diagramId,
              JSON.stringify(msg.logicalData),
              JSON.stringify(msg.visualData),
              JSON.stringify(diagramFile)
            );
            await useAppStore.getState().fetchRecentWorkspaces();
            console.log('[CollabManager] Initial snapshot persisted successfully to', targetWs.path);
          } catch (err) {
            console.error('[CollabManager] Error persisting initial snapshot:', err);
          }
        })();

        break;
      }

      case 'SYNC_CURSOR': {
        store.updateCollabPeer(msg.senderId, { cursor: { x: msg.x, y: msg.y } });
        break;
      }

      case 'SYNC_SELECTION': {
        store.updateCollabPeer(msg.senderId, { selectedNodeIds: msg.nodeIds });
        break;
      }

      case 'SYNC_NODE_DRAG': {
        store.updateCollabPeer(msg.senderId, { draggingNodeId: msg.id });
        for (const listener of this.dragListeners) {
          listener(msg.id, msg.x, msg.y, msg.senderId);
        }
        break;
      }

      case 'SYNC_NODE_DROP': {
        store.updateCollabPeer(msg.senderId, { draggingNodeId: undefined });
        for (const listener of this.dropListeners) {
          listener(msg.id, msg.x, msg.y, msg.senderId);
        }
        // Commit position to visualData and mark dirty for auto-save
        useAppStore.setState((state) => {
          const ln = state.visualData.layoutNodes[msg.id];
          if (!ln) return {};
          return {
            visualData: {
              ...state.visualData,
              layoutNodes: {
                ...state.visualData.layoutNodes,
                [msg.id]: { ...ln, x: msg.x, y: msg.y },
              },
            },
            isDirty: true,
          };
        });
        break;
      }

      case 'SYNC_NODE_DIMENSIONS': {
        useAppStore.setState((state) => {
          const ln = state.visualData.layoutNodes[msg.id];
          if (!ln) return {};
          return {
            visualData: {
              ...state.visualData,
              layoutNodes: {
                ...state.visualData.layoutNodes,
                [msg.id]: { ...ln, width: msg.width, height: msg.height },
              },
            },
            isDirty: true,
          };
        });
        break;
      }

      case 'SYNC_NODE_ADD': {
        useAppStore.setState((state) => ({
          logicalData: { ...state.logicalData, nodes: [...state.logicalData.nodes, msg.logical] },
          visualData: { ...state.visualData, layoutNodes: { ...state.visualData.layoutNodes, [msg.visual.id]: msg.visual } },
          isDirty: true,
        }));
        break;
      }

      case 'SYNC_NODE_DELETE': {
        useAppStore.setState((state) => {
          const nodes = state.logicalData.nodes.filter((n) => n.id !== msg.id);
          const layoutNodes = { ...state.visualData.layoutNodes };
          delete layoutNodes[msg.id];
          const edges = state.logicalData.edges.filter((e) => e.sourceId !== msg.id && e.targetId !== msg.id);
          return {
            logicalData: { ...state.logicalData, nodes, edges },
            visualData: { ...state.visualData, layoutNodes },
            isDirty: true,
          };
        });
        break;
      }

      case 'SYNC_DEFAULT_DISPLAY': {
        useAppStore.setState(({ visualData }) => ({
          visualData: { ...visualData, canvas: { ...visualData.canvas, defaultDisplayMode: msg.mode } }, isDirty: true,
        }));
        break;
      }
      case 'SYNC_NODE_UPDATE': {
        useAppStore.setState((state) => {
          const { name, type, properties, ...visualUpdates } = msg.updates;
          const nodes = state.logicalData.nodes.map(n => n.id !== msg.id ? n : {
            ...n, ...(name !== undefined && { name }), ...(type !== undefined && { type }),
            ...(properties !== undefined && { properties }),
          });
          const currentVisual = state.visualData.layoutNodes[msg.id];
          const layoutNodes = currentVisual
            ? { ...state.visualData.layoutNodes, [msg.id]: { ...currentVisual, ...visualUpdates } }
            : state.visualData.layoutNodes;
          return {
            logicalData: { ...state.logicalData, nodes },
            visualData: { ...state.visualData, layoutNodes },
            isDirty: true,
          };
        });
        break;
      }

      case 'SYNC_EDGE_ADD': {
        useAppStore.setState((state) => ({
          logicalData: { ...state.logicalData, edges: [...state.logicalData.edges, msg.logical] },
          visualData: { ...state.visualData, layoutEdges: { ...state.visualData.layoutEdges, [msg.visual.id]: msg.visual } },
          isDirty: true,
        }));
        break;
      }

      case 'SYNC_EDGE_DELETE': {
        useAppStore.setState((state) => {
          const edges = state.logicalData.edges.filter((e) => e.id !== msg.id);
          const layoutEdges = { ...state.visualData.layoutEdges };
          delete layoutEdges[msg.id];
          return {
            logicalData: { ...state.logicalData, edges },
            visualData: { ...state.visualData, layoutEdges },
            isDirty: true,
          };
        });
        break;
      }

      case 'SYNC_EDGE_RECONNECT': {
        useAppStore.setState((state) => {
          const edges = state.logicalData.edges.map((e) =>
            e.id === msg.edgeId ? { ...e, sourceId: msg.sourceId, targetId: msg.targetId } : e
          );
          const currentVisual = state.visualData.layoutEdges[msg.edgeId];
          const layoutEdges = currentVisual
            ? {
                ...state.visualData.layoutEdges,
                [msg.edgeId]: {
                  ...currentVisual,
                  sourceHandle: msg.sourceHandle,
                  targetHandle: msg.targetHandle,
                },
              }
            : state.visualData.layoutEdges;
          return {
            logicalData: { ...state.logicalData, edges },
            visualData: { ...state.visualData, layoutEdges },
            isDirty: true,
          };
        });
        break;
      }

      case 'SYNC_EDGE_UPDATE': {
        useAppStore.setState((state) => {
          const edges = state.logicalData.edges.map((e) => (e.id === msg.edgeId ? { ...e, ...msg.updates } : e));
          const currentVisual = state.visualData.layoutEdges[msg.edgeId];
          const layoutEdges = currentVisual
            ? { ...state.visualData.layoutEdges, [msg.edgeId]: { ...currentVisual, ...msg.updates } }
            : state.visualData.layoutEdges;
          return {
            logicalData: { ...state.logicalData, edges },
            visualData: { ...state.visualData, layoutEdges },
            isDirty: true,
          };
        });
        break;
      }

      case 'SYNC_STICKY_ADD': {
        useAppStore.setState((state) => ({
          visualData: {
            ...state.visualData,
            layoutNodes: { ...state.visualData.layoutNodes, [msg.visual.id]: msg.visual },
            annotations: { ...(state.visualData.annotations || {}), [msg.annotation.id]: msg.annotation },
          },
          isDirty: true,
        }));
        break;
      }

      case 'SYNC_STICKY_UPDATE': {
        useAppStore.setState((state) => {
          const existing = state.visualData.annotations?.[msg.id];
          if (!existing) return {};
          return {
            visualData: {
              ...state.visualData,
              annotations: { ...state.visualData.annotations, [msg.id]: { ...existing, ...msg.updates } },
            },
            isDirty: true,
          };
        });
        break;
      }

      case 'SYNC_STICKY_DELETE': {
        useAppStore.setState((state) => {
          const annotations = { ...(state.visualData.annotations || {}) };
          delete annotations[msg.id];
          const layoutNodes = { ...state.visualData.layoutNodes };
          delete layoutNodes[msg.id];
          return { visualData: { ...state.visualData, annotations, layoutNodes }, isDirty: true };
        });
        break;
      }

      case 'SYNC_FREEHAND_ADD': {
        useAppStore.setState((state) => ({
          visualData: {
            ...state.visualData,
            freehandStrokes: { ...(state.visualData.freehandStrokes || {}), [msg.stroke.id]: msg.stroke },
          },
          isDirty: true,
        }));
        break;
      }

      case 'SYNC_FREEHAND_UPDATE': {
        useAppStore.setState((state) => {
          const existing = state.visualData.freehandStrokes?.[msg.id];
          if (!existing) return {};
          return {
            visualData: {
              ...state.visualData,
              freehandStrokes: {
                ...state.visualData.freehandStrokes,
                [msg.id]: { ...existing, ...msg.updates },
              },
            },
            isDirty: true,
          };
        });
        break;
      }

      case 'SYNC_FREEHAND_DELETE': {
        useAppStore.setState((state) => {
          const freehandStrokes = { ...(state.visualData.freehandStrokes || {}) };
          delete freehandStrokes[msg.id];
          return { visualData: { ...state.visualData, freehandStrokes }, isDirty: true };
        });
        break;
      }

      case 'SYNC_FREEHAND_CLEAR': {
        useAppStore.setState((state) => ({
          visualData: { ...state.visualData, freehandStrokes: {} },
          isDirty: true,
        }));
        break;
      }

      case 'SYNC_SEQUENCE_ADD': {
        useAppStore.setState((state) => ({
          logicalData: { ...state.logicalData, sequences: [...state.logicalData.sequences, msg.step] },
          visualData: { ...state.visualData, timelines: { ...state.visualData.timelines, [msg.timing.sequenceId]: msg.timing } },
          isDirty: true,
        }));
        break;
      }

      case 'SYNC_SEQUENCE_DELETE': {
        useAppStore.setState((state) => {
          const sequences = state.logicalData.sequences.filter((s) => s.id !== msg.seqId);
          const timelines = { ...state.visualData.timelines };
          delete timelines[msg.seqId];
          return {
            logicalData: { ...state.logicalData, sequences },
            visualData: { ...state.visualData, timelines },
            isDirty: true,
          };
        });
        break;
      }

      case 'SYNC_SEQUENCE_TIMING': {
        useAppStore.setState((state) => {
          const existing = state.visualData.timelines[msg.seqId];
          if (!existing) return {};
          return {
            visualData: {
              ...state.visualData,
              timelines: {
                ...state.visualData.timelines,
                [msg.seqId]: { ...existing, duration: msg.duration, delay: msg.delay },
              },
            },
            isDirty: true,
          };
        });
        break;
      }

      case 'SYNC_SEQUENCE_UPDATE': {
        useAppStore.setState((state) => {
          const sequences = msg.stepUpdates
            ? state.logicalData.sequences.map((s) => (s.id === msg.seqId ? { ...s, ...msg.stepUpdates } : s))
            : state.logicalData.sequences;
          const currentTiming = state.visualData.timelines[msg.seqId];
          const timelines = (msg.timingUpdates && currentTiming)
            ? { ...state.visualData.timelines, [msg.seqId]: { ...currentTiming, ...msg.timingUpdates } }
            : state.visualData.timelines;
          return {
            logicalData: { ...state.logicalData, sequences },
            visualData: { ...state.visualData, timelines },
            isDirty: true,
          };
        });
        break;
      }

      case 'SYNC_CLEAR_CANVAS': {
        useAppStore.setState({
          logicalData: { schemaVersion: 2, nodes: [], edges: [], sequences: [] },
          visualData: {
            canvas: { zoom: 1, pan: { x: 0, y: 0 } },
            layoutNodes: {},
            layoutEdges: {},
            timelines: {},
            annotations: {},
            freehandStrokes: {},
          },
          isDirty: true,
        });
        break;
      }
    }
  }

  // ── Outgoing Broadcast Methods ──────────────────────────────────────────────

  sendCursor(x: number, y: number) {
    if (!this.isActive) return;
    const now = performance.now();
    if (now - this.lastCursorSent < 25) return; // Cap at ~40fps
    this.lastCursorSent = now;

    this.broadcast({ type: 'SYNC_CURSOR', x, y, senderId: this.myPeerId }, true);
  }

  sendSelection(nodeIds: string[]) {
    if (!this.isActive) return;
    this.broadcast({ type: 'SYNC_SELECTION', nodeIds, senderId: this.myPeerId }, true);
  }

  sendNodeDrag(id: string, x: number, y: number) {
    if (!this.isActive) return;
    const now = performance.now();
    const last = this.lastDragSent.get(id) || 0;
    if (now - last < 16) return; // Cap at ~60fps
    this.lastDragSent.set(id, now);

    this.broadcast({ type: 'SYNC_NODE_DRAG', id, x, y, senderId: this.myPeerId }, true);
  }

  sendNodeDrop(id: string, x: number, y: number) {
    if (!this.isActive) return;
    this.lastDragSent.delete(id);
    this.broadcast({ type: 'SYNC_NODE_DROP', id, x, y, senderId: this.myPeerId }, false);
  }

  sendMutation(msg: OutgoingCollabMessage) {
    if (!this.isActive) return;
    this.broadcast({ ...msg, senderId: this.myPeerId } as CollabMessage, false);
  }

  // ── Transport Dispatcher (P2P DataChannel vs WebSocket Relay) ───────────────

  private directChannel(id: string) {
    const channel = this.reliableChannels.get(id);
    const state = this.peerConnections.get(id)?.connectionState;
    if (channel?.readyState === 'open' && state !== 'failed' && state !== 'disconnected' && state !== 'closed') return channel;
  }

  private refreshConsent() {
    const needed = [...this.peerMeta.values()].some(peer => peer.fallback);
    const waiting = [...this.peerMeta.values()].some(peer => peer.fallback && !peer.remoteReady);
    const { decision } = this.relay.getState();
    this.relay.setState({
      needed, waiting,
      decision: decision === 'allowed' || decision === 'declined' ? decision : needed ? 'pending' : 'direct',
    });
  }

  decideRelay(prompt: ReturnType<typeof this.relay.getState>, allow: boolean) {
    if (prompt !== this.relay.getState() || prompt.decision !== 'pending' || !this.isActive) return;
    this.relay.setState({ decision: allow ? 'allowed' : 'declined' });
    if (allow) for (const [id, peer] of this.peerMeta) if (peer.fallback) this.startRelay(id);
  }

  private needRelay(id: string) {
    const peer = this.peerMeta.get(id);
    if (!peer || peer.fallback) return;
    peer.fallback = true;
    this.refreshConsent();
    if (this.relay.getState().decision === 'allowed') this.startRelay(id);
  }

  private startRelay(id: string) {
    // Both sides opt in independently. Never send a document to a peer
    // still deciding, even if this participant previously approved relay.
    if (this.relay.getState().decision !== 'allowed') return;
    this.signaling?.sendRelay({type: 'RELAY_READY', senderId: this.myPeerId, relayTargets: [id]});
    if (this.isHost && this.peerMeta.get(id)?.remoteReady) this.sendSnapshot(id);
  }

  private directReady(id: string) {
    const peer = this.peerMeta.get(id);
    if (!peer || !this.directChannel(id)) return;
    clearTimeout(peer.timer);
    const resync = !peer.initialized || peer.fallback;
    if (peer.fallback) peer.remoteReady = false;
    peer.fallback = false;
    this.refreshConsent();
    if (this.isHost && resync) this.sendSnapshot(id);
  }

  private sendSnapshot(id: string) {
    const peer = this.peerMeta.get(id);
    if (!peer || !this.isActive) return;
    const { logicalData, visualData, activeDiagramId, diagrams, currentWorkspace } = useAppStore.getState();
    const snapshot: CollabMessage = {
      type: 'SYNC_SNAPSHOT', logicalData, visualData,
      diagramId: activeDiagramId || undefined,
      diagramName: diagrams.find(d => d.id === activeDiagramId)?.name,
      workspaceName: currentWorkspace?.name, senderId: this.myPeerId,
    };
    if (peer.fallback) this.relayTo([id], snapshot);
    else {
      const channel = this.directChannel(id);
      if (!channel) return;
      try { channel.send(JSON.stringify(snapshot)); }
      catch { this.needRelay(id); return; }
    }
    peer.initialized = true;
  }

  private relayTo(relayTargets: string[], msg: CollabMessage) {
    if (!this.isActive || !relayTargets.length || this.relay.getState().decision !== 'allowed') return;
    const ready = relayTargets.filter(id => this.peerMeta.get(id)?.remoteReady);
    if (ready.length) this.signaling?.sendRelay({ ...msg, relayTargets: ready });
  }

  private broadcast(msg: CollabMessage, unreliable: boolean) {
    if (this.relay.getState().awaitingSnapshot) return;
    const raw = JSON.stringify(msg);
    const targets: string[] = [];
    for (const [id, peer] of this.peerMeta) {
      if (!peer.fallback) {
        const channel = unreliable ? this.unreliableChannels.get(id) : this.directChannel(id);
        if (channel?.readyState !== 'open') continue;
        try { channel.send(raw); continue; }
        catch {
          if (unreliable) continue;
          this.needRelay(id);
        }
      }
      if (peer.fallback) targets.push(id);
    }
    this.relayTo(targets, msg);
  }

  // ── Drag / Drop Event Subscriptions for React Flow ─────────────────────────

  onRemoteDrag(listener: RemoteDragListener): () => void {
    this.dragListeners.add(listener);
    return () => this.dragListeners.delete(listener);
  }

  onRemoteDrop(listener: RemoteDropListener): () => void {
    this.dropListeners.add(listener);
    return () => this.dropListeners.delete(listener);
  }
}

export const collabManager = new CollabManagerService();

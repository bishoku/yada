import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useAppStore } from '../../store/useAppStore';
import { CollabManagerService } from './CollabManager';
import type { RelayPayload, ServerToClientSignalingMsg } from './types';

const manager = new CollabManagerService();
const initial = useAppStore.getInitialState();

// Observe the serialized WebSocket frames, not just the manager's route decision.
let socket: Socket;
class Socket {
  static OPEN = 1;
  readyState = 1;
  frames: { type: string; data: RelayPayload }[] = [];
  onopen?: () => void;
  onmessage?: (event: { data: string }) => void;
  constructor() {
    socket = this;
    Promise.resolve().then(() => this.onopen?.());
  }
  send(raw: string) {
    this.frames.push(JSON.parse(raw));
  }
  close() {}
  receive(event: ServerToClientSignalingMsg) {
    this.onmessage?.({ data: JSON.stringify(event) });
  }
  get relays() {
    return this.frames.filter((f) => f.type === 'relay').map((f) => f.data);
  }
}
class Link {
  connectionState = 'new';
  ondatachannel?: (event: { channel: Channel }) => void;
  onconnectionstatechange?: () => void;
  state(value: string) {
    this.connectionState = value;
    this.onconnectionstatechange?.();
  }
  constructor() {
    links.push(this);
  }
  open(label = 'reliable') {
    const channel = new Channel(label);
    this.ondatachannel?.({ channel });
    channel.onopen?.();
    return channel;
  }
  close() {}
}
class Channel {
  readyState = 'open';
  onopen?: () => void;
  onclose?: () => void;
  onmessage?: (event: { data: string }) => void;
  send = vi.fn();
  constructor(readonly label: string) {}
}
const links: Link[] = [];
const peer = (id: string) => ({ peerId: id, name: id, color: '#333' });
const add = (id = 'a') => socket.receive({ type: 'peer_joined', peer: peer(id) });
const message = (senderId: string, targets = ['me']) => ({
  type: 'SYNC_NODE_ADD' as const,
  senderId,
  relayTargets: targets,
  logical: { id: 'n', name: 'n', type: 'server' },
  visual: { id: 'n', x: 0, y: 0 },
});
const ready = (id = 'a') =>
  socket.receive({
    type: 'relay',
    fromPeerId: id,
    data: { type: 'RELAY_READY', senderId: id, relayTargets: ['me'] },
  });
const decide = (allow: boolean) => manager.decideRelay(manager.relay.getState(), allow);
const send = () => {
  manager.sendSelection(['s']);
  manager.sendNodeDrag('s', 12, 14);
  manager.sendNodeDrop('s', 12, 14);
  manager.sendMutation({ type: 'SYNC_CLEAR_CANVAS' });
  manager.sendCursor(1, 2);
};
async function join() {
  await manager.joinRoom('room', 'host', '#111');
  socket.receive({ type: 'room_welcome', yourPeerId: 'me', isHost: true, peers: [], timeRemainingMs: 15000 });
}
beforeEach(async () => {
  vi.useFakeTimers();
  vi.stubGlobal('WebSocket', Socket);
  vi.stubGlobal('RTCPeerConnection', Link);
  await join();
});
afterEach(() => {
  manager.leaveRoom();
  links.length = 0;
  useAppStore.setState(initial, true);
  vi.unstubAllGlobals();
  vi.useRealTimers();
});
it('sends nothing when alone, during ICE negotiation, while awaiting consent or after rejection', () => {
  send();
  add();
  vi.advanceTimersByTime(3999);
  ready();
  send();
  expect(manager.relay.getState().decision).toBe('direct');
  vi.advanceTimersByTime(1);
  expect(manager.relay.getState().decision).toBe('pending');
  send();
  decide(false);
  add('b');
  vi.advanceTimersByTime(4100);
  send();
  expect(manager.relay.getState().decision).toBe('declined');
  expect(socket.relays).toEqual([]);
});
it('opens the reliable channel before sharing the snapshot and never relays a missing cursor channel', () => {
  add();
  links[0].open('unreliable');
  vi.advanceTimersByTime(350);
  expect(socket.relays).toEqual([]);
  const channel = links[0].open();
  links[0].state('connected');
  vi.advanceTimersByTime(4500);
  expect(channel.send).toHaveBeenCalledTimes(1);
  expect(JSON.parse(channel.send.mock.calls[0][0]).type).toBe('SYNC_SNAPSHOT');
  expect(manager.relay.getState().needed).toBe(false);
  expect(socket.relays).toEqual([]);
});
it.each([true, false])('requires both decisions and sends one fresh snapshot (remote first %s)', (first) => {
  add();
  links[0].state('failed');
  if (first) ready();
  expect(socket.relays).toEqual([]);
  useAppStore.setState({ activeDiagramId: 'current' });
  decide(true);
  if (!first) {
    send();
    expect(socket.relays.map((f) => f.type)).toEqual(['RELAY_READY']);
    ready();
  }
  ready();
  expect(socket.relays.map((f) => f.type)).toEqual(['RELAY_READY', 'SYNC_SNAPSHOT']);
  expect(socket.relays[1]).toMatchObject({ diagramId: 'current', relayTargets: ['a'] });
});
it('keeps a direct peer out of relay deliveries and returns to direct without another prompt', () => {
  add();
  add('b');
  const direct = links[0].open();
  links[1].state('failed');
  decide(true);
  ready('b');
  manager.sendNodeDrop('s', 1, 2);
  expect(socket.relays.at(-1)).toMatchObject({ type: 'SYNC_NODE_DROP', relayTargets: ['b'] });
  expect(direct.send).toHaveBeenCalledTimes(2);
  socket.receive({ type: 'relay', fromPeerId: 'b', data: message('b', ['a']) });
  expect(useAppStore.getState().logicalData.nodes).toHaveLength(0);
  const second = links[1].open();
  links[1].state('connected');
  const count = socket.relays.length;
  manager.sendNodeDrop('x', 1, 2);
  expect(second.send).toHaveBeenCalledTimes(2);
  expect(socket.relays.length).toBe(count);
  links[1].state('disconnected');
  expect(manager.relay.getState().decision).toBe('allowed');
});
it('invalidates the dialog when P2P recovers or the peer leaves', () => {
  add();
  vi.advanceTimersByTime(4000);
  const prompt = manager.relay.getState();
  const ch = links[0].open();
  manager.decideRelay(prompt, true);
  expect(manager.relay.getState().decision).toBe('direct');
  ch.onclose?.();
  expect(manager.relay.getState().decision).toBe('pending');
  socket.receive({ type: 'peer_left', peerId: 'a' });
  expect(manager.relay.getState().decision).toBe('direct');
  expect(socket.relays).toEqual([]);
});
it('does not apply unapproved or incorrectly addressed updates', () => {
  add();
  links[0].state('failed');
  ready();
  const data = message('a');
  socket.receive({ type: 'relay', fromPeerId: 'a', data });
  expect(useAppStore.getState().logicalData.nodes).toHaveLength(0);
  decide(true);
  socket.receive({ type: 'relay', fromPeerId: 'a', data });
  expect(useAppStore.getState().logicalData.nodes).toHaveLength(1);
});
it('revokes consent on leave and rejects old callbacks even with reused peer and room ids', async () => {
  add();
  const old = links[0].open();
  old.send.mockImplementation(() => {
    throw Error('channel lost');
  });
  manager.sendNodeDrop('x', 3, 4);
  const prompt = manager.relay.getState();
  expect(prompt.decision).toBe('pending');
  decide(true);
  manager.leaveRoom();
  await join();
  add();
  old.onopen?.();
  old.onclose?.();
  old.onmessage?.({ data: JSON.stringify(message('a')) });
  links[0].state('failed');
  expect(manager.relay.getState().decision).toBe('direct');
  vi.advanceTimersByTime(4000);
  manager.decideRelay(prompt, true);
  ready();
  send();
  expect(manager.relay.getState().decision).toBe('pending');
  expect(socket.relays).toEqual([]);
  expect(useAppStore.getState().logicalData.nodes).toHaveLength(0);
});
it('keeps an uninitialized guest from broadcasting previous workspace edits', async () => {
  manager.leaveRoom();
  await manager.joinRoom('guest-room', 'guest', '#111');
  socket.receive({
    type: 'room_welcome',
    yourPeerId: 'me',
    isHost: false,
    peers: [],
    timeRemainingMs: 15000,
  });
  add();
  const channel = links[0].open();
  send();
  expect(channel.send).not.toHaveBeenCalled();
  links[0].state('failed');
  ready();
  decide(true);
  send();
  expect(socket.relays.map((m) => m.type)).toEqual(['RELAY_READY']);
});
it('requires fresh mutual readiness after restoring and losing a direct connection', () => {
  add();
  const channel = links[0].open();
  links[0].state('failed');
  ready();
  decide(true);
  expect(socket.relays.map((m) => m.type)).toEqual(['RELAY_READY', 'SYNC_SNAPSHOT']);
  links[0].state('connected');
  expect(channel.send).toHaveBeenCalledTimes(2);
  links[0].state('disconnected');
  send();
  expect(socket.relays.map((m) => m.type)).toEqual(['RELAY_READY', 'SYNC_SNAPSHOT', 'RELAY_READY']);
  ready();
  expect(socket.relays.at(-1)?.type).toBe('SYNC_SNAPSHOT');
});
it('does not promote a missing or failed unreliable cursor channel to a relay', () => {
  add();
  links[0].open();
  manager.sendSelection(['a']);
  const cursor = links[0].open('unreliable');
  cursor.send.mockImplementation(() => {
    throw Error('backpressure');
  });
  manager.sendSelection(['b']);
  vi.advanceTimersByTime(4100);
  expect(cursor.send).toHaveBeenCalledOnce();
  expect(manager.relay.getState().needed).toBe(false);
  expect(socket.relays).toEqual([]);
});

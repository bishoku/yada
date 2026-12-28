import { it, expect, afterEach } from 'vitest';
import { useAppStore } from '../../store/useAppStore';
import { simulationClock } from '../../store/simulationClock';
import { playUntil, stops } from './playback';
const original = useAppStore.getState();
afterEach(() => {
  simulationClock.reset();
  useAppStore.setState(original, true);
});
it('groups parallel sequence steps by scheduled time', () => {
  const doc = original.logicalData;
  const logicalData = {
    ...doc,
    edges: [{ id: 'e', sourceId: 'a', targetId: 'b', isAsync: true }],
    sequences: ['a', 'b', 'c'].map((id) => ({ id, edgeId: 'e', stepNumber: 1, isAsync: true })),
  };
  const schedule = { start: 0, end: 100 };
  const result = stops({
    ...original,
    logicalData,
    schedules: { a: schedule, b: schedule, c: { start: 200, end: 300 } },
  });
  expect(result.map((s) => s.steps.length)).toEqual([2, 1]);
});
it('stops at the requested time even if a frame skips it and releases the clock', () => {
  useAppStore.setState({ schedules: { step: { start: 200, end: 300 } } });
  const s = useAppStore.getState();
  const off = playUntil(s, 'step');
  expect(simulationClock.reachStop(245)).toBe(true);
  expect(simulationClock.getTime()).toBe(200);
  expect(simulationClock.getIsPlaying()).toBe(false);
  off();
  s.startPlayback();
  simulationClock.setTime(245);
  expect(simulationClock.getTime()).toBe(245);
});

it('keeps the store and clock aligned when a scheduled pause coincides with a store sync', async () => {
  const { startSimulationLoop } = await import('../../store/playbackLoop');
  useAppStore.setState({ schedules: { step: { start: 200, end: 210 } }, playbackRate: 1 });
  const off = playUntil(useAppStore.getState(), 'step');
  let tick: FrameRequestCallback = () => {};
  const dispose = startSimulationLoop(1000, {
    request(fn) {
      tick = fn;
      return 1;
    },
    cancel() {},
  });
  try {
    tick(0);
    tick(245);
    expect(simulationClock.getTime()).toBe(200);
    expect(useAppStore.getState().currentTime).toBe(200);
    expect(useAppStore.getState().activeSequenceIds).toEqual(['step']);
  } finally {
    off();
    dispose();
  }
});
it('does not transfer a scheduled pause to manual playback', () => {
  useAppStore.setState({ schedules: { step: { start: 200, end: 300 } } });
  const s = useAppStore.getState();
  playUntil(s, 'step');
  s.pausePlayback();
  s.setCurrentTime(100);
  s.resumePlayback();
  expect(simulationClock.reachStop(250)).toBe(false);
  simulationClock.setTime(250);
  expect(simulationClock.getTime()).toBe(250);
  expect(simulationClock.getIsPlaying()).toBe(true);
});
it('resolves the target before a large frame can wrap to zero', async () => {
  const { startSimulationLoop } = await import('../../store/playbackLoop');
  useAppStore.setState({
    schedules: { step: { start: 180, end: 200 } },
    playbackRate: 2,
    loopPlayback: true,
  });
  const off = playUntil(useAppStore.getState(), 'step');
  let tick: FrameRequestCallback = () => {};
  const dispose = startSimulationLoop(200, {
    request(fn) {
      tick = fn;
      return 1;
    },
    cancel() {},
  });
  try {
    tick(0);
    tick(150);
    expect(useAppStore.getState()).toMatchObject({
      isPlaying: false,
      currentTime: 180,
      loopPlayback: true,
      playbackRate: 2,
    });
  } finally {
    off();
    dispose();
  }
});
it('lets the editor seek past a pending stop without desynchronizing the clock', () => {
  useAppStore.setState({ schedules: { step: { start: 200, end: 300 } } });
  const s = useAppStore.getState();
  playUntil(s, 'step');
  s.setCurrentTime(250);
  expect(simulationClock.reachStop(260)).toBe(false);
  expect(useAppStore.getState().currentTime).toBe(250);
  expect(simulationClock.getTime()).toBe(250);
});

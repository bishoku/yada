import { activeSequencesAt } from '../playbackModel';
import { StateCreator } from 'zustand';
import { AppState, SequenceStep, TimelineTiming } from '../../types';
import { simulationClock } from '../simulationClock';
import { collabManager } from '../../services/collab/CollabManager';

export interface TimelineSlice {
  isPlaying: boolean;
  currentTime: number;
  playbackRate: number;
  activeSequenceIds: string[];
  selectedSequenceId: string | null;
  timelineOpen: boolean;
  timelineHeight: number;
  loopPlayback: boolean;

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
  toggleTimeline: () => void;
  setTimelineHeight: (height: number) => void;
}

export const createTimelineSlice: StateCreator<AppState, [], [], TimelineSlice> = (set, get) => ({
  isPlaying: false,
  currentTime: 0,
  playbackRate: 1,
  activeSequenceIds: [],
  selectedSequenceId: null,
  timelineOpen: false,
  timelineHeight: 240,
  loopPlayback: true,

  startPlayback: () => {
    simulationClock.cancelStop();
    simulationClock.setTime(0);
    simulationClock.setIsPlaying(true);
    set({ isPlaying: true, currentTime: 0, activeSequenceIds: activeSequencesAt(get().schedules, 0), selectedSequenceId: null });
  },
  resumePlayback: () => {
    simulationClock.cancelStop();
    simulationClock.setIsPlaying(true);
    set({ isPlaying: true, currentTime: simulationClock.getTime(), activeSequenceIds: activeSequencesAt(get().schedules, simulationClock.getTime()) });
  },
  pausePlayback: () => {
    simulationClock.setIsPlaying(false);
    set({ isPlaying: false, currentTime: simulationClock.getTime(), activeSequenceIds: activeSequencesAt(get().schedules, simulationClock.getTime()) });
  },
  stopPlayback: () => {
    simulationClock.reset();
    set({ isPlaying: false, currentTime: 0, activeSequenceIds: [] });
  },
  toggleLoopPlayback: () => set((state) => ({ loopPlayback: !state.loopPlayback })),
  
  setCurrentTime: (time) => {
    simulationClock.cancelStop();
    simulationClock.setTime(time);
    set((state) => {
      const activeSequenceIds = activeSequencesAt(state.schedules, time);

      return {
        currentTime: time,
        activeSequenceIds
      };
    });
  },
  
  setPlaybackRate: (rate) => set({ playbackRate: rate }),
  setSelectedSequenceId: (id) => set({ selectedSequenceId: id }),

  addSequenceStep: (step, timing) => {
    collabManager.sendMutation({ type: 'SYNC_SEQUENCE_ADD', step, timing });
    set((state) => {
      const sequences = [...state.logicalData.sequences, step];
      const timelines = { ...state.visualData.timelines, [timing.sequenceId]: timing };
      return {
        logicalData: { ...state.logicalData, sequences },
        visualData: { ...state.visualData, timelines },
        isDirty: true
      };
    });
  },

  updateSequenceTiming: (seqId, duration, delay) => {
    collabManager.sendMutation({ type: 'SYNC_SEQUENCE_TIMING', seqId, duration, delay });
    set((state) => {
      const timing = state.visualData.timelines[seqId] || { sequenceId: seqId, duration: 1000, delay: 0 };
      const updatedTiming = { ...timing, duration, delay };
      const timelines = { ...state.visualData.timelines, [seqId]: updatedTiming };
      return {
        visualData: { ...state.visualData, timelines },
        isDirty: true
      };
    });
  },

  updateSequenceProcess: (seqId, text, duration) => {
    collabManager.sendMutation({
      type: 'SYNC_SEQUENCE_UPDATE',
      seqId,
      timingUpdates: { internalProcess: text ? { text, duration } : undefined }
    });
    set((state) => {
      const timing = state.visualData.timelines[seqId] || { sequenceId: seqId, duration: 1000, delay: 0 };
      const updatedTiming = {
        ...timing,
        internalProcess: text ? { text, duration } : undefined
      };
      const timelines = { ...state.visualData.timelines, [seqId]: updatedTiming };
      return {
        visualData: { ...state.visualData, timelines },
        isDirty: true
      };
    });
  },

  deleteSequenceStep: (seqId) => {
    collabManager.sendMutation({ type: 'SYNC_SEQUENCE_DELETE', seqId });
    set((state) => {
      const sequences = state.logicalData.sequences.filter((s) => s.id !== seqId);
      const timelines = { ...state.visualData.timelines };
      delete timelines[seqId];
      
      const selectedSequenceId = state.selectedSequenceId === seqId ? null : state.selectedSequenceId;
      const activeSequenceIds = state.activeSequenceIds.filter((id) => id !== seqId);
      
      return {
        logicalData: { ...state.logicalData, sequences },
        visualData: { ...state.visualData, timelines },
        selectedSequenceId,
        activeSequenceIds,
        isDirty: true
      };
    });
  },

  setSequenceStepOrder: (seqId, stepNumber) => {
    collabManager.sendMutation({
      type: 'SYNC_SEQUENCE_UPDATE',
      seqId,
      stepUpdates: { stepNumber }
    });
    set((state) => {
      const sequences = state.logicalData.sequences.map((s) => 
        s.id === seqId ? { ...s, stepNumber } : s
      );
      return {
        logicalData: { ...state.logicalData, sequences },
        isDirty: true
      };
    });
  },

  setSequenceStepRoundTrip: (seqId, isRoundTrip) => {
    collabManager.sendMutation({
      type: 'SYNC_SEQUENCE_UPDATE',
      seqId,
      stepUpdates: { isRoundTrip }
    });
    set((state) => {
      const sequences = state.logicalData.sequences.map((s) => 
        s.id === seqId ? { ...s, isRoundTrip } : s
      );
      return {
        logicalData: { ...state.logicalData, sequences },
        isDirty: true
      };
    });
  },

  setSequenceStepAnimationMode: (seqId, mode, particleCount) => {
    collabManager.sendMutation({
      type: 'SYNC_SEQUENCE_UPDATE',
      seqId,
      stepUpdates: { isRoundTrip: mode === 'roundTrip' },
      timingUpdates: {
        animationMode: mode,
        ...(mode === 'repeat' && particleCount !== undefined ? { repeatParticleCount: particleCount } : {})
      }
    });
    set((state) => {
      const sequences = state.logicalData.sequences.map((s) =>
        s.id === seqId ? {
          ...s,
          isRoundTrip: mode === 'roundTrip',
        } : s
      );

      const existingTiming = state.visualData.timelines[seqId] || {
        sequenceId: seqId,
        duration: 1000,
        delay: 0,
      };

      const timelines = {
        ...state.visualData.timelines,
        [seqId]: {
          ...existingTiming,
          animationMode: mode,
          ...(mode === 'repeat' && particleCount !== undefined ? { repeatParticleCount: particleCount } : {}),
        }
      };

      return {
        logicalData: { ...state.logicalData, sequences },
        visualData: { ...state.visualData, timelines },
        isDirty: true
      };
    });
  },

  toggleSequenceAsync: (seqId) => {
    const target = get().logicalData.sequences.find((s) => s.id === seqId);
    if (target) {
      collabManager.sendMutation({
        type: 'SYNC_SEQUENCE_UPDATE',
        seqId,
        stepUpdates: { isAsync: !target.isAsync }
      });
    }
    set((state) => {
      const sequences = state.logicalData.sequences.map((s) => 
        s.id === seqId ? { ...s, isAsync: !s.isAsync } : s
      );
      return {
        logicalData: { ...state.logicalData, sequences },
        isDirty: true
      };
    });
  },

  toggleTimeline: () => set((state) => ({ timelineOpen: !state.timelineOpen })),
  setTimelineHeight: (height) => set({ timelineHeight: height })
});

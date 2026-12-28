import { useEffect, useRef, useState } from 'react';
import type { AppState, ChatSource, ChatMessage } from '../../types';
import { useAppStore } from '../../store/useAppStore';
import { simulationClock } from '../../store/simulationClock';
import {
  clearChatMemory,
  loadChatMemory,
  message,
  runChat,
  saveChatMemory,
  type Answer,
} from '../../services/ai/aiAgentService';
import { activeProfile } from '../../services/ai/profiles';
import { prepare } from '../../services/ai/changes';
import { summary } from '../../services/ai/context';
import { playUntil, seek, stops } from '../../services/ai/playback';
import { focus } from './canvasBridge';

const state = useAppStore.getState;
let writes = Promise.resolve();
type Pending = { answer: Answer; base: AppState };
type Guide = { groups: ReturnType<typeof stops>; index: number };
export function valid(base: AppState) {
  const now = state();
  return (
    !now.isCollabActive &&
    now.currentWorkspace?.path === base.currentWorkspace?.path &&
    now.activeDiagramId === base.activeDiagramId
  );
}
export function unchanged(base: AppState) {
  return valid(base) && state().logicalData === base.logicalData && state().visualData === base.visualData;
}
export function useChat(path: string, id: string, tr: boolean) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState(''),
    [partial, setPartial] = useState('');
  const [pending, setPending] = useState<Pending>();
  const [error, setError] = useState('');
  const [guide, setGuide] = useState<Guide>();
  const [retry, setRetry] = useState<() => void>();
  const controller = useRef<AbortController | null>(null);
  const cancelPlayback = useRef<() => void>(() => {});
  const history = useRef<ChatMessage[]>([]);
  const stale = tr ? 'Diyagram değişti. İsteği tekrarlayın.' : 'Diagram changed. Please retry.';
  const refreshed = tr
    ? 'Diyagram değişti. Güncel planı kontrol edin.'
    : 'Diagram changed. Review the updated plan.';
  const cancel = () => {
    controller.current?.abort();
    controller.current = null;
    setBusy(false);
    setStatus('');
    setPartial('');
  };
  function resetPlayback() {
    cancelPlayback.current();
    cancelPlayback.current = () => {};
    setGuide(undefined);
  }
  useEffect(() => {
    let alive = true;
    const start = history.current;
    void writes
      .then(() => loadChatMemory(path, id))
      .then((mem) => {
        if (!alive || start !== history.current) return;
        history.current = mem.shortTermMessages;
        setMessages(history.current);
        setReady(true);
      });
    const off = useAppStore.subscribe((now, prev) => {
      if (now.isCollabActive || now.activeDiagramId !== id || now.currentWorkspace?.path !== path) {
        controller.current?.abort();
        cancelPlayback.current();
        return;
      }
      if (now.llmPreferences !== prev.llmPreferences && !activeProfile(now.llmPreferences).toolCalling) {
        setPending(undefined);
        resetPlayback();
      }
      if (now.logicalData !== prev.logicalData || now.visualData.timelines !== prev.visualData.timelines)
        resetPlayback();
      if (
        now.isPlaying ||
        now.currentTime !== prev.currentTime ||
        now.selectedSequenceId !== prev.selectedSequenceId
      )
        setGuide(undefined);
    });
    return () => {
      alive = false;
      off();
      controller.current?.abort();
      cancelPlayback.current();
    };
  }, [path, id]);
  function clear() {
    cancel();
    resetPlayback();
    setPending(undefined);
    setRetry(undefined);
    setError('');
    history.current = [];
    setMessages([]);
    setReady(true);
    writes = writes.then(() => clearChatMemory(path, id));
  }
  function save(next: ChatMessage[]) {
    history.current = next;
    setMessages(next);
    const diagramSummary = summary(state().logicalData);
    writes = writes.then(() => saveChatMemory(path, id, { shortTermMessages: next, diagramSummary }));
  }
  function go(groups: Guide['groups'], index: number) {
    const group = groups[index];
    if (!group) return;
    seek(state(), group.steps[0].id);
    setGuide({ groups, index });
  }
  function narrate(explanations: { id: string; text: string }[] = []) {
    resetPlayback();
    const groups = stops(state());
    if (!groups.length) throw Error(tr ? 'Önce bir akış oluşturun.' : 'Create a flow first.');
    for (const group of groups)
      for (const step of group.steps) {
        const note = explanations.find((e) => e.id === step.id)?.text;
        if (note) step.text += ' — ' + note;
      }
    go(groups, 0);
  }
  function act(action: NonNullable<Answer['action']>) {
    resetPlayback();
    const s = state(),
      key = String(action.args.id ?? '');
    switch (action.name) {
      case 'focus_elements':
      case 'highlight_elements':
        focus(s, key);
        break;
      case 'explain_steps':
        narrate(action.args.steps as { id: string; text: string }[]);
        break;
      case 'seek_simulation':
        seek(s, key);
        break;
      case 'pause_simulation':
        s.pausePlayback();
        break;
      case 'play_simulation':
        if (!s.logicalData.sequences.length)
          throw Error(tr ? 'Önce bir akış oluşturun.' : 'Create a flow first.');
        if (key) cancelPlayback.current = playUntil(s, key);
        else if (action.args.action === 'resume') s.resumePlayback();
        else s.startPlayback();
    }
  }
  function commit({ base, answer }: Pending) {
    if (
      !unchanged(base) ||
      state().isReadOnly ||
      !answer.plan ||
      !activeProfile(state().llmPreferences).toolCalling
    )
      throw Error(stale);
    const { logical, visual, effects } = answer.plan;
    resetPlayback();
    if (
      state().isPlaying ||
      base.logicalData.sequences.length !== logical.sequences.length ||
      JSON.stringify(base.logicalData.sequences) !== JSON.stringify(logical.sequences) ||
      JSON.stringify(base.visualData.timelines) !== JSON.stringify(visual.timelines)
    ) {
      state().stopPlayback();
      state().setSelectedSequenceId(null);
    }
    state().updateDiagramFromAi(logical, visual);
    return {
      ...answer.reply,
      text: (tr ? 'Uygulandı' : 'Applied') + '\n' + effects.map((e) => '- ' + e).join('\n'),
    };
  }
  // Never reuse a prepared document after an edit. Recalculate cascades locally
  // and bind the new confirmation to this exact revision, without another API call.
  function review(answer: Answer, base: AppState, changed = false, approved = false) {
    const plan = answer.plan!;
    const latest = state();
    if (!valid(base) || latest.isReadOnly) throw Error(stale);
    const next = changed
      ? {
          ...plan,
          ...prepare(
            { logical: latest.logicalData, visual: latest.visualData },
            plan.operations,
            latest.libraryComponents.map((c) => c.componentId),
            tr,
          ),
        }
      : plan;
    if (approved && next.scope === plan.scope)
      return commit({ base: latest, answer: { ...answer, plan: next } });
    const reply = {
      ...answer.reply,
      text: [
        (next.complex ? 'Plan' : tr ? 'Onay' : 'Confirm') +
          ' · ' +
          (latest.diagrams.find((d) => d.id === id)?.name ?? id),
        ...(changed ? [refreshed] : []),
        next.description,
        ...next.effects.map((e) => '- ' + e),
      ].join('\n'),
    };
    setPending({ base: latest, answer: { ...answer, plan: next } });
    return reply;
  }
  function decide(approved: boolean) {
    if (!pending || !valid(pending.base)) return;
    setPending(undefined);
    try {
      if (approved && !unchanged(pending.base)) {
        const reply = review(pending.answer, pending.base, true, true);
        save([...history.current.slice(0, -1), reply]);
        return;
      }
      const result = approved
        ? commit(pending)
        : message('assistant', tr ? 'Plan iptal edildi.' : 'Plan cancelled.');
      save([...history.current.slice(0, -1), result]);
    } catch {
      setError(stale);
    }
  }
  async function send(text: string, selection: string[], refs: ChatSource[]) {
    if (!ready || controller.current || !text.trim()) return;
    const base = state();
    if (base.isCollabActive || base.currentWorkspace?.path !== path || base.activeDiagramId !== id) return;
    const request = new AbortController();
    controller.current = request;
    const user = { ...message('user', text), sources: refs };
    const prior = history.current;
    setMessages([...prior, user]);
    setBusy(true);
    setError('');
    setPending(undefined);
    setRetry(undefined);
    setPartial('');
    const profile = activeProfile(base.llmPreferences);
    try {
      const answer = await runChat({
        profile,
        state: base,
        selection,
        refs,
        time: simulationClock.getTime(),
        messages: prior,
        text,
        signal: request.signal,
        onText: (value) => {
          if (!request.signal.aborted) setPartial(value);
        },
        onStatus: (value) => {
          if (!request.signal.aborted)
            setStatus(
              value === 'search_workspace'
                ? tr
                  ? 'Çalışma alanı aranıyor…'
                  : 'Searching workspace…'
                : value === 'get_flow' || value.includes('simulation')
                  ? tr
                    ? 'Akış inceleniyor…'
                    : 'Inspecting flow…'
                  : tr
                    ? 'Diyagram inceleniyor…'
                    : 'Inspecting diagram…',
            );
        },
      });
      if (request.signal.aborted || !valid(base)) return;
      if ((answer.action || answer.plan) && !activeProfile(state().llmPreferences).toolCalling)
        throw Error(tr ? 'Tool Calling kapalı.' : 'Tool Calling disabled.');
      if (answer.action && !unchanged(base)) throw Error(stale);
      let reply = answer.reply;
      if (answer.plan) {
        if (base.isReadOnly) throw Error(tr ? 'Salt okunur' : 'Read-only');
        const changed = !unchanged(base);
        if (changed || answer.plan.confirm || pending) reply = review(answer, base, changed);
        else reply = commit({ base, answer });
      }
      if (answer.action) act(answer.action);
      save([...prior, user, reply]);
    } catch (e) {
      if (request.signal.aborted || !valid(base)) return;
      setError(e instanceof Error ? e.message : String(e));
      setRetry(() => () => send(text, selection, refs));
    } finally {
      if (controller.current === request) cancel();
    }
  }
  return {
    messages,
    ready,
    busy,
    status,
    partial,
    pending,
    error,
    setError,
    guide,
    go,
    narrate,
    resetPlayback,
    clear,
    send,
    decide,
    retry,
    stop: () => {
      cancel();
      setError(tr ? 'İstek durduruldu.' : 'Request stopped.');
    },
  };
}

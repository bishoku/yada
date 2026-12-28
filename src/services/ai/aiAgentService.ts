import type { ChatSource, ChatMemory, ChatMessage } from '../../types';
import { StorageService } from '../storage';
import { request, Turn, Profile, Call } from './provider';
import { prompt, toolset } from './systemPrompt';
import { workspaceContext, Snapshot, history, summary } from './context';
import { prepare } from './changes';
/**
 * Returns the storage path for a diagram's chat memory.
 */
export function getChatMemoryPath(workspacePath: string, diagramId: string): string {
  const cleanWs = workspacePath.replace(/\/+$/, '');
  return `${cleanWs}/diagrams/${diagramId}_chat_memory.json`;
}

/**
 * Loads chat memory from storage.
 */
export async function loadChatMemory(workspacePath: string, diagramId: string): Promise<ChatMemory> {
  const memoryPath = getChatMemoryPath(workspacePath, diagramId);
  try {
    const rawContent = await StorageService.read_text_file(memoryPath);
    if (rawContent && rawContent.trim()) {
      const parsed = JSON.parse(rawContent);
      return {
        diagramSummary: typeof parsed.diagramSummary === 'string' ? parsed.diagramSummary : '',
        shortTermMessages: Array.isArray(parsed.shortTermMessages)
          ? parsed.shortTermMessages.filter(
              (m: ChatMessage) =>
                m &&
                typeof m.id === 'string' &&
                typeof m.timestamp === 'string' &&
                typeof m.text === 'string' &&
                ['assistant', 'user', 'system'].includes(m.sender) &&
                (m.coverage === undefined || typeof m.coverage === 'string') &&
                (m.sources === undefined ||
                  (Array.isArray(m.sources) &&
                    m.sources.every(
                      (s) =>
                        s &&
                        typeof s.diagramId === 'string' &&
                        typeof s.diagramName === 'string' &&
                        [s.id, s.name, s.details].every((v) => v === undefined || typeof v === 'string'),
                    ))),
            )
          : [],
      };
    }
  } catch {
    // Memory file doesn't exist yet or failed to read
  }

  return {
    diagramSummary: '',
    shortTermMessages: [],
  };
}

/**
 * Saves chat memory to storage.
 */
export async function saveChatMemory(
  workspacePath: string,
  diagramId: string,
  memory: ChatMemory,
): Promise<void> {
  const memoryPath = getChatMemoryPath(workspacePath, diagramId);
  try {
    const content = JSON.stringify(memory, null, 2);
    await StorageService.save_text_file(memoryPath, content);
  } catch (err) {
    console.warn('[AiAgentService] Failed to save chat memory:', err);
  }
}

/**
 * Clears chat memory for a diagram.
 */
export async function clearChatMemory(workspacePath: string, diagramId: string): Promise<void> {
  const memoryPath = getChatMemoryPath(workspacePath, diagramId);
  try {
    await StorageService.delete_file(memoryPath);
  } catch {
    // Some storage adapters can write files but cannot delete them.
    await saveChatMemory(workspacePath, diagramId, { diagramSummary: '', shortTermMessages: [] });
  }
}

export function message(sender: ChatMessage['sender'], text: string): ChatMessage {
  return { sender, text, id: crypto.randomUUID(), timestamp: new Date().toISOString() };
}
function validate(call: Call) {
  const spec = toolset.find((t) => t.name === call.name)?.parameters;
  if (!spec || !call.args || Array.isArray(call.args) || typeof call.args !== 'object')
    throw Error('Unknown tool');
  for (const key of spec.required ?? []) if (!call.args[key]) throw Error('Missing ' + key);
  for (const [k, v] of Object.entries(call.args)) {
    if (!Object.prototype.hasOwnProperty.call(spec.properties, k)) throw Error('Unexpected argument: ' + k);
    if (k === 'steps' || k === 'operations') {
      if (!Array.isArray(v)) throw Error('Invalid list');
    } else if (typeof v !== 'string' || (!v.trim() && k !== 'query')) throw Error('Invalid ' + k);
  }
}
export type Plan = ReturnType<typeof prepare> & { description: string; operations: unknown };
export interface Answer {
  reply: ChatMessage;
  plan?: Plan;
  action?: Call;
}
export async function runChat(params: {
  state: Snapshot;
  profile: Profile;
  selection: string[];
  refs: ChatSource[];
  time: number;
  messages: ChatMessage[];
  text: string;
  signal: AbortSignal;
  onText: (s: string) => void;
  onStatus: (s: string) => void;
}): Promise<Answer> {
  const { state, profile, messages, signal, onText, selection, time } = params;
  const ctx = workspaceContext(state, selection, time, signal);
  const tr = state.language === 'tr';
  const refs = [...params.refs];
  const last = messages[messages.length - 1];
  if (
    !refs.length &&
    !selection.length &&
    profile.toolCalling &&
    last?.sources?.length &&
    /\b(it|its|that|those|these|onun|peki|bunu|onu|buraya|bunlar|bunları|orada)\b/i.test(params.text)
  )
    refs.push(...last.sources.slice(0, 6));
  const details = await Promise.all(refs.map((ref) => ctx.reference(ref)));
  const missingSource = details.some((d) => 'unavailable' in d);
  const doc = state.logicalData;
  if (doc.nodes.length > 100 || doc.edges.length > 120) ctx.markPartial();
  const focus = doc.nodes.filter((n) => selection.includes(n.id));
  const notes = selection.map((id) => state.visualData.annotations?.[id]).filter(Boolean);
  const flow = doc.sequences.find((s) => s.id === state.selectedSequenceId);
  const activeSteps = doc.sequences.filter((s) => {
    const span = state.schedules[s.id];
    return span && span.start <= time && time < span.end;
  });
  const nearby = doc.edges.filter((e) => selection.some((id) => [e.id, e.sourceId, e.targetId].includes(id)));
  const payload = {
    activeDiagramId: ctx.active,
    name: ctx.diagramName(ctx.active),
    selection,
    step: flow,
    activeSteps,
    time,
    focus,
    notes,
    nearby,
    details,
    summary: summary(doc),
  };
  const local = profile.provider === 'ollama';
  // Conservative estimates for unknown context windows. Reserve space for the system prompt, tool schemas, results and answer.
  const estimatedWindow = profile.contextWindow ?? (local ? 8192 : 24576);
  const system = prompt(profile.toolCalling);
  const schemaCost = profile.toolCalling ? JSON.stringify(toolset).length : 0;
  const inputBudget = Math.max(
    3000,
    (estimatedWindow - 2048) * 3 - schemaCost - system.length - params.text.length,
  );
  const bounded = (value: unknown, size: number) => {
    const str = JSON.stringify(value);
    if (str.length <= size) return str;
    ctx.markPartial();
    return str.slice(0, size) + ' … [partial]';
  };
  const context = bounded(payload, Math.min(18000, Math.floor(inputBudget * 0.55)));
  const turns: Turn[] = history(messages, Math.max(0, Math.floor(inputBudget * 0.7) - context.length)).map(
    (m) => ({ role: m.sender === 'user' ? 'user' : 'assistant', text: m.text }),
  );
  turns.push({ role: 'user', text: 'Current data:\n' + context + '\nUser request:\n' + params.text });
  let remaining = Math.floor(inputBudget * 0.3);
  for (let round = 0; round < 8; round++) {
    signal.throwIfAborted();
    const turn = await request(profile, system, turns, signal, onText);
    signal.throwIfAborted();
    const calls = turn.calls ?? [];
    const answer = (text: string): Answer => ({ reply: { ...message('assistant', text), ...ctx.result() } });
    if (!calls.length) {
      const text = turn.text.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
      if (!text) throw Error(tr ? 'Boş yanıt' : 'Empty response');
      return answer(text);
    }
    if (calls.length > 16) throw Error('Tool limit');
    calls.forEach(validate);
    const actions = calls.filter((c) =>
      [
        'propose_changes',
        'play_simulation',
        'pause_simulation',
        'seek_simulation',
        'focus_elements',
        'highlight_elements',
        'explain_steps',
      ].includes(c.name),
    );
    if (actions.length) {
      const question =
        /(?:ne olur|ne değişir|ne etkilenir|neden|hangi|what (?:if|happens|would)|how (?:does|would)|explain (?:why|how)|açıkla(?:r m[ıi]s[ıi]n)?|analiz et)/i.test(
          params.text,
        ) ||
        (/\?\s*$/.test(params.text) &&
          !/(can you|could you|yapar m|ekler m|siler m|bağlar m|oluşturur m|düzenler m|değiştirir m|oynatır m|anlatır m)/i.test(
            params.text,
          ));
      if (
        question &&
        actions.some((c) =>
          ['propose_changes', 'play_simulation', 'seek_simulation', 'pause_simulation'].includes(c.name),
        )
      )
        return answer(
          tr
            ? 'İşlem yapılmadı. Lütfen istenen değişikliği açıkça belirtin.'
            : 'No action taken. Please specify the requested change.',
        );
      if (calls.length !== 1) throw Error('Expected one final action');
      const action = actions[0],
        args = action.args;
      if (action.name === 'propose_changes') {
        if (args.diagramId !== ctx.active) throw Error('Wrong diagram');
        if (missingSource)
          return answer(
            tr
              ? 'Kaynak değişti veya okunamadı. Lütfen yeniden seçin.'
              : 'Source unavailable. Please select it again.',
          );
        const plan = prepare(
          ctx.activeData,
          args.operations,
          state.libraryComponents.map((c) => c.componentId),
          tr,
        );
        return {
          ...answer(String(args.message)),
          plan: { ...plan, operations: args.operations, description: String(args.message) },
        };
      }
      if (
        action.name === 'explain_steps' &&
        Array.isArray(args.steps) &&
        args.steps.some(
          (s) =>
            !s ||
            typeof s.text !== 'string' ||
            typeof s.id !== 'string' ||
            !doc.sequences.some((step) => step.id === s.id),
        )
      )
        throw Error('Invalid step');
      if (
        action.name === 'play_simulation' &&
        args.action &&
        !['restart', 'resume'].includes(String(args.action))
      )
        throw Error('Invalid playback');
      if (
        ['seek_simulation', 'play_simulation'].includes(action.name) &&
        args.id !== undefined &&
        !doc.sequences.some((s) => s.id === args.id)
      )
        throw Error('Unknown step');
      return {
        ...answer(turn.text || (tr ? 'Simülasyon veya görünüm güncellendi.' : 'Playback or view updated.')),
        action,
      };
    }
    turn.results = [];
    for (const call of calls) {
      params.onStatus(call.name);
      signal.throwIfAborted();
      if (remaining <= 0) throw Error(tr ? 'Aramayı daraltın.' : 'Narrow the search.');
      const result = await ctx.read(call.name, call.args as Record<string, string>);
      const value = bounded(result, Math.min(8000, remaining));
      remaining -= value.length;
      turn.results.push(value);
    }
    turns.push(turn);
    if (profile.streaming) onText('');
  }
  throw Error(tr ? 'Araç çağrı sınırına ulaşıldı.' : 'Tool call limit reached.');
}

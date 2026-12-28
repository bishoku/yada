import { activeProfile } from './profiles';
import { decryptCredential } from './cryptoVault';
import { toolset } from './systemPrompt';
export type Profile = ReturnType<typeof activeProfile>;
export type Call = { name: string; args: Record<string, unknown>; id: string };
type Wire = Record<string, any>;
export type Turn = {
  role: 'user' | 'assistant';
  text: string;
  calls?: Call[];
  results?: string[];
  parts?: Wire[];
};
const urls = {
  openai: 'https://api.openai.com/v1',
  openrouter: 'https://openrouter.ai/api/v1',
  custom: '',
  ollama: 'http://localhost:11434/v1',
  anthropic: 'https://api.anthropic.com/v1',
  gemini: 'https://generativelanguage.googleapis.com/v1beta',
};

function messages(turns: Turn[], anthropic: boolean, gemini: boolean) {
  const out: Wire[] = [];
  for (const t of turns) {
    const calls = t.calls ?? [];
    if (gemini) {
      out.push({ role: t.role === 'assistant' ? 'model' : 'user', parts: t.parts ?? [{ text: t.text }] });
      if (t.results)
        out.push({
          role: 'user',
          parts: calls.map((c, i) => ({
            functionResponse: {
              name: c.name,
              ...(c.id ? { id: c.id } : {}),
              response: { result: t.results![i] },
            },
          })),
        });
    } else if (anthropic) {
      out.push({ role: t.role, content: t.parts ?? t.text });
      if (t.results)
        out.push({
          role: 'user',
          content: calls.map((c, i) => ({ type: 'tool_result', tool_use_id: c.id, content: t.results![i] })),
        });
    } else {
      const message: Wire = { role: t.role, content: t.text };
      if (calls.length)
        message.tool_calls = calls.map((c) => ({
          type: 'function',
          id: c.id,
          function: { name: c.name, arguments: JSON.stringify(c.args) },
        }));
      out.push(message);
      t.results?.forEach((content, i) => out.push({ role: 'tool', tool_call_id: calls[i].id, content }));
    }
  }
  return out;
}

async function* events(response: Response) {
  if (!response.body) throw Error('Empty stream');
  const reader = response.body.getReader(),
    decoder = new TextDecoder();
  let buffer = '';
  try {
    for (;;) {
      const { value, done } = await reader.read();
      buffer += decoder.decode(value, { stream: !done });
      const lines = buffer.split('\n');
      buffer = done ? '' : lines.pop()!;
      for (const line of lines) {
        if (!line.startsWith('data:')) continue;
        const data = line.slice(5).trim();
        if (data === '[DONE]') return;
        if (data) yield JSON.parse(data) as Wire;
      }
      if (done) return;
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
}

export async function request(
  profile: Profile,
  system: string,
  turns: Turn[],
  signal: AbortSignal,
  onText: (text: string) => void,
): Promise<Turn> {
  const { provider, model, toolCalling, streaming } = profile;
  const key = await decryptCredential(profile.apiKey);
  const base = profile.apiUrl || urls[provider];
  const anthropic = provider === 'anthropic',
    gemini = provider === 'gemini';
  if (!key && provider !== 'ollama' && !['localhost', '127.0.0.1', '[::1]'].includes(new URL(base).hostname))
    throw Error('API key required');
  if (!base || !model) throw Error('Check API URL / model');
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  const history = messages(turns, anthropic, gemini);
  let endpoint = base,
    body: Wire;
  if (anthropic) {
    if (!base.endsWith('/messages')) endpoint += '/messages';
    Object.assign(headers, {
      'anthropic-version': '2023-06-01',
      'anthropic-dangerous-direct-browser-access': 'true',
      'x-api-key': key,
    });
    body = { model, system, messages: history, max_tokens: 8192, stream: streaming };
    if (toolCalling)
      body.tools = toolset.map(({ name, description, parameters }) => ({
        name,
        description,
        input_schema: parameters,
      }));
  } else if (gemini) {
    endpoint += '/models/' + model + (streaming ? ':streamGenerateContent?alt=sse' : ':generateContent');
    headers['x-goog-api-key'] = key;
    body = { system_instruction: { parts: [{ text: system }] }, contents: history };
    if (toolCalling) body.tools = [{ functionDeclarations: toolset }];
  } else {
    if (!base.endsWith('/chat/completions')) endpoint += '/chat/completions';
    if (key) headers.Authorization = 'Bearer ' + key;
    body = { model, messages: [{ role: 'system', content: system }, ...history], stream: streaming };
    if (toolCalling) body.tools = toolset.map((fn) => ({ type: 'function', function: fn }));
  }
  const response = await fetch(endpoint, { method: 'POST', headers, body: JSON.stringify(body), signal });
  if (!response.ok) {
    const reason = (await response.text().catch(() => '')).split(key || '\0').join('***');
    throw Error(
      provider +
        ' HTTP ' +
        response.status +
        ' · ' +
        (reason.match(/stream/i)
          ? 'Streaming'
          : reason.match(/tool|function/i)
            ? 'Tool Calling'
            : [toolCalling ? 'Tool Calling' : '', streaming ? 'Streaming' : ''].filter(Boolean).join(' / ')) +
        ' ' +
        reason.slice(0, 220),
    );
  }
  let text = '',
    finished = false;
  const parts: Wire[] = [],
    raw: Wire[] = [];
  const append = (chunk: string) => {
    if (typeof chunk === 'string') {
      text += chunk;
      if (streaming) onText(text);
    }
  };
  function consume(data: Wire) {
    if (data.error) throw Error(data.error.message ?? 'Provider error');
    if (gemini) {
      const candidate = data.candidates?.[0];
      for (const part of candidate?.content?.parts ?? []) {
        parts.push(part);
        if (part.functionCall) raw.push(part.functionCall);
        if (part.text && !part.thought) append(part.text);
      }
      if (candidate?.finishReason) finished = candidate.finishReason === 'STOP';
    } else if (anthropic) {
      if (!streaming) {
        for (const block of data.content ?? []) {
          parts.push(block);
          if (block.type === 'text') append(block.text);
        }
        finished = ['end_turn', 'tool_use', 'stop_sequence'].includes(data.stop_reason);
      } else if (data.type === 'content_block_start') {
        parts[data.index] = data.content_block;
        if (data.content_block.type === 'text') append(data.content_block.text);
      } else if (data.type === 'content_block_delta') {
        const part = parts[data.index],
          d = data.delta;
        if (d.type === 'text_delta') {
          part.text += d.text;
          append(d.text);
        }
        if (d.type === 'input_json_delta') part.json = (part.json ?? '') + d.partial_json;
      } else if (data.type === 'message_delta')
        finished = ['end_turn', 'tool_use', 'stop_sequence'].includes(data.delta.stop_reason);
    } else {
      const choice = data.choices?.[0],
        msg = choice?.delta ?? choice?.message;
      if (msg?.content) append(msg.content);
      for (const tool of msg?.tool_calls ?? []) {
        const index = tool.index ?? raw.length;
        const c = (raw[index] ??= { id: '', name: '', json: '' });
        c.id += tool.id ?? '';
        c.name += tool.function?.name ?? '';
        c.json += tool.function?.arguments ?? '';
      }
      if (choice?.finish_reason) finished = ['stop', 'tool_calls'].includes(choice.finish_reason);
    }
  }
  if (streaming) {
    for await (const data of events(response)) consume(data);
  } else consume(await response.json());
  if (!finished) throw Error('Incomplete response');
  if (anthropic)
    for (const part of parts)
      if (part.type === 'tool_use') {
        if (part.json) {
          part.input = JSON.parse(part.json);
          delete part.json;
        }
        raw.push({ id: part.id, name: part.name, args: part.input });
      }
  const calls = raw.map((c) => ({
    id: c.id ?? '',
    name: c.name,
    args: c.json ? JSON.parse(c.json) : (c.args ?? {}),
  }));
  if (!toolCalling && calls.length) throw Error('Tool Calling disabled');
  return { role: 'assistant', text, calls, parts: anthropic || gemini ? parts : undefined };
}

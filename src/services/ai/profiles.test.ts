import { expect, it } from 'vitest';
import { activeProfile, capabilities } from './profiles';

it('defaults only missing fields on old profiles', () => {
  for (const provider of ['openai', 'anthropic', 'gemini', 'custom', 'ollama', 'openrouter'] as const) {
    expect(capabilities({ provider })).toEqual({
      toolCalling: ['openai', 'anthropic', 'gemini'].includes(provider),
      streaming: false,
    });
    expect(capabilities({ provider, toolCalling: false, streaming: true })).toEqual({
      toolCalling: false,
      streaming: true,
    });
  }
});
it('does not borrow credentials from the last active profile', () => {
  const p = { id: 'a', name: 'a', provider: 'openai' as const, apiKey: 'secret', apiUrl: '', model: 'gpt' };
  expect(
    activeProfile({
      ...p,
      shortTermMemoryLimit: 20,
      activeProfileId: 'b',
      profiles: [p, { ...p, id: 'b', apiKey: '', toolCalling: false }],
    }),
  ).toMatchObject({ apiKey: '', toolCalling: false });
});

import type { LlmPreferences, LlmProfile } from '../../types';

export function capabilities(profile: Pick<LlmProfile, 'provider' | 'toolCalling' | 'streaming'>) {
  return {
    toolCalling: profile.toolCalling ?? ['openai', 'anthropic', 'gemini'].includes(profile.provider),
    streaming: profile.streaming ?? false,
  };
}

export function activeProfile(prefs: LlmPreferences) {
  const profile = prefs.profiles?.find((p) => p.id === prefs.activeProfileId) ?? prefs.profiles?.[0] ?? prefs;
  return {
    ...profile,
    ...capabilities(profile),
    contextWindow: 'contextWindow' in profile ? profile.contextWindow : undefined,
    apiKey: (profile.apiKey || '').trim(),
    apiUrl: (profile.apiUrl || '').trim().replace(/\/+$/, ''),
    model: (profile.model || '').trim(),
  };
}

export function selectProfile(prefs: LlmPreferences, profile: LlmProfile): LlmPreferences {
  const { provider, apiKey, apiUrl, model, id } = profile;
  return { ...prefs, provider, apiKey, apiUrl, model, activeProfileId: id };
}

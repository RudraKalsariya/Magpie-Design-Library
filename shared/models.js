// The Claude models offered in Settings. No dependencies, so it's cheap to load.

export const MODELS = [
  { id: 'claude-opus-5-5', label: 'Claude Opus 5.5 — most accurate' },
  { id: 'claude-sonnet-5-5', label: 'Claude Sonnet 5.5 — balanced' },
  { id: 'claude-haiku-5-5', label: 'Claude Haiku 5.5 — cheapest' },
];

export const DEFAULT_MODEL = 'claude-opus-5-5';

// Models that accept server-side refusal fallbacks.
export const FALLBACK_MODELS = ['claude-opus-5-5', 'claude-opus-5', 'claude-fable-5-1', 'claude-sonnet-5-5'];

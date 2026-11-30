// Asks Claude where something goes, straight from the browser with your own
// key. Same prompt and answer shape as the desktop app (../../../shared/prompt.js).

import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import {
  Classification,
  SYSTEM_PROMPT,
  FONT_SYSTEM_PROMPT,
  FALLBACK_MODELS,
  fontSchema,
  describeFolders,
  fontQuestion,
  normalizeClassification,
} from '../../../shared/prompt.js';
import { settings } from './settings.js';
import { listCategories, categoryItems } from './store.js';

export class AIUnavailableError extends Error {}

// The key is yours and only ever sent to api.anthropic.com (the page's CSP
// allows nothing else), so calling from the browser is intended here.
const makeClient = (apiKey, maxRetries) => new Anthropic({ apiKey, maxRetries, dangerouslyAllowBrowser: true });

let client = null;
let clientKey = null;
function getClient() {
  if (!client || clientKey !== settings.apiKey) {
    client = makeClient(settings.apiKey, 4);
    clientKey = settings.apiKey;
  }
  return client;
}

/** Checks a key before saving it, so a typo shows up in Settings rather than as failed sorts. */
export async function verifyKey(apiKey, model) {
  try {
    await makeClient(apiKey, 1).models.retrieve(model);
    return null;
  } catch (err) {
    if (err instanceof Anthropic.AuthenticationError) return 'That API key was not accepted. Check that you copied all of it.';
    if (err instanceof Anthropic.PermissionDeniedError) return 'This key is not allowed to use the API yet. Check billing in the Claude Console.';
    if (err instanceof Anthropic.NotFoundError) return 'This key cannot use that model. Pick another model.';
    if (err instanceof Anthropic.APIConnectionError) return 'Could not reach Anthropic. Check your internet connection.';
    return err.message;
  }
}

/** One structured request to Claude; returns the parsed answer. */
async function ask({ system, content, schema }) {
  if (!settings.apiKey) throw new AIUnavailableError('No API key added');
  const params = {
    model: settings.model,
    max_tokens: 4000,
    system,
    output_config: { format: betaZodOutputFormat(schema), ...(settings.effort ? { effort: settings.effort } : {}) },
    messages: [{ role: 'user', content }],
  };
  if (FALLBACK_MODELS.includes(settings.model)) {
    params.betas = ['server-side-fallback-2026-07-01'];
    params.fallbacks = 'default';
  }
  let response;
  try {
    response = await getClient().beta.messages.parse(params);
  } catch (err) {
    if (err instanceof Anthropic.AuthenticationError || err instanceof Anthropic.PermissionDeniedError) {
      throw new AIUnavailableError('Your Anthropic API key was rejected');
    }
    throw err;
  }
  if (response.stop_reason === 'refusal') throw new Error('Claude declined to classify this item');
  return response.parsed_output;
}

export async function classify(blocks, context) {
  const folders = describeFolders(listCategories(), (name) => categoryItems(name).length);
  const out = await ask({
    system: SYSTEM_PROMPT,
    content: [...blocks, { type: 'text', text: [context, folders, 'Which folder does this go in?'].filter(Boolean).join('\n\n') }],
    schema: Classification,
  });
  return normalizeClassification(out);
}

/** For a font whose file doesn't say what type it is. Returns one of `folders`, or null. */
export async function classifyFont(font, folders) {
  if (!folders.length) return null;
  const out = await ask({
    system: FONT_SYSTEM_PROMPT,
    content: [{ type: 'text', text: fontQuestion(font, folders) }],
    schema: fontSchema(folders),
  });
  return out?.folder || null;
}

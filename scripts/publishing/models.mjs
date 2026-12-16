import Ajv from 'ajv';
import Anthropic from '@anthropic-ai/sdk';
import { reserveModel, settleModel } from './store.mjs';

/**
 * Writing and checking run on Claude through the Anthropic API (ANTHROPIC_API_KEY): Opus 5.5 writes and plans,
 * Sonnet 5.5 checks, so a check never shares the writer's model. Luna, through the LiteLLM gateway, is kept for
 * trivial high-volume work: source scoring, story clustering and yes/no image checks.
 */
export const MODELS = Object.freeze({ luna: 'gpt-6-luna', opus: 'claude-opus-5-5', sonnet: 'claude-sonnet-5-5' });
// Standard USD per million tokens (input, output), before any gateway-specific adjustment.
const STANDARD = Object.freeze({
  [MODELS.luna]: [0.1, 0.5],
  [MODELS.opus]: [4, 20],
  [MODELS.sonnet]: [2, 10],
});
const isClaude = (model) => model.startsWith('claude-');
// Opus 5.5 and Sonnet 5.5 always think; thinking tokens count against max_tokens, so the cap leaves room for them.
const THINKING_ALLOWANCE = 16000;
// Anthropic web search: $10 per 1,000 searches.
const WEB_SEARCH_MICROS = 10000;

export const text = { type: 'string' };
export const boolean = { type: 'boolean' };
export const integer = { type: 'integer' };
export const number = { type: 'number' };
export const list = (items) => ({ type: 'array', items });
export const object = (properties) => ({
  type: 'object',
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
});

export class BudgetExhausted extends Error {}

// A 512px image costs a few hundred input tokens; this bound is deliberately generous.
const IMAGE_TOKEN_ALLOWANCE = 3000;

const validator = new Ajv({ allErrors: false });
const validators = new Map();

function endpointFor(value) {
  if (!value) throw new Error('LITELLM_URL is required.');
  const endpoint = new URL(value);
  if (endpoint.protocol !== 'https:' || endpoint.username || endpoint.password || endpoint.search || endpoint.hash) {
    throw new Error('LITELLM_URL must be a private configuration value pointing to an HTTPS gateway.');
  }
  endpoint.pathname = endpoint.pathname.replace(/\/$/, '');
  if (!endpoint.pathname.endsWith('/v1')) endpoint.pathname += '/v1';
  endpoint.pathname += '/responses';
  return endpoint;
}

function exactModel(actual, model) {
  const reported = typeof actual === 'string' ? actual.replace(/^openai\//, '') : '';
  return (
    reported === model ||
    (reported.startsWith(`${model}-`) && /^\d{4}-\d{2}-\d{2}$/.test(reported.slice(model.length + 1)))
  );
}

/**
 * One structured call to Claude: the instructions as the system prompt, the data as JSON, the answer constrained to
 * `schema`. Streams (long outputs would otherwise hit request timeouts) and opts into the server-side refusal
 * fallback. Returns `{ value, usage, model, id }`.
 */
export async function claudeCall(
  client,
  { model, name, schema, instructions, data, maxOutput, images = [], effort = 'medium' },
) {
  const content = [
    ...images.map((url) => {
      const [, mediaType, base64] = url.match(/^data:(image\/(?:jpeg|png|webp));base64,(.+)$/);
      return { type: 'image', source: { type: 'base64', media_type: mediaType, data: base64 } };
    }),
    { type: 'text', text: JSON.stringify(data) },
  ];
  const stream = client.beta.messages.stream({
    model,
    max_tokens: maxOutput + THINKING_ALLOWANCE,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    system: instructions,
    messages: [{ role: 'user', content }],
    output_config: { effort, format: { type: 'json_schema', schema } },
  });
  const message = await stream.finalMessage();
  if (message.stop_reason === 'refusal')
    throw new Error(`${name}: the model declined (${message.stop_details?.category ?? 'no category'}).`);
  if (message.stop_reason === 'max_tokens') throw new Error(`${name}: the response hit its token limit.`);
  const text = message.content
    .filter((block) => block.type === 'text')
    .map((block) => block.text)
    .join('');
  if (!text) throw new Error(`${name}: missing structured response.`);
  return { value: JSON.parse(text), usage: message.usage, model: message.model, id: message.id };
}

export function modelClient(
  db,
  { env = process.env, fetchImpl = fetch, reserve = reserveModel, settle = settleModel, anthropic = null } = {},
) {
  const endpoint = endpointFor(env.LITELLM_URL);
  if (!env.LITELLM_KEY) throw new Error('LITELLM_KEY is required.');
  const adjustment = Number(env.LITELLM_PRICE_MULTIPLIER ?? '1.15');
  if (!Number.isFinite(adjustment) || adjustment < 1) throw new Error('Invalid LiteLLM reservation multiplier.');
  let claude = anthropic;
  const claudeClient = () => {
    if (!claude) {
      if (!env.ANTHROPIC_API_KEY) throw new Error('ANTHROPIC_API_KEY is required for the writing and checking models.');
      claude = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });
    }
    return claude;
  };

  const run = async function run({ model, name, schema, instructions, data, maxOutput, images = [], effort }) {
    const rates = STANDARD[model];
    if (!rates) throw new Error('Model is outside the editorial allowlist.');
    if (isClaude(model))
      return runClaude({ model, name, schema, instructions, data, maxOutput, images, effort }, rates);
    if (
      images.length > 2 ||
      images.some((url) => !/^data:image\/(jpeg|png|webp);base64,/.test(url) || url.length > 400000)
    ) {
      throw new Error('Images must be at most two small inline data URLs.');
    }
    // Images go alongside the JSON data as Responses API input parts.
    const input = images.length
      ? [
          {
            role: 'user',
            content: [
              { type: 'input_text', text: JSON.stringify(data) },
              ...images.map((image_url) => ({ type: 'input_image', image_url })),
            ],
          },
        ]
      : JSON.stringify(data);
    const payload = {
      model,
      service_tier: 'default',
      instructions,
      input,
      text: { format: { type: 'json_schema', name, strict: true, schema } },
      reasoning: { effort: 'low' },
      max_output_tokens: maxOutput,
      store: false,
    };
    const body = JSON.stringify(payload);
    const imageBytes = images.reduce((sum, url) => sum + url.length, 0);
    // Image bytes are not text tokens; each image is budgeted as a fixed token allowance instead.
    const bytes = Buffer.byteLength(body, 'utf8') - imageBytes + images.length * IMAGE_TOKEN_ALLOWANCE;
    if (bytes > 100000 || !Number.isInteger(maxOutput) || maxOutput < 128 || maxOutput > 12000) {
      throw new Error('Structured request is outside editorial token limits.');
    }
    // A UTF-8 byte bound intentionally overestimates input tokens. The
    // Responses API output cap includes reasoning tokens.
    const maximum = Math.ceil(((bytes + 1024) * rates[0] + maxOutput * rates[1]) * adjustment);
    const reservation = await reserve(db, model, maximum);
    if (!reservation) throw new BudgetExhausted('The daily model budget is exhausted.');

    let response;
    try {
      response = await fetchImpl(endpoint, {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(120000),
        headers: { authorization: `Bearer ${env.LITELLM_KEY}`, 'content-type': 'application/json' },
        body,
      });
    } catch {
      // A timeout can still be billed. Keep the reservation.
      throw new Error(`${name}: LiteLLM did not return a response.`);
    }
    if (!response.ok) throw new Error(`${name}: LiteLLM HTTP ${response.status}.`);
    const result = await response.json();
    const price = response.headers.get('x-litellm-response-cost');
    const reportedCost = price?.trim() ? Number(price) : Number.NaN;
    const usage = result.usage;
    const cost =
      Number.isFinite(reportedCost) && reportedCost > 0
        ? Math.ceil(reportedCost * 1_000_000)
        : Number.isInteger(usage?.input_tokens) &&
            Number.isInteger(usage?.output_tokens) &&
            usage.input_tokens > 0 &&
            usage.output_tokens > 0
          ? Math.ceil((usage.input_tokens * rates[0] + usage.output_tokens * rates[1]) * adjustment)
          : null;
    if (cost !== null)
      await settle(db, reservation, cost, result.id ?? null, {
        name,
        inputTokens: usage?.input_tokens ?? null,
        outputTokens: usage?.output_tokens ?? null,
      });
    if (cost === null || cost > maximum) throw new Error(`${name}: LiteLLM cost could not be bounded and confirmed.`);
    if (!exactModel(result.model, model)) throw new Error(`${name}: LiteLLM returned an unexpected model.`);
    if (result.status !== 'completed') throw new Error(`${name}: model response did not complete.`);
    const output = result.output
      ?.flatMap((item) =>
        item.type === 'message'
          ? item.content.filter((part) => part.type === 'output_text').map((part) => part.text)
          : [],
      )
      .join('');
    if (!output) throw new Error(`${name}: missing structured response.`);
    const value = JSON.parse(output);
    if (!validators.has(schema)) validators.set(schema, validator.compile(schema));
    if (!validators.get(schema)(value)) throw new Error(`${name}: invalid structured response.`);
    return value;
  };
  run.webResearch = (request) => webResearch(request);
  return run;

  /**
   * Live research for a chosen hero: Sonnet 5.5 with Anthropic's web search tool. Returns `[{ url, why }]`, only for
   * URLs that appeared in the call's own search results (nothing invented). Searches are billed at $0.01 each on
   * top of tokens; the whole call is reserved against the daily budget first.
   */
  async function webResearch({ instructions, data, maxUses = 4 }) {
    const model = MODELS.sonnet;
    const rates = STANDARD[model];
    const schema = object({
      results: list(
        object({ url: text, why: text, kind: { type: 'string', enum: ['primary', 'independent'] }, published: text }),
      ),
    });
    const bytes = Buffer.byteLength(JSON.stringify(data) + instructions, 'utf8');
    // Search results come back as input on later turns; allow ~12k tokens of them per search.
    const maximum = Math.ceil(
      (bytes + 2048 + maxUses * 12000) * rates[0] * 2 +
        (4000 + THINKING_ALLOWANCE) * rates[1] +
        maxUses * WEB_SEARCH_MICROS,
    );
    const reservation = await reserve(db, model, maximum);
    if (!reservation) throw new BudgetExhausted('The daily model budget is exhausted.');
    const messages = [{ role: 'user', content: JSON.stringify(data) }];
    const seen = new Set();
    let spent = 0;
    let message;
    // A failed call keeps its full reservation (it may still be billed); a completed one settles to its usage.
    {
      for (let turn = 0; turn < 4; turn++) {
        message = await claudeClient()
          .beta.messages.stream({
            model,
            max_tokens: 4000 + THINKING_ALLOWANCE,
            betas: ['server-side-fallback-2026-07-01'],
            fallbacks: 'default',
            system: instructions,
            messages,
            tools: [{ type: 'web_search_20260209', name: 'web_search', max_uses: maxUses }],
            output_config: { effort: 'low', format: { type: 'json_schema', schema } },
          })
          .finalMessage();
        const usage = message.usage ?? {};
        spent +=
          ((usage.input_tokens ?? 0) +
            (usage.cache_creation_input_tokens ?? 0) +
            (usage.cache_read_input_tokens ?? 0)) *
            rates[0] +
          (usage.output_tokens ?? 0) * rates[1] +
          (usage.server_tool_use?.web_search_requests ?? 0) * WEB_SEARCH_MICROS;
        for (const block of message.content) {
          if (block.type === 'web_search_tool_result' && Array.isArray(block.content)) {
            for (const result of block.content) if (result.url) seen.add(result.url);
          }
        }
        // A long search turn may pause; send it back to continue.
        if (message.stop_reason !== 'pause_turn') break;
        messages.push({ role: 'assistant', content: message.content });
      }
    }
    await settle(db, reservation, Math.max(Math.ceil(spent), 1), message?.id ?? null, { name: 'web_research' });
    if (message.stop_reason === 'refusal') throw new Error('web_research: the model declined.');
    const textOut = message.content
      .filter((block) => block.type === 'text')
      .map((block) => block.text)
      .join('');
    let value;
    try {
      value = JSON.parse(textOut);
    } catch {
      throw new Error('web_research: missing structured response.');
    }
    if (!validators.has(schema)) validators.set(schema, validator.compile(schema));
    if (!validators.get(schema)(value)) throw new Error('web_research: invalid structured response.');
    return value.results.filter(({ url }) => seen.has(url));
  }

  /** Claude calls: the same budget discipline as the gateway, settled from the reported token usage. */
  async function runClaude(request, rates) {
    const { model, name, schema, data, maxOutput, images } = request;
    if (
      images.length > 2 ||
      images.some((url) => !/^data:image\/(jpeg|png|webp);base64,/.test(url) || url.length > 400000)
    ) {
      throw new Error('Images must be at most two small inline data URLs.');
    }
    const bytes =
      Buffer.byteLength(JSON.stringify(data) + request.instructions, 'utf8') + images.length * IMAGE_TOKEN_ALLOWANCE;
    if (bytes > 250000 || !Number.isInteger(maxOutput) || maxOutput < 128 || maxOutput > 16000) {
      throw new Error('Structured request is outside editorial token limits.');
    }
    // UTF-8 bytes overestimate input tokens; output includes thinking, so the thinking allowance is reserved too.
    const maximum = Math.ceil((bytes + 2048) * rates[0] + (maxOutput + THINKING_ALLOWANCE) * rates[1]);
    const reservation = await reserve(db, model, maximum);
    if (!reservation) throw new BudgetExhausted('The daily model budget is exhausted.');
    let result;
    try {
      result = await claudeCall(claudeClient(), request);
    } catch (error) {
      // A failed or interrupted call may still be billed: keep the full reservation.
      throw error instanceof Error && error.message.startsWith(`${name}:`)
        ? error
        : new Error(`${name}: ${error.message}`);
    }
    const { usage } = result;
    // A refusal fallback may answer on another model; price the call at the dearer of the two known rates.
    const served = STANDARD[result.model] ?? STANDARD[MODELS.opus];
    const [input, output] = [Math.max(rates[0], served[0]), Math.max(rates[1], served[1])];
    const inputTokens =
      (usage.input_tokens ?? 0) + (usage.cache_creation_input_tokens ?? 0) + (usage.cache_read_input_tokens ?? 0);
    const cost = Math.ceil(inputTokens * input + (usage.output_tokens ?? 0) * output);
    await settle(db, reservation, Math.max(cost, 1), result.id ?? null, {
      name,
      inputTokens,
      outputTokens: usage.output_tokens ?? null,
    });
    if (!validators.has(schema)) validators.set(schema, validator.compile(schema));
    if (!validators.get(schema)(result.value)) throw new Error(`${name}: invalid structured response.`);
    return result.value;
  }
}

const probeSchema = object({ ready: boolean });
export async function preflightModels(run) {
  for (const model of [MODELS.opus, MODELS.sonnet, MODELS.luna]) {
    const probe = await run({
      model,
      name: 'editorial_preflight',
      schema: probeSchema,
      maxOutput: 512,
      instructions: 'Return ready=true using the provided schema.',
      data: null,
    });
    if (!probe.ready) throw new Error(`${model}: preflight failed.`);
    console.log(`${model}: structured output and usage verified.`);
  }
}

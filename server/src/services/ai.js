import { createHash } from "node:crypto";

export const DEFAULT_GEMINI_MODEL = "gemini-3.8-flash";
const RETIRED_GEMINI_MODELS = new Set([
  "gemini-2.0-flash",
  "gemini-2.0-flash-001",
  "gemini-2.0-flash-exp",
]);

export function resolveGeminiModel(model) {
  const configured = typeof model === "string" ? model.trim() : "";
  return !configured || RETIRED_GEMINI_MODELS.has(configured)
    ? DEFAULT_GEMINI_MODEL
    : configured;
}

// Why It Matters explanations. The model only receives structured facts from
// the backend, and its answer is validated before it is shown. When no
// provider is configured or the answer fails validation, the rule-based
// explanation stored with the event is returned and labelled as such.

const SYSTEM_PROMPT =
  "You explain one sports event for a fan app. The match and event facts are provider-backed unless explicitly labelled otherwise. " +
  "Use only the facts in the JSON you receive. Write two concise sentences on why the event matters. " +
  "Do not predict the result. Do not add scores, statistics, numbers or names that are not in the facts.";

const CONTEXT_SYSTEM_PROMPT =
  "You explain structured sports context for a fan app. Use only the facts in the JSON you receive. " +
  "Write two concise sentences that directly answer the user's scenario or question. " +
  "Do not add scores, statistics, numbers or names that are not in the facts. Clearly treat hypothetical outcomes as uncertain.";

export const RULE_SOURCE = "Rule-based insight · match event context";

export function chooseProvider(ai) {
  if (ai.provider === "openai" && ai.openaiKey) return "openai";
  if (ai.provider === "gemini" && ai.geminiKey) return "gemini";
  if (ai.provider === "none") return null;
  return ai.openaiKey ? "openai" : ai.geminiKey ? "gemini" : null;
}

function providerFailureMessage(provider, error) {
  const message = String(error?.message || error);
  const providerName = provider === "gemini" ? "Gemini" : provider === "openai" ? "OpenAI" : provider;
  if (/API key not valid|API_KEY_INVALID|invalid API key/i.test(message)) {
    return `${providerName} API key is invalid. Replace the configured key and restart the API.`;
  }
  if (/HTTP (401|403)\b/i.test(message)) {
    return `${providerName} rejected its API credentials. Check the configured key and restart the API.`;
  }
  if (/HTTP 400\b/i.test(message)) {
    return `${providerName} rejected the request. Check the configured key, model name, and request settings.`;
  }
  if (/HTTP 404\b/i.test(message)) {
    const model = message.match(/HTTP 404 for model ([^\s]+)/i)?.[1];
    return model
      ? `${providerName} could not find model "${model}". The API tried available models; check key access and server configuration.`
      : `${providerName} could not find the configured model. Check the model name and restart the API.`;
  }
  if (/HTTP 429\b|quota|rate.?limit/i.test(message)) {
    return `${providerName} rate limit or quota was reached. Check the provider account and try again later.`;
  }
  if (/model discovery found no available generateContent models/i.test(message)) {
    return `${providerName} did not return any models this key can use for text generation. Check the key's model access.`;
  }
  if (/timeout|timed out|AbortError/i.test(message)) {
    return `${providerName} timed out. Check the server network and try again.`;
  }
  return `${providerName} request failed. Check the API server logs for details.`;
}

function missingProviderMessage(ai) {
  if (ai.provider === "none") return "AI is disabled by AI_PROVIDER=none.";
  if (ai.provider === "gemini" && !ai.geminiKey) {
    return "Gemini is selected, but GEMINI_API_KEY is not loaded by the API server.";
  }
  return "No usable AI provider is configured. Set GEMINI_API_KEY and use AI_PROVIDER=gemini (or leave AI_PROVIDER empty), then restart the API.";
}

function ruleBasedEventText(event, match, dataMode) {
  const storedExplanation = String(event.why || "").trim();
  if (dataMode !== "live") return storedExplanation || "The event is part of the match timeline.";

  const kind = String(event.kind || "Match event").toLowerCase();
  const clock = event.clock ? ` at ${event.clock}` : "";
  const sides = match.teams || [];
  const scores = match.scores || [];
  const score = sides.length >= 2 && scores.length >= 2
    ? ` Current score: ${sides[0].name} ${scores[0]}–${scores[1]} ${sides[1].name}.`
    : "";
  const reasons = {
    goal: "It changes the scoreline and the match state.",
    penalty: "It creates a direct scoring opportunity and can change the scoreline.",
    "yellow card": "The booked player must avoid another caution, which can affect how they defend.",
    "red card": "The dismissal leaves the team with fewer players and changes the balance of the match.",
    substitution: "A change in personnel can alter the team's approach and available options.",
    "pit stop": "The stop can affect a driver's track position and race strategy.",
  };
  const reason = reasons[kind] || "It is a recorded development in the match.";
  const providerNote = storedExplanation && storedExplanation.toLowerCase() !== kind
    ? ` Provider note: ${storedExplanation}.`
    : "";
  return `${event.title || "A " + kind}${clock}: ${reason}${score}${providerNote}`;
}

export function eventFacts(event, match, player, dataMode) {
  return {
    match: {
      sport: match.sport,
      competition: match.league,
      factualSource: match.isDemo || dataMode === "demo"
        ? "fictional demo data"
        : match.dataSource || "provider-backed match data",
      participants: match.teams.map((t) => t.name),
      status: match.status,
      clock: match.clock,
      score: match.scores,
    },
    event: {
      clock: event.clock,
      type: event.kind,
      title: event.title,
      description: event.body,
      context: event.why,
    },
    player: player ? { name: player.name, role: player.role, team: player.team.name } : null,
  };
}

/**
 * Accept a model answer only if it is a short, non-empty text and every number
 * in it already appears in the facts. Returns the cleaned text or null.
 */
export function validateExplanation(text, factsJson, minLength = 20) {
  if (typeof text !== "string") return null;
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length < minLength || clean.length > 700) return null;
  const numbers = clean.match(/\d+(?:\.\d+)?/g) || [];
  if (numbers.some((n) => !factsJson.includes(n))) return null;
  return clean;
}

async function callOpenAI(ai, factsJson, _provider, systemPrompt = SYSTEM_PROMPT) {
  const r = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: { Authorization: "Bearer " + ai.openaiKey, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: ai.openaiModel,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: factsJson },
      ],
      max_completion_tokens: 300,
    }),
    signal: AbortSignal.timeout(ai.timeoutMs),
  });
  if (!r.ok) throw new Error("OpenAI HTTP " + r.status);
  const data = await r.json();
  return data?.choices?.[0]?.message?.content;
}

async function listGeminiModels(ai) {
  const models = [];
  let pageToken = "";
  let pages = 0;
  do {
    const url = new URL("https://generativelanguage.googleapis.com/v1beta/models");
    url.searchParams.set("pageSize", "1000");
    if (pageToken) url.searchParams.set("pageToken", pageToken);
    const response = await fetch(url, {
      headers: { "x-goog-api-key": ai.geminiKey },
      signal: AbortSignal.timeout(ai.timeoutMs),
    });
    if (!response.ok) throw new Error("Gemini model discovery HTTP " + response.status);
    const data = await response.json();
    models.push(...(data.models || [])
      .filter((model) => model.supportedGenerationMethods?.includes("generateContent"))
      .map((model) => String(model.name || "").replace(/^models\//, ""))
      .filter(Boolean));
    pageToken = data.nextPageToken || "";
    pages++;
  } while (pageToken && pages < 10);
  return [...new Set(models)];
}

function chooseAvailableGeminiModel(models, currentModel) {
  const alternatives = models.filter((model) => model !== currentModel);
  return alternatives.find((model) => /flash/i.test(model) && !/(preview|experimental|exp)/i.test(model))
    || alternatives.find((model) => !/(preview|experimental|exp)/i.test(model))
    || alternatives[0]
    || null;
}

async function requestGemini(ai, model, factsJson, systemPrompt) {
  const url = "https://generativelanguage.googleapis.com/v1beta/models/" +
    encodeURIComponent(model) + ":generateContent";
  const isGemini3 = /^gemini-3(?:\.|-)/i.test(model);
  const response = await fetch(url, {
    method: "POST",
    headers: { "x-goog-api-key": ai.geminiKey, "Content-Type": "application/json" },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: systemPrompt }] },
      contents: [{ role: "user", parts: [{ text: factsJson }] }],
      generationConfig: {
        maxOutputTokens: 1024,
        ...(isGemini3
          ? { thinkingConfig: { thinkingLevel: "low" } }
          : { temperature: 0.3 }),
      },
    }),
    signal: AbortSignal.timeout(ai.timeoutMs),
  });
  if (!response.ok) {
    let detail = "";
    try {
      const body = await response.json();
      detail = body?.error?.message || "";
    } catch {}
    throw new Error(`Gemini HTTP ${response.status} for model ${model}${detail ? `: ${detail}` : ""}`);
  }
  const data = await response.json();
  const parts = data?.candidates?.[0]?.content?.parts || [];
  return parts.map((part) => part.text || "").join("");
}

async function callGemini(ai, factsJson, _provider, systemPrompt = SYSTEM_PROMPT) {
  try {
    return await requestGemini(ai, ai.geminiModel, factsJson, systemPrompt);
  } catch (error) {
    if (!/Gemini HTTP 404\b/.test(String(error?.message || error))) throw error;
    const availableModels = await listGeminiModels(ai);
    const fallbackModel = chooseAvailableGeminiModel(availableModels, ai.geminiModel);
    if (!fallbackModel) throw new Error("Gemini model discovery found no available generateContent models.");
    const answer = await requestGemini(ai, fallbackModel, factsJson, systemPrompt);
    ai.geminiModel = fallbackModel;
    return answer;
  }
}

/**
 * Produce the Why It Matters text for an event.
 * `call` can be replaced in tests to avoid network requests.
 */
export async function verifyGemini(ai, call) {
  const provider = chooseProvider(ai);
  if (provider !== "gemini") return { status: provider ? `Configured for ${provider}` : "AI not configured", operational: false };
  try {
    const run = call || callGemini;
    const text = await run(ai, JSON.stringify({ verification: "Reply with the single word operational." }), "gemini");
    return { status: text ? "AI verified and operational" : "AI response empty", operational: Boolean(text) };
  } catch (err) {
    const message = String(err?.message || err);
    if (/429|quota|resource/i.test(message)) return { status: "Rate limit reached", operational: false };
    if (/401|403|api key|credential/i.test(message)) return { status: "Invalid credentials", operational: false };
    if (/404|model/i.test(message)) return { status: "Model unavailable", operational: false };
    return { status: "Gemini verification failed", operational: false };
  }
}

export async function explainStructuredContext({
  repo, ai, userId, contextType, contextId, facts, call,
  fallbackText = "Rule-based context: provider facts are available, but AI interpretation is unavailable.",
  fallbackSource = "Rule-based insight · factual context",
  source = "AI-generated analysis · factual match context",
  systemPrompt = CONTEXT_SYSTEM_PROMPT,
  minLength = 20,
  detailedErrors = false,
}) {
  const provider = chooseProvider(ai);
  const factsJson = JSON.stringify(facts);
  const fallback = { text: fallbackText, source: fallbackSource };
  if (!provider) {
    return detailedErrors
      ? { ...fallback, source: `${fallbackSource} · ${missingProviderMessage(ai)}` }
      : fallback;
  }
  let model = provider === "openai" ? ai.openaiModel : ai.geminiModel;
  let factsKey = createHash("sha256").update(provider + model + factsJson).digest("hex");
  const cached = await repo.findCachedAi(contextType, contextId, factsKey, provider);
  if (cached) return { text: cached.response, source };
  try {
    const run = call || (provider === "openai" ? callOpenAI : callGemini);
    const raw = await run(ai, factsJson, provider, systemPrompt);
    if (provider === "gemini" && ai.geminiModel !== model) {
      model = ai.geminiModel;
      factsKey = createHash("sha256").update(provider + model + factsJson).digest("hex");
    }
    const text = validateExplanation(raw, factsJson, minLength);
    if (!text) {
      await repo.insertAiInteraction({
        user_id: userId, context_type: contextType, context_id: contextId,
        facts_key: factsKey, provider, model, question: "context_analysis",
        created_at: new Date(), ok: false, error: "failed_validation",
        response: String(raw ?? "").slice(0, 700),
      });
      return detailedErrors
        ? { ...fallback, source: `${fallbackSource} · ${provider} answer failed fact validation.` }
        : fallback;
    }
    await repo.insertAiInteraction({
      user_id: userId, context_type: contextType, context_id: contextId,
      facts_key: factsKey, provider, model, question: "context_analysis",
      created_at: new Date(), ok: true, response: text,
    });
    return { text, source };
  } catch (err) {
    await repo.insertAiInteraction({
      user_id: userId, context_type: contextType, context_id: contextId,
      facts_key: factsKey, provider, model, question: "context_analysis",
      created_at: new Date(), ok: false, error: String(err?.message || err),
    }).catch(() => {});
    return detailedErrors
      ? { ...fallback, source: `${fallbackSource} · ${providerFailureMessage(provider, err)}` }
      : fallback;
  }
}

export async function explainEvent({ repo, ai, userId, event, match, player, call, dataMode }) {
  const facts = eventFacts(event, match, player, dataMode);
  const factsJson = JSON.stringify(facts);
  const provider = chooseProvider(ai);
  const fallback = { text: ruleBasedEventText(event, match, dataMode), source: RULE_SOURCE };
  if (!provider) {
    return ai.provider === "none"
      ? fallback
      : { ...fallback, source: `${RULE_SOURCE} · ${missingProviderMessage(ai)}` };
  }

  const model = provider === "openai" ? ai.openaiModel : ai.geminiModel;
  const factsKey = createHash("sha256").update(provider + model + factsJson).digest("hex");
  const cached = await repo.findCachedAi("event", event.id, factsKey, provider);
  const source = "AI-generated analysis · factual match context";
  if (cached) return { text: cached.response, source };

  const log = {
    user_id: userId,
    context_type: "event",
    context_id: event.id,
    facts_key: factsKey,
    provider,
    model,
    question: "why_it_matters",
    created_at: new Date(),
  };
  try {
    const run = call || (provider === "openai" ? callOpenAI : callGemini);
    const raw = await run(ai, factsJson, provider);
    const text = validateExplanation(raw, factsJson);
    if (!text) {
      await repo.insertAiInteraction({ ...log, ok: false, error: "failed_validation", response: String(raw ?? "") });
      return { ...fallback, source: `${RULE_SOURCE} · AI answer failed fact validation.` };
    }
    await repo.insertAiInteraction({ ...log, ok: true, response: text });
    return { text, source };
  } catch (err) {
    await repo.insertAiInteraction({ ...log, ok: false, error: String(err?.message || err) }).catch(() => {});
    return { ...fallback, source: `${RULE_SOURCE} · ${providerFailureMessage(provider, err)}` };
  }
}

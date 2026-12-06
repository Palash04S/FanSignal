import { createHash } from "node:crypto";

// Why It Matters explanations. The model only receives structured facts from
// the backend, and its answer is validated before it is shown. When no
// provider is configured or the answer fails validation, the rule-based
// explanation stored with the event is returned and labelled as such.

const SYSTEM_PROMPT =
  "You explain one sports event for a fan app. The match and event facts are provider-backed unless explicitly labelled otherwise. " +
  "Use only the facts in the JSON you receive. Write two concise sentences on why the event matters. " +
  "Do not predict the result. Do not add scores, statistics, numbers or names that are not in the facts.";

export const RULE_SOURCE = "Rule-based insight · factual event unavailable";

export function chooseProvider(ai) {
  if (ai.provider === "openai" && ai.openaiKey) return "openai";
  if (ai.provider === "gemini" && ai.geminiKey) return "gemini";
  if (ai.provider === "none") return null;
  if (!ai.provider) return ai.openaiKey ? "openai" : ai.geminiKey ? "gemini" : null;
  return null;
}

export function eventFacts(event, match, player) {
  return {
    match: {
      sport: match.sport,
      competition: match.league,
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
export function validateExplanation(text, factsJson) {
  if (typeof text !== "string") return null;
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length < 20 || clean.length > 700) return null;
  const numbers = clean.match(/\d+(?:\.\d+)?/g) || [];
  if (numbers.some((n) => !factsJson.includes(n))) return null;
  return clean;
}

async function callOpenAI(ai, factsJson) {
  const r = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: { Authorization: "Bearer " + ai.openaiKey, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: ai.openaiModel,
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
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

async function callGemini(ai, factsJson) {
  const url =
    "https://generativelanguage.googleapis.com/v1beta/models/" +
    encodeURIComponent(ai.geminiModel) +
    ":generateContent";
  const r = await fetch(url, {
    method: "POST",
    headers: { "x-goog-api-key": ai.geminiKey, "Content-Type": "application/json" },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
      contents: [{ role: "user", parts: [{ text: factsJson }] }],
      generationConfig: { temperature: 0.3, maxOutputTokens: 1024 },
    }),
    signal: AbortSignal.timeout(ai.timeoutMs),
  });
  if (!r.ok) throw new Error("Gemini HTTP " + r.status);
  const data = await r.json();
  const parts = data?.candidates?.[0]?.content?.parts || [];
  return parts.map((p) => p.text || "").join("");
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

export async function explainStructuredContext({ repo, ai, userId, contextType, contextId, facts, call }) {
  const provider = chooseProvider(ai);
  const factsJson = JSON.stringify(facts);
  const fallback = { text: "Rule-based context: provider facts are available, but AI interpretation is unavailable.", source: "Rule-based insight · factual context" };
  if (!provider) return fallback;
  const model = provider === "openai" ? ai.openaiModel : ai.geminiModel;
  const factsKey = createHash("sha256").update(provider + model + factsJson).digest("hex");
  const cached = await repo.findCachedAi(contextType, contextId, factsKey, provider);
  if (cached) return { text: cached.response, source: "AI-generated analysis · factual match context" };
  try {
    const run = call || (provider === "openai" ? callOpenAI : callGemini);
    const raw = await run(ai, factsJson, provider);
    const text = validateExplanation(raw, factsJson);
    if (!text) return fallback;
    await repo.insertAiInteraction({
      user_id: userId, context_type: contextType, context_id: contextId,
      facts_key: factsKey, provider, model, question: "context_analysis",
      created_at: new Date(), ok: true, response: text,
    });
    return { text, source: "AI-generated analysis · factual match context" };
  } catch (err) {
    await repo.insertAiInteraction({
      user_id: userId, context_type: contextType, context_id: contextId,
      facts_key: factsKey, provider, model, question: "context_analysis",
      created_at: new Date(), ok: false, error: String(err?.message || err),
    }).catch(() => {});
    return fallback;
  }
}

export async function explainEvent({ repo, ai, userId, event, match, player, call }) {
  const facts = eventFacts(event, match, player);
  const factsJson = JSON.stringify(facts);
  const provider = chooseProvider(ai);
  const fallback = { text: event.why, source: RULE_SOURCE };
  if (!provider) return fallback;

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
      return fallback;
    }
    await repo.insertAiInteraction({ ...log, ok: true, response: text });
    return { text, source };
  } catch (err) {
    await repo.insertAiInteraction({ ...log, ok: false, error: String(err?.message || err) }).catch(() => {});
    return fallback;
  }
}

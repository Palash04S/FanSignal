import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { resolveGeminiModel } from "./services/ai.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const serverRoot = path.resolve(here, "..");

// Values already in the environment win over the .env file.
dotenv.config({ path: path.join(serverRoot, ".env"), quiet: true });

const configuredGeminiModel = process.env.GEMINI_MODEL || "";
const geminiModel = resolveGeminiModel(configuredGeminiModel);
if (configuredGeminiModel && geminiModel !== configuredGeminiModel.trim()) {
  console.warn(`[fansignal] GEMINI_MODEL "${configuredGeminiModel}" is retired; using "${geminiModel}".`);
}

function weights(raw) {
  const parts = (raw || "").split(",").map(Number);
  if (parts.length === 4 && parts.every((n) => Number.isFinite(n) && n >= 0)) {
    const [severity, impact, relevance, recency] = parts;
    return { severity, impact, relevance, recency };
  }
  return { severity: 0.35, impact: 0.3, relevance: 0.2, recency: 0.15 };
}

export const config = {
  port: Number(process.env.PORT || 3000),
  host: process.env.HOST || "0.0.0.0",
  mongoUri: process.env.MONGODB_URI || "",
  mongoDb: process.env.MONGODB_DB || "fansignal",
  seedOnStart: process.env.SEED_ON_START !== "false",
  webDist: path.resolve(serverRoot, process.env.WEB_DIST || "../web/dist"),
  trustProxy: process.env.TRUST_PROXY === "true",
  priorityWeights: weights(process.env.PRIORITY_WEIGHTS),
  dataMode: (process.env.DATA_MODE || "live").toLowerCase() === "demo" ? "demo" : "live",
  ai: {
    provider: (process.env.AI_PROVIDER || "").toLowerCase(),
    openaiKey: process.env.OPENAI_API_KEY || "",
    openaiModel: process.env.OPENAI_MODEL || "gpt-4o-mini",
    geminiKey: process.env.GEMINI_API_KEY || "",
    geminiModel,
    timeoutMs: Number(process.env.AI_TIMEOUT_MS || 45000),
  },
  providers: {
    apiFootballKey: process.env.API_FOOTBALL_KEY || "",
    apiF1Key: process.env.API_F1_KEY || process.env.API_FOOTBALL_KEY || "",
    cricApiKey: process.env.CRICAPI_KEY || "",
    sportmonksToken: process.env.SPORTMONKS_TOKEN || "",
    footballSeason: Number(process.env.FOOTBALL_SEASON || new Date().getUTCFullYear()),
    f1Season: Number(process.env.F1_SEASON || 2024),
    cacheSeconds: Number(process.env.PROVIDER_CACHE_SECONDS || 900),
    timeoutMs: Number(process.env.PROVIDER_TIMEOUT_MS || 12000),
  },
  rateLimitPerMinute: Number(process.env.RATE_LIMIT_PER_MINUTE || 30),
};

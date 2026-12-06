import { randomUUID } from "node:crypto";
import { hashSessionToken } from "../services/auth.js";
import { HttpError } from "../services/providers.js";

const COOKIE = "fs_guest";
const SESSION_COOKIE = "fs_session";
const YEAR_SECONDS = 31536000;

function readCookie(header, name) {
  for (const part of (header || "").split(";")) {
    const i = part.indexOf("=");
    if (i > -1 && part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim());
  }
  return "";
}

/** Assign a stable pre-auth id so onboarding preferences can become the account profile. */
export function guestSession(req, res, next) {
  const token = readCookie(req.headers.cookie, COOKIE);
  const valid = /^[0-9a-f]{32}$/.test(token);
  req.guestId = valid ? token : randomUUID().replaceAll("-", "");
  req.userId = req.guestId;
  req.isAuthenticated = false;
  if (!valid) {
    const parts = [
      `${COOKIE}=${req.guestId}`,
      "Path=/",
      "HttpOnly",
      "SameSite=Lax",
      `Max-Age=${YEAR_SECONDS}`,
    ];
    if (req.secure) parts.push("Secure");
    res.append("Set-Cookie", parts.join("; "));
  }
  next();
}

export function accountSession(repo) {
  return async (req, res, next) => {
    const token = readCookie(req.headers.cookie, SESSION_COOKIE);
    if (!/^[0-9a-f]{64}$/i.test(token)) return next();
    const session = await repo.findAuthSession(hashSessionToken(token));
    if (!session) return next();
    const account = await repo.findAccountByUserId(session.user_id);
    if (!account) return next();
    req.userId = session.user_id;
    req.accountEmail = account.email;
    req.isAuthenticated = true;
    next();
  };
}

export function setAccountCookie(req, res, token, maxAge) {
  const parts = [
    `${SESSION_COOKIE}=${token}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${maxAge}`,
  ];
  if (req.secure) parts.push("Secure");
  res.append("Set-Cookie", parts.join("; "));
}

export function clearAccountCookie(req, res) {
  const parts = [`${SESSION_COOKIE}=`, "Path=/", "HttpOnly", "SameSite=Lax", "Max-Age=0"];
  if (req.secure) parts.push("Secure");
  res.append("Set-Cookie", parts.join("; "));
}

export function requireAccount(req, res, next) {
  if (!req.isAuthenticated) return next(new HttpError(401, "Please sign in to continue."));
  next();
}

export function apiHeaders(req, res, next) {
  res.set("Cache-Control", "no-store");
  res.set("X-Content-Type-Options", "nosniff");
  next();
}

/** A small fixed-window limiter per client, for endpoints that call paid services. */
export function rateLimit(perMinute) {
  const hits = new Map();
  return (req, res, next) => {
    const now = Date.now();
    // Keyed by client IP: a client that drops its cookie cannot reset its quota.
    const key = req.ip || "unknown";
    const entry = hits.get(key);
    if (!entry || now - entry.start > 60000) {
      hits.set(key, { start: now, count: 1 });
      if (hits.size > 10000) {
        for (const [k, v] of hits) if (now - v.start > 60000) hits.delete(k);
      }
      return next();
    }
    if (++entry.count > perMinute) {
      res.set("Retry-After", "60");
      return next(new HttpError(429, "Too many requests. Please wait a minute and try again."));
    }
    next();
  };
}

export function notFound(req, res, next) {
  next(new HttpError(404, "Not found"));
}

// Errors are returned as { detail }, which the frontend shows to the user.
// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, next) {
  if (err?.type === "entity.parse.failed") {
    return res.status(422).json({ detail: "The request body is not valid JSON." });
  }
  if (err?.type === "entity.too.large") {
    return res.status(413).json({ detail: "The request body is too large." });
  }
  if (err instanceof HttpError) return res.status(err.status).json({ detail: err.detail });
  console.error("[fansignal] unexpected error", err);
  res.status(500).json({ detail: "Something went wrong on the server. Please try again." });
}

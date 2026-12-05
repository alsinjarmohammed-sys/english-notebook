// AI proxy for دفتر الإنجليزية.
// The web app sends {messages, tier}; this Worker adds the Anthropic API key (a Worker secret),
// fixes the model and limits, and returns {text}. The key never reaches the browser.
import Anthropic from "@anthropic-ai/sdk";
import { saveReminder, runReminders } from "./push.js";

const MAX_MESSAGES = 40;
const MAX_CHARS = 24000;

function cors(origin, env) {
  const allowed = (env.ALLOWED_ORIGINS || "").split(",").map(s => s.trim()).filter(Boolean);
  const ok = allowed.includes(origin);
  return {
    ok,
    headers: {
      "Access-Control-Allow-Origin": ok ? origin : "null",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "content-type",
      "Access-Control-Max-Age": "86400",
      "Vary": "Origin",
    },
  };
}

const reply = (status, body, headers) =>
  new Response(JSON.stringify(body), { status, headers: { ...headers, "content-type": "application/json; charset=utf-8" } });

// Keep only user/assistant text turns, merge neighbours with the same role, and require a user turn last.
function cleanMessages(raw) {
  if (!Array.isArray(raw) || !raw.length || raw.length > MAX_MESSAGES) return null;
  const out = [];
  let chars = 0;
  for (const m of raw) {
    if (!m || (m.role !== "user" && m.role !== "assistant") || typeof m.content !== "string") return null;
    const text = m.content.trim();
    if (!text) continue;
    chars += text.length;
    const last = out[out.length - 1];
    if (last && last.role === m.role) last.content += "\n\n" + text;
    else out.push({ role: m.role, content: text });
  }
  if (!out.length || chars > MAX_CHARS) return null;
  if (out[0].role !== "user") out.unshift({ role: "user", content: "(conversation start)" });
  if (out[out.length - 1].role !== "user") return null;
  return out;
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    const c = cors(origin, env);
    if (request.method === "OPTIONS") return new Response(null, { status: c.ok ? 204 : 403, headers: c.headers });
    if (request.method !== "POST") return reply(405, { code: "method_not_allowed" }, c.headers);
    if (!c.ok) return reply(403, { code: "origin_not_allowed" }, c.headers);

    if (env.LIMITER) {
      const ip = request.headers.get("CF-Connecting-IP") || "unknown";
      const { success } = await env.LIMITER.limit({ key: ip });
      if (!success) return reply(429, { code: "rate_limited" }, c.headers);
    }

    let body;
    try { body = await request.json(); } catch { return reply(400, { code: "bad_request" }, c.headers); }

    if (new URL(request.url).pathname === "/push/save") {
      if (!env.SUBS) return reply(503, { code: "push_unavailable" }, c.headers);
      return (await saveReminder(env, body)) ? reply(200, { ok: true }, c.headers) : reply(400, { code: "bad_request" }, c.headers);
    }

    const messages = cleanMessages(body && body.messages);
    if (!messages) return reply(400, { code: "bad_request" }, c.headers);
    const quick = body.tier === "quick";

    // ANTHROPIC_BASE_URL is only for local testing against a mock; leave it unset in production.
    const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY, baseURL: env.ANTHROPIC_BASE_URL || undefined });
    try {
      const res = await client.beta.messages.create({
        model: env.MODEL || "claude-opus-5-5",
        max_tokens: 16000,
        output_config: { effort: quick ? "low" : "medium" },
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        system: "You power an English-learning app for Arabic speakers. Reply with only the JSON object the user message asks for: no code fences, no text before or after it.",
        messages,
      });
      if (res.stop_reason === "refusal") return reply(422, { code: "refused" }, c.headers);
      const text = res.content.filter(b => b.type === "text").map(b => b.text).join("");
      return reply(200, { text }, c.headers);
    } catch (err) {
      if (err instanceof Anthropic.RateLimitError) return reply(429, { code: "rate_limited" }, c.headers);
      if (err instanceof Anthropic.AuthenticationError) return reply(502, { code: "server_key_invalid" }, c.headers);
      if (err instanceof Anthropic.BadRequestError) return reply(400, { code: "bad_request" }, c.headers);
      if (err instanceof Anthropic.APIError) return reply(502, { code: "upstream_error", status: err.status }, c.headers);
      return reply(502, { code: "upstream_unreachable" }, c.headers);
    }
  },

  // Cron trigger (see wrangler.toml): send lesson reminders that are due now.
  async scheduled(event, env, ctx) {
    if (!env.SUBS || !env.VAPID_PRIVATE_JWK) { console.log("reminders off: missing SUBS or VAPID_PRIVATE_JWK"); return; }
    ctx.waitUntil(runReminders(env, new Date(event.scheduledTime)).then(r => console.log("reminders", JSON.stringify(r))));
  },
};

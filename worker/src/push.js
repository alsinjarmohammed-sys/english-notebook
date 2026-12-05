// Lesson reminders: the app saves a push subscription with the learner's days, times and time zone;
// a cron trigger every 5 minutes sends an empty push to everyone whose lesson time has come.
// The service worker in the app turns that push into the notification text.

const b64u = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const DAY = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

async function keyFor(endpoint) {
  const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(endpoint));
  return "sub:" + b64u(h);
}

// Returns a clean record or null.
export function cleanReminder(body) {
  const sub = body && body.sub;
  if (!sub || typeof sub.endpoint !== "string" || !/^https:\/\//.test(sub.endpoint) || sub.endpoint.length > 1000) return null;
  const days = Array.isArray(body.days) ? [...new Set(body.days.map(Number).filter(d => Number.isInteger(d) && d >= 0 && d <= 6))] : [];
  const times = Array.isArray(body.times) ? [...new Set(body.times.filter(t => typeof t === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(t)))].slice(0, 4) : [];
  let tz = typeof body.tz === "string" ? body.tz : "UTC";
  try { new Intl.DateTimeFormat("en-US", { timeZone: tz }); } catch { tz = "UTC"; }
  return { endpoint: sub.endpoint, days, times, tz };
}

export async function saveReminder(env, body) {
  const r = cleanReminder(body);
  if (!r) return false;
  const key = await keyFor(r.endpoint);
  if (body.on === false || !r.days.length || !r.times.length) await env.SUBS.delete(key);
  else await env.SUBS.put(key, JSON.stringify(r));
  return true;
}

// Local weekday and minute-of-day in the learner's time zone.
function localNow(tz, now) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
    .formatToParts(now).map(x => [x.type, x.value]));
  return { day: DAY[p.weekday], min: +p.hour * 60 + +p.minute };
}

// A time is due when the current run falls in the 5 minutes that start at it, so each time fires once.
export function isDue(r, now) {
  const { day, min } = localNow(r.tz, now);
  if (!r.days.includes(day)) return false;
  return r.times.some(t => { const m = +t.slice(0, 2) * 60 + +t.slice(3); return min >= m && min < m + 5; });
}

async function vapidAuth(env, endpoint) {
  const aud = new URL(endpoint).origin;
  const enc = o => b64u(new TextEncoder().encode(JSON.stringify(o)));
  const unsigned = enc({ typ: "JWT", alg: "ES256" }) + "." + enc({ aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: env.VAPID_SUBJECT });
  const raw = env.VAPID_PRIVATE_JWK.trim(); // JSON, or the same JSON base64-encoded
  const jwk = JSON.parse(raw.startsWith("{") ? raw : atob(raw));
  const key = await crypto.subtle.importKey("jwk", jwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, new TextEncoder().encode(unsigned));
  return `vapid t=${unsigned}.${b64u(sig)}, k=${env.VAPID_PUBLIC_KEY}`;
}

async function sendPush(env, endpoint) {
  return fetch(endpoint, { method: "POST", headers: { TTL: "1800", Urgency: "normal", Authorization: await vapidAuth(env, endpoint), "Content-Length": "0" } });
}

export async function runReminders(env, now = new Date()) {
  let cursor, sent = 0, removed = 0;
  do {
    const page = await env.SUBS.list({ prefix: "sub:", cursor });
    for (const k of page.keys) {
      const r = await env.SUBS.get(k.name, "json");
      if (!r || !isDue(r, now)) continue;
      try {
        const res = await sendPush(env, r.endpoint);
        if (res.status === 404 || res.status === 410) { await env.SUBS.delete(k.name); removed++; }
        else if (res.ok) sent++;
        else console.log("push failed", res.status, await res.text());
      } catch (e) { console.log("push error", String(e)); }
    }
    cursor = page.list_complete ? undefined : page.cursor;
  } while (cursor);
  return { sent, removed };
}

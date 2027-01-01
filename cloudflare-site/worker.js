// 黑膠音樂會 — 公開網站（Cloudflare Worker）
// 網頁是 dist/（build.mjs 從 ../public 複製），這裡只處理 /api/*。
// 訪客：讀歌單（唯讀、有快取）、聽已經產生過的語音。管理者登入後才能呼叫 Gemini。不能寫回試算表。
// Secret：GEMINI_KEY、SHEET_ID、ADMIN_PASSWORD（至少 12 字元）；KV：STORE
import { DEFAULT_INTRO_MODEL, DEFAULT_TTS_MODELS, TTS_STYLES, generateIntro, parseTabs, retrySeconds, ttsBody, ttsCacheText } from "../gemini.js";
import pkg from "../package.json";

const json = (obj, status = 200, headers = {}) => new Response(JSON.stringify(obj), {
  status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", ...headers },
});
const enc = new TextEncoder();
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");

// ---------- 管理者登入 ----------
// 密碼正確就發一個簽章過的 cookie（30 天）。簽章金鑰含密碼與 Gemini 金鑰，換掉其中一個，舊的登入就全部失效
const COOKIE = "__Host-vinyl", LOGIN_DAYS = 30, MIN_PASSWORD = 12;
const loginReady = (env) => (env.ADMIN_PASSWORD || "").length >= MIN_PASSWORD;

async function same(a, b) {   // 先雜湊再比，長度和內容都不會從時間差漏出來
  const [x, y] = await Promise.all([a, b].map((v) => crypto.subtle.digest("SHA-256", enc.encode(v))));
  return crypto.subtle.timingSafeEqual(x, y);
}
async function sign(env, text) {
  const key = await crypto.subtle.importKey("raw", enc.encode(`${env.ADMIN_PASSWORD}\n${env.GEMINI_KEY || ""}`), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return hex(await crypto.subtle.sign("HMAC", key, enc.encode(text)));
}
const setCookie = (value, maxAge) => ({ "Set-Cookie": `${COOKIE}=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Strict` });

async function isAdmin(req, env) {
  if (!loginReady(env)) return false;
  const m = (req.headers.get("Cookie") || "").match(/(?:^|;\s*)__Host-vinyl=(\d+)\.([0-9a-f]{64})(?:;|$)/);
  return !!m && Number(m[1]) > Date.now() && same(m[2], await sign(env, m[1]));
}

async function login(req, env) {
  if (!loginReady(env)) return json({ error: "noPassword" }, 503);
  const { success } = await env.LOGIN_LIMIT.limit({ key: req.headers.get("CF-Connecting-IP") || "local" });
  if (!success) return json({ error: "tooMany" }, 429);
  const { password } = await readJson(req, 2000);
  if (typeof password !== "string" || !(await same(password, env.ADMIN_PASSWORD))) return json({ error: "wrongPassword" }, 401);
  const until = String(Date.now() + LOGIN_DAYS * 864e5);
  return json({ admin: true }, 200, setCookie(`${until}.${await sign(env, until)}`, LOGIN_DAYS * 86400));
}

async function readJson(req, max) {
  const text = await req.text();
  if (text.length > max) throw new Error("資料太長");
  const d = JSON.parse(text || "{}");
  return d && typeof d === "object" ? d : {};
}

// ---------- 歌單（Google 試算表，唯讀）----------
// 整份歌單存成 KV 的一筆（免費方案每天只能寫 1000 次）。超過 5 分鐘先回舊的、背景更新；超過 1 小時就等新的
const SHEET_KEY = "sheets", FRESH = 5 * 60e3, STALE = 60 * 60e3;
let memo = null, loading = null, lastTry = 0;

async function fetchSheets(env, old) {
  const base = `https://docs.google.com/spreadsheets/d/${env.SHEET_ID}`;
  const page = await fetch(`${base}/htmlview`, { signal: AbortSignal.timeout(20000) });
  const tabs = page.ok ? parseTabs(await page.text()) : [];
  if (!tabs.length) throw new Error("讀不到試算表分頁");
  const list = await Promise.all(tabs.map(async (t) => {
    try {
      const r = await fetch(`${base}/export?format=csv&gid=${t.gid}`, { signal: AbortSignal.timeout(20000) });
      if (!r.ok || !/csv/i.test(r.headers.get("content-type") || "")) throw new Error();
      return { ...t, csv: await r.text() };
    } catch {
      const was = old?.tabs.find((x) => x.gid === t.gid)?.csv;   // 這個分頁這次讀不到：先用上次的
      return was === undefined ? { ...t, error: "暫時讀不到" } : { ...t, csv: was };
    }
  }));
  const snap = { t: Date.now(), tabs: list };
  await env.STORE.put(SHEET_KEY, JSON.stringify(snap)).catch(() => {});   // 寫入額度用完也照樣能回應
  return snap;
}

function refresh(env) {
  lastTry = Date.now();
  loading ??= fetchSheets(env, memo).then((s) => (memo = s)).finally(() => { loading = null; });
  return loading;
}

async function sheets(env, ctx) {
  const age = () => Date.now() - (memo?.t ?? 0);
  if (age() > FRESH) {
    const kv = await env.STORE.get(SHEET_KEY, "json").catch(() => null);
    if (kv && kv.t > (memo?.t ?? 0)) memo = kv;
  }
  if (age() > STALE) {
    try { await refresh(env); } catch (e) { if (!memo) throw e; }
  } else if (age() > FRESH && Date.now() - lastTry > 60e3) ctx.waitUntil(refresh(env).catch(() => {}));
  return memo.tabs;
}

// ---------- 語音 ----------
const wavHeaders = { "Content-Type": "audio/wav", "Cache-Control": "private, max-age=86400", "X-Content-Type-Options": "nosniff" };

function pcmToWav(pcm, rate) {
  const out = new Uint8Array(44 + pcm.length), v = new DataView(out.buffer);
  const str = (at, s) => out.set(enc.encode(s), at);
  str(0, "RIFF"); v.setUint32(4, 36 + pcm.length, true); str(8, "WAVEfmt ");
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  str(36, "data"); v.setUint32(40, pcm.length, true);
  out.set(pcm, 44);
  return out;
}

const quotaUntil = new Map();
async function tts(req, env) {
  const d = await readJson(req, 20000);
  const text = String(d.text || "").slice(0, 3000);
  if (!text) return json({ error: "沒有朗讀內容" }, 400);
  const voice = /^[A-Za-z]{1,30}$/.test(d.voice || "") ? d.voice : "Kore", lang = Object.hasOwn(TTS_STYLES, d.lang) ? d.lang : "zh-TW";
  const key = "tts:" + hex(await crypto.subtle.digest("SHA-1", enc.encode(ttsCacheText(voice, lang, text))));
  const hit = await env.STORE.get(key, { type: "stream", cacheTtl: 86400 });
  if (hit) return new Response(hit, { headers: wavHeaders });
  if (!env.GEMINI_KEY || !(await isAdmin(req, env))) return json({ error: "notCached", notCached: true }, 404);   // 訪客：前端改用瀏覽器語音

  let lastErr = "";
  for (const model of DEFAULT_TTS_MODELS) {
    if ((quotaUntil.get(model) ?? 0) > Date.now()) continue;
    let r, raw;
    try {
      r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: "POST", headers: { "Content-Type": "application/json", "x-goog-api-key": env.GEMINI_KEY },
        body: ttsBody(model, voice, lang, text), signal: AbortSignal.timeout(120000),
      });
      raw = await r.text();
    } catch { lastErr = `${model} 沒有回應`; continue; }
    // 回應有好幾 MB，只挑出語音那一段，不整份 JSON.parse（免費方案的 CPU 時間很短）
    const at = r.ok ? raw.search(/"data"\s*:\s*"/) : -1;
    if (at < 0) {
      let e = {};
      try { e = JSON.parse(raw); } catch {}
      lastErr = e.error?.message || `${model} 沒有回傳語音`;
      if (r.status === 429 && /quota/i.test(lastErr)) quotaUntil.set(model, Date.now() + retrySeconds(e) * 1000);
      continue;
    }
    const from = raw.indexOf('"', raw.indexOf(":", at)) + 1, to = raw.indexOf('"', from);
    const mime = raw.slice(0, at).match(/"mimeType"\s*:\s*"([^"]+)"/)?.[1] || raw.slice(to).match(/"mimeType"\s*:\s*"([^"]+)"/)?.[1] || "";
    let audio = new Uint8Array(Buffer.from(raw.slice(from, to), "base64"));
    if (!/wav/i.test(mime)) audio = pcmToWav(audio, Number(mime.match(/rate=(\d+)/)?.[1]) || 24000);
    await env.STORE.put(key, audio).catch(() => {});   // 空間或額度滿了就不存，這次照樣播
    return new Response(audio, { headers: wavHeaders });
  }
  const waits = DEFAULT_TTS_MODELS.map((m) => (quotaUntil.get(m) ?? 0) - Date.now()).filter((ms) => ms > 0);
  if (waits.length) return json({ error: "quota", quota: true, retrySec: Math.ceil(Math.min(...waits) / 1000) }, 429);
  return json({ error: `語音合成失敗：${lastErr}` }, 502);
}

// ---------- 路由 ----------
async function api(req, env, ctx, url) {
  const route = `${req.method} ${url.pathname}`;
  // 會改變狀態或花額度的都是 POST，只接受從這個網站送出的
  if (req.method === "POST" && req.headers.get("Origin") !== url.origin) return json({ error: "forbidden" }, 403);

  if (route === "GET /api/config") {
    const admin = await isAdmin(req, env);
    return json({ site: true, admin, hasKey: admin && !!env.GEMINI_KEY, version: pkg.version });
  }
  if (route === "GET /api/sheet/tabs") return json({ tabs: await sheets(env, ctx) });
  if (route === "POST /api/tts") return tts(req, env);
  if (route === "POST /api/login") return login(req, env);
  if (route === "POST /api/logout") return json({ admin: false }, 200, setCookie("", 0));
  if (route === "POST /api/intro") {
    if (!(await isAdmin(req, env))) return json({ error: "請先以管理者登入" }, 401);
    const d = await readJson(req, 5000);
    if (!d.title) return json({ error: "請先填歌名" }, 400);
    return json(await generateIntro(d, { key: env.GEMINI_KEY, model: DEFAULT_INTRO_MODEL }));
  }
  return json({ error: "Not found" }, 404);
}

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    if (!url.pathname.startsWith("/api/")) return new Response("Not found", { status: 404 });
    try { return await api(req, env, ctx, url); } catch (e) { return json({ error: e?.message || "伺服器錯誤" }, 500); }
  },
};

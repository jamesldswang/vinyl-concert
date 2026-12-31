// 黑膠音樂會 — 本機伺服器
// 提供 public/ 靜態檔案，並在 /api/intro 用 Gemini 產生歌曲簡介（可選功能）。
import http from "node:http";
import fs from "node:fs";
import crypto from "node:crypto";
import path from "node:path";
import { execFile, spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { createGoogle } from "./google.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(here, "public");
const CONFIG = process.env.VINYL_CONFIG || path.join(here, "config.json");   // VINYL_CONFIG：測試用
const PORT = Number(process.env.PORT) || 5178;
const VERSION = JSON.parse(fs.readFileSync(path.join(here, "package.json"), "utf8")).version;

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
};

function readConfig() {
  try { return JSON.parse(fs.readFileSync(CONFIG, "utf8")); } catch { return {}; }
}

const google = createGoogle({ readConfig, writeConfig: (c) => fs.writeFileSync(CONFIG, JSON.stringify(c, null, 2)), port: PORT });

// Google 登入與同義字同步。只接受本機這個網頁
const LOGIN_TEXT = {
  "": "✔ 登入完成，可以關掉這個分頁，回到黑膠音樂會。<br>Signed in. You can close this tab.",
  denied: "登入已取消，可以關掉這個分頁。<br>Sign-in was cancelled.",
  noScope: "還缺一個權限：請重新登入，並勾選「查看及管理應用程式本身的設定資料」。<br>Please sign in again and tick the app data permission.",
  badState: "這個登入連結已經失效，請回黑膠音樂會重新按「用 Google 登入」。<br>This sign-in link has expired. Please start again.",
};
async function googleRoute(req, res, name) {
  if (req.method !== "POST" || !fromThisPage(req)) return sendJson(res, 403, { error: "forbidden" });
  try {
    if (name === "status") return sendJson(res, 200, google.status());
    if (name === "client") { google.setClient(await readBody(req)); return sendJson(res, 200, google.status()); }
    if (name === "login") return sendJson(res, 200, { url: google.loginUrl() });
    if (name === "logout") { await google.logout(); return sendJson(res, 200, google.status()); }
    if (name === "sync") return sendJson(res, 200, await google.sync(await readBody(req)));
    return sendJson(res, 404, { error: "Not found" });
  } catch (e) { return sendJson(res, 400, { error: typeof e?.code === "string" && /^[a-zA-Z]+$/.test(e.code) ? e.code : "offline" }); }
}

function geminiKey() {
  return readConfig().geminiKey || process.env.GEMINI_API_KEY || "";
}
// 可在 config.json 用 "geminiModel" 改模型
const geminiModel = () => readConfig().geminiModel || "gemini-flash-latest";
// 歌單 CSV 資料夾（可在設定裡改，存在 config.json 的 csvFolder）
const DEFAULT_CSV_FOLDER = "G:\\我的雲端硬碟\\AI\\Obsidian  repository\\AI Tool\\vinyl-concert";
const csvFolder = () => readConfig().csvFolder || DEFAULT_CSV_FOLDER;
// 只接受資料夾裡的 .csv 檔名，不能用 ..\ 跑到別的地方
function csvPath(name) {
  name = String(name || "");
  if (!/\.csv$/i.test(name) || path.basename(name) !== name) throw new Error("檔名不正確");
  return path.join(csvFolder(), name);
}
const FALLBACK_MODELS = ["gemini-flash-lite-latest", "gemini-3.5-flash-lite", "gemini-3.1-flash-lite"];

// ---------- Google 試算表（每個分頁是一份歌單）----------
// config.json：sheetId（試算表 ID）、scriptUrl（Cloudflare Worker 網址，或直接用 Apps Script 網頁應用程式網址；兩者收的資料一樣）
// Apps Script 密碼不顯示、不存設定：以每個字元的 8 位元二補數（256 − 字元碼）存在這裡，用時再轉回；要和 apps-script.gs 的 KEY 一樣
const SCRIPT_KEY_TC = [207, 140, 206, 156, 205, 150, 204, 158, 203, 152, 202, 155];
const scriptKey = () => String.fromCharCode(...SCRIPT_KEY_TC.map((n) => (256 - n) & 255));
// 有 Apps Script 就全部經由它讀寫（試算表不公開也行）；沒有就用公開連結唯讀
const sheetId = () => readConfig().sheetId || "";
const scriptUrl = () => readConfig().scriptUrl || "";
const sheetIdFrom = (v) => String(v || "").match(/\/d\/([\w-]{20,})/)?.[1] || (/^[\w-]{20,}$/.test(String(v).trim()) ? String(v).trim() : "");
const toCsv = (rows) => rows.map((r) => r.map((v) => { v = String(v ?? ""); return /[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v; }).join(",")).join("\r\n");

async function callScript(params) {
  const url = scriptUrl();
  if (!url) throw new Error("尚未設定 Worker／Apps Script 網址");
  // Apps Script 的 POST 會先轉址，fetch 依規定改用 GET 取回執行結果
  const r = await fetch(url, {
    method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify({ ...params, key: scriptKey() }),
    signal: AbortSignal.timeout(60000),
  });
  const text = await r.text();
  let d;
  try { d = JSON.parse(text); } catch { throw new Error("Worker／Apps Script 沒有回傳資料，請確認網址與部署設定"); }
  if (!d.ok) throw new Error(d.error || "Worker／Apps Script 執行失敗");
  return d;
}

async function sheetTabs() {
  if (scriptUrl()) return (await callScript({ action: "tabs" })).tabs;
  const id = sheetId();
  if (!id) throw new Error("尚未設定 Google 試算表");
  const r = await fetch(`https://docs.google.com/spreadsheets/d/${id}/htmlview`, { signal: AbortSignal.timeout(30000) });
  const html = await r.text();
  // 公開檢視頁裡有 {name: "分頁名稱", pageUrl: "...", gid: "101"}
  const tabs = [...html.matchAll(/\{name: "((?:[^"\\]|\\.)*)", pageUrl: "[^"]*", gid: "(\d+)"/g)].map((m) => ({
    gid: m[2], name: JSON.parse(`"${m[1].replace(/\\x([0-9a-f]{2})/gi, "\\u00$1")}"`),
  }));
  if (!tabs.length) throw new Error("讀不到分頁，試算表可能沒有公開（共用設定要「知道連結的任何人」），或請設定 Apps Script");
  return tabs;
}

async function sheetCsv(gid) {
  if (scriptUrl()) return toCsv((await callScript({ action: "read", gid })).rows);
  const id = sheetId();
  if (!id) throw new Error("尚未設定 Google 試算表");
  const r = await fetch(`https://docs.google.com/spreadsheets/d/${id}/export?format=csv&gid=${gid}`, { signal: AbortSignal.timeout(30000) });
  if (!r.ok || !/csv/i.test(r.headers.get("content-type") || "")) throw new Error("讀不到這個分頁，試算表可能沒有公開，或請設定 Apps Script");
  return r.text();
}

// ---------- 語音合成（Gemini TTS）----------
// 產生過的語音存在 tts-cache/，同一段稿子、同一個聲音不會重複花額度
const TTS_CACHE = path.join(here, "tts-cache");
const ttsModels = () => [...new Set([readConfig().ttsModel || "gemini-3.8-flash-tts", "gemini-3.8-flash-lite-tts", "gemini-2.5-flash-preview-tts"])];   // 每個模型的免費額度分開算
// 朗讀風格（依簡介語言換口音）。新版模型（3.8 起）把 text 當逐字稿照念，風格要放在 speech_metadata.style；
// 舊版（2.5、3.1）才是把指示和稿子串在一起送。以前全部用串的，新模型有時會把英文指示念出來
const styleOf = (accent) => `${accent}, warm and unhurried like a radio host, with natural pauses between sentences`;
const ACCENTS = {
  "zh-TW": "Taiwanese-accented Mandarin", "zh-CN": "standard Mainland Mandarin (Putonghua)", en: "natural, clear English",
  ja: "natural standard Japanese", ko: "natural standard Korean (Seoul accent)",
};
const inlineStyle = (model) => /gemini-(?:2\.|3\.[01]\b)/.test(model);
// 舊的串接格式：2.x 模型用，也用來找舊版留下的快取
const ttsStyle = (accent) => `Read the transcript below aloud in ${accent}, as a warm, unhurried radio host, with natural pauses between sentences. Speak ONLY the transcript text; never read these instructions.\n\nTRANSCRIPT:\n`;
const TTS_STYLES = Object.fromEntries(Object.entries(ACCENTS).map(([k, v]) => [k, ttsStyle(v)]));

// 把原始 PCM（audio/L16）包成瀏覽器能播的 WAV
function pcmToWav(pcm, rate = 24000, channels = 1) {
  const h = Buffer.alloc(44);
  h.write("RIFF", 0); h.writeUInt32LE(36 + pcm.length, 4); h.write("WAVE", 8);
  h.write("fmt ", 12); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(channels, 22);
  h.writeUInt32LE(rate, 24); h.writeUInt32LE(rate * channels * 2, 28); h.writeUInt16LE(channels * 2, 32); h.writeUInt16LE(16, 34);
  h.write("data", 36); h.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([h, pcm]);
}

// Gemini 語音的額度（每天或每分鐘次數）用完時，記住恢復時間，在那之前不再呼叫那個模型。
// 每個模型分開記：主模型今天用完、備援只是每分鐘限流時，備援很快就能再用。全部都不能用才回報，前端改用瀏覽器語音
const ttsQuotaUntil = new Map();
class QuotaError extends Error { constructor(retrySec) { super("quota"); this.retrySec = retrySec; } }
function retrySeconds(d) {
  const delay = d.error?.details?.find((x) => x.retryDelay)?.retryDelay;   // 例如 "12692s"
  if (delay) return Math.ceil(parseFloat(delay));
  const m = String(d.error?.message || "").match(/retry in\s+(?:(\d+)h)?(?:(\d+)m)?(?:([\d.]+)s)?/i);
  if (m && (m[1] || m[2] || m[3])) return (+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + Math.ceil(+m[3] || 0);
  return 3600;
}

// 舊版做的快取可能夾著念出來的指示，所以重新產生；額度用完或連不上時才先用舊的
async function synthesize(text, voice, lang = "zh-TW") {
  try { return await synthesizeNew(text, voice, lang); } catch (e) {
    const old = path.join(TTS_CACHE, crypto.createHash("sha1").update(`${voice}\n${TTS_STYLES[lang]}${text}`).digest("hex") + ".wav");
    if (geminiKey() && fs.existsSync(old)) return fs.readFileSync(old);
    throw e;
  }
}
async function synthesizeNew(text, voice, lang) {
  const key = geminiKey();
  if (!key) throw new Error("尚未設定 Gemini API 金鑰");
  const file = path.join(TTS_CACHE, crypto.createHash("sha1").update(`v2\n${voice}\n${styleOf(ACCENTS[lang])}\n${text}`).digest("hex") + ".wav");
  if (fs.existsSync(file)) return fs.readFileSync(file);

  let lastErr = "";
  const quotaLeft = (model) => (ttsQuotaUntil.get(model) ?? 0) - Date.now();
  for (const model of ttsModels()) {
    if (quotaLeft(model) > 0) continue;
    let r;
    try {
      r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": key },
        body: JSON.stringify({
          contents: [{ role: "user", parts: [inlineStyle(model) ? { text: TTS_STYLES[lang] + text } : { text, speech_metadata: { style: styleOf(ACCENTS[lang]) } }] }],
          generationConfig: { responseModalities: ["AUDIO"], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } } } },
        }),
        signal: AbortSignal.timeout(120000),
      });
    } catch (e) {
      lastErr = e?.name === "TimeoutError" ? `${model} 逾時` : "連不上 Gemini";
      continue;
    }
    const d = await r.json().catch(() => ({}));
    const data = d.candidates?.[0]?.content?.parts?.find((p) => p.inlineData)?.inlineData;
    if (!r.ok || !data) {
      lastErr = d.error?.message || `${model} 沒有回傳語音`;
      if (r.status === 429 && /quota/i.test(lastErr)) ttsQuotaUntil.set(model, Date.now() + retrySeconds(d) * 1000);
      continue;
    }
    let audio = Buffer.from(data.data, "base64");
    if (!/wav/i.test(data.mimeType)) audio = pcmToWav(audio, Number(data.mimeType.match(/rate=(\d+)/)?.[1]) || 24000);
    fs.mkdirSync(TTS_CACHE, { recursive: true });
    fs.writeFileSync(file, audio);
    return audio;
  }
  const waits = ttsModels().map(quotaLeft).filter((ms) => ms > 0);
  if (waits.length) throw new QuotaError(Math.ceil(Math.min(...waits) / 1000));   // 最快恢復的那個
  throw new Error(`語音合成失敗：${lastErr}`);
}

const INTRO_SCHEMA = {
  type: "OBJECT",
  properties: {
    composer: { type: "STRING", description: "作曲者" },
    lyricist: { type: "STRING", description: "作詞者" },
    singer: { type: "STRING", description: "演唱者（原唱或此版本演唱者）" },
    year: { type: "STRING", description: "發行年份，不確定則留空字串" },
    background: { type: "STRING", description: "歌曲背景重點，100 字內" },
    script: { type: "STRING", description: "主持人口吻的一分鐘朗讀稿" },
    language: { type: "STRING", enum: ["zh", "en", "ja", "ko", "nan", "other"], description: "這首歌演唱的語言：zh 中文（國語、粵語都算）、en 英文、ja 日文、ko 韓文、nan 台語、other 其他" },
  },
  required: ["composer", "lyricist", "singer", "year", "background", "script", "language"],
  propertyOrdering: ["composer", "lyricist", "singer", "year", "background", "script", "language"],
};

// 簡介語言：寫作語言、一分鐘大約的長度、不確定時填的字
const INTRO_LANG = {
  "zh-TW": { name: "繁體中文（台灣用語）", len: "約 230～260 個中文字", unknown: "不詳" },
  "zh-CN": { name: "简体中文（中国大陆用语）", len: "约 230～260 个中文字", unknown: "不详" },
  en: { name: "English", len: "about 150–170 words", unknown: "Unknown" },
  ja: { name: "日本語", len: "約 300～350 文字", unknown: "不明" },
  ko: { name: "한국어", len: "약 280～330자", unknown: "알 수 없음" },
};
const systemPrompt = (lang) => {
  const L = INTRO_LANG[lang] || INTRO_LANG["zh-TW"];
  return `你是黑膠音樂會的主持人，用溫暖、有畫面感的語氣介紹歌曲。
使用者給你歌名（可能附上演唱者或 YouTube 標題），請整理：作曲、作詞、演唱者、發行年份、歌曲背景、歌曲演唱的語言，
並寫一段約 60 秒朗讀長度（${L.len}）的開場稿：先點出歌名與演唱者，再說作曲作詞者、創作或發行背景、聽歌時可以留意的地方，最後以一句引導大家聆聽的話收尾。
background 與 script 一律用「${L.name}」撰寫；人名、歌名用該語言常見的寫法。
只寫你有把握的事實；不確定的欄位填「${L.unknown}」，年份不確定就留空字串，稿子裡也不要編造細節。`;
};

async function generateIntro({ title, singer, youtube, lang }) {
  const key = geminiKey();
  if (!key) throw new Error("尚未設定 Gemini API 金鑰（右上角「設定」）。");
  const hint = [`歌名：${title}`, singer && `演唱者：${singer}`, youtube && `YouTube 連結：${youtube}`]
    .filter(Boolean).join("\n");

  const body = JSON.stringify({
    systemInstruction: { parts: [{ text: systemPrompt(lang) }] },
    contents: [{ role: "user", parts: [{ text: hint }] }],
    generationConfig: { responseMimeType: "application/json", responseSchema: INTRO_SCHEMA, temperature: 0.7 },
  });

  // 主模型忙碌（503/500/429）或 25 秒內沒回應，就依序改用備援的輕量模型（通常幾秒就好）
  const attempts = [...new Set([geminiModel(), ...FALLBACK_MODELS])];
  let r, d, lastErr = "";
  for (let i = 0; i < attempts.length; i++) {
    try {
      r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${attempts[i]}:generateContent`, {
        method: "POST", headers: { "Content-Type": "application/json", "x-goog-api-key": key }, body,
        signal: AbortSignal.timeout(i === 0 ? 25000 : 30000),
      });
    } catch (e) {
      if (e?.name === "TimeoutError") { lastErr = `${attempts[i]} 逾時`; r = { ok: false, status: 504 }; continue; }
      throw new Error("連不上 Gemini API，請檢查網路。");
    }
    d = await r.json().catch(() => ({}));
    if (r.ok) break;
    lastErr = d.error?.message || String(r.status);
    if (r.status === 400 || r.status === 401 || r.status === 403) throw new Error(`Gemini 金鑰無效或沒有權限（${lastErr}）`);
    if (![429, 500, 503, 504, 404].includes(r.status)) throw new Error(`Gemini 錯誤：${lastErr}`);
  }
  if (!r.ok) throw new Error(r.status === 429 ? "Gemini 額度用完或請求太頻繁，稍等再試。" : `Gemini 目前忙碌，請稍後再試（${lastErr}）`);
  const cand = d.candidates?.[0];
  if (!cand) throw new Error(`Gemini 沒有回應（${d.promptFeedback?.blockReason || "未知原因"}），請手動填寫簡介。`);
  if (cand.finishReason && cand.finishReason !== "STOP") throw new Error(`Gemini 回應未完成（${cand.finishReason}），請再試一次。`);
  const text = (cand.content?.parts || []).filter((p) => !p.thought).map((p) => p.text || "").join("");
  return JSON.parse(text);
}

function sendJson(res, status, obj) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(obj));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = []; let size = 0; // 先收齊再解碼，避免中文字被切在兩個區塊之間變亂碼
    req.on("data", (c) => { chunks.push(c); size += c.length; if (size > 8e6) req.destroy(); });
    req.on("end", () => { const data = Buffer.concat(chunks).toString("utf8"); try { resolve(data ? JSON.parse(data) : {}); } catch (e) { reject(e); } });
    req.on("error", reject);
  });
}

// 音控「全螢幕」：網頁不能自己進全螢幕（語音不算使用者操作），所以由伺服器按一下真的 F11，送到最前面的視窗
// （網頁只在自己是焦點視窗時才呼叫）。只按 F11、只接受本機這個網頁：Host／Origin 要是本機，
// 還要有自訂標頭 X-Vinyl（其他網站送不出來，會卡在 CORS 預檢）
let f11Busy = false;
function fromThisPage(req) {
  const host = req.headers.host ?? "";
  return /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host) && req.headers.origin === `http://${host}` && req.headers["x-vinyl"] === "1";
}
const sendKeys = (keys, done) => execFile("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", `(New-Object -ComObject WScript.Shell).SendKeys('${keys}')`],
  { windowsHide: true, timeout: 10000 }, done);
function pressF11(req, res) {
  if (!fromThisPage(req)) return sendJson(res, 403, { error: "forbidden" });
  if (process.platform !== "win32") return sendJson(res, 501, { error: "只支援 Windows" });
  if (f11Busy) return sendJson(res, 429, { error: "busy" });
  f11Busy = true;
  sendKeys("{F11}", (err) => {
    setTimeout(() => { f11Busy = false; }, 800);   // 連按兩次會開了又關
    sendJson(res, err ? 500 : 200, err ? { error: "按 F11 失敗" } : { ok: true });
  });
}

// 音控「關機」「關閉程式」：網頁那邊要先問、再說「確定關機」「確定關閉」才會呼叫。和 F11 一樣只接受本機這個網頁。
// POWER_DRY=1（測試用）：只回應，不真的關機或結束
const SHUTDOWN_SEC = 60;
// 在黑色視窗顯示訊息。不要直接用 console.log：使用者點到視窗時 Windows 進入「選取」模式，寫字的程式會整個停住，網頁就沒回應；
// 交給另一個程序寫，停住的是它，伺服器照常運作
const note = (msg) => spawn(process.execPath, ["-e", "console.log(process.argv[1])", msg], { stdio: ["ignore", "inherit", "inherit"] }).on("error", () => {});
function power(req, res, action) {
  if (!fromThisPage(req)) return sendJson(res, 403, { error: "forbidden" });
  if (process.platform !== "win32" && action !== "quit") return sendJson(res, 501, { error: "只支援 Windows" });
  if (process.env.POWER_DRY === "1") { note(`[POWER_DRY] ${action}`); return sendJson(res, 200, { ok: true, seconds: SHUTDOWN_SEC }); }
  if (action !== "quit") {
    // 60 秒後關機，期間 shutdown /a 可以取消；不加 /f，有沒存檔的程式時 Windows 會等使用者處理
    const args = action === "shutdown" ? ["/s", "/t", String(SHUTDOWN_SEC), "/c", `黑膠音樂會：音控關機，${SHUTDOWN_SEC} 秒後關機（說「取消關機」或執行 shutdown /a 取消）`] : ["/a"];
    return execFile("shutdown.exe", args, { windowsHide: true, timeout: 10000 }, (err) => {
      // 1116＝本來就沒有排定的關機，取消時當成成功
      if (err && !(action === "cancel" && err.code === 1116)) sendJson(res, 500, { error: "關機指令失敗" });
      else sendJson(res, 200, { ok: true, seconds: SHUTDOWN_SEC });
    });
  }
  // 關閉程式：先回應，按 Ctrl+W 關掉網頁（網頁只在自己是焦點視窗時呼叫），再結束伺服器
  sendJson(res, 200, { ok: true });
  const done = () => { server.close(); setTimeout(() => process.exit(0), 300); };
  if (process.platform !== "win32") setTimeout(done, 500); else setTimeout(() => sendKeys("^w", done), 600);
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);

  if (url.pathname === "/api/f11" && req.method === "POST") return pressF11(req, res);
  const pw = { "/api/shutdown": "shutdown", "/api/shutdown-cancel": "cancel", "/api/quit": "quit" }[url.pathname];
  if (pw && req.method === "POST") return power(req, res, pw);

  if (url.pathname.startsWith("/api/google/")) return googleRoute(req, res, url.pathname.slice(12));
  if (google.isCallback(url)) {
    const code = await google.callback(url);
    res.writeHead(code ? 400 : 200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" });
    return res.end(`<!doctype html><meta charset="utf-8"><title>黑膠音樂會</title><body style="font:20px/1.8 sans-serif;background:#2a1c10;color:#f4e9d2;display:grid;place-items:center;height:90vh;text-align:center"><p>${LOGIN_TEXT[code] ?? "登入沒有成功，請回黑膠音樂會再試一次。<br>Sign-in failed. Please try again."}</p>`);
  }

  if (url.pathname === "/api/intro" && req.method === "POST") {
    try {
      const body = await readBody(req);
      if (!body.title) return sendJson(res, 400, { error: "請先填歌名" });
      sendJson(res, 200, await generateIntro(body));
    } catch (err) {
      sendJson(res, 500, { error: err?.message || String(err) });
    }
    return;
  }

  if (url.pathname === "/api/tts" && req.method === "POST") {
    try {
      const { text, voice, lang } = await readBody(req);
      if (!text) return sendJson(res, 400, { error: "沒有朗讀內容" });
      const audio = await synthesize(String(text).slice(0, 3000), /^[A-Za-z]+$/.test(voice || "") ? voice : "Kore", TTS_STYLES[lang] ? lang : "zh-TW");
      res.writeHead(200, { "Content-Type": "audio/wav", "Content-Length": audio.length });
      res.end(audio);
    } catch (err) {
      if (err instanceof QuotaError) return sendJson(res, 429, { error: "quota", quota: true, retrySec: err.retrySec });
      sendJson(res, 500, { error: err?.message || String(err) });
    }
    return;
  }

  // 歌單資料夾：設定路徑、列出 CSV、讀檔、存檔
  if (url.pathname === "/api/csv-folder" && req.method === "POST") {
    const { folder } = await readBody(req).catch(() => ({}));
    const cfg = readConfig();
    if (folder && folder.trim()) cfg.csvFolder = folder.trim(); else delete cfg.csvFolder;
    fs.writeFileSync(CONFIG, JSON.stringify(cfg, null, 2));
    return sendJson(res, 200, { csvFolder: csvFolder(), exists: fs.existsSync(csvFolder()) });
  }
  if (url.pathname === "/api/csv/list") {
    const dir = csvFolder();
    try {
      const files = fs.readdirSync(dir).filter((f) => /\.csv$/i.test(f))
        .map((f) => ({ name: f, mtime: fs.statSync(path.join(dir, f)).mtimeMs }))
        .sort((a, b) => b.mtime - a.mtime);
      return sendJson(res, 200, { folder: dir, files });
    } catch {
      return sendJson(res, 404, { folder: dir, error: `找不到資料夾：${dir}` });
    }
  }
  if (url.pathname === "/api/csv/file") {
    try {
      const file = csvPath(url.searchParams.get("name"));
      if (req.method === "GET") {
        const data = fs.readFileSync(file); // 先讀檔再送表頭：讀不到時才能改回錯誤訊息，不會讓伺服器當掉
        res.writeHead(200, { "Content-Type": "application/octet-stream", "Cache-Control": "no-store" });
        return res.end(data); // 原始位元組，交給瀏覽器判斷 UTF-8 或 Big5
      }
      if (req.method === "POST") {
        const { text } = await readBody(req);
        fs.writeFileSync(file, "\uFEFF" + String(text ?? "")); // BOM 讓 Excel 正確顯示中文
        return sendJson(res, 200, { saved: file });
      }
    } catch (e) {
      return sendJson(res, 400, { error: e.code === "ENOENT" ? "找不到檔案或資料夾" : e.message });
    }
  }

  // Google 試算表：設定、列出分頁、讀分頁（回傳 CSV）、寫回分頁
  if (url.pathname === "/api/sheet-config" && req.method === "POST") {
    const { sheet, script } = await readBody(req).catch(() => ({}));
    const cfg = readConfig();
    if (sheet !== undefined) { const id = sheetIdFrom(sheet); if (id) cfg.sheetId = id; else delete cfg.sheetId; }
    if (script !== undefined) {
      const u = String(script).trim();
      if (u && !/^https:\/\/[^\s/]+\/?\S*$/.test(u)) return sendJson(res, 400, { error: "網址要以 https:// 開頭（Cloudflare Worker 或 Apps Script 的網址）" });
      if (u) cfg.scriptUrl = u; else delete cfg.scriptUrl;
    }
    delete cfg.scriptKey;   // 舊版存的密碼，現在改用程式裡的
    fs.writeFileSync(CONFIG, JSON.stringify(cfg, null, 2));
    return sendJson(res, 200, { sheetId: cfg.sheetId || "", scriptUrl: cfg.scriptUrl || "" });
  }
  if (url.pathname.startsWith("/api/sheet/")) {
    try {
      if (url.pathname === "/api/sheet/tabs") return sendJson(res, 200, { tabs: await sheetTabs() });
      const gid = url.searchParams.get("gid") || "";
      if (!/^\d+$/.test(gid)) throw new Error("分頁編號不正確");
      if (url.pathname === "/api/sheet/read") {
        const csv = await sheetCsv(gid);
        res.writeHead(200, { "Content-Type": "text/csv; charset=utf-8", "Cache-Control": "no-store" });
        return res.end(csv);
      }
      if (url.pathname === "/api/sheet/write" && req.method === "POST") {
        const { header, rows } = await readBody(req);
        if (!Array.isArray(header) || !Array.isArray(rows)) throw new Error("資料格式不正確");
        return sendJson(res, 200, await callScript({ action: "write", gid, header, rows }));
      }
      return sendJson(res, 404, { error: "Not found" });
    } catch (e) {
      return sendJson(res, 400, { error: e?.name === "TimeoutError" ? "連線 Google 逾時" : e?.message || String(e) });
    }
  }

  if (url.pathname === "/api/config") {
    if (req.method === "GET") return sendJson(res, 200, {
      hasKey: !!geminiKey(), version: VERSION, csvFolder: csvFolder(),
      sheetId: sheetId(), scriptUrl: scriptUrl(),
    });
    if (req.method === "POST") {
      const { apiKey } = await readBody(req).catch(() => ({}));
      const cfg = readConfig();
      delete cfg.apiKey;
      if (apiKey) cfg.geminiKey = apiKey.trim(); else delete cfg.geminiKey;
      fs.writeFileSync(CONFIG, JSON.stringify(cfg, null, 2));
      return sendJson(res, 200, { hasKey: !!cfg.geminiKey });
    }
  }

  // 靜態檔案
  let file = path.normalize(path.join(PUBLIC, decodeURIComponent(url.pathname === "/" ? "/index.html" : url.pathname)));
  if (!file.startsWith(PUBLIC)) { res.writeHead(403); return res.end(); }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); return res.end("Not found"); }
    res.writeHead(200, { "Content-Type": MIME[path.extname(file)] || "application/octet-stream", "Cache-Control": "no-cache" });
    res.end(data);
  });
});

server.listen(PORT, "127.0.0.1", () => {
  note(`黑膠音樂會已啟動：http://localhost:${PORT}`);
});

// 黑膠音樂會 — 本機伺服器
// 提供 public/ 靜態檔案，並在 /api/intro 用 Claude 產生歌曲簡介（可選功能）。
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Anthropic from "@anthropic-ai/sdk";

const here = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(here, "public");
const CONFIG = path.join(here, "config.json");
const PORT = Number(process.env.PORT) || 5178;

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

function makeClient() {
  const { apiKey } = readConfig();
  // 有在設定頁存金鑰就用它；否則交給 SDK 從環境變數 / ant auth login 取得憑證
  return apiKey ? new Anthropic({ apiKey }) : new Anthropic();
}

const INTRO_SCHEMA = {
  type: "object",
  properties: {
    composer: { type: "string", description: "作曲者" },
    lyricist: { type: "string", description: "作詞者" },
    singer: { type: "string", description: "演唱者（原唱或此版本演唱者）" },
    year: { type: "string", description: "發行年份，不確定則留空字串" },
    background: { type: "string", description: "歌曲背景重點，100 字內" },
    script: { type: "string", description: "主持人口吻的一分鐘朗讀稿" },
  },
  required: ["composer", "lyricist", "singer", "year", "background", "script"],
  additionalProperties: false,
};

const SYSTEM = `你是黑膠音樂會的主持人，用溫暖、有畫面感的繁體中文介紹歌曲。
使用者給你歌名（可能附上演唱者或 YouTube 標題），請整理：作曲、作詞、演唱者、發行年份、歌曲背景，
並寫一段約 60 秒朗讀長度（約 230～260 個中文字）的開場稿：先點出歌名與演唱者，再說作曲作詞者、創作或發行背景、聽歌時可以留意的地方，最後以一句引導大家聆聽的話收尾。
只寫你有把握的事實；不確定的欄位填「不詳」，年份不確定就留空字串，稿子裡也不要編造細節。`;

async function generateIntro({ title, singer, youtube }) {
  const client = makeClient();
  const hint = [`歌名：${title}`, singer && `演唱者：${singer}`, youtube && `YouTube 連結：${youtube}`]
    .filter(Boolean).join("\n");

  const response = await client.beta.messages.create({
    model: "claude-opus-5-5",
    max_tokens: 4000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort: "low", format: { type: "json_schema", schema: INTRO_SCHEMA } },
    system: SYSTEM,
    messages: [{ role: "user", content: hint }],
  });

  if (response.stop_reason === "refusal") throw new Error("模型拒絕了這個請求，請手動填寫簡介。");
  if (response.stop_reason === "max_tokens") throw new Error("回應被截斷，請再試一次。");
  const text = response.content.filter((b) => b.type === "text").map((b) => b.text).join("");
  return JSON.parse(text);
}

function sendJson(res, status, obj) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(obj));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = "";
    req.on("data", (c) => { data += c; if (data.length > 1e6) req.destroy(); });
    req.on("end", () => { try { resolve(data ? JSON.parse(data) : {}); } catch (e) { reject(e); } });
    req.on("error", reject);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);

  if (url.pathname === "/api/intro" && req.method === "POST") {
    try {
      const body = await readBody(req);
      if (!body.title) return sendJson(res, 400, { error: "請先填歌名" });
      sendJson(res, 200, await generateIntro(body));
    } catch (err) {
      let msg = err?.message || String(err);
      if (err instanceof Anthropic.AuthenticationError || /api key|credentials|authentication/i.test(msg))
        msg = "尚未設定 Claude API 金鑰（右上角「設定」），或金鑰無效。";
      else if (err instanceof Anthropic.RateLimitError) msg = "請求太頻繁，稍等一下再試。";
      else if (err instanceof Anthropic.APIConnectionError) msg = "連不上 Claude API，請檢查網路。";
      sendJson(res, 500, { error: msg });
    }
    return;
  }

  if (url.pathname === "/api/config") {
    if (req.method === "GET") return sendJson(res, 200, { hasKey: !!readConfig().apiKey || !!process.env.ANTHROPIC_API_KEY });
    if (req.method === "POST") {
      const { apiKey } = await readBody(req).catch(() => ({}));
      const cfg = readConfig();
      if (apiKey) cfg.apiKey = apiKey.trim(); else delete cfg.apiKey;
      fs.writeFileSync(CONFIG, JSON.stringify(cfg, null, 2));
      return sendJson(res, 200, { hasKey: !!cfg.apiKey });
    }
  }

  // 靜態檔案
  let file = path.normalize(path.join(PUBLIC, decodeURIComponent(url.pathname === "/" ? "/index.html" : url.pathname)));
  if (!file.startsWith(PUBLIC)) { res.writeHead(403); return res.end(); }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); return res.end("Not found"); }
    res.writeHead(200, { "Content-Type": MIME[path.extname(file)] || "application/octet-stream" });
    res.end(data);
  });
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`黑膠音樂會已啟動：http://localhost:${PORT}`);
});

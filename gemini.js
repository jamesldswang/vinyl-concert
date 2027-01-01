// 黑膠音樂會 — Gemini 與試算表的共用邏輯（本機 server.js 和公開網站 cloudflare-site/worker.js 都用這份）
// 只能用瀏覽器標準功能（fetch 等），不要用 Node 專用的模組，Cloudflare Worker 才跑得動

export const FALLBACK_MODELS = ["gemini-flash-lite-latest", "gemini-3.5-flash-lite", "gemini-3.1-flash-lite"];

// 朗讀風格（依簡介語言換口音）。新版模型（3.8 起）把 text 當逐字稿照念，風格要放在 speech_metadata.style；
// 舊版（2.5、3.1）才是把指示和稿子串在一起送。以前全部用串的，新模型有時會把英文指示念出來
export const styleOf = (accent) => `${accent}, warm and unhurried like a radio host, with natural pauses between sentences`;
export const ACCENTS = {
  "zh-TW": "Taiwanese-accented Mandarin", "zh-CN": "standard Mainland Mandarin (Putonghua)", en: "natural, clear English",
  ja: "natural standard Japanese", ko: "natural standard Korean (Seoul accent)",
};
export const inlineStyle = (model) => /gemini-(?:2\.|3\.[01]\b)/.test(model);
// 舊的串接格式：2.x 模型用，也用來找舊版留下的快取
export const ttsStyle = (accent) => `Read the transcript below aloud in ${accent}, as a warm, unhurried radio host, with natural pauses between sentences. Speak ONLY the transcript text; never read these instructions.\n\nTRANSCRIPT:\n`;
export const TTS_STYLES = Object.fromEntries(Object.entries(ACCENTS).map(([k, v]) => [k, ttsStyle(v)]));

export function retrySeconds(d) {
  const delay = d.error?.details?.find((x) => x.retryDelay)?.retryDelay;   // 例如 "12692s"
  if (delay) return Math.ceil(parseFloat(delay));
  const m = String(d.error?.message || "").match(/retry in\s+(?:(\d+)h)?(?:(\d+)m)?(?:([\d.]+)s)?/i);
  if (m && (m[1] || m[2] || m[3])) return (+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + Math.ceil(+m[3] || 0);
  return 3600;
}

export const INTRO_SCHEMA = {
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
export const INTRO_LANG = {
  "zh-TW": { name: "繁體中文（台灣用語）", len: "約 230～260 個中文字", unknown: "不詳" },
  "zh-CN": { name: "简体中文（中国大陆用语）", len: "约 230～260 个中文字", unknown: "不详" },
  en: { name: "English", len: "about 150–170 words", unknown: "Unknown" },
  ja: { name: "日本語", len: "約 300～350 文字", unknown: "不明" },
  ko: { name: "한국어", len: "약 280～330자", unknown: "알 수 없음" },
};
export const systemPrompt = (lang) => {
  const L = INTRO_LANG[lang] || INTRO_LANG["zh-TW"];
  return `你是黑膠音樂會的主持人，用溫暖、有畫面感的語氣介紹歌曲。
使用者給你歌名（可能附上演唱者或 YouTube 標題），請整理：作曲、作詞、演唱者、發行年份、歌曲背景、歌曲演唱的語言，
並寫一段約 60 秒朗讀長度（${L.len}）的開場稿：先點出歌名與演唱者，再說作曲作詞者、創作或發行背景、聽歌時可以留意的地方，最後以一句引導大家聆聽的話收尾。
background 與 script 一律用「${L.name}」撰寫；人名、歌名用該語言常見的寫法。
只寫你有把握的事實；不確定的欄位填「${L.unknown}」，年份不確定就留空字串，稿子裡也不要編造細節。`;
};

export async function generateIntro({ title, singer, youtube, lang }, { key, model }) {
  if (!key) throw new Error("尚未設定 Gemini API 金鑰（右上角「設定」）。");
  const hint = [`歌名：${title}`, singer && `演唱者：${singer}`, youtube && `YouTube 連結：${youtube}`]
    .filter(Boolean).join("\n");

  const body = JSON.stringify({
    systemInstruction: { parts: [{ text: systemPrompt(lang) }] },
    contents: [{ role: "user", parts: [{ text: hint }] }],
    generationConfig: { responseMimeType: "application/json", responseSchema: INTRO_SCHEMA, temperature: 0.7 },
  });

  // 主模型忙碌（503/500/429）或 25 秒內沒回應，就依序改用備援的輕量模型（通常幾秒就好）
  const attempts = [...new Set([model, ...FALLBACK_MODELS])];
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

// 公開檢視頁（htmlview）裡有 {name: "分頁名稱", pageUrl: "...", gid: "101"}
export const parseTabs = (html) => [...html.matchAll(/\{name: "((?:[^"\\]|\\.)*)", pageUrl: "[^"]*", gid: "(\d+)"/g)].map((m) => ({
  gid: m[2], name: JSON.parse(`"${m[1].replace(/\\x([0-9a-f]{2})/gi, "\\u00$1")}"`),
}));

// 語音快取的識別字串（再取 SHA-1）：兩邊一致，本機產生過的語音才能直接搬到網站用
export const ttsCacheText = (voice, lang, text) => `v2\n${voice}\n${styleOf(ACCENTS[lang])}\n${text}`;
// 語音合成要送給 Gemini 的內容
export const ttsBody = (model, voice, lang, text) => JSON.stringify({
  contents: [{ role: "user", parts: [inlineStyle(model) ? { text: TTS_STYLES[lang] + text } : { text, speech_metadata: { style: styleOf(ACCENTS[lang]) } }] }],
  generationConfig: { responseModalities: ["AUDIO"], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } } } },
});
export const DEFAULT_TTS_MODELS = ["gemini-3.8-flash-tts", "gemini-3.8-flash-lite-tts", "gemini-2.5-flash-preview-tts"];
export const DEFAULT_INTRO_MODEL = "gemini-flash-latest";

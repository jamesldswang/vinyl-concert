// 黑膠音樂會 — 前端
"use strict";

const $ = (id) => document.getElementById(id);
const FIELDS = ["title", "youtube", "composer", "lyricist", "singer", "year", "lang", "background", "intro", "fav", "backgroundEn", "introEn"];
const CSV_HEADERS = ["歌名", "YouTube連結", "作曲", "作詞", "演唱者", "年份", "語言", "背景", "簡介稿", "喜好度", "背景（英文）", "簡介稿（英文）", "播放"];
const HEADER_ALIASES = {
  title: ["歌名", "title", "歌曲", "song"],
  youtube: ["youtube連結", "youtube", "連結", "url", "link"],
  composer: ["作曲", "composer"],
  lyricist: ["作詞", "lyricist"],
  singer: ["演唱者", "演唱", "singer", "artist"],
  year: ["年份", "year"],
  lang: ["語言", "语言", "language", "lang"],
  background: ["背景", "background"],
  intro: ["簡介稿", "簡介", "intro", "script"],
  fav: ["喜好度", "喜好", "favorite", "fav", "rating"],
  backgroundEn: ["背景（英文）", "背景(英文)", "英文背景", "background(en)", "background(english)"],
  introEn: ["簡介稿（英文）", "簡介稿(英文)", "簡介（英文）", "簡介(英文)", "英文簡介稿", "英文簡介", "intro(en)", "intro(english)"],
};
// 喜好度：H 高、M 中、L 低，空白是未評
const FAV_LEVELS = ["H", "M", "L"];
const FAV_RANK = { H: 3, M: 2, L: 1 };
const parseFav = (v) => { v = String(v || "").trim().toUpperCase().charAt(0); return FAV_RANK[v] ? v : ""; };

// ---------- 資料 ----------
let songs = load("vinyl.songs", []);
let settings = Object.assign({ seconds: 60, rate: 1, voice: "", engine: "gemini", ttsVoice: "Kore", loop: "none", intro: true, speak: true, video: false, disco: false, scene: false, voiceCtl: false, volume: null, bright: 100, uiLang: "zh-TW", introLang: "ui", langFilter: "", favFilter: "",
  // 歌單來源：source "sheet" 表示清單是從 Google 試算表載入（所有分頁一起載入，每首歌的 s.tab 是所屬分頁的 gid）
  // sheetTab 是目前看哪個類別："all" 或分頁 gid；sheets 是載入過的分頁 [{gid, name, header, hash, sig}]
  source: "", sheetTab: "all", sheets: [] },
  load("vinyl.settings", {}));
// 舊版一次只載入一個分頁：有未存回的修改就轉成新格式保留（sig 空白＝有修改），其餘等重新載入
if (settings.sheetTab === "today") settings.sheetTab = "all";
if ("sheetGid" in settings) {
  if (settings.source === "sheet" && settings.sheetGid && settings.sheetDirty) {
    for (const s of songs) s.tab = settings.sheetGid;
    settings.sheets = [{ gid: settings.sheetGid, name: settings.sheetName, header: settings.sheetHeader, hash: settings.sheetHash, sig: "" }];
  }
  for (const k of ["sheetGid", "sheetName", "sheetHeader", "sheetDirty", "sheetHash"]) delete settings[k];
  localStorage.setItem("vinyl.settings", JSON.stringify(settings));
}

function load(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
}
function saveSongs() {
  localStorage.setItem("vinyl.songs", JSON.stringify(songs));
  renderList();
}
function saveSettings() { localStorage.setItem("vinyl.settings", JSON.stringify(settings)); }

// 網頁內的確認框與訊息框：瀏覽器原生的 confirm／alert 會卡住整個網頁，音控按不到
// ask() 回傳 Promise<是否按確定>；tell() 只有「確定」。同時有好幾個就排隊
let askQueue = Promise.resolve();
// 對話框關上時執行。看 open 屬性，不用 close 事件：一打開馬上關掉時瀏覽器偶爾不送 close，就會沒存到或卡住
function onClosed(d, fn) {
  const seen = new MutationObserver(() => { if (!d.open) fn(); });
  seen.observe(d, { attributes: true, attributeFilter: ["open"] });
  return () => seen.disconnect();
}
function openAsk(msg, withCancel) {
  const p = askQueue.then(() => new Promise((ok) => {
    const d = $("dlgAsk");
    $("askText").textContent = msg;
    $("askCancel").hidden = !withCancel;
    $("askOk").hidden = false;
    d.returnValue = "";
    d.showModal();
    const stop = onClosed(d, () => { stop(); ok(d.returnValue === "ok"); });
  }));
  askQueue = p;
  return p;
}
const ask = (msg) => openAsk(msg, true);
const tell = (msg) => openAsk(msg, false);
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

function videoId(url) {
  if (!url) return null;
  url = url.trim();
  if (/^[\w-]{11}$/.test(url)) return url;
  const m = url.match(/(?:v=|youtu\.be\/|embed\/|shorts\/|live\/)([\w-]{11})/);
  return m ? m[1] : null;
}

// ---------- 語言 ----------
// 介面文字：T 表裡依介面語言取字，{名稱} 換成參數
function tr(key, vars = {}) {
  const row = T[key];
  let str = row ? row[UI_INDEX[settings.uiLang] ?? 0] ?? row[0] : key;
  for (const [k, v] of Object.entries(vars)) str = str.replaceAll(`{${k}}`, v);
  return str;
}
const catName = (name) => (settings.uiLang === "en" ? CAT_EN[name?.trim()] ?? name : settings.uiLang === "zh-CN" ? foldHan(name) : name);
const langName = (code) => LANG_NAMES[code]?.[UI_INDEX[settings.uiLang] ?? 0] || "";
const langShort = (code) => LANG_SHORT[code]?.[UI_INDEX[settings.uiLang] ?? 0] || "";
const introLangName = (code) => (INTRO_LANGS.find(([c]) => c === code) || [, code])[1];

// CSV 或舊資料裡的語言文字（例如「英文」「English」「國語」，或舊版的 zh-TW、繁中、粵語）轉成代碼
const OLD_ZH = ["zh-TW", "zh-CN", "yue"];
function parseLang(v) {
  v = String(v || "").trim().replace(/\s*[（(].*$/, "");   // 「英文（English）」只看括號前面
  if (!v) return "";
  if (SONG_LANGS.includes(v)) return v;
  if (OLD_ZH.includes(v)) return "zh";
  const low = v.toLowerCase();
  for (const c of SONG_LANGS) if ([...LANG_NAMES[c], ...LANG_SHORT[c]].some((x) => x.toLowerCase().replace(/\s*[（(].*$/, "") === low)) return c;
  const extra = { 國語: "zh", 華語: "zh", 华语: "zh", 国语: "zh", 普通话: "zh", 繁中: "zh", 簡中: "zh", 简中: "zh", 繁體中文: "zh", 简体中文: "zh",
    粵語: "zh", 粤语: "zh", 廣東話: "zh", 广东话: "zh", 英語: "en", 英语: "en", 日語: "ja", 日语: "ja", 韓語: "ko", 韩语: "ko",
    閩南語: "nan", 台灣話: "nan", chinese: "zh", mandarin: "zh", cantonese: "zh", english: "en", japanese: "ja", korean: "ko", taiwanese: "nan" };
  return extra[v] || extra[low] || "other";
}
// 舊版存的繁中／簡中／粵語，一律改成「中文」
for (const s of songs) if (OLD_ZH.includes(s.lang)) s.lang = "zh";
if (OLD_ZH.includes(settings.langFilter)) settings.langFilter = "zh";
// 英文的背景和簡介稿以前當成不認得的欄位放在 extra，搬到正式欄位（不搬的話，存回試算表會變空白）
for (const s of songs) for (const k of Object.keys(s.extra ?? {})) {
  const f = ["backgroundEn", "introEn"].find((x) => HEADER_ALIASES[x].includes(k.toLowerCase().replace(/\s/g, "")));
  if (f) { s[f] ||= s.extra[k].trim(); delete s.extra[k]; }
}
localStorage.setItem("vinyl.songs", JSON.stringify(songs));

// 這首歌的簡介用哪個語言：跟介面、跟歌曲的語言分類，或指定一種
// 英文介面一律用英文（使用者要求），「簡介語言」只在中文介面有作用
function introLangFor(s) {
  if (settings.uiLang === "en") return "en";
  const v = settings.introLang;
  if (v === "song") {
    const l = s?.lang;
    if (INTRO_TEMPLATES[l]) return l;
    if (l === "zh") return settings.uiLang === "zh-CN" ? "zh-CN" : "zh-TW";   // 中文歌：繁簡跟介面
    if (l === "nan") return "zh-TW";
    return settings.uiLang;
  }
  return INTRO_TEMPLATES[v] ? v : settings.uiLang;
}

// 自己寫的稿子（沒標語言）照用；AI 產生的稿子有標語言，跟這次要的語言不同時，改用欄位自動組成
// 英文簡介用「簡介稿（英文）」欄；沒填時，中文稿不拿來用英文念，改用英文範本（背景也只用英文的）
const HAN = /[\u3400-\u9fff]/;
function introScript(s, lang = introLangFor(s)) {
  const intro = s.intro?.trim(), en = lang === "en";
  if (en && s.introEn?.trim()) return s.introEn.trim();
  if (intro && (!s.introLang || s.introLang === lang) && !(en && HAN.test(intro))) return intro;
  return INTRO_TEMPLATES[lang](en ? { ...s, background: backgroundOf(s, "en") } : s);
}
const backgroundOf = (s, lang) => lang !== "en" ? s.background || "" : s.backgroundEn?.trim() || (HAN.test(s.background ?? "") ? "" : s.background || "");

// ---------- 清單 ----------
let currentId = null;

// 有勾選的歌才會被自動播放（上一首／下一首／循環／隨機）
const isOn = (s) => s.enabled !== false;
// 語言篩選：只顯示、只播放符合的歌（"" 全部，"none" 未分類）
const matchLang = (s) => !settings.langFilter || (settings.langFilter === "none" ? !s.lang : s.lang === settings.langFilter);
// 喜好度篩選：選 M 就播 H 和 M（"" 全部都播，未評的歌只在全部時播）
const matchFav = (s) => !settings.favFilter || (FAV_RANK[s.fav] || 0) >= FAV_RANK[settings.favFilter];
// 類別（試算表分頁）篩選：「全部類別」就整份都播
const matchTab = (s) => settings.source !== "sheet" || settings.sheetTab === "all" || s.tab === settings.sheetTab;
const matchFilter = (s) => matchTab(s) && matchLang(s) && matchFav(s);
const inPool = (s) => isOn(s) && matchFilter(s);
// 開始播放的第一首：隨機模式也隨機挑（沒播過的優先），否則從清單第一首有勾選的開始
const firstOn = () => settings.loop === "shuffle" && songs.filter(inPool).length > 1 ? pickShuffle(songs.filter(inPool)) : songs.find(inPool)?.id;

function visibleSongs(q = $("search").value.trim().toLowerCase()) {
  return songs.filter((s) => matchFilter(s) && (!q || foldHan([s.title, s.singer, s.composer, s.lyricist].join(" ").toLowerCase()).includes(foldHan(q))));
}

// 公開網站：歌單每次從試算表重新載入，所以不能排序、刪除；編輯要先以管理者登入
let siteAdmin = false;
const canOp = (op) => !PUBLIC_SITE || (op === "edit" && siteAdmin);
// 清單上每首歌的操作（按鈕和音控共用）
async function songOp(op, s) {
  if (!canOp(op)) return;
  if (op === "edit") return openEditor(s);
  if (op === "del") {
    if (!(await ask(tr("confirmDel", { t: s.title })))) return;
    const k = songs.indexOf(s);   // 等確認的時候清單可能變了，重新找位置
    if (k >= 0) { songs.splice(k, 1); saveSongs(); }
    return;
  }
  // 只在同一個類別裡換順序
  const i = songs.indexOf(s), j = i + (op === "up" ? -1 : 1);
  if (i < 0 || !songs[j] || songs[j].tab !== s.tab) return;
  [songs[i], songs[j]] = [songs[j], songs[i]];
  saveSongs();
}

function renderList() {
  const q = $("search").value.trim().toLowerCase();
  const ol = $("songList");
  ol.innerHTML = "";
  const shown = visibleSongs(q);
  for (const s of shown) {
    const li = document.createElement("li");
    li.className = (s.id === currentId ? "current " : "") + (isOn(s) ? "" : "off");
    li.innerHTML = `<input type="checkbox" class="pick" title="${tr("pickTitle")}"><div><div class="t"></div><div class="s"></div></div>
      <div class="ops"><button class="local-only" data-op="up" title="${tr("moveUp")}">↑</button><button class="local-only" data-op="down" title="${tr("moveDown")}">↓</button>
      <button class="admin-only" data-op="edit" title="${tr("edit")}">✎</button><button class="local-only" data-op="del" title="${tr("del")}">✕</button></div>`;
    const pick = li.querySelector(".pick");
    pick.checked = isOn(s);
    pick.addEventListener("click", (e) => e.stopPropagation());
    pick.addEventListener("change", () => { s.enabled = pick.checked; saveSongs(); });
    li.querySelector(".t").textContent = s.title;
    li.querySelector(".s").textContent = [settings.source === "sheet" && settings.sheetTab === "all" && catName(sheetName(s.tab)), s.singer, s.year, langShort(s.lang), s.fav && tr("favTag", { v: s.fav })].filter(Boolean).join(" · ") || "—";
    li.addEventListener("click", (e) => {
      const op = e.target.dataset?.op;
      if (!op) return playSong(s.id);
      e.stopPropagation();
      songOp(op, s);
    });
    ol.appendChild(li);
  }
  const pool = songs.filter(matchFilter), on = pool.filter(isOn).length;
  $("count").textContent = on === pool.length ? tr("countAll", { n: pool.length }) : tr("countOn", { on, n: pool.length });
  const vis = shown.filter(isOn).length;
  $("checkAll").checked = shown.length > 0 && vis === shown.length;
  $("checkAll").indeterminate = vis > 0 && vis < shown.length;
  $("emptyHint").hidden = songs.length > 0;
  renderFav();
}
// 影片右邊的喜好度勾選框：改的是目前這首歌，和編輯視窗、試算表的 Favorite 是同一個欄位
function renderFav() {
  const s = current();
  $("nowFav").hidden = !s;
  for (const b of $("nowFav").querySelectorAll("input")) b.checked = !!s && s.fav === b.value;
}
function rateSong(s, v) { s.fav = v; saveSongs(); }
$("nowFav").addEventListener("change", (e) => { const s = current(); if (s) rateSong(s, e.target.checked ? e.target.value : ""); });
// 全選只影響目前顯示的歌（有語言篩選或搜尋時，其他歌不動）
$("checkAll").addEventListener("change", () => {
  for (const s of visibleSongs()) s.enabled = $("checkAll").checked;
  saveSongs();
});
$("favFilter").addEventListener("change", () => { settings.favFilter = $("favFilter").value; saveSettings(); renderList(); });
$("langFilter").addEventListener("change", () => { settings.langFilter = $("langFilter").value; saveSettings(); renderList(); });
$("search").addEventListener("input", renderList);

// ---------- 編輯 ----------
let editing = null;
let formIntroLang = "";   // 表單裡簡介稿的語言：AI 產生時記下，手寫的稿子不標
const form = $("songForm");

function openEditor(song) {
  editing = song || null;
  $("dlgTitle").textContent = tr(song ? "dlgEdit" : "dlgAdd");
  for (const f of FIELDS) form.elements[f].value = song?.[f] ?? "";
  formIntroLang = song?.introLang || "";
  // 試算表的歌單：新增時選要放進哪個類別；編輯時只顯示，不能換
  const inSheet = settings.source === "sheet" && settings.sheets.length > 0, tabSel = form.elements.tab;
  $("tabField").hidden = !inSheet;
  tabSel.disabled = !!song;
  fillSelect(tabSel, settings.sheets.map((x) => [x.gid, catName(x.name)]), song ? song.tab : settings.sheetTab === "all" ? settings.sheets[0]?.gid : settings.sheetTab);
  setHint("");
  $("dlgSong").showModal();
}
// 沒設定 Gemini API 金鑰就不能新增歌曲（編輯、刪除等其他功能照常）
$("btnAdd").onclick = async () => {
  const d = await fetch("/api/config").then((r) => r.json()).catch(() => null);
  if (!d) return tell(tr("noServerAlert"));
  if (!d.hasKey) return tell(tr("needKeyToAdd"));
  openEditor(null);
};

onClosed($("dlgSong"), async () => {
  if ($("dlgSong").returnValue !== "save") return;
  const data = formData();
  if (editing) Object.assign(editing, data);
  else if (settings.source === "sheet" && form.elements.tab.value) {
    // 接在同類別最後一首後面
    const tab = form.elements.tab.value, last = songs.findLastIndex((s) => s.tab === tab);
    songs.splice(last < 0 ? songs.length : last + 1, 0, { id: newId(), ...data, tab });
  } else songs.push({ id: newId(), ...data });
  saveSongs();
  // 先在背景把這首的簡介語音準備好
  if (settings.engine === "gemini" && settings.speak) fetchTts(introScript(data), introLangFor(data)).catch(() => {});
  if (editing && editing.id === currentId) showInfo(editing);
  if (PUBLIC_SITE) return toast(tr("siteSaved"), 5000);
  // 順便問要不要存檔（試算表的歌單存回試算表，其他存進歌單資料夾；直接覆寫，不再另外確認）
  if (await ask(tr(editing ? "savedAskEdit" : "savedAskAdd", { t: data.title, f: saveTarget() }))) saveOut();
});

form.addEventListener("submit", (e) => {
  if (e.submitter?.value === "save" && !videoId(form.elements.youtube.value)) {
    e.preventDefault();
    setHint(tr("badLink"), true);
  }
});

function formData() {
  const d = Object.fromEntries(FIELDS.map((f) => [f, form.elements[f].value.trim()]));
  d.introLang = d.intro ? formIntroLang : "";
  return d;
}

function setHint(msg, err) { $("aiHint").textContent = msg; $("aiHint").className = "hint" + (err ? " err" : ""); }

$("btnAI").onclick = async () => {
  const title = form.elements.title.value.trim();
  if (!title) return setHint(tr("needTitle"), true);
  setHint(tr("aiWorking"));
  const lang = introLangFor({ lang: form.elements.lang.value });
  $("btnAI").disabled = true;
  try {
    const r = await fetch("/api/intro", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title, singer: form.elements.singer.value.trim(), youtube: form.elements.youtube.value.trim(), lang }),
    });
    const d = await r.json();
    if (!r.ok) throw new Error(d.error || tr("aiFailed"));
    for (const f of ["composer", "lyricist", "singer", "year", "background"]) {
      const el = form.elements[f === "background" && lang === "en" ? "backgroundEn" : f];
      if (!el.value.trim() && d[f]) el.value = d[f];
    }
    if (!form.elements.lang.value && SONG_LANGS.includes(d.language)) form.elements.lang.value = d.language;
    if (lang === "en") form.elements.introEn.value = d.script;
    else { form.elements.intro.value = d.script; formIntroLang = lang; }
    setHint(tr("aiDone", { n: d.script.length, lang: introLangName(lang) }));
  } catch (err) {
    setHint(err.message, true);
  } finally {
    $("btnAI").disabled = false;
  }
};

$("btnPreview").onclick = () => {
  if (previewing) { stopNarration(); previewing = false; $("btnPreview").textContent = tr("preview"); return setHint(""); }
  const s = formData();
  previewing = true;
  $("btnPreview").textContent = tr("stopPreview");
  const end = () => { previewing = false; $("btnPreview").textContent = tr("preview"); };
  narrate(introScript(s), { lang: introLangFor(s), onStatus: (m) => setHint(m), onProgress: () => setHint(tr("previewing")), onEnd: () => { end(); setHint(""); } });
};
let previewing = false;
onClosed($("dlgSong"), () => { if (previewing) { stopNarration(); previewing = false; $("btnPreview").textContent = tr("preview"); } });

// ---------- 朗讀 ----------
// Gemini 自然語音：由本機伺服器呼叫 Gemini TTS 產生音檔（伺服器端有快取）；失敗時自動改用瀏覽器語音
const ttsCache = new Map();
const fmtWait = (sec) => { const h = Math.floor(sec / 3600), m = Math.max(1, Math.round((sec % 3600) / 60)); return h ? tr("durHM", { h, m }) : tr("durM", { m }); };
function fetchTts(text, lang = "zh-TW") {
  const k = settings.ttsVoice + "\n" + lang + "\n" + text;
  if (!ttsCache.has(k)) {
    const p = fetch("/api/tts", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text, voice: settings.ttsVoice, lang }),
    }).then(async (r) => {
      if (!r.ok) {
        const d = await r.json().catch(() => ({}));
        if (d.notCached) throw Object.assign(new Error(d.error), { quiet: true });   // 公開網站的訪客：沒有現成語音，不用顯示錯誤
        if (d.quota) throw new Error(tr("ttsQuota", { t: fmtWait(d.retrySec) }));
        const m = String(d.error || tr("ttsFailed"));
        throw new Error(m.length > 120 ? m.slice(0, 120) + "…" : m);   // 原始錯誤太長時截短
      }
      return URL.createObjectURL(await r.blob());
    });
    p.catch(() => ttsCache.delete(k));
    ttsCache.set(k, p);
  }
  return ttsCache.get(k);
}

// 音量（音控用）：沒用音控調過就是 null，照 YouTube 播放器自己的音量
// 靜音用音量 0，不用播放器的 mute：那是預先載入在用的
let muted = false;
const volumeNow = () => (muted ? 0 : settings.volume ?? 100);
function applyVolume() {
  if (playerReady) player.setVolume(volumeNow());
  if (narration?.audio) narration.audio.volume = volumeNow() / 100;
}
let narration = null; // 目前的朗讀：{ audio } 或 { browser: true }

function narrate(text, { lang = "zh-TW", onEnd, onProgress, onStatus } = {}) {
  stopNarration();
  const token = {};
  narration = token;
  const alive = () => narration === token;
  const done = () => { if (alive()) { narration = null; onEnd?.(); } };
  const fallback = (msg) => {
    if (!alive()) return;
    token.audio = null;
    if (msg) onStatus?.(tr("ttsFallback", { m: msg }));
    browserSpeak(text, token, done, onProgress, lang);
  };
  if (settings.engine !== "gemini") { browserSpeak(text, token, done, onProgress, lang); return; }
  onStatus?.(tr("ttsPreparing"));
  const TTS_WAIT = 90;
  Promise.race([fetchTts(text, lang), new Promise((_, no) => setTimeout(() => no(new Error(tr("ttsTimeout", { n: TTS_WAIT }))), TTS_WAIT * 1000))]).then((url) => {
    if (!alive()) return;
    const a = new Audio(url);
    a.volume = volumeNow() / 100;
    token.audio = a;
    a.ontimeupdate = () => { if (a.duration) onProgress?.(a.duration - a.currentTime, a.currentTime / a.duration); };
    a.onended = done;
    a.onerror = () => fallback(tr("ttsPlayFail"));
    if (!token.paused) a.play().catch(() => fallback(tr("ttsBlocked")));
  }).catch((err) => fallback(err.quiet ? "" : err.message));
}

function browserSpeak(text, token, done, onProgress, lang = "zh-TW") {
  token.browser = true;
  // 分句朗讀：避免 Chrome 長句朗讀到一半被截斷
  const chunks = text.split(/(?<=[。！？!?；;\n]|\.\s)/).map((c) => c.trim()).filter(Boolean);
  const cps = ({ en: 14, ja: 7, ko: 7 }[lang] || 4.2) * settings.rate; // 估計每秒字數
  let i = 0, spoken = 0;
  speechSynthesis.cancel();
  const next = () => {
    if (narration !== token) return;
    onProgress?.((text.length - spoken) / cps, spoken / text.length);
    if (i >= chunks.length) return done();
    const u = makeUtterance(chunks[i], lang);
    u.volume = volumeNow() / 100;
    u.onend = u.onerror = () => { spoken += chunks[i].length; i++; next(); };
    speechSynthesis.speak(u);
  };
  next();
}

function stopNarration() {
  if (narration?.audio) narration.audio.pause();
  narration = null;
  speechSynthesis.cancel();
}
function pauseNarration() {
  if (!narration) return;
  narration.paused = true;
  if (narration.audio) narration.audio.pause(); else speechSynthesis.pause();
}
function resumeNarration() {
  if (!narration) return;
  narration.paused = false;
  if (narration.audio) narration.audio.play(); else speechSynthesis.resume();
}

// 瀏覽器語音：依語言挑聲音（中文再分台灣／中國）
const VOICE_LANG = { "zh-TW": /^(zh|cmn)/i, "zh-CN": /^(zh|cmn)/i, en: /^en/i, ja: /^ja/i, ko: /^ko/i };
function voicesFor(lang) {
  const vs = speechSynthesis.getVoices().filter((v) => (VOICE_LANG[lang] || VOICE_LANG["zh-TW"]).test(v.lang));
  const prefer = { "zh-TW": /TW|Hant/i, "zh-CN": /CN|Hans/i }[lang];
  return prefer ? [...vs.filter((v) => prefer.test(v.lang)), ...vs.filter((v) => !prefer.test(v.lang))] : vs;
}
function makeUtterance(text, lang = "zh-TW") {
  const u = new SpeechSynthesisUtterance(text);
  const voices = voicesFor(lang);
  const natural = (v) => /Natural|Online|Google/i.test(v.name);
  u.voice = voices.find((v) => v.name === settings.voice) || voices.find(natural) || voices[0] || null;
  u.lang = u.voice?.lang || lang;
  u.rate = settings.rate;
  return u;
}
function fillVoices() {
  const sel = $("setVoice");
  sel.innerHTML = "";
  sel.add(new Option(tr("browserVoiceAuto"), ""));
  const all = speechSynthesis.getVoices().filter((v) => Object.values(VOICE_LANG).some((re) => re.test(v.lang)));
  for (const v of all) {
    const o = new Option(`${v.name}（${v.lang}）`, v.name);
    o.selected = v.name === settings.voice;
    sel.add(o);
  }
}
speechSynthesis.onvoiceschanged = fillVoices;

// ---------- 載入中 ----------
// 產生語音、影片緩衝都沒有真正的進度可讀，用預估時間讓百分比往 95% 靠近，完成時跳到 100%。
// 很快就好的（例如有快取）不顯示，免得閃一下。
let loadTimer = null, loadShowTimer = null, loadHideTimer = null;
function setLoadPct(p) {
  $("loadBar").style.width = p + "%";
  $("loadPct").textContent = Math.floor(p) + "%";
}
// expectSec 是大概要多久；超過也不會停在某個數字，會一直慢慢往 99% 爬，下面另外顯示已經等了幾秒
function showLoading(expectSec, note = "") {
  hideLoading(true);
  const t0 = performance.now();
  setLoadPct(0);
  $("loadNote").textContent = note;
  loadShowTimer = setTimeout(() => { $("loading").hidden = false; }, 400);
  loadTimer = setInterval(() => {
    const sec = (performance.now() - t0) / 1000;
    setLoadPct(99 * (1 - Math.exp(-sec / expectSec)));
    if (sec >= 3) $("loadNote").textContent = note + tr("waited", { n: Math.floor(sec) });
  }, 200);
}
function hideLoading(now = false) {
  if (!loadTimer && !loadShowTimer && !now) return;
  clearInterval(loadTimer); clearTimeout(loadShowTimer); clearTimeout(loadHideTimer);
  loadTimer = loadShowTimer = loadHideTimer = null;
  if (now || $("loading").hidden) { $("loading").hidden = true; return; }
  setLoadPct(100);
  loadHideTimer = setTimeout(() => { $("loading").hidden = true; }, 500);
}

// ---------- 播放器 ----------
let player = null, playerReady = false, pendingVideo = null;
let phase = "idle";               // idle | intro | playing | paused | introPaused
let introTimer = null, introLeft = 0, introMode = "timer", introEndTimer = null, shuffleNext = null;

window.onYouTubeIframeAPIReady = () => {
  if (player) return;
  const p = new YT.Player("player", {
    playerVars: { rel: 0, modestbranding: 1, playsinline: 1 },
    events: {
      onReady: () => { if (p !== player) return; playerReady = true; if (settings.volume !== null || muted) applyVolume(); if (pendingVideo) { player.loadVideoById(pendingVideo); pendingVideo = null; } else if (preload) beginPreload(); },
      onStateChange: (e) => {
        if (p !== player) return;   // 已經被 rebuildPlayer() 換掉的舊播放器
        if (preload) {   // 簡介中在背後預先載入：一開始播就停回開頭，畫面狀態不動
          if (e.data === YT.PlayerState.PLAYING) { player.pauseVideo(); player.seekTo(0, true); preload.ready = true; }
          return;
        }
        if (e.data === YT.PlayerState.PLAYING || e.data === YT.PlayerState.PAUSED || e.data === YT.PlayerState.ENDED) hideLoading();
        if (e.data === YT.PlayerState.PLAYING) setPhase("playing");
        else if (e.data === YT.PlayerState.PAUSED && phase === "playing") {
          // 預先載入的影片剛開聲音就自己停下來，是瀏覽器擋下有聲播放，不是使用者按暫停
          if (Date.now() - unmutedAt < 3000) showBlocked(); else setPhase("paused");
        }
        else if (e.data === YT.PlayerState.ENDED && phase !== "idle") onSongEnd();
      },
      onError: (e) => {
        if (p !== player) return;
        if (preload) { preload.failed = true; return; }   // 簡介照常念完，開始播時再載入一次並顯示錯誤
        const msg = tr({ 2: "errLink", 5: "errPlayer", 100: "errGone", 101: "errEmbed", 150: "errEmbed", 153: "errFile" }[e.data] || "errPlay");
        hideLoading(true);
        $("phase").textContent = tr("errNext", { m: msg });
        setTimeout(() => onSongEnd(true), 3000);
      },
    },
  });
  player = p;
};

// YouTube 播放器元件一直沒準備好（程式沒載到，或嵌入框卡住）：整個重建
function rebuildPlayer() {
  try { player?.destroy?.(); } catch {}
  player = null; playerReady = false; mutedByPreload = false;
  const box = document.createElement("div");
  box.id = "player";
  $("player") ? $("player").replaceWith(box) : $("videoWrap").append(box);
  if (window.YT?.Player) return window.onYouTubeIframeAPIReady();
  window.YT = undefined;   // 載到一半的狀態要清掉，重新載入的 iframe_api 才會真的再抓一次
  const sc = document.createElement("script");
  sc.src = "https://www.youtube.com/iframe_api";
  document.head.append(sc);
}

// ---------- 簡介時預先載入 ----------
// YouTube 的 cueVideoById 不會真的緩衝，所以用靜音播放讓它開始載入，一播就停回開頭；
// 簡介念完（或按跳過）時 startVideo() 再開聲音播放，幾乎不用等
let preload = null;          // { vid, ready, failed }
let mutedByPreload = false;  // 靜音是預先載入造成的（使用者自己按的靜音不動）
let unmutedAt = 0;
function preloadVideo(vid) {
  preload = vid ? { vid, ready: false, failed: false } : null;
  if (preload && playerReady) beginPreload();
}
function beginPreload() {
  if (!player.isMuted()) { player.mute(); mutedByPreload = true; }
  player.loadVideoById(preload.vid);
}
// 結束預先載入並恢復聲音；回傳這支影片是不是已經在載入（不用重新載入）
function takePreload(vid) {
  const pre = preload;
  preload = null;
  if (mutedByPreload && playerReady) { player.unMute(); mutedByPreload = false; unmutedAt = Date.now(); }
  return playerReady && pre?.vid === vid && !pre.failed;
}

function current() { return songs.find((s) => s.id === currentId); }

function showInfo(s) {
  $("nowTitle").textContent = s.title;
  $("nowComposer").textContent = s.composer || "—";
  $("nowLyricist").textContent = s.lyricist || "—";
  $("nowSinger").textContent = s.singer || "—";
  $("nowYear").textContent = s.year || "—";
  $("nowLang").textContent = langShort(s.lang) || "—";
  $("nowBg").textContent = (settings.uiLang === "en" && s.backgroundEn) || s.background || "";
  document.title = `♪ ${s.title} — ${tr("appTitle")}`;
}

const PHASE_KEYS = { idle: "phaseIdle", intro: "phaseIntro", introPaused: "phaseIntroPaused", playing: "phasePlaying", paused: "phasePaused" };
// 影片放大：填滿整個網頁（樣式在 body.video-big），不搬動播放器，影片才不會重新載入。
// 只在歌曲播放或暫停時放大，念簡介時照樣看得到客廳和簡介；不存設定，重開網頁就恢復
let videoBig = false;
const applyVideoBig = () => document.body.classList.toggle("video-big", videoBig && (phase === "playing" || phase === "paused"));
function setVideoBig(on) { videoBig = on; applyVideoBig(); }
function setPhase(p) {
  phase = p;
  $("btnPlay").classList.remove("nudge");
  $("phase").textContent = tr(PHASE_KEYS[p]);
  $("btnPlay").textContent = p === "playing" || p === "intro" ? "⏸" : "▶";
  $("stage").classList.toggle("playing", p === "playing");
  $("stage").classList.toggle("in-intro", p === "intro");
  $("btnSkip").disabled = !(p === "intro" || p === "introPaused");
  if (p === "idle") hideLoading(true);
  applyVideoBig();
}

function stopIntro() {
  clearInterval(introTimer); introTimer = null;
  clearTimeout(introEndTimer); introEndTimer = null;
  stopNarration();
  hideLoading(true);
  $("introBox").hidden = true;
}

// ---------- 隨機播放：同一輪裡還沒播過的歌優先 ----------
// played：這一輪已經播過的歌（存在 localStorage，關掉網頁再開也接著算）；全部播過一輪才重新開始
// history：這次開網頁後的播放順序，給「上一首」往回走
let played = JSON.parse(localStorage.getItem("vinyl.played") || "[]");
const history = [];
const savePlayed = () => localStorage.setItem("vinyl.played", JSON.stringify(played));
function pickShuffle(pool) {
  let left = pool.filter((s) => s.id !== currentId && !played.includes(s.id));
  if (!left.length) {   // 這一輪都播過了：重新開始，但不要馬上又是剛播的那首
    played = currentId ? [currentId] : []; savePlayed();
    left = pool.filter((s) => s.id !== currentId);
  }
  // 新一輪剛開始時，上一輪最後播的那幾首（約半份清單）先往後排，避免很快又聽到
  const recent = history.slice(-Math.floor(pool.length / 2));
  const fresh = left.filter((s) => !recent.includes(s.id));
  if (fresh.length) left = fresh;
  return left[Math.floor(Math.random() * left.length)]?.id ?? null;
}

function playSong(id, { skipIntro = false, back = false } = {}) {
  const s = songs.find((x) => x.id === id);
  if (!s) return;
  stopIntro();
  preload = null;
  if (playerReady) player.stopVideo(); else pendingVideo = null;
  currentId = id;
  hourglass.fresh = true;
  if (!played.includes(id)) { played.push(id); savePlayed(); }
  if (back) history.length = history.lastIndexOf(id) + 1;
  else if (history[history.length - 1] !== id) { history.push(id); if (history.length > 200) history.shift(); }
  renderList();
  showInfo(s);
  if (settings.intro && !skipIntro) startIntro(s);
  else startVideo();
}

function setIntroStatus(text, remainFrac) {
  $("introStatus").textContent = text;
  if (remainFrac != null) $("introBar").style.width = `${Math.max(0, Math.min(1, remainFrac)) * 100}%`;
}

function startIntro(s) {
  const lang = introLangFor(s);
  const text = introScript(s, lang);
  $("introText").textContent = text;
  $("introBox").hidden = false;
  setPhase("intro");
  preloadVideo(videoId(s.youtube));
  if (settings.speak) {
    // 朗讀模式：唸完才放歌
    introMode = "narrate";
    let note = "";
    setIntroStatus(tr("readingIntro"), 1);
    narrate(text, {
      lang: lang,
      onStatus: (m) => {
        if (m.startsWith("⚠")) { note = m + tr("fullStop") + " "; hideLoading(true); } else showLoading(30, tr("loadVoice"));
        setIntroStatus(m);
      },
      onProgress: (remain, frac) => (hideLoading(), setIntroStatus(note + tr("readingLeft", { n: Math.max(1, Math.ceil(remain)) }), 1 - frac)),
      onEnd: () => {
        setIntroStatus(tr("startingSoon"), 0);
        introEndTimer = setTimeout(() => { stopIntro(); startVideo(); }, 300);
      },
    });
  } else {
    introMode = "timer";
    introLeft = settings.seconds;
    updateCountdown();
    runIntroTimer();
  }
}

function runIntroTimer() {
  clearInterval(introTimer);
  introTimer = setInterval(() => {
    introLeft--;
    updateCountdown();
    if (introLeft <= 0) { stopIntro(); startVideo(); }
  }, 1000);
}

function updateCountdown() {
  setIntroStatus(tr("countdown", { n: Math.max(0, introLeft) }), introLeft / settings.seconds);
}

// 歌曲播放時先把下一首的語音準備好，換歌時不用等
function prefetchNext() {
  if (!settings.intro || !settings.speak || settings.engine !== "gemini") return;
  const pool = songs.filter(inPool);
  if (settings.loop === "shuffle" && pool.length > 1) {
    shuffleNext = pickShuffle(pool);
  }
  const s = songs.find((x) => x.id === (settings.loop === "shuffle" ? shuffleNext : nextId(1)));
  if (s && s.id !== currentId) fetchTts(introScript(s), introLangFor(s)).catch(() => {});
}

const VIDEO_RETRIES = 2;   // 影片 20 秒還沒開始播：自動重新載入，最多 2 次
function startVideo(retry = 0) {
  const s = current();
  const vid = videoId(s?.youtube);
  const ready = !!preload?.ready && !retry;   // 簡介時已經載入好
  const loaded = takePreload(vid) && !retry;
  if (!vid) { $("phase").textContent = tr("noLink"); return; }
  setPhase("playing");
  const bar = () => showLoading(4, retry ? tr("videoRetry", { n: retry, max: VIDEO_RETRIES }) : tr("loadVideo"));
  clearTimeout(loadBarTimer);
  // 已經載入好的歌幾乎馬上就播，不用載入條；1.2 秒還沒開始才顯示（slowVideoTimer 也靠它判斷要不要重新載入）
  if (loaded && ready) loadBarTimer = setTimeout(() => { if (phase === "playing" && currentId === s.id && !preload && player.getPlayerState?.() !== YT.PlayerState.PLAYING) bar(); }, 1200);
  else bar();
  if (loaded) player.playVideo();
  else if (playerReady) { if (retry) player.stopVideo(); player.loadVideoById(vid); } else pendingVideo = vid;
  if (!retry) prefetchNext();
  watchAutoplay(vid, retry);
}

// 簡介念完後是程式自動開始播歌，瀏覽器有時會擋下（畫面寫播放中，影片卻沒動）。
// 6 秒後檢查一次：沒在播就明確提示，按 ▶ 即可開始（按鍵是使用者操作，瀏覽器會放行）
let autoplayTimer = null, slowVideoTimer = null, loadBarTimer = null;
function showBlocked() {
  setPhase("paused");
  $("phase").textContent = tr("autoplayBlocked");
  $("btnPlay").classList.add("nudge");
}
function watchAutoplay(vid, retry = 0) {
  clearTimeout(autoplayTimer);
  autoplayTimer = setTimeout(() => {
    if (phase !== "playing" || !playerReady || Date.now() - lastPlayerMsg > 5000) return;   // 完全沒訊息是播放器失效，交給下面的檢查重建
    const st = player.getPlayerState?.();
    if (st === YT.PlayerState.PLAYING || st === YT.PlayerState.BUFFERING) return;
    hideLoading(true);
    if (player.getVideoData?.().video_id !== vid) player.cueVideoById(vid);
    showBlocked();
  }, 6000);
  // 一直在緩衝（網路慢）：20 秒後自動重新載入（播放器元件還沒準備好就整個重建）；重試幾次還不行，才收起載入條請使用者按 ▶ 再試
  clearTimeout(slowVideoTimer);
  slowVideoTimer = setTimeout(() => {
    if (phase !== "playing" || $("loading").hidden || (playerReady && player.getPlayerState?.() === YT.PlayerState.PLAYING)) return;
    if (retry < VIDEO_RETRIES && videoId(current()?.youtube) === vid) {
      if (!playerReady) rebuildPlayer();
      return startVideo(retry + 1);
    }
    hideLoading(true);
    pendingVideo = null;
    if (playerReady) player.pauseVideo?.();
    setPhase("paused");
    $("phase").textContent = tr("videoSlow");
    $("btnPlay").classList.add("nudge");
  }, 20000);
}

// 播放器中途失效（嵌入框變空白、當掉）：它最後回報的狀態會一直留著，getCurrentTime() 還會自己往前推算，看起來像在播。
// 正常播放時嵌入框會一直送訊息來；該播放卻 8 秒沒有任何訊息就整個重建再播，同一首最多 2 次，再不行就請使用者按 ▶
let lastPlayerMsg = 0, lastWatch = 0, deadSong = null, deadCount = 0;
window.addEventListener("message", (e) => { if (player && e.source && e.source === player.getIframe?.()?.contentWindow) lastPlayerMsg = Date.now(); });
setInterval(() => {
  const now = Date.now(), slept = now - lastWatch > 5000;   // 電腦剛睡醒、分頁被瀏覽器放慢：重新計時
  lastWatch = now;
  if (phase !== "playing" || !playerReady || preload || slept) { lastPlayerMsg = now; return; }
  if (now - lastPlayerMsg < 8000) return;
  lastPlayerMsg = now;
  if (deadSong !== currentId) { deadSong = currentId; deadCount = 0; }
  if (++deadCount <= VIDEO_RETRIES) { rebuildPlayer(); return startVideo(deadCount); }
  deadCount = 0;
  clearTimeout(autoplayTimer); clearTimeout(slowVideoTimer);
  hideLoading(true);
  playerReady = false;   // 按 ▶ 時會重建播放器
  setPhase("paused");
  $("phase").textContent = tr("videoSlow");
  $("btnPlay").classList.add("nudge");
}, 1000);

// 畫面狀態平常靠 YouTube 的狀態通知切換；漏掉一次，就會音樂在播、畫面卻停在「暫停」，唱片、喇叭、真空管都不動。
// 每秒核對一次，連續兩次都是「影片在播、畫面沒在播」就改回播放中
let outOfSync = 0;
setInterval(() => {
  const off = playerReady && (phase === "paused" || phase === "idle") && player.getPlayerState?.() === YT.PlayerState.PLAYING;
  outOfSync = off ? outOfSync + 1 : 0;
  if (outOfSync >= 2) { outOfSync = 0; hideLoading(); setPhase("playing"); }
}, 1000);

// ---------- 沙漏（右邊音箱上） ----------
// 每首歌開始播時翻過來，上面的沙依「播放時間 ÷ 全長」漏到下面；暫停就停住，拖動影片也會跟上
const hourglass = {
  fresh: false,     // 新的一首歌，還沒翻
  fallen: 1,        // 已漏下的比例：0 全在上面、1 全在下面
  flipAt: 0,        // 開始翻轉的時間，0 表示沒在翻
  NECK: 120, HALF: 88, FILL: .7,   // 瓶頸位置、半瓶高度、沙佔半瓶容積的比例
  // 離瓶頸 d 處的玻璃半徑
  radius(d) { const t = Math.min(1, d / this.HALF), u = Math.min(1, t / .62); return 2.2 + 32 * u * u * (3 - 2 * u) - 5 * Math.max(0, t - .75) * 4 * Math.max(0, t - .75); },
  // 從瓶頸（或瓶底）起算，裝到沙的 v 倍時的高度
  height(v, fromEnd) {
    if (!this.table) {
      const acc = (f) => { const a = [0]; for (let i = 0; i < this.HALF; i++) a.push(a[i] + this.radius(f(i + .5)) ** 2); return a; };
      this.table = [acc((d) => d), acc((d) => this.HALF - d)];
    }
    const a = this.table[fromEnd ? 1 : 0], want = v * this.FILL * a[this.HALF];
    const i = a.findIndex((x) => x >= want);
    return i <= 0 ? 0 : i - 1 + (want - a[i - 1]) / (a[i] - a[i - 1]);
  },
  // 兩個高度之間、貼著玻璃內側的沙；bend 是上緣彎曲（正值中間凹、負值中間隆起）
  sand(y1, y2, bend) {
    if (y2 - y1 < .3) return "";
    const r = (y) => Math.max(1, this.radius(Math.abs(y - this.NECK)) - 1.5), L = [], R = [];
    for (let i = 0; i <= 16; i++) { const y = y1 + (y2 - y1) * i / 16; L.push(`${(60 - r(y)).toFixed(1)} ${y.toFixed(1)}`); R.unshift(`${(60 + r(y)).toFixed(1)} ${y.toFixed(1)}`); }
    return `M${L.join("L")}L${R.join("L")}Q60 ${(y1 + bend * 2).toFixed(1)} ${L[0]}Z`;
  },
  // settle：剛翻過來時沙還在瓶頂，0 → 1 落到瓶頸
  draw({ fallen = this.fallen, angle = 0, settle = 1, running = false } = {}) {
    const { NECK, HALF } = this, end = NECK + HALF, left = 1 - fallen;
    const near = this.height(left, false), far = this.height(left, true);
    const top = NECK - HALF + (HALF - near) * settle, bottom = NECK - HALF + far + (HALF - far) * settle;
    const pile = this.height(fallen, true), surface = end - pile;
    $("hgTop").setAttribute("d", this.sand(top, bottom, settle * Math.min(5, near / 3)));
    $("hgBottom").setAttribute("d", this.sand(surface, end, -Math.min(5, pile / 3)));
    $("hgStream").setAttribute("d", running && left > .002 ? `M60 ${NECK - 3}V${(surface - Math.min(5, pile / 3)).toFixed(1)}` : "");
    $("hourglass").classList.toggle("running", running);
    $("hgBody").setAttribute("transform", angle ? `translate(0 ${(-26 * Math.sin(angle * Math.PI / 180)).toFixed(1)}) rotate(${angle.toFixed(1)} 60 120)` : "");
  },
  flip() {
    this.fresh = false;
    this.fallen = 1;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    this.flipAt = performance.now();
    const step = () => {
      const t = performance.now() - this.flipAt;
      if (t < 1100) { const k = t / 1100; this.draw({ fallen: 1, angle: 180 * k * k * (3 - 2 * k) }); }
      else if (t < 1600) this.draw({ fallen: 0, settle: ((t - 1100) / 500) ** 2 });
      else { this.flipAt = 0; return this.tick(); }
      requestAnimationFrame(step);
    };
    step();
  },
  tick() {
    if (this.flipAt) return;
    const on = playerReady && !preload && (phase === "playing" || phase === "paused");
    const running = on && phase === "playing" && player.getPlayerState?.() === YT.PlayerState.PLAYING;
    if (running && this.fresh) { this.flip(); if (this.flipAt) return; }
    const total = on && !this.fresh ? player.getDuration?.() || 0 : 0, now = total ? player.getCurrentTime?.() || 0 : 0;
    if (total) this.fallen = Math.min(1, now / total);
    else if (!on || this.fresh) this.fallen = this.fallen > .99 ? 1 : this.fallen + (1 - this.fallen) * .4;   // 換歌、簡介時：剩下的沙很快漏完，等著翻
    else this.fallen = 0;   // 沒有長度（直播）：沙不動
    const s = Math.max(0, Math.round(total - now));
    $("hgTitle").textContent = total ? tr("hgLeft", { t: `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}` }) : "";
    this.draw({ running: running && total > 0 });
  },
};
{
  const y = Array.from({ length: 45 }, (_, i) => hourglass.NECK - hourglass.HALF + i * 4), r = y.map((v) => hourglass.radius(Math.abs(v - hourglass.NECK)));
  $("hgBulb").setAttribute("d", "M" + y.map((v, i) => `${(60 - r[i]).toFixed(1)} ${v}`).concat(y.map((v, i) => `${(60 + r[i]).toFixed(1)} ${v}`).reverse()).join("L") + "Z");
}
hourglass.draw();
setInterval(() => hourglass.tick(), 250);

function nextId(step = 1) {
  const pool = songs.filter(inPool);
  if (!pool.length) return null;
  if (settings.loop === "shuffle" && pool.length > 1) {
    if (step < 0) {   // 上一首：照這次實際播放的順序往回走
      const i = history.lastIndexOf(currentId);
      for (let k = i - 1; k >= 0; k--) if (pool.some((s) => s.id === history[k])) return history[k];
      return null;
    }
    if (shuffleNext && shuffleNext !== currentId && !played.includes(shuffleNext) && pool.some((s) => s.id === shuffleNext)) {
      const id = shuffleNext; shuffleNext = null; return id;
    }
    return pickShuffle(pool);
  }
  // 依清單順序往前／往後找下一首有勾選的歌
  const n = songs.length;
  const i = songs.findIndex((s) => s.id === currentId);
  for (let k = 1; k <= n; k++) {
    let j = i + step * k;
    if (j >= n || j < 0) {
      if (settings.loop === "none" && step > 0) return null;
      j = ((j % n) + n) % n;
    }
    if (inPool(songs[j])) return songs[j].id;
  }
  return null;
}

function onSongEnd(failed = false) {
  if (settings.loop === "one" && !failed) return playSong(currentId, { skipIntro: true });
  const id = nextId(1);
  if (id) playSong(id);
  else { stopIntro(); setPhase("idle"); $("phase").textContent = tr("phaseEnded"); }
}

$("btnPlay").onclick = () => {
  if (phase === "idle") return playSong(currentId || firstOn());
  if (phase === "intro") {
    if (introMode === "timer") clearInterval(introTimer); else pauseNarration();
    setPhase("introPaused");
  } else if (phase === "introPaused") {
    if (introMode === "timer") runIntroTimer(); else resumeNarration();
    setPhase("intro");
  }
  else if (!playerReady) {   // 播放器元件還沒準備好：播放中就取消等待，暫停中就重建再試
    if (phase === "playing") { pendingVideo = null; hideLoading(true); setPhase("paused"); }
    else { rebuildPlayer(); startVideo(); }
  }
  else if (phase === "playing") { unmutedAt = 0; player.pauseVideo(); }
  else if (phase === "paused") { player.unMute?.(); player.playVideo(); }
};
$("btnNext").onclick = () => { const id = nextId(1) ?? firstOn(); if (id) playSong(id); };
$("btnPrev").onclick = () => { const id = nextId(-1); if (id) playSong(id, { back: settings.loop === "shuffle" }); };
// 跳過簡介：只跳過正在念的這一首，下一首照樣先念（使用者要求）；每首都不念是「播放前簡介」勾選框
$("btnSkip").onclick = () => { stopIntro(); startVideo(); };
// 念簡介時取消勾選，馬上開始播歌；正在播歌時勾選，馬上念這首的簡介，念完再從頭播（等下一首才念的話，看起來像解說不見了）
function introChanged() {
  toast(tr(settings.intro ? "introOn" : "introOff"));
  if (!settings.intro && (phase === "intro" || phase === "introPaused")) { stopIntro(); startVideo(); }
  else if (settings.intro && current() && (phase === "playing" || phase === "paused")) playSong(currentId);
}

// ---------- 選項 ----------
const bindCheck = (el, key, after) => { $(el).checked = settings[key]; $(el).onchange = () => { settings[key] = $(el).checked; saveSettings(); after?.(); }; };
$("loopMode").value = settings.loop;
$("loopMode").onchange = () => { settings.loop = $("loopMode").value; saveSettings(); };
bindCheck("optIntro", "intro", introChanged);
bindCheck("optSpeak", "speak");
bindCheck("optVideo", "video", () => { $("videoWrap").classList.toggle("show", settings.video); if (!settings.video) setVideoBig(false); });
$("btnVideoSmall").onclick = () => setVideoBig(false);
$("videoWrap").classList.toggle("show", settings.video);

// 舞廳燈球：光點一次產生，散在不同角度與距離（最遠約整個客廳寬）
{
  const colors = ["#ff3b3b", "#3b8bff", "#3bff6e", "#ff3bd8", "#ffe23b", "#3bf3ff", "#ff8a3b", "#a53bff"];
  let html = "";
  for (let k = 0; k < 90; k++) {
    const a = (k * 137.5) % 360, r = 0.04 + Math.sqrt(((k * 37) % 90) / 90) * 0.78, size = 0.018 + (k % 4) * 0.008;
    html += `<i style="--a:${a}deg;--r:${r.toFixed(3)};--s:${size.toFixed(3)};--c:${colors[k % colors.length]};--d:${(-(k % 9) * 0.2).toFixed(1)}s"></i>`;
  }
  $("discoSpin").innerHTML = html;
}

// 鏡面球：用 canvas 畫一格一格的小鏡片貼在球面上，邊轉邊反光
const discoBall = (() => {
  const cv = $("discoCanvas"), ctx = cv.getContext("2d");
  const BANDS = 22;                                  // 緯度分幾圈
  const rand = (i, j) => { const x = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return x - Math.floor(x); };
  const L = [-0.45, 0.55, 0.7];                      // 光源方向（左上前方）
  const len = Math.hypot(...L); L.forEach((v, i) => (L[i] = v / len));
  // 閃光：幾盞燈各有一個會反射到眼前的方向，鏡片轉到那個角度才亮一下，轉過去就暗（跟著球轉，不是貼上去的圖案）
  const GLINTS = [[-0.5, 0.42], [0.12, 0.6], [0.48, 0.2], [-0.18, -0.08], [0.3, -0.42], [-0.6, -0.3]].map(([x, y]) => [x, y, Math.sqrt(1 - x * x - y * y)]);
  let rot = 0, last = 0, raf = 0;
  function draw() {
    const size = Math.round(cv.clientWidth * devicePixelRatio);
    if (!size) return;
    if (cv.width !== size) cv.width = cv.height = size;
    const R = size / 2, c = R;
    ctx.clearRect(0, 0, size, size);
    ctx.fillStyle = "#1c1d22";                       // 鏡片之間的縫
    ctx.beginPath(); ctx.arc(c, c, R, 0, Math.PI * 2); ctx.fill();
    const flashes = [];
    for (let i = 0; i < BANDS; i++) {
      const la0 = -Math.PI / 2 + (i / BANDS) * Math.PI, la1 = la0 + Math.PI / BANDS, lam = (la0 + la1) / 2;
      const n = Math.max(6, Math.round(BANDS * 2 * Math.cos(lam)));
      for (let j = 0; j < n; j++) {
        const lo0 = (j / n) * Math.PI * 2 + rot, lo1 = lo0 + (Math.PI * 2) / n, lom = (lo0 + lo1) / 2;
        const nx = Math.cos(lam) * Math.sin(lom), ny = Math.sin(lam), nz = Math.cos(lam) * Math.cos(lom);
        if (nz <= 0.02) continue;
        // 四個角，往中心縮一點留出縫
        const pts = [[la0, lo0], [la0, lo1], [la1, lo1], [la1, lo0]].map(([la, lo]) => {
          const x = Math.cos(la) * Math.sin(lo), y = Math.sin(la);
          return [c + R * (x * 0.86 + nx * 0.14), c - R * (y * 0.86 + ny * 0.14)];
        });
        // 亮度：每片鏡子反射到的環境不同（固定的隨機值）＋ 正對光源時閃亮 ＋ 邊緣變暗
        const dot = nx * L[0] + ny * L[1] + nz * L[2];
        const spec = Math.pow(Math.max(0, 2 * dot * nz - L[2]), 24);
        let v = 70 + rand(i, j) * 150 + spec * 220;
        v *= 0.45 + 0.55 * Math.pow(nz, 0.6);
        v = Math.min(255, v);
        // 右側邊緣帶一點青藍反光
        const tint = Math.max(0, nx - 0.55) * 1.6;
        const r = v * (1 - tint * 0.5), g = Math.min(255, v * (1 + tint * 0.15)), b = Math.min(255, v * (1 + tint * 0.4));
        ctx.fillStyle = `rgb(${r | 0},${g | 0},${b | 0})`;
        ctx.beginPath(); ctx.moveTo(...pts[0]); for (const p of pts.slice(1)) ctx.lineTo(...p); ctx.closePath(); ctx.fill();
        // 每片鏡子黏得有點歪（固定的隨機值），所以不會整排同時閃；反光強弱也不一樣
        const ex = nx + (rand(i + 50, j) - 0.5) * 0.12, ey = ny + (rand(i, j + 50) - 0.5) * 0.12;
        let f = 0;
        for (const h of GLINTS) f = Math.max(f, 1 - ((ex - h[0]) ** 2 + (ey - h[1]) ** 2) / 0.0045);
        f *= 0.35 + 0.65 * rand(i + 90, j + 90);
        if (f > 0.1) flashes.push([f, pts, c + R * nx, c - R * ny]);
      }
    }
    // 亮起的鏡片：暖白色，外面一圈柔光
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (const [f, pts, x, y] of flashes) {
      ctx.fillStyle = `rgba(255,246,226,${f})`;
      ctx.beginPath(); ctx.moveTo(...pts[0]); for (const p of pts.slice(1)) ctx.lineTo(...p); ctx.closePath(); ctx.fill();
      const r = R * (0.1 + 0.16 * f), halo = ctx.createRadialGradient(x, y, 0, x, y, r);
      halo.addColorStop(0, `rgba(255,244,220,${0.55 * f})`); halo.addColorStop(0.35, `rgba(255,236,205,${0.18 * f})`); halo.addColorStop(1, "rgba(255,230,190,0)");
      ctx.fillStyle = halo; ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    ctx.restore();
    // 整顆球的柔光
    const gl = ctx.createRadialGradient(c * 0.7, c * 0.6, 0, c, c, R);
    gl.addColorStop(0, "#ffffff40"); gl.addColorStop(0.5, "#ffffff00"); gl.addColorStop(1, "#00000055");
    ctx.fillStyle = gl; ctx.beginPath(); ctx.arc(c, c, R, 0, Math.PI * 2); ctx.fill();
  }
  function loop(t) {
    raf = requestAnimationFrame(loop);
    if (t - last < 33) return;                       // 約 30 fps 就夠
    rot += Math.min(t - last, 100) / 1000 * 0.5;     // 每秒轉約 0.5 弧度
    last = t;
    draw();
  }
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  return {
    start() { if (!raf) { last = performance.now(); draw(); if (!reduce) raf = requestAnimationFrame(loop); } },
    stop() { cancelAnimationFrame(raf); raf = 0; },
    draw,
  };
})();
new ResizeObserver(() => discoBall.draw()).observe($("discoCanvas"));

const applyDisco = () => { $("disco").hidden = !settings.disco; settings.disco ? discoBall.start() : discoBall.stop(); };
bindCheck("optDisco", "disco", applyDisco);
applyDisco();

// 隱藏文字：只留客廳場景（樣式在 body.scene-only）。滑鼠一動就浮出圖示按鈕，3 秒沒動作（且滑鼠不在按鈕上）再收起
let sceneTimer = null;
function wakeScene() {
  if (!settings.scene) return;
  document.body.classList.add("scene-awake");
  clearTimeout(sceneTimer);
  sceneTimer = setTimeout(() => document.querySelector(".controls").matches(":hover") ? wakeScene() : document.body.classList.remove("scene-awake"), 3000);
}
function applyScene() {
  document.body.classList.toggle("scene-only", settings.scene);
  wakeScene();
}
function exitScene() {
  settings.scene = $("optScene").checked = false;
  saveSettings();
  applyScene();
}
bindCheck("optScene", "scene", applyScene);
$("btnShowText").onclick = exitScene;
for (const type of ["pointermove", "pointerdown", "keydown"]) document.addEventListener(type, wakeScene);
document.addEventListener("keydown", (e) => { if (e.key !== "Escape") return; if (document.body.classList.contains("video-big")) setVideoBig(false); else if (settings.scene) exitScene(); });
applyScene();

// 亮度：用半透明黑色遮罩調暗整個畫面（含影片），晚上比較不刺眼
function applyBright() {
  $("optBright").value = settings.bright;
  $("brightVal").textContent = settings.bright + "%";
  $("dimmer").style.opacity = (100 - settings.bright) / 100;
}
$("optBright").oninput = () => { settings.bright = Number($("optBright").value); applyBright(); };
$("optBright").onchange = saveSettings;
applyBright();

// 播放列右側顯示版本號
fetch("/api/config").then((r) => r.json()).then((d) => { if (d.version) $("verTag").textContent = "v" + d.version; }).catch(() => {});

// ---------- 設定 ----------
async function refreshKeyStatus() {
  try {
    const d = await (await fetch("/api/config")).json();
    $("appVersion").textContent = d.version ? `${tr("appTitle")} v${d.version}` : "";
    $("keyStatus").textContent = tr(d.hasKey ? "keyOk" : "keyNone");
  } catch { $("keyStatus").textContent = tr("noServer"); }
}
$("btnSettings").onclick = () => {
  $("setSeconds").value = settings.seconds; $("setRate").value = settings.rate; $("setKey").value = "";
  $("setEngine").value = settings.engine; $("setTtsVoice").value = settings.ttsVoice;
  $("setUiLang").value = settings.uiLang; $("setIntroLang").value = settings.introLang;
  fillVoices(); refreshKeyStatus(); $("dlgSettings").showModal();
  fetch("/api/config").then((r) => r.json()).then((d) => {
    $("setCsvFolder").value = $("setCsvFolder").dataset.was = d.csvFolder || "";
    $("setSheetUrl").value = $("setSheetUrl").dataset.was = d.sheetId ? `https://docs.google.com/spreadsheets/d/${d.sheetId}/edit` : "";
    $("setScriptUrl").value = $("setScriptUrl").dataset.was = d.scriptUrl || "";
  }).catch(() => {});
};
onClosed($("dlgSettings"), async () => {
  settings.seconds = Math.min(180, Math.max(10, Number($("setSeconds").value) || 60));
  settings.rate = Number($("setRate").value);
  settings.voice = $("setVoice").value;
  settings.engine = $("setEngine").value;
  settings.ttsVoice = $("setTtsVoice").value;
  settings.introLang = $("setIntroLang").value;
  saveSettings();
  const key = $("setKey").value.trim();
  if (key) await fetch("/api/config", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ apiKey: key }) });
  const folder = $("setCsvFolder").value.trim();
  if (folder !== ($("setCsvFolder").dataset.was ?? folder)) {
    const d = await postJson("/api/csv-folder", { folder }).catch(() => null);
    if (d && !d.exists) tell(tr("folderMissing", { f: d.csvFolder }));
  }
  const sheet = $("setSheetUrl").value.trim(), script = $("setScriptUrl").value.trim();
  if (sheet !== ($("setSheetUrl").dataset.was ?? sheet) || script !== ($("setScriptUrl").dataset.was ?? script)) {
    const d = await postJson("/api/sheet-config", { sheet, script }).catch(() => ({ error: tr("noServerAlert") }));
    if (d.error) tell(d.error);
    initSheet();
  }
});
// 介面語言一換就套用（不用等按「完成」）
const setUiLang = (v) => {
  const s = current(), was = s && introScript(s);
  settings.uiLang = v; saveSettings(); applyI18n();
  if (phase === "intro" && introScript(s) !== was) { stopIntro(); startIntro(s); }   // 正在念簡介：換成新語言的稿子重念
};
$("setUiLang").onchange = () => { setUiLang($("setUiLang").value); refreshKeyStatus(); };
$("uiLangQuick").onchange = () => setUiLang($("uiLangQuick").value);
const postJson = (url, body) => fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).then((r) => r.json());
$("btnClearKey").onclick = async () => {
  await fetch("/api/config", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
  refreshKeyStatus();
};

// ---------- 公開網站：管理者登入 ----------
function showAdmin(on, err) {
  siteAdmin = !!on;
  document.documentElement.classList.toggle("admin", siteAdmin);
  $("adminPass").hidden = $("btnAdminLogin").hidden = siteAdmin;
  $("btnAdminLogout").hidden = !siteAdmin;
  $("adminStatus").textContent = tr(err ? (T["admin_" + err] ? "admin_" + err : "admin_offline") : siteAdmin ? "adminOn" : "adminOff");
  $("adminStatus").classList.toggle("err", !!err);
}
$("btnAdminLogin").onclick = async () => {
  const password = $("adminPass").value;
  if (!password) return;
  const d = await postJson("/api/login", { password }).catch(() => ({ error: "offline" }));
  $("adminPass").value = "";
  showAdmin(d.admin, d.error);
};
$("btnAdminLogout").onclick = async () => {
  const d = await postJson("/api/logout", {}).catch(() => ({ admin: true, error: "offline" }));
  showAdmin(d.admin, d.error);
};
$("adminPass").onkeydown = (e) => { if (e.key === "Enter") { e.preventDefault(); $("btnAdminLogin").click(); } };   // 不要變成按「完成」

// ---------- CSV ----------
function csvEscape(v) {
  v = String(v ?? "");
  return /[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}

function parseCsv(text) {
  text = text.replace(/^﻿/, "");
  const rows = []; let row = [], cell = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; }
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); rows.push(row); row = []; cell = "";
    } else cell += c;
  }
  if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((c) => c.trim() !== ""));
}

// 語言欄存成短名稱（例如「中文」「英文」），匯入時中英文名稱或代碼都認得
const buildCsv = () => [CSV_HEADERS.join(","), ...songs.map((s) => [...FIELDS.map((f) => csvEscape(f === "lang" ? LANG_SHORT[s.lang]?.[0] ?? "" : s[f])), isOn(s) ? "是" : "否"].join(","))].join("\r\n");
const CSV_NAME = "黑膠音樂會歌單.csv";

$("btnExport").onclick = () => {
  if (!songs.length) return tell(tr("listEmpty"));
  const blob = new Blob(["\uFEFF" + buildCsv()], { type: "text/csv;charset=utf-8" }); // BOM 讓 Excel 正確顯示中文
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = CSV_NAME;
  a.click();
  URL.revokeObjectURL(a.href);
};

$("btnImport").onclick = () => $("fileCsv").click();
$("fileCsv").onchange = async () => {
  const file = $("fileCsv").files[0];
  $("fileCsv").value = "";
  if (file) importCsv(await file.arrayBuffer());
};

const normHead = (h) => String(h ?? "").trim().toLowerCase().replace(/\s/g, "");
const PLAY_HEADS = ["播放", "勾選", "enabled", "play"];
const SEQ_HEADS = ["序號", "no", "#"];

// 表格列 → 歌曲。表頭不一定在第一列（試算表上面可能有標題、統計），找有「歌名」的那一列。
// 播放器沒有的欄位（例如「分類」）存在 s.extra，寫回試算表時原樣帶回
function parseSongs(rows) {
  const hi = rows.findIndex((r) => r.some((c) => HEADER_ALIASES.title.includes(normHead(c))));
  if (hi < 0) return { error: rows.length < 2 ? "csvNoData" : "csvNeedCols" };
  const rawHeader = rows[hi].map((h) => String(h ?? "").trim());
  const header = rawHeader.map(normHead);
  const col = {};
  for (const f of FIELDS) col[f] = header.findIndex((h) => HEADER_ALIASES[f].includes(h));
  const playCol = header.findIndex((h) => PLAY_HEADS.includes(h));
  if (col.youtube < 0) return { error: "csvNeedCols" };
  const used = new Set([...Object.values(col), playCol]);
  const body = rows.slice(hi + 1);
  const list = body.map((r) => {
    const s = { id: newId() };
    for (const f of FIELDS) s[f] = col[f] >= 0 ? (r[col[f]] ?? "").trim() : "";
    s.lang = parseLang(s.lang);
    s.fav = parseFav(s.fav);
    if (playCol >= 0) {
      const v = (r[playCol] ?? "").trim();
      s.enabled = !/^(否|不|0|false|no|n|x|off)$/i.test(v);
    }
    const extra = {};
    rawHeader.forEach((h, i) => { if (h && !used.has(i) && !SEQ_HEADS.includes(normHead(h)) && (r[i] ?? "") !== "") extra[h] = r[i]; });
    if (Object.keys(extra).length) s.extra = extra;
    return s;
  }).filter((s) => s.title && videoId(s.youtube));
  return { list, header: rawHeader, skipped: body.length - list.length };
}

// 解碼（UTF-8，不行就當舊版 Excel 的 Big5）後匯入
async function importCsv(buf) {
  let text = new TextDecoder("utf-8").decode(buf);
  if (text.includes("\uFFFD")) text = new TextDecoder("big5").decode(buf);
  const res = parseSongs(parseCsv(text));
  if (res.error) return tell(tr(res.error));
  const { list: imported, skipped } = res;
  if (!imported.length) return tell(tr("csvNothing"));
  const replace = songs.length && await ask(tr("csvReplace", { n: imported.length }));
  songs = replace ? imported : songs.concat(imported);
  // 改用 CSV 的歌單：之後存檔存到資料夾，不再寫回試算表
  Object.assign(settings, { source: "", sheets: [] });
  for (const s of songs) delete s.tab;
  saveSettings();
  fillSheetSelect();
  saveSongs();
  tell(tr("csvImported", { n: imported.length }) + (skipped ? tr("csvSkipped", { k: skipped }) : "") + tr("fullStop"));
  return true;
}

// ---------- 歌單資料夾（例如 Google 雲端硬碟） ----------
// 固定讀寫資料夾裡的「黑膠音樂會歌單.csv」，不用選檔、不改檔名
$("btnFolderLoad").onclick = async () => {
  let r;
  try { r = await fetch("/api/csv/file?name=" + encodeURIComponent(CSV_NAME)); } catch { return tell(tr("noServerAlert")); }
  if (!r.ok) return tell(tr("cantRead", { f: CSV_NAME, e: (await r.json().catch(() => ({}))).error || tr("readFail") }));
  importCsv(await r.arrayBuffer());
};

$("btnFolderSave").onclick = () => {
  if (!songs.length) return tell(tr("listEmpty"));
  saveToFolder();
};

// 把整份歌單直接覆寫進資料夾的歌單檔
async function saveToFolder() {
  const d = await postJson("/api/csv/file?name=" + encodeURIComponent(CSV_NAME), { text: buildCsv() })
    .catch(() => ({ error: tr("noServerAlert") }));
  if (d.error) { tell(tr("saveFail", { e: d.error })); return false; }
  toast(tr("savedTo", { f: CSV_NAME }));
  return true;
}

// ---------- Google 試算表（每個分頁是一個類別） ----------
// 每次載入都重新讀分頁清單並載入所有分頁，所以試算表新增、改名、刪除分頁都會自動跟上
let sheetCfg = {};      // 伺服器的 sheetId、scriptUrl
let sheetLoadSeq = 0;   // 只採用最後一次載入的結果
const sheetName = (gid) => settings.sheets.find((x) => x.gid === gid)?.name || "";
// 本機改過、還沒存回的分頁：拿現在要寫回的內容和載入時的比
const rowsSig = (x) => hashText(JSON.stringify(buildSheetRows(x).rows));
const dirtySheets = () => (settings.source === "sheet" ? settings.sheets.filter((x) => rowsSig(x) !== x.sig) : []);
const tabNames = (list) => list.map((x) => catName(x.name)).join(settings.uiLang === "en" ? ", " : "、");
const saveTarget = () => (settings.source === "sheet" ? tabNames(dirtySheets()) || "Google Sheets" : CSV_NAME);
const saveOut = () => (settings.source === "sheet" ? saveToSheet() : saveToFolder());

async function initSheet() {
  try { sheetCfg = await (await fetch("/api/config")).json(); } catch { return; }
  if (PUBLIC_SITE) showAdmin(sheetCfg.admin);
  const on = !!(PUBLIC_SITE || sheetCfg.sheetId || sheetCfg.scriptUrl);
  $("sheetBar").hidden = $("btnSheetSave").hidden = !on;
  fillSheetSelect();
  // 試算表為主：每次開網頁重新載入；本機改過還沒存回的分頁先保留
  if (on && (PUBLIC_SITE || settings.source === "sheet")) loadSheets({ keepDirty: true });
}

function fillSheetSelect() {
  const sel = $("sheetTab");
  if (!sel) return;
  const on = settings.source === "sheet", items = on ? [] : [["", tr("sheetPick")]];
  items.push(["all", tr("sheetAll")], ...settings.sheets.map((x) => [x.gid, catName(x.name)]));
  fillSelect(sel, items, on ? settings.sheetTab : "");
}

async function readSheetText(gid) {
  const r = await fetch("/api/sheet/read?gid=" + gid);
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || r.status);
  return r.text();
}
// 記下載入時分頁內容的雜湊，存回前比對，知道試算表有沒有在這段時間被別人（或另一個 AI）改過
function hashText(s) {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = (h * 33 + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36) + ":" + s.length;
}

async function loadSheets({ keepDirty = false } = {}) {
  const seq = ++sheetLoadSeq;
  $("btnSheetReload").disabled = true;
  try {
    let tabs;
    try {
      const d = await (await fetch("/api/sheet/tabs")).json();
      if (d.error) throw new Error(d.error);
      tabs = d.tabs;
    } catch (e) { if (seq === sheetLoadSeq) { fillSheetSelect(); toast(tr("sheetTabsFail", { e: e.message }), 6000); } return; }
    // 同時讀，但最多 6 個，分頁多時才不會被 Google 擋
    const got = [];
    let next = 0;
    await Promise.all(Array.from({ length: 6 }, async () => {
      while (next < tabs.length) {
        const i = next++;
        if (PUBLIC_SITE) { got[i] = { text: tabs[i].csv, error: tabs[i].error }; continue; }   // 公開網站一次就給全部內容
        try { got[i] = { text: await readSheetText(tabs[i].gid) }; } catch (e) { got[i] = { error: e.message }; }
      }
    }));
    if (seq === sheetLoadSeq) applySheets(tabs, got, keepDirty);
  } finally { if (seq === sheetLoadSeq) $("btnSheetReload").disabled = false; }
}

// 公開網站：試算表永遠照新的，訪客自己改過的欄位（喜好度、勾選…）疊上去。s.base 記每個欄位載入時的雜湊，用來認出改過哪些
const MINE = [...FIELDS, "enabled"];
const mineHash = (s, f) => hashText(String(f === "enabled" ? isOn(s) : s[f] ?? ""));
function keepMine(list, olds, key) {
  const was = new Map(olds.map((s) => [s.tab + "|" + (s.key0 ?? key(s)), s]));
  for (const s of list) {
    s.key0 = key(s);
    s.base = Object.fromEntries(MINE.map((f) => [f, mineHash(s, f)]));
    const o = was.get(s.tab + "|" + s.key0);
    if (!o?.base) continue;
    for (const f of MINE) if (mineHash(o, f) !== o.base[f]) { s[f] = o[f]; if (f === "intro") s.introLang = o.introLang; }
  }
  list.push(...olds.filter((s) => s.tab && !s.base));   // 管理者自己加的歌
}

function applySheets(tabs, got, keepDirty) {
  const wasSheet = settings.source === "sheet";
  const dirty = new Set(keepDirty && !PUBLIC_SITE ? dirtySheets().map((x) => x.gid) : []);
  // 同一首歌沿用原本的 id，隨機播放「這一輪播過」的紀錄才不會不見
  const key = (s) => videoId(s.youtube) + "|" + s.title;
  const old = new Map(), taken = new Set();
  for (const s of songs) { old.set(key(s), s.id); old.set(s.tab + "|" + key(s), s.id); }
  const list = [], sheets = [], failed = [], skipped = [], changed = [], kept = [];
  tabs.forEach((tab, i) => {
    const { text, error } = got[i], prev = wasSheet && settings.sheets.find((x) => x.gid === tab.gid);
    const keep = () => { sheets.push({ ...prev, name: tab.name }); list.push(...songs.filter((s) => s.tab === tab.gid)); };
    if (error) { failed.push(`${catName(tab.name)}（${error}）`); if (prev) keep(); return; }   // 這次讀不到：先用上次的
    if (dirty.has(tab.gid)) { (hashText(text) === prev.hash ? kept : changed).push(tab); return keep(); }
    const res = parseSongs(parseCsv(text));
    if (res.error) { skipped.push(tab); return; }   // 沒有歌單表頭的分頁（例如說明頁）
    for (const s of res.list) s.tab = tab.gid;
    list.push(...res.list);
    sheets.push({ gid: tab.gid, name: tab.name, header: res.header, hash: hashText(text), fresh: true });
  });
  if (!sheets.length) { fillSheetSelect(); return tell(tr("sheetReadFail", { t: "Google Sheets", e: failed.join("、") || tr("csvNeedCols") })); }
  for (const s of list) {
    const id = [old.get(s.tab + "|" + key(s)), old.get(key(s))].find((x) => x && !taken.has(x));
    if (id) s.id = id;
    taken.add(s.id);
  }
  // 試算表新增的分頁：提示一下，讓使用者知道選單裡多了哪個類別（第一次載入不算）
  const added = wasSheet ? sheets.filter((x) => !settings.sheets.some((p) => p.gid === x.gid)) : [];
  const olds = songs;
  songs = list;
  for (const x of sheets) if (x.fresh) { delete x.fresh; x.sig = rowsSig(x); }
  if (PUBLIC_SITE) keepMine(songs, keepDirty ? olds : [], key);
  Object.assign(settings, { source: "sheet", sheets });
  if (!sheets.some((x) => x.gid === settings.sheetTab)) settings.sheetTab = "all";
  localStorage.setItem("vinyl.songs", JSON.stringify(songs));
  saveSettings();
  fillSheetSelect();
  renderList();
  toast([
    tr("sheetLoadedAll", { k: sheets.length, n: songs.length }),
    added.length && tr("sheetNewTabs", { t: tabNames(added) }),
    failed.length && tr("sheetSomeFail", { t: failed.join("、") }),
    skipped.length && tr("sheetSkipped", { t: tabNames(skipped) }),
    changed.length && tr("sheetDirtyChanged", { t: tabNames(changed) }),
    kept.length && tr("sheetDirtyKept", { t: tabNames(kept) }),
  ].filter(Boolean).join("\n"), failed.length || skipped.length || changed.length || kept.length || added.length ? 7000 : 2600);
}

// 依分頁原本的表頭排出這個分頁的每一列；播放器沒有的欄位用 s.extra 原樣帶回，序號重新編。
// 新歌的「分類」填這個分頁最常見的分類，其他欄位（例如 Favorite）留空
const CAT_HEADS = ["分類", "分类", "category"];
function buildSheetRows(sheet) {
  const header = sheet.header?.length ? sheet.header : CSV_HEADERS;
  const mine = songs.filter((s) => s.tab === sheet.gid);
  const common = {};
  for (const h of header.filter((x) => CAT_HEADS.includes(normHead(x)))) {
    const count = {};
    for (const s of mine) if (s.extra?.[h]) count[s.extra[h]] = (count[s.extra[h]] || 0) + 1;
    common[h] = Object.keys(count).sort((a, b) => count[b] - count[a])[0];
  }
  const rows = mine.map((s, i) => header.map((h) => {
    const n = normHead(h);
    if (!n) return "";
    const f = FIELDS.find((k) => HEADER_ALIASES[k].includes(n));
    if (f === "lang") return LANG_SHORT[s.lang]?.[0] ?? "";
    if (f) return s[f] ?? "";
    if (PLAY_HEADS.includes(n)) return isOn(s) ? "On" : "Off";
    if (SEQ_HEADS.includes(n)) return String(i + 1);
    return s.extra?.[h] ?? common[h] ?? "";
  }));
  return { header, rows };
}

// 只寫回有改過的分頁，其他分頁不動
async function saveToSheet() {
  if (!sheetCfg.scriptUrl) { tell(tr("sheetNoScript")); return false; }
  if (settings.source !== "sheet") { tell(tr("sheetNoTab")); return false; }
  const todo = dirtySheets(), saved = [];
  if (!todo.length) { toast(tr("sheetNothing")); return true; }
  for (const x of todo) {
    // 存回是整個分頁覆寫：試算表在載入後被改過（例如換了曲子），先問，免得把別人的修改蓋掉
    const now = await readSheetText(x.gid).catch(() => null);
    if (now !== null && x.hash && hashText(now) !== x.hash && !(await ask(tr("sheetChangedAsk", { t: catName(x.name) })))) continue;
    const data = buildSheetRows(x);
    const d = await postJson("/api/sheet/write?gid=" + x.gid, data).catch(() => ({ error: tr("noServerAlert") }));
    if (d.error) { await tell(tr("sheetSaveFail", { e: `${catName(x.name)}：${d.error}` })); continue; }
    x.sig = hashText(JSON.stringify(data.rows));
    x.hash = "";
    saveSettings();   // 先記下已存回，這時關掉網頁也不會誤認成還沒存
    x.hash = await readSheetText(x.gid).then(hashText).catch(() => "");
    saveSettings();
    saved.push(x);
  }
  if (saved.length) toast(tr("savedTo", { f: tabNames(saved) }));
  return saved.length === todo.length;
}

// 選單只是切換看哪個類別，不用重新連線；還沒從試算表載入過（例如用 CSV 歌單）時才載入
$("sheetTab").onchange = () => {
  const v = $("sheetTab").value;
  if (!v) return;
  settings.sheetTab = v;
  saveSettings();
  if (settings.source !== "sheet") return loadSheets();
  renderList();
};
$("btnSheetReload").onclick = async () => {
  if (dirtySheets().length && !(await ask(tr(PUBLIC_SITE ? "siteDirtyAsk" : "sheetDirtyAsk")))) return;
  loadSheets();
};
$("btnSheetSave").onclick = () => {
  if (!songs.length) return tell(tr("listEmpty"));
  saveToSheet();
};

// 右下角短暫提示，不擋操作
function toast(msg, ms = 2600) {
  const t = Object.assign(document.createElement("div"), { className: "toast", textContent: msg });
  t.style.animationDuration = ms + "ms";
  t.style.maxWidth = "420px";
  document.body.append(t);
  setTimeout(() => t.remove(), ms);
}

// ---------- 齒輪選單 ----------
const menuPop = $("menuPop");
function toggleMenu(open = menuPop.hidden) {
  menuPop.hidden = !open;
  $("btnMenu").setAttribute("aria-expanded", open);
}
$("btnMenu").onclick = (e) => { e.stopPropagation(); toggleMenu(); };
menuPop.addEventListener("click", () => toggleMenu(false)); // 點了項目就收起
document.addEventListener("click", (e) => { if (!menuPop.hidden && !e.target.closest(".menu")) toggleMenu(false); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape") toggleMenu(false); });

$("btnFull").onclick = () => {
  if (document.fullscreenElement) document.exitFullscreen();
  else document.documentElement.requestFullscreen().catch(() => {});
};
document.addEventListener("fullscreenchange", () => {
  $("btnFull").textContent = tr(document.fullscreenElement ? "exitFullscreen" : "fullscreen");
});

// ---------- 今晚曲目收放 ----------
function applyListCollapsed() {
  const c = !!settings.listCollapsed;
  document.querySelector("main").classList.toggle("collapsed", c);
  $("btnList").innerHTML = c ? "&lt;" : "&gt;";
  $("btnList").title = tr(c ? "listShow" : "listHide");
  $("btnList").setAttribute("aria-expanded", !c);
}
$("btnList").onclick = () => { settings.listCollapsed = !settings.listCollapsed; saveSettings(); applyListCollapsed(); };
applyListCollapsed();

// ---------- 播放列收放 ----------
function applyBarCollapsed() {
  const c = !!settings.barCollapsed;
  $("stage").classList.toggle("bar-collapsed", c);
  $("btnBar").textContent = c ? "▴" : "▾";
  $("btnBar").title = tr(c ? "barShow" : "barHide");
  $("btnBar").setAttribute("aria-expanded", !c);
}
$("btnBar").onclick = () => { settings.barCollapsed = !settings.barCollapsed; saveSettings(); applyBarCollapsed(); };
applyBarCollapsed();

// ---------- 介面語言 ----------
const TTS_VOICES = [["Kore", "vFemale", "vCalm"], ["Aoede", "vFemale", "vSoft"], ["Leda", "vFemale", "vYoung"], ["Sulafat", "vFemale", "vWarm"],
  ["Charon", "vMale", "vDeep"], ["Orus", "vMale", "vSteady"], ["Puck", "vMale", "vBright"], ["Achird", "vMale", "vFriendly"]];
function fillSelect(sel, items, value) {
  sel.innerHTML = "";
  for (const [v, label] of items) sel.add(new Option(label, v));
  sel.value = value;
}
function applyI18n() {
  document.documentElement.lang = { "zh-TW": "zh-Hant", "zh-CN": "zh-Hans", en: "en" }[settings.uiLang] || "zh-Hant";
  document.querySelectorAll("[data-i18n]").forEach((el) => (el.textContent = tr(el.dataset.i18n)));
  document.querySelectorAll("[data-i18n-html]").forEach((el) => (el.innerHTML = tr(el.dataset.i18nHtml)));
  document.querySelectorAll("[data-i18n-title]").forEach((el) => (el.title = tr(el.dataset.i18nTitle)));
  document.querySelectorAll("[data-i18n-ph]").forEach((el) => (el.placeholder = tr(el.dataset.i18nPh)));
  document.querySelectorAll("[data-i18n-label]").forEach((el) => (el.dataset.label = tr(el.dataset.i18nLabel)));
  fillSelect(form.elements.lang, [["", tr("fLangNone")], ...SONG_LANGS.map((c) => [c, langName(c)])], form.elements.lang.value);
  fillSelect(form.elements.fav, [["", tr("favNone")], ...FAV_LEVELS.map((v) => [v, tr("fav" + v)])], form.elements.fav.value);
  fillSelect($("favFilter"), [["", tr("favAll")], ["H", tr("favOnlyH")], ["M", tr("favUpM")], ["L", tr("favUpL")]], settings.favFilter);
  fillSelect($("langFilter"), [["", tr("allLangs")], ...SONG_LANGS.map((c) => [c, langName(c)]), ["none", tr("noLang")]], settings.langFilter);
  fillSelect($("setUiLang"), UI_LANGS, settings.uiLang);
  fillSelect($("uiLangQuick"), UI_LANGS.map(([c, n]) => [c, "🌐 " + n]), settings.uiLang);
  fillSelect($("setIntroLang"), [["ui", tr("introLangUi")], ["song", tr("introLangSong")], ...INTRO_LANGS], $("setIntroLang").value || settings.introLang);
  fillSelect($("setTtsVoice"), TTS_VOICES.map(([v, g, k]) => [v, `${v} — ${tr(g)}・${tr(k)}`]), $("setTtsVoice").value || settings.ttsVoice);
  fillVoices();
  fillSheetSelect();
  $("btnFull").textContent = tr(document.fullscreenElement ? "exitFullscreen" : "fullscreen");
  applyListCollapsed();
  applyBarCollapsed();
  renderList();
  const s = current();
  if (s) showInfo(s); else { $("nowTitle").textContent = tr("pickSong"); document.title = tr("appTitle"); }
  if (PHASE_KEYS[phase]) $("phase").textContent = tr(PHASE_KEYS[phase]);
}

// ---------- 啟動 ----------
if (PUBLIC_SITE) $("emptyHint").dataset.i18nHtml = "siteEmpty";
setPhase("idle");
applyI18n();
initSheet();
// YouTube 程式在瀏覽器快取裡時，可能比 app.js 先跑完，「準備好了」的通知就漏接了：自己補建播放器
if (window.YT?.Player) window.onYouTubeIframeAPIReady();

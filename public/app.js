// 黑膠音樂會 — 前端
"use strict";

const $ = (id) => document.getElementById(id);
const FIELDS = ["title", "youtube", "composer", "lyricist", "singer", "year", "background", "intro"];
const CSV_HEADERS = ["歌名", "YouTube連結", "作曲", "作詞", "演唱者", "年份", "背景", "簡介稿", "播放"];
const HEADER_ALIASES = {
  title: ["歌名", "title", "歌曲", "song"],
  youtube: ["youtube連結", "youtube", "連結", "url", "link"],
  composer: ["作曲", "composer"],
  lyricist: ["作詞", "lyricist"],
  singer: ["演唱者", "演唱", "singer", "artist"],
  year: ["年份", "year"],
  background: ["背景", "background"],
  intro: ["簡介稿", "簡介", "intro", "script"],
};

// ---------- 資料 ----------
let songs = load("vinyl.songs", []);
let settings = Object.assign({ seconds: 60, rate: 1, voice: "", engine: "gemini", ttsVoice: "Kore", loop: "none", intro: true, speak: true, video: false },
  load("vinyl.settings", {}));

function load(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
}
function saveSongs() { localStorage.setItem("vinyl.songs", JSON.stringify(songs)); renderList(); }
function saveSettings() { localStorage.setItem("vinyl.settings", JSON.stringify(settings)); }
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

function videoId(url) {
  if (!url) return null;
  url = url.trim();
  if (/^[\w-]{11}$/.test(url)) return url;
  const m = url.match(/(?:v=|youtu\.be\/|embed\/|shorts\/|live\/)([\w-]{11})/);
  return m ? m[1] : null;
}

function introScript(s) {
  if (s.intro && s.intro.trim()) return s.intro.trim();
  const ok = (v) => v && v !== "不詳";
  let t = `接下來要為大家播放的是，${ok(s.singer) ? s.singer + "演唱的" : ""}〈${s.title}〉。`;
  if (ok(s.lyricist) && ok(s.composer) && s.lyricist === s.composer) t += `這首歌由${s.composer}包辦詞曲。`;
  else if (ok(s.lyricist) || ok(s.composer))
    t += `這首歌${ok(s.lyricist) ? "由" + s.lyricist + "作詞" : ""}${ok(s.lyricist) && ok(s.composer) ? "、" : ""}${ok(s.composer) ? (ok(s.lyricist) ? "" : "由") + s.composer + "作曲" : ""}。`;
  if (s.year) t += `發行於${s.year}年。`;
  if (s.background) t += s.background.trim().replace(/([^。！？])$/, "$1。");
  t += "現在，就讓我們放下唱針，一起來聆聽。";
  return t;
}

// ---------- 清單 ----------
let currentId = null;

// 有勾選的歌才會被自動播放（上一首／下一首／循環／隨機）
const isOn = (s) => s.enabled !== false;
const firstOn = () => songs.find(isOn)?.id;

function renderList() {
  const q = $("search").value.trim().toLowerCase();
  const ol = $("songList");
  ol.innerHTML = "";
  const shown = songs.filter((s) => !q || [s.title, s.singer, s.composer, s.lyricist].join(" ").toLowerCase().includes(q));
  for (const s of shown) {
    const li = document.createElement("li");
    li.className = (s.id === currentId ? "current " : "") + (isOn(s) ? "" : "off");
    li.innerHTML = `<input type="checkbox" class="pick" title="勾選＝要播放"><div><div class="t"></div><div class="s"></div></div>
      <div class="ops"><button data-op="up" title="上移">↑</button><button data-op="down" title="下移">↓</button>
      <button data-op="edit" title="編輯">✎</button><button data-op="del" title="刪除">✕</button></div>`;
    const pick = li.querySelector(".pick");
    pick.checked = isOn(s);
    pick.addEventListener("click", (e) => e.stopPropagation());
    pick.addEventListener("change", () => { s.enabled = pick.checked; saveSongs(); });
    li.querySelector(".t").textContent = s.title;
    li.querySelector(".s").textContent = [s.singer, s.year].filter(Boolean).join(" · ") || "—";
    li.addEventListener("click", (e) => {
      const op = e.target.dataset?.op;
      if (!op) return playSong(s.id);
      e.stopPropagation();
      const i = songs.indexOf(s);
      if (op === "edit") openEditor(s);
      if (op === "del" && confirm(`刪除「${s.title}」？`)) { songs.splice(i, 1); saveSongs(); }
      if (op === "up" && i > 0) { [songs[i - 1], songs[i]] = [songs[i], songs[i - 1]]; saveSongs(); }
      if (op === "down" && i < songs.length - 1) { [songs[i + 1], songs[i]] = [songs[i], songs[i + 1]]; saveSongs(); }
    });
    ol.appendChild(li);
  }
  const on = songs.filter(isOn).length;
  $("count").textContent = on === songs.length ? `${songs.length} 首` : `播放 ${on} / ${songs.length} 首`;
  $("checkAll").checked = songs.length > 0 && on === songs.length;
  $("checkAll").indeterminate = on > 0 && on < songs.length;
  $("emptyHint").hidden = songs.length > 0;
}
$("checkAll").addEventListener("change", () => {
  for (const s of songs) s.enabled = $("checkAll").checked;
  saveSongs();
});
$("search").addEventListener("input", renderList);

// ---------- 編輯 ----------
let editing = null;
const form = $("songForm");

function openEditor(song) {
  editing = song || null;
  $("dlgTitle").textContent = song ? "編輯歌曲" : "新增歌曲";
  for (const f of FIELDS) form.elements[f].value = song?.[f] ?? "";
  setHint("");
  $("dlgSong").showModal();
}
$("btnAdd").onclick = () => openEditor(null);

$("dlgSong").addEventListener("close", () => {
  if ($("dlgSong").returnValue !== "save") return;
  const data = Object.fromEntries(FIELDS.map((f) => [f, form.elements[f].value.trim()]));
  if (editing) Object.assign(editing, data);
  else songs.push({ id: newId(), ...data });
  saveSongs();
  // 先在背景把這首的簡介語音準備好
  if (settings.engine === "gemini" && settings.speak) fetchTts(introScript(data)).catch(() => {});
  if (editing && editing.id === currentId) showInfo(editing);
});

form.addEventListener("submit", (e) => {
  if (e.submitter?.value === "save" && !videoId(form.elements.youtube.value)) {
    e.preventDefault();
    setHint("YouTube 連結看起來不對，請貼上影片網址。", true);
  }
});

function setHint(msg, err) { $("aiHint").textContent = msg; $("aiHint").className = "hint" + (err ? " err" : ""); }

$("btnAI").onclick = async () => {
  const title = form.elements.title.value.trim();
  if (!title) return setHint("請先填歌名。", true);
  setHint("AI 正在整理資料並撰寫一分鐘簡介…");
  $("btnAI").disabled = true;
  try {
    const r = await fetch("/api/intro", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title, singer: form.elements.singer.value.trim(), youtube: form.elements.youtube.value.trim() }),
    });
    const d = await r.json();
    if (!r.ok) throw new Error(d.error || "產生失敗");
    for (const f of ["composer", "lyricist", "singer", "year", "background"])
      if (!form.elements[f].value.trim() && d[f]) form.elements[f].value = d[f];
    form.elements.intro.value = d.script;
    setHint(`完成（約 ${d.script.length} 字）。AI 可能出錯，請核對作詞作曲等資料後再儲存。`);
  } catch (err) {
    setHint(err.message, true);
  } finally {
    $("btnAI").disabled = false;
  }
};

$("btnPreview").onclick = () => {
  if (previewing) { stopNarration(); previewing = false; $("btnPreview").textContent = "試聽朗讀"; return setHint(""); }
  const s = Object.fromEntries(FIELDS.map((f) => [f, form.elements[f].value.trim()]));
  previewing = true;
  $("btnPreview").textContent = "停止試聽";
  const end = () => { previewing = false; $("btnPreview").textContent = "試聽朗讀"; };
  narrate(introScript(s), { onStatus: (m) => setHint(m), onProgress: () => setHint("試聽中…"), onEnd: () => { end(); setHint(""); } });
};
let previewing = false;
$("dlgSong").addEventListener("close", () => { if (previewing) { stopNarration(); previewing = false; $("btnPreview").textContent = "試聽朗讀"; } });

// ---------- 朗讀 ----------
// Gemini 自然語音：由本機伺服器呼叫 Gemini TTS 產生音檔（伺服器端有快取）；失敗時自動改用瀏覽器語音
const ttsCache = new Map();
function fetchTts(text) {
  const k = settings.ttsVoice + "\n" + text;
  if (!ttsCache.has(k)) {
    const p = fetch("/api/tts", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text, voice: settings.ttsVoice }),
    }).then(async (r) => {
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || "語音合成失敗");
      return URL.createObjectURL(await r.blob());
    });
    p.catch(() => ttsCache.delete(k));
    ttsCache.set(k, p);
  }
  return ttsCache.get(k);
}

let narration = null; // 目前的朗讀：{ audio } 或 { browser: true }

function narrate(text, { onEnd, onProgress, onStatus } = {}) {
  stopNarration();
  const token = {};
  narration = token;
  const alive = () => narration === token;
  const done = () => { if (alive()) { narration = null; onEnd?.(); } };
  const fallback = (msg) => {
    if (!alive()) return;
    token.audio = null;
    onStatus?.(`⚠ ${msg}，改用瀏覽器語音`);
    browserSpeak(text, token, done, onProgress);
  };
  if (settings.engine !== "gemini") { browserSpeak(text, token, done, onProgress); return; }
  onStatus?.("準備自然語音中…（第一次約需 5～20 秒）");
  fetchTts(text).then((url) => {
    if (!alive()) return;
    const a = new Audio(url);
    token.audio = a;
    a.ontimeupdate = () => { if (a.duration) onProgress?.(a.duration - a.currentTime, a.currentTime / a.duration); };
    a.onended = done;
    a.onerror = () => fallback("語音播放失敗");
    if (!token.paused) a.play().catch(() => fallback("瀏覽器擋下了自動播放"));
  }).catch((err) => fallback(err.message));
}

function browserSpeak(text, token, done, onProgress) {
  token.browser = true;
  // 分句朗讀：避免 Chrome 長句朗讀到一半被截斷
  const chunks = text.split(/(?<=[。！？!?；;\n])/).map((c) => c.trim()).filter(Boolean);
  const cps = 4.2 * settings.rate; // 估計每秒字數
  let i = 0, spoken = 0;
  speechSynthesis.cancel();
  const next = () => {
    if (narration !== token) return;
    onProgress?.((text.length - spoken) / cps, spoken / text.length);
    if (i >= chunks.length) return done();
    const u = makeUtterance(chunks[i]);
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

function zhVoices() {
  return speechSynthesis.getVoices().filter((v) => /^zh|cmn/i.test(v.lang));
}
function makeUtterance(text) {
  const u = new SpeechSynthesisUtterance(text);
  const voices = zhVoices();
  const tw = voices.filter((v) => /TW|Hant/i.test(v.lang));
  u.voice = voices.find((v) => v.name === settings.voice)
    || tw.find((v) => /Natural|Online|Google/i.test(v.name)) || tw[0]
    || voices.find((v) => /Natural|Online|Google/i.test(v.name)) || voices[0] || null;
  u.lang = u.voice?.lang || "zh-TW";
  u.rate = settings.rate;
  return u;
}
function fillVoices() {
  const sel = $("setVoice");
  sel.innerHTML = '<option value="">自動（優先台灣中文自然語音）</option>';
  for (const v of zhVoices()) {
    const o = new Option(`${v.name}（${v.lang}）`, v.name);
    o.selected = v.name === settings.voice;
    sel.add(o);
  }
}
speechSynthesis.onvoiceschanged = fillVoices;

// ---------- 播放器 ----------
let player = null, playerReady = false, pendingVideo = null;
let phase = "idle";               // idle | intro | playing | paused | introPaused
let introTimer = null, introLeft = 0, introMode = "timer", introEndTimer = null, shuffleNext = null;

window.onYouTubeIframeAPIReady = () => {
  player = new YT.Player("player", {
    playerVars: { rel: 0, modestbranding: 1, playsinline: 1 },
    events: {
      onReady: () => { playerReady = true; if (pendingVideo) { player.loadVideoById(pendingVideo); pendingVideo = null; } },
      onStateChange: (e) => {
        if (e.data === YT.PlayerState.PLAYING) setPhase("playing");
        else if (e.data === YT.PlayerState.PAUSED && phase === "playing") setPhase("paused");
        else if (e.data === YT.PlayerState.ENDED && phase !== "idle") onSongEnd();
      },
      onError: (e) => {
        const msg = { 2: "連結無效", 5: "播放器錯誤", 100: "影片不存在或已下架", 101: "影片不允許嵌入播放", 150: "影片不允許嵌入播放", 153: "請用 start.bat 開啟（不要直接開 html 檔）" }[e.data] || "無法播放";
        $("phase").textContent = `⚠ ${msg}，3 秒後換下一首`;
        setTimeout(() => onSongEnd(true), 3000);
      },
    },
  });
};

function current() { return songs.find((s) => s.id === currentId); }

function showInfo(s) {
  $("nowTitle").textContent = s.title;
  $("nowComposer").textContent = s.composer || "—";
  $("nowLyricist").textContent = s.lyricist || "—";
  $("nowSinger").textContent = s.singer || "—";
  $("nowYear").textContent = s.year || "—";
  $("nowBg").textContent = s.background || "";
  document.title = `♪ ${s.title} — 黑膠音樂會`;
}

function setPhase(p) {
  phase = p;
  const label = { idle: "尚未播放", intro: "🎙 歌曲簡介", introPaused: "⏸ 簡介暫停", playing: "♪ 播放中", paused: "⏸ 暫停" }[p];
  $("phase").textContent = label;
  $("btnPlay").textContent = p === "playing" || p === "intro" ? "⏸" : "▶";
  $("stage").classList.toggle("playing", p === "playing");
  $("stage").classList.toggle("in-intro", p === "intro");
  $("btnSkip").disabled = !(p === "intro" || p === "introPaused");
}

function stopIntro() {
  clearInterval(introTimer); introTimer = null;
  clearTimeout(introEndTimer); introEndTimer = null;
  stopNarration();
  $("introBox").hidden = true;
}

function playSong(id, { skipIntro = false } = {}) {
  const s = songs.find((x) => x.id === id);
  if (!s) return;
  stopIntro();
  if (playerReady) player.stopVideo();
  currentId = id;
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
  const text = introScript(s);
  $("introText").textContent = text;
  $("introBox").hidden = false;
  setPhase("intro");
  if (settings.speak) {
    // 朗讀模式：唸完才放歌
    introMode = "narrate";
    let note = "";
    setIntroStatus("朗讀簡介中，唸完後開始播放", 1);
    narrate(text, {
      onStatus: (m) => { if (m.startsWith("⚠")) note = m + "。"; setIntroStatus(m); },
      onProgress: (remain, frac) => setIntroStatus(`${note}朗讀中，約 ${Math.max(1, Math.ceil(remain))} 秒後開始播放`, 1 - frac),
      onEnd: () => {
        setIntroStatus("即將開始播放…", 0);
        introEndTimer = setTimeout(() => { stopIntro(); startVideo(); }, 1500);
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
  setIntroStatus(`${Math.max(0, introLeft)} 秒後開始播放`, introLeft / settings.seconds);
}

// 歌曲播放時先把下一首的語音準備好，換歌時不用等
function prefetchNext() {
  if (!settings.intro || !settings.speak || settings.engine !== "gemini") return;
  const pool = songs.filter(isOn);
  if (settings.loop === "shuffle" && pool.length > 1) {
    do { shuffleNext = pool[Math.floor(Math.random() * pool.length)].id; } while (shuffleNext === currentId);
  }
  const s = songs.find((x) => x.id === (settings.loop === "shuffle" ? shuffleNext : nextId(1)));
  if (s && s.id !== currentId) fetchTts(introScript(s)).catch(() => {});
}

function startVideo() {
  const s = current();
  const vid = videoId(s?.youtube);
  if (!vid) { $("phase").textContent = "⚠ 沒有有效的 YouTube 連結"; return; }
  setPhase("playing");
  if (playerReady) player.loadVideoById(vid); else pendingVideo = vid;
  prefetchNext();
}

function nextId(step = 1) {
  const pool = songs.filter(isOn);
  if (!pool.length) return null;
  if (settings.loop === "shuffle" && pool.length > 1) {
    if (step > 0 && shuffleNext && shuffleNext !== currentId && pool.some((s) => s.id === shuffleNext)) {
      const id = shuffleNext; shuffleNext = null; return id;
    }
    let pick; do { pick = pool[Math.floor(Math.random() * pool.length)]; } while (pick.id === currentId);
    return pick.id;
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
    if (isOn(songs[j])) return songs[j].id;
  }
  return null;
}

function onSongEnd(failed = false) {
  if (settings.loop === "one" && !failed) return playSong(currentId, { skipIntro: true });
  const id = nextId(1);
  if (id) playSong(id);
  else { stopIntro(); setPhase("idle"); $("phase").textContent = "■ 播放結束"; }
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
  else if (phase === "playing") player.pauseVideo();
  else if (phase === "paused") player.playVideo();
};
$("btnNext").onclick = () => { const id = nextId(1) ?? firstOn(); if (id) playSong(id); };
$("btnPrev").onclick = () => { const id = nextId(-1); if (id) playSong(id); };
$("btnSkip").onclick = () => { stopIntro(); startVideo(); };

// ---------- 選項 ----------
const bindCheck = (el, key, after) => { $(el).checked = settings[key]; $(el).onchange = () => { settings[key] = $(el).checked; saveSettings(); after?.(); }; };
$("loopMode").value = settings.loop;
$("loopMode").onchange = () => { settings.loop = $("loopMode").value; saveSettings(); };
bindCheck("optIntro", "intro");
bindCheck("optSpeak", "speak");
bindCheck("optVideo", "video", () => $("videoWrap").classList.toggle("show", settings.video));
$("videoWrap").classList.toggle("show", settings.video);

// ---------- 設定 ----------
async function refreshKeyStatus() {
  try {
    const d = await (await fetch("/api/config")).json();
    $("keyStatus").textContent = d.hasKey ? "✔ 已設定 API 金鑰，可使用 AI 產生簡介。" : "尚未設定金鑰：AI 產生簡介無法使用，但可手動填寫簡介。";
  } catch { $("keyStatus").textContent = "（未連到本機伺服器，請用 start.bat 開啟）"; }
}
$("btnSettings").onclick = () => {
  $("setSeconds").value = settings.seconds; $("setRate").value = settings.rate; $("setKey").value = "";
  $("setEngine").value = settings.engine; $("setTtsVoice").value = settings.ttsVoice;
  fillVoices(); refreshKeyStatus(); $("dlgSettings").showModal();
};
$("dlgSettings").addEventListener("close", async () => {
  settings.seconds = Math.min(180, Math.max(10, Number($("setSeconds").value) || 60));
  settings.rate = Number($("setRate").value);
  settings.voice = $("setVoice").value;
  settings.engine = $("setEngine").value;
  settings.ttsVoice = $("setTtsVoice").value;
  saveSettings();
  const key = $("setKey").value.trim();
  if (key) await fetch("/api/config", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ apiKey: key }) });
});
$("btnClearKey").onclick = async () => {
  await fetch("/api/config", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
  refreshKeyStatus();
};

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

$("btnExport").onclick = () => {
  if (!songs.length) return alert("清單是空的。");
  const lines = [CSV_HEADERS.join(","), ...songs.map((s) => [...FIELDS.map((f) => csvEscape(s[f])), isOn(s) ? "是" : "否"].join(","))];
  const blob = new Blob(["﻿" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" }); // BOM 讓 Excel 正確顯示中文
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `黑膠音樂會歌單_${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
};

$("btnImport").onclick = () => $("fileCsv").click();
$("fileCsv").onchange = async () => {
  const file = $("fileCsv").files[0];
  $("fileCsv").value = "";
  if (!file) return;
  let text = await file.text();
  if (text.includes("�")) text = new TextDecoder("big5").decode(await file.arrayBuffer()); // 舊版 Excel 存的 Big5
  const rows = parseCsv(text);
  if (rows.length < 2) return alert("CSV 沒有資料。");
  const header = rows[0].map((h) => h.trim().toLowerCase().replace(/\s/g, ""));
  const col = {};
  for (const f of FIELDS) col[f] = header.findIndex((h) => HEADER_ALIASES[f].includes(h));
  const playCol = header.findIndex((h) => ["播放", "勾選", "enabled", "play"].includes(h));
  if (col.title < 0 || col.youtube < 0) return alert("CSV 第一列需要有「歌名」和「YouTube連結」欄位。");
  const imported = rows.slice(1).map((r) => {
    const s = { id: newId() };
    for (const f of FIELDS) s[f] = col[f] >= 0 ? (r[col[f]] ?? "").trim() : "";
    if (playCol >= 0) s.enabled = !/^(否|不|0|false|no|n|x)$/i.test((r[playCol] ?? "").trim());
    return s;
  }).filter((s) => s.title && videoId(s.youtube));
  const skipped = rows.length - 1 - imported.length;
  if (!imported.length) return alert("沒有可匯入的歌曲（需有歌名與有效的 YouTube 連結）。");
  const replace = songs.length && confirm(`讀到 ${imported.length} 首歌。\n\n按「確定」取代目前清單，按「取消」加到清單後面。`);
  songs = replace ? imported : songs.concat(imported);
  saveSongs();
  alert(`已匯入 ${imported.length} 首` + (skipped ? `，略過 ${skipped} 列（缺歌名或連結無效）` : "") + "。");
};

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
  $("btnFull").textContent = document.fullscreenElement ? "離開全螢幕" : "全螢幕";
});

// ---------- 客廳裡的棋局（圍棋、象棋，純裝飾） ----------
function drawBoards() {
  const NS = "http://www.w3.org/2000/svg";
  const el = (tag, attrs, parent) => {
    const e = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
    parent.appendChild(e);
    return e;
  };

  // 圍棋：19 路，中盤局面
  const go = $("goSvg");
  go.innerHTML = `<defs>
    <linearGradient id="goWood" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#e2b46a"/><stop offset=".5" stop-color="#d6a258"/><stop offset="1" stop-color="#c08944"/></linearGradient>
    <radialGradient id="stB" cx=".35" cy=".3" r=".7"><stop offset="0" stop-color="#6a6a6a"/><stop offset=".5" stop-color="#1c1c1c"/><stop offset="1" stop-color="#000"/></radialGradient>
    <radialGradient id="stW" cx=".35" cy=".3" r=".75"><stop offset="0" stop-color="#fff"/><stop offset=".7" stop-color="#e8e4da"/><stop offset="1" stop-color="#b8b2a4"/></radialGradient></defs>`;
  el("rect", { width: 200, height: 200, fill: "url(#goWood)" }, go);
  for (let i = 0; i < 19; i++) {
    const v = 10 + i * 10;
    el("line", { x1: 10, y1: v, x2: 190, y2: v, stroke: "#3a2410", "stroke-width": .7 }, go);
    el("line", { x1: v, y1: 10, x2: v, y2: 190, stroke: "#3a2410", "stroke-width": .7 }, go);
  }
  for (const x of [4, 10, 16]) for (const y of [4, 10, 16]) el("circle", { cx: x * 10, cy: y * 10, r: 1.6, fill: "#3a2410" }, go);
  const B = [[4,4],[16,4],[4,16],[10,10],[15,16],[3,10],[17,10],[5,15],[14,3],[6,3],[11,16],[16,12],[9,9],[13,14]];
  const W = [[16,16],[3,15],[4,3],[17,3],[16,7],[3,7],[10,4],[12,15],[17,14],[7,16],[15,9],[9,10],[10,9],[14,15]];
  for (const [x, y] of B) el("circle", { cx: x * 10, cy: y * 10, r: 4.7, fill: "url(#stB)" }, go);
  for (const [x, y] of W) el("circle", { cx: x * 10, cy: y * 10, r: 4.7, fill: "url(#stW)" }, go);

  // 象棋：楚河漢界，中局
  const xq = $("xqSvg");
  xq.innerHTML = `<defs><linearGradient id="xqWood" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ecd3a0"/><stop offset="1" stop-color="#d4b075"/></linearGradient></defs>`;
  el("rect", { width: 100, height: 110, fill: "url(#xqWood)" }, xq);
  const ln = (x1, y1, x2, y2) => el("line", { x1, y1, x2, y2, stroke: "#6b3f1a", "stroke-width": .6 }, xq);
  for (let r = 0; r < 10; r++) ln(10, 10 + r * 10, 90, 10 + r * 10);
  for (let f = 0; f < 9; f++) {
    if (f === 0 || f === 8) ln(10 + f * 10, 10, 10 + f * 10, 100);
    else { ln(10 + f * 10, 10, 10 + f * 10, 50); ln(10 + f * 10, 60, 10 + f * 10, 100); }
  }
  ln(40, 10, 60, 30); ln(60, 10, 40, 30); ln(40, 80, 60, 100); ln(60, 80, 40, 100);
  el("rect", { x: 8.5, y: 8.5, width: 83, height: 93, fill: "none", stroke: "#6b3f1a", "stroke-width": 1 }, xq);
  const river = (txt, x) => { const t = el("text", { x, y: 57.2, "font-size": 6, fill: "#6b3f1a", "text-anchor": "middle", "font-family": "Noto Serif TC, serif", "font-weight": 700 }, xq); t.textContent = txt; };
  river("楚 河", 30); river("漢 界", 70);
  const piece = (ch, f, r, red) => {
    const cx = 10 + f * 10, cy = 10 + r * 10;
    el("circle", { cx, cy: cy + .6, r: 4.5, fill: "#00000040" }, xq);
    el("circle", { cx, cy, r: 4.5, fill: "#f4e2bd", stroke: "#8a5a2b", "stroke-width": .5 }, xq);
    el("circle", { cx, cy, r: 3.6, fill: "none", stroke: red ? "#b3261e" : "#222", "stroke-width": .35 }, xq);
    const t = el("text", { x: cx, y: cy + 1.9, "font-size": 5.2, fill: red ? "#b3261e" : "#1a1a1a", "text-anchor": "middle", "font-family": "Noto Serif TC, serif", "font-weight": 900 }, xq);
    t.textContent = ch;
  };
  const black = [["將",4,0],["士",3,0],["士",4,1],["象",2,0],["象",8,2],["車",0,0],["車",7,3],["馬",2,2],["馬",6,2],["砲",1,4],["砲",7,5],
                 ["卒",0,3],["卒",2,4],["卒",4,3],["卒",6,3],["卒",8,3]];
  const red = [["帥",4,9],["仕",3,9],["仕",5,9],["相",2,9],["相",6,9],["俥",0,7],["俥",8,9],["傌",2,7],["傌",6,7],["炮",1,7],["炮",4,7],
               ["兵",0,6],["兵",2,6],["兵",4,5],["兵",6,6],["兵",8,6]];
  for (const [c, f, r] of black) piece(c, f, r, false);
  for (const [c, f, r] of red) piece(c, f, r, true);
}

// ---------- 啟動 ----------
drawBoards();
setPhase("idle");
renderList();

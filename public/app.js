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
let settings = Object.assign({ seconds: 60, rate: 1, voice: "", engine: "gemini", ttsVoice: "Kore", loop: "none", intro: true, speak: true, video: false, disco: false, bright: 100 },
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
  // 順便問要不要存進歌單資料夾（直接覆寫，不再另外確認）
  if (confirm(`已${editing ? "更新" : "新增"}「${data.title}」。\n\n要同時存進歌單資料夾的「${CSV_NAME}」嗎？`)) saveToFolder();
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
  onStatus?.("準備自然語音中…（第一次約需 10～60 秒）");
  const TTS_WAIT = 90;
  Promise.race([fetchTts(text), new Promise((_, no) => setTimeout(() => no(new Error(`自然語音超過 ${TTS_WAIT} 秒還沒好（會在背景繼續準備，下次就快了）`)), TTS_WAIT * 1000))]).then((url) => {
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
    if (sec >= 3) $("loadNote").textContent = `${note}已等 ${Math.floor(sec)} 秒`;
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
  player = new YT.Player("player", {
    playerVars: { rel: 0, modestbranding: 1, playsinline: 1 },
    events: {
      onReady: () => { playerReady = true; if (pendingVideo) { player.loadVideoById(pendingVideo); pendingVideo = null; } },
      onStateChange: (e) => {
        if (e.data === YT.PlayerState.PLAYING || e.data === YT.PlayerState.PAUSED || e.data === YT.PlayerState.ENDED) hideLoading();
        if (e.data === YT.PlayerState.PLAYING) setPhase("playing");
        else if (e.data === YT.PlayerState.PAUSED && phase === "playing") setPhase("paused");
        else if (e.data === YT.PlayerState.ENDED && phase !== "idle") onSongEnd();
      },
      onError: (e) => {
        const msg = { 2: "連結無效", 5: "播放器錯誤", 100: "影片不存在或已下架", 101: "影片不允許嵌入播放", 150: "影片不允許嵌入播放", 153: "請用 start.bat 開啟（不要直接開 html 檔）" }[e.data] || "無法播放";
        hideLoading(true);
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
  $("btnPlay").classList.remove("nudge");
  const label = { idle: "尚未播放", intro: "🎙 歌曲簡介", introPaused: "⏸ 簡介暫停", playing: "♪ 播放中", paused: "⏸ 暫停" }[p];
  $("phase").textContent = label;
  $("btnPlay").textContent = p === "playing" || p === "intro" ? "⏸" : "▶";
  $("stage").classList.toggle("playing", p === "playing");
  $("stage").classList.toggle("in-intro", p === "intro");
  $("btnSkip").disabled = !(p === "intro" || p === "introPaused");
  if (p === "idle") hideLoading(true);
}

function stopIntro() {
  clearInterval(introTimer); introTimer = null;
  clearTimeout(introEndTimer); introEndTimer = null;
  stopNarration();
  hideLoading(true);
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
      onStatus: (m) => {
        if (m.startsWith("⚠")) { note = m + "。"; hideLoading(true); } else showLoading(30, "正在產生語音（第一次較久）…");
        setIntroStatus(m);
      },
      onProgress: (remain, frac) => (hideLoading(), setIntroStatus(`${note}朗讀中，約 ${Math.max(1, Math.ceil(remain))} 秒後開始播放`, 1 - frac)),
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
  showLoading(4, "正在載入影片…");
  if (playerReady) player.loadVideoById(vid); else pendingVideo = vid;
  prefetchNext();
  watchAutoplay(vid);
}

// 簡介念完後是程式自動開始播歌，瀏覽器有時會擋下（畫面寫播放中，影片卻沒動）。
// 6 秒後檢查一次：沒在播就明確提示，按 ▶ 即可開始（按鍵是使用者操作，瀏覽器會放行）
let autoplayTimer = null, slowVideoTimer = null;
function watchAutoplay(vid) {
  clearTimeout(autoplayTimer);
  autoplayTimer = setTimeout(() => {
    if (phase !== "playing" || !playerReady) return;
    const st = player.getPlayerState?.();
    if (st === YT.PlayerState.PLAYING || st === YT.PlayerState.BUFFERING) return;
    hideLoading(true);
    if (player.getVideoData?.().video_id !== vid) player.cueVideoById(vid);
    setPhase("paused");
    $("phase").textContent = "⏸ 瀏覽器擋下自動播放，請按 ▶ 開始";
    $("btnPlay").classList.add("nudge");
  }, 6000);
  // 一直在緩衝（網路慢）：20 秒後收起載入條，請使用者按 ▶ 再試
  clearTimeout(slowVideoTimer);
  slowVideoTimer = setTimeout(() => {
    if (phase !== "playing" || !playerReady || player.getPlayerState?.() === YT.PlayerState.PLAYING || $("loading").hidden) return;
    hideLoading(true);
    player.pauseVideo?.();
    setPhase("paused");
    $("phase").textContent = "⏸ 影片載入太久，請按 ▶ 再試";
    $("btnPlay").classList.add("nudge");
  }, 20000);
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
  else if (phase === "paused") { player.unMute?.(); player.playVideo(); }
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
  let rot = 0, last = 0, raf = 0;
  function draw() {
    const size = Math.round(cv.clientWidth * devicePixelRatio);
    if (!size) return;
    if (cv.width !== size) cv.width = cv.height = size;
    const R = size / 2, c = R;
    ctx.clearRect(0, 0, size, size);
    ctx.fillStyle = "#1c1d22";                       // 鏡片之間的縫
    ctx.beginPath(); ctx.arc(c, c, R, 0, Math.PI * 2); ctx.fill();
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
        let v = 70 + rand(i, j) * 150 + spec * 400;
        v *= 0.45 + 0.55 * Math.pow(nz, 0.6);
        v = Math.min(255, v);
        // 右側邊緣帶一點青藍反光
        const tint = Math.max(0, nx - 0.55) * 1.6;
        const r = v * (1 - tint * 0.5), g = Math.min(255, v * (1 + tint * 0.15)), b = Math.min(255, v * (1 + tint * 0.4));
        ctx.fillStyle = `rgb(${r | 0},${g | 0},${b | 0})`;
        ctx.beginPath(); ctx.moveTo(...pts[0]); for (const p of pts.slice(1)) ctx.lineTo(...p); ctx.closePath(); ctx.fill();
      }
    }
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
    $("appVersion").textContent = d.version ? `黑膠音樂會 v${d.version}` : "";
    $("keyStatus").textContent = d.hasKey ? "✔ 已設定 API 金鑰，可使用 AI 產生簡介。" : "尚未設定金鑰：AI 產生簡介無法使用，但可手動填寫簡介。";
  } catch { $("keyStatus").textContent = "（未連到本機伺服器，請用 start.bat 開啟）"; }
}
$("btnSettings").onclick = () => {
  $("setSeconds").value = settings.seconds; $("setRate").value = settings.rate; $("setKey").value = "";
  $("setEngine").value = settings.engine; $("setTtsVoice").value = settings.ttsVoice;
  fillVoices(); refreshKeyStatus(); $("dlgSettings").showModal();
  fetch("/api/config").then((r) => r.json()).then((d) => { $("setCsvFolder").value = $("setCsvFolder").dataset.was = d.csvFolder || ""; }).catch(() => {});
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
  const folder = $("setCsvFolder").value.trim();
  if (folder !== ($("setCsvFolder").dataset.was ?? folder)) {
    const d = await postJson("/api/csv-folder", { folder }).catch(() => null);
    if (d && !d.exists) alert(`歌單資料夾設定為：\n${d.csvFolder}\n\n但目前找不到這個資料夾，請確認路徑（或雲端硬碟是否已啟動）。`);
  }
});
const postJson = (url, body) => fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).then((r) => r.json());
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

const buildCsv = () => [CSV_HEADERS.join(","), ...songs.map((s) => [...FIELDS.map((f) => csvEscape(s[f])), isOn(s) ? "是" : "否"].join(","))].join("\r\n");
const CSV_NAME = "黑膠音樂會歌單.csv";

$("btnExport").onclick = () => {
  if (!songs.length) return alert("清單是空的。");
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

// 解碼（UTF-8，不行就當舊版 Excel 的 Big5）後匯入
function importCsv(buf) {
  let text = new TextDecoder("utf-8").decode(buf);
  if (text.includes("\uFFFD")) text = new TextDecoder("big5").decode(buf);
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
  return true;
}

// ---------- 歌單資料夾（例如 Google 雲端硬碟） ----------
// 固定讀寫資料夾裡的「黑膠音樂會歌單.csv」，不用選檔、不改檔名
$("btnFolderLoad").onclick = async () => {
  let r;
  try { r = await fetch("/api/csv/file?name=" + encodeURIComponent(CSV_NAME)); } catch { return alert("未連到本機伺服器，請用 start.bat 開啟。"); }
  if (!r.ok) return alert(`讀不到「${CSV_NAME}」：${(await r.json().catch(() => ({}))).error || "讀取失敗"}\n\n可到「設定」確認歌單資料夾。`);
  importCsv(await r.arrayBuffer());
};

$("btnFolderSave").onclick = () => {
  if (!songs.length) return alert("清單是空的。");
  saveToFolder();
};

// 把整份歌單直接覆寫進資料夾的歌單檔
async function saveToFolder() {
  const d = await postJson("/api/csv/file?name=" + encodeURIComponent(CSV_NAME), { text: buildCsv() })
    .catch(() => ({ error: "未連到本機伺服器" }));
  if (d.error) { alert(`存檔失敗：${d.error}\n\n可到「設定」確認歌單資料夾。`); return false; }
  toast(`已存進「${CSV_NAME}」`);
  return true;
}

// 右下角短暫提示，不擋操作
function toast(msg) {
  const t = Object.assign(document.createElement("div"), { className: "toast", textContent: msg });
  document.body.append(t);
  setTimeout(() => t.remove(), 2600);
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
  $("btnFull").textContent = document.fullscreenElement ? "離開全螢幕" : "全螢幕";
});

// ---------- 今晚曲目收放 ----------
function applyListCollapsed() {
  const c = !!settings.listCollapsed;
  document.querySelector("main").classList.toggle("collapsed", c);
  $("btnList").innerHTML = c ? "&lt;" : "&gt;";
  $("btnList").title = c ? "展開今晚曲目" : "收起今晚曲目";
  $("btnList").setAttribute("aria-expanded", !c);
}
$("btnList").onclick = () => { settings.listCollapsed = !settings.listCollapsed; saveSettings(); applyListCollapsed(); };
applyListCollapsed();

// ---------- 播放列收放 ----------
function applyBarCollapsed() {
  const c = !!settings.barCollapsed;
  $("stage").classList.toggle("bar-collapsed", c);
  $("btnBar").textContent = c ? "▴" : "▾";
  $("btnBar").title = c ? "展開播放列" : "收起播放列";
  $("btnBar").setAttribute("aria-expanded", !c);
}
$("btnBar").onclick = () => { settings.barCollapsed = !settings.barCollapsed; saveSettings(); applyBarCollapsed(); };
applyBarCollapsed();

// ---------- 啟動 ----------
setPhase("idle");
renderList();

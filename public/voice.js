// 黑膠音樂會 — 音控
// 瀏覽器的語音辨識（Web Speech API，Chrome／Edge 才有，要網路）。做法參考 satellite-tracker 的 voice.js：
// 說名稱加「開／關」，一句可以講好幾個；能按按鈕的就直接按按鈕，不另外寫一套邏輯。
// 和 satellite-tracker 不同的是這裡邊放歌邊聽，歌詞和簡介朗讀也會被麥克風聽到，所以多了 accept() 的過濾。
"use strict";

(() => {
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;

// ---------- 文字整理 ----------
// 比對前兩邊都轉成簡體（foldHan，在 t2s.js）：辨識結果是繁是簡、介面是繁中還是簡中都一樣
const CJK = "\\u3400-\\u9fff";
// 小寫、標點當空白；中文旁邊的空白拿掉，英文字之間留一個（才分得出 on 和 moon）。plain() 保留原本的繁簡，字數和 norm() 一樣
const plain = (t) => String(t ?? "").toLowerCase()
  .replace(/['’]/g, "").replace(/\.(?!\d)|[^\w.%\u3400-\u9fff\u3040-\u30ff\uac00-\ud7af]/g, " ").replace(/\s+/g, " ")
  .replace(new RegExp(`(?<=[${CJK}]) | (?=[${CJK}])`, "g"), "").trim();
const norm = (t) => foldHan(plain(t));
const solid = (t) => norm(t).replace(/ /g, "");
const shown = (t) => (settings.uiLang === "zh-CN" ? foldHan(t) : t);
const RX = (src, flags = "") => new RegExp(foldHan(src), flags);   // 規則照樣用繁體寫，比對時用簡體

const NUM = "(\\d+|[零一二兩三四五六七八九十百]+)";
const DIGIT = { 零: 0, 一: 1, 二: 2, 兩: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
function toNum(t) {
  if (/^\d+$/.test(t)) return Number(t);
  if (!/[十百]/.test(t)) return Number([...t].map((c) => DIGIT[c]).join(""));
  let v = 0, d = null, unit = 1;
  for (const c of t) {
    if (c === "百" || c === "十") { unit = c === "百" ? 100 : 10; v += (d ?? 1) * unit; d = null; }
    else { d = DIGIT[c]; if (!d) { unit = 1; d = null; } }
  }
  return v + (d ?? 0) * (unit === 100 ? 10 : 1);   // 一百五 = 150、一百零五 = 105
}

// ---------- 找歌 ----------
const bigrams = (t) => Array.from({ length: Math.max(0, t.length - 1) }, (_, i) => t.slice(i, i + 2));
function similar(a, b) {
  const x = bigrams(a), y = bigrams(b);
  if (!x.length || !y.length) return 0;
  const left = [...y];
  let hit = 0;
  for (const g of x) { const i = left.indexOf(g); if (i >= 0) { left.splice(i, 1); hit++; } }
  return (2 * hit) / (x.length + y.length);
}
// 回傳 { s, score }：1 歌名一樣、0.8 起 歌名互相包含、0.75 歌手、以下是聽錯一兩個字的相似歌名
function findSong(text) {
  const q = solid(text).replace(RX("(?:這首歌?|的歌曲?|歌曲)$"), "");
  if (!q) return null;
  let best = null;
  const singers = [];
  for (const s of songs) {
    const full = solid(s.title), t = solid(s.title.replace(/[（(].*$/, "")) || full, who = solid(s.singer);
    let score = 0;
    if (q === t || q === full) score = 1;
    else if (t.length >= 2 && q.length >= 2 && (q.includes(t) || t.includes(q))) score = 0.8 + 0.1 * Math.min(q.length, t.length) / Math.max(q.length, t.length);
    else { const d = similar(q, t); if (d >= 0.5) score = 0.7 * d; }
    if (who.length >= 2 && q.includes(who)) { if (score) score += 0.05; else singers.push(s); }
    if (score && inPool(s)) score += 0.01;   // 同名時先挑目前篩選裡的
    if (score > (best?.score ?? 0)) best = { s, score };
  }
  if (singers.length && (best?.score ?? 0) < 0.75) {   // 「播放鄧麗君」：從這位歌手的歌裡挑一首，不要又是正在播的
    const pool = singers.filter((s) => s.id !== currentId);
    const from = pool.length ? pool : singers;
    return { s: from[Math.floor(Math.random() * from.length)], score: 0.75 };
  }
  return best;
}

// ---------- 動作 ----------
const press = (id) => { const b = $(id); if (!b || b.disabled || b.hidden || getComputedStyle(b).display === "none") return false; b.click(); return true; };
// 下拉選單：換值並觸發 change，和用滑鼠選一樣
function choose(id, value) {
  const sel = $(id);
  if (![...sel.options].some((o) => o.value === value)) return false;
  sel.value = value;
  sel.dispatchEvent(new Event("change"));
  return true;
}
// 回傳 { on } 讓提示顯示執行後是開還是關
const want = (act, cur) => (act === "toggle" ? !cur : act === "on");
const check = (id) => (act) => { const on = want(act, $(id).checked); if (on !== $(id).checked) $(id).click(); return { on }; };
const expand = (id) => (act) => { const cur = $(id).getAttribute("aria-expanded") === "true", on = want(act, cur); if (on !== cur) $(id).click(); return { on }; };
const loop = (mode) => (act) => choose("loopMode", act === "off" ? "none" : mode) && { on: act !== "off" };
// 設定視窗裡的項目：視窗開著就一起改欄位（關閉時會存欄位的值），沒開就直接存
function setOption(id, key, value) { settings[key] = value; $(id).value = value; saveSettings(); return true; }

const setBright = (v) => { $("optBright").value = Math.min(100, Math.max(30, v)); $("optBright").oninput(); saveSettings(); return { text: `${tr("bright")} ${settings.bright}%` }; };
function setVol(v) {
  muted = false;
  settings.volume = Math.min(100, Math.max(0, Math.round(v)));
  saveSettings(); applyVolume();
  return { text: `🔊 ${settings.volume}%` };
}
const curVol = () => (playerReady && !muted ? player.getVolume?.() ?? 100 : settings.volume ?? 100);
const inSong = () => playerReady && !preload && (phase === "playing" || phase === "paused");
function seek(sec) {
  if (!inSong()) return false;
  const end = player.getDuration() || Infinity;
  player.seekTo(Math.min(end - 1, Math.max(0, player.getCurrentTime() + sec)), true);
  return { text: `${sec > 0 ? "⏩" : "⏪"} ${Math.abs(sec)}s` };
}
const openDlg = () => [...document.querySelectorAll("dialog[open]")].pop();
const dlgOpen = () => document.querySelector("#dlgAsk[open]") || openDlg();
function dialogButton(ok) {
  const d = dlgOpen();
  if (!d) return !ok && catOpen() && (closeCats(), true);
  if (d.id === "dlgAsk" && ok && strict) return { err: tr("vNeedExact", { t: nameOf(BY_ID[EXACT[strict]]) }) };
  if (ok && d.querySelector(".primary").hidden) return false;
  const b = ok ? d.querySelector(".primary") : d.querySelector('button[value="cancel"]:not([hidden])') || d.querySelector(".primary");
  b.click();
  return true;
}
// 會蓋掉或刪掉資料的指令先問，可以說「確定」「取消」；15 秒沒回答就取消（聽錯一句不會出事）
async function askFirst(promise) {
  const timer = setTimeout(() => { if ($("dlgAsk").open) $("dlgAsk").close(); }, 15000);
  const ok = await promise;
  clearTimeout(timer);
  return ok;
}
const confirmThen = (msg, fn) => { askFirst(ask(msg)).then((ok) => ok && fn()); return true; };
const save = (id, file) => () => {
  if ($(id).hidden) return false;
  if (!songs.length) return press(id);
  return confirmThen(tr("vAskSave", { f: file() }), () => $(id).click());
};
const songAct = (op) => (_, s = current()) => { if (!s || !canOp(op)) return false; const p = songOp(op, s); if (op === "del") askFirst(p); return { text: s.title }; };
function pick(act, s = current()) {
  if (!s) return false;
  s.enabled = want(act, isOn(s));
  saveSongs();
  return { on: s.enabled, text: s.title };
}
const rate1 = (v) => () => { const s = current(); if (!s) return false; rateSong(s, v); return { text: s.title }; };   // 幫正在播的歌評喜好度
function scrollList(dir) {
  const d = dlgOpen(), box = d || $("songList");
  const el = [box, ...box.querySelectorAll("*")].find((x) => x.scrollHeight > x.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(x).overflowY))
    || box.closest(".list") || box;
  // dir 是 ±1（捲一頁的七成）或 ±Infinity（捲到最上／最下）
  if (Number.isFinite(dir)) el.scrollBy({ top: dir * el.clientHeight * 0.7, behavior: "smooth" });
  else el.scrollTo({ top: dir < 0 ? 0 : el.scrollHeight, behavior: "smooth" });
  return true;
}
// 瀏覽器規定要真的點一下才能做的事（選檔案、全螢幕）：等下一次點畫面
let armed = null;
function onNextClick(fn) {
  if (armed) removeEventListener("click", armed, true);
  armed = (e) => { removeEventListener("click", armed, true); armed = null; e.preventDefault(); e.stopPropagation(); hideToast(); fn(); };
  addEventListener("click", armed, true);
  say(tr("vNeedClick"), "err", 8000);
}
const isFull = () => !!document.fullscreenElement || (Math.abs(innerHeight - screen.height) <= 2 && Math.abs(innerWidth - screen.width) <= 2);
function fullscreen(act) {
  const on = want(act, isFull());
  if (on === isFull()) return { on };
  if (!on && document.fullscreenElement) { document.exitFullscreen(); return { on }; }
  if (!document.hasFocus()) return { err: tr("vNotFront") };
  if (PUBLIC_SITE) { onNextClick(() => document.documentElement.requestFullscreen().catch(() => {})); return { quiet: true }; }   // 網站沒有本機伺服器可以代按 F11
  fetch("/api/f11", { method: "POST", headers: { "X-Vinyl": "1" } }).then((r) => r.ok, () => false)
    .then((ok) => { if (!ok && on) onNextClick(() => document.documentElement.requestFullscreen().catch(() => {})); });
  return { on };
}
function play() {
  if (phase === "playing" || phase === "intro") return true;
  if (phase === "idle" && !currentId && !firstOn()) return false;
  return press("btnPlay");
}
function nextVoice() {
  const i = TTS_VOICES.findIndex(([v]) => v === settings.ttsVoice), v = TTS_VOICES[(i + 1) % TTS_VOICES.length][0];
  setOption("setTtsVoice", "ttsVoice", v);
  return { text: v };
}
function nextBrowserVoice() {
  const sel = $("setVoice");
  if (sel.options.length < 2) return false;
  const v = sel.options[(Math.max(0, sel.selectedIndex) + 1) % sel.options.length];
  setOption("setVoice", "voice", v.value);
  return { text: v.text };
}
const rate = (d) => () => { const v = Math.min(1.4, Math.max(0.6, Math.round((settings.rate + d) * 100) / 100)); setOption("setRate", "rate", v); return { text: `×${v}` }; };
$("btnSettings").addEventListener("click", () => cloud.show());
for (const id of ["setUiLang", "uiLangQuick"]) $(id).addEventListener("change", () => cloud.show());
const uiLang = (v) => () => { const r = choose("uiLangQuick", v); $("setUiLang").value = v; restart(); return r; };

// ---------- 類別清單 ----------
// 瀏覽器不准只用聲音打開原生下拉選單，所以另外做一個浮出來的清單；唸名稱或編號就切換，30 秒沒選自動收起
const catMenu = $("catMenu");
let catTimer = 0, catIds = [];   // catIds：畫面上每個編號對應的類別
const catOpen = () => catMenu.matches(":popover-open");
function closeCats() { clearTimeout(catTimer); if (catOpen()) catMenu.hidePopover(); }
function showCats(act) {
  if (act === "off") { closeCats(); return { on: false }; }
  if ($("sheetBar").hidden || settings.source !== "sheet") return false;
  catIds = [];
  $("catMenuList").replaceChildren(...[...$("sheetTab").options].map((o, i) => {
    catIds.push(o.value);
    const b = Object.assign(document.createElement("button"), { type: "button", className: o.selected ? "on" : "", onclick: () => choose("sheetTab", o.value) });
    b.append(Object.assign(document.createElement("b"), { textContent: i + 1 }), o.text);
    return b;
  }));
  if (!catOpen()) catMenu.showPopover();
  clearTimeout(catTimer);
  catTimer = setTimeout(closeCats, 30000);
  return { on: true };
}
$("sheetTab").addEventListener("change", closeCats);
document.addEventListener("pointerdown", (e) => { if (catOpen() && !catMenu.contains(e.target)) closeCats(); });
// 清單開著時 Esc 只收清單，不連影片放大、隱藏文字一起關
window.addEventListener("keydown", (e) => { if (e.key === "Escape" && catOpen()) { e.stopImmediatePropagation(); closeCats(); } }, true);

// ---------- 指令表 ----------
// id、群組、中文說法、英文說法（第一個是顯示用的名稱）、執行函式。
// sw：開關，可以接「開／關」（run 收到 "on"／"off"／"toggle"）；def 是沒說開關時的預設（例如「隱藏文字」就是開）
// filter：改變播放範圍的，前面說「播放」就從新範圍的第一首開始播（「播放民歌」）
const C = (id, g, zh, en, run, o = {}) => ({ id, g, zh, en, run, ...o });
const SW = { sw: true };
// 公開網站沒有本機伺服器，這些功能不能用，指令一覽也不列
const LOCAL_ONLY = new Set(["up", "down", "del", "sheet-save", "folder-load", "folder-save", "import", "key-clear", "shutdown", "shutdown-ok", "shutdown-no", "quit", "quit-ok"]);
const COMMANDS = [
  C("play", "vgPlay", ["播放", "開始播放", "繼續", "繼續播放", "開始", "放音樂"], ["play", "resume", "continue", "start", "play music"], play, { verb: true }),
  C("pause", "vgPlay", ["暫停", "暫停播放", "停止", "停止播放", "音樂停"], ["pause", "stop", "stop playing", "stop the music"], () => (phase === "playing" || phase === "intro" ? press("btnPlay") : true)),
  C("next", "vgPlay", ["下一首", "下一曲", "下一首歌", "換一首", "換歌", "跳過這首", "下1首"], ["next", "next song", "next track", "skip song"], () => press("btnNext")),
  C("prev", "vgPlay", ["上一首", "上一曲", "上一首歌", "前一首", "上1首"], ["previous", "previous song", "previous track", "last song"], () => press("btnPrev")),
  C("skip", "vgPlay", ["跳過簡介", "跳過介紹", "略過簡介", "略過介紹", "直接播放", "直接播歌"], ["skip intro", "skip the intro", "skip introduction"], () => press("btnSkip")),
  C("restart", "vgPlay", ["從頭播放", "從頭播", "重頭播放", "從頭開始", "重新播放", "重播"], ["restart", "from the beginning", "play again", "start over"], () => { if (!inSong()) return false; player.seekTo(0, true); player.playVideo(); hourglass.fresh = true; return true; }),
  C("vol+", "vgPlay", ["大聲一點", "大聲", "大聲點", "音量大一點", "音量調高", "調高音量", "音量增加"], ["louder", "volume up", "turn it up"], () => setVol(curVol() + 15)),
  C("vol-", "vgPlay", ["小聲一點", "小聲", "小聲點", "音量小一點", "音量調低", "調低音量", "音量減少"], ["quieter", "volume down", "softer", "turn it down"], () => setVol(curVol() - 15)),
  C("volmax", "vgPlay", ["音量最大", "最大聲"], ["volume max", "full volume", "maximum volume"], () => setVol(100)),
  C("mute", "vgPlay", ["靜音"], ["mute"], (act) => { muted = want(act, muted); applyVolume(); return { on: muted }; }, { sw: true, def: "on" }),
  C("unmute", "vgPlay", ["恢復聲音", "解除靜音"], ["unmute"], () => { muted = false; applyVolume(); return true; }),
  C("loop-none", "vgPlay", ["不循環", "不要循環"], ["no repeat", "repeat none"], () => choose("loopMode", "none")),
  C("loop-one", "vgPlay", ["單曲循環", "單曲重複", "重複這首", "循環這首"], ["repeat one", "repeat this song"], loop("one"), { sw: true, def: "on" }),
  C("loop-all", "vgPlay", ["清單循環", "循環播放", "全部循環", "列表循環", "循環"], ["repeat all", "repeat"], loop("all"), { sw: true, def: "on" }),
  C("loop-shuffle", "vgPlay", ["隨機播放", "隨機", "打亂順序"], ["shuffle", "random"], loop("shuffle"), { sw: true, def: "on" }),

  C("cat-all", "vgSong", ["全部類別", "所有類別", "全部歌曲", "所有歌曲"], ["all categories", "all songs"], () => !$("sheetBar").hidden && choose("sheetTab", "all"), { filter: true }),
  C("cat-menu", "vgSong", ["類別選單", "類別", "類別清單", "下拉選單", "選類別", "選擇類別", "有哪些類別", "有什麼類別", "分類選單", "分類"], ["category list", "categories", "category", "category menu"], showCats, { sw: true, def: "on" }),
  C("fav-h", "vgSong", ["只播H", "最喜歡的", "最喜歡的歌", "喜好度高", "只播最喜歡的"], ["favorites", "my favorites", "favorite songs"], () => choose("favFilter", "H"), { filter: true }),
  C("fav-m", "vgSong", ["M以上", "喜好度中以上", "喜好度中"], ["medium and up"], () => choose("favFilter", "M"), { filter: true }),
  C("fav-l", "vgSong", ["L以上", "喜好度低以上", "喜好度低"], ["low and up"], () => choose("favFilter", "L"), { filter: true }),
  C("fav-all", "vgSong", ["喜好度全部", "全部喜好度", "不限喜好度"], ["any rating", "all ratings"], () => choose("favFilter", ""), { filter: true }),
  C("rate-h", "vgSong", ["這首喜好度高", "這首歌喜好度高", "這首評高", "這首評H"], ["rate this song high", "rate high"], rate1("H")),
  C("rate-m", "vgSong", ["這首喜好度中", "這首歌喜好度中", "這首評中", "這首評M"], ["rate this song medium", "rate medium"], rate1("M")),
  C("rate-l", "vgSong", ["這首喜好度低", "這首歌喜好度低", "這首評低", "這首評L"], ["rate this song low", "rate low"], rate1("L")),
  C("rate-none", "vgSong", ["取消這首喜好度", "取消這首的喜好度", "清除這首喜好度"], ["clear rating", "clear this rating"], rate1("")),
  C("lang-all", "vgSong", ["全部語言", "所有語言", "不限語言"], ["all languages", "any language"], () => choose("langFilter", ""), { filter: true }),
  C("lang-zh", "vgSong", ["中文歌", "中文歌曲", "國語歌", "只播中文歌"], ["chinese songs"], () => choose("langFilter", "zh"), { filter: true }),
  C("lang-en", "vgSong", ["英文歌", "英文歌曲", "英語歌", "只播英文歌"], ["english songs"], () => choose("langFilter", "en"), { filter: true }),
  C("lang-ja", "vgSong", ["日文歌", "日文歌曲", "日語歌", "只播日文歌"], ["japanese songs"], () => choose("langFilter", "ja"), { filter: true }),
  C("lang-ko", "vgSong", ["韓文歌", "韓文歌曲", "韓語歌", "只播韓文歌"], ["korean songs"], () => choose("langFilter", "ko"), { filter: true }),
  C("lang-nan", "vgSong", ["台語歌", "台語歌曲", "臺語歌", "閩南語歌", "只播台語歌"], ["taiwanese songs"], () => choose("langFilter", "nan"), { filter: true }),
  C("lang-other", "vgSong", ["其他語言", "其他語言的歌"], ["other languages"], () => choose("langFilter", "other"), { filter: true }),
  C("lang-none", "vgSong", ["未分類", "未分類的歌"], ["unsorted", "unsorted songs"], () => choose("langFilter", "none"), { filter: true }),
  C("search-clear", "vgSong", ["清除搜尋", "取消搜尋", "清空搜尋"], ["clear search", "clear the search"], () => setSearch("")),
  C("all", "vgSong", ["全選"], ["select all"], check("checkAll"), { sw: true, def: "on" }),
  C("all-none", "vgSong", ["全不選", "全部不選"], ["select none"], () => !!check("checkAll")("off")),
  C("pick", "vgSong", ["勾選這首", "勾選這首歌", "勾選"], ["check this song", "include this song"], pick, { sw: true, def: "on", song: true }),
  C("unpick", "vgSong", ["取消勾選", "取消勾選這首", "不要播這首", "這首不要播"], ["uncheck this song", "uncheck", "exclude this song"], (_, s) => pick("off", s), { song: true }),
  C("up", "vgSong", ["這首上移", "上移"], ["move up", "move song up"], songAct("up")),
  C("down", "vgSong", ["這首下移", "下移"], ["move down", "move song down"], songAct("down")),
  C("edit", "vgSong", ["編輯這首", "編輯這首歌", "編輯歌曲", "編輯"], ["edit this song", "edit song", "edit"], songAct("edit"), { song: true }),
  C("del", "vgSong", ["刪除這首", "刪除這首歌", "刪除歌曲", "刪除"], ["delete this song", "delete song", "delete"], songAct("del"), { song: true }),
  C("add", "vgSong", ["新增歌曲", "新增歌", "加一首歌"], ["add song", "add a song"], () => press("btnAdd")),
  C("scroll-", "vgSong", ["往上捲", "向上捲", "上捲", "往上捲動", "向上捲動", "往上滾", "清單上捲"], ["scroll up"], () => scrollList(-1)),
  C("scroll+", "vgSong", ["往下捲", "向下捲", "下捲", "往下捲動", "向下捲動", "往下滾", "清單下捲"], ["scroll down"], () => scrollList(1)),
  C("scroll-top", "vgSong", ["滾輪最上", "滾到最上", "滾到最上面", "捲到最上", "捲到最上面", "滾動最上", "滾輪到最上", "滾輪最上面", "滾輪到最上面", "最上面", "回到最上面", "回到頂端"], ["scroll to top", "scroll to the top", "scroll top", "go to top"], () => scrollList(-Infinity)),
  C("scroll-end", "vgSong", ["滾輪最下", "滾到最下", "滾到最下面", "捲到最下", "捲到最下面", "滾動最下", "滾輪到最下", "滾輪最下面", "滾輪到最下面", "最下面", "滾到底", "捲到底", "捲到底部"], ["scroll to bottom", "scroll to the bottom", "scroll bottom", "go to bottom"], () => scrollList(Infinity)),

  C("intro", "vgView", ["播放前簡介", "簡介", "歌曲簡介", "歌曲介紹", "介紹"], ["intro first", "intro", "song intro", "introduction"], check("optIntro"), SW),
  C("speak", "vgView", ["語音朗讀", "朗讀"], ["read aloud", "narration", "reading"], check("optSpeak"), SW),
  C("video", "vgView", ["影片", "顯示影片", "視頻"], ["video", "show video"], check("optVideo"), SW),
  C("video-big", "vgView", ["影片放大", "放大影片", "影片全螢幕", "全螢幕影片", "影片滿版", "影片最大", "視頻放大"], ["video full screen", "full screen video", "enlarge video", "enlarge the video", "big video", "video fullscreen", "fullscreen video"], (act) => { if (phase === "idle") return false; const on = want(act, videoBig); setVideoBig(on); return { on }; }, { sw: true, def: "on" }),
  C("video-small", "vgView", ["影片縮小", "縮小影片", "離開影片全螢幕", "退出影片全螢幕", "影片還原", "視頻縮小"], ["exit video", "shrink video", "shrink the video", "small video", "exit video full screen", "exit full screen video"], () => { setVideoBig(false); return true; }),
  C("disco", "vgView", ["燈球", "舞廳燈球", "舞廳燈", "登球", "燈求", "迪斯可"], ["disco ball", "disco", "disco light"], check("optDisco"), SW),
  C("scene", "vgView", ["隱藏文字", "只看場景", "只看客廳"], ["hide text", "scene only", "room only"], check("optScene"), { sw: true, def: "on" }),
  C("text", "vgView", ["文字", "恢復文字", "所有文字"], ["text", "all text"], (act) => { const on = act === "toggle" ? settings.scene : act === "on"; check("optScene")(on ? "off" : "on"); return { on }; }, SW),
  C("bright+", "vgView", ["亮一點", "調亮", "變亮", "亮度調高", "亮度增加"], ["brighter", "brightness up"], () => setBright(settings.bright + 15)),
  C("bright-", "vgView", ["暗一點", "調暗", "變暗", "亮度調低", "亮度減少"], ["darker", "dimmer", "dim", "brightness down"], () => setBright(settings.bright - 15)),
  C("brightmax", "vgView", ["最亮", "亮度最高", "亮度最亮", "亮度最大"], ["full brightness", "brightest"], () => setBright(100)),
  C("brightmin", "vgView", ["最暗", "亮度最低", "亮度最暗", "亮度最小"], ["darkest", "minimum brightness"], () => setBright(30)),
  C("list", "vgView", ["今晚曲目", "曲目", "清單", "歌單", "曲目清單"], ["song list", "list", "playlist"], expand("btnList"), SW),
  C("bar", "vgView", ["播放列", "控制列", "播放欄"], ["controls", "control bar", "player bar"], expand("btnBar"), SW),
  C("menu", "vgView", ["選單", "齒輪", "齒輪選單"], ["menu", "gear"], (act) => { const on = want(act, !menuPop.hidden); toggleMenu(on); return { on }; }, SW),
  C("full", "vgView", ["全螢幕", "全屏", "全屏幕", "滿版", "全畫面", "f11"], ["full screen", "fullscreen"], fullscreen, SW),
  // 重新整理網頁（同 F5）；編輯到一半不做，免得打的字不見。等一下再做，提示才看得到
  C("refresh", "vgView", ["重新整理", "F5", "reset", "refresh", "重整", "重新整理網頁", "刷新", "重設", "重置", "F五", "按F5"], ["refresh", "reset", "f5", "f 5", "f five", "refresh the page"], () => { if ($("dlgSong").open || $("dlgSyn").open) return false; setTimeout(() => location.reload(), 700); return true; }),
  C("exitfull", "vgView", ["離開全螢幕", "退出全螢幕", "結束全螢幕"], ["exit full screen", "leave full screen"], () => fullscreen("off")),

  C("reload", "vgFile", ["重新載入", "重新加載", "重新載入試算表", "更新試算表", "更新歌單"], ["reload", "reload the sheet"], () => { if ($("sheetBar").hidden || $("btnSheetReload").disabled) return false; if (dirtySheets().length) askFirst($("btnSheetReload").onclick()); else press("btnSheetReload"); return true; }),
  C("sheet-save", "vgFile", ["存回試算表", "儲存試算表", "存到試算表"], ["save to sheet", "save the sheet"], save("btnSheetSave", saveTarget)),
  C("folder-load", "vgFile", ["從資料夾載入歌單", "從資料夾載入", "載入資料夾", "載入歌單", "加載歌單"], ["load from folder", "load playlist"], () => press("btnFolderLoad")),
  C("folder-save", "vgFile", ["存到資料夾", "儲存到資料夾", "存回資料夾"], ["save to folder"], save("btnFolderSave", () => CSV_NAME)),
  C("import", "vgFile", ["匯入CSV", "匯入歌單", "匯入", "匯入檔案"], ["import csv", "import"], () => { onNextClick(() => $("fileCsv").click()); return { quiet: true }; }),
  C("export", "vgFile", ["匯出CSV", "匯出歌單", "匯出", "下載歌單"], ["export csv", "export"], () => press("btnExport")),

  C("settings", "vgSet", ["設定", "設定視窗", "設置"], ["settings", "setting"], (act) => { const d = $("dlgSettings"), on = want(act, d.open); if (on !== d.open) on ? press("btnSettings") : d.querySelector(".primary").click(); return { on }; }, SW),
  C("ui-tw", "vgSet", ["繁體中文", "繁中", "繁體", "正體中文", "中文介面", "介面中文", "切換中文", "凡中", "煩中"], ["traditional chinese", "chinese interface"], uiLang("zh-TW")),
  C("ui-cn", "vgSet", ["簡體中文", "簡中", "簡體", "簡體介面", "介面簡體", "簡體字", "剪中", "檢中", "減中"], ["simplified chinese"], uiLang("zh-CN")),
  C("ui-en", "vgSet", ["英文介面", "介面英文", "切換英文", "english"], ["english", "english interface"], uiLang("en")),
  C("eng-gemini", "vgSet", ["Gemini語音", "自然語音"], ["gemini voice", "natural voice"], () => setOption("setEngine", "engine", "gemini")),
  C("eng-browser", "vgSet", ["瀏覽器語音", "內建語音"], ["browser voice", "built in voice"], () => setOption("setEngine", "engine", "browser")),
  C("voice-next", "vgSet", ["換聲音", "換一個聲音", "換個聲音"], ["change voice", "next voice"], () => (settings.engine === "gemini" ? nextVoice() : nextBrowserVoice())),
  C("rate+", "vgSet", ["語速快一點", "念快一點", "唸快一點", "語速加快"], ["read faster", "speak faster"], rate(0.1)),
  C("rate-", "vgSet", ["語速慢一點", "念慢一點", "唸慢一點", "語速放慢"], ["read slower", "speak slower"], rate(-0.1)),
  C("key-clear", "vgSet", ["清除金鑰"], ["clear key", "clear the key"], () => confirmThen(tr("vAskKey"), () => $("btnClearKey").click())),
  C("ai", "vgSet", ["AI產生簡介", "產生簡介", "AI簡介"], ["write intro", "generate intro"], () => $("dlgSong").open && press("btnAI")),
  C("preview", "vgSet", ["試聽朗讀", "試聽", "停止試聽"], ["preview reading", "preview", "stop preview"], () => $("dlgSong").open && press("btnPreview")),
  C("ok", "vgSet", ["確定", "確認", "完成", "儲存", "確定刪除"], ["ok", "okay", "confirm", "done", "save", "yes"], () => dialogButton(true)),
  C("cancel", "vgSet", ["取消", "關閉視窗", "不用了"], ["cancel", "close window"], () => dialogButton(false)),
  C("help", "vgSet", ["音控說明", "音控指令", "指令說明", "有哪些指令", "有什麼指令"], ["voice help", "voice commands", "help"], () => { openHelp(); return true; }),
  C("synonyms", "vgSet", ["音控同義字", "同義字", "同義詞", "音控設定"], ["voice synonyms", "synonyms", "voice settings"], (act) => { if (act === "off") return $("dlgSyn").open && dialogButton(false); openSynonyms(); return true; }),
  C("shutdown", "vgSet", ["關機", "關閉電腦", "關掉電腦"], ["shut down", "shutdown", "shut down the computer", "turn off the computer"], () => askPower("shutdown")),
  C("shutdown-ok", "vgSet", ["確定關機", "確認關機"], ["confirm shutdown", "confirm shut down"], () => answerPower("shutdown")),
  C("shutdown-no", "vgSet", ["取消關機", "不要關機", "停止關機"], ["cancel shutdown", "cancel shut down"], () => { if (strict === "shutdown" || countdown) return dialogButton(false); postPower("/api/shutdown-cancel").then((r) => say(tr(r ? "vShutOff" : "vPowerFail"), r ? "ok" : "err")); return { quiet: true }; }),
  C("quit", "vgSet", ["關閉程式", "關掉程式", "結束程式", "離開程式", "關閉系統"], ["quit app", "quit", "close the app", "exit app"], () => (document.hasFocus() ? askPower("quit") : { err: tr("vNotFront") })),
  C("quit-ok", "vgSet", ["確定關閉", "確認關閉", "確定結束"], ["confirm quit", "confirm close"], () => answerPower("quit")),
  C("voice", "vgSet", ["音控", "聲控", "語音控制"], ["voice", "voice control"], (act) => { if (act === "on") return { on: true }; setTimeout(() => setVoiceCtl(false), 0); return { quiet: true }; }, SW),
].filter((c) => !PUBLIC_SITE || !LOCAL_ONLY.has(c.id));
// 介面上寫的字也都能說：按鈕和選項的繁中、簡中、英文名稱自動加進去
const LABELS = { next: ["next"], prev: ["prev"], skip: ["skipIntro"], "loop-none": ["loopNone"], "loop-one": ["loopOne"], "loop-all": ["loopAll"], "loop-shuffle": ["loopShuffle"],
  intro: ["optIntro"], speak: ["optSpeak"], video: ["optVideo"], disco: ["optDisco"], scene: ["optScene"], list: ["listTitle"], menu: ["menu"], full: ["fullscreen"], exitfull: ["exitFullscreen"],
  add: ["addSong"], import: ["importCsv"], export: ["exportCsv"], "folder-load": ["folderLoad"], "folder-save": ["folderSave"], "sheet-save": ["sheetSave"], reload: ["sheetReload"], "cat-all": ["sheetAll"],
  settings: ["settings"], ai: ["aiGen"], preview: ["preview"], ok: ["ok", "done", "save"], cancel: ["cancel"], "key-clear": ["clearKey"], help: ["voiceHelp"], voice: ["optVoice"], synonyms: ["synonyms"] };
for (const c of COMMANDS) {
  for (const key of LABELS[c.id] ?? []) for (const [i, list] of [[0, c.zh], [1, c.zh], [2, c.en]]) {
    const w = plain(T[key]?.[i]);
    if (w && !list.some((x) => norm(x) === norm(w))) list.push(w);
  }
  c.def0 = { zh: c.zh, en: c.en };   // 預設說法，還原用
}
const BY_ID = Object.fromEntries(COMMANDS.map((c) => [c.id, c]));

function setSearch(q) { $("search").value = q; renderList(); if (q && settings.listCollapsed) press("btnList"); return true; }

// 帶數字、名稱的指令：比對到就回傳 { name, run }，回傳 null 表示不算。ex 是指令一覽裡的例子
const TO = "(?:調整|調|設定|設|改|換|到|成|為|用| |to |at )*";
const VOICE_NAMES = TTS_VOICES.map(([v]) => v);
const INTRO_WORDS = [["^(?:繁體中文|繁體|繁中|中文|chinese)", "zh-TW"], ["^(?:簡體|簡中)", "zh-CN"], ["^(?:英文|英語|english)", "en"], ["^(?:日文|日語|japanese)", "ja"], ["^(?:韓文|韓語|korean)", "ko"], ["^(?:跟|和|同)?著?歌", "song"], ["^(?:跟|和|同)?著?(?:介面|界面)", "ui"]].map(([re, v]) => [RX(re), v]);
const PARAMS = [
  { g: "vgSong", ex: ["播放＋歌名或歌手", "play + title or singer"] },   // 在 scan() 裡處理
  { g: "vgSong", ex: ["第三首", "number 3"], re: `第${NUM}首歌?|(?:song |track )?number ${NUM}|track ${NUM}`, make: (m) => {
    const n = toNum(m[1] ?? m[2] ?? m[3]), s = visibleSongs()[n - 1];
    return { text: s?.title, run: () => (s ? (playSong(s.id), true) : false), drop: true };
  } },
  // 類別清單開著時的編號：「第三個」「三號」「3」
  { g: "vgSong", ex: ["第三個（類別選單開著時）", "number 3 (while the category list is open)"], re: `第${NUM}個?|^${NUM}[號個]?$|number ${NUM}`, make: (m) => {
    const id = catOpen() && catIds[toNum(m[1] ?? m[2] ?? m[3]) - 1];
    return id && { c: id === "all" ? BY_ID["cat-all"] : catCmds().find((c) => c.id === "tab:" + id), slow: true };
  } },
  { g: "vgSong", ex: ["搜尋＋文字", "search + text"], re: "(?:搜尋|搜索|尋找|search for|search)(.+)$", make: (m) => { const q = tail(m[1]).trim(); return { text: q, run: () => setSearch(q), slow: true }; } },
  { g: "vgPlay", ex: ["音量五十", "volume 50"], re: `(?:音量|volume)${TO}(?:百分之)?${NUM}(?: ?(?:%|percent|趴))?`, make: (m) => ({ run: () => setVol(toNum(m[1])), slow: true }) },
  { g: "vgPlay", ex: ["快轉三十秒", "forward 30 seconds"], re: `(?:快轉|快進|往前|fast forward|forward) ?(?:${NUM} ?(分|minutes?)?(?:鐘|秒| ?seconds?)?)?`, make: (m) => ({ run: () => seek(m[1] ? toNum(m[1]) * (m[2] ? 60 : 1) : 30), slow: true }) },
  { g: "vgPlay", ex: ["倒轉十秒", "rewind 10 seconds"], re: `(?:倒轉|倒退|往回|後退|rewind|go back) ?(?:${NUM} ?(分|minutes?)?(?:鐘|秒| ?seconds?)?)?`, make: (m) => ({ run: () => seek(-(m[1] ? toNum(m[1]) * (m[2] ? 60 : 1) : 30)), slow: true }) },
  { g: "vgView", ex: ["亮度五十", "brightness 50"], re: `(?:亮度|brightness)${TO}(?:百分之)?${NUM}(?: ?(?:%|percent|趴))?`, make: (m) => ({ run: () => setBright(toNum(m[1])), slow: true }) },
  { g: "vgSet", ex: ["簡介用日文", "intro in japanese"], re: `(?:簡介語言|簡介|intro language|intro in|intro)${TO}(繁體中文|簡體中文|繁體|簡體|繁中|簡中|中文|英文|英語|日文|日語|韓文|韓語|(?:跟|和|同)著?(?:歌曲|歌|介面|界面)|chinese|english|japanese|korean)`, make: (m) => {
    const v = INTRO_WORDS.find(([re]) => re.test(m[1]))?.[1];
    return v && { text: `${tr("language")}：${[...$("setIntroLang").options].find((o) => o.value === v)?.text ?? v}`, run: () => setOption("setIntroLang", "introLang", v) };
  } },
  { g: "vgSet", ex: ["聲音三（Gemini 的 1–8）", "voice 3 (Gemini 1–8)"], re: `(?:聲音|voice)${TO}(?:第)?(?:${NUM}號?|(${VOICE_NAMES.join("|").toLowerCase()}))`, make: (m) => {
    const v = m[1] ? VOICE_NAMES[toNum(m[1]) - 1] : VOICE_NAMES.find((x) => x.toLowerCase() === m[2]);
    return v && { text: v, run: () => setOption("setTtsVoice", "ttsVoice", v) };
  } },
  { g: "vgSet", ex: ["簡介秒數四十", "intro seconds 40"], re: `(?:簡介秒數|intro seconds)${TO}${NUM}秒?`, make: (m) => ({ run: () => { const n = Math.min(180, Math.max(10, toNum(m[1]))); setOption("setSeconds", "seconds", n); return { text: `${n}s` }; }, slow: true }) },
];
for (const p of PARAMS) if (p.re) p.rx = RX(p.re, "y");

// ---------- 解析 ----------
const ONOFF = [["開啟", "on"], ["打開", "on"], ["開", "on"], ["啟用", "on"], ["顯示", "on"], ["展開", "on"], ["turn on", "on"], ["switch on", "on"], ["on", "on"], ["open", "on"], ["show", "on"], ["enable", "on"],
  ["關閉", "off"], ["關掉", "off"], ["關上", "off"], ["關", "off"], ["不要", "off"], ["隱藏", "off"], ["收起", "off"], ["取消", "off"], ["turn off", "off"], ["switch off", "off"], ["off", "off"], ["close", "off"], ["hide", "off"], ["disable", "off"], ["cancel", "off"]];
const words = (list, make) => list.map(([w, v]) => [norm(w), make(v)]);
const ONOFF_WORDS = new Set(ONOFF.map(([w]) => norm(w)));   // 「取消」兩邊都有：「取消隨機」是關，只說「取消」才是按取消（見 parse）
let ALIASES = [];
// 使用者在同義字視窗改過的說法：{ id: { zh, en } }，只存改過的，之後新版加的說法才會自動有
let mySyn = {};   // 使用者改過的說法：指令 id（類別是 "tab:" + 分頁 gid）→ { zh, en }
function buildAliases() {
  const mine = mySyn = load("vinyl.synonyms", {});
  for (const c of COMMANDS) { c.zh = mine[c.id]?.zh ?? c.def0.zh; c.en = mine[c.id]?.en ?? c.def0.en; }
  ALIASES = [
    ...COMMANDS.flatMap((c) => words([...c.zh, ...c.en].filter((w) => norm(w) && !ONOFF_WORDS.has(norm(w))).map((w) => [w, c]), (c) => ({ c }))),
    ...words(ONOFF, (act) => ({ act })),
  ].sort((a, b) => b[0].length - a[0].length);
}
const nameOf = (c) => { if (c.tab) return catName(c.tab); const en = settings.uiLang === "en"; return shown((en ? c.en[0] : c.zh[0]) || (en ? c.def0.en[0] : c.def0.zh[0])); };
// 試算表的分頁名稱就是類別，會增加、改名，所以每次解析時才讀
// 有英文名稱的（CAT_EN）中英文都認
const catCmds = () => (settings.source === "sheet" ? settings.sheets : []).map((x) => {
  const id = "tab:" + x.gid, name = x.name.trim(), def0 = { zh: [name, ...(CAT_SAY[name] ?? [])], en: [CAT_EN[name] ?? name] };
  return C(id, "vgSong", mySyn[id]?.zh ?? def0.zh, mySyn[id]?.en ?? def0.en, () => choose("sheetTab", x.gid), { filter: true, tab: name, def0 });
});
// 分頁本來的名稱一定認得，就算同義字裡刪掉了、或分頁後來改名
const tabAliases = () => catCmds().flatMap((c) => [...new Set([c.tab, ...c.zh, ...c.en].map(norm))].filter((n) => !ONOFF_WORDS.has(n)).map((n) => [n, { c }])).filter(([n]) => n);

const latin = (c) => !!c && /[a-z0-9]/.test(c);
// 英文要整個單字才算（play 不能比到 display）
const hit = (text, i, w) => text.startsWith(w, i) && !(latin(w[0]) && latin(text[i - 1])) && !(latin(w.at(-1)) && latin(text[i + w.length]));
const PLAY_RE = RX("(?:播放|點播|點歌|我要聽|我想聽|想聽|來一首|播|play)(?:歌曲|一首| )?(.+)$", "y");
const FILLER = RX("請|幫我|幫忙|麻煩|我要|我想|一下|把|將|然後|接著|再來|還有|和|跟|切換到|切換|切到|換到|改成|類別|謝謝|吧|好|\\b(?:please|the|a|and|then|to|my|switch|now|category)\\b", "g");
// 句尾那段原本的字（沒轉成簡體），搜尋和提示用
let heardPlain = "";
const tail = (t) => heardPlain.slice(heardPlain.length - t.length);

// 文字 → { cmds: [{ c, act, name, run, slow }], cover }；cover 是指令佔整句的比例
function parse(raw) {
  heardPlain = plain(raw);
  const text = foldHan(heardPlain);
  const toks = scan(text);
  // 開／關配給哪個開關：前面的「打開燈球」「關閉簡介」、後面的「燈球開影片關」都可以
  const cmds = [];
  let pending = null, last = null;
  toks.forEach((t, k) => {
    if (t.act) {
      const nextSw = toks[k + 1]?.c?.sw;
      // 「燈球和影片開」：前面還沒配到的都用這個；「打開燈球關」以後面的為準，除非後面還有別的開關要用
      if (last && !(last.pre && nextSw)) { for (const x of cmds) if (x.c?.sw && !x.act) x.act = t.act; last.act = t.act; last = null; }
      else pending = { act: t.act, word: t.word };
      return;
    }
    const x = { ...t };
    if (t.c?.sw) {
      if (pending) { x.act = pending.act; x.pre = true; } else if (last?.pre) { x.act = last.act; x.pre = true; }   // 「打開燈球和影片」
      last = x;
    } else last = null;
    pending = null;
    cmds.push(x);
  });
  // 只說「取消」，或對話框開著時只說「關閉」：按取消
  if (pending && toks.length === 1 && (/取消|cancel/.test(pending.word) || (pending.act === "off" && (dlgOpen() || catOpen())))) cmds.push({ c: BY_ID.cancel });
  // 「民歌類別」「類別口琴」是直接切換，不用再開清單
  if (cmds.some((x) => x.c?.filter)) for (let k = cmds.length; k--;) if (cmds[k].c?.id === "cat-menu") cmds.splice(k, 1);
  for (const x of cmds) { x.said = !!x.act; if (x.c?.sw) x.act ??= x.c.def ?? "toggle"; }
  // 「播放下一首」「播放第三首」不用先播目前這首；「播放民歌」先換範圍再播
  const i = cmds.findIndex((x) => x.c?.id === "play");
  if (i >= 0 && cmds.length > 1) {
    const [p] = cmds.splice(i, 1);
    if (cmds.some((x) => x.c?.filter)) cmds.push({ ...p, run: () => { if (!current() || !inPool(current())) { const id = firstOn(); if (!id) return false; playSong(id); return true; } return play(); } });
    else if (!cmds.some((x) => x.drop || ["next", "prev", "skip", "restart", "pause"].includes(x.c?.id))) cmds.splice(i, 0, p);
  }
  const total = text.replace(FILLER, "").replace(/ /g, "").length;
  const used = toks.reduce((n, t) => n + t.word.replace(FILLER, "").replace(/ /g, "").length, 0);
  return { cmds, cover: total ? used / total : toks.length ? 1 : 0, text };
}

function scan(text) {
  const aliases = [...tabAliases(), ...ALIASES], toks = [];
  let i = 0;
  while (i < text.length) {
    if (text[i] === " ") { i++; continue; }
    let found = null;
    for (const [w, v] of aliases) if (w.length > (found?.word.length ?? 0) && hit(text, i, w)) found = { ...v, word: w };
    if (!(latin(text[i]) && latin(text[i - 1]))) for (const p of PARAMS) {
      if (!p.rx) continue;
      p.rx.lastIndex = i;
      const m = p.rx.exec(text);
      if (!m || m[0].length < (found?.word.length ?? 0) || latin(m[0].at(-1)) && latin(text[i + m[0].length])) continue;
      const made = p.make(m);
      if (made) found = { ...made, word: m[0] };
    }
    // 編輯／刪除／勾選＋歌名（沒說歌名就是目前這首）；要很像才算，免得刪錯
    if (found?.c?.song) {
      const rest = text.slice(i + found.word.length), f = rest && findSong(rest);
      if (f && f.score >= 0.8) { toks.push({ ...found, song: f.s, word: text.slice(i), slow: true }); return toks; }
    }
    // 播放＋歌名：歌名完全一樣最優先，再看是不是指令（播放下一首、播放民歌），最後才找相似的歌名
    PLAY_RE.lastIndex = i;
    const m = (!found || found.c?.verb) && !(latin(text[i]) && latin(text[i - 1])) && PLAY_RE.exec(text);
    if (m && m[0].length > (found?.word.length ?? 0)) {
      const f = findSong(m[1]), song = { word: m[0], slow: true, text: f?.s.title, drop: true, run: () => { playSong(f.s.id); return true; } };
      if (f?.score >= 1) { toks.push(song); return toks; }
      const rest = scan(m[1]);
      if (!rest.some((t) => t.c || t.run)) {
        if (f) { toks.push(song); return toks; }
        const lost = tail(m[1]);
        if (lost.length >= 2) { toks.push({ word: m[0], slow: true, drop: true, run: () => ({ err: tr("vNoSong", { t: lost }) }) }); return toks; }
      }
    }
    if (found) { toks.push(found); i += found.word.length; } else i++;
  }
  return toks;
}

// ---------- 過濾：分辨是人在說，還是歌詞、簡介朗讀 ----------
const WAKE = RX("^.*(?:黑膠|黑焦|黑交|黑教|黑角|黑腳|嘿膠|\\bvinyl\\b)(?!音樂會| concert)");
const audible = () => phase === "playing" || phase === "intro" || previewing;
// 回傳要執行的 parse 結果，不是在下指令就回傳 null
function accept(raw) {
  const text = norm(raw);
  // 正在念的簡介被麥克風聽回來
  if ((phase === "intro" || previewing) && solid(raw).length >= 4 && solid(previewing ? introScript(formData()) : $("introText").textContent).includes(solid(raw))) return null;
  const wake = text.match(WAKE);
  if (wake) { const r = parse(plain(raw).slice(wake[0].length)); return r.cmds.length ? r : null; }
  const r = parse(raw);
  if (!r.cmds.length) return null;
  // 有聲音在播時，整句要幾乎都是指令才算；歌詞裡剛好有「開始」「文字」這種字不會觸發。
  // 沒有聲音時寬鬆一點，只擋長長一句話裡剛好提到的
  return r.cover >= (audible() ? 0.7 : 0.4) ? r : null;
}

// ---------- 執行 ----------
const missed = [];   // 最近沒聽懂的話，顯示在同義字視窗，方便補說法
function handle(alternatives) {
  let heard = alternatives[0] ?? "", r = null;
  for (const alt of alternatives) if ((r = accept(alt))) { heard = alt; break; }
  if (!r) {
    vlog("ignored", alternatives.join(" | "));
    if (!audible() || WAKE.test(norm(heard))) { if (heard && !missed.includes(heard)) missed.unshift(heard); missed.length = Math.min(missed.length, 8); }
    if (!audible() || WAKE.test(norm(heard))) say(`🎤 ${heard}　（${tr("vUnknown")}）`, "err");
    return false;
  }
  const out = [];
  let bad = 0;
  for (const x of r.cmds) {
    let res;
    try { res = x.run ? x.run() : x.c.run(x.act, x.song); } catch (e) { console.error(e); res = false; }
    if (res?.quiet) continue;
    const name = x.c ? (x.c.def0 ? nameOf(x.c) : shown(x.c.zh[0])) : "";
    if (!res) { bad++; out.push(`${x.text || name}（${tr("vUnavailable")}）`); continue; }
    if (res.err) { bad++; out.push(res.err); continue; }
    out.push([name + (typeof res.on === "boolean" ? tr(res.on ? "vOn" : "vOff") : ""), res.text || x.text].filter(Boolean).join(" "));
  }
  vlog("run", `${heard} → ${out.join("、")}`);
  if (out.length) say(`🎤 ${heard}　→　${out.join(tr("vSep"))}`, bad ? "err" : "ok", 3000);
  return true;
}

// ---------- 提示 ----------
let toastTimer = 0;
const toastEl = $("voiceToast");
function hideToast() { clearTimeout(toastTimer); if (toastEl.matches(":popover-open")) toastEl.hidePopover(); }
function say(text, kind = "ok", ms = 3000) {
  toastEl.textContent = text;
  toastEl.className = kind;
  if (toastEl.matches(":popover-open") && kind !== "interim") toastEl.hidePopover();   // 重新打開才會疊到後來開的對話框上面
  if (!toastEl.matches(":popover-open")) toastEl.showPopover();
  clearTimeout(toastTimer);
  toastTimer = setTimeout(hideToast, ms);
}

// 指令一覽：從指令表產生，類別讀試算表的分頁
function openHelp() {
  const en = settings.uiLang === "en", box = $("voiceList");
  box.innerHTML = "";
  const tabs = settings.source === "sheet" ? settings.sheets.map((x) => catName(x.name)) : [];
  for (const g of ["vgPlay", "vgSong", "vgView", "vgFile", "vgSet"]) {
    const dl = document.createElement("dl");
    const row = (a, b) => dl.append(Object.assign(document.createElement("dt"), { textContent: shown(a) }), Object.assign(document.createElement("dd"), { textContent: shown(b) }));
    for (const p of PARAMS) if (p.g === g) row(p.ex[en ? 1 : 0], "");
    if (g === "vgSong" && tabs.length) row(tabs[0], tabs.slice(1).join(en ? ", " : "、"));
    for (const c of COMMANDS) if (c.g === g) { const w = en ? c.en : c.zh; row(nameOf(c) + (c.sw ? (en ? " on / off" : " 開／關") : ""), w.slice(1, 4).join(en ? ", " : "、")); }
    box.append(Object.assign(document.createElement("h4"), { textContent: tr(g) }), dl);
  }
  if (!$("dlgVoice").open) $("dlgVoice").showModal();
  $("dlgVoice").scrollTop = 0;   // 焦點在最下面的「完成」，會自動捲到底
}
$("btnVoiceHelp").onclick = openHelp;

// ---------- 同義字 ----------
const splitWords = (t) => [...new Set(t.split(/[,，、;；\n]+/).map((w) => w.trim()).filter(Boolean))];
const sameWords = (a, b) => a.length === b.length && a.every((w, i) => w === b[i]);
let synRows = [];   // { c, el, zh, en（textarea）, warn }
function openSynonyms() {
  if ($("dlgSyn").open) return;
  if ($("dlgVoice").open) $("dlgVoice").close();
  $("synSearch").value = "";
  $("synMissed").textContent = missed.length ? tr("synMissed", { t: missed.join("、") }) : "";
  synRows = [...catCmds(), ...COMMANDS].map((c) => {   // 類別排最前面，比對時也是類別優先
    const el = Object.assign(document.createElement("div"), { className: "syn-row" });
    const area = (key) => { const t = document.createElement("textarea"); t.value = c[key].join("、"); t.setAttribute("aria-label", `${nameOf(c)} ${key}`); t.oninput = checkSynonyms; return t; };
    const r = { c, el, zh: area("zh"), en: area("en"), warn: document.createElement("small") };
    r.zh0 = splitWords(r.zh.value); r.en0 = splitWords(r.en.value);
    const back = Object.assign(document.createElement("button"), { type: "button", textContent: tr("synRow") });
    back.onclick = () => { fillSyn(r); checkSynonyms(); };
    el.append(Object.assign(document.createElement("b"), { textContent: nameOf(c) }), r.zh, r.en, back, r.warn);
    return r;
  });
  $("synRows").replaceChildren(...synRows.map((r) => r.el));
  checkSynonyms(); filterSynonyms(); cloud.show();
  $("dlgSyn").returnValue = "";
  $("dlgSyn").showModal();
}
const fillSyn = (r) => { for (const k of ["zh", "en"]) r[k].value = r.c.def0[k].join("、"); };
// 同一個說法出現在兩個功能、或用了開／關的字：提醒，不擋儲存
function checkSynonyms() {
  const owner = new Map();
  for (const r of synRows) {
    r.words = [...splitWords(r.zh.value), ...splitWords(r.en.value)];
    for (const w of r.words) if (!owner.has(norm(w))) owner.set(norm(w), r);
  }
  for (const r of synRows) {
    const dup = r.words.find((w) => owner.get(norm(w)) !== r), sw = r.c.id !== "cancel" && r.words.find((w) => ONOFF_WORDS.has(norm(w)));
    r.warn.textContent = dup ? tr("synDup", { w: dup, o: nameOf(owner.get(norm(dup)).c) }) : sw ? tr("synOnOff", { w: sw }) : "";
  }
}
function filterSynonyms() {
  const q = solid($("synSearch").value);
  for (const r of synRows) r.el.hidden = !!q && !solid(nameOf(r.c) + "|" + r.zh.value + "|" + r.en.value).includes(q);
  $("synCount").textContent = tr("synCount", { n: synRows.filter((r) => !r.el.hidden).length });
}
$("synSearch").oninput = filterSynonyms;
$("synSearch").onkeydown = (e) => { if (e.key === "Enter") e.preventDefault(); };   // 不要按 Enter 就送出、關掉視窗
$("synReset").onclick = async () => { if (await ask(tr("synResetAsk"))) { synRows.forEach(fillSyn); checkSynonyms(); } };
onClosed($("dlgSyn"), () => {
  if ($("dlgSyn").returnValue !== "save") return;
  // 只動這次真的改過的；其他的照目前存的（視窗開著時可能剛從別台電腦同步進來，沒列出來的類別也在裡面）
  const mine = load("vinyl.synonyms", {});
  for (const r of synRows) {
    const zh = splitWords(r.zh.value), en = splitWords(r.en.value), was = mine[r.c.id];
    if (sameWords(zh, r.zh0) && sameWords(en, r.en0)) continue;
    const t = Math.max(Date.now(), (was?.t ?? 0) + 1);   // 改動時間：同步時以後改的為準
    mine[r.c.id] = sameWords(zh, r.c.def0.zh) && sameWords(en, r.c.def0.en) ? { t } : { zh, en, t };   // 只有 t：還原成預設
  }
  localStorage.setItem("vinyl.synonyms", JSON.stringify(mine));
  buildAliases();
  toast(tr("synSaved"));
  cloud.sync();
});
$("btnSynonyms").onclick = $("btnSynonyms2").onclick = openSynonyms;
buildAliases();
addEventListener("storage", (e) => { if (e.key === "vinyl.synonyms") buildAliases(); });   // 別的分頁改了也跟著換

// ---------- Google 帳號：同義字同步 ----------
// 登入、存取雲端硬碟都在伺服器（google.js），網頁只拿得到 email。本機存一份，沒網路照樣能用；
// 開網頁、存檔、回到這個視窗、每 5 分鐘各同步一次
const cloud = PUBLIC_SITE ? { sync() {}, show() {} } : (() => {
  const OWNER = "vinyl.synOwner", KEY = "vinyl.synonyms";
  let st = { configured: false, signedIn: false, email: "", error: "" }, busy = null, again = false, waiting = 0, note = "", lastTry = 0, lastOk = 0;
  const call = async (name, body = {}) => {
    const r = await fetch("/api/google/" + name, { method: "POST", headers: { "Content-Type": "application/json", "X-Vinyl": "1" }, body: JSON.stringify(body) });
    return r.json();
  };
  const errText = (e) => tr(T["gErr_" + e] ? "gErr_" + e : "gErr_offline");
  function show() {
    const a = st.email;
    const text = st.signedIn ? (busy ? tr("gSyncing", { a }) : note ? tr("gFail", { a, e: errText(note) }) : lastOk ? tr("gSynced", { a, t: new Date(lastOk).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) }) : tr("gSignedIn", { a }))
      : waiting ? tr("gWaiting") : (note || st.error) ? `⚠ ${errText(note || st.error)}` : tr(st.configured ? "gReady" : "gNeedClient");
    $("gStatus").textContent = text;
    $("synCloud").textContent = st.signedIn || st.error ? text : tr("gReady");
    $("btnGLogin").hidden = st.signedIn || !st.configured;
    $("btnGSync").hidden = $("btnGLogout").hidden = !st.signedIn;
    $("btnGClient").hidden = st.signedIn;
  }
  function apply(d) {
    let mine = load(KEY, {});
    const owner = localStorage.getItem(OWNER) || "";
    if (d.switched) {   // 換了帳號：原本那份收起來，下次登入原帳號再拿出來
      localStorage.setItem(KEY + "@" + owner, JSON.stringify(mine));
      mine = load(KEY + "@" + d.email, {});
      again = true;
    }
    for (const [id, v] of Object.entries(d.items)) if (!((mine[id]?.t ?? 0) > v.t)) mine[id] = v;   // 同步途中剛改的留著
    localStorage.setItem(OWNER, d.email);
    localStorage.setItem(KEY, JSON.stringify(mine));
    buildAliases();
  }
  function sync() {
    if (!st.signedIn) return Promise.resolve();
    if (busy) { again = true; return busy; }
    lastTry = Date.now();
    busy = (async () => {
      do {
        again = false;
        const d = await call("sync", { items: load(KEY, {}), owner: localStorage.getItem(OWNER) || "" }).catch(() => ({ error: "offline" }));
        note = d.error || "";
        if (d.error) { if (["expired", "signedOut"].includes(d.error)) st = await call("status").catch(() => st); break; }
        apply(d); lastOk = Date.now();
      } while (again);
    })().finally(() => { busy = null; show(); });
    show();
    return busy;
  }
  async function refresh() {
    const was = st.signedIn;
    st = await call("status").catch(() => st);
    if (st.signedIn && waiting) { clearInterval(waiting); waiting = 0; }
    show();
    if (st.signedIn && (!was || Date.now() - lastTry > 60000)) await sync();
  }
  $("btnGLogin").onclick = async () => {
    const w = window.open("", "_blank");   // 要在按下的當下就開，晚了會被瀏覽器擋
    const d = await call("login").catch(() => ({ error: "offline" }));
    if (d.error || !w) { w?.close(); note = d.error || "tokenFail"; return show(); }
    w.opener = null;
    w.location.href = d.url;
    note = ""; st.error = "";
    clearInterval(waiting);
    const until = Date.now() + 10 * 60e3;
    waiting = setInterval(async () => { await refresh(); if (waiting && (st.error || Date.now() > until)) { clearInterval(waiting); waiting = 0; show(); } }, 2000);
    show();
  };
  $("btnGSync").onclick = sync;
  $("btnGLogout").onclick = async () => {
    if (!(await ask(tr("gLogoutAsk")))) return;
    st = await call("logout").catch(() => st);
    note = ""; lastOk = 0;
    show();
  };
  $("btnGClient").onclick = () => $("fileGClient").click();
  $("fileGClient").onchange = async () => {
    const f = $("fileGClient").files[0];
    $("fileGClient").value = "";
    if (!f) return;
    let json = null;
    try { json = JSON.parse(await f.text()); } catch {}
    const d = await call("client", json ?? {}).catch(() => ({ error: "offline" }));
    note = d.error || "";
    if (!d.error) st = d;
    show();
  };
  addEventListener("focus", refresh);
  addEventListener("online", sync);
  setInterval(() => { if (!document.hidden) refresh(); }, 5 * 60e3);
  refresh();
  return { sync, show };
})();

// ---------- 關機、關閉程式 ----------
// 先問，要說「確定關機」「確定關閉」（只說「確定」不算，免得聽錯）或按確定才執行；關機還有 60 秒倒數可以取消
let strict = null, countdown = 0;   // strict：正在問哪一個
const EXACT = { shutdown: "shutdown-ok", quit: "quit-ok" };
const postPower = (url) => fetch(url, { method: "POST", headers: { "X-Vinyl": "1" } }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
function askPower(kind) {
  if (strict || countdown || $("dlgAsk").open) return false;
  strict = kind;
  askFirst(ask(tr(kind === "quit" ? "vAskQuit" : "vAskShutdown"))).then(async (ok) => {
    strict = null;
    if (!ok) return;
    const r = await postPower(kind === "quit" ? "/api/quit" : "/api/shutdown");
    if (!r) return say(tr("vPowerFail"), "err", 5000);
    if (kind === "shutdown") return startCountdown(r.seconds);
    if (phase === "playing" || phase === "intro") press("btnPlay");
    setVoiceCtl(false, true);
    say(tr("vQuitting"), "ok", 60000);
  });
  return true;
}
function answerPower(kind) {
  if (strict !== kind || !$("dlgAsk").open) return false;
  $("askOk").click();
  return true;
}
function startCountdown(sec) {
  const end = Date.now() + sec * 1000;
  const show = () => { $("askText").textContent = tr("vShutIn", { n: Math.max(0, Math.ceil((end - Date.now()) / 1000)) }); };
  const closed = ask("");
  Promise.resolve().then(() => { $("askOk").hidden = true; show(); });
  countdown = setInterval(show, 500);
  closed.then(async () => {
    clearInterval(countdown); countdown = 0;
    const r = await postPower("/api/shutdown-cancel");
    say(tr(r ? "vShutOff" : "vPowerFail"), r ? "ok" : "err", 5000);
  });
}

// 最近的紀錄（聽到什麼、為什麼沒執行），出問題時在主控台打 voiceLog() 看
const log = [];
function vlog(kind, detail = "") { log.push(`${new Date().toLocaleTimeString("zh-TW", { hour12: false })} ${kind} ${detail}`); if (log.length > 300) log.shift(); }
window.voiceLog = () => log.join("\n");

// ---------- 聽 ----------
let rec = null, on = false, listening = false, everStarted = false;
let selfStop = false;    // 自己停的；不是自己停的 aborted 多半是別的分頁開始聽，把這邊踢掉
let consumed = false;    // 這一段已經執行過，後面的結果不再處理
let yielded = false;     // 讓給別的分頁了
let retryMs = 300, lastEvent = 0, lastTry = 0, restartTimer = 0, interimTimer = 0;

function setListening(v) { listening = v; document.body.classList.toggle("voice-listening", v); }
function stopRec() { clearTimeout(interimTimer); if (rec) { selfStop = true; try { rec.abort(); } catch { /* 已經停了 */ } } }
// 結束這一段、馬上重新開始，之後說的話才不會接在同一段裡
function restart() { consumed = true; retryMs = 50; if (rec) rec.lang = recLang(); stopRec(); }
const recLang = () => ({ en: "en-US", "zh-CN": "zh-CN" })[settings.uiLang] ?? "zh-TW";

function makeRec() {
  if (rec) { rec.onend = rec.onerror = rec.onresult = rec.onstart = null; stopRec(); }
  setListening(false);
  rec = new SR();
  rec.lang = recLang();
  rec.continuous = true;
  rec.interimResults = true;
  rec.maxAlternatives = 3;
  rec.onstart = () => { selfStop = consumed = false; everStarted = true; retryMs = 300; lastEvent = performance.now(); setListening(true); vlog("start", rec.lang); };
  rec.onaudiostart = rec.onsoundstart = rec.onspeechstart = () => { lastEvent = performance.now(); };
  rec.onresult = onResult;
  rec.onerror = onError;
  // 瀏覽器安靜一陣子就會自己停，開著的話重新開始聽
  rec.onend = () => { setListening(false); clearTimeout(interimTimer); selfStop = false; start(); };
}
function onResult(e) {
  lastEvent = performance.now();
  if (consumed) return;
  let interim = "";
  clearTimeout(interimTimer);
  for (let i = e.resultIndex; i < e.results.length; i++) {
    const r = e.results[i];
    if (!r.isFinal) { interim += r[0].transcript; continue; }
    handle([...r].map((a) => a.transcript.trim()).filter(Boolean));
    if (consumed || !on) return;
  }
  interim = interim.trim();
  if (!interim) return;
  // 有音樂時瀏覽器常常等不到「說完了」，所以暫定的文字停住一下、又是指令就先執行。
  // 還可能往下說的（歌名、數字、沒說開關）等久一點
  const r = accept(interim);
  if (r || !audible() || WAKE.test(norm(interim))) say(`🎤 ${interim}…`, "interim", 4000);
  if (r) {
    const slow = r.cmds.some((x) => x.slow || x.c?.verb || x.c?.song || (x.c?.sw && !x.said && !x.c.def));
    interimTimer = setTimeout(() => { if (handle([interim])) restart(); }, slow ? 1500 : 800);
  } else if (interim.length > 40) restart();   // 歌詞一直被聽成字、越接越長：重開一段
}
function onError(e) {
  lastEvent = performance.now();
  if (e.error === "no-speech" || (e.error === "aborted" && selfStop)) return;
  vlog("error", e.error);
  if (e.error === "not-allowed" || e.error === "service-not-allowed") {
    if (everStarted) retryMs = 3000;   // 用過了才被擋，多半是暫時的
    else { setVoiceCtl(false); say(tr("vMicBlocked"), "err", 9000); }
  } else if (e.error === "network") { retryMs = 5000; say(tr("vNetwork"), "err"); }
  else if (e.error === "audio-capture") { retryMs = 5000; say(tr("vNoMic"), "err"); }
  else if (e.error === "aborted" && !document.hasFocus()) { yielded = true; say(tr("vYield"), "err", 5000); }
}
function start(ms = retryMs) {
  clearTimeout(restartTimer);
  if (!on || yielded) return;
  restartTimer = setTimeout(() => {
    if (!on || yielded || listening || document.hidden) return;   // 分頁在背景：回到前景再聽
    lastTry = performance.now();
    try { rec.start(); } catch (err) {   // 辨識物件卡住：換新的，看門狗會再試
      vlog("start-failed", err?.name);
      makeRec();
      try { rec.start(); } catch { /* 看門狗會再試 */ }
    }
  }, ms);
}
// 看門狗：開著卻沒在聽就重來；在聽但 40 秒沒有任何聲音事件就重開
setInterval(() => {
  if (!on || yielded || document.hidden) return;
  const now = performance.now();
  if (!listening && now - lastTry > Math.max(4000, retryMs + 1000)) start(0);
  else if (listening && now - lastEvent > 40000) { lastEvent = now; stopRec(); }
}, 2000);
addEventListener("focus", () => { if (on && yielded) { yielded = false; start(0); } });
document.addEventListener("visibilitychange", () => {
  if (!on) return;
  if (document.hidden) stopRec(); else { yielded = false; start(0); }
});

function setVoiceCtl(next, keep = false) {   // keep：關閉程式時只停止聽，下次開網頁照原本的設定
  if (next && !SR) { say(tr("vNoSupport"), "err", 6000); next = false; }
  on = next;
  if (!keep) { settings.voiceCtl = $("optVoice").checked = on; saveSettings(); }
  document.body.classList.toggle("voice-on", on);
  clearTimeout(restartTimer);
  if (on) { everStarted = yielded = false; makeRec(); start(0); say(tr("vHello"), "ok", 5000); }
  else {
    if (rec) { rec.onend = null; stopRec(); rec = null; }
    setListening(false);
    say(tr("vBye"));
  }
}
$("optVoice").onchange = () => setVoiceCtl($("optVoice").checked);
if (settings.voiceCtl) setVoiceCtl(true);

// 測試和主控台用：voiceRun("燈球開") 等於說了這句話
window.voiceRun = (text) => handle([text]);
window.voiceParse = (text) => { const r = accept(text); return r && r.cmds.map((x) => (x.c?.id ?? "param") + (x.act ? ":" + x.act : "") + (x.song ? "@" + x.song.title : "") + (x.text ? "=" + x.text : "")).join(" "); };
})();

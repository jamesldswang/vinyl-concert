// 黑膠音樂會 — 多語言文字
// 介面支援繁中、簡中、英文；簡介（AI 稿子與朗讀）另外支援日文、韓文。
"use strict";

const UI_LANGS = [["zh-TW", "繁中"], ["zh-CN", "简中"], ["en", "English"]];
const UI_INDEX = { "zh-TW": 0, "zh-CN": 1, en: 2 };
// 簡介可用的語言（顯示用原文名稱）
const INTRO_LANGS = [["zh-TW", "繁體中文"], ["zh-CN", "简体中文"], ["en", "English"], ["ja", "日本語"], ["ko", "한국어"]];
// 歌曲的語言分類：繁體、簡體、粵語都算「中文」；其他語言後面附上該語言自己的寫法
const SONG_LANGS = ["zh", "en", "ja", "ko", "nan", "other"];
const LANG_NAMES = {
  zh: ["中文", "中文", "Chinese (中文)"],
  en: ["英文（English）", "英文（English）", "English"],
  ja: ["日文（日本語）", "日文（日本語）", "Japanese (日本語)"],
  ko: ["韓文（한국어）", "韩文（한국어）", "Korean (한국어)"],
  nan: ["台語（Tâi-gí）", "台语（Tâi-gí）", "Taiwanese (Tâi-gí)"],
  other: ["其他", "其他", "Other"],
};
// 類別（試算表分頁名稱）的英文；只用在畫面和音控，不會改試算表。沒列在這裡的分頁照原名顯示
const CAT_EN = {
  "民歌": "Folk Songs", "流行老歌": "Pop Oldies", "2000後流行歌": "Pop Since 2000", "英文老歌": "English Oldies",
  "YouTube熱門": "YouTube Hits", "古典音樂": "Classical", "LDS教會音樂": "LDS Church Music", "口琴": "Harmonica",
  // 以後可能新增的類別：先準備好英文名稱，新分頁不用改程式（沒列到的照原名顯示）
  "爵士樂": "Jazz", "爵士": "Jazz", "藍調": "Blues", "搖滾": "Rock", "搖滾樂": "Rock", "鄉村音樂": "Country", "鄉村歌曲": "Country",
  "台語歌": "Taiwanese Songs", "台語老歌": "Taiwanese Oldies", "國語老歌": "Mandarin Oldies", "粵語歌": "Cantonese Songs", "粵語老歌": "Cantonese Oldies",
  "日文歌": "Japanese Songs", "日本歌": "Japanese Songs", "韓文歌": "Korean Songs", "韓國歌": "Korean Songs", "西洋老歌": "Western Oldies",
  "兒歌": "Children's Songs", "童謠": "Nursery Rhymes", "聖誕歌曲": "Christmas Songs", "聖誕歌": "Christmas Songs", "詩歌": "Hymns", "聖詩": "Hymns",
  "電影配樂": "Film Scores", "電影音樂": "Movie Music", "電影主題曲": "Movie Themes", "音樂劇": "Musicals", "歌劇": "Opera", "輕音樂": "Easy Listening",
  "鋼琴": "Piano", "鋼琴曲": "Piano", "小提琴": "Violin", "大提琴": "Cello", "吉他": "Guitar", "薩克斯風": "Saxophone", "國樂": "Chinese Instrumental",
  "交響樂": "Symphonic", "合唱": "Choral", "民謠": "Folk", "校園民歌": "Campus Folk Songs", "懷舊金曲": "Golden Oldies", "抒情歌": "Ballads", "情歌": "Love Songs",
};
// 類別的其他說法（音控用）：語音辨識可能寫成這些字
const CAT_SAY = {
  "2000後流行歌": ["兩千後流行歌", "二千後流行歌", "兩千年後流行歌", "2000年後流行歌", "2000後", "兩千後"],
  "LDS教會音樂": ["L D S 教會音樂", "教會音樂"],
};
// 清單、正在播放、CSV 用的短名稱（去掉括號裡的說明）
const LANG_SHORT = { zh: ["中文", "中文", "Chinese"], en: ["英文", "英文", "English"], ja: ["日文", "日文", "Japanese"], ko: ["韓文", "韩文", "Korean"], nan: ["台語", "台语", "Taiwanese"], other: ["其他", "其他", "Other"] };

const T = {
  appTitle: ["黑膠音樂會", "黑胶音乐会", "Vinyl Concert"],
  tagline: ["♪ 時光迴響・溫暖聆聽 ♪", "♪ 时光回响・温暖聆听 ♪", "♪ Echoes of Time · Warm Listening ♪"],
  menu: ["選單", "菜单", "Menu"],
  addSong: ["＋ 新增歌曲", "＋ 新增歌曲", "＋ Add song"],
  importCsv: ["匯入 CSV", "导入 CSV", "Import CSV"],
  exportCsv: ["匯出 CSV", "导出 CSV", "Export CSV"],
  folderLoad: ["從資料夾載入歌單", "从文件夹载入歌单", "Load playlist from folder"],
  folderSave: ["存到資料夾", "保存到文件夹", "Save to folder"],
  fullscreen: ["全螢幕", "全屏", "Full screen"],
  exitFullscreen: ["離開全螢幕", "退出全屏", "Exit full screen"],
  settings: ["設定", "设置", "Settings"],

  phaseIdle: ["尚未播放", "尚未播放", "Not playing"],
  phaseIntro: ["🎙 歌曲簡介", "🎙 歌曲简介", "🎙 Song intro"],
  phaseIntroPaused: ["⏸ 簡介暫停", "⏸ 简介暂停", "⏸ Intro paused"],
  phasePlaying: ["♪ 播放中", "♪ 播放中", "♪ Playing"],
  phasePaused: ["⏸ 暫停", "⏸ 暂停", "⏸ Paused"],
  phaseEnded: ["■ 播放結束", "■ 播放结束", "■ Finished"],
  pickSong: ["從右側曲目選一首歌", "从右侧曲目选一首歌", "Pick a song from the list on the right"],
  composer: ["作曲", "作曲", "Composer"],
  lyricist: ["作詞", "作词", "Lyricist"],
  singerShort: ["演唱", "演唱", "Singer"],
  year: ["年份", "年份", "Year"],
  language: ["語言", "语言", "Language"],
  introLabel: ["♪ 歌曲介紹", "♪ 歌曲介绍", "♪ About this song"],
  loadingTitle: ["音樂準備中請耐心等候!!", "音乐准备中请耐心等候!!", "Getting the music ready, please wait!!"],
  loadVoice: ["正在產生語音（第一次較久）…", "正在生成语音（第一次较久）…", "Generating voice (slower the first time)… "],
  loadVideo: ["正在載入影片…", "正在载入视频…", "Loading video… "],
  waited: ["已等 {n} 秒", "已等 {n} 秒", "waited {n}s"],

  barHide: ["收起播放列", "收起播放栏", "Hide controls"],
  barShow: ["展開播放列", "展开播放栏", "Show controls"],
  prev: ["上一首", "上一首", "Previous"],
  playPause: ["播放 / 暫停", "播放 / 暂停", "Play / Pause"],
  next: ["下一首", "下一首", "Next"],
  skipIntroTitle: ["只跳過這一首的簡介，下一首照樣會念；要每首都不念，取消勾選「播放前簡介」", "只跳过这一首的简介，下一首照样会念；要每首都不念，取消勾选“播放前简介”", "Skips the intro for this song only. To turn off all intros, uncheck Intro first"],
  introOff: ["播放前簡介：關，之後直接播歌", "播放前简介：关，之后直接播歌", "Intro first: off. Songs start right away"],
  introOn: ["播放前簡介：開，播歌前會先念簡介", "播放前简介：开，播歌前会先念简介", "Intro first: on. Each song starts with its intro"],
  skipIntro: ["跳過簡介", "跳过简介", "Skip intro"],
  loop: ["循環", "循环", "Repeat"],
  loopNone: ["不循環", "不循环", "No repeat"],
  loopOne: ["單曲循環", "单曲循环", "Repeat one"],
  loopAll: ["清單循環", "列表循环", "Repeat all"],
  loopShuffle: ["隨機播放", "随机播放", "Shuffle"],
  optIntro: ["播放前簡介", "播放前简介", "Intro first"],
  optSpeak: ["語音朗讀", "语音朗读", "Read aloud"],
  videoSmall: ["✕ 縮小", "✕ 缩小", "✕ Shrink"],
  videoSmallTitle: ["影片縮回原本大小（Esc）", "视频缩回原本大小（Esc）", "Shrink the video back (Esc)"],
  optVideo: ["顯示影片", "显示视频", "Show video"],
  optDisco: ["舞廳燈球", "舞厅灯球", "Disco ball"],
  hgLeft: ["這首歌還剩 {t}", "这首歌还剩 {t}", "{t} left in this song"],
  optScene: ["隱藏文字", "隐藏文字", "Hide text"],
  optSceneTitle: ["只留客廳場景，動一下滑鼠會出現按鈕，按 👁 或 Esc 恢復", "只留客厅场景，动一下鼠标会出现按钮，按 👁 或 Esc 恢复", "Show only the room. Move the mouse for buttons, press 👁 or Esc to bring the text back"],
  showText: ["恢復文字（Esc）", "恢复文字（Esc）", "Show text (Esc)"],
  optVoice: ["🎤 音控", "🎤 语音控制", "🎤 Voice"],
  optVoiceTitle: ["用麥克風控制：說「下一首」「燈球開」「播放＋歌名」…（Chrome／Edge，聲音會送到瀏覽器的線上語音辨識）", "用麦克风控制：说「下一首」「灯球开」「播放＋歌名」…（Chrome／Edge，声音会送到浏览器的在线语音识别）", "Control by microphone: say “next song”, “disco ball on”, “play” + a title… (Chrome / Edge; audio goes to the browser's online speech service)"],
  voiceHelp: ["音控指令", "语音指令", "Voice commands"],
  voiceHelpTip: ["開關類的名稱後面加「開」或「關」，只說名稱就切換；一句可以講好幾個。音樂很大聲聽不清楚時，先說「黑膠」再說指令，例如「黑膠，下一首」。", "开关类的名称后面加「开」或「关」，只说名称就切换；一句可以讲好几个。音乐很大声听不清楚时，先说「黑胶」再说指令，例如「黑胶，下一首」。", "Add “on” or “off” to a switch, or say just its name to toggle it; several commands in one sentence work. If the music is loud, say “vinyl” first, e.g. “vinyl, next song”."],
  ok: ["確定", "确定", "OK"],
  vOn: ["開", "开", " on"],
  vOff: ["關", "关", " off"],
  vSep: ["、", "、", ", "],
  vHello: ["🎤 音控開了：說「下一首」「燈球開」「播放＋歌名」，說「音控說明」看全部指令", "🎤 语音控制开了：说「下一首」「灯球开」「播放＋歌名」，说「音控说明」看全部指令", "🎤 Voice on: say “next song”, “disco ball on”, “play” + a title; say “voice help” for every command"],
  vBye: ["🎤 音控關了", "🎤 语音控制关了", "🎤 Voice off"],
  vUnknown: ["聽不懂，說「音控說明」看全部指令", "听不懂，说「音控说明」看全部指令", "not understood; say “voice help” for every command"],
  vUnavailable: ["現在不能用", "现在不能用", "not available now"],
  vNoSong: ["清單裡找不到「{t}」", "列表里找不到「{t}」", "“{t}” is not in the list"],
  vNoSupport: ["🎤 這個瀏覽器不支援語音辨識，請用 Chrome 或 Edge", "🎤 这个浏览器不支持语音识别，请用 Chrome 或 Edge", "🎤 This browser has no speech recognition; use Chrome or Edge"],
  vMicBlocked: ["🎤 麥克風被瀏覽器擋住了：網址列左邊的圖示 → 允許麥克風，再勾一次「音控」", "🎤 麦克风被浏览器挡住了：地址栏左边的图标 → 允许麦克风，再勾一次「语音控制」", "🎤 The microphone is blocked: click the icon left of the address, allow the microphone, then tick Voice again"],
  vNetwork: ["🎤 語音辨識要連網路，5 秒後重試", "🎤 语音识别要连网络，5 秒后重试", "🎤 Speech recognition needs the internet; retrying in 5 s"],
  vNoMic: ["🎤 抓不到麥克風，5 秒後重試", "🎤 找不到麦克风，5 秒后重试", "🎤 No microphone found; retrying in 5 s"],
  vYield: ["🎤 麥克風交給另一個分頁了，回到這個視窗會自動接回來", "🎤 麦克风交给另一个标签页了，回到这个窗口会自动接回来", "🎤 Another tab took the microphone; it comes back when you return to this window"],
  vNeedClick: ["🎤 瀏覽器規定要點一下才能做這件事：點畫面任何地方", "🎤 浏览器规定要点一下才能做这件事：点画面任何地方", "🎤 The browser needs a click for this: click anywhere"],
  vNotFront: ["🎤 網頁不是最前面的視窗，先點一下網頁", "🎤 网页不是最前面的窗口，先点一下网页", "🎤 This page is not the front window; click it first"],
  vAskSave: ["要把歌單存到「{f}」嗎？", "要把歌单保存到「{f}」吗？", "Save the playlist to “{f}”?"],
  vAskKey: ["要清除 Gemini API 金鑰嗎？", "要清除 Gemini API 密钥吗？", "Clear the Gemini API key?"],
  synonyms: ["音控同義字", "语音同义字", "Voice synonyms"],
  synTip: ["每個功能可以有很多種說法，用逗號或頓號隔開；第一個是顯示的名稱。哪一句常被聽錯，就把聽成的字加進去。繁體、簡體算同一個字，不用重複寫。", "每个功能可以有很多种说法，用逗号或顿号隔开；第一个是显示的名称。哪一句常被听错，就把听成的字加进去。繁体、简体算同一个字，不用重复写。", "Each action can have many phrases, separated by commas; the first one is the name shown. If a phrase is often misheard, add what was heard."],
  synMissed: ["最近沒聽懂：{t}", "最近没听懂：{t}", "Recently not understood: {t}"],
  synSearch: ["搜尋說法…", "搜索说法…", "Search phrases…"],
  synCount: ["{n} 個功能", "{n} 个功能", "{n} actions"],
  synRow: ["還原", "还原", "Restore"],
  synReset: ["全部還原預設", "全部还原默认", "Restore all"],
  synResetAsk: ["把所有說法還原成預設值？自己加的會刪掉。", "把所有说法还原成默认值？自己加的会删掉。", "Restore every phrase to the defaults? The ones you added are deleted."],
  synDup: ["「{w}」也是「{o}」的說法，會先當成排在前面的那個", "「{w}」也是「{o}」的说法，会先当成排在前面的那个", "“{w}” is also a phrase of “{o}”; the earlier one wins"],
  synOnOff: ["「{w}」是開／關用的字，單獨當名稱不會有作用", "「{w}」是开／关用的字，单独当名称不会有作用", "“{w}” is an on/off word and has no effect as a name"],
  // Google 帳號與同步
  gTitle: ["Google 帳號（音控同義字同步到每台電腦）", "Google 帐号（语音同义字同步到每台电脑）", "Google account (keeps voice synonyms the same on every computer)"],
  gLogin: ["用 Google 登入", "用 Google 登录", "Sign in with Google"],
  gLogout: ["登出", "退出登录", "Sign out"],
  gSync: ["立即同步", "立即同步", "Sync now"],
  gClient: ["選擇憑證檔…", "选择凭证文件…", "Choose credentials file…"],
  gNeedClient: ["這台電腦第一次使用：先選擇從 Google Cloud 下載的憑證檔（client_secret….json），作法見 README。", "这台电脑第一次使用：先选择从 Google Cloud 下载的凭证文件（client_secret….json），做法见 README。", "First time on this computer: choose the credentials file from Google Cloud (client_secret….json). See the README."],
  gReady: ["還沒登入：同義字只存在這台電腦的瀏覽器。", "还没登录：同义字只存在这台电脑的浏览器。", "Not signed in: synonyms stay in this browser only."],
  gWaiting: ["請在剛打開的分頁完成登入…", "请在刚打开的标签页完成登录…", "Finish signing in on the tab that just opened…"],
  gSyncing: ["☁ {a}　同步中…", "☁ {a}　同步中…", "☁ {a} — syncing…"],
  gSynced: ["☁ {a}　已同步（{t}）", "☁ {a}　已同步（{t}）", "☁ {a} — synced ({t})"],
  gSignedIn: ["☁ {a}", "☁ {a}", "☁ {a}"],
  gFail: ["☁ {a}　還沒同步：{e}", "☁ {a}　还没同步：{e}", "☁ {a} — not synced: {e}"],
  gErr_offline: ["連不上 Google，同義字先存在這台電腦，稍後會自動再試", "连不上 Google，同义字先存在这台电脑，稍后会自动再试", "can't reach Google; saved on this computer and will retry"],
  gErr_driveFail: ["Google 雲端硬碟暫時不能用，稍後會自動再試", "Google 云端硬盘暂时不能用，稍后会自动再试", "Google Drive is unavailable right now; will retry"],
  gErr_driveOff: ["Google Cloud 專案還沒啟用 Google Drive API，作法見 README", "Google Cloud 项目还没启用 Google Drive API，做法见 README", "the Google Drive API is not enabled in your Google Cloud project; see the README"],
  gErr_expired: ["登入已失效，請重新登入", "登录已失效，请重新登录", "sign-in has expired; please sign in again"],
  gErr_signedOut: ["請重新登入", "请重新登录", "please sign in again"],
  gErr_denied: ["登入已取消", "登录已取消", "sign-in was cancelled"],
  gErr_noScope: ["登入時沒有勾選存取權限，請重新登入並勾選", "登录时没有勾选访问权限，请重新登录并勾选", "a permission was not ticked; please sign in again and tick it"],
  gErr_tokenFail: ["登入沒有成功，請再試一次；一直失敗就重新下載憑證檔", "登录没有成功，请再试一次；一直失败就重新下载凭证文件", "sign-in failed; try again, or download the credentials file again"],
  gErr_noClient: ["請先選擇憑證檔", "请先选择凭证文件", "choose the credentials file first"],
  gErr_badClient: ["這不是 Google 的憑證檔", "这不是 Google 的凭证文件", "this is not a Google credentials file"],
  gErr_webClient: ["憑證類型不對：要選「電腦版應用程式」，不是「網頁應用程式」", "凭证类型不对：要选“桌面应用”，不是“Web 应用”", "wrong type: create a “Desktop app” client, not a “Web application”"],
  gLogoutAsk: ["登出後，這台電腦的同義字會留著，但不再同步。要登出嗎？", "退出后，这台电脑的同义字会留着，但不再同步。要退出吗？", "Synonyms stay on this computer but stop syncing. Sign out?"],
  synSaved: ["音控同義字已儲存", "语音同义字已保存", "Voice synonyms saved"],
  vAskShutdown: ["要關閉電腦嗎？\n請說「確定關機」或按確定；15 秒沒回答就取消。", "要关闭电脑吗？\n请说「确定关机」或点确定；15 秒没回答就取消。", "Shut down the computer?\nSay “confirm shutdown” or press OK; cancelled after 15 s without an answer."],
  vAskQuit: ["要關閉黑膠音樂會嗎？\n會關掉這個網頁並停止伺服器。請說「確定關閉」或按確定；15 秒沒回答就取消。", "要关闭黑胶音乐会吗？\n会关掉这个网页并停止服务器。请说「确定关闭」或点确定；15 秒没回答就取消。", "Quit Vinyl Concert?\nThis closes the page and stops the server. Say “confirm quit” or press OK; cancelled after 15 s without an answer."],
  vNeedExact: ["請說「{t}」", "请说「{t}」", "say “{t}”"],
  vShutIn: ["{n} 秒後關機。\n說「取消關機」或按取消。", "{n} 秒后关机。\n说「取消关机」或点取消。", "Shutting down in {n} s.\nSay “cancel shutdown” or press Cancel."],
  vShutOff: ["已取消關機", "已取消关机", "Shutdown cancelled"],
  vPowerFail: ["沒有成功，伺服器沒有回應或不支援", "没有成功，服务器没有响应或不支持", "Failed: no response from the server, or not supported"],
  vQuitting: ["程式已關閉，要再開請執行 start.bat", "程序已关闭，要再开请运行 start.bat", "The app is closed; run start.bat to open it again"],
  vgPlay: ["播放", "播放", "Playback"],
  catMenu: ["類別", "类别", "Categories"],
  catMenuHint: ["說名稱或編號，例如「第三個」；說「取消」關閉", "说名称或编号，例如“第三个”；说“取消”关闭", "Say a name or a number, like \"number 3\". Say \"cancel\" to close"],
  vgSong: ["點歌與歌單", "点歌与歌单", "Songs and playlist"],
  vgView: ["畫面與選項", "画面与选项", "Display and options"],
  vgFile: ["載入與存檔", "载入与保存", "Load and save"],
  vgSet: ["設定與對話框", "设置与对话框", "Settings and dialogs"],
  brightTitle: ["調暗整個畫面，晚上比較不刺眼", "调暗整个画面，晚上比较不刺眼", "Dim the whole screen for night listening"],
  bright: ["☀ 亮度", "☀ 亮度", "☀ Brightness"],
  curVersion: ["目前版本", "当前版本", "Current version"],

  listTitle: ["今晚曲目", "今晚曲目", "Tonight's Songs"],
  listHide: ["收起今晚曲目", "收起今晚曲目", "Hide tonight's songs"],
  listShow: ["展開今晚曲目", "展开今晚曲目", "Show tonight's songs"],
  selectAllTitle: ["全選／全不選（只影響目前顯示的歌）", "全选／全不选（只影响当前显示的歌）", "Select all / none (shown songs only)"],
  selectAll: ["全選", "全选", "All"],
  searchPh: ["搜尋歌名、演唱者…", "搜索歌名、演唱者…", "Search title, singer…"],
  allLangs: ["全部語言", "全部语言", "All languages"],
  noLang: ["未分類", "未分类", "Unsorted"],
  emptyHint: ["還沒有歌曲。<br>按右上角的 ⚙ →「新增歌曲」或「匯入 CSV」。", "还没有歌曲。<br>点右上角的 ⚙ →「新增歌曲」或「导入 CSV」。", "No songs yet.<br>Click ⚙ at the top right → “Add song” or “Import CSV”."],
  pickTitle: ["勾選＝要播放", "勾选＝要播放", "Checked = will play"],
  moveUp: ["上移", "上移", "Move up"],
  moveDown: ["下移", "下移", "Move down"],
  edit: ["編輯", "编辑", "Edit"],
  del: ["刪除", "删除", "Delete"],
  confirmDel: ["刪除「{t}」？", "删除「{t}」？", "Delete “{t}”?"],
  countAll: ["{n} 首", "{n} 首", "{n} songs"],
  countOn: ["播放 {on} / {n} 首", "播放 {on} / {n} 首", "Playing {on} / {n}"],

  dlgAdd: ["新增歌曲", "新增歌曲", "Add song"],
  dlgEdit: ["編輯歌曲", "编辑歌曲", "Edit song"],
  fTitle: ["歌名 *", "歌名 *", "Title *"],
  fYoutube: ["YouTube 連結 *", "YouTube 链接 *", "YouTube link *"],
  fSinger: ["演唱者", "演唱者", "Singer"],
  fBackground: ["背景", "背景", "Background"],
  fBackgroundEn: ["背景（英文，英文介面顯示）", "背景（英文，英文界面显示）", "Background in English (shown in the English interface)"],
  fIntroEn: ["簡介朗讀稿（英文，用英文念）", "简介朗读稿（英文，用英文念）", "Intro script in English (read in English)"],
  fIntro: ["簡介朗讀稿（約一分鐘，留空則用上面欄位自動組成）", "简介朗读稿（约一分钟，留空则用上面栏位自动组成）", "Intro script (about one minute; leave blank to build it from the fields above)"],
  fLangNone: ["（未分類）", "（未分类）", "(unsorted)"],
  aiGen: ["✨ AI 產生簡介", "✨ AI 生成简介", "✨ Write intro with AI"],
  preview: ["試聽朗讀", "试听朗读", "Preview reading"],
  stopPreview: ["停止試聽", "停止试听", "Stop preview"],
  previewing: ["試聽中…", "试听中…", "Previewing…"],
  cancel: ["取消", "取消", "Cancel"],
  save: ["儲存", "保存", "Save"],
  badLink: ["YouTube 連結看起來不對，請貼上影片網址。", "YouTube 链接看起来不对，请贴上视频网址。", "That YouTube link doesn't look right; please paste a video URL."],
  needTitle: ["請先填歌名。", "请先填歌名。", "Please enter a title first."],
  aiWorking: ["AI 正在整理資料並撰寫一分鐘簡介…", "AI 正在整理资料并撰写一分钟简介…", "AI is gathering details and writing a one-minute intro…"],
  aiFailed: ["產生失敗", "生成失败", "Generation failed"],
  aiDone: ["完成（約 {n} 字，{lang}）。AI 可能出錯，請核對作詞作曲等資料後再儲存。", "完成（约 {n} 字，{lang}）。AI 可能出错，请核对作词作曲等资料后再保存。", "Done (about {n} characters, {lang}). AI can be wrong — check the credits before saving."],
  savedAskAdd: ["已新增「{t}」。\n\n要同時存進「{f}」嗎？", "已新增「{t}」。\n\n要同时保存到「{f}」吗？", "Added “{t}”.\n\nAlso save it to “{f}”?"],
  savedAskEdit: ["已更新「{t}」。\n\n要同時存進「{f}」嗎？", "已更新「{t}」。\n\n要同时保存到「{f}」吗？", "Updated “{t}”.\n\nAlso save it to “{f}”?"],

  ttsPreparing: ["準備自然語音中…（第一次約需 10～60 秒）", "准备自然语音中…（第一次约需 10～60 秒）", "Preparing natural voice… (10–60 s the first time)"],
  ttsFallback: ["⚠ {m}，改用瀏覽器語音", "⚠ {m}，改用浏览器语音", "⚠ {m}; using the browser voice"],
  ttsPlayFail: ["語音播放失敗", "语音播放失败", "Voice playback failed"],
  ttsBlocked: ["瀏覽器擋下了自動播放", "浏览器拦截了自动播放", "The browser blocked autoplay"],
  ttsTimeout: ["自然語音超過 {n} 秒還沒好（會在背景繼續準備，下次就快了）", "自然语音超过 {n} 秒还没好（会在后台继续准备，下次就快了）", "Natural voice not ready after {n}s (still preparing in the background; faster next time)"],
  ttsFailed: ["語音合成失敗", "语音合成失败", "Speech synthesis failed"],
  ttsQuota: ["Gemini 語音今天的免費額度用完了（約 {t}後恢復）", "Gemini 语音今天的免费额度用完了（约 {t}后恢复）", "Today's free Gemini voice quota is used up (back in about {t})"],
  durHM: ["{h} 小時 {m} 分", "{h} 小时 {m} 分", "{h} h {m} min"],
  durM: ["{m} 分鐘", "{m} 分钟", "{m} min"],

  errLink: ["連結無效", "链接无效", "Invalid link"],
  errPlayer: ["播放器錯誤", "播放器错误", "Player error"],
  errGone: ["影片不存在或已下架", "视频不存在或已下架", "Video unavailable"],
  errEmbed: ["影片不允許嵌入播放", "视频不允许嵌入播放", "This video can't be embedded"],
  errFile: ["請用 start.bat 開啟（不要直接開 html 檔）", "请用 start.bat 打开（不要直接开 html 文件）", "Open via start.bat (not the html file directly)"],
  errPlay: ["無法播放", "无法播放", "Can't play"],
  errNext: ["⚠ {m}，3 秒後換下一首", "⚠ {m}，3 秒后换下一首", "⚠ {m}; next song in 3 s"],
  noLink: ["⚠ 沒有有效的 YouTube 連結", "⚠ 没有有效的 YouTube 链接", "⚠ No valid YouTube link"],
  autoplayBlocked: ["⏸ 瀏覽器擋下自動播放，請按 ▶ 開始", "⏸ 浏览器拦截了自动播放，请按 ▶ 开始", "⏸ Autoplay was blocked — press ▶ to start"],
  videoRetry: ["影片載入太久，自動重新載入（第 {n}/{max} 次）… ", "视频载入太久，自动重新载入（第 {n}/{max} 次）… ", "Video is slow — reloading (try {n}/{max})… "],
  videoSlow: ["⏸ 影片載入太久，請按 ▶ 再試", "⏸ 视频载入太久，请按 ▶ 再试", "⏸ The video took too long — press ▶ to retry"],
  readingIntro: ["朗讀簡介中，唸完後開始播放", "朗读简介中，念完后开始播放", "Reading the intro; the song starts afterwards"],
  readingLeft: ["朗讀中，約 {n} 秒後開始播放", "朗读中，约 {n} 秒后开始播放", "Reading… the song starts in about {n}s"],
  startingSoon: ["即將開始播放…", "即将开始播放…", "Starting soon…"],
  countdown: ["{n} 秒後開始播放", "{n} 秒后开始播放", "The song starts in {n}s"],

  uiLang: ["介面語言", "界面语言", "Interface language"],
  introLang: ["簡介語言（AI 簡介稿與朗讀）", "简介语言（AI 简介稿与朗读）", "Intro language (AI script and voice)"],
  introLangUi: ["跟介面語言一樣", "跟界面语言一样", "Same as interface"],
  introLangSong: ["跟歌曲的語言分類", "跟歌曲的语言分类", "Follow each song's language"],
  engine: ["朗讀引擎", "朗读引擎", "Voice engine"],
  engineGemini: ["Gemini 自然語音（較像真人，需金鑰）", "Gemini 自然语音（较像真人，需密钥）", "Gemini natural voice (more human; needs key)"],
  engineBrowser: ["瀏覽器內建語音（免費、較機械）", "浏览器内置语音（免费、较机械）", "Browser built-in voice (free; more robotic)"],
  geminiVoice: ["Gemini 聲音", "Gemini 声音", "Gemini voice"],
  vFemale: ["女聲", "女声", "female"], vMale: ["男聲", "男声", "male"],
  vCalm: ["沉穩", "沉稳", "calm"], vSoft: ["輕柔", "轻柔", "gentle"], vYoung: ["年輕", "年轻", "young"], vWarm: ["溫暖", "温暖", "warm"],
  vDeep: ["低沉", "低沉", "deep"], vSteady: ["穩重", "稳重", "steady"], vBright: ["明亮", "明亮", "bright"], vFriendly: ["親切", "亲切", "friendly"],
  browserVoice: ["瀏覽器語音的聲音", "浏览器语音的声音", "Browser voice"],
  browserVoiceAuto: ["自動（依簡介語言挑選）", "自动（依简介语言挑选）", "Auto (match the intro language)"],
  browserRate: ["瀏覽器語音語速", "浏览器语音语速", "Browser voice speed"],
  seconds: ["不朗讀時，簡介顯示秒數", "不朗读时，简介显示秒数", "Seconds to show the intro when not reading aloud"],
  keyLabel: ["Gemini API 金鑰（AI 產生簡介用，只存在本機 config.json）", "Gemini API 密钥（AI 生成简介用，只存在本机 config.json）", "Gemini API key (for AI intros; stored only in local config.json)"],
  keyPh: ["（留空表示不變更）", "（留空表示不变更）", "(leave blank to keep the current key)"],
  folderLabel: ["歌單資料夾（「從資料夾載入歌單」「存到資料夾」用）", "歌单文件夹（「从文件夹载入歌单」「保存到文件夹」用）", "Playlist folder (for “Load playlist from folder” and “Save to folder”)"],
  folderHint: ["可以填 Google 雲端硬碟同步資料夾，例如 G:\\我的雲端硬碟\\…；留空恢復預設。", "可以填 Google 云端硬盘同步文件夹，例如 G:\\我的雲端硬碟\\…；留空恢复默认。", "You can use a Google Drive sync folder, e.g. G:\\My Drive\\…; leave blank for the default."],
  clearKey: ["清除金鑰", "清除密钥", "Clear key"],
  done: ["完成", "完成", "Done"],
  keyOk: ["✔ 已設定 API 金鑰，可使用 AI 產生簡介。", "✔ 已设置 API 密钥，可使用 AI 生成简介。", "✔ API key set — AI intros are available."],
  keyNone: ["尚未設定金鑰：AI 產生簡介無法使用，但可手動填寫簡介。", "尚未设置密钥：AI 生成简介无法使用，但可手动填写简介。", "No API key yet: AI intros are unavailable, but you can write intros by hand."],
  noServer: ["（未連到本機伺服器，請用 start.bat 開啟）", "（未连到本机服务器，请用 start.bat 打开）", "(Not connected to the local server — open via start.bat)"],
  folderMissing: ["歌單資料夾設定為：\n{f}\n\n但目前找不到這個資料夾，請確認路徑（或雲端硬碟是否已啟動）。", "歌单文件夹设置为：\n{f}\n\n但目前找不到这个文件夹，请确认路径（或云端硬盘是否已启动）。", "The playlist folder is set to:\n{f}\n\nbut that folder can't be found. Check the path (or whether Google Drive is running)."],

  listEmpty: ["清單是空的。", "列表是空的。", "The list is empty."],
  csvNoData: ["CSV 沒有資料。", "CSV 没有数据。", "The CSV has no data."],
  csvNeedCols: ["CSV 第一列需要有「歌名」和「YouTube連結」欄位。", "CSV 第一行需要有「歌名」和「YouTube連結」栏位。", "The first row of the CSV needs “歌名” (title) and “YouTube連結” (link) columns."],
  csvNothing: ["沒有可匯入的歌曲（需有歌名與有效的 YouTube 連結）。", "没有可导入的歌曲（需有歌名与有效的 YouTube 链接）。", "Nothing to import (each song needs a title and a valid YouTube link)."],
  csvReplace: ["讀到 {n} 首歌。\n\n按「確定」取代目前清單，按「取消」加到清單後面。", "读到 {n} 首歌。\n\n按「确定」替换当前列表，按「取消」加到列表后面。", "Found {n} songs.\n\nOK = replace the current list, Cancel = add them to the end."],
  csvImported: ["已匯入 {n} 首", "已导入 {n} 首", "Imported {n} songs"],
  csvSkipped: ["，略過 {k} 列（缺歌名或連結無效）", "，略过 {k} 行（缺歌名或链接无效）", "; skipped {k} rows (missing title or invalid link)"],
  fullStop: ["。", "。", "."],
  noServerAlert: ["未連到本機伺服器，請用 start.bat 開啟。", "未连到本机服务器，请用 start.bat 打开。", "Not connected to the local server — open via start.bat."],
  readFail: ["讀取失敗", "读取失败", "read failed"],
  cantRead: ["讀不到「{f}」：{e}\n\n可到「設定」確認歌單資料夾。", "读不到「{f}」：{e}\n\n可到「设置」确认歌单文件夹。", "Couldn't read “{f}”: {e}\n\nCheck the playlist folder in Settings."],
  saveFail: ["存檔失敗：{e}\n\n可到「設定」確認歌單資料夾。", "保存失败：{e}\n\n可到「设置」确认歌单文件夹。", "Save failed: {e}\n\nCheck the playlist folder in Settings."],
  savedTo: ["已存進「{f}」", "已保存到「{f}」", "Saved to “{f}”"],
  // 喜好度
  favLabel: ["喜好度", "喜好度", "Rating"],
  favNone: ["（未評）", "（未评）", "(not rated)"],
  favH: ["H（高）", "H（高）", "H (high)"],
  favM: ["M（中）", "M（中）", "M (medium)"],
  favL: ["L（低）", "L（低）", "L (low)"],
  favRateTitle: ["這首歌的喜好度，再按一次取消", "这首歌的喜好度，再按一次取消", "Rate this song; click again to clear"],
  favAll: ["喜好：全部", "喜好：全部", "Rating: all"],
  favOnlyH: ["只播 H", "只播 H", "H only"],
  favUpM: ["M 以上（H、M）", "M 以上（H、M）", "M and up (H, M)"],
  favUpL: ["L 以上（H、M、L）", "L 以上（H、M、L）", "L and up (H, M, L)"],
  favFilterTitle: ["依喜好度篩選：選 M 會播 H 和 M 的歌", "按喜好度筛选：选 M 会播 H 和 M 的歌", "Filter by rating: M plays H and M songs"],
  favTag: ["喜好 {v}", "喜好 {v}", "★{v}"],
  // Google 試算表
  sheetSave: ["存回試算表", "保存回表格", "Save to Google Sheet"],
  sheetPick: ["從試算表載入…", "从表格载入…", "Load from the sheet…"],
  sheetAll: ["🎵 全部類別", "🎵 全部类别", "🎵 All categories"],
  fTab: ["類別（試算表分頁）", "类别（表格分页）", "Category (sheet tab)"],
  sheetTabTitle: ["類別：Google 試算表的分頁", "类别：Google 表格的分页", "Category: Google Sheet tabs"],
  sheetReload: ["重新從試算表載入", "重新从表格载入", "Reload from the sheet"],
  sheetLoadedAll: ["已載入 {k} 個類別，共 {n} 首", "已载入 {k} 个类别，共 {n} 首", "Loaded {k} categories, {n} songs"],
  sheetSomeFail: ["這次讀不到：{t}", "这次读不到：{t}", "Couldn't read: {t}"],
  sheetNewTabs: ["新類別：{t}", "新类别：{t}", "New categories: {t}"],
  sheetSkipped: ["略過沒有歌單表頭的分頁：{t}", "跳过没有歌单表头的分页：{t}", "Skipped tabs without a song header: {t}"],
  sheetNothing: ["沒有需要存回的變更", "没有需要保存的修改", "No changes to save"],
  sheetTabsFail: ["讀不到試算表分頁：{e}", "读不到表格分页：{e}", "Couldn't list the sheet tabs: {e}"],
  sheetReadFail: ["讀不到「{t}」：{e}", "读不到「{t}」：{e}", "Couldn't read “{t}”: {e}"],
  sheetSaveFail: ["存回試算表失敗：{e}", "保存回表格失败：{e}", "Saving to the sheet failed: {e}"],
  sheetNoScript: ["要寫回試算表，請先到「設定」填 Worker 網址（作法見 README「使用 Google 試算表」）。", "要写回表格，请先到「设置」填 Worker 网址（做法见 README「使用 Google 试算表」）。", "To save to the sheet, first enter the Worker URL in Settings (see “使用 Google 試算表” in the README)."],
  sheetNoTab: ["目前的歌單不是從試算表載入的，請先在「今晚曲目」上方選一個類別。", "当前的歌单不是从表格载入的，请先在「今晚曲目」上方选一个类别。", "The current playlist wasn't loaded from the sheet. Pick a category above the song list first."],
  sheetDirtyAsk: ["目前清單有尚未存回試算表的變更，重新載入後會不見。\n\n仍要繼續嗎？", "当前列表有尚未保存回表格的修改，重新载入后会丢失。\n\n仍要继续吗？", "The list has changes not yet saved to the sheet; they'll be lost.\n\nContinue anyway?"],
  sheetChangedAsk: ["「{t}」在載入後被改過（例如另一個 AI 換了曲子）。\n\n存回會用播放器目前的清單覆蓋整個分頁，那些修改會不見。\n建議按「取消」，再按 ⟳ 重新載入後重做修改。\n\n仍要存回嗎？", "「{t}」在载入后被修改过（例如另一个 AI 换了曲子）。\n\n保存回去会用播放器当前的列表覆盖整个分页，那些修改会丢失。\n建议点「取消」，再点 ⟳ 重新载入后重做修改。\n\n仍要保存吗？", "“{t}” changed after it was loaded (e.g. another AI swapped songs).\n\nSaving overwrites the whole tab with the player's list, and those changes will be lost.\nBetter: Cancel, press ⟳ to reload, then redo your edits.\n\nSave anyway?"],
  sheetDirtyChanged: ["「{t}」試算表有新的變更，但本機有尚未存回的修改，先保留本機清單；按 ⟳ 載入新曲目（本機修改會不見）", "「{t}」表格有新的修改，但本机有尚未保存回去的修改，先保留本机列表；点 ⟳ 载入新曲目（本机修改会丢失）", "“{t}” changed in the sheet, but you have unsaved local edits, so the local list is kept; press ⟳ to load the new songs (local edits will be lost)"],
  sheetDirtyKept: ["「{t}」有尚未存回試算表的變更，先保留本機清單", "「{t}」有尚未保存回表格的修改，先保留本机列表", "Kept your unsaved local changes in “{t}”"],
  sheetLabel: ["Google 試算表網址（每個分頁是一個類別）", "Google 表格网址（每个分页是一个类别）", "Google Sheet URL (each tab is a category)"],
  scriptLabel: ["Worker 網址（寫回試算表用；也可填 Apps Script 網址）", "Worker 网址（写回表格用；也可填 Apps Script 网址）", "Worker URL (for saving to the sheet; an Apps Script URL also works)"],
  adminTitle: ["管理者登入", "管理员登录", "Admin sign-in"],
  adminPass: ["管理密碼", "管理密码", "Admin password"],
  adminLogin: ["登入", "登录", "Sign in"],
  adminOff: ["聽歌不用登入。已產生過的簡介語音會直接播放，其他的用瀏覽器語音念。", "听歌不用登录。已生成过的简介语音会直接播放，其他的用浏览器语音念。", "No sign-in needed to listen. Intros that already have a recorded voice use it; the rest use the browser voice."],
  adminOn: ["✔ 已登入，可以用 AI 產生簡介和 Gemini 語音。", "✔ 已登录，可以用 AI 生成简介和 Gemini 语音。", "✔ Signed in — AI intros and Gemini voices are available."],
  admin_wrongPassword: ["密碼不對", "密码不对", "Wrong password"],
  admin_tooMany: ["試太多次了，請等一分鐘再試", "试太多次了，请等一分钟再试", "Too many attempts; please wait a minute"],
  admin_noPassword: ["網站還沒有設定管理密碼（至少 12 個字元）", "网站还没有设置管理密码（至少 12 个字符）", "No admin password (12+ characters) has been set for this site"],
  admin_offline: ["連不上網站，請稍後再試", "连不上网站，请稍后再试", "Can't reach the site; please try again later"],
  siteSaved: ["已更新，只存在這個瀏覽器；要保留請匯出 CSV", "已更新，只保存在这个浏览器；要保留请导出 CSV", "Updated in this browser only; export a CSV to keep it"],
  siteDirtyAsk: ["重新載入會清掉你在這個瀏覽器改過的喜好度和勾選。\n\n仍要繼續嗎？", "重新载入会清掉你在这个浏览器改过的喜好度和勾选。\n\n仍要继续吗？", "Reloading clears the ratings and checkboxes you changed in this browser.\n\nContinue anyway?"],
  siteEmpty: ["歌單載入中…<br>等太久沒出現的話，請按 ⟳。", "歌单载入中…<br>等太久没出现的话，请按 ⟳。", "Loading songs…<br>If nothing appears, press ⟳."],
  needKeyToAdd: ["要新增歌曲，請先到「設定」填入 Gemini API 金鑰。", "要新增歌曲，请先到「设置」填入 Gemini API 密钥。", "To add songs, first enter a Gemini API key in Settings."],
  sheetHint: ["只填試算表網址就能讀取（試算表要設成「知道連結的任何人」可檢視）；要寫回試算表，再填 Worker 網址（Cloudflare Worker 轉給 Apps Script），作法見 README。", "只填表格网址就能读取（表格要设成「知道链接的任何人」可查看）；要写回表格，再填 Worker 网址（Cloudflare Worker 转给 Apps Script），做法见 README。", "With just the sheet URL the player can read it (share it as “Anyone with the link can view”). To save back, also enter the Worker URL (a Cloudflare Worker that forwards to Apps Script) — see the README."],
};

// 沒有歌曲自訂簡介稿時，用欄位自動組成的開場白（依簡介語言）
const UNKNOWN = new Set(["", "不詳", "不详", "unknown", "Unknown", "不明", "알 수 없음", "미상"]);
const known = (v) => v && !UNKNOWN.has(String(v).trim());
const INTRO_TEMPLATES = {
  "zh-TW": (s) => {
    let t = `接下來要為大家播放的是，${known(s.singer) ? s.singer + "演唱的" : ""}〈${s.title}〉。`;
    if (known(s.lyricist) && known(s.composer) && s.lyricist === s.composer) t += `這首歌由${s.composer}包辦詞曲。`;
    else if (known(s.lyricist) || known(s.composer))
      t += `這首歌${known(s.lyricist) ? "由" + s.lyricist + "作詞" : ""}${known(s.lyricist) && known(s.composer) ? "、" : ""}${known(s.composer) ? (known(s.lyricist) ? "" : "由") + s.composer + "作曲" : ""}。`;
    if (s.year) t += `發行於${s.year}年。`;
    if (s.background) t += s.background.trim().replace(/([^。！？])$/, "$1。");
    return t + "現在，就讓我們放下唱針，一起來聆聽。";
  },
  "zh-CN": (s) => {
    let t = `接下来要为大家播放的是，${known(s.singer) ? s.singer + "演唱的" : ""}《${s.title}》。`;
    if (known(s.lyricist) && known(s.composer) && s.lyricist === s.composer) t += `这首歌由${s.composer}包办词曲。`;
    else if (known(s.lyricist) || known(s.composer))
      t += `这首歌${known(s.lyricist) ? "由" + s.lyricist + "作词" : ""}${known(s.lyricist) && known(s.composer) ? "、" : ""}${known(s.composer) ? (known(s.lyricist) ? "" : "由") + s.composer + "作曲" : ""}。`;
    if (s.year) t += `发行于${s.year}年。`;
    if (s.background) t += s.background.trim().replace(/([^。！？])$/, "$1。");
    return t + "现在，就让我们放下唱针，一起来聆听。";
  },
  en: (s) => {
    let t = `Up next: “${s.title}”${known(s.singer) ? `, performed by ${s.singer}` : ""}.`;
    if (known(s.lyricist) && known(s.composer) && s.lyricist === s.composer) t += ` Words and music by ${s.composer}.`;
    else if (known(s.lyricist) || known(s.composer))
      t += ` ${[known(s.lyricist) && `Lyrics by ${s.lyricist}`, known(s.composer) && `music by ${s.composer}`].filter(Boolean).join(", ")}.`.replace(/^ m/, " M");
    if (s.year) t += ` It was released in ${s.year}.`;
    if (s.background) t += " " + s.background.trim().replace(/([^.!?])$/, "$1.");
    return t + " Now, let's lower the needle and listen together.";
  },
  ja: (s) => {
    let t = `続いてお届けするのは、${known(s.singer) ? s.singer + "の歌う" : ""}「${s.title}」です。`;
    if (known(s.lyricist) && known(s.composer) && s.lyricist === s.composer) t += `作詞・作曲は${s.composer}。`;
    else if (known(s.lyricist) || known(s.composer))
      t += [known(s.lyricist) && `作詞は${s.lyricist}`, known(s.composer) && `作曲は${s.composer}`].filter(Boolean).join("、") + "。";
    if (s.year) t += `${s.year}年に発表された一曲です。`;
    if (s.background) t += s.background.trim().replace(/([^。！？])$/, "$1。");
    return t + "それでは、針を落として、ご一緒にお聴きください。";
  },
  ko: (s) => {
    let t = `이어서 들려드릴 곡은 ${known(s.singer) ? s.singer + "의 " : ""}〈${s.title}〉입니다.`;
    if (known(s.lyricist) && known(s.composer) && s.lyricist === s.composer) t += ` 작사·작곡은 ${s.composer}입니다.`;
    else if (known(s.lyricist) || known(s.composer))
      t += " " + [known(s.lyricist) && `작사는 ${s.lyricist}`, known(s.composer) && `작곡은 ${s.composer}`].filter(Boolean).join(", ") + "입니다.";
    if (s.year) t += ` ${s.year}년에 발표된 곡입니다.`;
    if (s.background) t += " " + s.background.trim().replace(/([^.!?])$/, "$1.");
    return t + " 자, 이제 바늘을 내려 함께 들어 보겠습니다.";
  },
};

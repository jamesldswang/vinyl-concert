---
name: vinyl-concert
description: 維護「黑膠音樂會」（D:\Personal_Git\vinyl-concert，本機 Node 伺服器＋單頁網頁的黑膠風格音樂會播放器：每首歌先用 Gemini 產生並朗讀一分鐘簡介，再播 YouTube）。使用者要改畫面、客廳插畫、播放流程、語音朗讀、AI 簡介、CSV 匯入匯出、修 bug、升版號或發佈 Release 時，先載入這個 skill。
---

# 黑膠音樂會

本機執行的播放器。`server.js` 提供靜態網頁和兩個 Gemini API 代理；所有畫面與播放邏輯都在 `public/`。使用者用繁體中文溝通，回覆、註解、UI 文字都用繁體中文（台灣用語）。

## 檔案

| 檔案 | 內容 |
|------|------|
| `server.js` | Node 內建 http 伺服器（不用 Express），埠 5178，只聽 127.0.0.1。路由：`/api/intro`（Gemini 產生簡介，結構化輸出）、`/api/tts`（Gemini 語音合成）、`/api/config`（GET 回傳 `hasKey`、`version`、`csvFolder`；POST 存金鑰）、`/api/csv-folder`（POST 改歌單資料夾）、`/api/csv/list`、`/api/csv/file?name=`（GET 讀原始位元組、POST `{text}` 存檔並加 BOM）、`/api/sheet-config`（POST 存試算表設定）、`/api/sheet/tabs`、`/api/sheet/read?gid=`（回傳 CSV）、`/api/sheet/write?gid=`（POST `{header, rows}` 轉給 Apps Script）、其餘為 `public/` 靜態檔 |
| `gemini.js` | 本機 `server.js` 和公開網站 Worker 共用：簡介提示詞與 `generateIntro()`、語音風格與 `ttsBody()`、快取識別 `ttsCacheText()`、`parseTabs()`。不能用 Node 專用模組 |
| `cloudflare-site/` | 公開網站，見下方「公開網站」 |
| `public/site.js` | `PUBLIC_SITE`：本機 false，網站由 `build.mjs` 改成 true |
| `google.js` | Google 帳號登入（OAuth 電腦版應用程式、PKCE、轉回 `http://127.0.0.1:埠/?state=…`）與同義字同步（Drive `appDataFolder` 的 `synonyms.json`）。路由 `/api/google/status、client、login、logout、sync` 都是 POST 並檢查 `fromThisPage()`；token 不傳給網頁 |
| `public/index.html` | 版面：外框、標題與齒輪選單、正在播放、客廳場景、播放列、今晚曲目、對話框（編輯歌曲、設定）、亮度遮罩 `#dimmer` |
| `public/i18n.js` | 多語言文字：`T`（介面字串，每個 key 是［繁中, 簡中, 英文］）、`UI_LANGS`、`INTRO_LANGS`（簡介可用：zh-TW、zh-CN、en、ja、ko）、`SONG_LANGS`／`LANG_NAMES`／`LANG_SHORT`（歌曲語言分類：zh 中文〔繁簡粵都算〕、en、ja、ko、nan 台語、other；`LANG_NAMES` 是選單用、附該語言自己的寫法，`LANG_SHORT` 是清單與 CSV 用的短名稱）、`INTRO_TEMPLATES`（沒有簡介稿時自動組成的開場白，每種簡介語言一個）。在 `app.js` 之前載入 |
| `public/app.js` | 全部前端邏輯，用 `// ---------- 區塊 ----------` 分段：資料、清單、編輯、朗讀、播放器、選項、設定、CSV、齒輪選單、收放 |
| `public/voice.js` | 音控（Web Speech API，做法參考 satellite-tracker）。在 `app.js` 之後載入，直接用它的全域變數與按鈕。見下方「音控」 |
| `public/style.css` | 復古海報風格，外框與今晚曲目為暗色系（夜間不刺眼）；客廳動態效果（唱片轉、真空管亮、喇叭震、茶杯冒煙、燈光、灰塵）用百分比定位在 `room.jpg` 上 |
| `public/img/room.jpg` | 寫實客廳照（2456×944）。牆上經文畫（以賽亞書 60:19）的暗胡桃木畫框約在 x 1856–2060、y 79–344；左牆天燈照片畫框 x 600–900、y 75–265；左音箱頂上的基督像立式相框約 x 58–166、y 392–551（底邊斜率 27/160，與音箱正面上緣平行；該上緣在 x70→230 由 y570 升到 543）；象棋已改成白棋身紅／黑字；兩杯茶是洛神花茶（深紅色；原本煎餅旁的第三杯已拿掉，桌面用補色＋木紋補回）；茶几上有一個米白金邊瓷盤（靠近兩杯茶；已放大，中心 x 1147、y 848，半徑 93×27，用程式畫的：側邊、外緣、雙金線、內圈往後漸暗），盤上三片稍微分開交疊的淡色、不規則形花生薄煎餅（花生碎只嵌在每片前端 1/3；其中一片缺角，花生碎集中在右端），以及三顆深紅褐色蜜金棗（照使用者提供的實物照片畫的；原本在茶几右前方桌角 x 1458–1510、y 840–872，已移到瓷盤右半邊並放大成兩倍：球半徑約 16，中心約 (1214,836)、(1192,840)、(1205,852)，各自包著透明雪花印花糖果紙（圓角方形外膜＋左右扭結）；煎餅整組移到盤子左半邊，兩者不重疊；原位置用桌面補回）。使用者同意把自己的照片放進公開 repo |
| `apps-script.gs` | 貼到 Google 試算表的 Apps Script（網頁應用程式）：`tabs`、`read`、`write` 三個動作，用 `KEY` 密碼保護。寫入只改表頭（含「歌名」那列）以下、對應欄位的資料格；歌變多時插在資料中間讓統計公式範圍擴大，變少時只清內容；純數字存成數字 |
| `config.json` | 本機設定，**不進 git**：`geminiKey`、`geminiModel`（簡介模型）、`ttsModel`（語音模型）、`sheetId`／`scriptUrl`（Google 試算表與 Apps Script；密碼不在這裡）、`google`（登入憑證與 token）、`csvFolder`（歌單資料夾，沒設就用 `server.js` 的 `DEFAULT_CSV_FOLDER`，即使用者的 Google 雲端硬碟資料夾；注意路徑中 `Obsidian  repository` 是兩個空格） |
| `tts-cache/` | 語音快取，**不進 git**。檔名是「v2＋聲音＋風格＋稿子」的 SHA-1 |
| `start.bat` | 使用者平常的啟動方式：裝套件、開瀏覽器、跑 `node server.js` |
| `歌單範本.csv` | CSV 匯入範本 |
| `CHANGELOG.md` | 各版本的變更紀錄 |

## 資料與設定

- 歌單和使用者設定存在瀏覽器 localStorage：`vinyl.songs`、`vinyl.settings`。新增設定項目時，要在 `app.js` 的 `settings` 預設值裡補上，舊資料才不會缺欄位。
- 播放列的勾選項用 `bindCheck(元素id, 設定key)` 綁定；「跳過簡介」按鈕只跳過這一首、不改 `settings.intro`，沒在念簡介時停用；每首都不念是 `#optIntro`（`introChanged()`）；亮度用 `settings.bright`（30–100），以 `#dimmer` 黑色遮罩的透明度實作，不用 CSS filter（filter 會影響 fixed 定位與 YouTube iframe）。

## 歌單資料夾

- CSV 的匯入邏輯集中在 `importCsv(arrayBuffer)`（先試 UTF-8，有亂碼就改用 Big5），匯出內容由 `buildCsv()` 產生；檔案匯入、資料夾載入、下載、存到資料夾都共用它們。
- 歌單檔名固定為 `CSV_NAME`（`黑膠音樂會歌單.csv`），使用者要求不要選檔、不要加日期。載入直接讀它；存檔（選單「存到資料夾」或新增／編輯歌曲儲存後的 `confirm`）都用 `saveToFolder()` 直接覆寫，不再二次確認，成功用 `toast()` 提示。下載匯出也用同一個檔名。`/api/csv/list` 目前前端沒用到。
- `csvPath()` 只接受資料夾內的 `.csv` 檔名（`path.basename(name) === name`），不要放寬，避免讀寫到資料夾外。
- `readBody` 先收齊 Buffer 再解碼，避免中文被切在兩個區塊之間；上限 8 MB。

## Google 試算表

- 使用者的試算表以線上版為主（每個分頁一個類別，名稱如「民歌」「古典音樂」，會增加，不要寫死；第 1–7 列是標題與統計公式，第 8 列表頭，多「分類」「序號」「Favorite」欄；「播放」欄只用 On／Off；Favorite 評 L 的歌仍照常播放，另一個 AI 會隔天替換曲目）。同資料夾的 `民歌及演唱者.xlsx` 只是副本，不讀寫它。
- 喜好度是歌曲欄位 `fav`（"H"／"M"／"L"／""，`parseFav()` 正規化），表頭認「Favorite」「喜好度」等（`HEADER_ALIASES.fav`）。`settings.favFilter` 是門檻：選 M 播 H、M；未評的只在全部時播。篩選統一走 `matchFilter`（語言＋喜好度），`inPool`、`visibleSongs`、計數都用它。兩個篩選選單在搜尋列下面的 `.list-filters`。
- 影片右邊的喜好度勾選框 `#nowFav`（沒選歌時隱藏）改目前這首歌的 `fav`：`renderFav()` 由 `renderList()` 呼叫，`rateSong()` 和音控 `rate-h`／`m`／`l`／`none` 共用；只存本機，要「存回試算表」才寫回。
- Apps Script 密碼依使用者要求不顯示、不存設定：`server.js` 的 `SCRIPT_KEY_TC` 存每個字元的 8 位元二補數（256 − 字元碼），`scriptKey()` 轉回；設定視窗只有網址欄。要和試算表裡 Apps Script 的 `KEY` 一致。
- 沒設定 Gemini API 金鑰時「新增歌曲」會擋下（`btnAdd` 先查 `/api/config` 的 `hasKey`），其他功能不受影響。
- `cloudflare-worker/worker.js`：Cloudflare Worker，Secret `SCRIPT_URL` 存真正的 Apps Script 網址，只收 POST 的 tabs／read／write，原樣轉給 Apps Script（含 key）並回傳；變數 `READ_ONLY=1` 擋寫入。`config.json` 的 `scriptUrl` 填 Worker 網址（直接填 Apps Script 網址也行，送出的資料一樣）。
- 伺服器：有 `scriptUrl` 就全部走 Apps Script（POST 會先轉址，fetch 改用 GET 取結果）；沒有就公開唯讀（`htmlview` 頁面解析分頁名稱、`export?format=csv&gid=` 讀資料）。
- 前端 `parseSongs(rows)` 是 CSV 匯入與試算表共用的解析：找含「歌名」的那列當表頭；未知欄位存 `s.extra`。`buildSheetRows()` 依 `settings.sheetHeader` 排列寫回，序號重編，新歌的「分類」用該分頁最常見的值。
- `loadSheets()` 每次重讀分頁清單並載入所有分頁，合併成一份 `songs`，每首歌的 `s.tab` 是分頁 gid；`settings.sheets` 記每個分頁的 `{gid, name, header, hash, sig}`。`settings.sheetTab`（"all" 或 gid）只是篩選（`matchTab`，也決定播放範圍）。沒有「歌名」表頭的分頁略過；讀取失敗的分頁沿用上次的歌。
- `settings.source === "sheet"` 時存檔（`saveOut()`）寫回試算表，否則存資料夾 CSV。`dirtySheets()` 比對 `sig`（載入時 `buildSheetRows(sheet)` 的雜湊）找出本機改過的分頁，只寫回這些；開網頁時改過的分頁保留、其他照常更新。`hash` 是分頁 CSV 的雜湊，存回前重讀比對，不同就先 confirm，避免蓋掉另一個 AI 換的曲子。重新載入時同一首歌沿用原本的 id，隨機播放紀錄不會不見。

## 公開網站（Cloudflare）

- 網址 https://vinyl-concert.jamesldswang.workers.dev，Worker 名稱 `vinyl-concert`。`build.mjs` 把 `public/` 複製到 `dist/`；在 `cloudflare-site` 執行 `npx wrangler deploy`（部署前先問使用者）。改 `public/` 時兩邊都要測。
- Secret：`GEMINI_KEY`、`SHEET_ID`、`ADMIN_PASSWORD`（使用者自己輸入，少於 12 字元或沒設就不能登入）。公開 repo，不要把試算表 ID、金鑰寫進 `wrangler.toml`。
- Worker 只有 `/api/config`、`sheet/tabs`（連同 CSV 一次回傳）、`tts`、`login`、`logout`、`intro`。不提供寫回，也不要帶 Apps Script 密碼。花額度的路由都要過 `isAdmin()`。
- KV：`sheets` 是整份歌單快照（5 分鐘；免費方案一天只能寫 1000 次，不要拆成一分頁一筆）；`tts:`＋SHA-1 是語音，識別方式和本機 `tts-cache/` 一樣，檔案可以直接搬上去。
- 隱藏元件用 class：`local-only`（只有本機）、`admin-only`（網站要登入）、`site-only`（只有網站）。新增本機才有的音控指令要加進 `voice.js` 的 `LOCAL_ONLY`。
- 網站的歌單永遠以試算表為準，使用者改過的欄位由 `keepMine()` 疊上去（`s.base` 是載入時各欄的雜湊）。
- 本機模擬用 port 5179（已登記）。

## 播放注意事項

- 隨機播放用 `pickShuffle()`：`played`（localStorage `vinyl.played`，這一輪播過的歌）全部播完才重置；新一輪先避開 `history` 最後約半份清單的歌。`history` 是這次開網頁的播放順序，「上一首」在隨機模式照它往回走（`playSong(id, {back:true})`）。

- 簡介念完後由程式自動 `loadVideoById`，瀏覽器可能擋下自動播放（影片狀態停在 -1 未開始，畫面卻寫「播放中」）。`watchAutoplay()` 在 6 秒後檢查，沒在播就切成暫停、提示「瀏覽器擋下自動播放，請按 ▶ 開始」並讓 ▶ 閃爍；按 ▶ 會 `unMute()` + `playVideo()`。
- 預先載入：`startIntro()` 呼叫 `preloadVideo()`，靜音 `loadVideoById`，收到 PLAYING 就暫停並回到 0 秒；`preload` 有值時播放器的狀態通知、錯誤都不影響畫面。`startVideo()` 用 `takePreload()` 恢復聲音，同一支就直接 `playVideo()`；已經 `ready` 的不顯示載入條，1.2 秒還沒開始播才補上（`loadBarTimer`）。剛開聲音 3 秒內自己停下來視為被瀏覽器擋下（`showBlocked()`）。
- 每秒核對 `phase` 與播放器實際狀態（`outOfSync`）：影片在播、畫面卻是暫停／idle，連續兩次就改回 playing，避免漏掉狀態通知時動畫整首不動。
- 播放器失效（嵌入框空白）：`getPlayerState()` 會停在舊值、`getCurrentTime()` 會自己往前推算，不能用來判斷；改看嵌入框有沒有繼續送 `message`（`lastPlayerMsg`，正常約 1 秒一次），播放中 8 秒沒有就 `rebuildPlayer()`。測試：`player.getIframe().src = "about:blank"`。
- 伺服器要在黑色視窗顯示文字一律用 `note()`，不要用 `console.log`：使用者點到視窗進入「選取」模式時，寫字的程式會整個停住。
- 影片 20 秒還在緩衝：`watchAutoplay` 的 `slowVideoTimer` 呼叫 `startVideo(retry + 1)` 自動重新載入，最多 `VIDEO_RETRIES`（2）次，之後才停下請使用者按 ▶。
- 測試播放可用 Chrome DevTools Protocol（無頭 Chrome `--remote-debugging-port`），讀 `phase`、`player.getPlayerState()`、`player.getCurrentTime()`；加 `--autoplay-policy=document-user-activation-required` 並用程式呼叫 `playSong()` 可重現被擋的情況。

## 動態效果與載入條

- 沙漏 `#hourglass`（右邊音箱頂面中央，約 x 882–942、y 292–412）：`app.js` 的 `hourglass` 物件每 250 ms 讀 `getCurrentTime()/getDuration()` 畫沙；`playSong()` 設 `fresh`，真的開始播（PLAYING 且不在預先載入）才 `flip()`，暫停後繼續不會再翻。
- 隱藏文字（`settings.scene`、勾選框 `#optScene`）：`body.scene-only` 用 CSS 收起文字並放大客廳，播放列只留圖示按鈕（上一首、播放、下一首、👁），要調設定就按 👁 回一般畫面（使用者決定不放完整播放列）；`scene-awake` 時（滑鼠、鍵盤動作後 3 秒，滑鼠停在按鈕上就不收）或 ▶ 有 `nudge` 時才顯示。照片上方接 `img/room-top.jpg`（2456×384，木線板＋古典石膏雕花天花板，取自使用者提供的設計圖、牆面顏色已漸變到和 `room.jpg` 上緣一致，只在這個模式用；視窗更高時整個場景放大補滿），燈球暗幕與吊線也往上延伸。新增會顯示文字的元件時，要一併加進這裡的隱藏清單。
- 舞廳燈球（`settings.disco`、勾選框 `#optDisco`）：鏡面球用 canvas 畫（`discoBall`，約 30 fps，只在勾選時跑），彩色光點是 `#discoSpin` 裡 JS 產生的 `<i>`，用 CSS 旋轉；大小以 `--W`（客廳圖寬）計算。
- 唱片旋轉：`.vinyl`（溝紋反光，clip-path 讓開唱臂）＋`.disc`（標籤）。唱片蓋倒影 `.lid-ref`：共用 `.vinyl-shine`／`.disc-label` 和同一個 `spin` 動畫，所以同步；`matrix` 把它壓成倒影橢圓並上下翻轉，看起來反方向轉。真空管 `.tube.t1–t4`，`::after` 是外圍暖光。這些只在 `.stage.playing` 時動（唱片在簡介時慢轉）；系統關閉動畫（prefers-reduced-motion）時全部停止。
- 喇叭震動 `.woofer`（左）與 `.woofer.w2`（右，用 clip-path 裁掉被沙發擋住的部分）；冒煙 `.steam.s1–s3`（s3 是茶壺嘴；s4 隨前面那杯一起拿掉）。
- 載入條 `showLoading(預估秒數, 說明)`／`hideLoading()`：語音與影片都沒有真正進度，百分比往 99% 慢慢爬並顯示已等秒數。語音 90 秒逾時改用瀏覽器語音（背景繼續產生），影片 20 秒沒開始就收起並請使用者按 ▶。

## 音控

- 新增按鈕或選項時，在 `voice.js` 的 `COMMANDS` 加一列（中英文說法都要；第一個是顯示名稱）；開關類加 `SW`，帶數字或名稱的放 `PARAMS`。指令一覽視窗由這兩張表產生。試算表類別（分頁名稱）是解析時動態加入，不要寫死。
- 比對前用 `norm()` 轉小寫、去標點、**繁轉簡**（`foldHan()`，表在 `public/t2s.js`，由 OpenCC 產生）；指令、規則照樣用繁體寫，正規式要用 `RX()` 建立才會一起轉。`scan()` 由左到右取最長的說法，英文要整個單字。要拿使用者原本說的字（例如搜尋文字）用 `tail()`。介面上的按鈕名稱由 `LABELS` 自動加成說法。
- 邊放歌邊聽，過濾在 `accept()`：有聲音時指令要佔整句 70% 以上、和正在念的簡介稿相同就忽略；「黑膠」開頭（`WAKE`）跳過比例限制。
- 有音樂時辨識常等不到最後結果，所以暫定文字停住 0.8 秒（歌名、數字、沒說開關的 1.5 秒）就執行，然後 `restart()` 重開一段。
- 確認與訊息一律用 `ask()`（回傳 Promise）／`tell()`，不要用原生 `confirm`／`alert`：會卡住網頁，音控按不到。對話框關閉後要做的事用 `onClosed()`，不要用 `close` 事件（偶爾不會送來）。會刪除或覆寫資料的指令要經過 `askFirst()`（15 秒自動取消）。
- 音量是 `settings.volume`（null＝沒調過，照播放器自己的），靜音用音量 0；播放器的 `mute()` 留給預先載入。
- 類別清單 `#catMenu`（「類別選單」）：原生 select 不能只用聲音打開（`showPicker()` 要使用者動作），所以另做 popover；編號只在清單開著時有效。類別的其他說法放 `i18n.js` 的 `CAT_SAY`。
- 影片放大：`setVideoBig()` 只切換 `body.video-big`（CSS 填滿網頁），不要搬動或重建 iframe，影片會重新載入；`applyVideoBig()` 由 `setPhase()` 呼叫，只有 playing／paused 才放大。
- 同義字：使用者改過的說法存在 localStorage `vinyl.synonyms`（只存改過的功能），`buildAliases()` 套用；`c.def0` 是預設。類別也在同義字視窗裡（`catCmds()`，id 是 `tab:`＋gid）。
- 同義字同步：`vinyl.synonyms` 每筆有改動時間 `t`，只有 `t` 沒有 `zh`／`en` 表示還原成預設（不要刪掉，否則別台的舊資料會跑回來）；合併在 `google.js` 的 `mergeItems()`，以後改的為準。`vinyl.synOwner` 是這份同義字屬於哪個帳號，換帳號時收到 `vinyl.synonyms@帳號`，不混在一起。測試用 `GOOGLE_MOCK`（假 Google 伺服器網址）與 `VINYL_CONFIG`（另一個設定檔），不要動使用者的 `config.json`。
- 關機、關閉程式：`askPower()` 先問，`strict` 期間只說「確定」不算，要說「確定關機」「確定關閉」。伺服器 `/api/shutdown`（60 秒）、`/api/shutdown-cancel`、`/api/quit`；測試一定要加環境變數 `POWER_DRY=1`。
- 全螢幕由伺服器 `/api/f11` 按真的 F11（檢查 Host／Origin／`X-Vinyl`），失敗才改成等使用者點一下。
- 測試：主控台 `voiceRun("燈球開")` 執行、`voiceParse("…")` 只看解析、`voiceLog()` 看最近聽到什麼；自動測試用假的 `SpeechRecognition`。

## 多語言

- 介面文字一律用 `tr("key", {參數})` 取，新增字串要在 `i18n.js` 的 `T` 補齊三種語言；HTML 用 `data-i18n`（文字）、`data-i18n-html`、`data-i18n-title`、`data-i18n-ph`（placeholder）、`data-i18n-label`（簡介框標題，CSS 用 `attr(data-label)`）。`applyI18n()` 重套全部文字並重建下拉選單。
- 類別（分頁名稱）顯示一律走 `catName()`：英文介面查 `i18n.js` 的 `CAT_EN`，簡中用 `foldHan()`，沒列的照原名；`settings.sheets[].name` 保持試算表原名。`CAT_EN` 已預先列了常見類別（爵士樂、藍調、兒歌、電影配樂…），使用者新增沒列到的分頁時再補。`applySheets()` 會比對上次的 `settings.sheets`，新出現的分頁用 `sheetNewTabs` 提示（第一次載入不提示）。
- 設定：`settings.uiLang`（介面）、`settings.introLang`（"ui" 跟介面、"song" 跟歌曲分類、或指定代碼；英文介面一律英文，不看這個設定）、`settings.langFilter`（今晚曲目篩選，"" 全部、"none" 未分類）。
- 介面語言有兩個選單：畫面左上角 `#uiLangQuick` 和設定裡的 `#setUiLang`，都走 `setUiLang()`，由 `applyI18n()` 同步。
- 英文專用欄位 `backgroundEn`／`introEn`（試算表 N、O 欄「背景（英文）」「簡介稿（英文）」）：`introScript()` 在 lang 為 en 時優先用，`showInfo()` 在英文介面顯示英文背景。
- 舊版代碼 zh-TW／zh-CN／yue 在載入時（`OLD_ZH`）自動轉成 zh；中文歌的簡介語言跟介面（簡中介面用簡中，其他用繁中）。
- 歌曲欄位 `lang`（代碼）；`introLang` 記錄 AI 稿子的語言：手寫稿不標、一律照用；有標且跟這次簡介語言不同時，改用 `INTRO_TEMPLATES` 自動組成。CSV「語言」欄存 `LANG_SHORT` 的繁中短名稱（例如「中文」「英文」），匯入用 `parseLang()` 認中英文名稱或代碼。
- 語言篩選也決定播放範圍：`inPool` = 有勾選且符合篩選；全選只影響目前顯示的歌。
- 伺服器：`/api/intro` 收 `lang`，`systemPrompt(lang)` 指定寫作語言與長度，回傳多一個 `language`；`/api/tts` 收 `lang`，用 `TTS_STYLES[lang]` 換口音。

## 語音朗讀注意事項

- 新版語音模型（3.8 起）把 `text` 當逐字稿照念，風格要放 `parts[].speech_metadata.style`（`styleOf()`）；不要把指示串進稿子，會被念出來（2026-12-19 實際聽快取證實）。只有 2.x、3.0、3.1 模型（`inlineStyle()`）才用舊的串接格式 `TTS_STYLES`。
- Gemini 語音免費額度（gemini-2.5-flash-tts 每天約 10 次）用完時回 429 quota：伺服器依模型分開記在 `ttsQuotaUntil`（Map），期間不再呼叫那個模型，全部都不能用才回報（快取照用），`/api/tts` 回 `{quota:true, retrySec}`；前端顯示 `ttsQuota` 短訊息並改用瀏覽器語音。
- 快取檔名是 `v2`＋聲音＋風格＋稿子的 SHA-1，改風格或聲音就會重新產生（花額度）。舊格式的快取可能夾著英文指示，只在額度用完或連不上時當備用。
- 模型依序嘗試 `config.ttsModel`（預設 `gemini-3.8-flash-tts`）→ `gemini-3.8-flash-lite-tts` → `gemini-2.5-flash-preview-tts`，每個模型的免費額度分開算。

## 修改後的流程

1. 改 `public/` 的檔案只要重新整理瀏覽器；改 `server.js` 要重啟伺服器（停掉原本的 node 再 `node server.js`）。
2. 檢查語法：`node --check server.js && node --check public/app.js`
3. 確認伺服器：`curl http://localhost:5178/api/config` 應回傳 `hasKey` 與 `version`。
4. 改到客廳圖片時，先備份原圖到 scratchpad，改完裁切該區域放大檢查。
5. 功能有變就更新 `README.md` 的功能說明；每項使用者看得到的變更都寫進 `CHANGELOG.md` 的「未發佈」段，分「新功能」「變更」「修正」。版本紀錄只寫在 CHANGELOG，README 只放連結。
6. 測試播放、存檔用無頭 Chrome，並攔下 `/api/sheet/write`，不要寫進使用者真正的試算表。

## 版號與發佈

- 版號在 `package.json` 的 `version`，伺服器啟動時讀取，顯示在播放列右側和設定視窗。使用者沒說要升版就不要動。
- 發佈流程：
  1. `package.json` 與 `package-lock.json`（兩處）改版號；`CHANGELOG.md` 的「未發佈」內容移到 `## [X.Y.Z] - 日期`，留下空的「未發佈」段，檔尾的比較連結也要補。
  2. commit → `git tag -a vX.Y.Z -m "vX.Y.Z"` → `git push origin main --follow-tags`。
  3. `gh release create vX.Y.Z --verify-tag --title "vX.Y.Z 標題" --notes-file 檔案`，內容取自 CHANGELOG 該版。
  4. 請使用者重開 `start.bat`：版號在伺服器啟動時讀取，只重新整理網頁仍會顯示舊版號。
- `gh` 不是每台電腦都有，先用 `gh auth status` 確認。剛裝好時 PATH 可能還沒更新，改用 `C:\Program Files\GitHub CLI\gh.exe`。沒裝或沒登入時，給使用者預填的 `https://github.com/jamesldswang/vinyl-concert/releases/new?tag=…&title=…&body=…` 連結自己按發佈；不要取出 git 存的憑證來用。
- 推送與發佈前先問使用者，除非使用者已經明確要求發佈。

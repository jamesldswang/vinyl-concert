# 版本紀錄

黑膠音樂會各版本的變更，新的在上面。日期是該版本標籤的日期。
版號規則：新功能升中間的數字（1.8 → 1.9），小調整與修正升最後的數字（1.8.2 → 1.8.3）。

## [未發佈]

## [1.10.2] - 2026-12-19

### 變更
- 簡介念完到音樂開始的停頓從 1.5 秒縮短為 0.3 秒
- 簡介時已經預先載入好的歌，開始播放時不再跳出載入條

## [1.10.1] - 2026-12-19

### 變更
- 「隱藏文字」的天花板換成古典石膏雕花設計

## [1.10.0] - 2026-12-19

### 新功能
- 右邊音箱上新增沙漏：每首歌開始時翻過來漏沙，看得出還剩多久；滑鼠停在上面會顯示剩餘時間
- 播放列新增「隱藏文字」：收起所有文字，只留整個客廳場景，上方補上牆面與木樑天花板；動一下滑鼠會出現播放按鈕，按 👁 或 Esc 恢復

### 變更
- 唱片蓋上的倒影會跟著唱片同步轉（鏡中影像，所以方向相反）

## [1.9.1] - 2026-12-19

### 修正
- 歌單資料夾裡找不到 CSV 檔時，整個伺服器會當掉；現在會顯示「找不到檔案或資料夾」

## [1.9.0] - 2026-12-19

### 新功能
- 試算表歌單改用類別：每次載入所有分頁，新增、改名、刪除分頁都會自動跟上；可選全部或單一類別
- 新增歌曲時可選要放進哪個類別
- 念簡介時在背後靜音預先載入歌曲，簡介結束或跳過後很快就能播放

### 變更
- 存回試算表時只寫回有改過的分頁
- 唱片旋轉更明顯，真空管播放時更亮
- 移除依星期幾挑分頁的「📅 今天」

### 修正
- 音樂在播、畫面卻可能停在「暫停」，造成唱片、喇叭、真空管不動；現在會自動恢復

## [1.8.3] - 2026-12-18

### 修正
- AI 簡介常顯示「Gemini 目前忙碌」：更換已停用的備援模型，主模型 25 秒沒回應就改用輕量模型

## [1.8.2] - 2026-12-18

### 修正
- YouTube 播放器沒載入成功時，會一直停在「正在載入影片」、不會自動重新載入

## [1.8.1] - 2026-12-18

### 修正
- 沒設定 Google 試算表時，「今晚曲目」上方仍出現空的分頁選單

## [1.8.0] - 2026-12-17

### 新功能
- Google 試算表歌單：依分頁載入（可自動選當天的分頁），透過 Apps Script 寫回（可經 Cloudflare Worker 轉發）
- 喜好度 H／M／L，以及「M 以上」這類篩選

## [1.7.3] - 2026-12-15

### 變更
- 客廳瓷盤放大；蜜金棗改成透明雪花糖果紙包裝、放大兩倍，和煎餅一起放在盤上

## [1.7.2] - 2026-12-15

### 新功能
- 影片載入超過 20 秒自動重新載入（最多 2 次）

### 變更
- 客廳拿掉一杯茶，煎餅改放在小瓷盤上

## [1.7.1] - 2026-12-15

### 變更
- 隨機播放一輪不重複：沒播過的優先，第一首也隨機
- Gemini 語音額度用完時，改顯示簡短說明並直接改用瀏覽器語音

## [1.7.0] - 2026-12-15

### 新功能
- 畫面左上角新增 🌐 介面語言選單

### 變更
- 歌曲語言的繁中、簡中、粵語合併為「中文」，其他選項附原文名稱（如英文（English））

## [1.6.1] - 2026-12-15

### 變更
- 歌單範本 `歌單範本.csv` 加上「語言」欄

## [1.6.0] - 2026-12-15

### 新功能
- 介面可切換繁中／簡中／英文
- AI 簡介與語音朗讀支援繁中、簡中、英文、日文、韓文
- 歌曲可標語言分類並依語言篩選播放，CSV 多一欄「語言」

## [1.5.0] - 2026-12-15

### 變更
- 茶几換上洛神花茶，並加上花生薄煎餅與小包裝金棗

## [1.4.1] - 2026-12-15

### 變更
- 左音箱上的基督像相框改成與音箱正面平行

## [1.4.0] - 2026-12-15

### 新功能
- 舞廳燈球（播放列勾選）
- 右邊音箱也會震動，茶壺與前面那杯茶冒煙
- 載入較久時顯示「音樂準備中」百分比進度條；語音超過 90 秒改用瀏覽器語音，影片 20 秒沒開始提示按 ▶

### 變更
- 象棋改為白色棋身紅黑字、左牆掛天燈照片、左音箱上放基督像小相框

## [1.3.1] - 2026-12-14

### 修正
- 簡介念完後若瀏覽器擋下自動播放，會提示「請按 ▶ 開始」並讓播放鍵閃爍，不再顯示播放中卻沒聲音

## [1.3.0] - 2026-12-14

### 新功能
- 歌單資料夾：直接讀寫 Google 雲端硬碟裡的 `黑膠音樂會歌單.csv`（路徑可在設定修改）
- 新增／編輯歌曲儲存後，可一鍵存進資料夾

## [1.2.1] - 2026-12-14

### 變更
- 今晚曲目清單改成深色胡桃木風格，和外框一致

## [1.2.0] - 2026-12-14

### 新功能
- 亮度調整滑桿；播放列顯示版本號

### 變更
- 外框與牆上畫框改暗色系

### 修正
- 語音偶爾把風格指示（「以台灣口音的國語…」）也念出來

## [1.1.0] - 2026-12-13

### 新功能
- Gemini 自然語音
- 復古海報風格單頁、寫實客廳布景
- 曲目可勾選與收放，播放列可折疊

## [1.0.0] - 2026-12-13

### 新功能
- 第一版：歌單、播放前簡介、循環、CSV 匯入匯出、AI 產生簡介

[未發佈]: https://github.com/jamesldswang/vinyl-concert/compare/v1.10.2...HEAD
[1.10.2]: https://github.com/jamesldswang/vinyl-concert/compare/v1.10.1...v1.10.2
[1.10.1]: https://github.com/jamesldswang/vinyl-concert/compare/v1.10.0...v1.10.1
[1.10.0]: https://github.com/jamesldswang/vinyl-concert/compare/v1.9.1...v1.10.0
[1.9.1]: https://github.com/jamesldswang/vinyl-concert/compare/v1.9.0...v1.9.1
[1.9.0]: https://github.com/jamesldswang/vinyl-concert/compare/v1.8.3...v1.9.0
[1.8.3]: https://github.com/jamesldswang/vinyl-concert/compare/v1.8.2...v1.8.3
[1.8.2]: https://github.com/jamesldswang/vinyl-concert/compare/v1.8.1...v1.8.2
[1.8.1]: https://github.com/jamesldswang/vinyl-concert/compare/v1.8.0...v1.8.1
[1.8.0]: https://github.com/jamesldswang/vinyl-concert/compare/v1.7.3...v1.8.0
[1.7.3]: https://github.com/jamesldswang/vinyl-concert/compare/v1.7.2...v1.7.3
[1.7.2]: https://github.com/jamesldswang/vinyl-concert/compare/v1.7.1...v1.7.2
[1.7.1]: https://github.com/jamesldswang/vinyl-concert/compare/v1.7.0...v1.7.1
[1.7.0]: https://github.com/jamesldswang/vinyl-concert/compare/v1.6.1...v1.7.0
[1.6.1]: https://github.com/jamesldswang/vinyl-concert/compare/v1.6.0...v1.6.1
[1.6.0]: https://github.com/jamesldswang/vinyl-concert/compare/v1.5.0...v1.6.0
[1.5.0]: https://github.com/jamesldswang/vinyl-concert/compare/v1.4.1...v1.5.0
[1.4.1]: https://github.com/jamesldswang/vinyl-concert/compare/v1.4.0...v1.4.1
[1.4.0]: https://github.com/jamesldswang/vinyl-concert/compare/v1.3.1...v1.4.0
[1.3.1]: https://github.com/jamesldswang/vinyl-concert/compare/v1.3.0...v1.3.1
[1.3.0]: https://github.com/jamesldswang/vinyl-concert/compare/v1.2.1...v1.3.0
[1.2.1]: https://github.com/jamesldswang/vinyl-concert/compare/v1.2.0...v1.2.1
[1.2.0]: https://github.com/jamesldswang/vinyl-concert/compare/v1.1.0...v1.2.0
[1.1.0]: https://github.com/jamesldswang/vinyl-concert/compare/v1.0.0...v1.1.0
[1.0.0]: https://github.com/jamesldswang/vinyl-concert/tree/v1.0.0

# 紅包汽球抽起來｜免登入同步版

- [首頁](https://staney41011.github.io/red-envelope-lucky-draw/)
- [控制台](https://staney41011.github.io/red-envelope-lucky-draw/control/)
- [投影](https://staney41011.github.io/red-envelope-lucky-draw/projection/)

手機、電腦直接開啟，不需登入、密碼或跳轉。選姓名、獎區，填寫商品／手收／獎金，按「加入待抽」，再按「開出下一包」。三項明細顯示於待抽、開獎主畫面與最近紀錄（兩端同步）。金額支援千分位，既有缺欄資料顯示「—」。

## 資料及權限

依使用者確認，公開 /liveState 的待抽、目前結果與最近 8 筆紀錄允許顯示商品、手收、獎金。任何取得網址或資料庫位置的人都可查閱及修改公開操作資料。原有 65 筆完整歷史 /drawState、長期紀錄 /protectedDraws 與完整明細 /protectedSubmissions 仍不得匿名讀取，保留原本的管理權限；新明細與開獎結果仍另行歸檔。2026-12-02 已依相同抽獎 ID 補回公開最近 8 筆及當次結果的原始明細，不變更獎池。

手機與電腦的姓名、獎區選擇互不干擾；ETag 條件更新避免併發覆蓋。斷線停止操作、恢復後同步。清除待抽及畫面不回補已抽出的紅包。完整歷史透過 Firebase 管理介面查閱；匯出公開紀錄僅包含 /liveState。

## 維護

Firebase 專案 red-envelope-lucky-draw-2026（asia-southeast1）。
正式頁面：control/index.html、projection/index.html；共用 site/open-storage.js、site/open-core.js、site/redesign.css。資料庫規則 database.rules.json。GitHub Pages 從 main 部署。
測試：npm run check、npm test；tests/browser-redesign.test.mjs 使用 Playwright、隔離模擬 Firebase，涵蓋明細顯示、同步、併發、歸檔及斷線。測試不消耗正式獎池。

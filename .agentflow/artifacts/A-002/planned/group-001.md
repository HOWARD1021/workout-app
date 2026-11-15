# 任務組 G01：帳號偏好與新訓練預設

## T01

依核准設計實作每帳號持久化的 workout preferences JSON，至少包含 `defaultRestSeconds` 和 `defaultTemplateId`。建立每帳號一列、以 user ID 為主鍵／外鍵的 D1／Drizzle schema 與 `drizzle/0012_workout_preferences.sql` migration，透過 Better Auth 驗證的 API 讀寫，並以伺服器 session 的 user ID 作為唯一資料範圍。新增可從使用者選單進入的設定介面，且設定頁明確儲存才更新帳號預設。休息秒數 API 僅接受 30、60、90、120、180 這些正整數；模板 ID 只可指向本人擁有或可用的公開模板。新訓練在未明確指定模板時載入偏好模板的動作及順序，並使用偏好休息秒數；當次明確選擇優先。無偏好、API 讀取失敗或模板無效時，安全回退到空白訓練及 90 秒。不要改寫現有 active workout 復原格式或 Better Auth session／cookie 語意。

先檢查目前工作樹與最新專案規則。保留任務開始時存在的所有修改；特別避免覆蓋 `WorkoutLogger.tsx`、layout、log 頁及其測試中的既有使用者修改。若新增整合必須碰到這些檔案，先在結果中列出重疊並停止該部分，不可丟棄或重寫既有內容。

完成後補充 API 帳號隔離、唯一 user ID、缺省／非法值、跨登入保存、模板所有權、模板順序與明確覆寫的測試。執行 `npm run typecheck`、`npm test`、`npm run lint`，更新 `package.json` 的本機 D1 初始化命令及 `DEPLOYMENT.md` 的 migration 指引；在本機 D1 驗證 migration 和設定讀寫。不要部署或執行 remote D1 migration。

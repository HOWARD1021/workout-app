# 執行追蹤

目標：讓使用者設定的預設休息秒數與訓練模板隨帳號保存，並在新訓練時套用。原因：目前休息預設值為客戶端固定值，無法跨登入保留。

總狀態：TODO — 0/1 項完成。

## Tasks

- [TODO] T-01 — 建立帳號訓練偏好設定並套用於新訓練

  - 來源：A-002 使用者原始請求；設計：[design.md](design.md)。
  - 範圍：D1／Drizzle 偏好 JSON 與 `drizzle/0012_workout_preferences.sql` migration、以登入帳號隔離的讀寫 API、本機初始化與部署 migration 指引、設定入口、休息秒數及預設模板套用。
  - 邊界：沿用訓練模板作為動作清單及排序；不改 Better Auth cookie／session 語意，不取代既有模板功能，不改目前 active workout 復原格式。
  - 驗收：AC-1 至 AC-6；維護 INV-1 至 INV-4。
  - 依賴：無。
  - 檢查：`npm run typecheck`、`npm test`、`npm run lint`、本機 D1 migration 及登入流程手動檢查。
  - 證據：待執行後更新。

## Recovery

更新：2026-11-15。

目前項目：T-01 尚未開始；任務已準備，沒有 worker 或執行程序。

最後確認：以現有資料表、模板 API、WorkoutContext 和 UserMenu 為任務邊界。`src/contexts/WorkoutContext.tsx` 與 `src/components/UserMenu.tsx` 目前沒有未提交修改；其他現有使用者修改仍須保留。

阻擋：本輪準備檔已暫存，但 commit 被 `.git/hooks/pre-commit` 擋下；hook 呼叫的 `/Users/howard/.agents/skills/agentflow/scripts/devlog-guard.js` 不存在。未繞過 hook。`main` 比 `origin/main` 領先 17 個 commits，因此沒有推送。

下一步：修復或核對 pre-commit hook，再提交僅本輪準備檔；保留未提交的應用程式修改。之後重新執行 queue status，確認 target 狀態後再執行 run。production D1 migration 狀態尚未核對，部署仍不在本任務範圍。

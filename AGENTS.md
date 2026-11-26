# Agent Notes

擁有者的主代理須在工作階段開始時，透過支援的技能探索載入並遵循 agentflow，尊重明確的停用指示。若無法取得技能，請回報；不得假設路徑或自行安裝。受委派代理只執行指派工作，不啟動 agentflow。

所有專案代理與審查者在工作或審查前，須讀取已解析 agentflow 技能的 `references/project-rules.md` 或主代理提供的完整原文，再讀取 `.agentflow/rules.md`（若存在）。無法取得共用基準時，回報缺漏並延後共用紀錄寫入與不變條件／審查驗收；可繼續獨立且已授權的工作。讀取規則不會啟動 agentflow。

This project deploys to Cloudflare Workers through OpenNext. Treat these notes as
operational invariants before changing, diagnosing, or deploying production code.

## Production

- Canonical production URL: `https://workout-app.ms04626730.workers.dev`
- Cloudflare Worker script: `workout-app`
- Cloudflare D1 database: `workout-db`
- The legacy custom domain `louvrerobbery.uk` is retired. Do not use it for user
  verification, OAuth callbacks, or canonical links.
- A `pages.dev` hostname can appear in Cloudflare DNS or diagnostics, but it is
  not the canonical production URL for user verification.

## Deploy

- Use `npm run deploy:cf` or `npm run deploy`.
- Do not run `wrangler pages deploy .open-next`; `.open-next` is a Cloudflare
  Worker bundle, not a Pages static output.
- Apply required remote D1 migrations before deploying code that depends on new
  tables or columns.
- Keep the `BETTER_AUTH_URL` Worker secret and the Google OAuth authorized
  redirect URI aligned with the canonical production URL.
- Do not commit Cloudflare tokens, Better Auth secrets, or other credentials.

## Post-Deploy Verification

Verify the canonical Worker URL:

```bash
curl -I https://workout-app.ms04626730.workers.dev/
curl -i https://workout-app.ms04626730.workers.dev/api/health
curl -i https://workout-app.ms04626730.workers.dev/api/goals/review
```

Unauthenticated protected endpoints should return `401`, not `500`.

## UI & Design Philosophy (Gamified "Impeccable" Style)

This project adopts a highly gamified, "Duolingo-style" interface design philosophy for its celebratory and core workout components. Treat these principles as invariant when maintaining or creating new UI:

- **Thick 3D Borders & Shadows:** Interactive elements (buttons, cards) must feel tangible. Use solid, thick borders (`border-[3px]` or `border-[4px]`) combined with prominent bottom shadows/borders (e.g., `border-b-[6px]` or `shadow-[0_6px_0_color]`) to create depth.
- **Vibrant & Semantic Colors:** Rely on high-contrast, fully saturated colors.
  - Green (Success/Action): `#58CC02`
  - Yellow (Volume/Warning): `#FFC800`
  - Blue (Time/Duration): `#1CB0F6`
  - Orange/Gold (PRs/Achievements): `#FF8C42` / `#FFD700`
- **Typography:** Display headings should be massive (`text-4xl` to `text-[40px]`), `font-black`, and often utilize CSS text-stroke (`WebkitTextStroke`) and heavy drop shadows to stand out against colorful backgrounds.
- **Card Structures (Split-Tone):** Major milestone cards (like `WorkoutComplete`) avoid being just flat white. They use a split structure: a vibrant gradient top-half (e.g., Mint Green) that blends with the page background, and a structured white bottom-half for dense numerical data.
- **Motion & Joy:** Loading states and transitions should be fluid. Always incorporate Lottie animations (e.g., confetti) and the mascot (`DuckDepositTank`) when the user completes a task or achieves a PR.

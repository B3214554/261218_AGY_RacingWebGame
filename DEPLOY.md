# Apex Circuit 3D — 免費公開部署指南

本專案為 **100% 純靜態前端 + WebRTC（PeerJS）多人連線**，不需要任何後端伺服器，可以永久免費部署並分享網址給朋友一起開房競速！

---

## 方式一：Netlify Drop（最快速，免指令 10 秒上線）

1. 開啟瀏覽器前往 [https://app.netlify.com/drop](https://app.netlify.com/drop)。
2. 直接把整個專案資料夾（`C:\Users\SCE\Desktop\1218`）拖曳進網頁中的虛線框框。
3. 等待約 5～10 秒，Netlify 就會給你一個公開的 `https://xxxx.netlify.app` 網址。
4. 點開網址 → 切到「多人開房連線」→ 建立房間 → 按「複製邀請連結」貼到 LINE / Discord 給朋友（電腦或手機皆可直接點開加入）！

---

## 方式二：GitHub Pages（永久免費固定網址 + 自動部署）

專案已經內建 `.github/workflows/deploy.yml` 自動部署腳本：

1. 到 [GitHub](https://github.com/new) 建立一個新的 **Public** Repository（例如命名為 `apex-circuit-3d`）。
2. 在專案資料夾打開 PowerShell 執行以下指令（把 `<你的帳號>` 換成你的 GitHub 帳號）：
   ```powershell
   git init -b main
   git add .
   git commit -m "Deploy Apex Circuit 3D multiplayer"
   git remote add origin https://github.com/<你的帳號>/apex-circuit-3d.git
   git push -u origin main
   ```
3. 回到 GitHub Repository 頁面 → **Settings** → 左側 **Pages** → **Source** 選擇 **GitHub Actions**。
4. 等待約 30 秒部署完成，就能透過 `https://<你的帳號>.github.io/apex-circuit-3d/` 永久遊玩與開房邀請朋友！

---

## 多人連線小提醒

- **房間人數**：每間房間為 **2～6 位真人玩家（不補 AI）**，需至少 2 人加入大廳，房主的「開始多人競賽」按鈕才會啟用。
- **邀請連結**：大廳點「複製邀請連結」會產生帶 `?room=XXXX` 的網址，朋友點開就會自動填入房號。
- **網路環境**：多人連線採用 WebRTC P2P；若少數公司／校園防火牆封鎖 UDP 導致無法連線，改用手機 4G/5G 網路即可順利直連。

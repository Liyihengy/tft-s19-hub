# 云顶 S19 冲分终端 · 双通道云端热更新壳

零构建依赖的手机端动态壳工程，一次部署到 Netlify 后即可实现：
- **数据热更新**：对话更新 Google 表格 `TFT_S19_Meta_DB` → 全员刷新自动同步。
- **界面/样式/交互热更新**：对话生成新版 HTML 上传至 Google Drive `TFT_S19_App_Releases` 文件夹并切换表格版本号 → 全员刷新直接重置样式，无需再碰 GitHub！

## 一次性部署到 Netlify（约 20 秒完成）

1. 将本压缩包解压后的所有文件上传到你的 GitHub 仓库根目录（确保 `package.json` 和 `netlify.toml` 在最外层）。
2. 登录 [app.netlify.com](https://app.netlify.com) → **Add new site → Import an existing project → GitHub**，选择你的仓库。
3. Netlify 会自动识别 `netlify.toml` 配置，直接点击 **Deploy** 即可（零第三方 npm 包安装，秒级构建）。
4. 确保你的 Google Drive 文件夹 `TFT_S19_App_Releases` 已开启「知道链接的任何人可查看」权限。

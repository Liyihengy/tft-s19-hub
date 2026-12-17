========================================
S19 冲分终端 v2.7 · 全自动同步部署说明
========================================

【这套方案能干什么】
1. 每天北京时间 08:30 和 20:30，GitHub 云端自动启动无头浏览器：
   - 抓取 TFTAcademy 最新版本（严格只取 S 级、A 级，以及 X 级里的 A 级）
   - 抓取 TFTable 钻石+ 实时均名、吃鸡/前四占比、主流构筑、高分段变体与负收益避坑装备
   - 按核心弈子重合度自动配对，算出两站差异点，写入 data/meta_live.json
2. 内置熔断保护：如果对方网站改版或临时拦截导致抓取不全，自动中止写入、保留昨日有效数据。
3. data/meta_live.json 更新后，Netlify 会在 15 秒内自动部署到你的手机网页，零手动干预。

【一次性部署步骤（约 3 分钟）】
第 1 步：把压缩包解压后的所有文件（注意包含隐藏文件夹 .github）覆盖拖进你现有的 GitHub 仓库根目录，并 Push 提交。
  目录结构应为：
  ├── .github/workflows/sync-tft-meta.yml
  ├── scripts/sync-meta.mjs
  ├── scripts/set19-zh-dict.mjs
  ├── data/meta_live.json
  ├── package.json
  └── index.html

第 2 步：给 GitHub Actions 开启写入权限（只配这一次）：
  打开你的 GitHub 仓库网页 → Settings → 左侧 Actions → General
  → 拉到最底部 Workflow permissions → 勾选「Read and write permissions」→ 点 Save。

第 3 步：测试首次全自动同步：
  点击 GitHub 仓库顶部的 Actions 标签 → 点左侧「自动同步 S19 云顶数据」
  → 点右侧「Run workflow」按钮跑一次。
  看到绿色对勾后，打开你的手机网址刷新即可！

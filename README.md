# All about Frostmoss

致敬《关于莉莉周的一切》（*All About Lily Chou-Chou*）的静态个人主页。  
采用**左侧可交互控制栏 + 右侧无遮挡封面与文学排版内容区**，参考 [turnfirehunt.github.io](https://turnfirehunt.github.io) 克制的衬线与细线风格，并支持切换「以太蓝 / 宣纸暖白 / 深海夜色」三种主题。

## 为什么不要用编辑器内置预览看？

在 VS Code / Antigravity 等编辑器的内置 HTML 预览框里，出于安全沙盒限制，默认会拦截外部 CSS/JS 脚本，所以你可能会看到纯文字未排版状态。  
正确预览方式：
1. **最简单**：在文件资源管理器里右键 `index.html` → **用 Chrome / Edge 打开**。
2. **推荐本地服务**（用于测试 Bangumi 在线同步等功能）：
   ```bash
   cd all-about-frostmoss
   python -m http.server 8765
   ```
   然后用浏览器打开 `http://localhost:8765`。

> 注：本版已将核心 CSS 内联进 `index.html` 与 `read.html`，并预置了初始 HTML 结构，即便在受限预览里也能保持基础排版。

## 目录结构

```text
all-about-frostmoss/
├─ index.html               # 首页（左侧控制栏 + 右侧封面/个人札记/日常光影/书影音与二次元）
├─ read.html                # 统一阅读页（长文、折叠式科研笔记、AI 对话实录、书影音长评）
├─ data/
│  ├─ content.js            # 站点基础资料、个人札记、日常光影、默认书影音精选
│  └─ imported-shelf.js     # Bangumi / 豆瓣同步导出的书影音数据文件
├─ scripts/
│  └─ sync_media.py         # 命令行同步脚本（Bangumi API v0 / 豆瓣 CSV 或 JSON → imported-shelf.js）
├─ assets/
│  ├─ images/hero-bg.jpg    # 封面背景图
│  ├─ media/                # 存放日常照片和压缩后的短视频
│  ├─ css/                  # style.css / read.css（与内联样式同步保存）
│  └─ js/                   # app.js / read.js
└─ README.md
```

## 日常怎么维护内容（全部在这里看，页面上不放教程字样）

### 1. 修改个人资料与 GitHub 链接
打开 `data/content.js`，编辑 `profile`：
- `githubUrl`：改成你的 `https://github.com/<你的用户名>`
- `bangumiUsername`：可选，填你的 Bangumi 用户名，网页同步弹窗里会自动填入

### 2. 新增「个人札记」
在 `data/content.js` 的 `articles` 数组中添加对象：
- `category` 可选：
  - `study`（学习科研）
  - `essays`（随笔思考）
  - `ai`（AI 对话，配合 `turns: [{ role: "user" | "ai", speaker: "...", paragraphs: [...] }]`）
- 与「书影音与二次元」相关的长评（如《面纱》读后感、《龙餐馆》影评），加上 `inJournal: false`，就不会出现在「个人札记」里重复显示，只在书影音卡片里跳转阅读。

### 3. 上传日常照片与视频
- **照片**：将 `.jpg` / `.webp` / `.png` 放进 `assets/media/`，在 `data/content.js` 的 `lifeLogs` 中填入：
  ```js
  image: "assets/media/5k-1904.jpg"
  ```
- **短视频（< 50MB）**：放进 `assets/media/` 后在 `lifeLogs` 中填入：
  ```js
  videoUrl: "assets/media/sanfeng-clip.mp4"
  ```
- **长视频（如 335MB 的三峰越野原片）**：不要直接传 GitHub！建议二选一：
  1. 用 FFmpeg 压制后再放进 `assets/media/`：
     ```bash
     ffmpeg -i input.mp4 -vcodec libx264 -crf 28 -vf scale=1280:-2 -acodec aac -b:a 128k assets/media/sanfeng-20261004.mp4
     ```
  2. 上传到 **Bilibili**（设为公开或仅自己/链接可见），把 B 站分享里的 `iframe` `src` 填入 `embedUrl`。

### 4. 连接 Bangumi（bgm.tv）与豆瓣（Douban）导入书影音

#### 方式 A：直接在网页上点「同步 / 导入」
点击首页「书影音与二次元」右上角的 **同步 / 导入**：
- **Bangumi 在线导入**：填写 Bangumi 用户名/UID（例如 `sai`），勾选类型（番剧 / 书籍 / 游戏 / 三次元），点击「拉取并导入」，即会通过公开 API `api.bgm.tv/v0` 实时加载封面、评分、状态与短评。
- **豆瓣 CSV / JSON 导入**：使用浏览器插件（如**豆伴** / Douban Export）将你的豆瓣书影音导出为 `.csv` 或 `.json` 文件（豆瓣官方无免登录公开 API，且有反爬限制，导出文件导入是最稳定的方式），在弹窗里选择文件即可解析。
- **永久保存到 GitHub Pages**：浏览器导入会缓存在当前电脑的 `localStorage`；想让所有访客都看到，点击弹窗里的 **「下载 imported-shelf.js」**，用下载的文件替换仓库里的 `data/imported-shelf.js` 再 `git push` 即可。

#### 方式 B：用命令行脚本一键同步（推荐，不受浏览器跨域限制）
```bash
# 同步 Bangumi（1=书籍, 2=动画, 4=游戏, 6=三次元）
python scripts/sync_media.py --bangumi <你的Bangumi用户名> --types 1,2,4,6 --limit 30

# 或从豆瓣导出的 CSV / JSON 生成
python scripts/sync_media.py --douban path/to/douban-export.csv
```
运行完成后会自动覆盖更新 `data/imported-shelf.js`。

豆瓣 CSV 常见自动识别表头：
- 标题：`标题` / `书名` / `片名` / `名称` / `title`
- 类型：`类型` / `分类` / `type`
- 评分：`我的评分` / `评分` / `rating`（1–5 星会自动换算为 10 分制）
- 状态：`状态` / `标记` / `status`
- 短评：`短评` / `评论` / `备注` / `comment`
- 封面 / 链接：`封面` / `cover`，`链接` / `url`

## GitHub Pages 免费容量与限制提醒

- **单个文件上限**：**100 MB**（超过直接 `git push` 会被拒绝；大于 50 MB 就会收到警告）。所以你的 `335 MB` 三峰越野原片无法直接放进 GitHub 仓库。
- **整个站点推荐上限**：GitHub Pages 官方建议站点发布大小不超过 **1 GB**（软限制，且每月带宽上限约 100 GB）。
- **结论**：放文字、代码、几十上百张压缩照片、以及导入几百条 Bangumi/豆瓣书影音记录（走外链封面图）**绰绰有余，几乎不占容量**；但高清长视频一定要走 B 站 / Cloudflare R2 / 图床外链。

## 同步佳明中国训练数据（「我的训练」板块）

站点支持 **3 种更新方式**（均不包含 GPS 坐标与账号密码）：

1. **最稳 · 本地一键双击更新（推荐）**  
   直接双击 `scripts/update_training.bat`：自动调用你本机已登录的 GarminDB（`garmindb_cli.py`）从佳明中国拉取最新活动 → 重新生成 `data/training-data.js` → 自动 `git push` 到 GitHub Pages。无需把佳明密码存到云端。
2. **网页端一键云端同步（GitHub Actions）**  
   - 在 GitHub 仓库 **Settings → Secrets and variables → Actions** 中添加两个 Repository Secrets：`GARMIN_EMAIL`、`GARMIN_PASSWORD`。
   - 为你的浏览器 Token 勾选 `Actions: Read and write`（除了 `Contents: Read and write`）。
   - 之后在网页「我的训练」右上角点 **`同步 / Update` → `立即同步（Update）`**，或等待每晚 23:00（北京时间）自动运行即可。
3. **手动导入 Garmin CSV / JSON**  
   在网页「同步 / Update」弹窗切换到 **`导入导出文件`**，导入从佳明中国网页端导出的活动文件，再点 **`推送到 GitHub`**。

## 网页端一键上传与删除（不用手动去 GitHub 改文件）

首页左侧栏底部有 **「内容管理」** 按钮：
- **本地试用管理模式**：无需配置 Token 即可直接试用发布札记、上传照片（压缩预览）、新增书影音、一键删除，改动保存在当前浏览器 `localStorage`。
- **连接 GitHub 一键发布到线上**：
  1. 打开 GitHub → 右上角头像 → **Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token**。
  2. **Repository access** 选择 **Only select repositories**，只勾选你的主页仓库（例如 `<你的用户名>.github.io`）。
  3. **Permissions → Repository permissions → Contents** 设为 **Read and write**。
  4. 生成后回到网页 → 点击 **「内容管理」** → 填入用户名、仓库名、分支（`main`）与 Token → **「校验并连接 GitHub」**。
  5. Token **只保存在你自己的浏览器 `localStorage` 里，绝不会写进代码仓库**；其他访客打开网页永远看不到管理栏和删除按钮。

## 部署到 GitHub Pages

```bash
cd all-about-frostmoss
git init
git add .
git commit -m "feat: All about Frostmoss homepage"
git branch -M main
git remote add origin https://github.com/<你的用户名>/<你的用户名>.github.io.git
git push -u origin main
```

随后打开仓库 **Settings → Pages**，Source 选择 `main` 分支根目录并保存，1–2 分钟即可访问 `https://<你的用户名>.github.io`。

# AGENTS.md

## 项目核心

Windows 10 Fluent Design 风格的 OBS 直播间背景模板：原生 HTML/CSS/JS 前端 + Node.js 本地配置服务，无框架、无构建步骤。

- Node.js 18.11+；运行依赖 `adm-zip`（应用更新包）与 `ws`（本机 WebSocket 连接）。
- 入口 `src/server.js`（原生 `http`）；路由在 `src/routes/`，静态服务在 `src/middleware/static.js`，配置管理在 `src/config/manager.js`。
- `/` → `public/index.html`（场景页，供 OBS 浏览器源）；`/config` → `public/config.html`（配置页）。
- `public/js/` 为全局脚本，无打包器，依赖 `index.html` / `config.html` 中的加载顺序；新增脚本必须插到依赖项之后。
- 用户配置在 `configs/config.json`，默认模板 `configs/config.default.json`；前者及 `.bak` 已 gitignore，勿提交。
- 图标依赖 Windows 字体 Segoe MDL2 Assets（HTML 实体，如 `&#xE713;`）。
- 场景页必须保持透明背景以配合 OBS 色度键。

## 常用命令

```bash
npm install
npm start             # 生产模式，默认 127.0.0.1:18080，自动打开 /config
npm run dev           # 开发模式：监听 src/，SSE 热重载 public/，不自动开浏览器
npm run check:version # 版本一致性检查
node --check <file.js> # 单个 JS 语法检查
```

- 端口从 `PORT` 或 `18080` 开始，被占用时自动递增尝试最多 10 个（18080-18089）。
- 无测试、无 Lint、无类型检查；提交前至少运行 `npm run check:version` 和改动 JS 的 `node --check`（CI 会用 `git ls-files '*.js'` 全量检查）。

## 关键约定（容易踩坑）

- 服务只监听回环地址并校验 `Host`/`Origin`（防 DNS Rebinding 与跨站写入），不要放宽。
- 配置页修改后约 0.25 秒防抖自动保存；实际快捷键只有 `Ctrl+S`/`Cmd+S`，README/旧文档提到的 `Ctrl+K` 等已失效。场景页始终通过 `/api/widgets/events` 的 SSE 接收配置更新，5 秒轮询仅作断线兜底。
- 配置保存采用 `.tmp` 原子替换并保留 `.bak` 备份，损坏时自动恢复；保持该机制。
- `docs/` 可通过 `/docs/<文件名>` 访问；配置页的「使用说明 / 更新说明 / 第三方许可」弹窗直接读取 `docs/README.md`、`docs/CHANGELOG.md` 与 `docs/THIRD_PARTY_NOTICES.md`，改这些文件会直接影响界面。新增、移除或更换依赖/外部工具时同步更新 `docs/THIRD_PARTY_NOTICES.md` 与关于页「致谢与许可」摘要，并保留 Windows 便携包的 `licenses/Node.js-LICENSE.txt`。
- `nowplaying-cli` 是 GPL-3.0 的独立外部工具，`blivechat` 是 MIT 外部服务，两者均不得打包进本项目；Oopz 为非官方集成，关于页与语音面板页均须保留非官方与商标说明。
- 界面仿制 Windows 10 Fluent Design，但本项目是独立非官方项目：关于页、使用说明与 `docs/THIRD_PARTY_NOTICES.md` 均须保留“与 Microsoft Corporation、Windows 品牌及 OBS Project 无关联，未获其认可或支持”的声明，并注明不包含 Microsoft 的源代码或字体文件。
- 版本号以 `package.json` 为唯一来源；发版需同步 `package-lock.json`、在 `docs/CHANGELOG.md` 增加 `## vX.Y.Z`，且 `config.html` 的 `#app-version` 不能写死。流程见 `docs/RELEASE.md`（Tag 必须打在 `main` 历史上）。
- 自动更新会替换程序文件但保留 `configs/config.json`，只更新 `configs/config.default.json`，失败自动回滚；改更新逻辑时勿破坏保护列表与回滚。
- 发布/启动脚本名含中文（`启动服务器.bat`、`.command`、`.sh`），改脚本时注意编码与行尾。
- 不要给 `<svg>` 赋 `.hidden` 属性（无效）；切换显隐用父元素状态类或 `hidden` 特性 API，圆形播放器按钮使用内联 SVG 保证视觉居中。

## 界面复用与设计约定

- 优先复用：公共控件用 `public/css/w10/components.css` 的 `w10-*` 类与 `public/js/utils/w10-*.js`；配置页/设置页复用 `.config-section-group` / `.config-section` / `.config-label` / `.config-hint` 排版节奏，不另造单页间距包装或控件样式；通用能力先抽公共再接入，不复制粘贴。
- 视觉只用 `public/css/w10/tokens.css` 的 `--w10-*` token（颜色、字号、间距、圆角、描边、动效、阴影），颜色经 `--theme-color` 桥接，不写死颜色；设置项靠字号、颜色、留白区分。
- 圆角默认直角（`--w10-radius-none`），仅滑块、开关等几何必需才用圆形。
- 描边：交互控件 `2px`（`--w10-stroke-width` / `--w10-stroke-width-control`）；`w10-card`、浮层、提示 `1px`（`--w10-stroke-width-thin`）；场景页小组件卡片 `2px * --scene-scale`。状态变化只改颜色/图标/文字，不改边框粗细、圆角与底色；焦点用 `2px --w10-color-focus`。
- 动效：曲线只用 `--w10-ease`/`--w10-ease-out`（`cubic-bezier(0.1, 0.9, 0.2, 1)`）和 `--w10-ease-in`（`cubic-bezier(0.7, 0, 1, 0.5)`）；时长 `80/150/250/350ms`（`faster/fast/normal/slow`），交互反馈用 `fast + --w10-ease`，浮层展开用 `normal + --w10-ease-out`；不写裸 `ease` 或自定义曲线，保留 `prefers-reduced-motion` 降级。
- Tooltip 与描述文本分工：Tooltip（`title` / `data-w10-tooltip`）仅用于纯图标按钮名称、缩写全称、被截断文本等简短标签，不承载操作说明、规则限制、错误、链接或按钮；已有可见文字标签的控件不加 Tooltip；操作说明交给描述文本。默认隐藏、悬停与键盘聚焦触发并支持触屏兜底，统一延迟并自动避让边缘。
- 描述文本（`.config-hint`）常驻显示，尽可能简洁：只保留完成操作必须知道的规则、格式限制与后果，优先一句话；删去重复标签、默认行为和自明操作；保留法律声明与明确数字边界，放在操作前并紧贴关联控件；校验出错时用错误提示临时替换常规描述。

## 详细文档

- 架构、API、配置结构、脚本加载顺序、开发热重载与更新细节：`docs/开发说明.md`
- 面向用户的功能说明与 FAQ：`docs/README.md`（同时由配置页内嵌展示）
- 版本变更记录：`docs/CHANGELOG.md`
- 发布流程与 CI：`docs/RELEASE.md`

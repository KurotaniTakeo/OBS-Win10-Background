<p align="center">
  <h1 align="center">Windows 10 风格 Fluent Design 直播间场景</h1>
  <p align="center">
    一个为 OBS 设计的直播间背景模板，采用 Windows 10 Fluent Design 风格
    <br />
    支持多配置切换、主题色自定义、图标配置等功能
    <br />
    <br />
    <a href="#快速开始"><strong>快速开始 »</strong></a>
    ·
    <a href="#自定义">自定义</a>
    ·
    <a href="#常见问题">常见问题</a>
  </p>
</p>

## 关于项目

一个为 OBS Studio 设计的直播间背景模板，仿制 Windows 10 时期的 Fluent Design 风格 UI，通过内置的配置页面支持外观自定义。

> **非官方声明：** 本项目是独立的非官方项目，与 Microsoft Corporation 及其关联公司、OBS Project 均无关联，未获其认可、赞助或支持。“Windows”“Microsoft”“WinUI”“Segoe”“OBS”等名称、标识与品牌归各自权利人所有。界面风格为独立仿制，不包含 Microsoft 的源代码、字体文件或其他专有资产。

> **注：** 本项目的绝大部分内容由 AI 协助开发

## 功能特性

- Windows 10 Fluent Design 风格界面
- 实时预览与配置同步，支持暂停预览、放大查看和切换预览背景
- 五个小组件可按配置独立设置或跨配置共享，并提供位置冲突提醒
  - **正在播放** 读取 Windows 或 macOS 的媒体信息
  - **直播弹幕** 通过本机 blivechat 显示弹幕、礼物、上舰和醒目留言
  - **语音面板** 显示 Windows 版 Oopz 的语音成员与说话状态
  - **待办清单** 支持完成进度和自动翻页
  - **状态卡片** 支持自定义图标、文字和 Oopz 闭麦联动
- 应用设置独立保存，可调整自动保存、导航、界面效果、字体、图标和服务端口
- 多配置管理：创建、切换、复制、重命名、删除配置
- 自定义主题颜色
- 自定义侧栏背景色、Logo、导航图标、底部图标
- 标题栏显示/隐藏及字体独立设置
- 自动检测端口占用并切换
- 跨平台启动：Windows / macOS / Linux（图标完整显示依赖 Windows 字体 Segoe MDL2 Assets）

## 快速开始

### 从 Release 下载（Windows 推荐）

前往 [GitHub Releases](https://github.com/KurotaniTakeo/OBS-Win10-Background/releases/latest) 下载 `OBS-Win10-Background-v*-win-x64.zip`，解压后双击 `启动服务器.bat` 即可，无需自行安装 Node.js。配置文件保存在解压目录的 `configs/` 下，更新或替换程序时请保留该目录。

### 前置要求（源码运行）

- Node.js 18.11+（推荐最新 LTS 版本）
- OBS Studio 27.0+（推荐最新版本）
- macOS 使用 “正在播放”小组件时需要 [nowplaying-cli](https://github.com/kirtan-shah/nowplaying-cli) 2.0+：`brew install nowplaying-cli`（未安装时配置页会给出下载与安装引导）

### 启动服务器

**Windows：** 双击 `启动服务器.bat`

**macOS：** 双击 `启动服务器.command`（如系统拦截，请右键选择“打开”，或在终端执行 `chmod +x "启动服务器.command"`）

**Linux：** 在终端中运行 `bash 启动服务器.sh`

**通用方式：** 也可以手动执行：
```bash
npm install
npm start
```

服务器启动后会自动打开浏览器进入配置页面。默认端口 `18080`，可在「应用设置」中修改。端口被占用时，从首选端口开始最多尝试 10 个端口。

### 在 OBS 中添加浏览器源

1. 打开 OBS Studio，在场景中点击 **+** 添加 **浏览器** 源
2. 从配置页右侧栏复制 OBS 浏览器源地址并填入 URL，例如 `http://localhost:18080`。右侧栏隐藏时可从顶栏复制。
3. 宽度和高度设置为你的 OBS 画布分辨率（推荐 1920×1080）
4. 建议启用自定义帧速率（60fps）

> **提示：** 保存配置后，OBS 浏览器源会自动更新，无需手动刷新。

### 16:9 直播区域对齐

场景页的侧栏和顶栏会随画布等比缩放，去掉外框后的透明区域始终是 16:9。将直播画面源（游戏捕获、窗口捕获或视频）放在背景源上方，并按下表设置它的位置和大小：

| OBS 画布 | 侧栏宽 | 顶栏高 | 直播画面 X | 直播画面 Y | 直播画面宽 | 直播画面高 |
|---|---:|---:|---:|---:|---:|---:|
| 1920×1080 | 80 | 45 | 80 | 45 | 1840 | 1035 |
| 2560×1440 | 112 | 63 | 112 | 63 | 2448 | 1377 |
| 3840×2160 | 160 | 90 | 160 | 90 | 3680 | 2070 |

- 背景浏览器源的宽度和高度直接填 OBS 画布尺寸，缩放保持 100%。
- 直播画面源不要缩放外框去“盖住”侧栏，按上表精确对齐即可刚好填满透明区域。
- 隐藏顶栏时透明区域的位置和尺寸保持不变，因此切换顶栏不会让直播画面错位。
- 非 16:9 画布会自动居中放置最大的 16:9 透明区域；可在浏览器控制台执行 `SceneLayout.getCurrentLayout().content` 查看实际坐标和尺寸。

## 自定义

所有自定义操作均通过配置页面完成。启动服务器后浏览器会自动打开配置页，也可以手动访问 `http://localhost:18080/config`。各设置页支持独立 URL，可直接访问或刷新，例如 `/config/appearance`、`/config/sidebar`、`/config/titlebar`、`/config/widgets/todo`、`/config/widgets/now-playing` 和 `/config/about`。

### 全局外观

- **主题颜色** — 配置页面标题栏等元素的强调色
- **字体名称** — 全局后备字体
- **显示底部装饰条** — 控制场景页底部横跨整个页面的主题色渐变装饰条

### 侧栏设置

- **侧栏背景色**
- **顶部 Logo 图标** — 可单独开关显隐；单图标位，通过图标选择器选择、更换或恢复默认
- **导航栏图标** — 可单独开关显隐；支持添加、移除和拖动调整顺序，点击卡片可设置或取消场景中的高亮项（允许无高亮），建议不超过 7 个
- **底部图标** — 单图标位，可单独开关显隐，并支持选择、更换或恢复默认

### 标题栏设置

- **显示/隐藏标题栏**
- **窗口标题** — 自定义标题文字
- **独立字体设置** — 标题栏可使用独立的字体和字号
- **标题栏按钮** — 通过开关分别控制最小化、最大化/还原、关闭按钮的显示或隐藏

> **关于 Segoe MDL2 Assets 字体：** 图标使用 Windows 内置的 Segoe MDL2 Assets 字体，采用 HTML 实体格式（如 `&#xE713;`）。Mac 用户需[下载字体](https://aka.ms/SegoeFonts)后安装。参考：[Microsoft Docs](https://learn.microsoft.com/zh-cn/windows/apps/design/iconography/segoe-ui-symbol-font)

## 配置管理

配置页面支持多配置管理，可以创建多套不同的配置方案并随时切换。

- **新建** — 根据默认模板创建配置
- **切换** — 从下拉菜单选择，切换后自动应用
- **复制** — 基于当前配置创建副本
- **重命名** — 修改配置名称（默认配置除外）
- **删除** — 删除配置（默认配置不可删除）
- **保存** — 默认自动保存，可按 `Ctrl+S`（Mac 为 `Cmd+S`）立即保存。关闭自动保存后，也可点击顶栏的「保存更改」

详细设置与外部服务接入方法见[使用说明](docs/README.md)。

## 常见问题

**Q: 配置页面和 OBS 中显示的页面有什么区别？**

A: `/config` 及 `/config/<设置页>` 是配置页面，用于编辑外观设置；`/`（根路径）是 OBS 浏览器源使用的场景页面，只显示背景效果，不显示配置面板。

**Q: 如何在 Mac/Linux 上使用？**

A: 运行对应的启动脚本（`启动服务器.command` 或 `启动服务器.sh`）。配置页缺少 Segoe MDL2 Assets 时会自动回退到内置的 Fluent UI System Icons。OBS 场景图标仍依赖 Segoe MDL2 Assets。macOS 若要使用 “正在播放”小组件，还需安装 `nowplaying-cli` 2.0+（`brew install nowplaying-cli`）。

**Q: 端口被占用怎么办？**

A: 服务器会自动尝试下一个端口（最多尝试 10 次）。也可以通过环境变量指定端口：`PORT=8080 npm start`。

**Q: 配置保存在哪里？**

A: 用户配置保存在 `configs/config.json`，应用设置保存在 `configs/preferences.json`，默认模板在 `configs/config.default.json`。旧版本的配置文件会自动迁移到新位置。

**Q: 如何恢复默认配置？**

A: 在配置页面的「关于」标签页中点击「恢复默认配置」。

## 致谢与许可

感谢所有让本项目得以实现的开放源代码项目、工具与服务。配置页的「关于 → 致谢与许可」中提供了摘要与完整许可弹窗，完整说明见 [`docs/THIRD_PARTY_NOTICES.md`](docs/THIRD_PARTY_NOTICES.md)。

- 随应用分发：`adm-zip`（MIT）、`ws`（MIT）、Node.js 运行环境（MIT，Windows 便携版随附 `node.exe` 与许可文件）
- 可选外部工具与服务：`nowplaying-cli`（GPL-3.0，macOS 独立命令行工具）、`blivechat`（MIT，可选外部弹幕服务），均未随本项目分发
- Windows / Microsoft：本项目为独立非官方项目，与 Microsoft Corporation 及 Windows 品牌无关联，未获其认可或支持；界面为独立仿制，不包含其源代码或字体文件
- Oopz：非官方集成，与 Oopz 官方无关联，未获官方认可或支持
- OBS Studio：独立的开源运行宿主（GPL-2.0），与 OBS Project 无关联，不包含在本项目中
- Segoe MDL2 Assets：Microsoft 提供的 Windows 内置字体，本项目不随附或再分发

## 联系方式

如有问题或建议，欢迎通过以下方式联系：

- 提交 [Issue](https://github.com/KurotaniTakeo/OBS-Win10-Background/issues)
- 发起 [Discussion](https://github.com/KurotaniTakeo/OBS-Win10-Background/discussions)

---

<p align="center">
  如果这个项目对你有帮助，请给个 ⭐️ Star 支持一下！
</p>

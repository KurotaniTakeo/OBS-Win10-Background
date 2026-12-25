/**
 * 模态框和对话框管理 - 处理首次启动、更新说明、重置确认等对话框
 */
const dialogLog = ObsLog.scope("dialog");

class DialogManager {
  static escapeHtml(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  /**
   * 简单的Markdown转HTML转换
   * @param {string} markdown - Markdown文本
   * @returns {string} HTML文本
   */
  static markdownToHtml(markdown) {
    let html = markdown;

    const codeBlocks = [];
    html = html.replace(/```([\s\S]*?)```/g, (match, code) => {
      const placeholder = `@@CODEBLOCK${codeBlocks.length}@@`;
      codeBlocks.push(`<pre><code>${code}</code></pre>`);
      return placeholder;
    });

    const inlineCodes = [];
    html = html.replace(/``([^`]+?)``/g, (match, code) => {
      const placeholder = `@@INLINECODE${inlineCodes.length}@@`;
      inlineCodes.push(`<code>${code}</code>`);
      return placeholder;
    });
    html = html.replace(/`([^`\n]+?)`/g, (match, code) => {
      const placeholder = `@@INLINECODE${inlineCodes.length}@@`;
      inlineCodes.push(`<code>${code}</code>`);
      return placeholder;
    });

    html = html.replace(
      /<segoe_icon>([A-Fa-f0-9]+)<\/segoe_icon>/g,
      (match, code) => {
        return `<span class="segoe-icon-wrapper">&#x${code};</span>`;
      },
    );

    html = html.replace(/^#### (.+)$/gm, "<h4>$1</h4>");
    html = html.replace(/^### (.+)$/gm, "<h3>$1</h3>");
    html = html.replace(/^## (.+)$/gm, "<h2>$1</h2>");
    html = html.replace(/^# (.+)$/gm, "<h1>$1</h1>");

    html = html.replace(/^---$/gm, "<hr>");

    html = html.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
    html = html.replace(/__(.+?)__/g, "<strong>$1</strong>");

    html = html.replace(/\*([^*]+?)\*/g, "<em>$1</em>");
    html = html.replace(/_([^_]+?)_/g, "<em>$1</em>");

    html = html.replace(
      /\[(.+?)\]\((.+?)\)/g,
      '<a href="$2" target="_blank">$1</a>',
    );

    html = html.replace(/^(\d+)\. (.+)$/gm, "<___OL___><li>$2</li>");
    html = html.replace(/^\* (.+)$/gm, "<___UL___><li>$1</li>");
    html = html.replace(/^- (.+)$/gm, "<___UL___><li>$1</li>");

    html = html.replace(/(<___UL___><li>.*?<\/li>\n?)+/g, (match) => {
      return "<ul>" + match.replace(/<___UL___>/g, "") + "</ul>";
    });
    html = html.replace(/(<___OL___><li>.*?<\/li>\n?)+/g, (match) => {
      return "<ol>" + match.replace(/<___OL___>/g, "") + "</ol>";
    });

    // GFM 表格：| 表头 | ... | + | --- | ... | + 数据行
    html = html.replace(
      /(?:^\|.+\|[ \t]*\n\|[ \t]*:?-{2,}:?[ \t]*(?:\|[ \t]*:?-{2,}:?[ \t]*)*\|[ \t]*\n?(?:\|.+\|[ \t]*(?:\n|$))*)/gm,
      (tableBlock) => {
        const rows = tableBlock
          .trim()
          .split(/\r?\n/)
          .map((line) => line.trim())
          .filter(Boolean);
        if (rows.length < 2) return tableBlock;

        const splitRow = (line) =>
          line
            .replace(/^\|/, "")
            .replace(/\|$/, "")
            .split("|")
            .map((cell) => cell.trim());

        const headers = splitRow(rows[0]);
        const aligns = splitRow(rows[1]).map((cell) => {
          const left = cell.startsWith(":");
          const right = cell.endsWith(":");
          if (left && right) return "center";
          if (right) return "right";
          if (left) return "left";
          return "";
        });

        const renderRow = (cells, tag) =>
          cells
            .map((cell, index) => {
              const align = aligns[index] ? ` style="text-align:${aligns[index]}"` : "";
              return `<${tag}${align}>${cell}</${tag}>`;
            })
            .join("");

        const headHtml = `<thead><tr>${renderRow(headers, "th")}</tr></thead>`;
        const bodyRows = rows.slice(2).map(splitRow);
        const bodyHtml = bodyRows.length
          ? `<tbody>${bodyRows
              .map((row) => `<tr>${renderRow(row, "td")}</tr>`)
              .join("")}</tbody>`
          : "";

        return `<table>${headHtml}${bodyHtml}</table>`;
      },
    );

    html = html
      .split(/\n\n+/)
      .map((para) => {
        para = para.trim();
        if (
          para.match(/^<(h[1-6]|ul|ol|pre|hr|code|li|strong|em|table)/i) ||
          para === ""
        ) {
          return para;
        }
        if (para.match(/^<\/?(ul|ol|li)>/i)) {
          return para;
        }
        return "<p>" + para + "</p>";
      })
      .join("\n");

    html = html.replace(/\n{3,}/g, "\n\n");

    codeBlocks.forEach((code, index) => {
      html = html.replace(`@@CODEBLOCK${index}@@`, code);
    });

    inlineCodes.forEach((code, index) => {
      html = html.replace(`@@INLINECODE${index}@@`, code);
    });

    return html;
  }

  /**
   * 对话框 / 通知样式已迁移为静态 CSS（public/css/w10/bridge.css），
   * 由配置页随其他 w10 样式一起加载。保留该方法以兼容既有公共 API。
   */
  static ensureModalStyles() {
    // 静态样式由 config.html 加载的 css/w10/bridge.css 提供
  }

  static createModalShell({
    title,
    maxWidth = "800px",
    maxHeight = "80vh",
    onCloseRequest = null,
  }) {
    DialogManager.ensureModalStyles();

    const modal = document.createElement("div");
    modal.className = "app-modal";
    modal.setAttribute("role", "dialog");
    modal.setAttribute("aria-modal", "true");

    const content = document.createElement("div");
    content.className = "app-modal-content";
    content.style.maxWidth = maxWidth;
    content.style.maxHeight = maxHeight;

    const headerDiv = document.createElement("div");
    headerDiv.className = "app-modal-header";
    headerDiv.innerHTML = `
      <h2>${title}</h2>
      <button class="app-modal-close" type="button" aria-label="关闭">✕</button>
    `;

    const bodyDiv = document.createElement("div");
    bodyDiv.className = "app-modal-body";

    const footerDiv = document.createElement("div");
    footerDiv.className = "app-modal-footer";
    content.appendChild(headerDiv);
    content.appendChild(bodyDiv);
    content.appendChild(footerDiv);
    modal.appendChild(content);
    document.body.appendChild(modal);

    const requestClose = () => {
      if (typeof onCloseRequest === "function") {
        onCloseRequest();
      } else {
        DialogManager.closeModal(modal);
      }
    };

    const closeBtn = headerDiv.querySelector(".app-modal-close");
    closeBtn.addEventListener("click", requestClose);

    modal.addEventListener("click", (e) => {
      if (e.target === modal) {
        requestClose();
      }
    });

    return { modal, content, headerDiv, bodyDiv, footerDiv };
  }

  static closeModal(modal) {
    if (!modal) return;
    modal.classList.add("closing");
    setTimeout(() => {
      if (modal.parentNode) {
        modal.parentNode.removeChild(modal);
      }
    }, 200);
  }

  static getDefaultHelpContent() {
    return [
      "# 使用说明",
      "",
      "## 快速开始",
      "",
      "1. 启动服务器：Windows 双击 `启动服务器.bat`，macOS 双击 `启动服务器.command`，Linux 运行 `bash 启动服务器.sh`",
      "2. 在浏览器中打开配置页（默认 `http://localhost:18080/config`），按需调整外观并保存",
      "3. 在 OBS 中添加 **浏览器源**，URL 填 `http://localhost:18080`",
      "4. 将浏览器源的宽度和高度设置为 OBS 画布分辨率（推荐 1920×1080）",
      "",
      "## 配置页面",
      "",
      "- **全局外观**：主题颜色、全局字体、底部装饰条开关、配置管理",
      "- **侧栏设置**：侧栏背景色、侧栏光晕、顶部 Logo、导航栏图标、底部图标",
      "- **标题栏设置**：显示/隐藏、窗口标题、独立字体与字号、标题栏按钮开关",
      "- **实时预览**：右侧预览卡片可切换透明/黑色/绿幕/浅色背景，也可放大预览",
      "- **应用设置**：自动保存配置与延迟、悬停展开左侧导航、配置页主题色与字体、精简界面效果、配置页图标、语言与服务端口",
      "- **关于**：版本信息、致谢与第三方许可、使用说明、更新说明、检测更新、恢复默认配置",
      "",
      "## 应用设置",
      "",
      "- 应用设置只作用于配置页和本地服务，保存在 `configs/preferences.json`，不会随配置方案切换；本页设置始终立即保存",
      "- 关闭“自动保存配置”后，自动保存延迟设置会收起；用顶栏的“保存更改”或 `Ctrl+S`（Mac 为 `Cmd+S`）保存场景配置，切换或关闭页面前会提示未保存修改",
      "- 配置页主题色默认跟随当前配置，也可固定为 Windows 蓝；配置页字体与图标只影响配置页，不改变 OBS 画面",
      "- 配置页字体选择“自定义”后，可填写本机首选字体与逗号分隔的后备字体（Fallback）；首选字体不可用时按顺序回退，留空时使用项目默认字体",
      "- 精简界面效果会减弱配置页过渡、背景模糊、阴影和装饰性动效，并把浮层与通知切换为不透明回退底色；不影响 OBS 浏览器源",
      "- 本地服务端口修改后需点击“保存并重启服务”生效；若首选端口被占用会自动向后顺延，修改端口后请重新复制 OBS 浏览器源 URL",
      "",
      "## 配置管理",
      "",
      "- 支持新建、重命名、复制、删除和切换多套配置",
      "- 默认配置不可重命名和删除",
      "- 修改设置后会自动保存，也可以按 `Ctrl+S`（Mac 为 `Cmd+S`）手动保存",
      "- 用户配置保存在 `configs/config.json`，默认配置在 `configs/config.default.json`",
      "",
      "## 16:9 直播区域对齐",
      "",
      "| OBS 画布 | 侧栏宽 | 顶栏高 | 直播画面 X | 直播画面 Y | 直播画面宽 | 直播画面高 |",
      "|---|---:|---:|---:|---:|---:|---:|",
      "| 1920×1080 | 80 | 45 | 80 | 45 | 1840 | 1035 |",
      "| 2560×1440 | 112 | 63 | 112 | 63 | 2448 | 1377 |",
      "| 3840×2160 | 160 | 90 | 160 | 90 | 3680 | 2070 |",
      "",
      "直播画面源放在背景浏览器源上方，按上表设置位置和大小即可刚好填满透明区域。",
      "",
      "## 图标字体",
      "",
      "场景与配置页默认使用 Windows 内置的 **Segoe MDL2 Assets** 字体渲染图标（如 `&#xE713;` 表示设置齿轮）。配置页缺少该字体时会自动回退到内置的 **Fluent UI System Icons** 子集，无需手动安装；OBS 场景页仍建议安装 Segoe 字体。",
      "- **Mac 用户**可直接使用配置页；若要在 OBS 场景中完整显示 Segoe 图标，请[下载安装 Segoe 字体](https://aka.ms/SegoeFonts)",
      "- 图标列表参考：[Microsoft Docs](https://learn.microsoft.com/zh-cn/windows/apps/design/iconography/segoe-ui-symbol-font)",
      "",
      "## 常见问题",
      "",
      "- **配置页面和 OBS 中显示的有区别？** `/config` 是配置页，`/` 是 OBS 浏览器源使用的场景页",
      "- **端口被占用？** 服务器会从首选端口开始自动向后尝试（最多 10 个），可在「应用设置 → 本地服务端口」中修改，也可用环境变量指定：`PORT=8080 npm start`",
      "- **配置页图标不显示？** 在「应用设置 → 配置页图标」选择“自动”或“Fluent UI System Icons”；Windows 10/11 默认包含 Segoe MDL2 Assets，OBS 场景图标仍依赖该字体",
    ].join("\n");
  }

  static getDefaultChangelogContent() {
    return [
      "# 更新说明",
      "",
      "## v1.1.0 (2026-12-23)",
      "",
      "### 新功能",
      "",
      "- 多配置管理：新建、重命名、复制、删除、切换配置",
      "- 可折叠实时预览与状态侧栏：预览背景切换、放大预览、当前配置摘要",
      "- 侧栏光晕开关、底部装饰条开关，以及 Logo / 导航栏 / 底部图标独立开关",
      "- 图标选择器与可拖动排序的导航图标排列器",
      "- 16:9 直播区域对齐：侧栏与顶栏随画布等比缩放",
      "",
      "### 界面与体验",
      "",
      "- 配置页按 Windows 10 Fluent Design 风格重构，新增 W10 颜色选择器、开关与按钮组件",
      "- 左侧导航支持折叠、悬停展开与固定，导航与浮层应用亚克力材质",
      "- 关于页改为卡片式布局，新增使用说明与更新说明文档",
      "",
      "### 其他",
      "",
      "- 默认端口调整为 18080，被占用时自动尝试后续端口",
      "- 配置保存至 `configs/config.json`，旧版配置自动迁移",
      "",
      "## v1.0.6 (2026-01-31)",
      "",
      "- 重构：场景页与配置页分离",
      "- 配置页改为全页面布局，左侧导航 + 右侧内容",
      "- 统一弹窗和通知样式",
      "- 更新 Segoe MDL2 Assets 图标支持",
      "",
      "## v1.0.5 (2026-01-31)",
      "",
      "- 支持从 GitHub Release 检测并安装更新",
      "- 启动脚本自动检测并安装 npm 依赖",
      "",
      "## v1.0.3 (2026-01-31)",
      "",
      "- 首次启动提示引导与配置文件系统",
      "- 主题颜色、字体与图标配置，支持 HEX/RGB/HSL 格式切换",
      "- 深色主题设计与响应式布局",
    ].join("\n");
  }

  static getDefaultThirdPartyNoticesContent() {
    return [
      "# 第三方软件与许可",
      "",
      "未读取到完整的第三方许可文件，以下为摘要；完整内容请查看仓库中的 `docs/THIRD_PARTY_NOTICES.md`。",
      "",
      "## 随应用分发",
      "",
      "- `adm-zip`：MIT，用于解压应用更新包",
      "- `ws`：MIT，用于连接本机 Oopz 浮层与 blivechat 弹幕服务",
      "- Node.js：MIT，配置服务运行环境；Windows 便携版随附 `node.exe`，其完整许可与第三方组件声明见包内 `licenses/Node.js-LICENSE.txt`",
      "- Fluent UI System Icons：MIT（Copyright (c) Microsoft Corporation），配置页图标回退子集；由开源 SVG 图标生成，不是 Microsoft 提供的字体文件",
      "",
      "## 可选外部工具与服务（未随本项目分发）",
      "",
      "- [nowplaying-cli](https://github.com/kirtan-shah/nowplaying-cli)：GPL-3.0，macOS 上通过命令行调用的独立工具",
      "- [blivechat](https://github.com/xfgryujk/blivechat)：MIT，可选的外部弹幕服务",
      "",
      "## 第三方服务与商标",
      "",
      "- Windows / Microsoft：本项目是独立的非官方项目，与 Microsoft Corporation 及 Windows 品牌无关联，未获 Microsoft 认可或支持；Windows、WinUI、Segoe 等名称与标识归 Microsoft Corporation 或其关联公司所有。界面风格为独立仿制，不包含 Microsoft 的源代码、字体文件或其他专有资产；配置页图标回退子集仅按 MIT 许可证使用开源 Fluent UI System Icons 的 SVG 图标。",
      "- Oopz：语音面板由本项目自行实现，与 Oopz 官方无关联，未获官方认可或支持；Oopz 名称及相关标识归其权利人所有。",
      "- OBS Studio：独立的开源运行宿主（GPL-2.0），本项目与 OBS Project 无关联，未获其认可或支持，也不包含其代码或二进制文件。",
      "- Segoe MDL2 Assets：Windows 内置图标字体，由 Microsoft 提供并受其自身许可约束，本项目不随附或再分发该字体文件。",
      "- Fluent UI System Icons：Microsoft 以 MIT 许可证发布的开源 SVG 图标集。本项目仅将配置页所需子集转换为内置回退字体，不包含 Microsoft 的字体文件。",
    ].join("\n");
  }

  static async loadDocContent(path, fallbackContent) {
    try {
      const response = await fetch(path);
      if (response.ok) {
        const text = await response.text();
        if (text && text.trim()) return text;
      }
    } catch (err) {
      dialogLog.debug("无法读取远程文档，使用内置文档内容");
    }
    return fallbackContent;
  }

  static buildHelpModal({ confirmText, onClose = null } = {}) {
    return DialogManager.loadDocContent(
      "/docs/README.md",
      DialogManager.getDefaultHelpContent(),
    ).then((helpContent) => {
      const htmlContent = DialogManager.markdownToHtml(helpContent);
      const { modal, bodyDiv, footerDiv } = DialogManager.createModalShell({
        title: "使用说明",
        maxWidth: "800px",
        maxHeight: "80vh",
      });

      bodyDiv.innerHTML = htmlContent;

      const btn = document.createElement("button");
      btn.className = confirmText
        ? "app-modal-btn app-modal-btn-primary w10-button w10-button--accent w10-button--medium w10-button--motion"
        : "app-modal-btn w10-button w10-button--standard w10-button--medium w10-button--motion";
      btn.textContent = confirmText || "关闭";
      btn.addEventListener("click", async () => {
        DialogManager.closeModal(modal);
        if (onClose) await onClose();
      });
      footerDiv.appendChild(btn);

      return modal;
    });
  }

  static showHelpModal() {
    return DialogManager.buildHelpModal();
  }

  static showFirstLaunchModal(onConfirm) {
    return DialogManager.buildHelpModal({
      confirmText: "我已了解，开始使用 →",
      onClose: onConfirm,
    });
  }

  static async showChangelogModal() {
    const changelogContent = await DialogManager.loadDocContent(
      "/docs/CHANGELOG.md",
      DialogManager.getDefaultChangelogContent(),
    );
    const htmlContent = DialogManager.markdownToHtml(changelogContent);

    const { modal, bodyDiv, footerDiv } = DialogManager.createModalShell({
      title: "更新说明",
      maxWidth: "700px",
      maxHeight: "70vh",
    });

    bodyDiv.innerHTML = htmlContent;

    const closeBtn = document.createElement("button");
    closeBtn.className =
      "app-modal-btn w10-button w10-button--standard w10-button--medium w10-button--motion";
    closeBtn.textContent = "关闭";
    closeBtn.addEventListener("click", () => {
      DialogManager.closeModal(modal);
    });

    footerDiv.appendChild(closeBtn);
  }

  static async showThirdPartyNoticesModal() {
    const noticesContent = await DialogManager.loadDocContent(
      "/docs/THIRD_PARTY_NOTICES.md",
      DialogManager.getDefaultThirdPartyNoticesContent(),
    );
    const htmlContent = DialogManager.markdownToHtml(noticesContent);

    const { modal, bodyDiv, footerDiv } = DialogManager.createModalShell({
      title: "第三方软件与许可",
      maxWidth: "760px",
      maxHeight: "78vh",
    });

    bodyDiv.innerHTML = htmlContent;

    const closeBtn = document.createElement("button");
    closeBtn.className =
      "app-modal-btn w10-button w10-button--standard w10-button--medium w10-button--motion";
    closeBtn.textContent = "关闭";
    closeBtn.addEventListener("click", () => {
      DialogManager.closeModal(modal);
    });

    footerDiv.appendChild(closeBtn);
  }

  static showResetConfirmDialog(onConfirm) {
    const { modal, bodyDiv, footerDiv } = DialogManager.createModalShell({
      title: "恢复默认配置",
      maxWidth: "450px",
      maxHeight: "60vh",
    });

    bodyDiv.innerHTML = `
      <p class="app-modal-text">
        此操作将删除所有自定义配置，并把默认配置恢复为初始值。
      </p>
      <p class="app-modal-text app-modal-text-danger">
        ⚠️ 此操作无法撤销，请确认后继续。
      </p>
    `;

    const cancelBtn = document.createElement("button");
    cancelBtn.id = "reset-cancel";
    cancelBtn.className =
      "app-modal-btn w10-button w10-button--standard w10-button--medium w10-button--motion";
    cancelBtn.textContent = "取消";
    cancelBtn.addEventListener("click", () => {
      DialogManager.closeModal(modal);
    });

    const confirmBtn = document.createElement("button");
    confirmBtn.id = "reset-confirm";
    confirmBtn.className =
      "app-modal-btn app-modal-btn-danger w10-button w10-button--danger w10-button--danger-solid w10-button--medium w10-button--motion";
    confirmBtn.textContent = "确认恢复";
    confirmBtn.addEventListener("click", async () => {
      DialogManager.closeModal(modal);
      if (onConfirm) await onConfirm();
    });

    footerDiv.appendChild(cancelBtn);
    footerDiv.appendChild(confirmBtn);
  }

  /**
   * 自定义输入对话框（替代浏览器 prompt）
   * @returns {Promise<string|null>} 提交的文本（已 trim），取消返回 null
   */
  static showInputDialog({
    anchor = null,
    title = "请输入",
    message = "",
    defaultValue = "",
    placeholder = "",
    confirmText = "确定",
    cancelText = "取消",
    maxLength = 0,
    validator = null,
    themeColor = null,
    emptyMessage = "名称不能为空",
    showCancel = true,
  } = {}) {
    if (anchor) {
      return DialogManager.showInputFlyout({
        anchor,
        title,
        message,
        defaultValue,
        placeholder,
        confirmText,
        cancelText,
        maxLength,
        validator,
        themeColor,
        emptyMessage,
        showCancel,
      });
    }
    return new Promise((resolve) => {
      const previousActive =
        document.activeElement instanceof HTMLElement
          ? document.activeElement
          : null;
      let settled = false;

      const finish = (value) => {
        if (settled) return;
        settled = true;
        document.removeEventListener("keydown", onKeyDown, true);
        DialogManager.closeModal(modal);
        window.setTimeout(() => {
          if (previousActive && document.contains(previousActive)) {
            try {
              previousActive.focus({ preventScroll: true });
            } catch (e) {
              // ignore focus restore errors
            }
          }
        }, 0);
        resolve(value);
      };

      const onKeyDown = (event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          finish(null);
        }
      };

      const { modal, bodyDiv, footerDiv } = DialogManager.createModalShell({
        title,
        maxWidth: "440px",
        maxHeight: "60vh",
        onCloseRequest: () => finish(null),
      });
      if (themeColor) {
        modal.style.setProperty("--theme-color", themeColor);
      }

      if (message) {
        message
          .split("\n")
          .filter((line) => line.trim() !== "")
          .forEach((line) => {
            const p = document.createElement("p");
            p.className = "app-modal-text";
            p.textContent = line;
            bodyDiv.appendChild(p);
          });
      }

      const fieldWrap = document.createElement("div");
      fieldWrap.className = "app-modal-field";

      const input = document.createElement("input");
      input.type = "text";
      input.className =
        "w10-input w10-input--medium w10-input--motion app-modal-input";
      input.value = defaultValue;
      if (placeholder) input.placeholder = placeholder;
      if (maxLength > 0) input.maxLength = maxLength;
      input.setAttribute("autocomplete", "off");
      input.setAttribute("spellcheck", "false");
      input.setAttribute("aria-label", title);

      const errorEl = document.createElement("div");
      errorEl.className = "app-modal-error";
      errorEl.setAttribute("role", "alert");
      errorEl.hidden = true;

      fieldWrap.appendChild(input);
      fieldWrap.appendChild(errorEl);
      bodyDiv.appendChild(fieldWrap);

      const showError = (text) => {
        if (!text) {
          errorEl.hidden = true;
          errorEl.textContent = "";
          input.classList.remove("w10-input--error");
          input.removeAttribute("aria-invalid");
          return;
        }
        errorEl.textContent = text;
        errorEl.hidden = false;
        input.classList.add("w10-input--error");
        input.setAttribute("aria-invalid", "true");
      };

      const submit = () => {
        const raw = input.value;
        const value = raw.trim();
        let error = "";
        if (!value) {
          error = emptyMessage;
        } else if (maxLength > 0 && raw.length > maxLength) {
          error = `名称不能超过 ${maxLength} 个字符`;
        } else if (typeof validator === "function") {
          try {
            const result = validator(value);
            if (typeof result === "string") error = result;
          } catch (e) {
            error = "输入内容无效";
          }
        }
        if (error) {
          showError(error);
          input.focus();
          return;
        }
        finish(value);
      };

      const confirmBtn = document.createElement("button");
      confirmBtn.type = "button";
      confirmBtn.className =
        "app-modal-btn app-modal-btn-primary w10-button w10-button--accent w10-button--medium w10-button--motion";
      confirmBtn.textContent = confirmText;
      confirmBtn.addEventListener("click", submit);

      if (showCancel) {
        const cancelBtn = document.createElement("button");
        cancelBtn.type = "button";
        cancelBtn.className =
          "app-modal-btn w10-button w10-button--standard w10-button--medium w10-button--motion";
        cancelBtn.textContent = cancelText;
        cancelBtn.addEventListener("click", () => finish(null));
        footerDiv.appendChild(cancelBtn);
      }
      footerDiv.appendChild(confirmBtn);

      input.addEventListener("input", () => {
        if (!errorEl.hidden) showError("");
      });
      input.addEventListener("keydown", (event) => {
        if (
          event.key === "Enter" &&
          !event.isComposing &&
          event.keyCode !== 229
        ) {
          event.preventDefault();
          submit();
        }
      });

      document.addEventListener("keydown", onKeyDown, true);

      window.requestAnimationFrame(() => {
        input.focus({ preventScroll: true });
        input.select();
      });
    });
  }

  /**
   * 自动保存关闭时询问未保存修改如何处理
   * @returns {Promise<"save"|"discard"|"cancel">}
   */
  static showUnsavedChangesDialog({ themeColor = null } = {}) {
    return new Promise((resolve) => {
      const previousActive =
        document.activeElement instanceof HTMLElement
          ? document.activeElement
          : null;
      let settled = false;

      const finish = (value) => {
        if (settled) return;
        settled = true;
        document.removeEventListener("keydown", onKeyDown, true);
        DialogManager.closeModal(modal);
        window.setTimeout(() => {
          if (previousActive && document.contains(previousActive)) {
            try {
              previousActive.focus({ preventScroll: true });
            } catch (error) {
              // ignore focus restore errors
            }
          }
        }, 0);
        resolve(value);
      };

      const onKeyDown = (event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          finish("cancel");
        }
      };

      const { modal, bodyDiv, footerDiv } = DialogManager.createModalShell({
        title: "有尚未保存的更改",
        maxWidth: "460px",
        maxHeight: "60vh",
        onCloseRequest: () => finish("cancel"),
      });
      if (themeColor) {
        modal.style.setProperty("--theme-color", themeColor);
      }

      const message = document.createElement("p");
      message.className = "app-modal-text";
      message.textContent =
        "自动保存已关闭。继续操作前，要先保存当前配置的更改吗？";
      bodyDiv.appendChild(message);

      const detail = document.createElement("p");
      detail.className = "app-modal-text app-modal-text-small";
      detail.textContent = "选择“不保存”会丢弃本次修改；选择“取消”则停留在当前配置。";
      bodyDiv.appendChild(detail);

      const button = (text, variant, value) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = `app-modal-btn w10-button ${variant} w10-button--medium w10-button--motion`;
        btn.textContent = text;
        btn.addEventListener("click", () => finish(value));
        return btn;
      };

      const cancelBtn = button(
        "取消",
        "w10-button--standard",
        "cancel",
      );
      const discardBtn = button(
        "不保存",
        "w10-button--standard",
        "discard",
      );
      const saveBtn = button(
        "保存",
        "w10-button--accent",
        "save",
      );

      footerDiv.appendChild(cancelBtn);
      footerDiv.appendChild(discardBtn);
      footerDiv.appendChild(saveBtn);

      document.addEventListener("keydown", onKeyDown, true);

      window.requestAnimationFrame(() => {
        saveBtn.focus({ preventScroll: true });
      });
    });
  }

  /**
   * 自定义确认对话框（替代浏览器 confirm）
   * @returns {Promise<boolean>}
   */
  static showConfirmDialog({
    anchor = null,
    title = "确认操作",
    message = "",
    detail = "",
    confirmText = "确定",
    cancelText = "取消",
    danger = false,
    themeColor = null,
  } = {}) {
    if (anchor) {
      return DialogManager.showConfirmFlyout({
        anchor,
        title,
        message,
        detail,
        confirmText,
        cancelText,
        danger,
        themeColor,
      });
    }
    return new Promise((resolve) => {
      const previousActive =
        document.activeElement instanceof HTMLElement
          ? document.activeElement
          : null;
      let settled = false;

      const finish = (value) => {
        if (settled) return;
        settled = true;
        document.removeEventListener("keydown", onKeyDown, true);
        DialogManager.closeModal(modal);
        window.setTimeout(() => {
          if (previousActive && document.contains(previousActive)) {
            try {
              previousActive.focus({ preventScroll: true });
            } catch (e) {
              // ignore focus restore errors
            }
          }
        }, 0);
        resolve(value);
      };

      const onKeyDown = (event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          finish(false);
        }
      };

      const { modal, bodyDiv, footerDiv } = DialogManager.createModalShell({
        title,
        maxWidth: "440px",
        maxHeight: "60vh",
        onCloseRequest: () => finish(false),
      });
      if (themeColor) {
        modal.style.setProperty("--theme-color", themeColor);
      }

      if (message) {
        message
          .split("\n")
          .filter((line) => line.trim() !== "")
          .forEach((line) => {
            const p = document.createElement("p");
            p.className = "app-modal-text";
            p.textContent = line;
            bodyDiv.appendChild(p);
          });
      }

      if (detail) {
        const p = document.createElement("p");
        p.className = danger
          ? "app-modal-text app-modal-text-danger"
          : "app-modal-text app-modal-text-small";
        p.textContent = detail;
        bodyDiv.appendChild(p);
      }

      const cancelBtn = document.createElement("button");
      cancelBtn.type = "button";
      cancelBtn.className =
        "app-modal-btn w10-button w10-button--standard w10-button--medium w10-button--motion";
      cancelBtn.textContent = cancelText;
      cancelBtn.addEventListener("click", () => finish(false));

      const confirmBtn = document.createElement("button");
      confirmBtn.type = "button";
      confirmBtn.className = danger
        ? "app-modal-btn app-modal-btn-danger w10-button w10-button--danger w10-button--danger-solid w10-button--medium w10-button--motion"
        : "app-modal-btn app-modal-btn-primary w10-button w10-button--accent w10-button--medium w10-button--motion";
      confirmBtn.textContent = confirmText;
      confirmBtn.addEventListener("click", () => finish(true));

      footerDiv.appendChild(cancelBtn);
      footerDiv.appendChild(confirmBtn);

      document.addEventListener("keydown", onKeyDown, true);

      window.requestAnimationFrame(() => {
        const target = danger ? cancelBtn : confirmBtn;
        target.focus({ preventScroll: true });
      });
    });
  }

  /**
   * 轻量浮出对话框（Flyout）通用外壳：
   * 锚定在触发按钮旁、支持视口翻转/钳制、点击外部或 Esc 取消、Tab 焦点循环。
   */
  static _showFlyoutDialog({
    anchor,
    title = "",
    cancelValue = null,
    themeColor = null,
    isNestedTarget = null,
    hasNestedOverlay = null,
    onDispose = null,
    build,
  }) {
    return new Promise((resolve) => {
      if (!anchor || !anchor.isConnected) {
        resolve(cancelValue);
        return;
      }

      const sequence = (DialogManager._flyoutDialogSeq || 0) + 1;
      DialogManager._flyoutDialogSeq = sequence;
      const popupId = `w10-flyout-dialog-${sequence}`;

      const popup = document.createElement("div");
      popup.id = popupId;
      popup.className = "w10-flyout-dialog w10-popup";
      popup.setAttribute("role", "dialog");
      popup.setAttribute("aria-label", title);
      popup.tabIndex = -1;
      popup.style.position = "fixed";
      popup.style.top = "0px";
      popup.style.left = "0px";
      popup.style.visibility = "hidden";
      if (themeColor) {
        popup.style.setProperty("--theme-color", themeColor);
      }

      const body = document.createElement("div");
      body.className = "w10-popup__body w10-flyout-dialog__body";

      const content = document.createElement("div");
      content.className = "w10-flyout-dialog__content";

      const footer = document.createElement("div");
      footer.className = "w10-flyout-dialog__footer";

      body.appendChild(content);
      body.appendChild(footer);
      popup.appendChild(body);
      document.body.appendChild(popup);

      const prevAria = {
        expanded: anchor.getAttribute("aria-expanded"),
        haspopup: anchor.getAttribute("aria-haspopup"),
        controls: anchor.getAttribute("aria-controls"),
      };
      anchor.setAttribute("aria-expanded", "true");
      anchor.setAttribute("aria-haspopup", "dialog");
      anchor.setAttribute("aria-controls", popupId);

      const restoreAnchorAria = () => {
        const restore = (name, value) => {
          if (value === null) anchor.removeAttribute(name);
          else anchor.setAttribute(name, value);
        };
        restore("aria-expanded", prevAria.expanded);
        restore("aria-haspopup", prevAria.haspopup);
        restore("aria-controls", prevAria.controls);
      };

      let settled = false;
      let rafReveal = 0;
      let cleanupViewport = null;

      const finish = (value, { restoreFocus = true } = {}) => {
        if (settled) return;
        settled = true;
        if (rafReveal) {
          cancelAnimationFrame(rafReveal);
          rafReveal = 0;
        }
        document.removeEventListener("pointerdown", onDocPointerDown, true);
        document.removeEventListener("keydown", onKeyDown, true);
        if (cleanupViewport) {
          cleanupViewport();
          cleanupViewport = null;
        }
        if (typeof onDispose === "function") {
          try {
            onDispose();
          } catch (error) {
            // ignore nested overlay cleanup errors
          }
        }
        popup.remove();
        restoreAnchorAria();
        if (restoreFocus && anchor.isConnected) {
          window.setTimeout(() => {
            if (!anchor.isConnected) return;
            try {
              anchor.focus({ preventScroll: true });
            } catch (e) {
              // ignore focus restore errors
            }
          }, 0);
        }
        resolve(value);
      };

      const getFocusables = () =>
        Array.from(
          popup.querySelectorAll(
            'button:not(:disabled), input:not(:disabled), [tabindex]:not([tabindex="-1"])',
          ),
        ).filter((el) => !el.hidden && el.offsetParent !== null);

      function onDocPointerDown(event) {
        if (settled) return;
        const target = event.target;
        if (!(target instanceof Node)) return;
        if (
          typeof isNestedTarget === "function" &&
          isNestedTarget(target)
        ) {
          return;
        }
        if (popup.contains(target)) return;
        if (anchor.contains(target)) {
          DialogManager._suppressNextClick(anchor);
          finish(cancelValue, { restoreFocus: false });
          return;
        }
        finish(cancelValue, { restoreFocus: false });
      }

      function onKeyDown(event) {
        if (settled) return;
        if (
          typeof hasNestedOverlay === "function" &&
          hasNestedOverlay()
        ) {
          return;
        }
        if (event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          finish(cancelValue);
          return;
        }
        if (event.key === "Tab") {
          const items = getFocusables();
          if (items.length === 0) {
            event.preventDefault();
            popup.focus({ preventScroll: true });
            return;
          }
          const first = items[0];
          const last = items[items.length - 1];
          const active = document.activeElement;
          if (!popup.contains(active)) {
            event.preventDefault();
            (event.shiftKey ? last : first).focus();
            return;
          }
          if (event.shiftKey && active === first) {
            event.preventDefault();
            last.focus();
            return;
          }
          if (!event.shiftKey && active === last) {
            event.preventDefault();
            first.focus();
          }
        }
      }

      document.addEventListener("pointerdown", onDocPointerDown, true);
      document.addEventListener("keydown", onKeyDown, true);

      const buildResult = build(content, footer, finish);
      const focusTarget =
        buildResult && buildResult.focusEl ? buildResult.focusEl : popup;

      const position = () => {
        W10Popup.positionAnchored(anchor, popup, {
          placement: "bottom",
          align: "start",
          offset: 6,
        });
      };

      cleanupViewport = W10Popup.watchViewport(popup, () => {
        if (!settled) position();
      });

      rafReveal = requestAnimationFrame(() => {
        rafReveal = 0;
        if (settled) return;
        position();
        popup.style.visibility = "visible";
        popup.classList.add("w10-popup--open-y");
        if (focusTarget && typeof focusTarget.focus === "function") {
          focusTarget.focus({ preventScroll: true });
        }
      });
    });
  }

  static _suppressNextClick(target) {
    const cleanup = () => {
      document.removeEventListener("click", handler, true);
      if (timer) window.clearTimeout(timer);
    };
    const handler = (event) => {
      if (target.contains(event.target)) {
        event.preventDefault();
        event.stopPropagation();
        event.stopImmediatePropagation();
      }
      cleanup();
    };
    const timer = window.setTimeout(cleanup, 400);
    document.addEventListener("click", handler, true);
  }

  static showInputFlyout({
    anchor,
    title = "请输入",
    message = "",
    defaultValue = "",
    placeholder = "",
    confirmText = "确定",
    cancelText = "取消",
    maxLength = 0,
    validator = null,
    themeColor = null,
    emptyMessage = "名称不能为空",
    showCancel = true,
  } = {}) {
    return DialogManager._showFlyoutDialog({
      anchor,
      title,
      cancelValue: null,
      themeColor,
      build(content, footer, finish) {
        if (message) {
          message
            .split("\n")
            .filter((line) => line.trim() !== "")
            .forEach((line) => {
              const p = document.createElement("p");
              p.className = "app-modal-text";
              p.textContent = line;
              content.appendChild(p);
            });
        }

        const fieldWrap = document.createElement("div");
        fieldWrap.className = "app-modal-field";

        const input = document.createElement("input");
        input.type = "text";
        input.className =
          "w10-input w10-input--medium w10-input--motion app-modal-input";
        input.value = defaultValue;
        if (placeholder) input.placeholder = placeholder;
        if (maxLength > 0) input.maxLength = maxLength;
        input.setAttribute("autocomplete", "off");
        input.setAttribute("spellcheck", "false");
        input.setAttribute("aria-label", title);

        const errorEl = document.createElement("div");
        errorEl.className = "app-modal-error";
        errorEl.setAttribute("role", "alert");
        errorEl.hidden = true;

        fieldWrap.appendChild(input);
        fieldWrap.appendChild(errorEl);
        content.appendChild(fieldWrap);

        const showError = (text) => {
          if (!text) {
            errorEl.hidden = true;
            errorEl.textContent = "";
            input.classList.remove("w10-input--error");
            input.removeAttribute("aria-invalid");
            return;
          }
          errorEl.textContent = text;
          errorEl.hidden = false;
          input.classList.add("w10-input--error");
          input.setAttribute("aria-invalid", "true");
        };

        const submit = () => {
          const raw = input.value;
          const value = raw.trim();
          let error = "";
          if (!value) {
            error = emptyMessage;
          } else if (maxLength > 0 && raw.length > maxLength) {
            error = `名称不能超过 ${maxLength} 个字符`;
          } else if (typeof validator === "function") {
            try {
              const result = validator(value);
              if (typeof result === "string") error = result;
            } catch (e) {
              error = "输入内容无效";
            }
          }
          if (error) {
            showError(error);
            input.focus();
            return;
          }
          finish(value);
        };

        const confirmBtn = document.createElement("button");
        confirmBtn.type = "button";
        confirmBtn.className =
          "w10-button w10-button--accent w10-button--medium w10-button--motion";
        confirmBtn.textContent = confirmText;
        confirmBtn.addEventListener("click", submit);

        if (showCancel) {
          const cancelBtn = document.createElement("button");
          cancelBtn.type = "button";
          cancelBtn.className =
            "w10-button w10-button--standard w10-button--medium w10-button--motion";
          cancelBtn.textContent = cancelText;
          cancelBtn.addEventListener("click", () => finish(null));
          footer.appendChild(cancelBtn);
        }
        footer.appendChild(confirmBtn);

        input.addEventListener("input", () => {
          if (!errorEl.hidden) showError("");
        });
        input.addEventListener("keydown", (event) => {
          if (
            event.key === "Enter" &&
            !event.isComposing &&
            event.keyCode !== 229
          ) {
            event.preventDefault();
            submit();
          }
        });

        return { focusEl: input };
      },
    });
  }

  static showConfirmFlyout({
    anchor,
    title = "确认操作",
    message = "",
    detail = "",
    confirmText = "确定",
    cancelText = "取消",
    danger = false,
    themeColor = null,
  } = {}) {
    return DialogManager._showFlyoutDialog({
      anchor,
      title,
      cancelValue: false,
      themeColor,
      build(content, footer, finish) {
        if (message) {
          message
            .split("\n")
            .filter((line) => line.trim() !== "")
            .forEach((line) => {
              const p = document.createElement("p");
              p.className = "app-modal-text";
              p.textContent = line;
              content.appendChild(p);
            });
        }

        if (detail) {
          const p = document.createElement("p");
          p.className = danger
            ? "app-modal-text app-modal-text-danger"
            : "app-modal-text app-modal-text-small";
          p.textContent = detail;
          content.appendChild(p);
        }

        const cancelBtn = document.createElement("button");
        cancelBtn.type = "button";
        cancelBtn.className =
          "w10-button w10-button--standard w10-button--medium w10-button--motion";
        cancelBtn.textContent = cancelText;
        cancelBtn.addEventListener("click", () => finish(false));

        const confirmBtn = document.createElement("button");
        confirmBtn.type = "button";
        confirmBtn.className = danger
          ? "w10-button w10-button--danger w10-button--danger-solid w10-button--medium w10-button--motion"
          : "w10-button w10-button--accent w10-button--medium w10-button--motion";
        confirmBtn.textContent = confirmText;
        confirmBtn.addEventListener("click", () => finish(true));

        footer.appendChild(cancelBtn);
        footer.appendChild(confirmBtn);

        return { focusEl: danger ? cancelBtn : confirmBtn };
      },
    });
  }

  static showUpdateConfirmDialog({
    currentVersion,
    latestVersion,
    releaseUrl,
    themeColor = "#006eca",
  }) {
    return new Promise((resolve) => {
      const { modal, bodyDiv, footerDiv } = DialogManager.createModalShell({
        title: "发现新版本",
        maxWidth: "520px",
        maxHeight: "70vh",
      });

      modal.style.setProperty("--theme-color", themeColor);
      const safeCurrent = DialogManager.escapeHtml(currentVersion || "未知");
      const safeLatest = DialogManager.escapeHtml(latestVersion || "未知");
      const safeReleaseUrl =
        typeof releaseUrl === "string" && /^https:\/\//i.test(releaseUrl)
          ? DialogManager.escapeHtml(releaseUrl)
          : "";
      bodyDiv.innerHTML = `
        <p class="app-modal-text">
          检测到新版本可用，是否现在下载并更新项目文件？
        </p>
        <p class="app-modal-text">
          当前版本：<strong>${safeCurrent}</strong><br>
          最新版本：<strong>${safeLatest}</strong>
        </p>
        <p class="app-modal-text app-modal-text-small">
          更新会替换程序文件并保留 configs/config.json，随后自动重启服务器。
        </p>
        ${
          safeReleaseUrl
            ? `<p class="app-modal-text app-modal-text-small">
                 <a href="${safeReleaseUrl}" target="_blank" rel="noopener">查看更新说明</a>
               </p>`
            : ""
        }
      `;

      const cancelBtn = document.createElement("button");
      cancelBtn.className =
      "app-modal-btn w10-button w10-button--standard w10-button--medium w10-button--motion";
      cancelBtn.textContent = "稍后再说";
      cancelBtn.addEventListener("click", () => {
        DialogManager.closeModal(modal);
        resolve(false);
      });

      const confirmBtn = document.createElement("button");
      confirmBtn.className =
      "app-modal-btn app-modal-btn-primary w10-button w10-button--accent w10-button--medium w10-button--motion";
      confirmBtn.textContent = "立即更新";
      confirmBtn.addEventListener("click", () => {
        DialogManager.closeModal(modal);
        resolve(true);
      });

      footerDiv.appendChild(cancelBtn);
      footerDiv.appendChild(confirmBtn);
    });
  }
}

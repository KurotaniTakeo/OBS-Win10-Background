/**
 * 模态框和对话框管理 - 处理首次启动、更新说明、重置确认等对话框
 */
class DialogManager {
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

    html = html
      .split(/\n\n+/)
      .map((para) => {
        para = para.trim();
        if (
          para.match(/^<(h[1-6]|ul|ol|pre|hr|code|li|strong|em)/i) ||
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

  static createModalShell({ title, maxWidth = "800px", maxHeight = "80vh" }) {
    DialogManager.ensureModalStyles();

    const modal = document.createElement("div");
    modal.className = "app-modal";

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

    const closeBtn = headerDiv.querySelector(".app-modal-close");
    closeBtn.addEventListener("click", () => {
      DialogManager.closeModal(modal);
    });

    modal.addEventListener("click", (e) => {
      if (e.target === modal) {
        DialogManager.closeModal(modal);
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
      "1. 在浏览器中打开 **配置页面** 设置各项外观参数",
      "2. 点击 **保存配置** 保存到服务器",
      "3. 在 OBS 中添加 **浏览器源**，URL 填 `http://localhost:18080/`",
      "4. 将浏览器源的 **宽度和高度** 设置为你的 OBS 画布分辨率",
      "",
      "## 图标设置",
      "",
      "本项目使用 Windows 内置的 **Segoe MDL2 Assets** 字体来渲染图标，",
      "每个图标对应一个 Unicode 码位（如 `&#xE713;` 表示设置齿轮图标）。",
      "",
      "- **Mac 用户**请先下载安装字体：[获取 Segoe 字体](https://aka.ms/SegoeFonts)",
      "- 图标使用 HTML 实体格式输入，如 `&#xE713;`",
      "- 图标列表参考：[Microsoft Docs](https://learn.microsoft.com/zh-cn/windows/apps/design/iconography/segoe-ui-symbol-font)",
      "",
      "常用图标：",
      "- <segoe_icon>E700</segoe_icon> 导航按钮",
      "- <segoe_icon>E713</segoe_icon> 设置",
      "- <segoe_icon>E7FC</segoe_icon> 游戏",
      "- <segoe_icon>E8BD</segoe_icon> 消息",
      "- <segoe_icon>E90B</segoe_icon> 音乐",
      "- <segoe_icon>E921</segoe_icon> 最小化",
      "- <segoe_icon>E923</segoe_icon> 最大化",
      "- <segoe_icon>E8BB</segoe_icon> 关闭",
      "- <segoe_icon>E713</segoe_icon> 设置",
      "",
      "## 配置页面布局",
      "",
      "- **全局外观**：主题颜色、字体名称",
      "- **侧栏设置**：侧栏背景色、Logo 图标、导航图标、底部图标",
      "- **标题栏设置**：显示/隐藏、窗口标题、字体设置、按钮",
      "- **关于**：版本信息、快速操作",
      "",
      "## 快捷键",
      "",
      "配置页面 `Ctrl+S` 保存配置",
    ].join("\n");
  }

  static getDefaultChangelogContent() {
    return [
      "# 更新说明",
      "",
      "## v1.1.0",
      "",
      "- 多配置管理：新建、重命名、复制、删除、切换配置",
      "- 清理项目结构，移除旧版单文件服务器",
      "- 更新版本检测与更新日志",
      "",
      "## v1.0.6",
      "",
      "- 重构：场景页与配置页分离",
      "- 配置页改为全页面布局，左侧导航 + 右侧内容",
      "- 统一弹窗和通知样式",
      "- 更新 Segoe MDL2 Assets 图标支持",
      "",
      "## v1.0.5 及更早",
      "",
      "- Windows 10 WinUI 风格 OBS 直播背景",
      "- 支持自定义主题色、侧栏外观、标题栏",
      "- 支持 Segoe MDL2 Assets 图标字体",
      "- 零依赖 Node.js 配置服务器",
    ].join("\n");
  }

  static async showFirstLaunchModal(onConfirm) {
    let helpContent = null;
    try {
      const response = await fetch("/docs/README.md");
      if (response.ok) {
        helpContent = await response.text();
      }
    } catch (err) {
      console.log("📖 使用在线帮助内容");
    }

    if (!helpContent) {
      helpContent = DialogManager.getDefaultHelpContent();
    }

    const htmlContent = DialogManager.markdownToHtml(helpContent);

    const { modal, bodyDiv, footerDiv } = DialogManager.createModalShell({
      title: "使用说明",
      maxWidth: "800px",
      maxHeight: "80vh",
    });

    bodyDiv.innerHTML = htmlContent;

    const confirmBtn = document.createElement("button");
    confirmBtn.className =
      "app-modal-btn app-modal-btn-primary w10-button w10-button--accent w10-button--medium w10-button--motion";
    confirmBtn.textContent = "我已了解，开始使用 →";
    confirmBtn.addEventListener("click", async () => {
      DialogManager.closeModal(modal);
      if (onConfirm) await onConfirm();
    });

    footerDiv.appendChild(confirmBtn);
  }

  static async showChangelogModal() {
    let changelogContent = null;
    try {
      const response = await fetch("/docs/CHANGELOG.md");
      if (response.ok) {
        changelogContent = await response.text();
      }
    } catch (err) {
      console.log("📝 使用内置更新说明");
    }

    if (!changelogContent) {
      changelogContent = DialogManager.getDefaultChangelogContent();
    }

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

  static showResetConfirmDialog(onConfirm) {
    const { modal, bodyDiv, footerDiv } = DialogManager.createModalShell({
      title: "恢复默认配置",
      maxWidth: "450px",
      maxHeight: "60vh",
    });

    bodyDiv.innerHTML = `
      <p class="app-modal-text">
        此操作将恢复所有配置为默认值，当前的自定义配置将被覆盖。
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
      bodyDiv.innerHTML = `
        <p class="app-modal-text">
          检测到新版本可用，是否现在下载并更新前端资源？
        </p>
        <p class="app-modal-text">
          当前版本：<strong>${currentVersion || "未知"}</strong><br>
          最新版本：<strong>${latestVersion || "未知"}</strong>
        </p>
        <p class="app-modal-text app-modal-text-small">
          更新将替换 public/ 目录并自动重启服务器。
        </p>
        ${
          releaseUrl
            ? `<p class="app-modal-text app-modal-text-small">
                 <a href="${releaseUrl}" target="_blank">查看更新说明</a>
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

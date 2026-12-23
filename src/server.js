/**
 * OBS 配置服务器
 * 提供配置文件读写和静态文件服务
 */

const http = require("http");
const path = require("path");
const fs = require("fs");
const { exec } = require("child_process");
const { spawn } = require("child_process");
const { ensureConfigDir, getConfigDir } = require("./config/manager");
const { handleVersionRequest } = require("./routes/version");
const {
  handleGetConfig,
  handleSaveConfig,
  handleResetConfig,
  handleGetProfiles,
  handleSwitchProfile,
  handleCreateProfile,
  handleRenameProfile,
  handleDuplicateProfile,
  handleDeleteProfile,
} = require("./routes/config");
const { handleStaticFile } = require("./middleware/static");
const { NowPlayingService } = require("./widgets/now-playing");
const { createWidgetRoutes } = require("./routes/widgets");
const {
  handleCheckUpdate,
  handleApplyUpdate,
} = require("./routes/update");
const devReload = require("./dev/livereload");

// 项目根目录
const ROOT_DIR = path.resolve(__dirname, "..");
const HOST = "127.0.0.1";

// 开发模式：npm run dev 会传入 --dev
const DEV_MODE =
  process.argv.includes("--dev") || process.env.NODE_ENV === "development";

// 服务器配置
const DEFAULT_PORT = 18080;
const MAX_PORT_TRIES = 10;
const BASE_PORT = Number(process.env.PORT) || DEFAULT_PORT;
let currentPort = BASE_PORT;

function isLoopbackHostname(hostname) {
  return ["localhost", "127.0.0.1", "::1", "[::1]"].includes(
    String(hostname || "").toLowerCase(),
  );
}

/**
 * 仅允许通过本机回环地址访问，防止 DNS Rebinding
 */
function isAllowedHost(req) {
  const host = req.headers.host;
  if (!host) return false;
  try {
    const parsed = new URL(`http://${host}`);
    return isLoopbackHostname(parsed.hostname);
  } catch (error) {
    return false;
  }
}

/**
 * 校验浏览器 Origin，阻止跨站请求修改本地配置
 */
function isAllowedOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return true;
  try {
    const parsedOrigin = new URL(origin);
    if (parsedOrigin.protocol !== "http:" && parsedOrigin.protocol !== "https:") {
      return false;
    }
    if (!isLoopbackHostname(parsedOrigin.hostname)) return false;
    const parsedHost = new URL(`http://${req.headers.host}`);
    return parsedOrigin.host.toLowerCase() === parsedHost.host.toLowerCase();
  } catch (error) {
    return false;
  }
}

/**
 * 重启服务器
 */
function scheduleServerRestart(server) {
  setTimeout(() => {
    let launched = false;
    const launch = () => {
      if (launched) return;
      launched = true;
      const child = spawn(
        process.execPath,
        [__filename, ...process.argv.slice(2)],
        {
          cwd: ROOT_DIR,
          env: process.env,
          detached: true,
          stdio: "ignore",
        },
      );
      child.on("error", (error) => {
        console.error("❌ 重启服务器失败:", error);
      });
      child.unref();
      setTimeout(() => process.exit(0), 150);
    };

    server.close(launch);
    if (typeof server.closeIdleConnections === "function") {
      server.closeIdleConnections();
    }
    setTimeout(() => {
      if (typeof server.closeAllConnections === "function") {
        server.closeAllConnections();
      }
      launch();
    }, 1200);
  }, 800);
}

// 小组件服务（Now Playing：Windows 使用 SMTC 桥接，macOS 使用 nowplaying-cli）
const nowPlayingService = new NowPlayingService({ rootDir: ROOT_DIR });
const widgetRoutes = createWidgetRoutes(nowPlayingService);

// 创建HTTP服务器
const server = http.createServer((req, res) => {
  if (!isAllowedHost(req)) {
    res.writeHead(403, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Forbidden");
    return;
  }

  if (!isAllowedOrigin(req)) {
    res.writeHead(403, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Forbidden");
    return;
  }

  // 处理 OPTIONS 预检请求
  if (req.method === "OPTIONS") {
    res.writeHead(204);
    res.end();
    return;
  }

  // 确保配置目录存在
  ensureConfigDir();

  // 解析URL
  let parsedUrl;
  try {
    parsedUrl = new URL(
      req.url,
      `http://${req.headers.host || "localhost"}`,
    );
  } catch (error) {
    res.writeHead(400, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Bad Request");
    return;
  }
  const pathname = parsedUrl.pathname;

  // 开发模式热重载路由（仅开发模式可用）
  if (DEV_MODE) {
    if (pathname === "/__dev/reload" && req.method === "GET") {
      devReload.handleReloadRequest(req, res);
      return;
    }
    if (pathname === "/__dev/reload.js" && req.method === "GET") {
      devReload.serveClientScript(req, res);
      return;
    }
  }

  // API路由处理
  // 版本信息
  if (pathname === "/api/version" && req.method === "GET") {
    handleVersionRequest(req, res);
    return;
  }

  // 配置管理
  if (pathname === "/api/config" && req.method === "GET") {
    handleGetConfig(req, res);
    return;
  }

  if (pathname === "/api/config" && req.method === "POST") {
    handleSaveConfig(req, res);
    return;
  }

  if (pathname === "/api/config/reset" && req.method === "POST") {
    handleResetConfig(req, res);
    return;
  }

  // 配置管理 - 多配置支持
  if (pathname === "/api/profiles" && req.method === "GET") {
    handleGetProfiles(req, res);
    return;
  }

  if (pathname === "/api/profiles/switch" && req.method === "POST") {
    handleSwitchProfile(req, res);
    return;
  }

  if (pathname === "/api/profiles/create" && req.method === "POST") {
    handleCreateProfile(req, res);
    return;
  }

  if (pathname === "/api/profiles/rename" && req.method === "POST") {
    handleRenameProfile(req, res);
    return;
  }

  if (pathname === "/api/profiles/duplicate" && req.method === "POST") {
    handleDuplicateProfile(req, res);
    return;
  }

  if (pathname === "/api/profiles/delete" && req.method === "POST") {
    handleDeleteProfile(req, res);
    return;
  }

  // 更新管理
  if (pathname === "/api/check-update" && req.method === "GET") {
    handleCheckUpdate(req, res);
    return;
  }

  if (pathname === "/api/apply-update" && req.method === "POST") {
    handleApplyUpdate(req, res, {
      onRestart: () => scheduleServerRestart(server),
    });
    return;
  }

  // 小组件
  if (pathname === "/api/widgets/events" && req.method === "GET") {
    widgetRoutes.handleWidgetEvents(req, res);
    return;
  }

  if (pathname === "/api/widgets/now-playing" && req.method === "GET") {
    widgetRoutes.handleNowPlayingState(req, res);
    return;
  }

  if (pathname === "/api/widgets/now-playing/status" && req.method === "GET") {
    widgetRoutes.handleNowPlayingStatus(req, res);
    return;
  }

  if (pathname === "/api/widgets/now-playing/recheck" && req.method === "POST") {
    widgetRoutes.handleNowPlayingRecheck(req, res);
    return;
  }

  const artworkMatch = pathname.match(
    /^\/api\/widgets\/now-playing\/artwork\/([a-f0-9]{40})$/i,
  );
  if (artworkMatch && req.method === "GET") {
    widgetRoutes.handleNowPlayingArtwork(req, res, artworkMatch[1]);
    return;
  }

  if (pathname === "/config/") {
    res.writeHead(302, { Location: "/config" });
    res.end();
    return;
  }

  // /config 及设置页子路由 → 配置页面
  if (pathname === "/config" || pathname.startsWith("/config/")) {
    const configHtml = path.join(ROOT_DIR, "public", "config.html");
    if (fs.existsSync(configHtml)) {
      try {
        let content = fs.readFileSync(configHtml, "utf8");
        const headers = { "Content-Type": "text/html; charset=utf-8" };
        if (DEV_MODE) {
          headers["Cache-Control"] = "no-store";
          content = devReload.injectDevScript(content);
        }
        res.writeHead(200, headers);
        res.end(content);
        console.log("📄 访问配置页面");
      } catch (error) {
        console.error("❌ 读取配置页面失败:", error);
        res.writeHead(500);
        res.end("Internal Server Error");
      }
      return;
    }
  }


  // 静态文件服务
  const handled = handleStaticFile(req, res, { devMode: DEV_MODE });
  if (handled) {
    return;
  }

  // 404 Not Found
  res.writeHead(404);
  res.end("Not Found");
});

/**
 * 启动服务器
 * @param {number} port - 端口号
 * @param {number} attempt - 尝试次数
 */
function startServer(port, attempt = 0) {
  // 清理上一次失败尝试残留的 listening 监听器，避免累积触发 MaxListeners 警告
  server.removeAllListeners("listening");

  server.listen(port, HOST, () => {
    const url = `http://localhost:${port}`;

    console.log(`\n${"=".repeat(50)}`);
    console.log(`🚀 OBS 配置服务器已启动`);
    console.log(`${"=".repeat(50)}`);
    console.log(`📡 服务地址: ${url}`);
    console.log(`📁 配置目录: ${getConfigDir()}`);
    console.log(`\n💡 使用方法：`);
    console.log(`   1. 配置页面: ${url}/config`);
    console.log(`   2. OBS 浏览器源: ${url}`);
    console.log(`   3. 修改配置后点击保存\n`);
    console.log(`⚙️  配置会自动保存到 config.json 文件`);
    console.log(`🛑 停止服务器: Ctrl+C\n`);
    if (DEV_MODE) {
      console.log(`🧪 开发模式：修改 public/ 自动刷新，修改 src/ 自动重启`);
      console.log(`👉 请手动打开配置页面: ${url}/config\n`);
    }
    console.log(`${"=".repeat(50)}\n`);

    if (DEV_MODE) {
      return;
    }

    const startCommand =
      process.platform === "win32"
        ? "start"
        : process.platform === "darwin"
          ? "open"
          : "xdg-open";

    exec(`${startCommand} ${url}/config`, (error) => {
      if (error) {
        console.log(`⚠️  无法自动打开浏览器，请手动访问: ${url}/config`);
      } else {
        console.log(`✅ 浏览器已打开\n`);
      }
    });
  });

  server.once("error", (error) => {
    if (error.code === "EADDRINUSE" || error.code === "EACCES") {
      if (attempt + 1 >= MAX_PORT_TRIES) {
        const reason =
          error.code === "EADDRINUSE" ? "被占用" : "被系统保留或无权限";
        console.error(
          `❌ 端口 ${port} ${reason}，且已尝试 ${MAX_PORT_TRIES} 个端口仍不可用。请关闭占用端口的进程或更换端口后重试。`,
        );
        process.exit(1);
      }

      const nextPort = port + 1;
      const reason =
        error.code === "EADDRINUSE" ? "被占用" : "被系统保留或无权限";
      console.warn(`⚠️ 端口 ${port} ${reason}，尝试切换到 ${nextPort}...`);
      currentPort = nextPort;
      startServer(nextPort, attempt + 1);
      return;
    }

    console.error("❌ 服务器启动失败:", error);
    process.exit(1);
  });
}

server.on("close", () => {
  nowPlayingService.stop();
});

function stopWidgetServices() {
  nowPlayingService.stop();
}

process.on("exit", stopWidgetServices);
process.on("SIGINT", () => {
  stopWidgetServices();
  process.exit(0);
});
process.on("SIGTERM", () => {
  stopWidgetServices();
  process.exit(0);
});

// 启动开发模式文件监听（仅 --dev）
if (DEV_MODE) {
  devReload.start();
}

// 启动服务器
startServer(currentPort);

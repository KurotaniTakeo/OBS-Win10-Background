/**
 * 静态文件服务模块
 * 提供静态文件的HTTP服务功能
 */

const fs = require("fs");
const path = require("path");
const { createLogger } = require("../utils/logger");

const log = createLogger("static");
const ROOT_DIR = path.dirname(path.dirname(__dirname));
const PUBLIC_DIR = path.join(ROOT_DIR, "public");
const DOCS_DIR = path.join(ROOT_DIR, "docs");

// MIME 类型映射
const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json",
  ".md": "text/markdown; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
  ".ico": "image/x-icon",
};

/**
 * 处理静态文件请求
 * @param {Object} req - 请求对象
 * @param {Object} res - 响应对象
 * @param {Object} [options] - 选项
 * @param {boolean} [options.devMode] - 是否开发模式（禁用缓存并注入热重载脚本）
 * @returns {boolean} 是否成功处理请求
 */
function handleStaticFile(req, res, options = {}) {
  const devMode = Boolean(options.devMode);

  // 先移除查询参数，再处理根路径，保证 /?preview=1 也能返回场景页
  let filePath = (req.url || "/").split("?")[0] || "/";
  if (filePath === "/") {
    filePath = "/index.html";
  }

  // 确定文件所在的目录
  let fullPath;
  let allowedDir;

  // 处理docs文件请求
  if (filePath.startsWith("/docs/")) {
    fullPath = path.join(DOCS_DIR, filePath.substring(6)); // 移除 /docs/ 前缀
    allowedDir = DOCS_DIR;
  } else {
    // 处理public文件请求
    fullPath = path.join(PUBLIC_DIR, filePath);
    allowedDir = PUBLIC_DIR;
  }

  // 安全检查：确保请求的文件在允许的目录内
  const relativePath = path.relative(allowedDir, fullPath);
  if (
    relativePath === "" ||
    relativePath.startsWith("..") ||
    path.isAbsolute(relativePath)
  ) {
    res.writeHead(403);
    res.end("Forbidden");
    return true;
  }

  // 检查文件是否存在
  if (fs.existsSync(fullPath) && fs.statSync(fullPath).isFile()) {
    try {
      const ext = path.extname(fullPath).toLowerCase();
      const contentType = MIME_TYPES[ext] || "application/octet-stream";

      let content = fs.readFileSync(fullPath);
      const headers = { "Content-Type": contentType };

      if (devMode) {
        headers["Cache-Control"] = "no-store";
        if (ext === ".html") {
          const { injectDevScript } = require("../dev/livereload");
          content = Buffer.from(
            injectDevScript(content.toString("utf8")),
            "utf8",
          );
        }
      }

      res.writeHead(200, headers);
      res.end(content);
      return true;
    } catch (error) {
      log.error(`读取静态文件失败: ${filePath}`, error);
      res.writeHead(500);
      res.end("Internal Server Error");
      return true;
    }
  }

  // 文件不存在
  return false;
}

module.exports = {
  handleStaticFile,
};

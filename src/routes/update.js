/**
 * 更新API路由
 * 处理版本检测与从 GitHub Release 更新项目文件
 */

const os = require("os");
const path = require("path");
const fs = require("fs");
const {
  readAppVersion,
  readRepo,
  updatePackageVersion,
} = require("../config/app-info");
const { compareVersions } = require("../utils/version");
const { fetchJson, downloadFile } = require("../utils/http");
const { extractProjectFromZip } = require("../utils/file");

const GITHUB_API = "https://api.github.com";
const ROOT_DIR = path.resolve(__dirname, "..", "..");

const PROTECTED_TOP_LEVEL = new Set([
  "configs",
  "node_modules",
  ".git",
  ".venv",
  "venv",
  ".vscode",
]);

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
  });
  res.end(JSON.stringify(payload));
}

function normalizeVersionTag(tagName) {
  return String(tagName || "").trim().replace(/^v/i, "");
}

function isTrustedZipballUrl(url, repo) {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:" || parsed.hostname !== "api.github.com") {
      return false;
    }
    const expectedPrefix = `/repos/${repo.toLowerCase()}/zipball/`;
    return parsed.pathname.toLowerCase().startsWith(expectedPrefix);
  } catch (error) {
    return false;
  }
}

function copyFileOrDir(sourcePath, targetPath) {
  const sourceStat = fs.statSync(sourcePath);
  if (fs.existsSync(targetPath)) {
    const targetStat = fs.statSync(targetPath);
    if (sourceStat.isDirectory() !== targetStat.isDirectory()) {
      fs.rmSync(targetPath, { recursive: true, force: true });
    }
  }
  fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  fs.cpSync(sourcePath, targetPath, { recursive: true, force: true });
}

/**
 * 备份即将被更新覆盖的顶层项目项
 */
function createBackup(stagingDir, rootDir, backupDir, topLevels) {
  const existedBefore = new Map();
  for (const name of topLevels) {
    if (PROTECTED_TOP_LEVEL.has(name)) continue;
    const target = path.join(rootDir, name);
    const existed = fs.existsSync(target);
    existedBefore.set(name, existed);
    if (existed) {
      copyFileOrDir(target, path.join(backupDir, name));
    }
  }

  const defaultConfigSource = path.join(
    stagingDir,
    "configs",
    "config.default.json",
  );
  if (fs.existsSync(defaultConfigSource)) {
    const defaultConfigTarget = path.join(
      rootDir,
      "configs",
      "config.default.json",
    );
    const existed = fs.existsSync(defaultConfigTarget);
    existedBefore.set("__default_config__", existed);
    if (existed) {
      copyFileOrDir(
        defaultConfigTarget,
        path.join(backupDir, "__default_config__.json"),
      );
    }
  }

  return existedBefore;
}

function applyStagedUpdate(stagingDir, rootDir, backupDir, topLevels, existedBefore) {
  for (const name of topLevels) {
    if (PROTECTED_TOP_LEVEL.has(name)) continue;
    copyFileOrDir(
      path.join(stagingDir, name),
      path.join(rootDir, name),
    );
  }

  // 只更新默认配置模板，绝不覆盖用户配置 configs/config.json
  const defaultConfigSource = path.join(
    stagingDir,
    "configs",
    "config.default.json",
  );
  if (fs.existsSync(defaultConfigSource)) {
    const defaultConfigTarget = path.join(
      rootDir,
      "configs",
      "config.default.json",
    );
    fs.mkdirSync(path.dirname(defaultConfigTarget), { recursive: true });
    fs.copyFileSync(defaultConfigSource, defaultConfigTarget);
  }
}

function rollbackUpdate(rootDir, backupDir, topLevels, existedBefore) {
  for (const name of topLevels) {
    if (PROTECTED_TOP_LEVEL.has(name)) continue;
    const target = path.join(rootDir, name);
    const backup = path.join(backupDir, name);
    if (backup && fs.existsSync(backup)) {
      fs.rmSync(target, { recursive: true, force: true });
      copyFileOrDir(backup, target);
    } else if (existedBefore.get(name) === false) {
      fs.rmSync(target, { recursive: true, force: true });
    }
  }

  if (existedBefore.has("__default_config__")) {
    const target = path.join(rootDir, "configs", "config.default.json");
    const backup = path.join(backupDir, "__default_config__.json");
    if (fs.existsSync(backup)) {
      copyFileOrDir(backup, target);
    } else if (existedBefore.get("__default_config__") === false) {
      fs.rmSync(target, { force: true });
    }
  }
}

function validateStagingDir(stagingDir) {
  const requiredFiles = [
    "package.json",
    "public/index.html",
    "public/config.html",
    "src/server.js",
  ];
  for (const relativePath of requiredFiles) {
    if (!fs.existsSync(path.join(stagingDir, relativePath))) {
      throw new Error(`更新包缺少必要文件: ${relativePath}`);
    }
  }
}

/**
 * 处理 GET /api/check-update 请求
 * 检查 GitHub Releases 是否有新版本
 */
async function handleCheckUpdate(req, res) {
  try {
    const currentVersion = readAppVersion();
    const repo = readRepo();

    if (!repo) {
      sendJson(res, 500, { success: false, message: "无法获取仓库信息" });
      return;
    }

    let release;
    try {
      release = await fetchJson(`${GITHUB_API}/repos/${repo}/releases/latest`);
    } catch (error) {
      const noRelease =
        error.message.includes("404") || error.message.includes("Not Found");
      sendJson(res, 200, {
        success: false,
        noRelease,
        message: noRelease ? "仓库暂无 Release" : "无法连接更新服务: " + error.message,
      });
      return;
    }

    const latestVersion = normalizeVersionTag(release.tag_name);
    if (!latestVersion) {
      sendJson(res, 502, {
        success: false,
        message: "更新服务返回了无效的版本号",
      });
      return;
    }
    const hasUpdate = compareVersions(latestVersion, currentVersion) > 0;

    sendJson(res, 200, {
      success: true,
      hasUpdate,
      currentVersion,
      latestVersion,
      releaseUrl: release.html_url || "",
      releaseNotes: release.body || "",
    });
  } catch (error) {
    console.error("❌ 检查更新失败:", error);
    sendJson(res, 500, {
      success: false,
      message: "检查更新失败: " + error.message,
    });
  }
}

/**
 * 处理 POST /api/apply-update 请求
 * 下载最新 Release 源码包并安全替换项目文件，保留用户配置
 * @param {Object} req
 * @param {Object} res
 * @param {Object} [options]
 * @param {Function} [options.onRestart] - 更新成功后触发重启
 */
async function handleApplyUpdate(req, res, options = {}) {
  if (req && typeof req.resume === "function") {
    req.resume();
  }
  let workDir = null;
  let backupDir = null;
  let topLevels = [];
  let existedBefore = new Map();
  let updateApplied = false;

  try {
    const repo = readRepo();
    if (!repo) {
      sendJson(res, 400, { success: false, message: "缺少仓库信息" });
      return;
    }

    let release;
    try {
      release = await fetchJson(`${GITHUB_API}/repos/${repo}/releases/latest`);
    } catch (error) {
      sendJson(res, 502, {
        success: false,
        message: "获取 Release 信息失败: " + error.message,
      });
      return;
    }

    const currentVersion = readAppVersion();
    const latestVersion = normalizeVersionTag(release.tag_name);
    if (!latestVersion) {
      sendJson(res, 502, { success: false, message: "更新服务返回了无效的版本号" });
      return;
    }
    if (compareVersions(latestVersion, currentVersion) <= 0) {
      sendJson(res, 200, {
        success: false,
        message: `当前版本 ${currentVersion} 已是最新版本`,
      });
      return;
    }

    const zipballUrl = release.zipball_url;
    if (!zipballUrl) {
      sendJson(res, 404, {
        success: false,
        message: "Release 无可用下载链接",
      });
      return;
    }
    if (!isTrustedZipballUrl(zipballUrl, repo)) {
      sendJson(res, 400, { success: false, message: "更新包地址不受信任" });
      return;
    }

    workDir = fs.mkdtempSync(path.join(os.tmpdir(), "obs-update-"));
    const zipPath = path.join(workDir, "update.zip");
    const stagingDir = path.join(workDir, "staging");
    backupDir = path.join(workDir, "backup");
    fs.mkdirSync(stagingDir, { recursive: true });
    fs.mkdirSync(backupDir, { recursive: true });

    console.log(`🔄 开始更新: 下载 ${zipballUrl}`);
    await downloadFile(zipballUrl, zipPath);
    console.log("✅ 下载完成");

    console.log("📂 解压更新包到临时目录...");
    extractProjectFromZip(
      zipPath,
      stagingDir,
      ["node_modules", ".git", ".venv", "venv", ".vscode"],
      ["configs/config.json"],
    );
    validateStagingDir(stagingDir);
    console.log("✅ 更新包校验通过");

    topLevels = fs.readdirSync(stagingDir);
    existedBefore = createBackup(stagingDir, ROOT_DIR, backupDir, topLevels);
    updateApplied = true;
    applyStagedUpdate(
      stagingDir,
      ROOT_DIR,
      backupDir,
      topLevels,
      existedBefore,
    );
    updatePackageVersion(latestVersion);

    try {
      fs.rmSync(workDir, { recursive: true, force: true });
    } catch (cleanupError) {
      console.warn("⚠️ 清理更新临时目录失败:", cleanupError.message);
    }
    workDir = null;

    console.log("✅ 更新完成，即将重启服务器...");
    sendJson(res, 200, {
      success: true,
      version: latestVersion,
      message: "更新成功，服务器即将重启",
    });

    if (typeof options.onRestart === "function") {
      options.onRestart();
    }
  } catch (error) {
    console.error("❌ 更新失败:", error);

    if (updateApplied && backupDir && fs.existsSync(backupDir)) {
      try {
        console.log("⏪ 更新失败，正在回滚...");
        rollbackUpdate(ROOT_DIR, backupDir, topLevels, existedBefore);
        console.log("✅ 回滚完成");
      } catch (rollbackError) {
        console.error("❌ 回滚失败:", rollbackError);
      }
    }

    if (workDir && fs.existsSync(workDir)) {
      try {
        fs.rmSync(workDir, { recursive: true, force: true });
      } catch (cleanupError) {
        console.warn("⚠️ 清理更新临时目录失败:", cleanupError.message);
      }
    }

    sendJson(res, 502, {
      success: false,
      message: "更新失败: " + error.message,
    });
  }
}

module.exports = {
  handleCheckUpdate,
  handleApplyUpdate,
  validateStagingDir,
};

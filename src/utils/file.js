/**
 * 文件系统工具
 * 提供文件和目录操作功能
 */

const fs = require("fs");
const path = require("path");
const AdmZip = require("adm-zip");
const { createLogger } = require("./logger");

const log = createLogger("update");

/**
 * 判断目标路径是否位于指定目录内（防范 ../ 与前缀绕过）
 */
function isPathInside(parentDir, targetPath) {
  const relative = path.relative(path.resolve(parentDir), path.resolve(targetPath));
  return relative !== "" && !relative.startsWith("..") && !path.isAbsolute(relative);
}

/**
 * 从ZIP包中提取项目文件
 * @param {string} zipPath - ZIP文件路径
 * @param {string} targetDir - 目标目录
 * @param {string[]} excludeDirs - 排除的目录列表
 * @param {string[]} excludeFiles - 排除的文件列表
 */
function extractProjectFromZip(
  zipPath,
  targetDir,
  excludeDirs = ["node_modules"],
  excludeFiles = ["configs/config.json"],
) {
  const zip = new AdmZip(zipPath);
  const entries = zip.getEntries();
  if (!entries.length) {
    throw new Error("更新包为空");
  }

  const normalizedEntries = entries
    .filter((entry) => !entry.isDirectory)
    .map((entry) => entry.entryName.replace(/\\/g, "/"));

  // 检查是否有顶层目录（如 owner-repo-branch/）
  const topLevelMatch = normalizedEntries[0]?.match(/^[^/]+\//);
  const topLevelDir = topLevelMatch ? topLevelMatch[0] : "";

  entries.forEach((entry) => {
    if (entry.isDirectory) return;

    let entryName = entry.entryName.replace(/\\/g, "/");

    // 移除顶层目录前缀
    if (topLevelDir && entryName.startsWith(topLevelDir)) {
      entryName = entryName.slice(topLevelDir.length);
    }

    // 检查是否应该排除此目录
    const shouldExcludeDir = excludeDirs.some(
      (dir) => entryName.startsWith(dir + "/") || entryName === dir,
    );
    if (shouldExcludeDir) {
      log.debug(`跳过受保护目录: ${entryName}`);
      return;
    }

    // 检查是否应该排除此文件
    const shouldExcludeFile = excludeFiles.some((file) => entryName === file);
    if (shouldExcludeFile) {
      log.debug(`保护用户配置文件: ${entryName}`);
      return;
    }

    if (!entryName || entryName.includes("\0")) return;

    // 拒绝绝对路径与盘符路径
    if (
      path.isAbsolute(entryName) ||
      /^[a-zA-Z]:/.test(entryName) ||
      entryName.startsWith("/")
    ) {
      log.warn(`拒绝提取危险路径: ${entryName}`);
      return;
    }

    const targetPath = path.join(targetDir, entryName);
    const normalizedTarget = path.normalize(targetPath);

    // 安全检查：防止路径遍历
    if (!isPathInside(targetDir, normalizedTarget)) {
      log.warn(`拒绝提取危险路径: ${entryName}`);
      return;
    }

    fs.mkdirSync(path.dirname(normalizedTarget), { recursive: true });
    fs.writeFileSync(normalizedTarget, entry.getData());
  });
}

module.exports = {
  extractProjectFromZip,
};

#!/usr/bin/env node
/**
 * 版本一致性检查
 * 校验 package.json、package-lock.json、更新日志与 Tag 是否一致，
 * 并确保前端不包含写死的版本号回退。
 */

const fs = require("fs");
const path = require("path");

const ROOT_DIR = path.resolve(__dirname, "..");
const SEMVER_PATTERN = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;
const errors = [];

function readFile(relativePath) {
  const filePath = path.join(ROOT_DIR, relativePath);
  if (!fs.existsSync(filePath)) {
    errors.push(`缺少文件: ${relativePath}`);
    return null;
  }
  return fs.readFileSync(filePath, "utf8");
}

function readJson(relativePath) {
  const raw = readFile(relativePath);
  if (raw === null) return null;
  try {
    return JSON.parse(raw);
  } catch (error) {
    errors.push(`${relativePath} 不是有效的 JSON: ${error.message}`);
    return null;
  }
}

function getTagArg() {
  const index = process.argv.indexOf("--tag");
  if (index >= 0) return process.argv[index + 1] || "";
  const inline = process.argv.find((arg) => arg.startsWith("--tag="));
  return inline ? inline.slice("--tag=".length) : "";
}

function main() {
  const pkg = readJson("package.json");
  const lock = readJson("package-lock.json");
  if (!pkg || !lock) {
    finish();
    return;
  }

  const version = typeof pkg.version === "string" ? pkg.version.trim() : "";
  if (!SEMVER_PATTERN.test(version)) {
    errors.push(`package.json 版本号格式无效: "${version}"`);
  }

  if (lock.version !== version) {
    errors.push(
      `package-lock.json version (${lock.version || "空"}) 与 package.json (${version}) 不一致`,
    );
  }
  const rootPackageVersion = lock.packages?.[""]?.version;
  if (rootPackageVersion !== version) {
    errors.push(
      `package-lock.json packages[""].version (${rootPackageVersion || "空"}) 与 package.json (${version}) 不一致`,
    );
  }

  const tag = getTagArg().trim();
  if (tag) {
    if (!/^v\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(tag)) {
      errors.push(`Tag 格式无效: "${tag}"，应类似 v1.2.0`);
    }
    if (tag !== `v${version}`) {
      errors.push(`Tag ${tag} 与 package.json 版本 v${version} 不一致`);
    }
  }

  const changelog = readFile("docs/CHANGELOG.md");
  if (changelog !== null) {
    const escaped = version.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const headingPattern = new RegExp(
      `^##\\s+v?${escaped}(?=\\s|\\(|$)`,
      "m",
    );
    if (!headingPattern.test(changelog)) {
      errors.push(`docs/CHANGELOG.md 缺少 "## v${version}" 更新标题`);
    }
  }

  const html = readFile("public/config.html");
  if (html !== null) {
    const hardcodedVersionPattern =
      /id=["']app-version["'][^>]*>\s*\d+\.\d+\.\d+/;
    if (hardcodedVersionPattern.test(html)) {
      errors.push(
        "public/config.html 的 app-version 不应写死版本号，应保持占位符并由接口填充",
      );
    }
  }

  finish(version, tag);
}

function finish(version, tag) {
  if (errors.length) {
    console.error("版本一致性检查失败:");
    errors.forEach((message) => console.error(`  - ${message}`));
    process.exit(1);
  }
  const tagInfo = tag ? `，Tag ${tag}` : "";
  console.log(`版本一致性检查通过: v${version}${tagInfo}`);
}

main();

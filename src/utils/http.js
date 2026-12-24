/**
 * 网络请求工具
 * 提供HTTP/HTTPS请求功能
 */

const https = require("https");
const fs = require("fs");
const { createLogger } = require("./logger");

const log = createLogger("http");

const MAX_JSON_BYTES = 1024 * 1024;
const MAX_DOWNLOAD_BYTES = 100 * 1024 * 1024;
const DEFAULT_TIMEOUT_MS = 15000;

function ensureHttpsUrl(url) {
  let parsed;
  try {
    parsed = new URL(url);
  } catch (error) {
    throw new Error("无效的 URL");
  }
  if (parsed.protocol !== "https:") {
    throw new Error("仅支持 HTTPS 地址");
  }
  return parsed.toString();
}

/**
 * 获取JSON数据
 * @param {string} url - 请求URL
 * @param {Object} [options]
 * @param {number} [options.timeoutMs] - 超时时间
 * @returns {Promise<any>} JSON数据
 */
function fetchJson(url, options = {}) {
  const timeoutMs = options.timeoutMs || DEFAULT_TIMEOUT_MS;

  return new Promise((resolve, reject) => {
    let target;
    try {
      target = ensureHttpsUrl(url);
    } catch (error) {
      reject(error);
      return;
    }

    const req = https.get(
      target,
      {
        headers: {
          Accept: "application/vnd.github+json",
          "User-Agent": "obs-config-server",
        },
      },
      (res) => {
        let data = "";
        let totalBytes = 0;
        let finished = false;

        const fail = (error) => {
          if (finished) return;
          finished = true;
          reject(error);
        };

        res.on("data", (chunk) => {
          if (finished) return;
          totalBytes += chunk.length;
          if (totalBytes > MAX_JSON_BYTES) {
            fail(new Error("响应内容过大"));
            res.resume();
            return;
          }
          data += chunk.toString();
        });

        res.on("end", () => {
          if (finished) return;
          finished = true;
          if (res.statusCode && res.statusCode >= 200 && res.statusCode < 300) {
            try {
              resolve(JSON.parse(data));
            } catch (error) {
              reject(new Error("解析响应失败"));
            }
            return;
          }
          reject(new Error(`HTTP ${res.statusCode}: ${res.statusMessage}`));
        });

        res.on("error", fail);
      },
    );

    req.setTimeout(timeoutMs, () => {
      req.destroy(new Error("请求超时"));
    });
    req.on("error", reject);
  });
}

/**
 * 下载文件
 * @param {string} url - 下载URL
 * @param {string} destPath - 目标路径
 * @param {number} redirects - 重定向次数
 * @returns {Promise<void>}
 */
function downloadFile(url, destPath, redirects = 0) {
  return new Promise((resolve, reject) => {
    let target;
    try {
      target = ensureHttpsUrl(url);
    } catch (error) {
      reject(error);
      return;
    }

    const isZipballApi = target.includes("/zipball/");

    const headers = {
      "User-Agent": "obs-config-server",
    };

    // zipball API 不使用 Accept 头（GitHub 会自动返回 zip）
    if (!isZipballApi) {
      headers["Accept"] = "application/octet-stream";
    }

    log.debug(
      `下载 ${target.split("/").pop()} (headers: ${JSON.stringify(headers)})`,
    );

    let settled = false;
    const fail = (error, req) => {
      if (settled) return;
      settled = true;
      if (req) req.destroy();
      try {
        if (fs.existsSync(destPath)) fs.unlinkSync(destPath);
      } catch (cleanupError) {
        // ignore cleanup error
      }
      reject(error);
    };

    const req = https.get(target, { headers }, (res) => {
      if (
        res.statusCode &&
        res.statusCode >= 300 &&
        res.statusCode < 400 &&
        res.headers.location
      ) {
        res.resume();
        if (redirects >= 5) {
          fail(new Error("下载重定向次数过多"), req);
          return;
        }
        const nextUrl = new URL(res.headers.location, target).toString();
        log.debug(`重定向到: ${nextUrl}`);
        settled = true;
        downloadFile(nextUrl, destPath, redirects + 1)
          .then(resolve)
          .catch(reject);
        return;
      }

      if (!res.statusCode || res.statusCode < 200 || res.statusCode >= 300) {
        res.resume();
        fail(
          new Error(
            `下载失败: HTTP ${res.statusCode}${res.statusMessage ? " " + res.statusMessage : ""}`,
          ),
          req,
        );
        return;
      }

      const fileStream = fs.createWriteStream(destPath);
      let totalBytes = 0;

      res.on("data", (chunk) => {
        totalBytes += chunk.length;
        if (totalBytes > MAX_DOWNLOAD_BYTES) {
          res.destroy();
          fileStream.destroy();
          fail(new Error("下载文件过大"), req);
        }
      });

      res.on("error", (error) => {
        fileStream.destroy();
        fail(error, req);
      });

      fileStream.on("error", (error) => {
        res.destroy();
        fail(error, req);
      });

      fileStream.on("finish", () => {
        if (settled) return;
        settled = true;
        fileStream.close(() => resolve());
      });

      res.pipe(fileStream);
    });

    req.setTimeout(DEFAULT_TIMEOUT_MS, () => {
      req.destroy(new Error("下载超时"));
    });
    req.on("error", (error) => fail(error, req));
  });
}

module.exports = {
  fetchJson,
  downloadFile,
};

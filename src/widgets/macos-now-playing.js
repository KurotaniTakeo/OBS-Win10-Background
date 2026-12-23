/**
 * macOS Now Playing 后端
 * 通过 nowplaying-cli (>= 2.0) 读取系统正在播放信息，并单独按需获取专辑封面。
 */

const { spawn } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");

const DEFAULT_POLL_INTERVAL_MS = 1000;
const DEFAULT_MISSING_RETRY_MS = 5000;
const DEFAULT_ERROR_RETRY_MS = 3000;
// nowplaying-cli 内置最长 3.5 秒等待（macOS 15.4+ 回退查询），超时需略高于它
const DEFAULT_COMMAND_TIMEOUT_MS = 5000;
const MAX_ARTWORK_ATTEMPTS = 4;
const MAX_STDOUT_BYTES = 8 * 1024 * 1024;
const MAX_STDERR_CHARS = 600;

const METADATA_ARGS = [
  "get",
  "--json",
  "title",
  "artist",
  "album",
  "playbackRate",
  "uniqueIdentifier",
];
const ARTWORK_ARGS = ["get", "--json", "artworkData", "artworkMIMEType"];

function parsePositiveInt(value, fallback) {
  const number = Number(value);
  if (!Number.isFinite(number) || number <= 0) return fallback;
  return Math.round(number);
}

function isExecutableFile(filePath) {
  if (!filePath) return false;
  try {
    const stat = fs.statSync(filePath);
    if (!stat.isFile()) return false;
    fs.accessSync(filePath, fs.constants.X_OK);
    return true;
  } catch (error) {
    return false;
  }
}

function resolveCliPath(env) {
  const source = env || process.env;
  const candidates = [];
  if (source.NOWPLAYING_CLI_PATH) {
    candidates.push(source.NOWPLAYING_CLI_PATH);
  }

  const pathEntries = String(source.PATH || "")
    .split(path.delimiter)
    .filter(Boolean);
  pathEntries.forEach((entry) => {
    candidates.push(path.join(entry, "nowplaying-cli"));
  });

  candidates.push(
    "/opt/homebrew/bin/nowplaying-cli",
    "/usr/local/bin/nowplaying-cli",
    "/opt/local/bin/nowplaying-cli",
  );

  const home = source.HOME || os.homedir();
  if (home) {
    candidates.push(path.join(home, ".local", "bin", "nowplaying-cli"));
  }

  const seen = new Set();
  for (const candidate of candidates) {
    if (seen.has(candidate)) continue;
    seen.add(candidate);
    if (isExecutableFile(candidate)) return candidate;
  }
  return null;
}

function cleanText(value) {
  if (value === null || value === undefined) return "";
  const text = String(value).trim();
  return text.toLowerCase() === "null" ? "" : text;
}

function summarizeError(error) {
  if (!error) return "未知错误";
  const code = error.code ? `${error.code}: ` : "";
  const stderr = cleanText(error.stderr);
  const message = stderr || cleanText(error.message) || "未知错误";
  return `${code}${message}`.slice(0, 300);
}

class MacNowPlayingBackend {
  constructor(options) {
    const opts = options || {};
    this.onUpdate = opts.onUpdate;
    this.onUnavailable = opts.onUnavailable;
    this.logger = opts.logger || console;
    this.env = opts.env || process.env;
    this.pollIntervalMs = parsePositiveInt(
      this.env.OBS_NOWPLAYING_INTERVAL_MS,
      DEFAULT_POLL_INTERVAL_MS,
    );
    this.missingRetryMs = parsePositiveInt(
      this.env.OBS_NOWPLAYING_MISSING_RETRY_MS,
      DEFAULT_MISSING_RETRY_MS,
    );
    this.errorRetryMs = parsePositiveInt(
      this.env.OBS_NOWPLAYING_ERROR_RETRY_MS,
      DEFAULT_ERROR_RETRY_MS,
    );
    this.commandTimeoutMs = parsePositiveInt(
      this.env.OBS_NOWPLAYING_TIMEOUT_MS,
      DEFAULT_COMMAND_TIMEOUT_MS,
    );

    this.started = false;
    this.stopped = false;
    this.timer = null;
    this.child = null;
    this.cliPath = null;
    this.failures = 0;
    this.lastDiagnostic = "";
    this.lastReason = null;
    this.trackKey = "";
    this.artworkKey = "";
    this.artworkAttempts = 0;
    this.cachedArtwork = null;
  }

  getDependency() {
    const cliPath = resolveCliPath(this.env);
    return {
      name: "nowplaying-cli",
      requiredVersion: "2.0+",
      installed: !!cliPath,
      path: cliPath,
      installCommand: "brew install nowplaying-cli",
      upgradeCommand: "brew upgrade nowplaying-cli",
      downloadUrl: "https://github.com/kirtan-shah/nowplaying-cli/releases",
      docsUrl: "https://github.com/kirtan-shah/nowplaying-cli#installation",
    };
  }

  start() {
    if (this.started) return;
    this.started = true;
    this.stopped = false;
    this.cliPath = resolveCliPath(this.env);
    if (this.cliPath) {
      this.failures = 0;
      this.schedule(0);
    } else {
      this.emitUnavailable("dependency-missing");
      this.schedule(this.missingRetryMs);
    }
  }

  stop() {
    this.stopped = true;
    this.started = false;
    this.clearTimer();
    this.killChild();
  }

  recheck() {
    const cliPath = resolveCliPath(this.env);
    this.cliPath = cliPath;
    this.failures = 0;
    if (!cliPath) {
      this.emitUnavailable("dependency-missing");
      if (this.started) this.schedule(this.missingRetryMs);
      return false;
    }
    if (
      this.lastReason === "dependency-missing" ||
      this.lastReason === "backend-error"
    ) {
      this.emitUnavailable("waiting");
    }
    if (this.started) {
      this.clearTimer();
      this.schedule(0);
    }
    return true;
  }

  clearTimer() {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }

  killChild() {
    if (!this.child) return;
    try {
      this.child.kill("SIGKILL");
    } catch (error) {
      // ignore
    }
    this.child = null;
  }

  schedule(delay) {
    if (!this.started || this.stopped) return;
    this.clearTimer();
    this.timer = setTimeout(() => {
      this.timer = null;
      this.pollOnce();
    }, delay);
    if (typeof this.timer.unref === "function") this.timer.unref();
  }

  pollOnce() {
    if (!this.started || this.stopped) return;

    if (!this.cliPath) {
      this.cliPath = resolveCliPath(this.env);
      if (!this.cliPath) {
        this.emitUnavailable("dependency-missing");
        this.schedule(this.missingRetryMs);
        return;
      }
      this.failures = 0;
    }

    this.runCli(METADATA_ARGS, (error, output) => {
      if (!this.started || this.stopped) return;
      if (error) {
        this.handleFailure(error);
        return;
      }
      let data;
      try {
        data = this.parseJson(output);
      } catch (parseError) {
        parseError.code = "EPARSE";
        this.handleFailure(parseError);
        return;
      }
      this.handleMetadata(data);
    });
  }

  parseJson(output) {
    const text = String(output || "").trim();
    if (!text) return null;
    let data;
    try {
      data = JSON.parse(text);
    } catch (error) {
      throw new Error("nowplaying-cli 返回了无法解析的 JSON");
    }
    if (data === null) return null;
    if (Array.isArray(data)) return data.length ? data[0] : null;
    if (typeof data !== "object") {
      throw new Error("nowplaying-cli 返回了意外的数据类型");
    }
    return data;
  }

  handleMetadata(data) {
    const title = data ? cleanText(data.title) : "";
    const artist = data ? cleanText(data.artist) : "";
    const album = data ? cleanText(data.album) : "";

    if (!data || !title) {
      this.trackKey = "";
      this.artworkKey = "";
      this.artworkAttempts = 0;
      this.cachedArtwork = null;
      this.failures = 0;
      this.emitUnavailable("no-session");
      this.schedule(this.pollIntervalMs);
      return;
    }

    const uniqueIdentifier = cleanText(data.uniqueIdentifier);
    const trackKey = [uniqueIdentifier, title, artist, album].join("\u0001");
    const playbackRate = Number(data.playbackRate);
    const playbackStatus =
      Number.isFinite(playbackRate) && playbackRate > 0 ? "Playing" : "Paused";

    if (trackKey !== this.trackKey) {
      this.trackKey = trackKey;
      this.artworkKey = "";
      this.artworkAttempts = 0;
      this.cachedArtwork = null;
    }

    const needsArtwork =
      this.artworkKey !== trackKey &&
      this.artworkAttempts < MAX_ARTWORK_ATTEMPTS;

    if (needsArtwork) {
      this.artworkAttempts += 1;
      this.fetchArtwork(trackKey, title, artist, album, playbackStatus);
      return;
    }

    this.finishSnapshot(title, artist, album, playbackStatus);
  }

  fetchArtwork(trackKey, title, artist, album, playbackStatus) {
    this.runCli(ARTWORK_ARGS, (error, output) => {
      if (!this.started || this.stopped) return;
      if (!error) {
        try {
          const data = this.parseJson(output);
          const encoded = data ? cleanText(data.artworkData) : "";
          if (encoded) {
            const buffer = Buffer.from(encoded, "base64");
            if (buffer.length > 0) {
              this.cachedArtwork = {
                buffer,
                mime: cleanText(data.artworkMIMEType),
              };
              this.artworkKey = trackKey;
            }
          }
        } catch (parseError) {
          // 封面解析失败不影响曲目信息
        }
      }
      // 封面命令失败或数据无效时仍正常提交曲目，下一次轮询再重试封面
      this.finishSnapshot(title, artist, album, playbackStatus);
    });
  }

  finishSnapshot(title, artist, album, playbackStatus) {
    if (!this.started || this.stopped) return;
    const artwork =
      this.artworkKey === this.trackKey ? this.cachedArtwork : null;
    this.failures = 0;
    this.lastReason = null;
    this.reportDiagnostic("");
    if (typeof this.onUpdate === "function") {
      this.onUpdate({
        available: true,
        title,
        artist,
        album,
        appId: "nowplaying-cli",
        playbackStatus,
        trackKey: this.trackKey,
        artwork: artwork
          ? { buffer: artwork.buffer, mime: artwork.mime }
          : null,
      });
    }
    this.schedule(this.pollIntervalMs);
  }

  handleFailure(error) {
    const code = error && error.code;
    const diagnostic = summarizeError(error);

    if (code === "ENOENT" || code === "EACCES") {
      this.cliPath = null;
      this.failures += 1;
      this.emitUnavailable("dependency-missing", diagnostic);
      this.schedule(this.missingRetryMs);
      return;
    }

    this.failures += 1;
    this.reportDiagnostic(diagnostic);
    if (this.failures >= 2) {
      this.emitUnavailable("backend-error", diagnostic);
    }
    this.schedule(
      this.failures >= 2 ? this.errorRetryMs : this.pollIntervalMs,
    );
  }

  reportDiagnostic(diagnostic) {
    const next = String(diagnostic || "").slice(0, 300);
    if (next === this.lastDiagnostic) return;
    this.lastDiagnostic = next;
  }

  emitUnavailable(reason, diagnostic) {
    const diag = diagnostic || "";
    this.lastReason = reason;
    if (typeof this.onUnavailable === "function") {
      this.onUnavailable(reason, diag);
    }
  }

  runCli(args, callback) {
    if (!this.cliPath) {
      const error = new Error("未找到 nowplaying-cli");
      error.code = "ENOENT";
      callback(error);
      return;
    }

    let child;
    try {
      child = spawn(this.cliPath, args, {
        stdio: ["ignore", "pipe", "pipe"],
        windowsHide: true,
        shell: false,
      });
    } catch (error) {
      callback(error);
      return;
    }

    this.child = child;
    let stdout = "";
    let stderr = "";
    let stdoutBytes = 0;
    let finished = false;
    let timer = null;

    const finish = (error, output) => {
      if (finished) return;
      finished = true;
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
      if (this.child === child) this.child = null;
      callback(error, output);
    };

    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");

    child.stdout.on("data", (chunk) => {
      stdoutBytes += Buffer.byteLength(chunk);
      if (stdoutBytes > MAX_STDOUT_BYTES) {
        const error = new Error("nowplaying-cli 输出过大");
        error.code = "EOVERFLOW";
        try {
          child.kill("SIGKILL");
        } catch (killError) {
          // ignore
        }
        finish(error);
        return;
      }
      stdout += chunk;
    });

    child.stderr.on("data", (chunk) => {
      stderr = (stderr + chunk).slice(-MAX_STDERR_CHARS);
    });

    child.on("error", (error) => {
      finish(error);
    });

    child.on("close", (code, signal) => {
      if (finished) return;
      if (code === 0) {
        finish(null, stdout);
        return;
      }
      const error = new Error(
        `nowplaying-cli 退出异常 (${signal || code})`,
      );
      error.code = "ECLI";
      error.stderr = stderr;
      finish(error);
    });

    timer = setTimeout(() => {
      const error = new Error("nowplaying-cli 执行超时");
      error.code = "ETIMEDOUT";
      try {
        child.kill("SIGKILL");
      } catch (killError) {
        // ignore
      }
      finish(error);
    }, this.commandTimeoutMs);
    if (typeof timer.unref === "function") timer.unref();
  }
}

module.exports = {
  MacNowPlayingBackend,
  resolveCliPath,
};

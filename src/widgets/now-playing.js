/**
 * Now Playing 服务
 * Windows 通过系统自带 PowerShell 启动 SMTC 桥接进程；
 * macOS 通过 nowplaying-cli 读取系统正在播放信息。
 * 统一归一化歌曲信息并缓存专辑封面。
 */

const { spawn } = require("child_process");
const crypto = require("crypto");
const path = require("path");
const { MacNowPlayingBackend } = require("./macos-now-playing");
const { createLogger } = require("../utils/logger");

const log = createLogger("widgets");
const RESTART_DELAY_MS = 2000;
const MAX_ARTWORK_ENTRIES = 8;
const INACTIVE_STATUSES = new Set(["Stopped", "Closed"]);

function createHash(text) {
  return crypto.createHash("sha1").update(text, "utf8").digest("hex");
}

function sniffImageMime(buffer) {
  if (!buffer || buffer.length < 4) return "image/jpeg";
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47
  ) {
    return "image/png";
  }
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return "image/jpeg";
  }
  if (buffer.slice(0, 3).toString("ascii") === "GIF") {
    return "image/gif";
  }
  if (
    buffer.length >= 12 &&
    buffer.slice(0, 4).toString("ascii") === "RIFF" &&
    buffer.slice(8, 12).toString("ascii") === "WEBP"
  ) {
    return "image/webp";
  }
  if (buffer[0] === 0x42 && buffer[1] === 0x4d) {
    return "image/bmp";
  }
  return "image/jpeg";
}

function normalizeMime(declared, buffer) {
  const mime = String(declared || "").trim().toLowerCase();
  if (/^image\/(png|jpeg|jpg|webp|gif|bmp)$/.test(mime)) {
    return mime === "image/jpg" ? "image/jpeg" : mime;
  }
  return sniffImageMime(buffer);
}

class NowPlayingService {
  constructor(options) {
    const opts = options || {};
    this.rootDir = opts.rootDir || path.resolve(__dirname, "../..");
    this.platform = process.platform;
    this.supported =
      this.platform === "win32" || this.platform === "darwin";
    this.started = false;
    this.stopping = false;
    this.child = null;
    this.restartTimer = null;
    this.stdoutChunks = [];
    this.stderrTail = "";
    this.artwork = new Map();
    this.signature = "";
    this.lastDiagnostic = "";
    this.macBackend =
      this.platform === "darwin"
        ? new MacNowPlayingBackend({
            onUpdate: (snapshot) => this.handleMacSnapshot(snapshot),
            onUnavailable: (reason, diagnostic) =>
              this.setUnavailable(reason, diagnostic),
          })
        : null;
    const initialReason = !this.supported
      ? "unsupported-platform"
      : this.macBackend &&
          !this.macBackend.getDependency().installed
        ? "dependency-missing"
        : "waiting";
    this.state = this.createInactiveState(initialReason);
  }

  getDependencyInfo() {
    if (!this.macBackend) return null;
    return this.macBackend.getDependency();
  }

  getStatus() {
    const dependency = this.getDependencyInfo();
    let reason = this.state.reason;
    if (!this.supported) {
      reason = "unsupported-platform";
    } else if (dependency && !dependency.installed) {
      reason = "dependency-missing";
    } else if (!this.started) {
      reason = "waiting";
    }
    return {
      platform: this.platform,
      supported: this.supported,
      reason,
      started: this.started,
      dependency,
      state: this.state,
    };
  }

  recheck() {
    if (this.macBackend) {
      const found = this.macBackend.recheck();
      if (found && !this.started && this.state.reason === "dependency-missing") {
        this.setUnavailable("waiting");
      } else if (!found) {
        this.setUnavailable("dependency-missing");
      }
    }
    return this.getStatus();
  }

  createInactiveState(reason, diagnostic) {
    return {
      available: false,
      supported: this.supported,
      platform: this.platform,
      dependency: this.getDependencyInfo(),
      reason: reason || "no-session",
      diagnostic: diagnostic || null,
      trackId: null,
      title: "",
      artist: "",
      album: "",
      appId: "",
      playbackStatus: "Closed",
      artworkUrl: null,
      updatedAt: Date.now(),
    };
  }

  getState() {
    return this.state;
  }

  rememberArtwork(id, entry) {
    const key = String(id || "").toLowerCase();
    if (!key) return;
    if (this.artwork.has(key)) this.artwork.delete(key);
    this.artwork.set(key, entry);
    while (this.artwork.size > MAX_ARTWORK_ENTRIES) {
      const oldestKey = this.artwork.keys().next().value;
      this.artwork.delete(oldestKey);
    }
  }

  touchArtwork(id) {
    const key = String(id || "").toLowerCase();
    if (!this.artwork.has(key)) return;
    const entry = this.artwork.get(key);
    this.artwork.delete(key);
    this.artwork.set(key, entry);
  }

  getArtwork(id) {
    const key = String(id || "").toLowerCase();
    if (!/^[a-f0-9]{40}$/.test(key)) return null;
    const entry = this.artwork.get(key);
    if (!entry) return null;
    this.touchArtwork(key);
    return entry;
  }

  start() {
    if (this.started || !this.supported) return;
    this.started = true;
    this.stopping = false;
    if (this.macBackend) {
      this.macBackend.start();
      return;
    }
    this.spawnBridge();
  }

  stop() {
    this.stopping = true;
    this.started = false;
    if (this.macBackend) {
      this.macBackend.stop();
      return;
    }
    if (this.restartTimer) {
      clearTimeout(this.restartTimer);
      this.restartTimer = null;
    }
    if (this.child) {
      try {
        this.child.kill();
      } catch (error) {
        // ignore
      }
      this.child = null;
    }
  }

  spawnBridge() {
    if (this.stopping || !this.started) return;

    const scriptPath = path.join(__dirname, "smtc-bridge.ps1");
    const intervalMs = process.env.OBS_SMTC_INTERVAL_MS || "700";
    let child;
    try {
      child = spawn(
        "powershell.exe",
        [
          "-NoProfile",
          "-ExecutionPolicy",
          "Bypass",
          "-File",
          scriptPath,
          "-IntervalMs",
          intervalMs,
          "-ParentPid",
          String(process.pid),
        ],
        {
          windowsHide: true,
          stdio: ["ignore", "pipe", "pipe"],
        },
      );
    } catch (error) {
      this.setUnavailable("bridge-spawn-failed");
      this.scheduleRestart();
      return;
    }

    this.child = child;
    this.stdoutChunks = [];
    this.stderrTail = "";
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");

    child.stdout.on("data", (chunk) => {
      // 按块查找换行并一次性拼接完整行，避免封面 base64 大行反复拼接/切分阻塞事件循环
      let start = 0;
      let newlineIndex = chunk.indexOf("\n", start);
      while (newlineIndex !== -1) {
        const part = chunk.slice(start, newlineIndex);
        let line = part;
        if (this.stdoutChunks.length > 0) {
          this.stdoutChunks.push(part);
          line = this.stdoutChunks.join("");
          this.stdoutChunks = [];
        }
        this.handleBridgeLine(line);
        start = newlineIndex + 1;
        newlineIndex = chunk.indexOf("\n", start);
      }
      if (start < chunk.length) {
        this.stdoutChunks.push(chunk.slice(start));
      }
    });

    child.stderr.on("data", (chunk) => {
      this.stderrTail = (this.stderrTail + chunk).slice(-1200);
    });

    child.on("error", (error) => {
      log.warn("SMTC 桥接进程启动失败:", error.message);
      this.setUnavailable("bridge-spawn-failed");
    });

    child.on("exit", (code) => {
      if (this.child === child) this.child = null;
      if (this.stopping || !this.started) return;
      if (code && this.stderrTail) {
        log.warn("SMTC 桥接进程异常退出:", this.stderrTail.trim());
      }
      this.setUnavailable("bridge-restarting");
      this.scheduleRestart();
    });
  }

  scheduleRestart() {
    if (this.stopping || !this.started || this.restartTimer) return;
    this.restartTimer = setTimeout(() => {
      this.restartTimer = null;
      this.spawnBridge();
    }, RESTART_DELAY_MS);
    if (typeof this.restartTimer.unref === "function") {
      this.restartTimer.unref();
    }
  }

  handleBridgeLine(line) {
    const text = String(line || "").trim();
    if (!text) return;
    let message;
    try {
      message = JSON.parse(text);
    } catch (error) {
      return;
    }
    if (!message || typeof message !== "object") return;

    if (message.type === "diagnostic") {
      const diagnostic = String(message.message || "");
      if (diagnostic && diagnostic !== this.lastDiagnostic) {
        this.lastDiagnostic = diagnostic;
        log.warn("SMTC 桥接提示:", diagnostic);
      }
      return;
    }
    if (message.type === "error") {
      return;
    }
    if (message.type !== "state") return;

    if (!message.available) {
      this.setUnavailable(message.reason || "no-session");
      return;
    }

    const playbackStatus = String(message.playbackStatus || "Opened");
    if (INACTIVE_STATUSES.has(playbackStatus)) {
      this.setUnavailable("stopped");
      return;
    }

    const title = String(message.title || "").trim() || "未知曲目";
    const artist = String(message.artist || "").trim();
    const album = String(message.album || "").trim();
    const appId = String(message.appId || "").trim();
    const trackId = createHash(
      [appId, title, artist, album].join("\u0001"),
    ).slice(0, 20);

    let artworkId = null;
    const incomingArtworkId = String(message.artworkId || "").trim().toLowerCase();
    if (message.artworkData && incomingArtworkId) {
      const buffer = Buffer.from(String(message.artworkData), "base64");
      if (buffer.length > 0) {
        const mime = normalizeMime(message.artworkMime, buffer);
        this.rememberArtwork(incomingArtworkId, { buffer, mime });
      }
    }
    if (incomingArtworkId && this.artwork.has(incomingArtworkId)) {
      artworkId = incomingArtworkId;
      this.touchArtwork(incomingArtworkId);
    }

    const nextState = {
      available: true,
      supported: true,
      platform: this.platform,
      dependency: this.getDependencyInfo(),
      reason: null,
      diagnostic: null,
      trackId,
      title,
      artist,
      album,
      appId,
      playbackStatus,
      artworkUrl: artworkId
        ? `/api/widgets/now-playing/artwork/${artworkId}`
        : null,
    };
    this.commitState(nextState);
  }

  handleMacSnapshot(snapshot) {
    if (!snapshot || !snapshot.available) {
      this.setUnavailable(
        (snapshot && snapshot.reason) || "no-session",
        snapshot && snapshot.diagnostic,
      );
      return;
    }

    const title = String(snapshot.title || "").trim() || "未知曲目";
    const artist = String(snapshot.artist || "").trim();
    const album = String(snapshot.album || "").trim();
    const appId = String(snapshot.appId || "").trim();
    const trackKey = String(snapshot.trackKey || "");
    const trackId = createHash(
      [appId, trackKey, title, artist, album].join("\u0001"),
    ).slice(0, 20);
    const artworkId = createHash(`artwork\u0000${trackKey}`);

    if (snapshot.artwork && snapshot.artwork.buffer) {
      const buffer = snapshot.artwork.buffer;
      if (Buffer.isBuffer(buffer) && buffer.length > 0) {
        const mime = normalizeMime(snapshot.artwork.mime, buffer);
        this.rememberArtwork(artworkId, { buffer, mime });
      }
    }
    if (this.artwork.has(artworkId)) this.touchArtwork(artworkId);

    const nextState = {
      available: true,
      supported: true,
      platform: this.platform,
      dependency: this.getDependencyInfo(),
      reason: null,
      diagnostic: null,
      trackId,
      title,
      artist,
      album,
      appId,
      playbackStatus: String(snapshot.playbackStatus || "Paused"),
      artworkUrl: this.artwork.has(artworkId)
        ? `/api/widgets/now-playing/artwork/${artworkId}`
        : null,
    };
    this.commitState(nextState);
  }

  setUnavailable(reason, diagnostic) {
    const diag = String(diagnostic || "").slice(0, 300);
    if (diag && diag !== this.lastDiagnostic) {
      this.lastDiagnostic = diag;
      log.warn("Now Playing 提示:", diag);
    }
    const nextState = this.createInactiveState(reason, diag || null);
    // 保留 supported 标记，供 UI 区分平台不支持与暂时无歌曲
    nextState.supported = this.supported;
    this.commitState(nextState);
  }

  commitState(nextState) {
    const signature = JSON.stringify({
      available: nextState.available,
      supported: nextState.supported,
      platform: nextState.platform,
      dependencyInstalled: nextState.dependency
        ? nextState.dependency.installed
        : null,
      reason: nextState.reason,
      diagnostic: nextState.diagnostic,
      trackId: nextState.trackId,
      title: nextState.title,
      artist: nextState.artist,
      album: nextState.album,
      appId: nextState.appId,
      playbackStatus: nextState.playbackStatus,
      artworkUrl: nextState.artworkUrl,
    });
    if (signature === this.signature) return;
    this.signature = signature;
    const previousArtworkUrl = this.state ? this.state.artworkUrl : null;
    this.state = Object.assign({}, nextState, { updatedAt: Date.now() });
    if (this.state.artworkUrl !== previousArtworkUrl) {
      log.debug("Now Playing 封面已更新:", this.state.artworkUrl || "无封面");
    }
    this.emitChange(this.state);
  }

  emitChange(state) {
    if (typeof this.onChange === "function") {
      this.onChange(state);
    }
  }
}

module.exports = { NowPlayingService };

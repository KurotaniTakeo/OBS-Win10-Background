/**
 * Windows SMTC Now Playing 服务
 * 通过系统自带 PowerShell 启动桥接进程，归一化歌曲信息并缓存专辑封面。
 */

const { spawn } = require("child_process");
const crypto = require("crypto");
const path = require("path");

const RESTART_DELAY_MS = 2000;
const MAX_ARTWORK_ENTRIES = 4;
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
    this.supported = process.platform === "win32";
    this.started = false;
    this.stopping = false;
    this.child = null;
    this.restartTimer = null;
    this.stdoutBuffer = "";
    this.stderrTail = "";
    this.artwork = new Map();
    this.signature = "";
    this.lastDiagnostic = "";
    this.state = this.createInactiveState(
      this.supported ? "waiting" : "unsupported-platform",
    );
  }

  createInactiveState(reason) {
    return {
      available: false,
      supported: this.supported,
      reason: reason || "no-session",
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

  getArtwork(id) {
    const key = String(id || "").toLowerCase();
    if (!/^[a-f0-9]{40}$/.test(key)) return null;
    return this.artwork.get(key) || null;
  }

  start() {
    if (this.started || !this.supported) return;
    this.started = true;
    this.stopping = false;
    this.spawnBridge();
  }

  stop() {
    this.stopping = true;
    this.started = false;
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
    this.stdoutBuffer = "";
    this.stderrTail = "";
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");

    child.stdout.on("data", (chunk) => {
      this.stdoutBuffer += chunk;
      const lines = this.stdoutBuffer.split(/\r?\n/);
      this.stdoutBuffer = lines.pop() || "";
      lines.forEach((line) => this.handleBridgeLine(line));
    });

    child.stderr.on("data", (chunk) => {
      this.stderrTail = (this.stderrTail + chunk).slice(-1200);
    });

    child.on("error", (error) => {
      console.warn("⚠️ SMTC 桥接进程启动失败:", error.message);
      this.setUnavailable("bridge-spawn-failed");
    });

    child.on("exit", (code) => {
      if (this.child === child) this.child = null;
      if (this.stopping || !this.started) return;
      if (code && this.stderrTail) {
        console.warn("⚠️ SMTC 桥接进程异常退出:", this.stderrTail.trim());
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
        console.warn("⚠️ SMTC 桥接提示:", diagnostic);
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
        this.artwork.set(incomingArtworkId, { buffer, mime });
        while (this.artwork.size > MAX_ARTWORK_ENTRIES) {
          const oldestKey = this.artwork.keys().next().value;
          this.artwork.delete(oldestKey);
        }
      }
    }
    if (incomingArtworkId && this.artwork.has(incomingArtworkId)) {
      artworkId = incomingArtworkId;
    }

    const nextState = {
      available: true,
      supported: true,
      reason: null,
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

  setUnavailable(reason) {
    const nextState = this.createInactiveState(reason);
    // 保留 supported 标记，供 UI 区分平台不支持与暂时无歌曲
    nextState.supported = this.supported;
    this.commitState(nextState);
  }

  commitState(nextState) {
    const signature = JSON.stringify({
      available: nextState.available,
      supported: nextState.supported,
      reason: nextState.reason,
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
    this.state = Object.assign({}, nextState, { updatedAt: Date.now() });
    this.emitChange(this.state);
  }

  emitChange(state) {
    if (typeof this.onChange === "function") {
      this.onChange(state);
    }
  }
}

module.exports = { NowPlayingService };

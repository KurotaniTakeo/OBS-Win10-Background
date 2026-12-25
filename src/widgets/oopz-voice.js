/**
 * Oopz 本地语音状态服务
 * 连接 Oopz Windows 客户端内置浮层使用的本机 WebSocket（127.0.0.1:10274），
 * 读取当前语音频道成员快照，并检测成员加入 / 离开事件。
 * 使用前必须在 Oopz 客户端中开启“屏幕覆盖”（游戏内浮层）功能，否则通道可连接但不会推送成员快照。
 * 头像路径兼容当前 `%LOCALAPPDATA%\\oopz_cache\\...` 与旧版 `%TEMP%\\oopz\\...` 缓存目录。
 * 只监听固定回环地址，不读取账号凭据，也不向 Oopz 发送控制指令。
 */

const crypto = require("crypto");
const fs = require("fs");
const os = require("os");
const path = require("path");
const WebSocket = require("ws");
const { createLogger } = require("../utils/logger");

const log = createLogger("oopz");

const DEFAULT_URL = "ws://127.0.0.1:10274/";
const RECONNECT_DELAY_MS = 2000;
const BASELINE_SUPPRESS_MS = 1200;
const MAX_AVATAR_ENTRIES = 200;
const MAX_AVATAR_BYTES = 2 * 1024 * 1024;
const AVATAR_ID_RE = /^[a-f0-9]{40}$/;
const MAX_PAYLOAD_BYTES = 1024 * 1024;

function createHash(text) {
  return crypto.createHash("sha1").update(String(text), "utf8").digest("hex");
}

function getAllowedAvatarRoots() {
  const roots = [path.resolve(os.tmpdir(), "oopz")];
  const localAppData =
    process.env.LOCALAPPDATA || path.join(os.homedir(), "AppData", "Local");
  roots.push(path.resolve(localAppData, "oopz_cache"));
  return roots;
}

function isAllowedAvatarPath(filePath) {
  if (typeof filePath !== "string" || !filePath) return false;
  try {
    const resolved = path.resolve(filePath);
    const targetLower = resolved.toLowerCase();
    return getAllowedAvatarRoots().some((root) => {
      const rootLower = root.toLowerCase();
      return (
        targetLower === rootLower ||
        targetLower.startsWith(rootLower + path.sep.toLowerCase())
      );
    });
  } catch (error) {
    return false;
  }
}

function sniffImageMime(buffer) {
  if (!buffer || buffer.length < 4) return "image/png";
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
  return "image/png";
}

class OopzVoiceService {
  constructor(options) {
    const opts = options || {};
    this.url = opts.url || DEFAULT_URL;
    this.platform =
      typeof opts.platform === "string" && opts.platform
        ? opts.platform
        : process.platform;
    this.supported = this.platform === "win32";
    this.ws = null;
    this.started = false;
    this.reconnectTimer = null;
    this.connectionState = "stopped";
    this.lastError = "";
    this.voice = false;
    this.members = [];
    this.previousMembers = new Map();
    this.updatedAt = Date.now();
    this.baselineUntil = 0;
    this.signature = "";
    this.toastSeq = 0;
    this.avatarPaths = new Map();
    this.onChange = null;
    this.onToast = null;
  }

  set onChange(handler) {
    this._onChange = typeof handler === "function" ? handler : null;
  }

  get onChange() {
    return this._onChange || null;
  }

  set onToast(handler) {
    this._onToast = typeof handler === "function" ? handler : null;
  }

  get onToast() {
    return this._onToast || null;
  }

  emitState() {
    if (typeof this.onChange === "function") {
      try {
        this.onChange(this.getState());
      } catch (error) {
        log.error("推送 Oopz 状态失败", error);
      }
    }
  }

  emitToast(payload) {
    if (typeof this.onToast === "function") {
      try {
        this.onToast(payload);
      } catch (error) {
        log.error("推送 Oopz 进出提示失败", error);
      }
    }
  }

  getState() {
    const supported = this.supported;
    return {
      source: "oopz-local",
      platform: this.platform,
      supported: supported,
      state: supported ? this.connectionState : "unsupported",
      connected: supported && this.connectionState === "connected",
      voice: supported && this.voice,
      members: supported
        ? this.members.map((member) => ({
            key: member.key,
            name: member.name,
            avatarUrl: member.avatarUrl,
            talking: member.talking,
            muted: member.muted,
          }))
        : [],
      updatedAt: this.updatedAt,
      lastError: supported ? this.lastError : "",
    };
  }

  setConfig(config) {
    if (!this.supported) {
      this.stop();
      return;
    }
    const widgets =
      config && typeof config === "object" && config.widgets
        ? config.widgets
        : {};
    const oopz =
      widgets.oopz && typeof widgets.oopz === "object" ? widgets.oopz : {};
    const statusCards =
      widgets.statusCards && typeof widgets.statusCards === "object"
        ? widgets.statusCards
        : {};
    const shouldRun =
      oopz.enabled === true || statusCards.oopzMuteLink === true;
    if (shouldRun) {
      this.start();
    } else {
      this.stop();
    }
  }

  start() {
    if (!this.supported) return;
    if (this.started) return;
    this.started = true;
    this.lastError = "";
    this.connectionState = "connecting";
    this.resetVoiceState();
    this.emitState();
    this.connect();
  }

  stop() {
    const hadState =
      this.connectionState !== "stopped" ||
      this.voice ||
      this.members.length > 0;
    this.started = false;
    this.clearReconnectTimer();
    this.closeSocket();
    this.connectionState = "stopped";
    this.lastError = "";
    this.resetVoiceState();
    this.signature = "";
    if (hadState) this.emitState();
  }

  recheck() {
    if (!this.supported) return this.getState();
    this.started = true;
    this.clearReconnectTimer();
    this.closeSocket();
    this.lastError = "";
    this.connectionState = "connecting";
    this.resetVoiceState();
    this.signature = "";
    this.emitState();
    this.connect();
    return this.getState();
  }

  clearReconnectTimer() {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  closeSocket() {
    if (!this.ws) return;
    const socket = this.ws;
    this.ws = null;
    try {
      socket.removeAllListeners();
      socket.on("error", () => {});
      socket.close();
      if (typeof socket.terminate === "function") {
        socket.terminate();
      }
    } catch (error) {
      // ignore close errors
    }
  }

  resetVoiceState() {
    this.voice = false;
    this.members = [];
    this.previousMembers = new Map();
    this.updatedAt = Date.now();
    this.baselineUntil = Date.now() + BASELINE_SUPPRESS_MS;
  }

  scheduleReconnect() {
    if (!this.supported || !this.started || this.reconnectTimer) return;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (!this.started) return;
      this.connect();
    }, RECONNECT_DELAY_MS);
    if (typeof this.reconnectTimer.unref === "function") {
      this.reconnectTimer.unref();
    }
  }

  connect() {
    if (!this.supported || !this.started) return;
    this.clearReconnectTimer();
    this.closeSocket();
    if (!this.lastError && this.connectionState !== "connecting") {
      this.connectionState = "connecting";
      this.emitState();
    }

    let socket;
    try {
      socket = new WebSocket(this.url, {
        handshakeTimeout: 5000,
        perMessageDeflate: false,
        origin: "http://127.0.0.1",
      });
    } catch (error) {
      this.lastError = error.message || "无法连接 Oopz 本地通道";
      this.connectionState = "error";
      this.emitState();
      this.scheduleReconnect();
      return;
    }

    this.ws = socket;

    socket.on("open", () => {
      if (this.ws !== socket) return;
      this.lastError = "";
      this.connectionState = "connected";
      this.signature = "";
      this.resetVoiceState();
      log.debug("已连接 Oopz 本地浮层通道");
      this.emitState();
    });

    socket.on("message", (data) => {
      if (this.ws !== socket) return;
      this.handleRawMessage(data);
    });

    socket.on("error", (error) => {
      if (this.ws !== socket) return;
      const code = error && error.code ? error.code : "";
      this.lastError =
        code === "ECONNREFUSED"
          ? "未检测到 Oopz 本地浮层通道，请确认 Windows 版 Oopz 客户端正在运行"
          : (error && error.message) || "Oopz 本地通道连接失败";
      this.connectionState = "error";
      log.debug("Oopz 本地通道连接失败:", this.lastError);
      this.emitState();
    });

    socket.on("close", () => {
      if (this.ws !== socket) return;
      this.ws = null;
      if (this.connectionState === "connected") {
        this.lastError = "Oopz 本地浮层通道已断开";
        this.connectionState = "error";
      } else if (!this.lastError) {
        this.lastError = "Oopz 本地浮层通道已关闭";
        this.connectionState = "error";
      }
      this.resetVoiceState();
      this.signature = "";
      this.emitState();
      if (this.started) this.scheduleReconnect();
    });
  }

  handleRawMessage(data) {
    let text = "";
    try {
      if (typeof data === "string") {
        text = data;
      } else if (Buffer.isBuffer(data)) {
        if (data.length > MAX_PAYLOAD_BYTES) return;
        text = data.toString("utf8");
      } else if (Array.isArray(data)) {
        text = Buffer.concat(data).toString("utf8");
      } else {
        text = Buffer.from(data).toString("utf8");
      }
    } catch (error) {
      return;
    }
    if (!text || text.length > MAX_PAYLOAD_BYTES) return;
    let message;
    try {
      message = JSON.parse(text);
    } catch (error) {
      return;
    }
    if (!message || message.cmd !== "members") return;
    this.applyMembersSnapshot(message);
  }

  rememberAvatar(id, filePath) {
    if (this.avatarPaths.has(id)) {
      this.avatarPaths.delete(id);
    }
    this.avatarPaths.set(id, filePath);
    while (this.avatarPaths.size > MAX_AVATAR_ENTRIES) {
      const oldest = this.avatarPaths.keys().next().value;
      this.avatarPaths.delete(oldest);
    }
  }

  normalizeMembers(rawMembers) {
    if (!Array.isArray(rawMembers)) return [];
    const nameCounts = {};
    const seenKeys = {};
    const result = [];
    rawMembers.forEach((item) => {
      if (!item || typeof item !== "object") return;
      const name = typeof item.name === "string" ? item.name.trim().slice(0, 80) : "";
      if (!name) return;
      const count = (nameCounts[name] || 0) + 1;
      nameCounts[name] = count;
      let key = count === 1 ? name : `${name}#${count}`;
      while (seenKeys[key]) {
        key += "'";
      }
      seenKeys[key] = true;
      const avatarPath =
        typeof item.avatar === "string" ? item.avatar.trim() : "";
      let avatarUrl = "";
      if (avatarPath && isAllowedAvatarPath(avatarPath)) {
        const avatarId = createHash(avatarPath);
        this.rememberAvatar(avatarId, avatarPath);
        avatarUrl = `/api/widgets/oopz/avatar/${avatarId}`;
      }
      result.push({
        key,
        name,
        avatarUrl,
        talking: item.talking === true,
        muted: item.muted === true,
      });
    });
    return result;
  }

  buildSignature(voice, members) {
    return JSON.stringify({
      voice,
      members: members.map((member) => [
        member.key,
        member.avatarUrl,
        member.talking,
        member.muted,
      ]),
    });
  }

  applyMembersSnapshot(message) {
    const now = Date.now();
    const isVoice = message.voice === true;
    const nextMembers = isVoice ? this.normalizeMembers(message.members) : [];
    const signature = this.buildSignature(isVoice, nextMembers);

    if (!isVoice) {
      const hadState =
        this.voice || this.members.length > 0 || signature !== this.signature;
      this.voice = false;
      this.members = [];
      this.previousMembers = new Map();
      this.baselineUntil = now + BASELINE_SUPPRESS_MS;
      this.signature = signature;
      if (hadState) {
        this.updatedAt = now;
        this.emitState();
      }
      return;
    }

    const wasInVoice = this.voice;
    const previousMap = this.previousMembers;
    const nextMap = new Map();
    nextMembers.forEach((member) => nextMap.set(member.key, member));

    const previousKeys = Array.from(previousMap.keys());
    const nextKeys = Array.from(nextMap.keys());
    const keysChanged =
      previousKeys.length !== nextKeys.length ||
      previousKeys.some((key) => !nextMap.has(key));

    let inSuppression = now < this.baselineUntil || !wasInVoice;
    let added = [];
    let removed = [];

    if (!inSuppression) {
      nextMembers.forEach((member) => {
        if (!previousMap.has(member.key)) added.push(member);
      });
      previousKeys.forEach((key) => {
        if (!nextMap.has(key)) removed.push(previousMap.get(key));
      });
    }

    // 刚进入频道、刚连接或整房瞬间清空时只重建基线，不弹出进出提示。
    if (nextMembers.length === 0 && previousMap.size > 0) {
      inSuppression = true;
      this.baselineUntil = now + BASELINE_SUPPRESS_MS;
    }
    // 一次出现多个变化通常意味着切换频道，避免批量刷屏。
    if (added.length + removed.length > 1) {
      inSuppression = true;
      this.baselineUntil = now + BASELINE_SUPPRESS_MS;
      added = [];
      removed = [];
    }
    if (inSuppression) {
      added = [];
      removed = [];
      if (keysChanged || !wasInVoice) {
        this.baselineUntil = Math.max(this.baselineUntil, now + 500);
      }
    }

    const shouldEmitState = signature !== this.signature || !wasInVoice;
    this.voice = true;
    this.members = nextMembers;
    this.previousMembers = nextMap;
    this.signature = signature;
    if (shouldEmitState) {
      this.updatedAt = now;
      this.emitState();
    }

    if (added.length === 1 && removed.length === 0) {
      this.pushToast("join", added[0], now);
    } else if (removed.length === 1 && added.length === 0) {
      this.pushToast("leave", removed[0], now);
    }
  }

  pushToast(action, member, timestamp) {
    this.toastSeq += 1;
    this.emitToast({
      id: `oopz_${timestamp}_${this.toastSeq}`,
      action,
      member: {
        key: member.key,
        name: member.name,
        avatarUrl: member.avatarUrl || "",
      },
      at: timestamp,
    });
  }

  getAvatar(id) {
    if (!this.supported) return null;
    if (!AVATAR_ID_RE.test(String(id || "").toLowerCase())) return null;
    const key = String(id).toLowerCase();
    const filePath = this.avatarPaths.get(key);
    if (!filePath || !isAllowedAvatarPath(filePath)) return null;
    try {
      const stat = fs.statSync(filePath);
      if (!stat.isFile() || stat.size <= 0 || stat.size > MAX_AVATAR_BYTES) {
        return null;
      }
      const buffer = fs.readFileSync(filePath);
      return {
        buffer,
        mime: sniffImageMime(buffer),
      };
    } catch (error) {
      return null;
    }
  }
}

module.exports = { OopzVoiceService };

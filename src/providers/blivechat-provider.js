/**
 * blivechat 弹幕 Provider
 * 作为客户端连接本机 blivechat 的 /api/chat WebSocket，消费其归一化事件。
 * 不实现 B 站协议，也不在浏览器端暴露外部服务连接。
 */

const { EventEmitter } = require("events");
const WebSocket = require("ws");
const { createLogger } = require("../utils/logger");

const log = createLogger("providers");

const PROVIDER_ID = "blivechat";
const DOMAIN = "danmaku";
const DEFAULT_URL = "ws://127.0.0.1:12450/api/chat";
const CONFIG_DEBOUNCE_MS = 500;
const HEARTBEAT_INTERVAL_MS = 10000;
const RECONNECT_DELAYS_MS = [1000, 2000, 5000, 10000, 20000, 30000];
const LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost", "::1", "[::1]"]);
const MAX_CHAT_PER_SECOND = 25;
const MAX_OTHER_PER_SECOND = 60;
const RATE_BUCKET_LIMITS = {
  chat: MAX_CHAT_PER_SECOND,
  translation: MAX_CHAT_PER_SECOND,
  gift: MAX_OTHER_PER_SECOND,
  priority: MAX_OTHER_PER_SECOND,
};
const STABLE_CONNECTION_MS = 3000;

let fallbackIdSeq = 0;
function createFallbackId(prefix) {
  fallbackIdSeq += 1;
  return `${prefix}_${Date.now()}_${fallbackIdSeq}`;
}

const GUARD_NAMES = {
  1: "总督",
  2: "提督",
  3: "舰长",
};

const FATAL_ERROR_MESSAGES = {
  1: "身份码无效，当前仅支持通过直播间房间号连接",
  2: "blivechat 多次重连失败，请检查房间号或网络",
  3: "blivechat 连接数超过上限，请关闭多余的弹幕连接",
};

// 常见醒目留言价格档位（元 → 秒）；B 站和直播间可能调整，仅作为 blivechat 未透传官方时长时的推算
const SUPER_CHAT_DURATION_TIERS = [
  { price: 2, seconds: 5 },
  { price: 30, seconds: 60 },
  { price: 50, seconds: 120 },
  { price: 100, seconds: 300 },
  { price: 500, seconds: 1800 },
  { price: 1000, seconds: 3600 },
  { price: 2000, seconds: 7200 },
];
const SUPER_CHAT_MAX_DURATION_SEC = 7200;

function inferSuperChatDuration(price) {
  const amount = Number(price);
  if (!Number.isFinite(amount) || amount <= 0) {
    return SUPER_CHAT_DURATION_TIERS[0].seconds;
  }
  let seconds = SUPER_CHAT_DURATION_TIERS[0].seconds;
  for (const tier of SUPER_CHAT_DURATION_TIERS) {
    if (amount >= tier.price) {
      seconds = tier.seconds;
    } else {
      break;
    }
  }
  return Math.min(SUPER_CHAT_MAX_DURATION_SEC, seconds);
}

function resolveSuperChatDuration(data, price) {
  const candidates = [data.durationSec, data.time, data.duration];
  for (const candidate of candidates) {
    const value = Number(candidate);
    if (Number.isFinite(value) && value > 0) {
      return Math.min(86400, Math.round(value));
    }
  }
  return inferSuperChatDuration(price);
}

function normalizeText(value, fallback, maxLength) {
  if (typeof value !== "string" && typeof value !== "number") return fallback;
  const text = String(value).trim();
  if (!text) return fallback;
  return maxLength ? text.slice(0, maxLength) : text;
}

function normalizeNumber(value, fallback) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function normalizeTimestamp(value) {
  const number = normalizeNumber(value, 0);
  if (number <= 0) return Date.now();
  return number < 1e12 ? Math.round(number * 1000) : Math.round(number);
}

function isSafeHttpUrl(value) {
  if (typeof value !== "string" || !value) return false;
  try {
    const parsed = new URL(value);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch (error) {
    return false;
  }
}

function normalizeAvatarUrl(value) {
  const url = normalizeText(value, "", 600);
  return isSafeHttpUrl(url) ? url : "";
}

function normalizeRoomId(value) {
  const raw = typeof value === "string" || typeof value === "number"
    ? String(value)
    : "";
  const digits = raw.trim().replace(/\D/g, "").slice(0, 12);
  return /^\d{1,12}$/.test(digits) ? digits : "";
}

function normalizeServiceUrl(value) {
  const raw = normalizeText(value, "", 300) || DEFAULT_URL;
  let parsed;
  try {
    parsed = new URL(raw);
  } catch (error) {
    throw new Error("服务地址格式不正确");
  }
  if (parsed.protocol !== "ws:" && parsed.protocol !== "wss:") {
    throw new Error("服务地址必须以 ws:// 或 wss:// 开头");
  }
  if (!LOOPBACK_HOSTS.has(parsed.hostname.toLowerCase())) {
    throw new Error("服务地址仅支持本机回环地址（127.0.0.1、localhost 或 ::1）");
  }
  if (parsed.username || parsed.password) {
    throw new Error("服务地址不能包含用户名或密码");
  }
  if (!parsed.pathname || parsed.pathname === "/") {
    parsed.pathname = "/api/chat";
  }
  return parsed.toString();
}

class BlivechatProvider extends EventEmitter {
  constructor(options) {
    super();
    const opts = options || {};
    this.id = PROVIDER_ID;
    this.domain = DOMAIN;
    this.label = "blivechat";

    this.onMessage = typeof opts.onMessage === "function" ? opts.onMessage : null;
    this.onStatusChange =
      typeof opts.onStatusChange === "function" ? opts.onStatusChange : null;

    this.ws = null;
    this.generation = 0;
    this.desiredSignature = "";
    this.target = null;
    this.pendingTimer = null;
    this.reconnectTimer = null;
    this.heartbeatTimer = null;
    this.stableTimer = null;
    this.retryCount = 0;
    this.rateSecond = 0;
    this.rateBuckets = {};
    this.droppedCount = 0;
    this.lastSocketError = null;
    this.fatalMessage = "";
    this.status = this.createStatus("disabled", "未启用");
  }

  createStatus(state, message, extra) {
    return {
      id: this.id,
      domain: this.domain,
      label: this.label,
      state,
      connected: state === "connected",
      message: message || "",
      roomId: this.target ? this.target.roomId : "",
      url: this.target ? this.target.url : "",
      droppedCount: this.droppedCount,
      updatedAt: Date.now(),
      ...(extra || {}),
    };
  }

  setStatus(state, message, extra) {
    this.status = this.createStatus(state, message, extra);
    if (this.onStatusChange) {
      try {
        this.onStatusChange(this.getStatus());
      } catch (error) {
        log.error("弹幕状态回调失败", error);
      }
    }
  }

  getStatus() {
    return { ...this.status };
  }

  /**
   * 接收完整弹幕组件配置；只有连接相关字段变化时才重连。
   */
  configure(rawConfig) {
    const config = rawConfig && typeof rawConfig === "object" ? rawConfig : {};
    const enabled = config.enabled === true;
    const provider =
      typeof config.provider === "string" && config.provider
        ? config.provider
        : PROVIDER_ID;
    const rawUrl = normalizeText(config.blivechatUrl, "", 300) || DEFAULT_URL;
    const rawRoomId =
      typeof config.roomId === "string" || typeof config.roomId === "number"
        ? String(config.roomId).trim()
        : "";

    this.clearPendingTimer();

    if (!enabled) {
      this.desiredSignature = "";
      this.disconnect("disabled", "未启用");
      return;
    }

    if (provider !== PROVIDER_ID) {
      this.desiredSignature = "";
      this.disconnect("disabled", "当前数据源不是 blivechat");
      return;
    }

    if (!rawRoomId) {
      this.desiredSignature = "";
      this.disconnect("needs-config", "请填写直播间房间号");
      return;
    }

    const roomId = normalizeRoomId(rawRoomId);
    if (!roomId) {
      this.desiredSignature = "";
      this.disconnect("invalid-config", "房间号只能是 1–12 位数字");
      return;
    }

    let url;
    try {
      url = normalizeServiceUrl(rawUrl);
    } catch (error) {
      this.desiredSignature = "";
      this.disconnect("invalid-config", error.message);
      return;
    }

    const signature = `${url}|${roomId}`;
    if (signature === this.desiredSignature) return;

    this.desiredSignature = signature;
    this.target = { url, roomId };
    this.retryCount = 0;
    this.disconnectSocket();
    this.setStatus("connecting", "正在应用连接配置…");

    this.pendingTimer = setTimeout(() => {
      this.pendingTimer = null;
      this.connect();
    }, CONFIG_DEBOUNCE_MS);
  }

  recheck() {
    if (!this.target) {
      return this.getStatus();
    }
    this.retryCount = 0;
    this.fatalMessage = "";
    this.lastSocketError = null;
    this.clearReconnectTimer();
    this.clearPendingTimer();
    this.connect();
    return this.getStatus();
  }

  stop() {
    this.desiredSignature = "";
    this.disconnect("disabled", "未启用");
  }

  disconnect(state, message) {
    this.generation += 1;
    this.clearTimers();
    this.disconnectSocket();
    this.target = null;
    this.setStatus(state, message);
  }

  clearPendingTimer() {
    if (this.pendingTimer) {
      clearTimeout(this.pendingTimer);
      this.pendingTimer = null;
    }
  }

  clearReconnectTimer() {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  clearHeartbeatTimer() {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }

  clearStableTimer() {
    if (this.stableTimer) {
      clearTimeout(this.stableTimer);
      this.stableTimer = null;
    }
  }

  clearTimers() {
    this.clearPendingTimer();
    this.clearReconnectTimer();
    this.clearHeartbeatTimer();
    this.clearStableTimer();
  }

  disconnectSocket() {
    const socket = this.ws;
    this.ws = null;
    this.lastSocketError = null;
    this.clearHeartbeatTimer();
    this.clearStableTimer();
    if (!socket) return;
    socket.removeAllListeners();
    socket.on("error", () => {});
    try {
      if (
        socket.readyState === WebSocket.OPEN ||
        socket.readyState === WebSocket.CONNECTING
      ) {
        socket.terminate();
      }
    } catch (error) {
      // 忽略关闭旧连接时的异常
    }
  }

  connect() {
    if (!this.target) return;

    this.generation += 1;
    const generation = this.generation;
    const target = this.target;
    this.clearReconnectTimer();
    this.clearHeartbeatTimer();
    this.clearStableTimer();
    this.lastSocketError = null;
    this.fatalMessage = "";
    this.disconnectSocket();

    this.setStatus("connecting", `正在连接 ${target.url}`);

    let socket;
    try {
      socket = new WebSocket(target.url, {
        handshakeTimeout: 5000,
        perMessageDeflate: false,
      });
    } catch (error) {
      this.scheduleReconnect(error);
      return;
    }
    this.ws = socket;

    socket.on("open", () => {
      if (generation !== this.generation) return;
      this.clearStableTimer();
      this.stableTimer = setTimeout(() => {
        this.stableTimer = null;
        if (generation === this.generation) this.retryCount = 0;
      }, STABLE_CONNECTION_MS);
      if (typeof this.stableTimer.unref === "function") {
        this.stableTimer.unref();
      }
      this.ws = socket;
      this.sendJoinRoom(target.roomId);
      this.startHeartbeat();
      this.setStatus("connected", `房间 ${target.roomId}`);
    });

    socket.on("message", (data) => {
      if (generation !== this.generation) return;
      this.handleRawMessage(data);
    });

    socket.on("error", (error) => {
      if (generation !== this.generation) return;
      this.lastSocketError = error;
    });

    socket.on("close", (code, reasonBuffer) => {
      if (generation !== this.generation) return;
      this.ws = null;
      this.clearHeartbeatTimer();
      this.clearStableTimer();
      const fatal = this.fatalMessage;
      this.fatalMessage = "";
      this.lastSocketError = null;
      if (fatal) {
        // 致命错误（如身份码无效、连接数超限）停止自动重连，等待手动“重新连接”
        this.clearReconnectTimer();
        this.setStatus("error", fatal);
        return;
      }
      const reason = reasonBuffer ? reasonBuffer.toString("utf8") : "";
      const detail = this.describeSocketError(
        this.lastSocketError,
        code,
        reason,
      );
      this.lastSocketError = null;
      this.scheduleReconnect(detail);
    });
  }

  describeSocketError(error, code, reason) {
    if (error && error.code === "ECONNREFUSED") {
      return "无法连接 blivechat，请确认本机服务已启动且端口一致";
    }
    if (error && error.code === "ENOTFOUND") {
      return "找不到服务地址，请检查 blivechat 地址";
    }
    if (error && error.code === "ETIMEDOUT") {
      return "连接 blivechat 超时，请确认本机服务正在运行";
    }
    if (reason) return reason.slice(0, 200);
    if (error && error.message) return String(error.message).slice(0, 200);
    if (code === 1006) return "连接被关闭，请确认 blivechat 正在运行";
    return `连接已断开（${code}）`;
  }

  scheduleReconnect(detail) {
    if (!this.target) return;
    const reason =
      typeof detail === "string" && detail
        ? detail
        : "连接已断开";
    const delay =
      RECONNECT_DELAYS_MS[
        Math.min(this.retryCount, RECONNECT_DELAYS_MS.length - 1)
      ];
    this.retryCount += 1;
    this.clearReconnectTimer();
    this.setStatus("reconnecting", reason, {
      retryInMs: delay,
    });
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
    }, delay);
  }

  sendJoinRoom(roomId) {
    const payload = {
      cmd: 1,
      data: {
        roomKey: { type: 1, value: Number(roomId) },
        config: { autoTranslate: false },
      },
    };
    this.sendJson(payload);
  }

  startHeartbeat() {
    this.clearHeartbeatTimer();
    this.sendHeartbeat();
    this.heartbeatTimer = setInterval(() => {
      this.sendHeartbeat();
    }, HEARTBEAT_INTERVAL_MS);
  }

  sendHeartbeat() {
    this.sendJson({ cmd: 0, data: {} });
  }

  sendJson(payload) {
    const socket = this.ws;
    if (!socket || socket.readyState !== WebSocket.OPEN) return;
    try {
      socket.send(JSON.stringify(payload));
    } catch (error) {
      log.debug("发送 blivechat 消息失败", error.message);
    }
  }

  handleRawMessage(data) {
    let text = "";
    try {
      if (typeof data === "string") {
        text = data;
      } else if (Buffer.isBuffer(data)) {
        text = data.toString("utf8");
      } else if (Array.isArray(data)) {
        text = Buffer.concat(data).toString("utf8");
      } else if (data instanceof ArrayBuffer) {
        text = Buffer.from(data).toString("utf8");
      } else {
        text = String(data);
      }
    } catch (error) {
      return;
    }
    if (!text || text.length > 2 * 1024 * 1024) return;

    let packet;
    try {
      packet = JSON.parse(text);
    } catch (error) {
      return;
    }
    if (!packet || typeof packet !== "object") return;

    const cmd = Number(packet.cmd);
    if (cmd === 0) return;
    if (cmd === 8) {
      const data = packet.data && typeof packet.data === "object" ? packet.data : {};
      const message =
        FATAL_ERROR_MESSAGES[Number(data.type)] ||
        normalizeText(data.msg, "blivechat 返回错误", 200);
      this.fatalMessage = message;
      const socket = this.ws;
      if (socket) {
        try {
          socket.close();
        } catch (error) {
          // 忽略关闭异常，close 事件会触发重连
        }
      }
      return;
    }

    const events = this.parsePacket(cmd, packet.data);
    events.forEach((event) => {
      if (event) this.emitMessage(event);
    });
  }

  parsePacket(cmd, data) {
    switch (cmd) {
      case 2:
        return [this.mapChat(data)];
      case 3:
        return [this.mapGift(data)];
      case 4:
        return [this.mapGuard(data)];
      case 5:
        return [this.mapSuperChat(data)];
      case 6:
        return [this.mapSuperChatDelete(data)];
      case 7:
        return [this.mapTranslation(data)];
      default:
        return [];
    }
  }

  mapChat(data) {
    if (!Array.isArray(data)) return null;
    const author = normalizeText(data[2], "匿名用户", 80);
    const content = normalizeText(data[4], "", 2000);
    const contentType = Number(data[13]) || 0;
    const contentTypeParams = Array.isArray(data[14]) ? data[14] : [];
    const emoteUrl =
      contentType === 1 && isSafeHttpUrl(contentTypeParams[0])
        ? String(contentTypeParams[0]).slice(0, 600)
        : "";
    const translation = normalizeText(data[12], "", 2000);
    const medalLevel = Math.max(0, Math.round(normalizeNumber(data[10], 0)));
    const medalName = medalLevel > 0 ? normalizeText(data[17], "", 40) : "";
    const id = normalizeText(data[11], "", 120) || createFallbackId("chat");

    return {
      kind: "chat",
      id,
      provider: PROVIDER_ID,
      timestamp: normalizeTimestamp(data[1]),
      user: {
        name: author,
        uid: normalizeText(data[16], "", 80),
        type: Math.round(normalizeNumber(data[3], 0)),
        guardLevel: Math.max(0, Math.round(normalizeNumber(data[5], 0))),
        level: Math.max(0, Math.round(normalizeNumber(data[7], 0))),
        isNewbie: Boolean(data[8]),
        medalName,
        medalLevel,
        avatarUrl: normalizeAvatarUrl(data[0]),
      },
      content: {
        text: content,
        translation,
        emoteUrl,
        giftDanmaku: Boolean(data[6]),
      },
    };
  }

  mapGift(data) {
    if (!data || typeof data !== "object") return null;
    const author = normalizeText(data.authorName, "匿名用户", 80);
    const giftName = normalizeText(data.giftName, "礼物", 60);
    const num = Math.max(1, Math.round(normalizeNumber(data.num, 1)));
    const id = normalizeText(data.id, "", 120) || createFallbackId("gift");

    return {
      kind: "gift",
      id,
      provider: PROVIDER_ID,
      timestamp: normalizeTimestamp(data.timestamp),
      user: {
        name: author,
        uid: normalizeText(data.uid, "", 80),
        guardLevel: Math.max(0, Math.round(normalizeNumber(data.privilegeType, 0))),
        medalLevel: Math.max(0, Math.round(normalizeNumber(data.medalLevel, 0))),
        medalName: normalizeText(data.medalName, "", 40),
        avatarUrl: normalizeAvatarUrl(data.avatarUrl),
      },
      gift: {
        name: giftName,
        num,
        totalCoin: Math.max(0, normalizeNumber(data.totalCoin, 0)),
        totalFreeCoin: Math.max(0, normalizeNumber(data.totalFreeCoin, 0)),
      },
      content: {
        text: `赠送 ${giftName} ×${num}`,
      },
    };
  }

  mapGuard(data) {
    if (!data || typeof data !== "object") return null;
    const author = normalizeText(data.authorName, "匿名用户", 80);
    const guardLevel = Math.max(1, Math.round(normalizeNumber(data.privilegeType, 3)));
    const guardName = GUARD_NAMES[guardLevel] || "大航海";
    const months = Math.max(0, Math.round(normalizeNumber(data.num, 0)));
    const unit = normalizeText(data.unit, "月", 8);
    const id = normalizeText(data.id, "", 120) || createFallbackId("guard");

    return {
      kind: "guard",
      id,
      provider: PROVIDER_ID,
      timestamp: normalizeTimestamp(data.timestamp),
      user: {
        name: author,
        uid: normalizeText(data.uid, "", 80),
        guardLevel,
        medalLevel: Math.max(0, Math.round(normalizeNumber(data.medalLevel, 0))),
        medalName: normalizeText(data.medalName, "", 40),
        avatarUrl: normalizeAvatarUrl(data.avatarUrl),
      },
      guard: {
        level: guardLevel,
        name: guardName,
        months,
        unit,
      },
      content: {
        text: months > 0
          ? `开通 ${guardName} ×${months}${unit}`
          : `开通 ${guardName}`,
      },
    };
  }

  mapSuperChat(data) {
    if (!data || typeof data !== "object") return null;
    const author = normalizeText(data.authorName, "匿名用户", 80);
    const content = normalizeText(data.content, "", 2000);
    const price = Math.max(0, normalizeNumber(data.price, 0));
    const id = normalizeText(data.id, "", 120) || createFallbackId("sc");

    return {
      kind: "superchat",
      id,
      provider: PROVIDER_ID,
      timestamp: normalizeTimestamp(data.timestamp),
      user: {
        name: author,
        uid: normalizeText(data.uid, "", 80),
        guardLevel: Math.max(0, Math.round(normalizeNumber(data.privilegeType, 0))),
        medalLevel: Math.max(0, Math.round(normalizeNumber(data.medalLevel, 0))),
        medalName: normalizeText(data.medalName, "", 40),
        avatarUrl: normalizeAvatarUrl(data.avatarUrl),
      },
      price,
      durationSec: resolveSuperChatDuration(data, price),
      content: {
        text: content,
        translation: normalizeText(data.translation, "", 2000),
      },
    };
  }

  mapSuperChatDelete(data) {
    if (!data || typeof data !== "object" || !Array.isArray(data.ids)) {
      return null;
    }
    return {
      kind: "superchat-delete",
      id: `sc-del-${Date.now()}`,
      provider: PROVIDER_ID,
      timestamp: Date.now(),
      ids: data.ids.map((id) => String(id)).slice(0, 50),
    };
  }

  mapTranslation(data) {
    if (!Array.isArray(data)) return null;
    const id = normalizeText(data[0], "", 120);
    if (!id) return null;
    return {
      kind: "translation",
      id,
      provider: PROVIDER_ID,
      translation: normalizeText(data[1], "", 2000),
    };
  }

  emitMessage(event) {
    const second = Math.floor(Date.now() / 1000);
    if (second !== this.rateSecond) {
      this.rateSecond = second;
      this.rateBuckets = {};
    }
    const bucket =
      event.kind === "chat"
        ? "chat"
        : event.kind === "translation"
          ? "translation"
          : event.kind === "gift"
            ? "gift"
            : "priority";
    const limit = RATE_BUCKET_LIMITS[bucket] || MAX_CHAT_PER_SECOND;
    this.rateBuckets[bucket] = (this.rateBuckets[bucket] || 0) + 1;
    if (this.rateBuckets[bucket] > limit) {
      this.droppedCount += 1;
      return;
    }
    const payload = {
      ...event,
      provider: PROVIDER_ID,
      receivedAt: Date.now(),
    };
    if (this.onMessage) {
      try {
        this.onMessage(payload);
      } catch (error) {
        log.error("弹幕事件处理失败", error);
      }
    }
    this.emit("message", payload);
  }
}

module.exports = {
  BlivechatProvider,
  DEFAULT_URL,
  inferSuperChatDuration,
  normalizeRoomId,
  normalizeServiceUrl,
  resolveSuperChatDuration,
  SUPER_CHAT_DURATION_TIERS,
};

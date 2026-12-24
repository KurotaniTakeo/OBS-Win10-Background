/**
 * 颜色转换和处理工具类
 * 处理 HEX、RGB、HSL 格式的颜色转换
 */
class ColorUtils {
  /**
   * 计算颜色亮度（0-255）
   * @param {string} color - HEX或RGB颜色
   * @returns {number} 亮度值
   */
  static getColorBrightness(color) {
    let r, g, b;

    // 处理HEX颜色
    if (color.startsWith("#")) {
      r = parseInt(color.slice(1, 3), 16);
      g = parseInt(color.slice(3, 5), 16);
      b = parseInt(color.slice(5, 7), 16);
    }
    // 处理RGB颜色
    else if (color.startsWith("rgb")) {
      const match = color.match(/\d+/g);
      if (match) {
        r = parseInt(match[0]);
        g = parseInt(match[1]);
        b = parseInt(match[2]);
      }
    }

    // 计算亮度（WCAG标准）
    return (r * 299 + g * 587 + b * 114) / 1000;
  }

  /**
   * 颜色亮度调整
   * @param {string} color - HEX颜色
   * @param {number} amount - 调整量
   * @returns {string} 调整后的HEX颜色
   */
  static adjustColor(color, amount) {
    const hex = color.replace("#", "");

    let r = parseInt(hex.substring(0, 2), 16);
    let g = parseInt(hex.substring(2, 4), 16);
    let b = parseInt(hex.substring(4, 6), 16);

    r = Math.max(0, Math.min(255, r + amount));
    g = Math.max(0, Math.min(255, g + amount));
    b = Math.max(0, Math.min(255, b + amount));

    const rr = r.toString(16).padStart(2, "0");
    const gg = g.toString(16).padStart(2, "0");
    const bb = b.toString(16).padStart(2, "0");

    return "#" + rr + gg + bb;
  }

  /**
   * 16进制颜色转RGBA
   * @param {string} hex - HEX颜色
   * @param {number} alpha - 透明度
   * @returns {string} RGBA颜色
   */
  static hexToRgba(hex, alpha = 1) {
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }

  /**
   * RGB颜色转HEX
   * @param {string} rgb - RGB颜色
   * @returns {string} HEX颜色
   */
  static rgbToHex(rgb) {
    // 如果已经是HEX格式，直接返回
    if (rgb.startsWith("#")) {
      return rgb;
    }

    const match = rgb.match(/\d+/g);
    if (!match || match.length < 3) {
      return "#1a1a1a";
    }

    const r = parseInt(match[0]).toString(16).padStart(2, "0");
    const g = parseInt(match[1]).toString(16).padStart(2, "0");
    const b = parseInt(match[2]).toString(16).padStart(2, "0");
    return `#${r}${g}${b}`;
  }

  /**
   * HEX转RGB对象
   * @param {string} hex - HEX颜色
   * @returns {Object} RGB对象 {r, g, b}
   */
  static hexToRgb(hex) {
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    return { r, g, b };
  }

  /**
   * HEX转HSL
   * @param {string} hex - HEX颜色
   * @returns {Object} HSL对象 {h, s, l}
   */
  static hexToHsl(hex) {
    const { r, g, b } = ColorUtils.hexToRgb(hex);
    const rNorm = r / 255;
    const gNorm = g / 255;
    const bNorm = b / 255;

    const max = Math.max(rNorm, gNorm, bNorm);
    const min = Math.min(rNorm, gNorm, bNorm);
    const delta = max - min;

    let h = 0;
    let s = 0;
    let l = (max + min) / 2;

    if (delta !== 0) {
      s = l > 0.5 ? delta / (2 - max - min) : delta / (max + min);

      if (max === rNorm) {
        h = ((gNorm - bNorm) / delta + (gNorm < bNorm ? 6 : 0)) / 6;
      } else if (max === gNorm) {
        h = ((bNorm - rNorm) / delta + 2) / 6;
      } else {
        h = ((rNorm - gNorm) / delta + 4) / 6;
      }
    }

    return {
      h: Math.round(h * 360),
      s: Math.round(s * 100),
      l: Math.round(l * 100),
    };
  }

  /**
   * HSL转HEX
   * @param {number} h - 色调 (0-360)
   * @param {number} s - 饱和度 (0-100)
   * @param {number} l - 亮度 (0-100)
   * @returns {string} HEX颜色
   */
  static hslToHex(h, s, l) {
    h = h / 360;
    s = s / 100;
    l = l / 100;

    let r, g, b;

    if (s === 0) {
      r = g = b = l;
    } else {
      const hue2rgb = (p, q, t) => {
        if (t < 0) t += 1;
        if (t > 1) t -= 1;
        if (t < 1 / 6) return p + (q - p) * 6 * t;
        if (t < 1 / 2) return q;
        if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
        return p;
      };

      const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
      const p = 2 * l - q;
      r = hue2rgb(p, q, h + 1 / 3);
      g = hue2rgb(p, q, h);
      b = hue2rgb(p, q, h - 1 / 3);
    }

    const toHex = (x) => {
      const hex = Math.round(x * 255).toString(16);
      return hex.length === 1 ? "0" + hex : hex;
    };

    return "#" + toHex(r) + toHex(g) + toHex(b);
  }

  /**
   * 解析颜色输入 - 支持HEX、RGB、HSL格式
   * @param {string} input - 用户输入的颜色字符串
   * @param {string} format - 当前格式 (hex, rgb, hsl)
   * @returns {string|null} - 返回HEX格式颜色，无效返回null
   */
  static parseColorInput(input, format) {
    if (!input) return null;

    input = input.trim();

    try {
      if (format === "hex") {
        const hexMatch = input.match(/^#?([0-9A-Fa-f]{6})$/);
        if (hexMatch) {
          return "#" + hexMatch[1].toUpperCase();
        }
        const shortHexMatch = input.match(/^#?([0-9A-Fa-f]{3})$/);
        if (shortHexMatch) {
          const [r, g, b] = shortHexMatch[1].split("");
          return "#" + r + r + g + g + b + b;
        }
      } else if (format === "rgb") {
        const rgbMatch = input.match(
          /rgb\(?\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)?/,
        );
        if (rgbMatch) {
          const r = Math.max(0, Math.min(255, parseInt(rgbMatch[1])));
          const g = Math.max(0, Math.min(255, parseInt(rgbMatch[2])));
          const b = Math.max(0, Math.min(255, parseInt(rgbMatch[3])));
          return ColorUtils.rgbToHex(`rgb(${r}, ${g}, ${b})`);
        }
      } else if (format === "hsl") {
        const hslMatch = input.match(
          /hsl\(?\s*(\d+)°?\s*,\s*(\d+)%?\s*,\s*(\d+)%?\s*\)?/,
        );
        if (hslMatch) {
          const h = parseInt(hslMatch[1]) % 360;
          const s = Math.max(0, Math.min(100, parseInt(hslMatch[2])));
          const l = Math.max(0, Math.min(100, parseInt(hslMatch[3])));
          return ColorUtils.hslToHex(h, s, l);
        }
      }
    } catch (e) {
      ObsLog.scope("color").warn("颜色解析失败:", e);
    }

    return null;
  }

  /**
   * 归一化 HEX 颜色值
   * @param {string} value - 颜色字符串，支持 3 位或 6 位 HEX，可带 #
   * @returns {string|null} 小写 #rrggbb，无效返回 null
   */
  static normalizeHex(value) {
    if (typeof value !== "string") return null;
    let raw = value.trim().replace(/^#/, "");
    if (/^[0-9a-fA-F]{3}$/.test(raw)) {
      raw = raw
        .split("")
        .map((ch) => ch + ch)
        .join("");
    }
    if (!/^[0-9a-fA-F]{6}$/.test(raw)) return null;
    return "#" + raw.toLowerCase();
  }

  /**
   * 格式化颜色代码为界面显示字符串
   * HEX 显示 #RRGGBB，RGB/HSL 仅显示纯数字
   * @param {string} hex - HEX颜色
   * @param {string} format - 当前格式 (hex, rgb, hsl)
   * @returns {string}
   */
  static formatColorCode(hex, format = "hex") {
    const normalized = ColorUtils.normalizeHex(hex);
    if (!normalized) return "";
    if (format === "rgb") {
      const { r, g, b } = ColorUtils.hexToRgb(normalized);
      return `${r}, ${g}, ${b}`;
    }
    if (format === "hsl") {
      const { h, s, l } = ColorUtils.hexToHsl(normalized);
      return `${h}, ${s}, ${l}`;
    }
    return normalized.toUpperCase();
  }

  /**
   * 解析颜色代码输入
   * 兼容纯数字、逗号/空格分隔、中文逗号、#HEX、rgb()/hsl() 包装及 °/% 单位
   * @param {string} raw - 用户输入
   * @param {string} format - 目标格式 (hex, rgb, hsl)
   * @returns {string|null} 小写 #rrggbb，无效返回 null
   */
  static parseColorCode(raw, format = "hex") {
    if (typeof raw !== "string") return null;
    let text = raw.trim().replace(/，/g, ",");
    if (!text) return null;

    if (format === "hex") {
      return ColorUtils.normalizeHex(text.replace(/\s+/g, ""));
    }

    const wrapperMatch = text.match(/^(rgba?|hsla?)\s*\(([\s\S]*)\)\s*$/i);
    if (wrapperMatch) {
      const wrapperFormat = /^rgb/i.test(wrapperMatch[1]) ? "rgb" : "hsl";
      if (wrapperFormat !== format) return null;
      text = wrapperMatch[2];
    }

    const tokens = text.split(/[\s,]+/).filter(Boolean);
    if (tokens.length !== 3) return null;

    const nums = tokens.map((token) => {
      const cleaned = token.replace(/[°%]/g, "");
      if (!/^[-+]?\d*\.?\d+$/.test(cleaned)) return NaN;
      return Number(cleaned);
    });
    if (!nums.every((n) => Number.isFinite(n))) return null;

    if (format === "rgb") {
      const r = Math.max(0, Math.min(255, Math.round(nums[0])));
      const g = Math.max(0, Math.min(255, Math.round(nums[1])));
      const b = Math.max(0, Math.min(255, Math.round(nums[2])));
      return ColorUtils.rgbToHex(`rgb(${r}, ${g}, ${b})`);
    }

    const h = ((Math.round(nums[0]) % 360) + 360) % 360;
    const s = Math.max(0, Math.min(100, Math.round(nums[1])));
    const l = Math.max(0, Math.min(100, Math.round(nums[2])));
    return ColorUtils.hslToHex(h, s, l);
  }

  /**
   * 识别颜色字符串格式
   * @param {string} text - 颜色字符串
   * @param {string} currentFormat - 当前格式，用于纯数字歧义时的回退
   * @returns {string|null} hex / rgb / hsl / null
   */
  static detectColorFormat(text, currentFormat = "hex") {
    const raw = String(text || "")
      .trim()
      .replace(/，/g, ",");
    if (!raw) return null;
    if (/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(raw)) return "hex";
    if (/^rgba?\s*\(/i.test(raw)) return "rgb";
    if (/^hsla?\s*\(/i.test(raw)) return "hsl";
    if (!raw.includes(",") && /^([0-9a-f]{3}|[0-9a-f]{6})$/i.test(raw)) {
      return "hex";
    }
    if (/[%°]/.test(raw)) return "hsl";

    const tokens = raw.split(/[\s,]+/).filter(Boolean);
    if (
      tokens.length === 3 &&
      tokens.every((token) =>
        /^[-+]?\d*\.?\d+$/.test(token.replace(/[°%]/g, "")),
      )
    ) {
      if (currentFormat === "hsl") return "hsl";
      if (currentFormat === "rgb") return "rgb";
      return tokens.some(
        (token) => Number(token.replace(/[°%]/g, "")) > 255,
      )
        ? "hsl"
        : "rgb";
    }
    return null;
  }

  /**
   * HEX转HSV
   * @param {string} hex - HEX颜色
   * @returns {Object} HSV对象 {h: 0-360, s: 0-100, v: 0-100}
   */
  static hexToHsv(hex) {
    if (!hex || typeof hex !== "string") {
      return { h: 0, s: 0, v: 0 };
    }
    let raw = hex.trim().replace(/^#/, "");
    if (/^[0-9A-Fa-f]{3}$/.test(raw)) {
      raw = raw
        .split("")
        .map((ch) => ch + ch)
        .join("");
    }
    if (!/^[0-9A-Fa-f]{6}$/.test(raw)) {
      return { h: 0, s: 0, v: 0 };
    }

    const r = parseInt(raw.slice(0, 2), 16) / 255;
    const g = parseInt(raw.slice(2, 4), 16) / 255;
    const b = parseInt(raw.slice(4, 6), 16) / 255;

    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const delta = max - min;

    let h = 0;
    if (delta !== 0) {
      if (max === r) {
        h = ((g - b) / delta) % 6;
      } else if (max === g) {
        h = (b - r) / delta + 2;
      } else {
        h = (r - g) / delta + 4;
      }
      h *= 60;
      if (h < 0) h += 360;
    }

    const s = max === 0 ? 0 : (delta / max) * 100;
    const v = max * 100;

    return {
      h: Math.round(h * 10) / 10 % 360,
      s: Math.round(s * 10) / 10,
      v: Math.round(v * 10) / 10,
    };
  }

  /**
   * HSV转HEX
   * @param {number} h - 色调 (0-360)
   * @param {number} s - 饱和度 (0-100)
   * @param {number} v - 明度 (0-100)
   * @returns {string} HEX颜色
   */
  static hsvToHex(h, s, v) {
    const hue = ((Number(h) % 360) + 360) % 360;
    const sat = Math.max(0, Math.min(100, Number(s))) / 100;
    const val = Math.max(0, Math.min(100, Number(v))) / 100;

    const c = val * sat;
    const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
    const m = val - c;

    let r = 0;
    let g = 0;
    let b = 0;
    if (hue < 60) {
      r = c;
      g = x;
    } else if (hue < 120) {
      r = x;
      g = c;
    } else if (hue < 180) {
      g = c;
      b = x;
    } else if (hue < 240) {
      g = x;
      b = c;
    } else if (hue < 300) {
      r = x;
      b = c;
    } else {
      r = c;
      b = x;
    }

    const toHex = (channel) =>
      Math.round((channel + m) * 255)
        .toString(16)
        .padStart(2, "0");

    return "#" + toHex(r) + toHex(g) + toHex(b);
  }
}

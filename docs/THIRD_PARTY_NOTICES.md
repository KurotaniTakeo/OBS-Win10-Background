# 第三方软件与许可

本项目源代码以 MIT 许可证发布，完整条款见项目根目录的 `LICENSE`。感谢所有让本项目得以实现的第三方项目、工具与服务。

本文件区分“随应用分发”和“可选外部工具与服务”：前者随源码依赖或 Windows 便携包分发；后者由用户自行安装或运行，不包含在本项目中，仅按各自的许可证使用。

## 随应用分发的组件

### adm-zip

- 用途：解压应用自动更新包
- 项目地址：[cthackers/adm-zip](https://github.com/cthackers/adm-zip)
- 许可证：MIT
- 版权声明：Copyright (c) 2012 Another-D-Mention Software and other contributors

### ws

- 用途：连接本机 Oopz 浮层通道与外部 blivechat 弹幕服务
- 项目地址：[websockets/ws](https://github.com/websockets/ws)
- 许可证：MIT
- 版权声明：Copyright (c) 2011 Einar Otto Stangvik；Copyright (c) 2013 Arnout Kazemier and contributors；Copyright (c) 2016 Luigi Pinca and contributors

### Node.js 运行环境

- 用途：运行配置服务。源码运行时使用系统安装的 Node.js；Windows 便携包随附 `node.exe`
- 项目地址：[nodejs/node](https://github.com/nodejs/node)
- 许可证：MIT；Node.js 还包含按其各自许可证授权的第三方组件
- 版权声明：Copyright Node.js contributors. All rights reserved.
- 完整许可：构建 Windows 便携包时，会将对应 Node.js 版本的 `LICENSE` 一并放入便携包 `licenses/Node.js-LICENSE.txt`；在线版本见 [Node.js LICENSE](https://github.com/nodejs/node/blob/main/LICENSE)

### Fluent UI System Icons（配置页图标回退子集）

- 用途：配置页界面图标在缺少 Segoe MDL2 Assets 时的回退显示；OBS 场景图标不使用该回退
- 项目地址：[microsoft/fluentui-system-icons](https://github.com/microsoft/fluentui-system-icons)
- 许可证：MIT
- 版权声明：Copyright (c) Microsoft Corporation
- 分发形式：`public/fonts/w10-config-icons-fallback.woff2`。该文件由本项目使用上述开源 SVG 图标中的配置页子集生成，不是 Microsoft 提供的字体文件；仅包含配置页界面所需的图标码位
- 许可原文：[Fluent UI System Icons LICENSE](https://github.com/microsoft/fluentui-system-icons/blob/main/LICENSE)

```text
MIT License

Copyright (c) Microsoft Corporation

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

### MIT 许可证原文（adm-zip、ws）

```text
MIT License

Copyright (c) 2012 Another-D-Mention Software and other contributors
Copyright (c) 2011 Einar Otto Stangvik &lt;einaros@gmail.com&gt;
Copyright (c) 2013 Arnout Kazemier and contributors
Copyright (c) 2016 Luigi Pinca and contributors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## 可选外部工具与服务（未随本项目分发）

以下项目由用户自行安装或运行，不包含在本项目的源码、依赖或 Windows 便携包中；本项目仅通过命令行或本机网络接口与其交互。衷心感谢这些项目的作者与贡献者。

### nowplaying-cli

- 用途：在 macOS 上读取系统“正在播放”信息
- 项目地址：[kirtan-shah/nowplaying-cli](https://github.com/kirtan-shah/nowplaying-cli)
- 许可证：GNU General Public License v3.0（GPL-3.0）
- 许可原文：[nowplaying-cli LICENSE](https://github.com/kirtan-shah/nowplaying-cli/blob/main/LICENSE)
- 说明：本项目不包含其源代码或二进制文件，仅在 macOS 上通过命令行调用用户自行安装的单独程序。GPL-3.0 适用于 nowplaying-cli 本身，不改变本项目的 MIT 许可证。

### blivechat

- 用途：作为可选外部弹幕服务，提供归一化后的 B 站直播消息
- 项目地址：[xfgryujk/blivechat](https://github.com/xfgryujk/blivechat)
- 许可证：MIT（Copyright (c) 2019 xfgryujk）
- 说明：本项目不包含其源代码或二进制文件，仅通过本机 WebSocket 接口读取其输出。

## 第三方服务、运行环境与商标

### Windows 与 Microsoft

本项目是独立的非官方项目，与 Microsoft Corporation 及其关联公司无任何关联，未获 Microsoft 的认可、赞助或支持。

- “Windows”“Microsoft”“WinUI”“Segoe”等名称、标识与品牌归 Microsoft Corporation 或其关联公司所有
- 界面风格是对 Windows 10 时期 Fluent Design / WinUI 风格的独立仿制，不代表 Microsoft 官方设计或产品
- 本项目不包含 Microsoft 的源代码、字体文件或其他专有资产；Segoe MDL2 Assets 仅在用户已安装该字体的系统上通过 CSS 字体族引用。配置页图标回退字体由按 MIT 许可证发布的开源 Fluent UI System Icons SVG 生成（见上文），不是 Microsoft 的字体或专有图标文件
- Windows 便携包同样不包含 Segoe MDL2 Assets 字体文件；`public/fonts/w10-config-icons-fallback.woff2` 仅用于配置页，不参与 OBS 场景渲染

### Oopz

语音面板由本项目自行实现，与 Oopz 官方无关联，未获官方认可或支持；Oopz 名称及相关标识归其权利人所有。

- 仅在用户于 Oopz Windows 客户端中开启“屏幕覆盖”后，通过本机 `127.0.0.1:10274` 浮层通道读取当前语音频道成员
- 不保存 Oopz 账号凭据，不登录账号，也不向 Oopz 发送控制指令
- 该功能依赖客户端本地通道，可能因 Oopz 客户端更新而失效

### OBS Studio

本项目作为 OBS Studio 的浏览器源运行。OBS Studio 是独立的开源程序，按其自身许可证（GPL-2.0）发布，本项目不包含其源代码或二进制文件。本项目与 OBS Project 无关联，未获其认可或支持；“OBS”及相关标识归其权利人所有。感谢 [OBS Studio](https://github.com/obsproject/obs-studio) 项目及贡献者。

### Segoe MDL2 Assets

场景与配置页界面图标优先使用 Windows 内置的 Segoe MDL2 Assets 字体渲染。该字体由 Microsoft 提供并受其自身许可约束，本项目不随附或再分发该字体文件；其他平台需由用户自行安装，才能完整显示 OBS 场景中的图标。

### Fluent UI System Icons

配置页界面图标在缺少 Segoe MDL2 Assets 时，回退到随项目内置的 Fluent UI System Icons 子集。该子集按 MIT 许可证使用 Microsoft 开源的 SVG 图标生成，不是 Microsoft 提供的字体文件；OBS 场景不使用该回退。设置项位于「全局设置 → 图标库」，可选择自动、Segoe 优先或 Fluent 优先。

![SkiDesk 雪山与滑行轨迹](docs/media/alpine.jpg)

# SkiDesk

**在 iPhone 或 iPad 上，直接操作你的 Mac。** 点一下切到目标窗口，滑动手指对准小按钮，再调出键盘，把文字输到 Mac 当前的输入框里。

[English](README.md) · [原生安装](#原生安装) · [Safari 访问](#safari-访问) · [来源与许可](#来源与许可)

## 看看操作过程

![切换鼠标模式、在示例终端输入文字、隐藏悬浮控件](docs/media/tour.gif)

这段演示在 WebKit 中录制。画面由本地示例页面提供，终端根据 SkiDesk 网页客户端发出的输入事件显示文字。演示用于说明交互方式，无法反映真实网络延迟。

| 鼠标与显示设置 | 在当前窗口直接输入 |
| --- | --- |
| [![选择直接点按或滑动鼠标](docs/media/controls.png)](docs/media/controls.png) | [![终端快捷键和粘贴入口](docs/media/keyboard.png)](docs/media/keyboard.png) |

## 为手机操作设计

- **把屏幕留给桌面。** 顶部半透明状态条显示当前应用，底部只留键盘和设置。需要查看窗口边缘时，可以隐藏控制栏。
- **两种鼠标模式。** 直接点按适合大按钮，滑动鼠标适合精细定位。单指轻点左击，双指轻点右击，长按拖拽，双指滑动滚动，捏合缩放。
- **适配 Duo 折叠布局。** 在支持的布局中，上半屏显示 Mac，下半屏放键盘或触控板。普通手机也能在桌面上方直接唤起键盘。
- **按应用处理输入。** 网页版针对终端、Finder、Xcode 等调整快捷键。Mac 端为 Device Hub 等场景区分实体按键与普通文本。粘贴手机剪贴板内容需要手动触发。
- **按需要选择画面。** 可切换显示器、查看单个窗口，或试用临时扩展屏。扩展屏使用 macOS 私有 API，系统升级后可能失效。
- **语音可选。** Mac 已安装兼容版本的 Skydive 时，点麦克风，等到显示“正在聆听”再说话。SkiDesk 会缩短启动期间积压的静音。实际等待时间还取决于服务状态。
- **用通行密钥保护已保存的网页配对。** 需要浏览器和认证器支持 WebAuthn PRF。这个功能不能解锁 macOS 登录界面。

## 原生安装

需要 macOS 26、iOS 或 iPadOS 26 及以上版本，并使用带相应 SDK 的 Xcode。项目提供源码，部分原生界面使用英文。

```sh
git clone https://github.com/kuscholar/SkiDesk.git
cd SkiDesk
cp Config/Local.xcconfig.example Config/Local.xcconfig
open SkiDesk.xcodeproj
```

1. 在本机配置中填写自己的 `DEVELOPMENT_TEAM` 和唯一的 `OTONI_BUNDLE_PREFIX`。使用二维码直连时可保持 iCloud、账号及中继选项关闭。SwiftPM 会下载 WebRTC 159.0.0。
2. 在 Mac 上运行 **SkiDeskMac**，按提示授予屏幕录制和辅助功能权限。若系统要求重新打开应用，重启 Mac 端即可。
3. 在手机上运行 **SkiDeskIOS**。两台设备接入同一局域网或 Tailscale 网络。在 Mac 端选择 **SkiDesk iPhone app**，用 App 扫描二维码，在 Mac 上核对并批准配对。
4. 保持 Mac 菜单栏里的 SkiDesk 运行。首次配对中断或过期时，重新生成二维码。

从 C3 切换过来时需要重新配对。SkiDesk 使用独立的应用标识、钥匙串条目和 `skidesk://` 链接。两者默认都监听 TCP 7420，请避免同时运行两个主机端。

## Safari 访问

Mac 需要 Xcode、Node.js 24、npm 和 Tailscale。手机加入同一个 tailnet，确认 7420、7432 端口及 Tailscale 的 8446 HTTPS 路由未被占用。首次构建前退出已运行的主机端。

```sh
bash tools/browser-mac.sh --build
```

在手机 Safari 打开终端打印的 HTTPS 地址。在 Mac 配对窗口选择 **Safari**，将八位数字输入手机并在 Mac 上批准。使用时保持终端运行，按 Control-C 停止网页助手和前台 Serve 会话。下次使用可省略 `--build`。

## 使用边界

- 配对设备能查看屏幕并操作 Mac。仅批准自己发起的请求，不公开二维码或配对链接。只在个人设备上保存配对。
- 默认不配置托管账号和中继。直连优先使用 WebRTC，另有备用画面传输路径。可以选择[自建中继](server/README.md)。不要把网页助手的本机端口暴露到公网。
- 语音桥接可能暂时更改 Mac 默认输入，其他正在录音的应用也可能听到。用完请关闭麦克风。Skydive 由第三方独立提供。
- 本项目尚未经独立安全审计。开发目录和测试命令见[英文说明](README.md#development)。

## 来源与许可

SkiDesk 基于 Marcus Gibson 的 [C3](https://github.com/creedants/c3/tree/b707593660a4fc568ba2475c18c5e28cfc4ecc2b) 独立适配。C3 源自 Ayush Goyal 及 Otoni 贡献者开发的 [Otoni](https://github.com/ayush-goyal/otoni)。感谢上游提供远程桌面架构、Duo 支持和语音桥接。SkiDesk 主要改进了全屏交互、输入处理、网页配对保护与语音缓冲。

[MIT 许可证](LICENSE) · [第三方许可、设计参考及致谢](THIRD_PARTY_NOTICES.md) · [滑动输入词典](docs/SWIPE-WORDS.md)

本项目由社区独立维护，与 Apple、OpenAI 及上游项目没有官方隶属关系。

![SkiDesk — a skier traces two turns below an alpine ridge](docs/media/alpine.jpg)

# SkiDesk

**Control your Mac from an iPhone or iPad.** Tap a window, steer a tiny cursor target with a trackpad, or type into the focused app without leaving the desktop.

[中文说明](README.zh-CN.md) · [Demo](#a-quick-tour) · [Build](#build-the-native-apps) · [Safari](#connect-from-safari) · [Credits](#origins-and-license)

## A quick tour

![SkiDesk browser client switching to trackpad mode, typing into a sample terminal and hiding both overlays](docs/media/tour.gif)

*Recorded in WebKit with the SkiDesk browser controls. A local test page renders the sample desktop and echoes input events. The demo shows the UI, not a live network session or a latency benchmark.*

The desktop gets the whole screen. A translucent strip shows the active app. Two buttons at the bottom open the keyboard and settings. Hide both strips when you need to see the edges of a window.

| Choose a pointer mode | Type where the cursor is |
| --- | --- |
| [![Pointer and display controls](docs/media/controls.png)](docs/media/controls.png) | [![Keyboard shortcuts above the bottom edge](docs/media/keyboard.png)](docs/media/keyboard.png) |
| Tap the desktop directly or slide a finger like a trackpad. | The browser shortcut row adapts to apps such as Terminal, Finder and Xcode. |

## What makes SkiDesk different

- **One desktop, two ways to point.** Tap with one finger for a left click, tap with two for a right click. Long-press to drag, slide two fingers to scroll and pinch to zoom. Switch to relative control for small targets.
- **Room for the keyboard.** On supported Duo layouts, keep the desktop above the fold and the keys or trackpad below. On a single screen, bring up the input overlay and keep the Mac in view.
- **Precise input.** Paste text from your phone with an explicit action. The Mac host handles ordinary text and physical key events separately for apps such as Device Hub.
- **Choose the view.** Switch displays, focus on one window or try a temporary extended desktop. The extended display uses private macOS APIs and may break after an OS update.
- **Optional voice control.** With a compatible Skydive installation on the Mac, tap the microphone and wait for listening status. SkiDesk trims queued silence during startup and keeps the first words. Voice service startup and response times vary.
- **A browser route for travel.** Safari can remember a pairing. On compatible browsers and authenticators, a passkey with WebAuthn PRF protects the saved pairing. It does not unlock the macOS login screen.

## Build the native apps

Use Xcode with the required SDKs. Deployment targets are macOS 26 and iOS/iPadOS 26. This is a source distribution. The native app has English and Chinese controls, and the browser UI is primarily Chinese.

```sh
git clone https://github.com/kuscholar/SkiDesk.git
cd SkiDesk
cp Config/Local.xcconfig.example Config/Local.xcconfig
open SkiDesk.xcodeproj
```

1. In the local config, set `DEVELOPMENT_TEAM` and a unique `OTONI_BUNDLE_PREFIX`. Keep iCloud, account and relay options off for direct pairing. Swift Package Manager fetches WebRTC 159.0.0.
2. Run **SkiDeskMac** on the Mac. Grant **Screen Recording** to share the display and **Accessibility** to send input. Reopen the host if macOS requests it.
3. Run **SkiDeskIOS** on your device. Put both devices on the same LAN or Tailscale network. Select **SkiDesk iPhone app** on the Mac, scan its QR inside SkiDesk and approve the expected device on the Mac.
4. Keep the host running in the menu bar. If an invitation expires or a first pairing is interrupted, generate a fresh code.

Upgrading from C3? SkiDesk has its own bundle IDs, keychain entries and `skidesk://` links. Pair again. Both hosts default to TCP 7420, so run one at a time.

## Connect from Safari

Use a Mac with Xcode, Node.js 24, npm and Tailscale. Connect your phone to the same tailnet. Check that ports 7420, 7432 and the Tailscale HTTPS route on 8446 are free. Quit an existing host before the first build.

```sh
bash tools/browser-mac.sh --build
```

Open the printed HTTPS URL on your phone, select **Safari** in the Mac pairing window, enter the eight digits and approve the request. Leave the terminal running. Press Control-C to end the helper and foreground Serve session. On subsequent runs, omit `--build` to reuse the signed host.

## Privacy and limits

- A paired device can view the screen and interact with the Mac. Approve only requests you initiated. Keep QR codes and pairing links private. Remember a pairing only on a personal device.
- The direct route uses WebRTC when available with a fallback through the signaling connection. A [self-hosted relay](server/README.md) is optional. The default config contains no hosted account or relay endpoint.
- The microphone bridge can temporarily change the Mac's default input. Other recording apps may hear it. Turn off voice when finished. Skydive is a separate service with its own terms and availability.
- The browser helper is designed for a private tailnet. Do not expose its loopback port publicly. This project has not had an independent security audit.

## Development

```sh
swift test --package-path Packages/OtoniKit
(cd browser && npm ci --ignore-scripts && node --test)
```

| Directory | Role |
| --- | --- |
| [Apps/Mac](Apps/Mac) | Screen capture, input, audio bridge and pairing approval |
| [Apps/iOS](Apps/iOS) | Native remote, fold-aware layout and voice controls |
| [Packages/OtoniKit](Packages/OtoniKit) | Shared protocol, media plumbing, tests and CLI |
| [browser](browser) | Mobile web client and local helper |
| [server](server) | Optional relay |

## Origins and license

SkiDesk is an independent adaptation of [C3 by Marcus Gibson](https://github.com/creedants/c3/tree/b707593660a4fc568ba2475c18c5e28cfc4ecc2b), built on [Otoni by Ayush Goyal and the Otoni contributors](https://github.com/ayush-goyal/otoni). The original MIT notice is preserved. The original projects supplied the remote desktop foundation, Duo support and voice bridge. SkiDesk builds on them with revised controls, input handling, browser pairing protection and voice buffering.

[MIT license](LICENSE) · [Third-party licenses, design references and attribution](THIRD_PARTY_NOTICES.md) · [Swipe dictionary](docs/SWIPE-WORDS.md)

SkiDesk is independent of Apple, OpenAI and the upstream projects.

# Sources and third-party notices

SkiDesk is an independent derivative maintained by [kuscholar](https://github.com/kuscholar). No endorsement by the projects or companies named here is implied.

## Code lineage

- [C3 by Marcus Gibson](https://github.com/creedants/c3/tree/b707593660a4fc568ba2475c18c5e28cfc4ecc2b) is the direct source snapshot. Its contributions include the Mac and iOS targets, Duo layouts, remote display controls, the Safari client and the English swipe keyboard. [Original license](https://github.com/creedants/c3/blob/b707593660a4fc568ba2475c18c5e28cfc4ecc2b/LICENSE).
- [Otoni by Ayush Goyal and the Otoni contributors](https://github.com/ayush-goyal/otoni) is the foundation of C3. It supplies the underlying pairing and transport architecture, voice bridge and relay. The [MIT license](LICENSE) retains **Copyright (c) 2026 Otoni contributors**. The names OtoniKit and OtoniCore, protocol labels and some build keys remain for source or wire compatibility.
- SkiDesk changes include the folding/fullscreen experience, floating input controls, direct and relative input refinements, Mac keyboard and paste handling, the browser pairing vault, voice buffering and readiness, app identities, artwork and deployment settings. This is a source snapshot without upstream Git history. The separate C3 Phone experiment, hosted website and upstream brand images are omitted.

## Native dependencies and data

| Component | Terms and distribution notes |
| --- | --- |
| [WebRTC](https://webrtc.org/support/license) via [stasel/WebRTC 159.0.0](https://github.com/stasel/WebRTC/tree/bd2581ba9b7303ce058fc29bf8b387736991a930) | WebRTC project authors, BSD 3-Clause. See the [binary license](Apps/Shared/Art/WebRTC-BSD-3-Clause.txt), [wrapper license](https://github.com/stasel/WebRTC/blob/bd2581ba9b7303ce058fc29bf8b387736991a930/LICENSE.md) and upstream patent terms. SwiftPM downloads the binary separately. |
| [popular-english-words 1.0.2](https://www.npmjs.com/package/popular-english-words/v/1.0.2) | Tim Koop, ISC. C3 filtered and reordered the [word list](docs/SWIPE-WORDS.md) for offline swipe input. |
| [cloudflared](https://github.com/cloudflare/cloudflared/blob/master/LICENSE) | Optional external tunnel program, Apache-2.0. The Mac app can download it separately. No executable is vendored here. |

The native targets include the MIT, WebRTC and dictionary notices as resources. Before distributing binaries, check the complete acknowledgements for the actual framework build, bundled codecs, platform SDK terms and any additional components you include.

## Browser and optional relay

The [browser lockfile](browser/package-lock.json) pins the client dependencies. Their full notices are included below.

- [Noble Ciphers](browser/licenses/ciphers.txt), [Curves](browser/licenses/curves.txt) and [Hashes](browser/licenses/hashes.txt) — MIT. The browser helper includes the notices in the JS bundle.
- [ws](browser/licenses/ws.txt) and [esbuild](browser/licenses/esbuild.txt) — MIT. Keep the notices when distributing bundles containing their code.
- The [optional relay](server/package.json) uses Wrangler and Cloudflare Workers types (MIT OR Apache-2.0), TypeScript (Apache-2.0) and ws (MIT) as development dependencies. Review the [lockfile](server/pnpm-lock.yaml) and upstream license files when redistributing tooling. No runtime or installed dependency tree is committed.

## Design references

Nimvo and RealVNC Viewer informed the fullscreen and pointer interaction goals. C3 [credits Pocketdive](https://github.com/creedants/c3/blob/b707593660a4fc568ba2475c18c5e28cfc4ecc2b/README.md#L41) for inspiration for the browser and camera workflow. These are design references. No third-party proprietary app, artwork or source from those products is bundled.

The SkiDesk mountain mark was drawn for this project. The alpine banner was generated for this project with OpenAI image generation. The interface captures use a synthetic desktop. Product names and marks belong to their respective owners. Skydive is optional and supplied separately. Apple, OpenAI, Tailscale and other named vendors do not sponsor this project.

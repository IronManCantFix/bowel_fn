> [!NOTE]
> **fnOS NAS Edition Notice**: This repository ([IronManCantFix/bowel_fn](https://github.com/IronManCantFix/bowel_fn)) is a community **fnOS (飞牛私有云) native `.fpk` NAS edition** based on the upstream [Bowel](https://github.com/21stware/bowel) project, adding an embedded Paper-theme Web UI, fnOS Unified Gateway (`app.sock`) zero-port access, and GitHub Releases self-update. Sincere thanks to the original author **Oboo Cheng** and the upstream **[21stware/bowel](https://github.com/21stware/bowel)** project!
>
> See [README.md](README.md) for the Chinese documentation & fnOS installation guide. Below is the upstream Bowel English README.

<p align="center">
  <img src="site/icon.png" width="112" alt="Bowel">
</p>

<h1 align="center">Bowel</h1>

<p align="center">
Bowel is a <a href="https://github.com/MetaCubeX/mihomo">mihomo</a> (Clash Meta) client for macOS, Windows, Linux and Android: a native app, not Electron or a WebView.
</p>

<p align="center">
  <a href="https://github.com/IronManCantFix/bowel_fn/releases/latest"><b>fnOS Releases</b></a> ·
  <a href="https://github.com/21stware/bowel">Upstream Repo</a> ·
  <a href="https://bowel.dev/">Website</a> ·
  <a href="https://bowel.dev/en/docs/">Docs</a> ·
  <a href="README.md">简体中文（NAS 版）</a> ·
  <a href="README.tr.md">Türkçe</a>
</p>

<p align="center">
  <a href="https://github.com/21stware/bowel/releases/latest"><img src="https://img.shields.io/github/v/release/21stware/bowel?label=upstream%20release" alt="Upstream release"></a>
  <a href="https://github.com/IronManCantFix/bowel_fn/releases/latest"><img src="https://img.shields.io/github/v/release/IronManCantFix/bowel_fn?label=fnOS%20release" alt="fnOS release"></a>
</p>

<p align="center">
  <a href="https://willingforce.com">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="assets/willingforce/banner-dark.png">
      <img src="assets/willingforce/banner.png" width="440" alt="Operated by willingforce">
    </picture>
  </a>
  <br>
  <sub>Upstream Bowel is operated by Willingforce LLC (<a href="https://willingforce.com">https://willingforce.com</a>)</sub>
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="site/shots/home-en-dark.webp">
    <img src="site/shots/home-en.webp" width="880" alt="Bowel main window">
  </picture>
</p>

The interface is built in Go and rendered directly via the GPU, with no WebView, on the desktop and on Android alike. Phones, tablets and TVs get layouts of their own, with the same cards and skins.

## What's different

- **A node for each purpose.** AI services, streaming, development and the rest are separate routes, each with its own node, chosen by hand or by speed.
- **Clash configs as they are.** Subscription links, node links, QR codes and complete Clash or mihomo configs, which can keep their own groups and rules.
- **Built for developers' machines.** On macOS and Linux, Docker, the terminal and Git are set up in one click; npm, pip, Go and Cargo mirrors are measured and switched; the LAN, Tailscale and company VPNs go direct.
- **A command line, a TUI and a daemon.** `bowel` drives the running app, with `--json` for scripts; `bowel tui` works over SSH; `bowel daemon` runs with no window.
- **An MCP server for agents.** Claude Code and other agents read the state and troubleshoot connections, and ask you before they change anything.
- **Gateway mode.** One computer carries the TVs and consoles on the LAN.

## Features

The screenshots are from macOS.

### Routes
Route traffic by purpose, and select exit nodes manually or automatically by speed. How groups, test sites and the download test work: [Route groups and nodes](https://bowel.dev/en/docs/routes/).

<img src="site/shots/routes-en.webp" width="880" alt="Routes">

### Connections
Inspect the app, destination, rule, exit, and speed for each connection, or reroute domains on the fly.

<img src="site/shots/activity-en.webp" width="880" alt="Connections log">

### Providers
Import subscription links, node URLs, Clash or mihomo YAML configs, or QR codes, with data usage and expiry shown for each source.

<img src="site/shots/providers-en.webp" width="880" alt="Providers">

### Menu bar
Toggle system proxy takeover, switch proxy modes, and pick the node for traffic no rule matches from the menu bar, or from the system tray on Windows and Linux. On Omarchy, pin Bowel's icon in the bar's tray, or it stays folded in the tray's drawer.

<img src="site/shots/panel-en.webp" width="300" alt="Menu bar panel">

### Skins
Seventeen skins that change the look of the whole interface, and more made by the community in the [skin gallery](https://bowel.dev/skins/), which Bowel opens with a click. Or describe one to Claude Code or another agent: it writes the skin, shows it to you and puts it on, with nothing but the installed app ([how](skins/README.md)).

<table>
  <tr>
    <td><img src="site/shots/skin-broadsheet-en.webp" alt="Broadsheet"><br><sub>Broadsheet</sub></td>
    <td><img src="site/shots/skin-phosphor-en.webp" alt="Phosphor"><br><sub>Phosphor</sub></td>
    <td><img src="site/shots/skin-neon-en.webp" alt="Neon"><br><sub>Neon</sub></td>
  </tr>
  <tr>
    <td><img src="site/shots/skin-blueprint-en.webp" alt="Blueprint"><br><sub>Blueprint</sub></td>
    <td><img src="site/shots/skin-sakura-en.webp" alt="Sakura"><br><sub>Sakura</sub></td>
    <td><img src="site/shots/skin-paper-en.webp" alt="Paper"><br><sub>Paper (default)</sub></td>
  </tr>
  <tr>
    <td><img src="site/shots/skin-shanshui-en.webp" alt="Shanshui"><br><sub>Shanshui</sub></td>
    <td><img src="site/shots/skin-celadon-en.webp" alt="Celadon"><br><sub>Celadon</sub></td>
    <td><img src="site/shots/skin-dunhuang-en.webp" alt="Dunhuang"><br><sub>Dunhuang</sub></td>
  </tr>
  <tr>
    <td><img src="site/shots/skin-dusk-en.webp" alt="Dusk"><br><sub>Dusk</sub></td>
    <td><img src="site/shots/skin-aurora-en.webp" alt="Aurora"><br><sub>Aurora</sub></td>
    <td><img src="site/shots/skin-obsidian-en.webp" alt="Obsidian"><br><sub>Obsidian</sub></td>
  </tr>
  <tr>
    <td><img src="site/shots/skin-riso-en.webp" alt="Riso"><br><sub>Riso</sub></td>
    <td><img src="site/shots/skin-mrrobot-en.webp" alt="Mr. Robot"><br><sub>Mr. Robot</sub></td>
    <td><img src="site/shots/skin-machine-en.webp" alt="The Machine"><br><sub>The Machine</sub></td>
  </tr>
  <tr>
    <td><img src="site/shots/skin-samaritan-en.webp" alt="Samaritan"><br><sub>Samaritan</sub></td>
    <td><img src="site/shots/skin-christmas-en.webp" alt="Christmas"><br><sub>Christmas</sub></td>
  </tr>
</table>

### Other
- **Custom rules**: Route specific domains, keywords, IP ranges, or GeoSite and GeoIP lists, and test where addresses go; a rule pasted in mihomo's syntax works too; on macOS, Windows, Linux and Android 10 or later, route by application too: add an App rule to a route group and all of that app's connections go through it.
- **Service packs**: Import everything one service needs at once: its sites, rule sets, apps and the exit it asks for. Add one from the reviewed [pack gallery](packs/) (Notion, Figma, Slack and Linear so far), a link or a file; nothing is added before you confirm, and rules update daily. A group pack brings a route group with several services in it. See [Service packs](https://bowel.dev/en/docs/routes/#service-packs).
- **Block QUIC**: Refuse one route group's QUIC (UDP 443), so its sites and apps fall back to TCP through the same node, which is often steadier when a node throttles or drops UDP. `bowel route quic ai on` does the same.
- **Measured exit locations**: Verify true exit locations through Cloudflare trace.
- **Gateway mode** (macOS, Linux; Windows without automatic addresses): Turn this computer into a LAN gateway for devices like TVs and consoles. The full guide, for people and agents, is [docs/gateway.md](docs/gateway.md).
- **TUN** (macOS, Windows, Linux): Intercept traffic from applications that ignore system proxy settings.
- **Developer tools** (macOS, Linux): Docker, the terminal and Git ignore the system proxy. Bowel lists which ones aren't connected, writes their own config in one click, and removes it cleanly when you undo.
- **Download sources**: Measures the official source and each mirror for npm, pip, Go and Cargo, and switches in one click. When the current source stops answering, one click moves you to the fastest one that does, or sends it through a node again.
- **Private networks**: Addresses on your LAN, Tailscale and company VPN go direct automatically, in global mode too.
- **Exit lock**: Lock a route group, such as AI, from its page on the board: its traffic then only goes through a node, and is cut rather than sent direct when no node can carry it, in global and direct mode and with takeover off too. Once Bowel quits, nothing is refused. `bowel route lock ai` does the same. What it holds with and without TUN, and on Android: [Takeover, TUN and the exit lock](https://bowel.dev/en/docs/takeover/#exit-lock).
- **MCP**: Built-in MCP server for Claude Code and other agents to read status and troubleshoot connections. It asks you before changing settings by default, and only you can let agents change them without asking: in Settings > MCP, or with `bowel settings set mcpPolicy allow` at your own terminal, where you type `allow` to confirm. The command below is for macOS; on Windows and Linux, use the path of the Bowel program.
  ```bash
  claude mcp add --scope user bowel -- /Applications/bowel.app/Contents/MacOS/bowel mcp
  ```
- **Settings and languages**: Searchable settings (⌘F); English, Simplified Chinese, Traditional Chinese and Japanese; light and dark.

## Install

For fnOS native `.fpk` packages (`x86` and `arm`), download from [fnOS Releases](https://github.com/IronManCantFix/bowel_fn/releases/latest) or build locally via `./scripts/build-fnos.sh --arch all`.

For desktop and mobile builds, download from upstream [21stware/bowel Releases](https://github.com/21stware/bowel/releases/latest):

| Platform | File | Needs |
| --- | --- | --- |
| macOS | `bowel-<version>-arm64.dmg`, or `-amd64.dmg` for Intel | macOS 13 or later, Apple silicon or Intel |
| Windows | `bowel-setup-<version>-amd64.exe` or `-arm64.exe` | x64 or Arm64 |
| Linux | `bowel_<version>_<arch>.deb`, `bowel-<version>-1.<rpm arch>.rpm` or `bowel-<version>-linux-<arch>.tar.gz` | amd64 or arm64 |
| Android | `bowel-<version>-android-arm64.apk`, or `-armv7.apk` for 32-bit TV boxes | Android 8.0 or later, arm64 or armv7 |

## Credits

- **[21stware/bowel](https://github.com/21stware/bowel)** (Oboo Cheng / Willingforce LLC): the upstream Bowel project and Go backend.
- [mihomo](https://github.com/MetaCubeX/mihomo): the proxy core, GPL-3.0.
- [MyGo](https://github.com/egoist/mygo): the native Go UI toolkit.
- [Fluxor](https://github.com/shuangji66/fluxor): architecture reference for fnOS Unified Gateway Unix socket integration.
- [Raise Sans](resources/windows/fonts/): SIL OFL 1.1.

## License

Bowel is licensed under the [PolyForm Noncommercial License 1.0.0](LICENSE), which allows noncommercial use only. Commercial licenses are issued by Willingforce LLC, which operates Bowel: write to [support@willingforce.com](mailto:support@willingforce.com) or [open an issue](https://github.com/21stware/bowel/issues).

Linux distributions, package repositories and app stores may build Bowel from source and distribute it, whether or not they are a business, under the [packaging exception](PACKAGING-EXCEPTION.md). Its users still get Bowel for noncommercial use only.

The bundled mihomo core stays under GPL-3.0. The flag images in `assets/flags/` and the fonts in `resources/fonts/` are third-party files and keep their own licenses.

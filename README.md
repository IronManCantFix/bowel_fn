> [!NOTE]
> **关于本项目（飞牛 fnOS NAS 原生版）**
>
> 本仓库（[IronManCantFix/bowel_fn](https://github.com/IronManCantFix/bowel_fn)）是基于原版 **[Bowel](https://github.com/21stware/bowel)** 打造的 **飞牛私有云（fnOS）NAS 原生 `.fpk` 插件版**。
>
> 衷心感谢原版项目 **[21stware/bowel](https://github.com/21stware/bowel)** 及原作者 **Oboo Cheng / Willingforce LLC** 打造了如此优雅、工程质量极高的 Go + mihomo 客户端与无头守护架构，使得本项目能够在**不使用 Docker** 的前提下，将完整后端与复刻 Web 界面直接打包为原生 NAS 插件。
>
> 本项目为社区非官方 NAS 适配版本，严格遵循原版 [PolyForm Noncommercial License 1.0.0](LICENSE) 与 [打包豁免](PACKAGING-EXCEPTION.md)（仅限个人及非商业用途）。桌面版与移动版请前往上游原版仓库 [21stware/bowel](https://github.com/21stware/bowel) 获取。

<p align="center">
  <img src="site/icon.png" width="112" alt="Bowel for fnOS">
</p>

<h1 align="center">Bowel for fnOS</h1>

<p align="center">
飞牛私有云（fnOS）原生 <a href="https://github.com/MetaCubeX/mihomo">mihomo</a>（Clash Meta）代理与旁路由插件：保留原版 Go 后端，无需 Docker，内置 Web 面板，单包安装即用。
</p>

<p align="center">
  <a href="https://github.com/IronManCantFix/bowel_fn/releases/latest"><b>下载飞牛安装包 (.fpk)</b></a> ·
  <a href="https://github.com/21stware/bowel">上游原版仓库</a> ·
  <a href="https://bowel.dev/">原版官网</a> ·
  <a href="https://bowel.dev/docs/">原版文档</a> ·
  <a href="README.en.md">English</a> ·
  <a href="README.zh-CN.md">上游原版中文说明</a> ·
  <a href="README.tr.md">Türkçe</a>
</p>

<p align="center">
  <a href="https://github.com/IronManCantFix/bowel_fn/releases/latest"><img src="https://img.shields.io/github/v/release/IronManCantFix/bowel_fn?label=fnOS%20release" alt="最新飞牛插件版本"></a>
  <a href="https://github.com/IronManCantFix/bowel_fn/releases"><img src="https://img.shields.io/github/downloads/IronManCantFix/bowel_fn/total?label=downloads" alt="下载量"></a>
  <a href="https://github.com/21stware/bowel"><img src="https://img.shields.io/badge/upstream-21stware%2Fbowel-blue" alt="Upstream 21stware/bowel"></a>
</p>

---

## 飞牛 NAS 版特性

- **零 Docker，原生单 `.fpk` 安装**：直接运行原版 `bowel daemon` Go 后端与独立 `mihomo` 内核，无需拉取镜像或维护 Compose。同时支持 **x86（`amd64` v1，兼容老旧赛扬 / Atom NAS）** 与 **ARM（`arm64`）** 平台。
- **飞牛统一网关免端口直连**：通过飞牛统一网关 Unix Socket（`/app/bowel/` ↔ `app.sock`）提供服务，自动复用飞牛桌面登录态，**无需对外暴露 Web 面板端口**，局域网与外网穿透均可直接点击桌面图标访问。
- **复刻原版 Paper 主题 Web 面板**：静态资源通过 `go:embed` 内嵌进单个 Go 二进制文件，提供 **纸墨浅色 / 深色** 双主题，实时 WebSocket 推送流量、连接与日志。
- **完整分流、TUN 与旁路由网关**：支持按用途分流路由组、节点延迟与下载测速、自定义规则、连接排查与内核日志、提供商导入、每路由组独立端口（`extraPorts`），以及 **TUN 接管 + 局域网旁路由网关（IP 转发 / Fake-IP DNS / 53 端口冲突检测 / DHCP 自动分配 / 按设备分流）**。
- **路由组节点筛选与顺序选择**：「自动最快」可按地区、来源和手动勾选的节点限定范围（只用所选 / 排除所选），也能改为下载速度选法；「顺序选择」可排列备用节点顺序，前面的不通就换下一个，恢复后回到第 1 位。范围与顺序的修改先在页面暂存，点「应用更改」后统一生效。
- **桌面端同款高级内核设置**：Web 面板补齐「设置 › 内核」的日志、IPv6、TLS 指纹、保活、自动测速间隔与切换容差，以及 DNS、嗅探、TUN 高级选项、GeoData、外部控制（metacubexd / yacd）等选项，全部通过原有设置接口生效。
- **默认安全策略**：首次在 NAS 启动自动关闭桌面系统代理，代理端口（默认 `7899`）仅放行私有局域网段，避免误开放公网代理。
- **GitHub Releases 自动构建与面板内一键更新**：每次合并或发版自动构建 x86 / ARM `.fpk` 与独立更新包；在 Web 面板「设置 → 版本更新」中可一键检查 GitHub Releases 最新版、校验 SHA-256 并原地无缝热更新（保持原进程 PID，不中断飞牛服务托管状态）。

## 飞牛 fnOS 安装与使用

### 1. 下载与安装

前往本仓库的 [Releases](https://github.com/IronManCantFix/bowel_fn/releases/latest) 下载对应架构的 `.fpk` 安装包：

| NAS 架构 | 安装包文件 | 说明 |
| --- | --- | --- |
| **x86_64（Intel / AMD）** | `bowel-<版本>-x86.fpk` | 内置 `mihomo` `amd64-v1`，兼容老旧及新款 x86 NAS |
| **ARM64** | `bowel-<版本>-arm.fpk` | 适用于 ARM64 架构的飞牛设备 |

安装步骤：
1. 登录飞牛 fnOS 桌面，打开 **应用中心** → **手动安装**。
2. 上传下载好的 `.fpk` 文件并完成安装。
3. 在飞牛桌面点击 **Bowel** 应用图标，即可通过统一网关直接打开 Web 管理面板（无需额外配置或放行 Web 端口）。
4. 在面板的 **提供商** 页面添加订阅链接、节点链接或 Clash/mihomo YAML 配置，开启接管即可使用。

### 2. 在线更新

- **面板内一键更新（推荐）**：打开 Web 面板 → **设置** → **版本更新**，点击「检查更新」，检测到 [GitHub Releases](https://github.com/IronManCantFix/bowel_fn/releases/latest) 新版本后点击「立即更新」，程序会自动下载对应架构的更新包、校验 `SHA256SUMS.txt` 并原地热重启。
- **手动覆盖安装**：也可以直接从 Releases 下载最新版 `.fpk` 在应用中心手动覆盖安装，数据与配置保存在飞牛应用数据目录（`TRIM_PKGVAR`）中不会丢失。

### 3. 代理端口与旁路由

- **局域网代理入口**：默认混合代理（HTTP / SOCKS5）监听 `7899` 端口（可在设置中修改或为每个路由组配置独立端口 `extraPorts`）。
- **旁路由网关模式**：在设置页开启 TUN 与网关模式，可将飞牛 NAS 作为局域网旁路由为电视、游戏机、手机等设备提供分流代理。若宿主机 53 端口被 `systemd-resolved` 等占用，面板会自动给出诊断提示；完整旁路由说明见 [docs/gateway.md](docs/gateway.md)。

## 本地自行构建 `.fpk`

需要 Go 1.27.3+（`GOTOOLCHAIN=auto` 可自动拉取）与 Node.js 22+（用于构建 `web/` 前端），脚本会自动下载对应平台的官方 `fnpack 1.2.3` 工具以及 `mihomo` 内核与 Geo 数据：

```bash
# 同时构建 x86 与 ARM 的 .fpk 及热更新 tar.gz（输出至 build/fnos/）
./scripts/build-fnos.sh --arch all

# 仅构建单个架构
./scripts/build-fnos.sh --arch amd64   # 输出 bowel-<版本>-x86.fpk
./scripts/build-fnos.sh --arch arm64   # 输出 bowel-<版本>-arm.fpk
```

仓库已配置 GitHub Actions 工作流（[.github/workflows/fnos-release.yml](.github/workflows/fnos-release.yml)），推送至 `main` 分支、推送 `v*` 标签或手动触发时会自动编译并发布 `.fpk`、更新包及 `SHA256SUMS.txt` 到 Releases。

---

## 原版 Bowel 简介与核心能力

Bowel 是基于 [mihomo](https://github.com/MetaCubeX/mihomo)（Clash Meta）内核的跨平台代理客户端，本 NAS 版完整继承了原版后端的核心能力：

- **按用途分配节点**：AI 服务、流媒体、开发、其他流量各自独立路由组，支持手动选节点或按延迟 / 下载测速自动选择。
- **Clash 配置直接用**：支持订阅链接、单节点链接（Shadowsocks、VMess、VLESS/Reality、Trojan、Hysteria2、TUIC、WireGuard、AnyTLS 等）及完整 Clash / mihomo YAML 配置导入，并显示流量与到期信息。
- **自定义规则与出口锁定**：支持域名、关键词、IP 段、GeoSite / GeoIP 分流规则与匹配测试；支持单路由组拦截 QUIC（UDP 443）与出口锁定（防漏流）；局域网与 Tailscale 等私有网络自动直连。
- **连接诊断与内核日志**：实时查看活动连接的规则命中、出口节点与速率，一键按域名改写分流；查看折叠合并后的实时内核日志。
- **命令行、TUI 与 MCP**：同一二进制内置 CLI、`bowel tui` 终端界面与 MCP 服务器，方便脚本和 AI Agent（如 Claude Code）查询状态与排查连接。详见 [docs/cli.zh-CN.md](docs/cli.zh-CN.md)。

### 桌面版与移动版（上游原版）

如果你需要在 macOS、Windows、Linux 桌面端、Android 或 Docker 中使用原版 Bowel，请前往上游官方 [21stware/bowel Releases](https://github.com/21stware/bowel/releases/latest) 下载：

| 平台 | 文件 | 要求 |
| --- | --- | --- |
| macOS | `bowel-<版本>-arm64.dmg`，Intel 用 `-amd64.dmg` | macOS 13 或更新版本，Apple 芯片或 Intel |
| Windows | `bowel-setup-<版本>-amd64.exe` 或 `-arm64.exe` | x64 或 Arm64 |
| Linux | `bowel_<版本>_<架构>.deb`、`bowel-<版本>-1.<rpm 架构>.rpm` 或 `bowel-<版本>-linux-<架构>.tar.gz` | amd64 或 arm64 |
| Android | `bowel-<版本>-android-arm64.apk`，32 位电视盒子用 `-armv7.apk` | Android 8.0 或更新版本，arm64 或 armv7 |

更多原版文档、FAQ 与开发说明请参阅原版文档站点 [bowel.dev/docs](https://bowel.dev/docs/)、上游中文说明 [README.zh-CN.md](README.zh-CN.md) 与架构文档 [docs/architecture.md](docs/architecture.md)。

## 常见问题

**支持哪些代理协议？**
与 mihomo 内核一致：Shadowsocks、ShadowsocksR、VMess、VLESS（含 Reality）、Trojan、Hysteria / Hysteria2、TUIC、WireGuard、AnyTLS、Snell、Mieru、SOCKS5 和 HTTP。

**会收集任何数据吗？**
不会。没有遥测、没有统计、无需账号。所有订阅、节点与配置均保存在你的 NAS 本机数据目录中；检查更新时仅访问本仓库的 GitHub Releases。

**为什么安装后找不到 Web 端口？**
本插件采用飞牛统一网关（Unix Socket `app.sock`）接入，不对外开放 Web 管理端口，直接从飞牛桌面点击 **Bowel** 图标即可在当前浏览器标签或应用窗口内安全访问，无需手动映射端口。

## 致谢

- **[21stware/bowel](https://github.com/21stware/bowel)**（原作者 **Oboo Cheng** / **Willingforce LLC**）：再次衷心感谢原作者开源并精心维护原版 Bowel 项目，本项目的所有代理内核调度、路由分流、旁路由网关与状态管理能力均源自原版后端。
- **[mihomo](https://github.com/MetaCubeX/mihomo)**：强大的代理内核，采用 GPL-3.0 协议。本插件以独立进程运行 `mihomo`，不进行代码链接。
- **[MyGo](https://github.com/egoist/mygo)**：原版 Bowel 使用的原生 Go UI 框架。
- **[Fluxor](https://github.com/shuangji66/fluxor)**：为本项目的飞牛统一网关（`gatewaySocket` / `app.sock`）免端口直连方案提供了宝贵参考。
- **[Raise Sans](resources/windows/fonts/)**：原版 Windows / Linux 界面字体，SIL OFL 1.1。

## 许可证

Bowel 采用 [PolyForm Noncommercial License 1.0.0](LICENSE) 授权，**仅限个人及其他非商业用途**。商业授权由运营原版 Bowel 的 Willingforce LLC 提供：请联系 [support@willingforce.com](mailto:support@willingforce.com) 或在[上游仓库提交 issue](https://github.com/21stware/bowel/issues)。

发行版、软件仓库、应用商店及打包分发遵循原版 [打包豁免](PACKAGING-EXCEPTION.md)（以英文原文为准），且最终用户获得的 Bowel 仍仅限非商业用途。本项目为社区针对飞牛 fnOS 的非官方适配与打包，不代表原版许可方官方发布。

随安装包分发的 `mihomo` 内核遵循 **GPL-3.0** 协议，`assets/flags/` 中的旗帜图标与 `resources/fonts/` 中的字体保持其各自原有许可证。

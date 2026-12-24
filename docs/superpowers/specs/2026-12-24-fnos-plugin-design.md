# Bowel 飞牛（fnOS）原生 `.fpk` 插件设计文档

- **日期**：2026-12-24
- **项目**：`github.com/oboo/moho`（Bowel）
- **目标平台**：飞牛私有云 fnOS（`x86` / `amd64` 主用，同时支持 `arm` / `arm64`）
- **状态**：已确认

---

## 1. 背景与目标

将 Bowel（基于 Go 与 mihomo 内核的原生代理客户端）改造并打包为飞牛 fnOS 原生 `.fpk` 插件：

1. **零 Docker、单包交付**：直接复用原项目 Go 后端（`bowel daemon`）与对应架构的 `mihomo` 二进制，连同内嵌 Web 前端静态资源、Geo 数据及开源合规声明，全部打入单个 `.fpk`。
2. **原生支持全网络能力**：同时覆盖局域网代理端口（含 `extraPorts`）、**TUN 模式**以及**旁路由网关（IP 转发 + Fake-IP DNS + DHCP + 分设备分流）**，并提供 53 端口冲突检测与引导。
3. **高保真界面复刻**：第一版以仓库内 [docs/design/index.html](../../design/index.html)、[prototype/index.html](../../../prototype/index.html) 和 [site/shots/](../../../site/shots/) 为视觉基线，完整复刻 Bowel 默认 **Paper（纸墨）浅/深色** 主题与核心五大功能模块，支持在飞牛桌面窗口（`iframe`）与独立端口两种方式访问。
4. **最小化侵入原仓库**：不破坏原桌面/移动端/Docker 构建与既有测试；Web 后端通过 `app_web*.go` 挂载在现有 `App` 的 `emit()` / `onTick()` 生命周期上，前端独立维护在 `web/`，飞牛打包骨架独立维护在 `fnos/`。

### 非目标（第一版明确不做）

- 不复刻桌面端其余 16 套皮肤纹理与落雪动效（仅保留 Paper 浅/深色及强调色体系）。
- 不复刻复杂动态航线地图动画（首页保留高保真出口城市/国旗/延迟/稳定度卡片）。
- 不包含桌面专属能力：系统托盘、全局快捷键、桌面系统代理（GNOME/KDE/macOS）、本机开发工具换源（`devtools`）、摄像头扫码、桌面端自更新（`mygo.Updater`）。

---

## 2. 技术路线对比与选型

| 维度 | 方案 A：Go 内嵌 Web Server/WS + React/TS 前端复刻（**采用**） | 方案 B：将 `mygo/ui` 拆分编译为 WASM 前端 |
| --- | --- | --- |
| **工程复杂度** | 可控：后端直接调用现有 `*App` 方法，前端对照 `docs/design/` 和 `prototype/` 复刻 | 极高：`ui*.go`（5.5 万行）直接耦合 143 个 `u.app.*` 方法，且包含多窗口与平台 API |
| **运行体验** | 前端包体积小（约 1–3 MB），DOM 文本复制、中文渲染、移动端自适应体验佳 | WASM 体积大（>10 MB），WebGL Canvas 文本复制与弱网加载体验差 |
| **与飞牛集成** | 天然支持相对路径、`iframe` 反代与响应式布局 | 单页 Canvas 与飞牛窗口缩放适配复杂 |

**结论**：采用 **方案 A**。

---

## 3. 核心架构设计

### 3.1 运行模型与权限（TUN & 旁路由复用）

源码核实结果：
- [internal/tun/tun_linux.go](../../../internal/tun/tun_linux.go) 在 `os.Geteuid() == 0` 时直接执行命令，不依赖 `pkexec`；[app.go](../../../app.go) 在 `tun.RootCore()` 下直接运行内置 `mihomo`，无需复制内核到其他目录（规避 `nosuid` 挂载限制）。
- [internal/gateway/gateway_linux.go](../../../internal/gateway/gateway_linux.go) 在 `uid == 0` 时直接开关 IP 转发，无需写 `/etc/sudoers.d/`。

因此 `.fpk` 的 `config/privilege` 配置为 `run-as: root`，由 `cmd/main` 托管 `bowel daemon` 进程，注入环境变量：
- `BOWEL_DATA_DIR=${TRIM_PKGVAR}`（持久化配置、订阅、规则集、日志与 Token）
- `MOHO_CORE=${TRIM_APPDEST}/bin/mihomo`
- `BOWEL_CONTAINER=1`（启用无桌面安全默认项：首次启动设 `SystemProxy=false`、`AllowLan=true`、`LanAllowedIPs=私网 CIDR`、`FindProcess=off`，并在 `judgedOn()` 下使状态灯正确反映端口与核心健康态）
- `BOWEL_WEB_SOCKET=${TRIM_APPDEST}/app.sock`（供飞牛统一网关 `iframe` 反向代理）
- `BOWEL_WEB_HTTP=:7898`（独立端口访问，默认监听，可通过环境变量调整或置空关闭）
- `BOWEL_MCP_HTTP=:7900`（可选 MCP HTTP 服务，保留原 Token 机制）

### 3.2 Go 后端 Web 层（`app_web*.go` + `webembed.go`）

1. **零新增 Go 依赖**：
   - HTTP 服务使用标准库 `net/http`（支持同时监听 Unix Domain Socket 和 TCP 端口）。
   - WebSocket 使用 `go.mod` 中已有的 `golang.org/x/net/websocket`。
   - 前端静态文件通过 `//go:embed` 嵌入二进制（`webembed.go` 提供默认占位与 `-tags webui` 或打包目录内嵌，保证无 `web/dist` 时 `go test ./...` 仍可零障碍通过）。

2. **实时状态广播（零空转开销）**：
   - 在 `App` 中挂接 `webHub`：
     - `app.go` 的 `emit()` 在 `a.ui != nil || a.tray != nil || a.webHasClients()` 时计算去重 `Snapshot` 并广播 `{ "type": "snapshot", "data": Snapshot }`。
     - `app.go` 的 `onTick()` 向活跃客户端广播 `{ "type": "tick", "data": Tick }`。
     - `app.go` 的 `pollEvery()` 在 `a.webHasClients()` 时返回 `1s`，无网页连接时自动回落至 `5s` 省电轮询。
   - WebSocket 新连接建立时立即发送一次当前 `Snapshot` 与最近 `Tick`。

3. **认证与路径适配**：
   - 后端路由同时兼容根路径 `/` 与飞牛网关前缀 `/app/bowel/`（通过统一 StripPrefix 中间件，避免依赖前端硬编码前缀）。
   - **安全模型**：
     - 通过 `app.sock`（Unix Socket）进入的请求由飞牛统一网关完成 NAS 登录鉴权，后端直接放行并记录网关头（`X-User-Name`/`X-Is-Admin`）。
     - 通过独立 TCP 端口（`:7898`）访问时：若配置了 `BOWEL_WEB_TOKEN`（或开启访问密码），校验 Bearer Token / Cookie；未配置时仅允许私网/本机来源并提示用户在公网映射前设置密码（默认与 `BOWEL_LAN_ALLOWED_IPS` 安全边界一致）。

4. **HTTP JSON API 规划（全部挂载在相对路径 `api/...`）**：
   - **状态与诊断**：
     - `GET api/snapshot` — 获取当前完整 `Snapshot`
     - `GET api/tick` — 获取最新 `Tick`
     - `GET api/diagnostics` — NAS 环境诊断（是否 root、TUN 设备 `/dev/net/tun`、53 端口占用进程检测、MCP HTTP 状态、Web/代理端口信息）
     - `GET api/ws` — WebSocket 实时推送流（`snapshot` / `tick`）
   - **模式、接管与旁路由网关**：
     - `POST api/mode` — 切换 `rule` / `global` / `direct`
     - `POST api/takeover` — 开关总接管（`paused`）
     - `POST api/tun` — 开关 TUN
     - `POST api/lan` — 开关局域网代理
     - `POST api/gateway` — 开关旁路由网关
     - `POST api/gateway/auto` — 开关 DHCP 自动分配
     - `POST api/gateway/dhcp-check` — 探测局域网内其他 DHCP 服务器
     - `POST api/gateway/device-route` — 为指定局域网设备分配独立路由或绕过
   - **路由组、节点与测速**：
     - `POST api/routes/select` — 指定路由组选中节点
     - `POST api/routes/test` — 测速指定路由组
     - `POST api/routes/lock` — 开关路由组出口锁
     - `POST api/routes/create` / `rename` / `delete` / `reorder` / `policy` / `targets` — 路由组管理与策略配置
     - `POST api/nodes/hide` — 隐藏/恢复节点
     - `POST api/nodes/download-test` — 触发单节点下载测速
     - `POST api/routing/source` — 切换使用 Bowel 路由或 Provider 自带路由（含 `below` 模式）
     - `POST api/imported/select` — 切换 Provider 自带分组的成员
   - **规则与规则集**：
     - `POST api/rules/add` / `remove` — 增删自定义规则
     - `POST api/rulesets/check` / `import` / `update` — 检查、导入与更新规则集
   - **活动（连接与日志）**：
     - `GET api/connections` — 获取活动与近期连接列表
     - `POST api/connections/close` — 关闭指定或全部连接
     - `GET api/logs?after=<seq>` — 增量拉取内核日志
   - **订阅（Provider）**：
     - `POST api/providers/add` — 通过 URL 或节点链接添加
     - `POST api/providers/upload` — 通过 YAML 文件内容上传添加
     - `POST api/providers/update` / `update-all` — 更新单个或全部 Provider
     - `POST api/providers/test` — 测速指定 Provider
     - `POST api/providers/toggle` / `rename` / `auto-update` / `delete` — 管理 Provider
   - **设置、维护与备份**：
     - `POST api/settings` — 局部更新设置（端口、`extraPorts`、LAN 白名单、绕过列表、DNS、内核选项、语言、外观、强调色、MCP 策略等）
     - `POST api/dns/flush` — 刷新 DNS 缓存
     - `POST api/geo/update` — 更新 GeoIP/GeoSite 数据
     - `GET api/mcp` — 读取 MCP HTTP 地址与 Token
     - `POST api/backup/export` — 导出加密备份文件下载
     - `POST api/backup/import` — 上传并导入备份（支持覆盖/合并模式）
     - `POST api/backup/undo` — 撤销上次导入

### 3.3 Web 前端架构（`web/`）

- **技术栈**：React 19 + TypeScript + Vite（构建输出至 `web/dist`，零重型 UI 库，纯 CSS Variables 精准还原 Bowel Paper 设计系统）。
- **设计系统还原**：
  - 直接采用 [docs/design/index.html](../../design/index.html) 的 CSS Tokens（`--paper` `#f6f4ef` / `#171615`、`--card`、`--ink`、`--mute`、`--hair`、`--signal`、`--good`、`--warn`、`--route-*`、`--accent` 青柠色等），支持 `light` / `dark` / `system` 跟随与自定义强调色。
  - 复用仓库 `assets/flags/*.svg` 国旗图标。
  - 所有数字（延迟、速率、流量、端口）启用 `font-variant-numeric: tabular-nums`。
- **五大页面与交互**：
  1. **顶栏（Titlebar）**：居中分段标签栏（`今日` / `路由` / `活动` / `订阅` / `设置`），右侧实时状态灯胶囊（点击展开全部 Issue 诊断详情与快捷修复按钮）、主题切换、移动端自适应顶/底导航。
  2. **今日（Home）**：
     - 异常告警通栏（`breaking`，仅在 degraded/error 时出现，带一键修复动作）；
     - 出口英雄卡（主路由组出口国旗、城市/IP/ASN、当前节点、延迟数字与历史柱状条、一键切节点抽屉与测速）；
     - 模式与入口/旁路由卡（规则/全局/直连切换、混合代理端口与局域网地址复制、TUN 开关、旁路由网关开关、53 端口冲突醒目提示）；
     - 90 秒实时速率折线图（下行/上行实时速率 + 今日/本月累计流量 + 活跃连接数）；
     - 路由一览卡（各路由组当前出口、份额进度条、点击快切节点）；
     - 最近事件流（`Tick.Notes` / `Tick.Events`）。
  3. **路由（Routes）**：
     - 顶部支持在「Bowel 路由组」与「Provider 自带配置」间切换；
     - 路由组列表（拖拽/上下排序、新建/重命名/删除、策略选择：自动最快/顺序备用/固定节点/下载测速、出口锁开关）；
     - 节点选择器（按 Provider、地区、关键词过滤，按延迟/名称/Ping 排序，批量测速与单节点下载测速，隐藏/恢复节点）；
     - 自定义规则增删与规则集导入/更新面板。
  4. **活动（Activity）**：
     - 子标签切换：`连接` / `日志` / `网关设备`；
     - 连接表：状态/路由/关键词筛选、关闭单个或全部连接、点击行展开链路追踪卡片（来源 → 规则 → 路由 → 节点链 → 目标，失败/拦截标红原因）+ 一键“让它走…”添加自定义规则；
     - 日志流：级别筛选、连续相同行合并计数、暂停/继续滚动；
     - 网关设备：展示通过旁路由接入的局域网设备（IP/MAC/在线状态/流量/方式），一键分配指定路由组或绕过。
  5. **订阅（Providers）**：
     - 添加订阅 URL / 节点链接 / 上传 YAML 文件弹窗；
     - Provider 卡片列表（启用开关、节点数、更新时间、流量与到期进度条、告警徽标、立即更新、测速、自动更新周期、使用其自带路由、删除）。
  6. **设置（Settings）**：
     - 顶部实时搜索过滤；
     - 代理与端口（MixedPort、AllowLan、私网白名单 `LanAllowedIPs`、`extraPorts` 增删编辑、Bypass）；
     - TUN 与旁路由网关（TUN 栈与开关、网关状态检查项：IP 转发 / 53 端口 DNS / TUN、53 端口冲突排查指引、DHCP 自动分配与冲突探测）；
     - 内核与 DNS（LogLevel、TestURL、DNS 更新与刷新缓存、Geo 数据更新）；
     - 界面（语言、外观浅/深/自动、强调色）；
     - MCP HTTP（服务地址、Token 查看与复制、策略 `allow`/`deny`）；
     - 备份与恢复（导出加密备份、导入备份、撤销导入）。

### 3.4 飞牛 `.fpk` 打包规范与双架构构建（`fnos/` + `scripts/build-fnos.sh`）

目录结构（`fnos/template/`）：
```text
fnos/template/
├── manifest                  # appname=bowel, platform=__PLATFORM__, version=__VERSION__, desktop_uidir=ui, service_port=7898
├── ICON.PNG                  # 64x64 / 128x128 应用图标（由 resources/icon.png 生成）
├── ICON_256.PNG              # 256x256 应用图标
├── config/
│   ├── privilege             # {"defaults":{"run-as":"root"}}（严格 JSON）
│   └── resource              # {}（严格 JSON）
├── cmd/
│   └── main                  # start / stop / status 生命周期脚本（PID 管理、环境变量注入、日志轮转）
└── app/
    ├── ui/
    │   ├── config            # iframe + gatewayPrefix: "/app/bowel" + gatewaySocket: "app.sock"
    │   └── images/           # icon_64.png, icon_256.png
    ├── bin/                  # 构建时填入 bowel 与 mihomo
    ├── geo/                  # 构建时填入 GeoIP.dat / GeoSite.dat 等
    └── licenses/             # LICENSE, PACKAGING-EXCEPTION.md, mihomo GPL-3.0 声明与源码指引
```

双架构构建流水线（`scripts/build-fnos.sh`）：
- `--arch amd64`：
  - `GOOS=linux GOARCH=amd64 CGO_ENABLED=0` 编译 `bowel`（带 `webui` 资源内嵌）；
  - `GOOS=linux GOARCH=amd64 MIHOMO_VARIANT=v1 ./scripts/fetch-core.sh` 获取兼容老旧 x86_64 CPU 的 `mihomo` 与 Geo 数据；
  - `manifest` 填充 `platform = x86`，产出 `build/fnos/bowel-<version>-x86.fpk`。
- `--arch arm64`：
  - `GOOS=linux GOARCH=arm64 CGO_ENABLED=0` 编译 `bowel`；
  - `GOOS=linux GOARCH=arm64 ./scripts/fetch-core.sh` 获取 ARM64 `mihomo` 与 Geo 数据；
  - `manifest` 填充 `platform = arm`，产出 `build/fnos/bowel-<version>-arm.fpk`。
- `--arch all`：一次生成 `x86` 与 `arm` 两份 `.fpk`。
- 打包工具：优先调用宿主机 `fnpack build --nosign`；若环境未安装 `fnpack`，提供符合 `.fpk` 内部归档结构的 `tar.gz` 打包兜底（`app.tgz` + 顶层元数据）并打印官方 `fnpack` 签名提示。

---

## 4. 开源协议合规要求

打包脚本必须在每个 `.fpk` 的 `app/licenses/` 内保留：
1. Bowel 的 `LICENSE`（PolyForm Noncommercial License 1.0.0）与 `PACKAGING-EXCEPTION.md`；
2. `mihomo` 的 GPL-3.0 许可证及对应版本源码获取指引（由 `scripts/fetch-core.sh` 生成）；
3. 图标与字体许可证文件（如使用）。

---

## 5. 验证策略

1. **Go 单元与集成测试**：
   - Web API、WebSocket 广播、路径前缀兼容、鉴权边界、NAS 诊断（含 53 端口冲突检测）均有完整 `go test` 覆盖。
   - 保持原仓库既有 `go test ./...` 全部通过。
2. **前端构建与测试**：
   - TypeScript 严格类型检查（`tsc --noEmit`）、Vitest 单元测试（Store、相对路径/前缀解析、筛选与日志折叠算法）以及 `vite build` 产物验证。
3. **跨平台构建验证**：
   - 在本机 macOS 实测交叉编译 `linux/amd64` 与 `linux/arm64` 两个完整 `.fpk` 包并校验包内结构、权限位（`cmd/main`、`bowel`、`mihomo` 可执行）、JSON 严格语法（`privilege`/`resource`/`ui/config`）与许可证完整性。
4. **本地联调验证**：
   - 在本机通过 `BOWEL_WEB_HTTP=127.0.0.1:7898 bowel daemon` 启动真后端，在浏览器验证完整 UI 渲染、WebSocket 实时推送、代理/路由/活动/订阅/设置交互与 `/app/bowel/` 前缀访问。

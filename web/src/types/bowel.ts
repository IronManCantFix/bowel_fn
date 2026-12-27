export type State = 'ok' | 'degraded' | 'error' | 'off'

export interface Issue {
  level: 'warn' | 'error' | string
  text: string
  short?: string
  detail?: string
  action: string
  label: string
}

export interface CoreStatus {
  state: 'stopped' | 'starting' | 'running' | 'error' | string
  version: string
  memory?: number
  error?: string
}

export interface EntryStatus {
  wanted: boolean
  status: string
  detail?: string
  asking?: boolean
}

export interface AutoView {
  supported: boolean
  wanted: boolean
  status: string
  detail?: string
  servers?: string[]
  checked?: string
  checking?: boolean
  checkError?: string
  pool?: string
  leases: number
}

export interface GatewayView {
  wanted: boolean
  status: string
  detail?: string
  ready: boolean
  ip?: string
  iface?: string
  router?: string
  firewall?: boolean
  wifi?: boolean
  dhcp?: boolean
  forwarding: boolean
  dns: boolean
  tun: boolean
  awake: boolean
  devices: number
  auto: AutoView
}

export interface Takeover {
  on: boolean
  system: EntryStatus
  tun: EntryStatus
  port: number
  lan: boolean
  lanAddr?: string
  bypass?: string[]
  gateway: GatewayView
  lock?: EntryStatus
}

export interface DeviceEvent {
  at: string
  kind: 'on' | 'off' | string
  note?: string
}

export interface DeviceView {
  ip: string
  mac?: string
  name?: string
  via: 'auto' | 'manual' | string
  online: boolean
  conns: number
  down: number
  up: number
  seen?: string
  events?: DeviceEvent[]
  route?: string
  routeName?: string
  bypass?: boolean
  away?: boolean
  note?: string
}

export interface RoutePolicy {
  mode?: 'auto' | 'order' | 'fixed' | '' | string
  fixed?: string
  order?: string[]
  regions?: string[]
  providers?: string[]
  exceptProviders?: boolean
  nodes?: string[]
  exceptNodes?: boolean
  direct?: boolean
  follow?: boolean
  blockQuic?: boolean
  downloadEvery?: number
  tolerance?: number
}

export interface RouteTarget {
  name: string
  url: string
}

export interface SiteDelay {
  name: string
  url: string
  delay: number
  tested: boolean
  refused?: boolean
}

export interface DownloadPickView {
  node?: string
  mbps?: number
  at?: string
  next?: string
}

export interface RouteView {
  id: string
  name: string
  color: string
  summary: string
  rules: number
  mine: number
  direct: boolean
  reject: boolean
  auto: boolean
  policy: RoutePolicy
  broken?: string
  main?: RouteTarget
  targets?: RouteTarget[]
  sites?: SiteDelay[]
  node: string
  group?: string
  share: number
  locked?: boolean
  refused?: boolean
  unheld?: boolean
  download?: DownloadPickView
}

export interface Place {
  country: string
  city: string
  flag: string
  lat: number
  lon: number
}

export interface Located {
  place?: Place
  source: string
  ip?: string
  asn?: number
  org?: string
}

export interface NodeTest {
  delay: number
  tested: boolean
  refused?: boolean
  error?: string
  history?: number[]
}

export interface DownloadTest {
  mbps: number
  failed?: boolean
  at: string
}

export interface NodeView {
  name: string
  display: string
  provider: string
  type: string
  udp: boolean
  delay: number
  tested: boolean
  refused?: boolean
  error?: string
  history?: number[]
  where: Located
  ping: number
  routes?: Record<string, NodeTest>
  download?: DownloadTest
  missingDialer?: string
  composite?: boolean
  entry?: string
  fromConfig?: boolean
}

export interface Exit {
  node: string
  where: Located
}

export interface Usage {
  upload: number
  download: number
  total: number
  expire: number
}

export interface ProviderRouting {
  groups?: number
  rules?: number
  inUse?: boolean
  below?: boolean
  remote?: number
  problem?: string
  needsFile?: string
}

export interface ProviderView {
  id: string
  name: string
  kind: 'subscription' | 'link' | 'file' | string
  source: string
  enabled: boolean
  autoUpdate: number
  autoUpdateMinutes: number
  updatedAt: string
  usage?: Usage
  error?: string
  nodes: number
  hidden?: string[]
  warn?: string
  routing: ProviderRouting
}

export interface MemberView {
  name: string
  node?: string
  group?: boolean
  delay: number
  tested: boolean
}

export interface GroupView {
  name: string
  kind: string
  route?: string
  rules: number
  now?: string
  exit?: string
  selectable: boolean
  testUrl?: string
  members: MemberView[]
}

export interface ImportedView {
  provider: string
  name: string
  rules: number
  pausedRules: number
  pausedSets: number
  groups: GroupView[]
  unused?: string[]
}

export interface UserRule {
  kind: 'suffix' | 'domain' | 'keyword' | 'ip' | 'app' | string
  value: string
  route: string
  note?: string
}

export interface ExtraPort {
  port: number
  route: string
  lan?: boolean
  user?: string
  password?: string
}

export interface RuleSetView {
  count: number
  skipped?: number
  updatedAt: string
  error?: string
}

export interface Settings {
  language: string
  accent: string
  appearance: 'light' | 'dark' | 'system' | string
  heroRoute?: string
  systemProxy: boolean
  tun: boolean
  paused: boolean
  gateway: boolean
  gatewayAuto?: boolean
  mode: 'rule' | 'global' | 'direct' | string
  mixedPort: number
  httpPort?: number
  socksPort?: number
  authentication?: string[]
  allowLan: boolean
  lanAllowedIps?: string[]
  extraPorts?: ExtraPort[]
  bypass?: string[]
  logLevel: string
  findProcess?: 'always' | 'strict' | 'off' | string
  ipv6?: 'off' | 'auto' | 'on' | boolean
  unifiedDelay?: boolean
  tcpConcurrent?: boolean
  fingerprint?: string
  interface?: string
  keepAliveInterval?: number
  disableKeepAlive?: boolean
  testUrl: string
  downloadUrl?: string
  subscriptionUserAgent?: string
  subscriptionViaProxy?: boolean
  urlTestInterval?: number
  urlTestTolerance?: number
  healthInterval?: number
  dns?: boolean
  dnsMode?: string
  nameservers?: string[]
  defaultNameservers?: string[]
  fallback?: string[]
  proxyNameservers?: string[]
  proxyNameserverPolicy?: string[]
  directNameservers?: string[]
  nameserverPolicy?: string[]
  fakeIpRange?: string
  fakeIpRangeV6?: string
  fakeIpFilter?: string[]
  hosts?: string[]
  respectRules?: boolean
  useHosts?: boolean
  useSystemHosts?: boolean
  preferH3?: boolean
  tunStack?: string
  strictRoute?: boolean
  tunDevice?: string
  tunMtu?: number
  autoDetectInterface?: boolean
  tunKeepSystemDns?: boolean
  dnsHijack?: string[]
  endpointIndependentNat?: boolean
  blockStun?: boolean
  sniff?: boolean
  sniffHttp?: string[]
  sniffTls?: string[]
  sniffQuic?: string[]
  sniffOverride?: boolean
  sniffForceDnsMapping?: boolean
  sniffParsePureIp?: boolean
  sniffSkip?: string[]
  geoAutoUpdate?: boolean
  geoUpdateInterval?: number
  geoipUrl?: string
  geositeUrl?: string
  mmdbUrl?: string
  extController?: string
  extSecret?: string
  mcpPolicy: string
  rules?: UserRule[]
  importedRouting?: string
  [key: string]: unknown
}

export interface Snapshot {
  state: State
  issue?: Issue
  more?: Issue[]
  core: CoreStatus
  mode: 'rule' | 'global' | 'direct' | string
  takeover: Takeover
  devices?: DeviceView[]
  routes: RouteView[]
  nodes: NodeView[]
  exit?: Exit
  you?: Located
  providers: ProviderView[]
  imported?: ImportedView
  below?: ImportedView
  ruleCount: number
  ruleSets?: Record<string, RuleSetView>
  pending?: string[]
  version: string
  settings: Settings
  configPath: string
  canUndoImport?: boolean
}

export interface AppRate {
  app: string
  host: string
  route: string
  down: number
  up: number
  conns: number
}

export interface EventItem {
  time: string
  text: string
  route: string
  node: string
  failed: boolean
}

export interface NoteItem {
  time: string
  kind: 'fail' | 'switch' | 'node' | 'policy' | 'lock' | 'mode' | 'takeover' | 'provider' | string
  route?: string
  name?: string
  from?: string
  on?: boolean
  bad?: boolean
  added?: number
  removed?: number
}

export interface RouteTick {
  conns: number
  up: number
  failed?: number
  apps?: AppRate[]
}

export interface Tick {
  down: number
  up: number
  memory?: number
  byRoute?: Record<string, number>
  apps?: AppRate[]
  events?: EventItem[]
  active: number
  todayDown: number
  todayUp: number
  monthDown: number
  failed: number
  blocked?: number
  routes?: Record<string, RouteTick>
  notes?: NoteItem[]
}

export interface Conn {
  id: string
  app: string
  process: string
  host: string
  ip: string
  port: number
  network: string
  rule: string
  payload: string
  route: string
  node: string
  chain?: string[]
  down: number
  up: number
  downRate: number
  upRate: number
  start: string
  end?: string
  status: 'active' | 'closed' | 'failed' | 'blocked' | string
  error?: string
  why?: string
  source?: string
}

export interface LogLine {
  seq: number
  time: string
  level: 'debug' | 'info' | 'warning' | 'error' | string
  text: string
  route?: string
  why?: string
}

export interface Diagnostics {
  isRoot: boolean
  tunDevice: boolean
  tunPath: string
  port53Busy: boolean
  port53Detail?: string
  webHttp?: string
  webSocket?: string
  mcp?: {
    on?: boolean
    url?: string
    error?: string
    enable?: string
    fingerprint?: string
  }
  arch: string
  os: string
}

export interface MCPInfo {
  http: Diagnostics['mcp']
  token: string
  tokenFromEnv?: boolean
  policy: string
  config?: {
    enabled: boolean
    listen: string
    envManaged: boolean
  }
}

export interface WebUpdateCheck {
  current: string
  latest: string
  tag: string
  hasUpdate: boolean
  notes?: string
  publishedAt?: string
  releaseUrl?: string
  fpkUrl?: string
  canSelfUpdate: boolean
  assetName?: string
  repo: string
}

export type PageTab = 'home' | 'routes' | 'activity' | 'providers' | 'settings'

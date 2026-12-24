import type { Diagnostics, Snapshot } from '../types/bowel'

/** A snapshot that says as little as possible, for the tests that need one. */
export function makeSnapshot(overrides: Partial<Snapshot> = {}): Snapshot {
  return {
    state: 'ok',
    core: { state: 'running', version: 'test' },
    mode: 'rule',
    takeover: {
      on: false,
      system: { wanted: false, status: 'off', detail: '' },
      tun: { wanted: false, status: 'off', detail: '' },
      port: 7899,
      lan: false,
      gateway: {
        wanted: false,
        status: 'off',
        detail: '',
        ready: false,
        forwarding: false,
        dns: false,
        tun: false,
        awake: false,
        devices: 0,
        auto: { supported: false, wanted: false, status: 'off', leases: 0 },
      },
    },
    routes: [],
    nodes: [],
    providers: [],
    ruleCount: 0,
    version: '0.0.0-test',
    settings: {} as Snapshot['settings'],
    configPath: '/tmp/test',
    ...overrides,
  }
}

export function makeDiagnostics(overrides: Partial<Diagnostics> = {}): Diagnostics {
  return {
    isRoot: true,
    tunDevice: true,
    tunPath: '/dev/net/tun',
    port53Busy: false,
    arch: 'x86',
    os: 'linux',
    ...overrides,
  }
}

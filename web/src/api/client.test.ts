import { describe, it, expect } from 'vitest'
import { resolveApiUrl, resolveWsUrl } from './client'

describe('relative API and WebSocket URL resolution', () => {
  it('resolves REST paths under fnOS /app/bowel/ prefix and root /', () => {
    expect(
      resolveApiUrl('api/snapshot', {
        origin: 'http://nas:5666',
        protocol: 'http:',
        host: 'nas:5666',
        pathname: '/app/bowel/',
      }),
    ).toBe('http://nas:5666/app/bowel/api/snapshot')

    expect(
      resolveApiUrl('api/snapshot', {
        origin: 'http://nas:5666',
        protocol: 'http:',
        host: 'nas:5666',
        pathname: '/app/bowel',
      }),
    ).toBe('http://nas:5666/app/bowel/api/snapshot')

    expect(
      resolveApiUrl('api/snapshot', {
        origin: 'http://nas:7898',
        protocol: 'http:',
        host: 'nas:7898',
        pathname: '/',
      }),
    ).toBe('http://nas:7898/api/snapshot')
  })

  it('resolves WS URLs with wss/ws scheme matching page protocol', () => {
    expect(
      resolveWsUrl('api/ws', {
        origin: 'https://nas.example',
        protocol: 'https:',
        host: 'nas.example',
        pathname: '/app/bowel/',
      }),
    ).toBe('wss://nas.example/app/bowel/api/ws')

    expect(
      resolveWsUrl('api/ws', {
        origin: 'http://192.168.1.2:7898',
        protocol: 'http:',
        host: '192.168.1.2:7898',
        pathname: '/',
      }),
    ).toBe('ws://192.168.1.2:7898/api/ws')
  })
})

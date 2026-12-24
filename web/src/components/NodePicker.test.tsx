import React from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, render, screen } from '@testing-library/react'
import { BowelProvider } from '../state/store'
import { api } from '../api/client'
import { NodePicker } from './NodePicker'
import type { NodeView, RouteView } from '../types/bowel'

function makeNode(overrides: Partial<NodeView> = {}): NodeView {
  return {
    name: 'JP-1',
    display: 'JP-1 日本',
    type: 'ss',
    udp: true,
    fromConfig: false,
    where: { place: { country: 'jp', city: '东京' } },
    ...overrides,
  } as unknown as NodeView
}

const ROUTE: RouteView = { id: 'default', name: '其他流量', node: 'HK-1' } as unknown as RouteView

describe('the node picker', () => {
  beforeEach(() => {
    vi.spyOn(api, 'getSnapshot').mockResolvedValue({
      state: 'ok',
      core: { state: 'running', version: 'test' },
      mode: 'rule',
      takeover: {},
      routes: [ROUTE],
      nodes: [makeNode(), makeNode({ name: 'HK-1', display: 'HK-1 香港' })],
      providers: [],
      ruleCount: 0,
      version: '0.0.0-test',
      settings: {},
      configPath: '/tmp/test',
    } as never)
    vi.spyOn(api, 'getDiagnostics').mockResolvedValue({} as never)
    vi.spyOn(api, 'selectNode').mockResolvedValue({} as never)
  })
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('can be worked with the keyboard alone', async () => {
    render(
      <BowelProvider>
        <NodePicker route={ROUTE} />
      </BowelProvider>,
    )

    const node = await screen.findByRole('button', { name: /JP-1/ })
    expect(node).toHaveAttribute('tabindex', '0')

    await act(async () => {
      node.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    })
    expect(api.selectNode).toHaveBeenCalledWith('default', 'JP-1')
  })

  it('says which node is the one in use', async () => {
    render(
      <BowelProvider>
        <NodePicker route={ROUTE} />
      </BowelProvider>,
    )

    const active = await screen.findByRole('button', { name: /HK-1/ })
    const other = screen.getByRole('button', { name: /JP-1/ })
    expect(active).toHaveAttribute('aria-pressed', 'true')
    expect(other).toHaveAttribute('aria-pressed', 'false')
  })

  it('names the field the reader types in', async () => {
    render(
      <BowelProvider>
        <NodePicker route={ROUTE} />
      </BowelProvider>,
    )
    expect(await screen.findByLabelText('搜索节点')).toBeInTheDocument()
  })
})

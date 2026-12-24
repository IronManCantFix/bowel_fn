import React from 'react'
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { Modal } from './Modal'

describe('Modal', () => {
  it('is a dialog that says what it is', () => {
    render(
      <Modal open onClose={() => {}} title="运行状态与 NAS 诊断">
        <button type="button">里面</button>
      </Modal>,
    )
    const dialog = screen.getByRole('dialog')
    expect(dialog).toHaveAttribute('aria-modal', 'true')
    expect(dialog).toHaveAccessibleName('运行状态与 NAS 诊断')
  })

  it('moves the focus inside when it opens', () => {
    render(
      <Modal open onClose={() => {}} title="标题">
        <button type="button">第一个</button>
        <button type="button">第二个</button>
      </Modal>,
    )
    expect(screen.getByRole('button', { name: '第一个' })).toHaveFocus()
  })

  it('closes on Escape', () => {
    const onClose = vi.fn()
    render(
      <Modal open onClose={onClose} title="标题">
        <button type="button">里面</button>
      </Modal>,
    )
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('keeps the focus inside when Tab would leave it', () => {
    render(
      <Modal open onClose={() => {}} title="标题">
        <button type="button">第一个</button>
        <button type="button">最后一个</button>
      </Modal>,
    )
    const dialog = screen.getByRole('dialog')
    const last = screen.getByRole('button', { name: '最后一个' })
    last.focus()
    // Tab from the last control wraps to the first one, not to the page behind.
    fireEvent.keyDown(dialog, { key: 'Tab' })
    expect(screen.getByRole('button', { name: '第一个' })).toHaveFocus()
  })

  it('gives the focus back to where it came from', () => {
    function Harness() {
      const [open, setOpen] = React.useState(false)
      return (
        <>
          <button type="button" onClick={() => setOpen(true)}>
            打开
          </button>
          <Modal open={open} onClose={() => setOpen(false)} title="标题">
            <button type="button">里面</button>
          </Modal>
        </>
      )
    }
    render(<Harness />)
    const opener = screen.getByRole('button', { name: '打开' })
    opener.focus()
    fireEvent.click(opener)
    expect(screen.getByRole('button', { name: '里面' })).toHaveFocus()
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
    expect(opener).toHaveFocus()
  })

  it('shows nothing when it is closed', () => {
    render(
      <Modal open={false} onClose={() => {}} title="标题">
        <button type="button">里面</button>
      </Modal>,
    )
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})

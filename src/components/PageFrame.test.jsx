import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { PageSlot, SkipLink } from './PageFrame'

function Broken() {
  throw new Error('Kaboom')
}

function Fine() {
  const navigate = useNavigate()
  return (
    <>
      <h1>A fine page</h1>
      <button type="button" onClick={() => navigate('/broken')}>
        Go to the broken page
      </button>
    </>
  )
}

function Layout() {
  return (
    <>
      <SkipLink />
      <PageSlot />
    </>
  )
}

function show(path) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route element={<Layout />}>
          <Route path="broken" element={<Broken />} />
          <Route path="fine" element={<Fine />} />
        </Route>
      </Routes>
    </MemoryRouter>,
  )
}

afterEach(() => vi.restoreAllMocks())

describe('a page that crashes', () => {
  it('shows "Something went wrong" instead of a blank page', () => {
    // React reports the crash in the console; keep the test output clean.
    vi.spyOn(console, 'error').mockImplementation(() => {})
    show('/broken')
    expect(
      screen.getByRole('heading', { name: 'Something went wrong' }),
    ).toBeVisible()
    expect(screen.getByRole('button', { name: 'Reload' })).toBeVisible()
    expect(
      screen.getByRole('link', { name: 'Back to events' }),
    ).toHaveAttribute('href', '/')
  })

  it('doesn’t affect other pages', () => {
    show('/fine')
    expect(screen.getByRole('heading', { name: 'A fine page' })).toBeVisible()
  })

  it('catches a crash after moving between pages', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    show('/fine')
    fireEvent.click(
      screen.getByRole('button', { name: 'Go to the broken page' }),
    )
    expect(
      screen.getByRole('heading', { name: 'Something went wrong' }),
    ).toBeVisible()
  })
})

describe('Skip to content', () => {
  it('jumps to the page', () => {
    show('/fine')
    expect(
      screen.getByRole('link', { name: 'Skip to content' }),
    ).toHaveAttribute('href', '#content')
    expect(document.getElementById('content')).toContainElement(
      screen.getByRole('heading', { name: 'A fine page' }),
    )
  })
})

describe('moving to another page', () => {
  it('starts at the top, with focus on the page', () => {
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
    show('/fine')
    expect(scrollTo).not.toHaveBeenCalled() // not on the first page
    fireEvent.click(
      screen.getByRole('button', { name: 'Go to the broken page' }),
    )
    expect(scrollTo).toHaveBeenCalledWith(0, 0)
    expect(document.activeElement).toBe(document.getElementById('content'))
  })
})

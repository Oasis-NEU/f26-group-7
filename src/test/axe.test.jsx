import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { axeProblems } from './axe'

describe('axeProblems', () => {
  it('finds real problems (so a pass means something)', async () => {
    render(
      <main>
        <button type="button">
          <svg aria-hidden="true" />
        </button>
        <input type="text" />
      </main>,
    )
    const problems = await axeProblems()
    expect(problems.some((p) => p.startsWith('button-name'))).toBe(true)
    expect(problems.some((p) => p.startsWith('label'))).toBe(true)
  })
})

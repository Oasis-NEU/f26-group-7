import axe from 'axe-core'

// Accessibility problems on the page, found by axe (the standard checker):
// missing labels, buttons without names, broken heading order, bad ARIA...
// Each is "rule: what's wrong (where)". An empty list means none found.
//
// The test browser can't see colors or layout, so colour contrast and a
// few layout rules are checked in real Chrome instead (see README).
const OFF_IN_TESTS = ['color-contrast', 'region']

export async function axeProblems(root = document.body) {
  const results = await axe.run(root, {
    rules: Object.fromEntries(
      OFF_IN_TESTS.map((rule) => [rule, { enabled: false }]),
    ),
    resultTypes: ['violations'],
  })
  return results.violations.flatMap((violation) =>
    violation.nodes.map(
      (node) => `${violation.id}: ${violation.help} (${node.target.join(' ')})`,
    ),
  )
}

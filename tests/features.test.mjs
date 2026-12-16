import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { mathMarkdown } from '../src/math.ts'
import { appVersion, isNewer, normalizeVersion, safeReleaseUrl } from '../src/update.ts'

test('LaTeX normalization preserves code and currency', () => {
  assert.equal(mathMarkdown('$2 + 3 = 5$'), '$2 + 3 = 5$')
  const code = '\n```js\n\\(code\\)\n```\n'
  assert.equal(mathMarkdown('\\(x^2\\)' + code + '$20 and $30'), '$x^2$' + code + '\\$20 and \\$30')
  assert.match(mathMarkdown('\\[x^2\\]'), /\$\$\nx\^2\n\$\$/)
})

test('version comparison and GitHub release URL validation match package.json', () => {
  const pkg = JSON.parse(readFileSync('package.json', 'utf8'))
  assert.equal(appVersion, pkg.version)
  assert.equal(normalizeVersion('v2.3.0'), '2.3.0')
  assert.equal(normalizeVersion('2.3'), '2.3.0')
  assert.equal(normalizeVersion('invalid'), null)
  assert.equal(isNewer('v2.2.1', '2.2.0'), true)
  assert.equal(isNewer('v2.10.0', '2.2.0'), true)
  assert.equal(isNewer('v3.0.0', '2.9.9'), true)
  assert.equal(isNewer('v2.2.0', '2.2.0'), false)
  assert.equal(isNewer('v2.1.9', '2.2.0'), false)
  assert.equal(
    safeReleaseUrl('https://github.com/rlacksdn411/dgpt-app/releases/tag/v2.3.0'),
    'https://github.com/rlacksdn411/dgpt-app/releases/tag/v2.3.0',
  )
  assert.equal(
    safeReleaseUrl('https://evil.example/releases/tag/v2.3.0'),
    'https://github.com/rlacksdn411/dgpt-app/releases/latest',
  )
})

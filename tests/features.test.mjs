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

test('CSV keeps formula-like table cells as text and preserves delimiters', async () => {
  const { tablesCsv } = await import('../src/export.ts')
  const cells = ['  =2+2', '\t+1', '-5', '\u200b@name', '3.5', 'a,"b"'].map((textContent) => ({
    textContent,
  }))
  const row = { querySelectorAll: () => cells }
  const table = { querySelectorAll: () => [row] }
  assert.equal(
    tablesCsv({ querySelectorAll: () => [table] }),
    '\uFEFF\'=2+2,\'+1,\'-5,\'\u200b@name,3.5,"a,""b"""\r\n',
  )
})

test('weblink extracts public URLs, reads GitHub repos/files, and strips HTML safely', async () => {
  const { extractUrls, parseGitHubUrl, readLinks } = await import('../src/weblink.ts')
  assert.deepEqual(
    extractUrls(
      'https://github.com/rlacksdn411/dgpt-app를 분석하고 https://localhost/a http://example.com https://example.com/docs. 확인해줘',
    ),
    ['https://github.com/rlacksdn411/dgpt-app', 'https://example.com/docs'],
  )
  assert.deepEqual(parseGitHubUrl('https://github.com/rlacksdn411/dgpt-app/blob/main/README.md'), {
    kind: 'blob',
    owner: 'rlacksdn411',
    repo: 'dgpt-app',
    ref: 'main',
    path: 'README.md',
  })
  const reader = async (url) => {
    if (url === 'https://api.github.com/repos/rlacksdn411/dgpt-app')
      return {
        url,
        type: 'application/json',
        body: JSON.stringify({ full_name: 'rlacksdn411/dgpt-app', description: 'DGPT Android', language: 'TypeScript', stargazers_count: 5 }),
      }
    if (url === 'https://api.github.com/repos/rlacksdn411/dgpt-app/contents')
      return { url, type: 'application/json', body: JSON.stringify([{ name: 'README.md', type: 'file' }, { name: 'src', type: 'dir' }]) }
    if (url === 'https://raw.githubusercontent.com/rlacksdn411/dgpt-app/HEAD/README.md')
      return { url, type: 'text/plain', body: '# DGPT\nAndroid app' }
    if (url === 'https://example.com/docs')
      return {
        url,
        type: 'text/html',
        body: '<html><head><title>Doc Title</title><script>alert(1)</script></head><body><main><p>Hello docs</p></main></body></html>',
      }
    throw Error('not found')
  }
  const res = await readLinks(['https://github.com/rlacksdn411/dgpt-app', 'https://example.com/docs'], reader)
  assert.equal(res.failed.length, 0)
  assert.equal(res.files.length, 2)
  assert.match(res.files[0].text, /DGPT Android/)
  assert.match(res.files[0].text, /\[폴더\] src/)
  assert.match(res.files[0].text, /# DGPT/)
  assert.match(res.files[1].text, /Hello docs/)
  assert.ok(!res.files[1].text.includes('alert(1)'))
  assert.deepEqual(res.sources.map((s) => s.url), [
    'https://github.com/rlacksdn411/dgpt-app',
    'https://example.com/docs',
  ])
})

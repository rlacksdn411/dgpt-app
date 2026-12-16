import { expect, test } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { zipSync } from 'fflate'

test('packaged page binds native calls and resumes a paused vault read without deleting history', async ({
  page,
}) => {
  const origin = 'https://appassets.androidplatform.net'
  const ticket = '00000000-0000-4000-8000-000000000001'
  await page.route(origin + '/**', (route) => {
    const path = new URL(route.request().url()).pathname
    if (path === '/') {
      const html = readFileSync('dist/index.html', 'utf8')
      expect(html).not.toContain('ws://')
      expect(html).toContain("frame-src 'none'")
      return route.fulfill({ contentType: 'text/html', body: html.replace('__DGPT_TICKET__', ticket) })
    }
    return route.fulfill({ path: 'dist' + path })
  })
  await page.addInitScript((ticket) => {
    const w = window as any
    w.count = 0
    w.DGPTBridge = {
      getConfig: (value: string) => {
        w.bound = value === ticket
        return ''
      },
      wrapKey: (value: string, raw: string) => (value === ticket ? 'wrapped-' + raw : ''),
      unwrapKey: (value: string, sealed: string) => {
        w.count++
        if (w.count === 1) return null
        return value === ticket ? sealed.slice(8) : ''
      },
    }
  }, ticket)
  await page.goto(origin + '/')
  await expect.poll(() => page.evaluate(() => (window as any).bound)).toBe(true)
  await expect(page.locator('meta[name=dgpt-bridge]')).toHaveCount(0)
  const wrapped = () =>
    page.evaluate(
      () =>
        new Promise<string>((resolve) => {
          const db = indexedDB.open('dgpt-vault')
          db.onsuccess = () => {
            const request = db.result.transaction('meta').objectStore('meta').get('wrapped')
            request.onsuccess = () => {
              resolve(request.result ?? '')
              db.result.close()
            }
          }
        }),
    )
  await expect.poll(wrapped).toMatch(/^wrapped-/)
  const before = await wrapped()
  await page.reload()
  await expect.poll(() => page.evaluate(() => (window as any).count)).toBe(1)
  await page.evaluate(() => window.dispatchEvent(new Event('dgpt-unlocked')))
  await expect.poll(() => page.evaluate(() => (window as any).count)).toBe(2)
  expect(await wrapped()).toBe(before)
})

test('oversized image dimensions are rejected before decoding', async ({ page }) => {
  await page.goto('/')
  const header = Buffer.alloc(24)
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(header)
  header.writeUInt32BE(100000, 16)
  header.writeUInt32BE(100000, 20)
  await page.locator('input[data-kind=files]').setInputFiles({
    name: 'huge.png',
    mimeType: 'image/png',
    buffer: header,
  })
  await expect(page.getByRole('status')).toContainText('파일이 너무 커요')
  await expect(page.getByPlaceholder('DGPT에게 무엇이든 물어보세요')).toBeEditable()
  await page.locator('input[data-kind=files]').setInputFiles({
    name: 'bad.png',
    mimeType: 'image/png',
    buffer: Buffer.from('not-a-valid-png'),
  })
  await expect(page.getByRole('status')).toContainText('bad.png')
})

test('oversized slide collections stop before parsing and leave the composer usable', async ({ page }) => {
  await page.goto('/')
  const files = Object.fromEntries(
    Array.from({ length: 201 }, (_, i) => [
      'ppt/slides/slide' + (i + 1) + '.xml',
      new TextEncoder().encode('<slide/>'),
    ]),
  )
  await page.locator('input[data-kind=files]').setInputFiles({
    name: 'slides.pptx',
    mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    buffer: Buffer.from(zipSync(files)),
  })
  await expect(page.getByRole('status')).toContainText('파일이 너무 커요')
  await expect(page.getByPlaceholder('DGPT에게 무엇이든 물어보세요')).toBeEditable()
})

test('Settings shows MCP label, clean bgNotify switch, About copyright/unofficial page, and GitHub link reading', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const w = window as any
    w.sentBodies = []
    w.DGPTNative = {
      getConfig: () => JSON.stringify({ key: '__android_keystore__', model: 'gpt-5.4', models: ['gpt-5.4'] }),
      setConfig: () => true,
      setKey: () => true,
      background: () => {},
      cancel: () => {},
      isNotifyOn: () => true,
      setNotify: () => {},
      isNight: () => false,
      fetchUrl: (id: string, url: string) => {
        const respond = (body: string, type = 'application/json') =>
          setTimeout(() => w.dgptResult?.(id, 200, JSON.stringify({ url, type, body })), 10)
        if (url === 'https://api.github.com/repos/rlacksdn411/dgpt-app')
          return respond(JSON.stringify({ full_name: 'rlacksdn411/dgpt-app', description: 'DGPT Android app', language: 'TypeScript' }))
        if (url === 'https://api.github.com/repos/rlacksdn411/dgpt-app/contents')
          return respond(JSON.stringify([{ name: 'README.md', type: 'file' }, { name: 'src', type: 'dir' }]))
        if (url === 'https://raw.githubusercontent.com/rlacksdn411/dgpt-app/HEAD/README.md')
          return respond('# DGPT for Android\nUnofficial student app', 'text/plain')
        setTimeout(() => w.dgptResult?.(id, 0, ''), 10)
      },
      post: (id: string, _url: string, _h: string, _v: string, body: string) => {
        w.sentBodies.push(JSON.parse(body))
        setTimeout(() => w.dgptResult?.(id, 200, JSON.stringify({ output_text: 'DGPT 안드로이드 저장소 분석 완료' })), 15)
      },
    }
  })
  await page.goto('/')
  await page.getByRole('button', { name: '메뉴 열기' }).click()
  await page.getByRole('button', { name: '설정' }).click()
  await expect(page.getByRole('button', { name: /^MCP/ })).toBeVisible()
  const bgToggle = page.locator('label.toggle', { hasText: '백그라운드 답변 알림' })
  await expect(bgToggle.locator('small')).toHaveCount(0)
  await page.getByRole('button', { name: '앱 정보 및 저작권' }).click()
  await expect(page.getByText('비공식 오픈소스 앱 안내')).toBeVisible()
  await expect(page.getByText('© 2026 rlacksdn411 · MIT License')).toBeVisible()
  await page.getByRole('button', { name: '뒤로' }).click()
  await page.getByRole('button', { name: '뒤로' }).click()
  await page.getByPlaceholder('DGPT에게 무엇이든 물어보세요').fill('https://github.com/rlacksdn411/dgpt-app 이거 분석해줘')
  await page.getByRole('button', { name: '보내기' }).click()
  await expect(page.locator('main').getByText('DGPT 안드로이드 저장소 분석 완료')).toBeVisible()
  const sent = await page.evaluate(() => (window as any).sentBodies)
  expect(JSON.stringify(sent[0])).toContain('DGPT for Android')
  expect(JSON.stringify(sent[0])).toContain('[폴더] src')
})

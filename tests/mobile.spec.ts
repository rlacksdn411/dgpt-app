import { test, expect, type Page } from '@playwright/test'
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
async function start(page: Page) {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: '무엇을 도와드릴까요?' })).toBeVisible()
  await expect(page.getByPlaceholder('DGPT에게 무엇이든 물어보세요')).toBeInViewport()
}
// Stands in for the Android bridge and relays its calls to page.route('**/__mock/v1/**').
async function mockNative(page: Page) {
  await page.addInitScript(() => {
    const w = window as any
    const sentinel = '__android_keystore__'
    // Like MainActivity: the real key stays on the "Java" side; the page gets a placeholder.
    w.realKey = ''
    w.sentValues = []
    w.DGPTNative = {
      testMcp: (id: string, value: string) => {
        w.lookupArgs = [value]
        const result = [{ name: 'read_wiki_contents' }, { name: 'other' }]
        setTimeout(() => w.dgptResult(id, 200, JSON.stringify(result)), 10)
      },
      getConfig: () => {
        const raw = sessionStorage.getItem('mockNativeStorage')
        if (!raw) return ''
        const config = JSON.parse(raw)
        w.realKey = config.key
        return JSON.stringify({ ...config, key: sentinel })
      },
      setConfig: (json: string) => {
        if (json && !w.realKey) return false
        sessionStorage.setItem(
          'mockNativeStorage',
          json ? JSON.stringify({ ...JSON.parse(json), key: w.realKey }) : '',
        )
        return true
      },
      setKey: (key: string) => {
        w.realKey = key
        return true
      },
      clearCaptures: () => (w.cleared = (w.cleared ?? 0) + 1),
      setLanguage: (code: string) => (w.nativeLang = code),
      saveFile: (name: string, mime: string, data: string) => {
        w.saved = [...(w.saved ?? []), { name, mime, data }]
        setTimeout(() => w.dgptSaved?.('ok'))
      },
      openFile: (name: string, mime: string, data: string) => {
        w.opened = [...(w.opened ?? []), { name, mime, data }]
        return w.canOpen ?? true
      },
      printHtml: (title: string, html: string) => (w.printed = [...(w.printed ?? []), { title, html }]),
      lockAvailable: () => true,
      isLockOn: () => sessionStorage.getItem('mockLock') === '1',
      setLock: (on: boolean) => {
        sessionStorage.setItem('mockLock', on ? '1' : '')
        setTimeout(() => w.dgptLock(true, on), 5)
      },
      background() {},
      cancel() {},
      // Stand-in for the Keystore: reversible, but never the raw key itself.
      wrapKey: (raw: string) => 'W' + btoa(raw),
      unwrapKey: (w: string) => (w.startsWith('W') ? atob(w.slice(1)) : ''),
      post: (id: string, url: string, header: string, value: string, body: string) =>
        w.mockCall(id, url, header, value, body, false),
      // Like Android: an event-stream answer arrives in pieces, anything else whole.
      stream: (id: string, url: string, header: string, value: string, body: string) =>
        w.mockCall(id, url, header, value, body, true),
      listen: () => setTimeout(() => w.dgptVoice('음성으로 한 질문'), 10),
      speak: (text: string) => (w.spoken = text),
      silence: () => {},
      share: (text: string) => (w.shared = text),
      takeShared: () => {
        const raw = sessionStorage.getItem('mockShared') || ''
        sessionStorage.removeItem('mockShared')
        return raw
      },
      isNight: () => false,
      loadVoices: () =>
        setTimeout(
          () =>
            w.dgptVoices(
              JSON.stringify({
                voices: [
                  { name: 'ko-kr-x-kob-network', quality: 500, network: true },
                  { name: 'ko-kr-x-ism-local', quality: 400, network: false },
                ],
                name: '',
                rate: 1,
              }),
            ),
          5,
        ),
      preview: (name: string, rate: number) => (w.previewed = [name, rate]),
      setVoice: (name: string, rate: number) => (w.voice = [name, rate]),
      openVoiceSettings: () => {},
      setTheme: (dark: boolean) => (w.nativeDark = dark),
    }
    w.mockCall = (id: string, url: string, header: string, given: string, body: string, live: boolean) => {
      w.sentValues.push(given)
      let value = given
      if (given === 'Bearer ' + sentinel) {
        if (!w.realKey) return setTimeout(() => w.dgptResult(id, 401, ''), 5)
        value = 'Bearer ' + w.realKey
      }
      // Chat titles are named by a separate request; answer it here.
      if (body.includes('다음 대화의 제목을')) {
        w.titles = (w.titles ?? 0) + 1
        const res = url.endsWith('/messages')
          ? { content: [{ type: 'text', text: '자동 제목' }] }
          : { choices: [{ message: { content: '자동 제목' } }] }
        return setTimeout(() => w.dgptResult(id, 200, JSON.stringify(res)), 5)
      }
      const base = 'https://gpt-gw.daegu.ac.kr/v1/'
      if (!url.startsWith(base) || header !== 'Authorization') throw new Error('bad destination')
      fetch('/__mock/v1/' + url.slice(base.length), {
        method: body ? 'POST' : 'GET',
        headers: { authorization: value },
        body: body || undefined,
      }).then(async (r) => {
        const text = await r.text()
        if (live && r.ok && (r.headers.get('content-type') || '').includes('event-stream')) {
          for (const part of text.split('\n\n')) {
            w.dgptChunk(id, part + '\n\n')
            await new Promise((done) => setTimeout(done, 40))
          }
          w.dgptResult(id, r.status, '')
        } else w.dgptResult(id, r.status, text)
      })
    }
  })
}
// Once connected there is no header button; the key is managed in 설정.
async function apiSettings(page: Page) {
  if (!(await page.getByRole('region', { name: '설정' }).count())) {
    await expect(page.locator('header .connect')).toHaveCount(0)
    await button(page, '메뉴 열기').click()
    await button(page, '설정').click()
  }
  await button(page, 'API 연결 설정').click()
}
async function enterKey(page: Page) {
  await page.getByPlaceholder('개인 API 키 입력').fill('sample-only')
  await button(page, '모델 불러오기').click()
}
test('model selection, follow-up, history and disconnect', async ({ page }) => {
  const calls: any[] = []
  await page.route('**/__mock/v1/**', async (route) => {
    const request = route.request()
    expect(request.headers()['authorization']).toBe('Bearer sample-only')
    const url = request.url()
    if (url.endsWith('/models'))
      return route.fulfill({
        json: { data: [{ id: 'gpt-test' }, { id: 'claude-test' }, { id: 'gemini-test' }] },
      })
    calls.push(request.postDataJSON())
    await route.fulfill({
      json: url.endsWith('/messages')
        ? { content: [{ type: 'text', text: '두 번째 답변' }] }
        : { choices: [{ message: { content: '첫 번째 답변' } }] },
    })
  })
  await mockNative(page)
  await start(page)
  await button(page, '강의 요약').click()
  await expect(page.getByLabel('메시지')).toHaveValue(/강의 내용/)
  await page.getByLabel('메시지').fill('첫 질문')
  await button(page, '보내기').click()
  await enterKey(page)
  await page.getByRole('dialog').getByRole('button', { name: 'gpt-test' }).click()
  await expect(page.getByText('첫 번째 답변')).toBeVisible()
  await button(page, 'gpt-test').click()
  await page.getByPlaceholder('모델 검색').fill('Claude')
  await button(page, 'claude-test').click()
  await page.getByLabel('메시지').fill('추가 질문')
  await button(page, '보내기').click()
  await expect(page.getByText('두 번째 답변')).toBeVisible()
  expect(calls.map((c) => c.model)).toEqual(['gpt-test', 'claude-test'])
  expect(calls[1].messages).toHaveLength(3)
  await button(page, '북마크 추가').click()
  await apiSettings(page)
  await button(page, '연결 해제 및 키 삭제').click()
  await button(page, '뒤로').click()
  await expect(button(page, 'API 연결')).toBeVisible()
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain('sample-only')
  await page.reload()
  await button(page, '메뉴 열기').click()
  await button(page, '북마크').click()
  // The chat was named by the title request after its first answer.
  await page.getByRole('dialog').getByText('자동 제목').click()
  await expect(page.getByText('두 번째 답변')).toBeVisible()
})
test('invalid key and temporary chat', async ({ page }) => {
  let count = 0
  await page.route('**/__mock/v1/**', async (route) => {
    if (!count++) return route.fulfill({ status: 401 })
    await route.fulfill({
      json: route.request().url().endsWith('/models')
        ? { data: [{ id: 'o3' }] }
        : { output_text: '임시 답변' },
    })
  })
  await mockNative(page)
  await start(page)
  await button(page, '임시 대화').click()
  await page.getByLabel('메시지').fill('저장 제외')
  await button(page, '보내기').click()
  await enterKey(page)
  await expect(page.getByRole('alert')).toContainText('API 키')
  await enterKey(page)
  await page.getByRole('dialog').getByRole('button', { name: 'o3' }).click()
  await expect(page.getByText('임시 답변')).toBeVisible()
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain('저장 제외')
  await page.reload()
  await expect(button(page, 'API 연결')).toBeVisible()
})
test('the key stays in Android: the page keeps only a placeholder, restored only when opted in', async ({
  page,
}) => {
  await page.route('**/__mock/v1/**', async (route) => {
    expect(route.request().headers()['authorization']).toBe('Bearer sample-only')
    await route.fulfill({
      json: route.request().url().endsWith('/models')
        ? { data: ['gemini-test'] }
        : { choices: [{ message: { content: '기기 연결' } }] },
    })
  })
  await mockNative(page)
  await start(page)
  await button(page, 'API 연결').click()
  await page.getByRole('checkbox', { name: '이 기기에 키 암호화 저장' }).check()
  await enterKey(page)
  await page.getByRole('dialog').getByRole('button', { name: 'gemini-test' }).click()
  await expect(page.locator('header')).toContainText('gemini-test')
  // Only the call that listed models right after typing carried the real key.
  expect(await page.evaluate(() => (window as any).sentValues)).toEqual(['Bearer sample-only'])
  await page.reload()
  await page.getByRole('textbox', { name: '메시지' }).fill('테스트')
  await button(page, '보내기').click()
  await expect(page.getByText('기기 연결')).toBeVisible()
  // After a restart the page has only the placeholder; Android adds the key.
  const values: string[] = await page.evaluate(() => (window as any).sentValues)
  expect(values.length).toBeGreaterThan(0)
  expect(values.every((v) => v === 'Bearer __android_keystore__')).toBe(true)
  await apiSettings(page)
  await expect(page.getByPlaceholder('개인 API 키 입력')).toHaveValue('')
  await button(page, '모델 불러오기').click()
  await page.getByRole('dialog').getByRole('button', { name: 'gemini-test' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await apiSettings(page)
  await button(page, '연결 해제 및 키 삭제').click()
  expect(await page.evaluate(() => sessionStorage.getItem('mockNativeStorage'))).toBe('')
  expect(await page.evaluate(() => (window as any).realKey)).toBe('')
})
test('offline shell and example are available', async ({ page, context }) => {
  await start(page)
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true))
  await context.setOffline(true)
  await page.reload()
  await button(page, 'API 연결').click()
  await button(page, '키 없이 예시 대화 보기').click()
  await expect(page.getByText(/미리 작성된 답변/)).toBeVisible()
})
test('Claude is offered when /models lists only GPT, and an explicit list wins', async ({ page }) => {
  let count = 0
  await page.route('**/__mock/v1/models', async (route) => {
    const data = ['gpt-6-sol', 'gpt-5.4-nano']
    if (count++) data.push('claude-sonnet-5-5')
    await route.fulfill({ json: { data: data.map((id) => ({ id, model_type: 'chat_completion' })) } })
  })
  await mockNative(page)
  await start(page)
  await button(page, 'API 연결').click()
  await expect(page.getByRole('checkbox')).not.toBeChecked()
  await enterKey(page)
  await expect(page.locator('.filters button')).toHaveText(['ALL', '', ''])
  await expect(page.locator('.filters svg')).toHaveCount(2)
  await expect(page.locator('.picker')).not.toContainText('현재 키로 사용 불가')
  for (const id of ['gpt-5', 'gpt-5-nano', 'gpt-5-mini']) await expect(button(page, id)).toHaveCount(0)
  await expect(button(page, 'gpt-5.4-nano')).toBeEnabled()
  await button(page, 'Claude').click()
  await expect(button(page, 'claude-haiku-5-5')).toBeEnabled()
  await button(page, '모델 목록 새로고침').click()
  await expect(button(page, 'claude-haiku-5-5')).toHaveCount(0)
  const claude = button(page, 'claude-sonnet-5-5')
  await claude.click()
  await expect(page.locator('header')).toContainText('claude-sonnet-5-5')
})
test('composer tracks keyboard, preserves multiline draft and touch send', async ({ page }) => {
  await page.addInitScript(() => {
    let height = 844
    Object.defineProperty(window.visualViewport, 'height', { get: () => height, configurable: true })
    ;(window as any).keyboard = (h: number) => {
      height = h
      window.visualViewport?.dispatchEvent(new Event('resize'))
    }
  })
  await start(page)
  const input = page.getByLabel('메시지')
  await input.tap()
  await page.evaluate(() => (window as any).keyboard(366))
  await input.fill('한글\n두 줄\n세 줄\n네 줄\n다섯 줄')
  const send = button(page, '보내기')
  await expect
    .poll(async () => {
      const r = await send.boundingBox()
      return r!.y + r!.height
    })
    .toBeLessThanOrEqual(366)
  await page.evaluate(() => (window as any).keyboard(844))
  await expect(input).toHaveValue(/다섯 줄/)
  await page.setViewportSize({ width: 320, height: 300 })
  await expect
    .poll(async () => {
      const r = await send.boundingBox()
      return r!.y + r!.height
    })
    .toBeLessThanOrEqual(300)
  await send.tap()
  await expect(page.getByRole('dialog')).toBeVisible()
})

test('a key saved by a relay version is reused only with the school gateway', async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as any
    w.urls = []
    w.DGPTNative = {
      // Java returns the old relay-era config with the key replaced by the placeholder.
      getConfig: () =>
        JSON.stringify({
          relay: 'https://old-relay.example',
          relayVersion: 2,
          protocol: 'auto',
          model: 'gpt-5',
          key: '__android_keystore__',
          models: ['gpt-5'],
        }),
      setConfig: () => true,
      post: (id: string, url: string, _h: string, value: string, body: string) => {
        if (body.includes('다음 대화의 제목을')) return
        w.urls.push(url + ' ' + value.replace('__android_keystore__', 'old-sample'))
        setTimeout(
          () => w.dgptResult(id, 200, JSON.stringify({ choices: [{ message: { content: '직접 연결' } }] })),
          10,
        )
      },
    }
  })
  await start(page)
  await page.getByLabel('메시지').fill('안녕')
  await button(page, '보내기').click()
  await expect(page.getByText('직접 연결')).toBeVisible()
  expect(await page.evaluate(() => (window as any).urls)).toEqual([
    'https://gpt-gw.daegu.ac.kr/v1/chat/completions Bearer old-sample',
  ])
  await page.locator('header').getByRole('button', { name: 'gpt-5' }).click()
  await button(page, 'Claude').click()
  await expect(button(page, 'claude-sonnet-5-5')).toBeEnabled()
  await button(page, '닫기').click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await apiSettings(page)
  await expect(page.getByText(/대구대 D-GPT 서버로 바로/)).toBeVisible()
  await expect(page.getByPlaceholder('https://…')).toHaveCount(0)
})

test('a browser explains that chat needs the Android app', async ({ page }) => {
  await start(page)
  await button(page, 'API 연결').click()
  await enterKey(page)
  await expect(page.getByRole('alert')).toContainText('Android 앱')
})

test('up to ten text files can be attached and are all sent', async ({ page }) => {
  let sent = ''
  await page.route('**/__mock/v1/**', async (route) => {
    if (route.request().url().endsWith('/models'))
      return route.fulfill({ json: { data: [{ id: 'gpt-test' }] } })
    sent = JSON.stringify(route.request().postDataJSON())
    await route.fulfill({ json: { choices: [{ message: { content: '받았어요' } }] } })
  })
  await mockNative(page)
  await start(page)
  await button(page, 'API 연결').click()
  await enterKey(page)
  await page.getByRole('dialog').getByRole('button', { name: 'gpt-test' }).click()
  const file = (i: number) => ({
    name: `note${i}.txt`,
    mimeType: 'text/plain',
    buffer: Buffer.from('내용' + i),
  })
  const upload = page.locator('input[data-kind=files]')
  await upload.setInputFiles([1, 2, 3].map(file))
  await expect(page.locator('.composer .card')).toHaveCount(3)
  await upload.setInputFiles([4, 5, 6, 7, 8, 9, 10, 11, 12].map(file))
  // Leftover camera photos are cleared once attachments are read.
  await expect.poll(() => page.evaluate(() => (window as any).cleared ?? 0)).toBeGreaterThan(0)
  await expect(page.locator('.composer .card')).toHaveCount(10)
  await expect(page.getByText('최대 10개')).toBeVisible()
  await button(page, 'note2.txt 첨부 삭제').click()
  await expect(page.locator('.composer .card')).toHaveCount(9)
  await page.getByLabel('메시지').fill('요약해 줘')
  await button(page, '보내기').click()
  await expect(page.getByText('받았어요')).toBeVisible()
  for (const i of [1, 3, 4, 10]) expect(sent).toContain('note' + i + '.txt')
  expect(sent).not.toContain('note2.txt')
  expect(sent).not.toContain('note11.txt')
  await expect(page.locator('.composer .card')).toHaveCount(0)
})

function pdf(text: string) {
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 100] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${text.length + 33} >>\nstream\nBT /F1 18 Tf 20 50 Td (${text}) Tj ET\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ]
  let out = '%PDF-1.4\n'
  const offsets: number[] = []
  objs.forEach((o, i) => {
    offsets.push(out.length)
    out += `${i + 1} 0 obj\n${o}\nendobj\n`
  })
  const xref = out.length
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`
  out += offsets.map((n) => String(n).padStart(10, '0') + ' 00000 n \n').join('')
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`
  return Buffer.from(out, 'latin1')
}
const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGP8z8DAwMDAxMDAwMDAAAANHQEDasKb6QAAAABJRU5ErkJggg==',
  'base64',
)
for (const [model, route] of [
  ['gpt-test', 'chat/completions'],
  ['claude-sonnet-5-5', 'messages'],
]) {
  test(`PDF text and images reach ${model}`, async ({ page }) => {
    let body: any
    let url = ''
    await page.route('**/__mock/v1/**', async (r) => {
      if (r.request().url().endsWith('/models')) return r.fulfill({ json: { data: [{ id: 'gpt-test' }] } })
      url = r.request().url()
      body = r.request().postDataJSON()
      await r.fulfill({
        json: { choices: [{ message: { content: '봤어요' } }], content: [{ type: 'text', text: '봤어요' }] },
      })
    })
    await mockNative(page)
    await start(page)
    await button(page, 'API 연결').click()
    await enterKey(page)
    await page.getByRole('dialog').getByRole('button', { name: model }).click()
    await page.locator('input[data-kind=files]').setInputFiles([
      { name: 'lecture.pdf', mimeType: 'application/pdf', buffer: pdf('HELLO PDF 42') },
      { name: 'photo.png', mimeType: 'image/png', buffer: png },
    ])
    await expect(page.locator('.composer .card')).toHaveCount(2)
    await expect(page.locator('.composer .card.photo')).toHaveCount(1)
    await button(page, '보내기').click()
    await expect(page.getByText('봤어요')).toBeVisible()
    expect(url).toContain('/v1/' + route)
    const parts = body.messages.at(-1).content
    const json = JSON.stringify(parts)
    expect(json).toContain('HELLO PDF 42')
    expect(json).toContain('[첨부 이미지 · photo.png]')
    await expect(page.locator('.user-turn .card.doc')).toContainText('lecture.pdf')
    await expect(page.locator('.user-turn')).not.toContainText('HELLO PDF 42')
    if (route === 'messages')
      expect(parts[0]).toMatchObject({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg' } })
    else expect(parts[1].image_url.url).toMatch(/^data:image\/jpeg;base64,/)
    await expect(page.locator('.user-turn .card.photo')).toHaveCount(1)
  })
}

async function vaultDump(page: Page) {
  return page.evaluate(
    () =>
      new Promise<{ stores: Record<string, number>; plain: string; meta: string[] }>((resolve) => {
        const req = indexedDB.open('dgpt-vault')
        req.onsuccess = async () => {
          const db = req.result
          const stores: Record<string, number> = {}
          let plain = ''
          const meta: string[] = []
          for (const name of ['chats', 'images', 'meta']) {
            const rows: any[] = await new Promise((r) => {
              const g = db.transaction(name).objectStore(name).getAll()
              g.onsuccess = () => r(g.result)
            })
            stores[name] = rows.length
            for (const row of rows) {
              if (name === 'meta') meta.push(typeof row === 'string' ? row : 'key-object')
              else plain += new TextDecoder('latin1').decode(row.data)
            }
          }
          resolve({ stores, plain, meta })
        }
      }),
  )
}
test('history with photos and files is stored encrypted and reopens after restart', async ({ page }) => {
  await page.route('**/__mock/v1/**', async (r) => {
    if (r.request().url().endsWith('/models')) return r.fulfill({ json: { data: [{ id: 'gpt-test' }] } })
    await r.fulfill({ json: { choices: [{ message: { content: '봤어요' } }] } })
  })
  await mockNative(page)
  await start(page)
  await button(page, 'API 연결').click()
  await page.getByRole('checkbox', { name: '이 기기에 키 암호화 저장' }).check()
  await enterKey(page)
  await page.getByRole('dialog').getByRole('button', { name: 'gpt-test' }).click()
  await page.locator('input[data-kind=files]').setInputFiles([
    { name: 'lecture.pdf', mimeType: 'application/pdf', buffer: pdf('SECRET PDF 42') },
    { name: 'photo.png', mimeType: 'image/png', buffer: png },
  ])
  await expect(page.locator('.composer .card')).toHaveCount(2)
  await page.getByLabel('메시지').fill('PLAINTEXT QUESTION')
  await button(page, '보내기').click()
  await expect(page.getByText('봤어요')).toBeVisible()
  await expect.poll(async () => (await vaultDump(page)).stores).toEqual({ chats: 1, images: 1, meta: 1 })
  const dump = await vaultDump(page)
  expect(dump.plain).not.toContain('SECRET PDF')
  expect(dump.plain).not.toContain('PLAINTEXT QUESTION')
  expect(dump.plain).not.toContain('lecture.pdf')
  expect(dump.meta[0]).toMatch(/^W/)
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain('PLAINTEXT')

  await page.reload()
  await button(page, '메뉴 열기').click()
  await page.locator('aside').getByText('자동 제목').click()
  await expect(page.locator('.user-turn .card.photo img')).toHaveCount(1)
  await expect(page.locator('.user-turn .card.doc')).toContainText('lecture.pdf')

  await button(page, '메뉴 열기').click()
  await button(page, '설정').click()
  await button(page, '모든 대화 삭제').click()
  await page.getByRole('dialog').getByRole('button', { name: /삭제/ }).last().click()
  await expect.poll(async () => (await vaultDump(page)).stores).toEqual({ chats: 0, images: 0, meta: 1 })
})
test('chats saved by older versions move into the encrypted store', async ({ page }) => {
  await page.addInitScript(() => {
    if (sessionStorage.getItem('seeded')) return
    sessionStorage.setItem('seeded', '1')
    localStorage.setItem(
      'dgpt-chats',
      JSON.stringify([
        {
          id: 'old',
          title: 'OLD CHAT',
          saved: false,
          demo: false,
          messages: [{ role: 'user', content: 'OLD CHAT' }],
        },
      ]),
    )
  })
  await mockNative(page)
  await start(page)
  await expect.poll(() => page.evaluate(() => localStorage.getItem('dgpt-chats'))).toBeNull()
  expect((await vaultDump(page)).stores.chats).toBe(1)
  await page.reload()
  await button(page, '메뉴 열기').click()
  await expect(page.getByText('OLD CHAT')).toBeVisible()
})

const cited = {
  output: [
    { type: 'web_search_call', status: 'completed' },
    {
      type: 'message',
      content: [
        {
          type: 'output_text',
          text: '공지가 올라왔어요. ([m.daegu.ac.kr](https://m.daegu.ac.kr/main/stu))',
          annotations: [
            { type: 'url_citation', title: '대구대학교', url: 'https://m.daegu.ac.kr/main/stu' },
            { type: 'url_citation', title: '대구대학교', url: 'https://m.daegu.ac.kr/main/stu' },
            { type: 'url_citation', title: '학사일정', url: 'https://www.daegu.ac.kr/schedule' },
          ],
        },
      ],
    },
  ],
}
async function searchSetup(page: Page, probeAnswer: string) {
  const calls: { url: string; body: any }[] = []
  await page.route('**/__mock/v1/**', async (r) => {
    if (r.request().url().endsWith('/models')) return r.fulfill({ json: { data: [{ id: 'gpt-test' }] } })
    const body = r.request().postDataJSON()
    calls.push({ url: r.request().url(), body })
    await r.fulfill({ json: body.tools ? cited : { choices: [{ message: { content: probeAnswer } }] } })
  })
  await mockNative(page)
  await start(page)
  await button(page, 'API 연결').click()
  await enterKey(page)
  await page.getByRole('dialog').getByRole('button', { name: 'gpt-test' }).click()
  return calls
}
test('questions are answered without the costly search tool when no search is needed', async ({ page }) => {
  const calls = await searchSetup(page, '1392년이에요.')
  await page.getByLabel('메시지').fill('조선은 언제 건국됐어?')
  await button(page, '보내기').click()
  await expect(page.getByText('1392년이에요.')).toBeVisible()
  expect(calls).toHaveLength(1)
  expect(calls[0].url).toContain('/v1/chat/completions')
  expect(calls[0].body.tools).toBeUndefined()
  expect(calls[0].body.messages[0].content).toContain('[[SEARCH]]')
  await expect(page.locator('.sources')).toHaveCount(0)
})
test('the model can ask for a web search and the answer shows cited sources', async ({ page }) => {
  const calls = await searchSetup(page, '[[SEARCH]]')
  await page.getByLabel('메시지').fill('이번 주 개봉 영화 하나 알려줘')
  await button(page, '보내기').click()
  await expect(page.getByText('공지가 올라왔어요.')).toBeVisible()
  expect(calls.map((c) => !!c.body.tools)).toEqual([false, true])
  expect(calls[1].body.tools).toEqual([
    {
      type: 'web_search',
    },
  ])
  await expect(page.getByText('[[SEARCH]]')).toHaveCount(0)
  const links = page.locator('.sources a')
  await expect(links).toHaveCount(1)
  await expect(links.first()).toHaveAttribute('href', 'https://www.daegu.ac.kr/schedule')
})
for (const q of ['오늘 대구 날씨 어때?', '반도체 뉴스 검색해줘']) {
  test(`"${q}" searches right away`, async ({ page }) => {
    const calls = await searchSetup(page, '검색 안 함')
    await page.getByLabel('메시지').fill(q)
    await button(page, '보내기').click()
    await expect(page.getByText('공지가 올라왔어요.')).toBeVisible()
    expect(calls).toHaveLength(1)
    expect(calls[0].body.tools).toEqual([
      {
        type: 'web_search',
      },
    ])
  })
}

// Builds a Chat Completions event stream, one piece per event.
const sse = (...pieces: string[]) =>
  pieces.map((p) => 'data: ' + JSON.stringify({ choices: [{ delta: { content: p } }] }) + '\n\n').join('') +
  'data: [DONE]\n\n'
async function connected(page: Page, handle: (body: any, url: string) => any) {
  const calls: any[] = []
  await page.route('**/__mock/v1/**', async (r) => {
    if (r.request().url().endsWith('/models')) return r.fulfill({ json: { data: [{ id: 'gpt-test' }] } })
    const body = r.request().postDataJSON()
    calls.push({ url: r.request().url(), body })
    const res = handle(body, r.request().url())
    if (typeof res === 'string')
      return r.fulfill({ body: res, headers: { 'content-type': 'text/event-stream; charset=utf-8' } })
    await r.fulfill({ json: res })
  })
  await mockNative(page)
  await start(page)
  await button(page, 'API 연결').click()
  await enterKey(page)
  await page.getByRole('dialog').getByRole('button', { name: 'gpt-test' }).click()
  return calls
}
const ask = async (page: Page, text: string) => {
  await page.getByRole('textbox', { name: '메시지' }).fill(text)
  await button(page, '보내기').click()
}

async function optIntoMemory(page: Page, followUps = false) {
  await button(page, '메뉴 열기').click()
  await button(page, '설정').click()
  await button(page, '사용자 맞춤 인텔리전스').click()
  await page.getByRole('switch', { name: /기억/ }).check()
  if (followUps) await page.getByRole('switch', { name: /추천 질문/ }).check()
  await button(page, '뒤로').click()
  await button(page, '뒤로').click()
}
test('answers stream in, hidden blocks become follow-ups and memories', async ({ page }) => {
  const calls = await connected(page, () =>
    sse(
      '저는 ',
      'DGPT예요. ',
      '반가워요!',
      '\n[[NEXT: 학식 메뉴 | 도서관 시간 | 셔틀 시간]]',
      '\n[[MEMORY: 컴퓨터공학과 3학년]]',
    ),
  )
  await optIntoMemory(page, true)
  await ask(page, '나는 컴공 3학년이야')
  // The first piece is on screen before the stream ends.
  await expect(page.locator('article.streaming')).toContainText('저는')
  await expect(page.getByText('저는 DGPT예요. 반가워요!')).toBeVisible()
  await expect(page.getByText('[[')).toHaveCount(0)
  expect(calls[0].body.stream).toBe(true)
  await expect(page.getByRole('status')).toContainText('기억했어요')
  await button(page, '도서관 시간').click()
  await expect.poll(() => calls.length).toBe(2)
  expect(calls[1].body.messages.at(-1).content).toBe('도서관 시간')
  // The remembered fact goes into the next system prompt.
  expect(calls[1].body.messages[0].content).toContain('컴퓨터공학과 3학년')
  await expect(page.locator('aside')).toContainText('자동 제목')
})

test('stopping keeps the part of the answer that arrived', async ({ page }) => {
  await connected(page, () => sse(...Array.from({ length: 60 }, (_, i) => '조각' + i + ' ')))
  await ask(page, '긴 답변')
  await expect(page.locator('article.streaming')).toContainText('조각3')
  await button(page, '응답 중지').click()
  await expect(page.locator('article').last()).toContainText('조각0')
  await expect(page.locator('.error')).toHaveCount(0)
})

test('+ offers camera, photos and files; voice input fills the draft', async ({ page }) => {
  await mockNative(page)
  await start(page)
  await button(page, '첨부').click()
  for (const name of ['카메라', '사진', '파일'])
    await expect(page.getByRole('menuitem', { name })).toBeVisible()
  await expect(page.locator('input[data-kind=camera]')).toHaveAttribute('capture', 'environment')
  await expect(page.locator('input[data-kind=photos]')).toHaveAttribute('accept', 'image/*')
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('menuitem', { name: '사진' }).click()
  expect((await chooser).isMultiple()).toBe(true)
  await expect(page.getByRole('menuitem', { name: '카메라' })).toHaveCount(0)
  await button(page, '음성 입력').click()
  await expect(page.getByRole('textbox', { name: '메시지' })).toHaveValue('음성으로 한 질문')
})

test('a sent question can be edited and asked again', async ({ page }) => {
  let n = 0
  const calls = await connected(page, () => ({ choices: [{ message: { content: '답변 ' + ++n } }] }))
  await ask(page, '첫 질문')
  await expect(page.getByText('답변 1')).toBeVisible()
  await ask(page, '둘째 질문')
  await expect(page.getByText('답변 2')).toBeVisible()
  await page.getByRole('button', { name: '질문 수정' }).first().click()
  await expect(page.getByText('메시지 수정 중')).toBeVisible()
  await expect(page.getByRole('textbox', { name: '메시지' })).toHaveValue('첫 질문')
  await ask(page, '고친 질문')
  await expect(page.getByText('답변 3')).toBeVisible()
  await expect(page.getByText('둘째 질문')).toHaveCount(0)
  const last = calls.at(-1).body.messages.filter((m: any) => m.role !== 'system')
  expect(last).toEqual([{ role: 'user', content: '고친 질문' }])
})

test('custom instructions, memory switch and theme are in settings', async ({ page }) => {
  const calls = await connected(page, () => ({ choices: [{ message: { content: '네' } }] }))
  await button(page, '메뉴 열기').click()
  await button(page, '설정').click()
  await button(page, '사용자 맞춤 인텔리전스').click()
  await page.getByLabel('맞춤 지침').fill('항상 반말로 답해 줘')
  await button(page, '지침 저장').click()
  await expect(page.getByRole('switch', { name: /기억/ })).not.toBeChecked()
  await expect(page.getByRole('switch', { name: /추천 질문/ })).not.toBeChecked()
  // Settings are full pages: back goes to settings, then to the chat.
  await button(page, '뒤로').click()
  await expect(page.getByRole('region', { name: '설정' })).toBeVisible()
  await button(page, '뒤로').click()
  await expect(page.getByRole('region')).toHaveCount(0)
  await ask(page, '안녕')
  await expect(page.getByText('네', { exact: true })).toBeVisible()
  const system = calls[0].body.messages[0].content
  expect(system).toContain('항상 반말로 답해 줘')
  expect(system).not.toContain('[[MEMORY')
  expect(system).not.toContain('[[NEXT')
  // Saved encrypted, so it is still there after a restart.
  expect((await vaultDump(page)).plain).not.toContain('반말')
  await page.reload()
  await button(page, '메뉴 열기').click()
  await button(page, '설정').click()
  // 화면 shows its value; tapping it opens a small menu.
  await expect(button(page, '화면 시스템')).toBeVisible()
  await button(page, '화면 시스템').click()
  const themes = page.getByRole('menu', { name: '화면 테마' })
  await expect(themes.getByRole('menuitemradio')).toHaveText(['시스템', '라이트', '다크'])
  await expect(themes.getByRole('menuitemradio', { name: '시스템' })).toHaveAttribute('aria-checked', 'true')
  await themes.getByRole('menuitemradio', { name: '다크' }).click()
  await expect(themes).toBeHidden()
  await expect(button(page, '화면 다크')).toBeVisible()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  expect(await page.evaluate(() => (window as any).nativeDark)).toBe(true)
  const bg = await page.evaluate(() => getComputedStyle(document.querySelector('aside')!).backgroundColor)
  expect(bg).not.toBe('rgb(246, 248, 252)')
  await button(page, '사용자 맞춤 인텔리전스').click()
  await expect(page.getByLabel('맞춤 지침')).toHaveValue('항상 반말로 답해 줘')
})

test('web answers drop inline links but keep the source list; chats can be read aloud and shared', async ({
  page,
}) => {
  await connected(page, (body) =>
    body.tools ? cited : { choices: [{ message: { content: '[[SEARCH]]' } }] },
  )
  await ask(page, '대구대 학사일정')
  await expect(page.getByText('공지가 올라왔어요.')).toBeVisible()
  await expect(page.locator('article').last()).not.toContainText('m.daegu.ac.kr](')
  await expect(page.locator('article').last().locator('.markdown a, p a')).toHaveCount(0)
  await expect(page.locator('.sources a')).toHaveCount(1)
  await button(page, '소리 내어 읽기').click()
  expect(await page.evaluate(() => (window as any).spoken)).toBe('공지가 올라왔어요.')
  await button(page, '메뉴 열기').click()
  await page.locator('aside .recent-row button').first().click({ button: 'right' })
  await page.getByRole('menuitem', { name: '대화 내보내기' }).click()
  const shared = await page.evaluate(() => (window as any).shared)
  expect(shared).toContain('## 나\n대구대 학사일정')
  expect(shared).toContain('1. 학사일정 https://www.daegu.ac.kr/schedule')
  expect(shared).not.toContain('/main/stu')
})

test('holding a chat in the list opens its menu there, with the list still open', async ({ page }) => {
  await connected(page, () => sse('답변이에요.'))
  await ask(page, '첫 질문')
  await expect(page.locator('article')).toContainText('답변이에요.')
  await button(page, '메뉴 열기').click()
  const row = page.locator('aside .recent-row button').first()
  await expect(row).toContainText('첫 질문')
  await page.waitForTimeout(400) // the menu slides in
  // A tap still opens the chat; there is no ⋯ button any more.
  await expect(page.locator('aside .recent-row button')).toHaveCount(1)
  // Hold for half a second.
  const box = (await row.boundingBox())!
  await page.mouse.move(box.x + 40, box.y + box.height / 2)
  await page.mouse.down()
  await page.waitForTimeout(650)
  await page.mouse.up()
  const menu = page.getByRole('menu', { name: '대화 관리' })
  await expect(menu).toBeVisible()
  await expect(page.locator('aside')).toBeInViewport()
  await expect(menu.getByRole('menuitem')).toHaveText([
    '제목 변경',
    '북마크 추가',
    '대화 내보내기',
    '대화 삭제',
  ])
  // The menu opens just under the chat it belongs to.
  const m = (await menu.boundingBox())!
  expect(m.y).toBeGreaterThan(box.y + box.height - 2)
  expect(m.y).toBeLessThan(box.y + box.height + 20)
  // Rename keeps the list open.
  await menu.getByRole('menuitem', { name: '제목 변경' }).click()
  await page.getByRole('textbox', { name: '대화 제목' }).fill('새 이름')
  await page.getByRole('dialog').getByRole('button', { name: '제목 변경' }).click()
  await expect(row).toContainText('새 이름')
  await expect(page.locator('aside')).toBeInViewport()
  // Bookmark, then back closes the menu, then delete asks first.
  await row.click({ button: 'right' })
  await page.getByRole('menuitem', { name: '북마크 추가' }).click()
  await row.click({ button: 'right' })
  await expect(page.getByRole('menuitem', { name: '북마크 해제' })).toBeVisible()
  await page.evaluate(() => (window as any).dgptBack())
  await expect(menu).toBeHidden()
  await expect(page.locator('aside')).toBeInViewport()
  await row.click({ button: 'right' })
  await page.getByRole('menuitem', { name: '대화 삭제' }).click()
  await page.getByRole('dialog').getByRole('button', { name: '삭제', exact: true }).click()
  await expect(page.locator('aside .recent-row')).toHaveCount(0)
})

test('school questions search only daegu.ac.kr and offer school shortcuts', async ({ page }) => {
  const calls = await connected(page, (body) =>
    body.tools
      ? {
          output: [
            {
              type: 'message',
              content: [
                {
                  type: 'output_text',
                  text: '겨울 계절수업은 12월 16일에 시작해요.\n[[DU: schedule | sugang | 없는것]]',
                  annotations: [
                    { type: 'url_citation', title: '학사일정', url: 'https://www.daegu.ac.kr/schedule' },
                  ],
                },
              ],
            },
          ],
        }
      : sse('일반 답변'),
  )
  await ask(page, '대구대 겨울 계절수업 언제 시작해?')
  await expect(page.getByText('12월 16일에 시작해요')).toBeVisible()
  // Straight to search (no probe), limited to the school's sites.
  expect(calls).toHaveLength(1)
  expect(calls[0].body.tools).toEqual([
    {
      type: 'web_search',
      filters: { allowed_domains: ['daegu.ac.kr'] },
    },
  ])
  const links = page.locator('.campus-links a')
  await expect(links).toHaveText(['학사일정', '수강신청'])
  await expect(links.first()).toHaveAttribute(
    'href',
    'https://www.daegu.ac.kr/schedule/detail?schedule_info_seq=1',
  )
  await expect(page.locator('article')).not.toContainText('[[DU')
})

test('the answer style is set in 사용자 맞춤 인텔리전스 and sent with every question', async ({ page }) => {
  const calls = await connected(page, () => sse('네'))
  await expect(page.locator('.composer .style')).toHaveText('보통')
  await expect(page.locator('.composer .style .lucide-lightbulb')).toBeVisible()
  await button(page, '메뉴 열기').click()
  await button(page, '설정').click()
  await button(page, '사용자 맞춤 인텔리전스').click()
  const styles = page.getByRole('radiogroup', { name: '답변 스타일' })
  await expect(styles.getByRole('radio', { name: /기본/ })).toHaveAttribute('aria-checked', 'true')
  await styles.getByRole('radio', { name: /간결하게/ }).click()
  await expect(styles.getByRole('radio', { name: /간결하게/ })).toHaveAttribute('aria-checked', 'true')
  await button(page, '뒤로').click()
  await button(page, '뒤로').click()
  await ask(page, '안녕')
  await expect(page.getByText('네', { exact: true })).toBeVisible()
  const system = calls.at(-1)!.body.messages[0].content
  expect(system).toContain('핵심만')
  // Kept after a restart.
  await page.reload()
  await button(page, '메뉴 열기').click()
  await button(page, '설정').click()
  await button(page, '사용자 맞춤 인텔리전스').click()
  await expect(
    page.getByRole('radiogroup', { name: '답변 스타일' }).getByRole('radio', { name: /간결하게/ }),
  ).toHaveAttribute('aria-checked', 'true')
})

test('text and files shared from another app start a message', async ({ page }) => {
  await page.addInitScript(() => {
    if (sessionStorage.getItem('sharedOnce')) return
    sessionStorage.setItem('sharedOnce', '1')
    sessionStorage.setItem(
      'mockShared',
      JSON.stringify({
        text: '이 글 요약해 줘',
        files: [{ name: 'memo.txt', type: 'text/plain', data: btoa('memo body') }],
      }),
    )
  })
  await mockNative(page)
  await start(page)
  await expect(page.getByRole('textbox', { name: '메시지' })).toHaveValue('이 글 요약해 줘')
  await expect(page.locator('.composer .card.doc')).toContainText('memo.txt')
})

test('data questions use the code interpreter', async ({ page }) => {
  const calls = await connected(page, () => ({ output_text: '평균은 3이에요.' }))
  await ask(page, '1부터 5까지 평균을 파이썬으로 계산해줘')
  await expect(page.getByText('평균은 3이에요.')).toBeVisible()
  expect(calls[0].url).toContain('/responses')
  expect(calls[0].body.tools).toEqual([{ type: 'code_interpreter', container: { type: 'auto' } }])
})

test('app lock is an option in settings', async ({ page }) => {
  await mockNative(page)
  await start(page)
  await button(page, '메뉴 열기').click()
  await button(page, '설정').click()
  const lock = page.getByRole('switch', { name: /앱 잠금/ })
  await expect(lock).not.toBeChecked()
  await lock.click()
  await expect(page.getByRole('status')).toContainText('앱 잠금을 켰어요')
  await expect(lock).toBeChecked()
  await page.reload()
  await button(page, '메뉴 열기').click()
  await button(page, '설정').click()
  await expect(page.getByRole('switch', { name: /앱 잠금/ })).toBeChecked()
})

test('remembered facts have their own page, and toasts swipe away', async ({ page }) => {
  await connected(page, () => sse('알겠어요.', '\n[[MEMORY: 사이버보안전공 2학년]]'))
  await optIntoMemory(page)
  await ask(page, '나는 사이버보안전공 2학년이야')
  const toast = page.getByRole('status')
  await expect(toast).toContainText('기억했어요')
  // Swipe the toast sideways to dismiss it.
  const box = (await toast.boundingBox())!
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width / 2 + 150, box.y + box.height / 2, { steps: 6 })
  await page.mouse.up()
  await expect(toast).toHaveCount(0)
  await button(page, '메뉴 열기').click()
  await button(page, '설정').click()
  await button(page, '사용자 맞춤 인텔리전스').click()
  // The list is not on this page, so the toggles below stay in place.
  await expect(page.getByRole('region').getByText('사이버보안전공 2학년')).toHaveCount(0)
  await page.getByRole('button', { name: /저장된 기억/ }).click()
  await expect(page.getByRole('region', { name: '저장된 기억' })).toContainText('사이버보안전공 2학년')
  await page.getByRole('button', { name: '기억 삭제: 사이버보안전공 2학년' }).click()
  await expect(page.getByText('아직 기억한 내용이 없어요.')).toBeVisible()
  await button(page, '뒤로').click()
  await expect(page.getByRole('switch', { name: /추천 질문/ })).toBeVisible()
})

test('the read-aloud voice and speed can be chosen and previewed', async ({ page }) => {
  await mockNative(page)
  await start(page)
  await button(page, '메뉴 열기').click()
  await button(page, '설정').click()
  await button(page, '음성').click()
  const voices = page.getByRole('radiogroup', { name: '목소리' })
  await expect(voices.getByRole('radio')).toHaveCount(3)
  await expect(voices.getByRole('radio').first()).toHaveAttribute('aria-checked', 'true')
  await voices.getByRole('radio', { name: /KOB/ }).click()
  expect(await page.evaluate(() => (window as any).previewed)).toEqual(['ko-kr-x-kob-network', 1])
  // Typing a speed moves the slider there; out-of-range values are clamped to 3x.
  const box = page.getByRole('spinbutton', { name: '배속 직접 입력' })
  const slider = page.getByRole('slider', { name: '읽기 속도' })
  await box.fill('2.5')
  await box.press('Enter')
  await expect(slider).toHaveValue('2.5')
  expect(await page.evaluate(() => (window as any).voice)).toEqual(['ko-kr-x-kob-network', 2.5])
  await box.fill('7')
  await box.press('Enter')
  await expect(slider).toHaveValue('3')
  await expect(box).toHaveValue('3')
  // Dragging the slider updates the box and saves on release.
  const s = (await slider.boundingBox())!
  await page.mouse.click(s.x + s.width * 0.2, s.y + s.height / 2)
  await expect(box).not.toHaveValue('3')
  expect((await page.evaluate(() => (window as any).voice))[1]).toBeLessThan(1.5)
  await expect(voices.getByRole('radio', { name: /KOB/ })).toHaveAttribute('aria-checked', 'true')
})

test('my usage lists only the models used, with a link to the school site for credits', async ({ page }) => {
  await connected(page, () =>
    sse('답이에요.').replace(
      'data: [DONE]',
      'data: ' +
        JSON.stringify({ choices: [], usage: { prompt_tokens: 1200, completion_tokens: 34000 } }) +
        '\n\ndata: [DONE]',
    ),
  )
  await ask(page, '안녕')
  await expect(page.getByText('답이에요.')).toBeVisible()
  await button(page, '메뉴 열기').click()
  await button(page, '설정').click()
  await button(page, '내 사용량').click()
  const view = page.getByRole('region', { name: '내 사용량' })
  // The answer plus the title request (mocked without usage) were made with gpt-test only.
  await expect(view.locator('.usage-row')).toHaveCount(1)
  await expect(view.locator('.usage-row')).toContainText('gpt-test')
  await expect(view.locator('.usage-row')).toContainText('3.5만 토큰')
  await expect(view.locator('.usage-row')).toContainText('입력 1,200 · 출력 3.4만 · 요청 1회')
  await expect(view.getByRole('link', { name: '대구대 D-GPT' })).toHaveAttribute(
    'href',
    'https://gpt.daegu.ac.kr/user/gpt-main',
  )
  await view.getByRole('radio', { name: '전체' }).click()
  await expect(view.locator('.usage-row')).toHaveCount(1)
  await button(page, '사용량 기록 초기화').click()
  await expect(view.getByText('사용한 기록이 없어요.')).toBeVisible()
})

test('Word, PowerPoint, Excel and HWPX text is read on the phone and sent', async ({ page }) => {
  const calls = await connected(page, () => ({ choices: [{ message: { content: '읽었어요' } }] }))
  const dir = 'tests/fixtures/'
  await page
    .locator('input[data-kind=files]')
    .setInputFiles(['report.docx', 'slides.pptx', 'grades.xlsx', 'notice.hwpx'].map((f) => dir + f))
  await expect(page.locator('.composer .card.doc')).toHaveCount(4)
  await expect(page.locator('.composer .badge').first()).toHaveText('DOCX')
  await ask(page, '정리해 줘')
  await expect(page.getByText('읽었어요')).toBeVisible()
  const sent = calls.find((c) => !c.body.tools).body.messages.at(-1).content as string
  for (const text of [
    '# 자료구조 과제',
    '스택은 후입선출 구조입니다.',
    '| 큐 | 선입선출 |',
    '[1번 슬라이드]\n발표 제목\n첫 번째 요점\n(발표자 노트) 여기서 천천히 설명',
    '[2번 슬라이드]\n두 번째 슬라이드',
    '[시트: 성적]\n이름,점수\n김철수,95\n"이영희, 학생",88',
    '한글 문서 첫 문단\n표 안의 글',
  ])
    expect(sent).toContain(text)
  // Old binary formats get a clear explanation instead.
  await page
    .locator('input[data-kind=files]')
    .setInputFiles({ name: '옛날.hwp', mimeType: 'application/x-hwp', buffer: Buffer.from('x') })
  await expect(page.getByRole('status')).toContainText('예전 형식')
})

test('an answer can be saved as a PDF report, its table as CSV, or as Markdown', async ({ page }) => {
  await connected(page, () =>
    sse('## 시간표\n\n| 요일 | 과목 |\n| --- | --- |\n| 월 | 자료구조 |\n| 화 | 운영체제, 실습 |\n'),
  )
  await ask(page, '내 시간표 정리해 줘')
  await expect(page.locator('article .md table')).toBeVisible()
  const menu = async (label: string) => {
    await button(page, '파일로 저장').click()
    await page.getByRole('menuitem', { name: label }).click()
  }
  // Android's back button closes the sheet and stays in the chat.
  await button(page, '파일로 저장').click()
  await page.evaluate(() => (window as any).dgptBack())
  await expect(page.getByRole('menu')).toHaveCount(0)
  await expect(page.locator('article .md table')).toBeVisible()
  await menu('PDF')
  const printed = await page.evaluate(() => (window as any).printed)
  expect(printed[0].title).toBe('내 시간표 정리해 줘')
  expect(printed[0].html).toContain('<table>')
  expect(printed[0].html).toContain('자료구조')
  expect(printed[0].html).toContain('@page')
  await menu('표를 CSV로')
  await menu('Markdown')
  const saved: { name: string; mime: string; data: string }[] = await page.evaluate(
    () => (window as any).saved,
  )
  const text = (d: string) => Buffer.from(d, 'base64').toString('utf8')
  expect(saved[0].mime).toBe('text/csv')
  expect(saved[0].name).toMatch(/^내 시간표 정리해 줘-\d{4}-\d\d-\d\d\.csv$/)
  expect(text(saved[0].data)).toBe('\ufeff요일,과목\r\n월,자료구조\r\n화,"운영체제, 실습"\r\n')
  expect(saved[1].mime).toBe('text/markdown')
  expect(text(saved[1].data)).toContain('| 월 | 자료구조 |')
  await expect(page.getByRole('status')).toContainText('저장했어요')
})

const richAnswer = [
  '## 1주차 계획',
  '',
  '과제는 **금요일**까지 내고 *초안*은 `draft.md`에 적어요.',
  '',
  '1. 자료 조사',
  '   - 논문 3편',
  '   - 강의 노트',
  '2. 초안 작성',
  '',
  '> 마감을 꼭 지키세요.',
  '',
  '| 항목 | 점수 | 비고 |',
  '| --- | --- | --- |',
  '| 과제 | 1,200 | 007번 |',
  '| 시험 | 88.5 | 중간 & 기말 <필수> |',
  '',
  '```python',
  'print("안녕")',
  '```',
  '',
  '### 준비물',
  '',
  ...Array.from({ length: 14 }, (_, i) => `- 준비물 ${i + 1}: 노트북과 충전기, 필기구를 챙겨 오세요.`),
].join('\n')

test('answer export offers Word, Excel and text but omits PowerPoint', async ({ page }) => {
  await connected(page, () => sse(richAnswer))
  await ask(page, '과제 계획 세워 줘')
  await expect(page.locator('article .md table')).toBeVisible()
  for (const label of ['Word (DOCX)', '표를 Excel로 (XLSX)', '텍스트 (TXT)']) {
    await button(page, '파일로 저장').click()
    await expect(page.getByRole('menuitem', { name: /PPTX|PowerPoint/ })).toHaveCount(0)
    await page.getByRole('menuitem', { name: label }).click()
  }
  await expect.poll(() => page.evaluate(() => (window as any).saved?.length ?? 0)).toBe(3)
  const saved: { name: string; mime: string; data: string }[] = await page.evaluate(
    () => (window as any).saved,
  )
  expect(saved.map((s) => s.name.split('.').pop())).toEqual(['docx', 'xlsx', 'txt'])
  expect(saved[0].mime).toContain('wordprocessingml')
  for (const s of saved.slice(0, 2))
    expect(Buffer.from(s.data, 'base64').subarray(0, 2).toString()).toBe('PK')
  const text = Buffer.from(saved[2].data, 'base64').toString('utf8')
  expect(text).toContain('1. 자료 조사\r\n  • 논문 3편')
  expect(text).toContain('과제\t1,200\t007번')
  // DOCS_OUT=<dir> writes the files out so they can be opened in Office or a validator.
  if (process.env.DOCS_OUT) {
    const fs = await import('node:fs')
    for (const s of saved)
      fs.writeFileSync(
        `${process.env.DOCS_OUT}/answer.${s.name.split('.').pop()}`,
        Buffer.from(s.data, 'base64'),
      )
  }
})

test('asking for a file gives a file card that opens as a real Word or Excel file', async ({ page }) => {
  const fileAnswer = [
    '보안 점검 절차를 Word 문서로 만들었어요.',
    '',
    '[[FILE: 보안 점검 절차.docx]]',
    '# 보안 점검 절차',
    '',
    '## 1. 계정 점검',
    '',
    '- 미사용 계정 잠금',
    '- 관리자 권한 확인',
    '',
    '| 항목 | 주기 |',
    '| --- | --- |',
    '| 패치 | 매월 |',
    '[[/FILE]]',
    '',
    '열기를 눌러 확인해 보세요.',
  ].join('\n')
  const calls = await connected(page, (body) =>
    /엑셀/.test(JSON.stringify(body.messages.at(-1)))
      ? sse(
          '표를 엑셀로 만들었어요.\n\n[[FILE: 점검 주기.xlsx]]\n| 항목 | 주기 |\n| --- | --- |\n| 패치 | 매월 |\n[[/FILE]]',
        )
      : sse(fileAnswer.slice(0, 60), fileAnswer.slice(60)),
  )
  await ask(page, '보안 점검 절차를 파일로 만들어줘')
  // Only a request for a file adds the file rule to the system prompt.
  expect(calls[0].body.messages[0].content).toContain('[[FILE:')
  const card = page.locator('article .file-card')
  await expect(card).toHaveCount(1)
  await expect(card.locator('.file-info b')).toHaveText('보안 점검 절차')
  await expect(card.locator('.file-info small')).toContainText('Word 문서')
  await expect(page.locator('article')).toContainText('Word 문서로 만들었어요.')
  await expect(page.locator('article')).toContainText('열기를 눌러 확인해 보세요.')
  // The document is not shown twice: its text is inside the closed card.
  await expect(card.locator('.file-body')).toBeHidden()
  await card.locator('.file-main').click()
  await expect(card.locator('.file-body h2')).toHaveText('1. 계정 점검')
  await card.getByRole('button', { name: '열기', exact: true }).click()
  await expect.poll(() => page.evaluate(() => (window as any).opened?.length ?? 0)).toBe(1)
  const opened = await page.evaluate(() => (window as any).opened[0])
  expect(opened.name).toBe('보안 점검 절차.docx')
  expect(opened.mime).toContain('wordprocessingml')
  const docx = Buffer.from(opened.data, 'base64')
  expect(docx.subarray(0, 2).toString()).toBe('PK')
  if (process.env.DOCS_OUT) (await import('node:fs')).writeFileSync(`${process.env.DOCS_OUT}/card.docx`, docx)
  // Copying gives the document text, without the hidden markers.
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
  await button(page, '답변 복사').first().click()
  const copied = await page.evaluate(() => navigator.clipboard.readText())
  expect(copied).toContain('## 1. 계정 점검')
  expect(copied).not.toContain('[[')

  // Excel; with no app to open it, the file is saved instead.
  await page.evaluate(() => ((window as any).canOpen = false))
  await ask(page, '이 표만 엑셀로 줘')
  const xlsx = page.locator('article .file-card.xlsx')
  await expect(xlsx.locator('.file-info small')).toContainText('Excel')
  await xlsx.getByRole('button', { name: '열기', exact: true }).click()
  await expect.poll(() => page.evaluate(() => (window as any).saved?.length ?? 0)).toBe(1)
  const saved = await page.evaluate(() => (window as any).saved[0])
  expect(saved.name).toBe('점검 주기.xlsx')
  expect(saved.mime).toContain('spreadsheetml')
  // The second request has an earlier file in the chat, so the rule stays on.
  expect(calls[1].body.messages[0].content).toContain('[[FILE:')
})

test('the app speaks the chosen language, and the model is told to answer in it', async ({ page }) => {
  const calls = await connected(page, () => sse('好的'))
  await button(page, '메뉴 열기').click()
  await button(page, '설정').click()
  // The row also says "Language", so it can be found from any language.
  const settings = page.getByRole('region', { name: '설정' })
  await expect(settings.getByRole('heading', { name: '환경설정' })).toBeVisible()
  await expect(settings.getByRole('button', { name: /언어 · Language/ })).toContainText('시스템 · 한국어')
  await settings.getByRole('button', { name: /언어 · Language/ }).click()
  const list = page.getByRole('radiogroup', { name: '언어' })
  // Each language is written in itself, with its name in the current language beside it.
  await expect(list.getByRole('radio', { name: /English/ })).toContainText('영어')
  await list.getByRole('radio', { name: /简体中文/ }).click()
  await expect(page.getByRole('heading', { name: '语言', exact: true })).toBeVisible()
  expect(await page.evaluate(() => (window as any).nativeLang)).toBe('zh')
  await button(page, '返回').click()
  await expect(
    page.getByRole('region', { name: '设置' }).getByRole('button', { name: /语言 · Language/ }),
  ).toBeVisible()
  await expect(page.getByRole('region', { name: '设置' })).toContainText('偏好设置')
  await button(page, '返回').click()
  await expect(page.getByPlaceholder('有问题，尽管问 DGPT')).toBeVisible()
  await page.getByRole('textbox', { name: '消息' }).fill('你好')
  await button(page, '发送').click()
  await expect(page.getByText('好的', { exact: true })).toBeVisible()
  const chat = calls.find((c) => c.body.messages?.[0]?.role === 'system')!
  expect(chat.body.messages[0].content).toContain('Reply in Simplified Chinese')
  expect(chat.body.messages[0].content).not.toMatch(/\[\[(NEXT|MEMORY)/)
  // The choice survives a restart.
  await page.reload()
  await expect(page.getByRole('heading', { name: '有什么可以帮你的？' })).toBeVisible()
  // Back to following the phone (Korean in this test).
  await button(page, '打开菜单').click()
  await button(page, '设置').click()
  await page
    .getByRole('region', { name: '设置' })
    .getByRole('button', { name: /简体中文/ })
    .click()
  await page.getByRole('radio', { name: /跟随手机语言/ }).click()
  await expect(page.getByRole('heading', { name: '언어', exact: true })).toBeVisible()
  expect(await page.evaluate(() => (window as any).nativeLang)).toBe('ko')
})

for (const [locale, greeting, placeholder] of [
  ['en-US', 'What can I help with?', 'Ask DGPT anything'],
  ['ja-JP', '何をお手伝いしましょうか？', 'DGPT に何でも聞いてください'],
  ['vi-VN', 'Tôi có thể giúp gì cho bạn?', 'Hỏi DGPT bất cứ điều gì'],
  ['fr-FR', 'What can I help with?', 'Ask DGPT anything'],
])
  test(`a phone set to ${locale} opens in its language (or English)`, async ({ browser }) => {
    const context = await browser.newContext({
      locale,
      viewport: { width: 390, height: 844 },
      isMobile: true,
    })
    const page = await context.newPage()
    await page.goto('/')
    await expect(page.getByRole('heading', { name: greeting })).toBeVisible()
    await expect(page.getByPlaceholder(placeholder)).toBeVisible()
    await context.close()
  })

test('the sample chat and prompt library are translated', async ({ browser }) => {
  const context = await browser.newContext({
    locale: 'ja-JP',
    viewport: { width: 390, height: 844 },
    isMobile: true,
  })
  const page = await context.newPage()
  await page.goto('/')
  await page.getByRole('button', { name: 'API に接続' }).click()
  await page.getByRole('button', { name: 'キーなしでチャットの例を見る' }).click()
  await expect(page.getByText('試験まであと 1 週間です。どう勉強すればいいですか？')).toBeVisible()
  await expect(page.getByText('チャットの例 · あらかじめ用意された回答です。')).toBeVisible()
  await context.close()
})

test('composer thinking menu changes the GPT request and survives restarts', async ({ page }) => {
  const calls = await connected(page, () => sse('결과'))
  await button(page, '보통').click()
  await expect(page.getByRole('menuitemradio', { name: /보통/ })).toHaveAttribute('aria-checked', 'true')
  await page.getByRole('menuitemradio', { name: /깊게/ }).click()
  await ask(page, '수학 문제')
  await expect(page.getByText('결과', { exact: true })).toBeVisible()
  expect(calls[0].body.reasoning_effort).toBe('high')
  await page.reload()
  await button(page, '깊게').click()
  await page.evaluate(() => (window as any).dgptBack())
  await expect(page.locator('.style-options')).toHaveCount(0)
  await button(page, '깊게').click()
  await page.getByRole('menuitemradio', { name: /빠르게/ }).click()
  await button(page, '빠르게').click()
  await page.getByRole('menuitemradio', { name: /보통/ }).click()
  await expect(button(page, '보통')).toBeVisible()
  // Allow the encrypted IndexedDB write to commit before reloading.
  await page.waitForTimeout(150)
  await page.reload()
  await expect(button(page, '보통')).toBeVisible()
})

test('phone action cards require individual taps and dispatch validated Android arguments', async ({
  page,
}) => {
  const output = [
    ['alarm', { time: '07:05', label: '수업' }],
    ['timer', { seconds: '1500', label: '공부' }],
    ['event', { title: '시험', start: '2027-06-01', end: '', place: '본관' }],
    ['map', { query: '대구대학교 중앙도서관' }],
  ].map(([name, args]) => ({
    type: 'function_call',
    name: 'prepare_' + name,
    arguments: JSON.stringify(args),
  }))
  const calls = await connected(
    page,
    () => 'data: ' + JSON.stringify({ type: 'response.completed', response: { output } }) + '\n\n',
  )
  await page.evaluate(() => {
    const w = window as any
    w.launches = []
    for (const name of ['setAlarm', 'setTimer', 'addEvent', 'openMap'])
      w.DGPTNative[name] = (...args: any[]) => {
        w.launches.push([name, ...args])
        return name !== 'openMap'
      }
  })
  await ask(page, '알람이랑 타이머, 시험 일정 추가하고 지도 열어줘')
  await expect(page.locator('.action-card')).toHaveCount(4)
  expect(calls[0].url).toMatch(/responses$/)
  expect(await page.evaluate(() => (window as any).launches)).toEqual([])
  for (const label of ['알람 설정', '타이머 시작', '캘린더에 추가', '지도 열기'])
    await page.locator('.action-card').filter({ hasText: label }).click()
  expect(await page.evaluate(() => (window as any).launches)).toEqual([
    ['setAlarm', 7, 5, '수업'],
    ['setTimer', 1500, '공부'],
    ['addEvent', '시험', Date.parse('2027-06-01'), Date.parse('2027-06-02'), true, '본관'],
    ['openMap', '대구대학교 중앙도서관'],
  ])
  await expect(page.getByRole('status')).toContainText('앱을 찾지')
})

test('phone location is optional and the search only receives an approximate location', async ({ page }) => {
  const calls = await connected(page, () => ({ output_text: '위치 결과' }))
  await page.evaluate(() => {
    const w = window as any
    w.DGPTNative.locate = () =>
      w.dgptLocated(
        JSON.stringify({ label: '수성구', city: 'Suseong-gu', region: 'Daegu', latitude: 10, longitude: 20 }),
      )
  })
  await button(page, '메뉴 열기').click()
  await button(page, '설정').click()
  const place = page.getByRole('button', { name: /검색 위치/ })
  await expect(place).toContainText('사용 안 함')
  await place.click()
  await expect(page.getByRole('menuitemradio')).toHaveCount(2)
  await expect(page.getByRole('menu')).not.toContainText('경산')
  await page.getByRole('menuitemradio', { name: /내 위치/ }).click()
  await expect(place).toContainText('수성구')
  await button(page, '뒤로').click()
  await ask(page, '근처 날씨')
  await expect(page.getByText('위치 결과', { exact: true })).toBeVisible()
  const location = calls[0].body.tools[0].user_location
  expect(location.city).toBe('Suseong-gu')
  expect(JSON.stringify(calls[0])).not.toMatch(/latitude|longitude/)
  await button(page, '메뉴 열기').click()
  await button(page, '설정').click()
  await place.click()
  await page.getByRole('menuitemradio', { name: /사용 안 함/ }).click()
  await button(page, '뒤로').click()
  await ask(page, '날씨 다시')
  await expect.poll(() => calls.length).toBe(2)
  expect(calls[1].body.tools[0]).not.toHaveProperty('user_location')
})

const openMcp = async (page: Page) => {
  await button(page, '메뉴 열기').click()
  await button(page, '설정').click()
  await page
    .getByRole('region', { name: '설정' })
    .getByRole('button', { name: /^MCP/ })
    .click()
}
test('manual MCP test reads tools without enabling a server or sending a chat', async ({ page }) => {
  const calls = await connected(page, () => ({ output_text: '문서 결과' }))
  await openMcp(page)
  await expect(page.locator('.settings.mcp h3')).toHaveText(['서버 직접 추가'])
  await page.getByLabel('서버 주소').fill('https://mcp.deepwiki.com/mcp')
  await page.getByLabel('이름 (선택)').fill('DeepWiki')
  await button(page, '서버 추가').click()
  const toggle = page.getByRole('switch', { name: /DeepWiki/ })
  await expect(toggle).not.toBeChecked()
  await button(page, '연결 테스트').click()
  await expect(page.getByRole('status')).toHaveText('연결됨 · 사용 가능한 도구 1 / 2')
  expect(calls).toHaveLength(0)
  expect(await page.evaluate(() => (window as any).lookupArgs)).toEqual(['https://mcp.deepwiki.com/mcp'])
  await expect(toggle).not.toBeChecked()
  await toggle.check()
  await button(page, '뒤로').click()
  await button(page, '뒤로').click()
  await expect(page.locator('.composer')).not.toContainText('MCP')
  await expect(page.getByRole('button', { name: /^MCP/ })).toHaveCount(0)
  await ask(page, 'GitHub 프로젝트 설명해줘')
  await expect(page.getByText('문서 결과', { exact: true })).toBeVisible()
  expect(calls[0].body.tools.map((t: any) => t.server_label)).toEqual(['DeepWiki'])
  await openMcp(page)
  await toggle.uncheck()
  await button(page, '뒤로').click()
  await expect(page.getByRole('button', { name: /^MCP/ })).toContainText('꺼짐')
})
test('manual URL is validated, stored separately and can be removed', async ({ page }) => {
  await connected(page, () => ({ output_text: '응답' }))
  await openMcp(page)
  const url = page.getByLabel('서버 주소')
  await url.fill('http://example.com/mcp')
  await button(page, '서버 추가').click()
  await expect(page.getByRole('alert')).toContainText('HTTPS')
  await url.fill('https://example.com/mcp')
  await button(page, '서버 추가').click()
  const toggle = page.getByRole('switch', { name: /example.com/ })
  await expect(toggle).not.toBeChecked()
  await page.evaluate(() => {
    const w = window as any
    w.DGPTNative.testMcp = (id: string) => w.dgptResult(id, 401, '')
  })
  await button(page, '연결 테스트').click()
  await expect(page.getByRole('status')).toContainText('인증이 필요한')
  await expect(toggle).not.toBeChecked()
  await toggle.check()
  await url.fill('https://example.com/mcp')
  await button(page, '서버 추가').click()
  await expect(page.getByRole('alert')).toContainText('이미')
  await expect(toggle).toBeChecked()
  await page.reload()
  await openMcp(page)
  await expect(toggle).toBeChecked()
  await button(page, 'example.com 삭제').click()
  await expect(toggle).toHaveCount(0)
  await expect(page.getByRole('switch')).toHaveCount(0)
})

test('long touch release on Android keeps chat options until another tap', async ({ page }) => {
  await connected(page, () => sse('대화 답변'))
  await ask(page, '첫 대화')
  await expect(page.locator('article')).toContainText('대화 답변')
  await button(page, '메뉴 열기').tap()
  const row = page.locator('aside .recent-row button').first()
  await expect(row).toBeInViewport()
  await page.waitForTimeout(400)
  const r = (await row.boundingBox())!
  const session = await page.context().newCDPSession(page)
  await session.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{ x: r.x + 40, y: r.y + r.height / 2 }],
  })
  const menu = page.getByRole('menu', { name: '대화 관리' })
  await expect(menu).toBeVisible()
  await page.waitForTimeout(350)
  await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await page.waitForTimeout(300)
  await expect(menu).toBeVisible({ timeout: 1000 })
  // Some WebViews target the new overlay with the long-click context menu and click.
  const shade = page.locator('.row-menu-backdrop')
  await shade.dispatchEvent('contextmenu')
  await shade.dispatchEvent('click', { detail: 1 })
  await page.setViewportSize({ width: 390, height: 760 })
  await expect(menu).toBeVisible({ timeout: 1000 })
  await menu.getByRole('menuitem', { name: '북마크 추가' }).tap()
  await expect(menu).toBeHidden()
  await row.click({ button: 'right' })
  await expect(menu).toBeVisible()
  await shade.tap({ position: { x: 1, y: 1 } })
  await expect(menu).toBeHidden()
  await row.tap()
  await expect(page.locator('article')).toBeVisible()
})

test('equations render in answers and code stays literal', async ({ page }) => {
  const equation = '인라인 $x^2$ 또는 \\(a+b\\)\n\n\\[\\frac{a}{b}=\\sqrt{2}\\]\n\n$$y=x^2$$\n\n`$code$`'
  await connected(page, () => sse(equation))
  await ask(page, '공식')
  await expect(page.locator('article .katex')).toHaveCount(4)
  await expect(page.locator('article .katex-display')).toHaveCount(2)
  await expect(page.locator('article code')).toHaveText('$code$')
  await expect(page.locator('article .mfrac')).toHaveCount(1)
  await expect(page.locator('article .katex-error')).toHaveCount(0)
  await page.evaluate(() => document.fonts.ready)
  expect(await page.evaluate(() => document.fonts.check('16px KaTeX_Main'))).toBe(true)
  await button(page, '파일로 저장').click()
  await page.getByRole('menuitem', { name: /PDF/ }).click()
  const html = await page.evaluate(() => (window as any).printed[0].html)
  expect(html).toContain('<math')
  expect(html).not.toContain('katex-html')
})
test('branch keeps only the selected prefix and retains its photo after deleting the original', async ({
  page,
}) => {
  const calls = await connected(page, () => sse('대답'))
  await page
    .locator('input[data-kind=files]')
    .setInputFiles({ name: 'branch.png', mimeType: 'image/png', buffer: png })
  await expect(page.locator('.composer .card')).toHaveCount(1)
  await ask(page, '첫 번째')
  await expect(page.locator('article')).toHaveCount(1)
  await ask(page, '원본 두 번째')
  await expect(page.locator('article')).toHaveCount(2)
  await button(page, '여기서 대화 분기').first().click()
  await expect(page.locator('article')).toHaveCount(1)
  await ask(page, '다른 질문')
  await expect(page.locator('article')).toHaveCount(2)
  expect(JSON.stringify(calls.at(-1))).not.toContain('원본 두 번째')
  expect(JSON.stringify(calls.at(-1))).toContain('첫 번째')
  await button(page, '메뉴 열기').click()
  const rows = page.locator('aside .recent-row button')
  await expect(rows).toHaveCount(2)
  await expect(rows.first()).toContainText('분기')
  await rows.last().click()
  await expect(page.getByText('원본 두 번째', { exact: true })).toBeVisible()
  await button(page, '메뉴 열기').click()
  await rows.last().click({ button: 'right' })
  await page.getByRole('menuitem', { name: '대화 삭제' }).click()
  await page.getByRole('dialog').getByRole('button', { name: '삭제', exact: true }).click()
  await expect.poll(async () => (await vaultDump(page)).stores.chats).toBe(1)
  await page.reload()
  await button(page, '메뉴 열기').click()
  await rows.first().click()
  await expect(page.locator('.user-turn img')).toHaveAttribute('src', /^data:image\/jpeg;base64,.{30}/)
  await expect(page.getByText('다른 질문', { exact: true })).toBeVisible()
})

test('code blocks show language and copy cleanly without leaking into exports', async ({ page }) => {
  const answer = '인라인 `x = 1`\n\n> 참고 사항\n\n```python\nprint("hello")\n```'
  await connected(page, () => sse(answer))
  await ask(page, '파이썬 예제')
  const block = page.locator('article .code-block')
  await expect(block.locator('.code-head > span')).toHaveText('python')
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
  await block.getByRole('button', { name: '코드 복사' }).click()
  await expect(block.getByRole('button', { name: '복사됨' })).toBeVisible()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('print("hello")')
  // Exporting to TXT or PDF must not include the copy header chrome.
  await button(page, '파일로 저장').click()
  await page.getByRole('menuitem', { name: '텍스트 (TXT)' }).click()
  await button(page, '파일로 저장').click()
  await page.getByRole('menuitem', { name: 'PDF' }).click()
  await expect.poll(() => page.evaluate(() => (window as any).saved?.length ?? 0)).toBe(1)
  const txt = Buffer.from(await page.evaluate(() => (window as any).saved[0].data), 'base64').toString('utf8')
  expect(txt).toContain('print("hello")')
  expect(txt).not.toContain('코드 복사')
  expect(txt).not.toContain('복사됨')
  const pdfHtml = await page.evaluate(() => (window as any).printed[0].html)
  expect(pdfHtml).toContain('print("hello")')
  expect(pdfHtml).not.toContain('code-head')
})

test('attached photos open in a zoomable lightbox that closes on back', async ({ page }) => {
  await connected(page, () => sse('사진 확인했어요.'))
  await page
    .locator('input[data-kind=files]')
    .setInputFiles({ name: 'slide.png', mimeType: 'image/png', buffer: png })
  await ask(page, '이 슬라이드 봐줘')
  await expect(page.getByText('사진 확인했어요.')).toBeVisible()
  await page.locator('.user-turn .photo-btn').click()
  const lightbox = page.getByRole('dialog', { name: 'slide.png' })
  await expect(lightbox).toBeVisible()
  await lightbox.getByRole('button', { name: '확대/축소' }).click()
  await expect(lightbox.locator('.lightbox-stage.zoomed')).toBeVisible()
  await page.evaluate(() => (window as any).dgptBack())
  await expect(lightbox).toHaveCount(0)
  await expect(page.getByText('사진 확인했어요.')).toBeVisible()
})

test('scroll-to-bottom button appears when scrolled up in a long chat', async ({ page }) => {
  const longText = Array.from({ length: 45 }, (_, i) => `문단 ${i + 1}: 긴 답변 내용입니다.`).join('\n\n')
  await connected(page, () => sse(longText))
  await ask(page, '길게 설명해 줘')
  await expect(page.getByText('문단 45: 긴 답변 내용입니다.')).toBeVisible()
  await page.locator('.transcript').evaluate((el) => {
    el.scrollTop = 0
    el.dispatchEvent(new Event('scroll'))
  })
  const jump = button(page, '맨 아래로 이동')
  await expect(jump).toBeVisible()
  await jump.click()
  await expect(jump).toHaveCount(0)
})

test('favorite models pin to top and persist across reloads', async ({ page }) => {
  await connected(page, () => sse('안녕'))
  await button(page, 'gpt-test').click()
  const dialog = page.getByRole('dialog')
  const claudeRow = dialog.locator('.model-row', { hasText: 'claude-sonnet-5-5' })
  await claudeRow.getByRole('button', { name: '즐겨찾기 추가' }).click()
  const favSection = dialog.locator('.model-list section').first()
  await expect(favSection.locator('h3')).toHaveText('즐겨찾기')
  await expect(favSection).toContainText('claude-sonnet-5-5')
  // Search clear button works.
  await dialog.getByPlaceholder('모델 검색').fill('claude')
  await dialog.getByRole('button', { name: '검색어 지우기' }).click()
  await expect(dialog.getByPlaceholder('모델 검색')).toHaveValue('')
  await button(page, '닫기').click()
  await page.reload()
  await button(page, 'API 연결').click()
  await enterKey(page)
  const reloadedFav = page.getByRole('dialog').locator('.model-list section').first()
  await expect(reloadedFav.locator('h3')).toHaveText('즐겨찾기')
  await expect(reloadedFav).toContainText('claude-sonnet-5-5')
})

test('sidebar groups by date, search highlights snippets, and text size scales chat font', async ({
  page,
}) => {
  await connected(page, () => sse('양자역학의 핵심은 파동함수입니다.'))
  await ask(page, '물리 질문')
  await expect(page.getByText('양자역학의 핵심은 파동함수입니다.')).toBeVisible()
  // Sidebar shows date group header.
  await button(page, '메뉴 열기').click()
  await expect(page.locator('aside .recent h3').first()).toHaveText('오늘')
  // Search highlights matching message snippet.
  await button(page, '대화 검색').click()
  await page.getByPlaceholder('제목 또는 대화 내용 검색').fill('양자역학')
  await expect(page.locator('.chat-hit mark')).toHaveText('양자역학')
  await button(page, '닫기').click()
  // Text size setting scales conversation font size and persists.
  const before = await page.locator('article').evaluate((el) => parseFloat(getComputedStyle(el).fontSize))
  await button(page, '메뉴 열기').click()
  await button(page, '설정').click()
  await button(page, '글자 크기 기본').click()
  await page.getByRole('menuitemradio', { name: '크게' }).click()
  await expect(button(page, '글자 크기 크게')).toBeVisible()
  await button(page, '뒤로').click()
  const after = await page.locator('article').evaluate((el) => parseFloat(getComputedStyle(el).fontSize))
  expect(after).toBeGreaterThan(before)
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-text-size', 'large')
})

test('only chat messages and inputs are selectable; UI chrome and chat list block drag selection', async ({
  page,
}) => {
  await connected(page, () => sse('복사 가능한 답변\n\n```js\nconst a = 1\n```'))
  await ask(page, '복사 가능한 질문')
  await expect(page.getByText('복사 가능한 답변')).toBeVisible()
  await button(page, '메뉴 열기').click()
  const row = page.locator('aside .recent-row button').first()
  await expect(row).toBeVisible()
  const checks = await page.evaluate(() => {
    const sel = (q: string) => getComputedStyle(document.querySelector(q)!).userSelect
    const prevented = (q: string) => {
      const el = document.querySelector(q)!
      return !el.dispatchEvent(new Event('selectstart', { bubbles: true, cancelable: true }))
    }
    return {
      body: sel('body'),
      aside: sel('aside'),
      dateHead: sel('aside .recent h3'),
      rowBtn: sel('aside .recent-row button'),
      header: sel('header'),
      byline: sel('.byline'),
      codeHead: sel('.code-head'),
      user: sel('.user'),
      md: sel('article .md'),
      textarea: sel('textarea'),
      preventRow: prevented('aside .recent-row button span'),
      preventDate: prevented('aside .recent h3'),
      preventCodeHead: prevented('.code-head'),
      preventUser: prevented('.user'),
      preventMd: prevented('article .md p'),
      preventInput: prevented('textarea'),
    }
  })
  expect(checks.body).toBe('none')
  expect(checks.aside).toBe('none')
  expect(checks.dateHead).toBe('none')
  expect(checks.rowBtn).toBe('none')
  expect(checks.header).toBe('none')
  expect(checks.byline).toBe('none')
  expect(checks.codeHead).toBe('none')
  expect(checks.user).toBe('text')
  expect(checks.md).toBe('text')
  expect(checks.textarea).toBe('text')
  expect(checks.preventRow).toBe(true)
  expect(checks.preventDate).toBe(true)
  expect(checks.preventCodeHead).toBe(true)
  expect(checks.preventUser).toBe(false)
  expect(checks.preventMd).toBe(false)
  expect(checks.preventInput).toBe(false)
  // Long-pressing a chat list item opens the menu with nothing selected.
  await page.waitForTimeout(350)
  const box = (await row.boundingBox())!
  await page.mouse.move(box.x + 30, box.y + box.height / 2)
  await page.mouse.down()
  await page.waitForTimeout(550)
  await page.mouse.move(box.x + 80, box.y + box.height / 2, { steps: 4 })
  await page.mouse.up()
  await expect(page.getByRole('menu', { name: '대화 관리' })).toBeVisible()
  expect(await page.evaluate(() => window.getSelection()?.toString() ?? '')).toBe('')
})

test('startup update check shows popup for newer GitHub release, remembers dismissal, and supports manual check', async ({
  page,
}) => {
  await mockNative(page)
  await page.addInitScript(() => {
    const w = window as any
    w.updateMode = 'newer'
    w.DGPTNative.checkUpdate = (id: string) => {
      const mode = sessionStorage.getItem('mockUpdateMode') || 'newer'
      if (mode === 'newer')
        setTimeout(
          () =>
            w.dgptResult(
              id,
              200,
              JSON.stringify({
                tag: 'v9.9.0',
                url: 'https://github.com/rlacksdn411/dgpt-app/releases/tag/v9.9.0',
                notes: '- 새 기능 추가\n- 버그 수정',
              }),
            ),
          10,
        )
      else if (mode === 'same')
        setTimeout(() => w.dgptResult(id, 200, JSON.stringify({ tag: 'v2.3.0', url: '', notes: '' })), 10)
      else setTimeout(() => w.dgptResult(id, 0, ''), 10)
    }
  })
  await start(page)
  const modal = page.getByRole('dialog', { name: '새 버전 안내' })
  await expect(modal).toBeVisible({ timeout: 3000 })
  await expect(modal).toContainText('v9.9.0')
  await expect(modal).toContainText('새 기능 추가')
  await expect(modal.getByRole('link', { name: '업데이트 다운로드' })).toHaveAttribute(
    'href',
    'https://github.com/rlacksdn411/dgpt-app/releases/tag/v9.9.0',
  )
  await modal.getByRole('button', { name: '나중에' }).click()
  await expect(modal).toHaveCount(0)
  // Reloading does not nag again for the same dismissed version.
  await page.reload()
  await page.waitForTimeout(1200)
  await expect(page.getByRole('dialog', { name: '새 버전 안내' })).toHaveCount(0)
  // Manual check in Settings opens the popup even if previously dismissed.
  await button(page, '메뉴 열기').click()
  await button(page, '설정').click()
  await page.getByRole('button', { name: /업데이트 확인/ }).click()
  await expect(page.getByRole('dialog', { name: '새 버전 안내' })).toBeVisible()
  await page.getByRole('dialog').getByRole('button', { name: '나중에' }).click()
  // Up-to-date manual check shows toast.
  await page.evaluate(() => sessionStorage.setItem('mockUpdateMode', 'same'))
  await page.getByRole('button', { name: /업데이트 확인/ }).click()
  await expect(page.getByRole('status')).toContainText('최신 버전이에요')
})

test('corrupted vault entry, malformed source URL, broken voice payload, and broken office file fail gracefully', async ({
  page,
}) => {
  await connected(page, () => sse('정상 답변'))
  await ask(page, '정상 질문')
  await expect(page.getByText('정상 답변')).toBeVisible()
  // Inject a corrupted chat row directly into IndexedDB alongside the valid chat,
  // plus a legacy chat carrying a malformed source URL.
  await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const r = indexedDB.open('dgpt-vault')
      r.onsuccess = () => resolve(r.result)
      r.onerror = () => reject(r.error)
    })
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('chats', 'readwrite')
      tx.objectStore('chats').put(
        { iv: new Uint8Array(12), data: new ArrayBuffer(16), order: 99 },
        'corrupt-id',
      )
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
    })
    localStorage.setItem(
      'dgpt-chats',
      JSON.stringify([
        {
          id: 'bad-src',
          title: '깨진 출처 대화',
          saved: false,
          demo: false,
          messages: [
            { role: 'user', content: '출처 테스트' },
            { role: 'assistant', content: '본문', sources: [{ title: '깨진 링크', url: 'not a valid url' }] },
          ],
        },
      ]),
    )
  })
  await page.reload()
  await button(page, '메뉴 열기').click()
  await expect(page.locator('aside')).toContainText(/정상 질문|자동 제목/)
  await page.locator('aside').getByText('깨진 출처 대화').click()
  await expect(page.locator('.sources a')).toContainText('not a valid url')
  // Malformed voice JSON never crashes the voice settings page.
  await page.evaluate(() => {
    const w = window as any
    w.DGPTNative.loadVoices = () => setTimeout(() => w.dgptVoices('{bad json'), 5)
  })
  await button(page, '메뉴 열기').click()
  await button(page, '설정').click()
  await button(page, '음성').click()
  await expect(page.getByText(/한국어 목소리가 없어요/)).toBeVisible()
  await button(page, '뒤로').click()
  await button(page, '뒤로').click()
  // Corrupted/truncated DOCX shows a clean toast instead of crashing.
  await page.locator('input[data-kind=files]').setInputFiles({
    name: 'broken.docx',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from('PK\x03\x04bad'),
  })
  await expect(page.getByRole('status')).toContainText('읽지 못했어요')
})

test('edge swipe opens and closes the mobile drawer smoothly', async ({ page }) => {
  await connected(page, () => sse('안녕'))
  const swipe = (x1: number, x2: number) =>
    page.evaluate(
      ([sx, ex]) => {
        const mk = (type: string, x: number) => {
          const touch = new Touch({ identifier: 1, target: document.body, clientX: x, clientY: 260 })
          return new TouchEvent(type, {
            bubbles: true,
            touches: type === 'touchstart' ? [touch] : [],
            changedTouches: [touch],
          })
        }
        document.body.dispatchEvent(mk('touchstart', sx))
        document.body.dispatchEvent(mk('touchend', ex))
      },
      [x1, x2],
    )
  await swipe(12, 120)
  await expect(page.locator('.shell.drawer')).toHaveCount(1)
  await swipe(220, 90)
  await expect(page.locator('.shell.drawer')).toHaveCount(0)
})

test('background inference notifies Android on start/finish, supports settings toggle, and deep-links back to chat', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const events: unknown[] = []
    ;(window as any).__bgEvents = events
    let notifyEnabled = true
    const patch = () => {
      const n = (window as any).DGPTNative
      if (!n || n.__bgPatched) return
      n.__bgPatched = true
      n.isNotifyOn = () => notifyEnabled
      n.setNotify = (on: boolean) => {
        events.push(['setNotify', on])
        const deny = sessionStorage.getItem('mockDenyNotify') === '1'
        notifyEnabled = on && !deny
        setTimeout(() => (window as any).dgptNotify?.(!deny, notifyEnabled, false), 5)
      }
      n.maybeAskNotify = () => events.push(['maybeAskNotify'])
      n.setInferring = (active: boolean, title: string) => events.push(['setInferring', active, title])
      n.notifyAnswer = (chatId: string, title: string, preview: string, failed: boolean) =>
        events.push(['notifyAnswer', chatId, title, preview, failed])
    }
    const timer = setInterval(patch, 5)
    window.addEventListener('DOMContentLoaded', () => {
      patch()
      clearInterval(timer)
    })
  })
  await connected(page, () => sse('**핵심 요약**: 백그라운드 추론이 끝났어요.'))
  await ask(page, '긴 추론 질문')
  await expect(page.getByText('백그라운드 추론이 끝났어요.')).toBeVisible()
  await expect
    .poll(() => page.evaluate(() => (window as any).__bgEvents.some((e: any) => e[0] === 'notifyAnswer')))
    .toBe(true)
  const events = await page.evaluate(() => (window as any).__bgEvents as any[])
  expect(events.some((e) => e[0] === 'maybeAskNotify')).toBe(true)
  expect(events.some((e) => e[0] === 'setInferring' && e[1] === true)).toBe(true)
  const done = events.find((e) => e[0] === 'notifyAnswer')
  expect(done).toBeTruthy()
  expect(done[3]).toContain('핵심 요약')
  expect(done[3]).not.toContain('**')
  expect(done[4]).toBe(false)
  const chatId = done[1] as string
  // Switch away to a fresh chat, then simulate tapping the completion notification.
  await button(page, '메뉴 열기').click()
  await page.locator('aside').getByRole('button', { name: '새 대화' }).click()
  await expect(page.getByText('백그라운드 추론이 끝났어요.')).toHaveCount(0)
  await page.evaluate((id) => (window as any).dgptOpenChat?.(id), chatId)
  await expect(page.getByText('백그라운드 추론이 끝났어요.')).toBeVisible()
  // Settings toggle works for turning off, turning on, and denied permission.
  await button(page, '메뉴 열기').click()
  await button(page, '설정').click()
  const sw = page.getByRole('switch', { name: /백그라운드 답변 알림/ })
  await expect(sw).toBeChecked()
  await sw.click()
  await expect(sw).not.toBeChecked()
  await expect(page.getByRole('status')).toContainText('알림을 껐어요')
  await page.evaluate(() => sessionStorage.setItem('mockDenyNotify', '1'))
  await sw.click()
  await expect(sw).not.toBeChecked()
  await expect(page.getByRole('status')).toContainText('알림 권한을 허용해야')
})

async function mockBoard(page: Page, pages: Record<string, string>) {
  await page.evaluate((pages) => {
    const w = window as any
    w.boardRequests = []
    w.DGPTNative.noticePage = (id: string, path: string) => {
      w.boardRequests.push(path)
      const html = pages[path]
      setTimeout(() => w.dgptResult(id, html ? 200 : 503, html ?? ''), 10)
    }
  }, pages)
}

const boardRow = (id: number, day: string, pinned = false) =>
  `<tr class="${pinned ? 'notice_bg' : ''}"><td></td><td>장학</td><td class="list_left">
    <a ${pinned ? 'href="/article/DG159/detail/' + id + '?pageIndex=1"' : 'href="#none" onclick="goDetail(' + id + ');"'}>모집 ${id} ...</a>
    <img class="img_new"></td><td>학교</td><td>${day}</td></tr>`
const boardPage = (rows: string, more = false) =>
  '<table class="board_tbl_list"><thead><tr><th>작성일</th></tr></thead><tbody>' +
  rows +
  '</tbody></table>' +
  (more ? '<div class="board_paging"><a href="?pageIndex=2&">2</a></div>' : '')
const boardDetail = (id: number, day: string, body: string) =>
  `<input id="article_seq" value="${id}"><table class="board_tbl_view">
  <tr><th class="view_title">장학생 모집 ${id}</th><th class="view_title_right">작성일 : ${day}</th></tr>
  <tr><td class="contentArea"><script>window.unwanted = true</script>${body}</td></tr></table>`

test('answers a notice question from official bodies and ties each summary to its original URL', async ({
  page,
}) => {
  const calls = await connected(page, (body) => {
    const data = JSON.parse(body.messages.at(-1).content)
    const summaries = data.question.startsWith('2번')
      ? { '103': '재학생이 신청할 수 있어요.' }
      : {
          '103': '신청은 금요일까지예요.',
          '104': '목요일에 마감해요.',
          '999': '임의 게시물',
          '102': '없는 근거',
        }
    return { choices: [{ message: { content: JSON.stringify(summaries) } }] }
  })
  const day = '2026-12-15'
  const pin = boardRow(103, day, true)
  await mockBoard(page, {
    '/article/DG159/list?pageIndex=1': boardPage(
      boardRow(111, '2023-01-01', true) + pin + boardRow(104, day),
      true,
    ),
    '/article/DG159/list?pageIndex=2': boardPage(
      pin + boardRow(103, day) + boardRow(102, day) + boardRow(101, '2026-12-14'),
    ),
    '/article/DG159/detail/104': boardDetail(104, day, '<p>목요일 마감</p>'),
    '/article/DG159/detail/103': boardDetail(103, day, '재학생<br>금요일 마감'),
    '/article/DG159/detail/102': boardDetail(102, day, '<img src="missing.png">'),
  })
  const question = '2026-12-15 학사공지 신청 마감일만 알려줘'
  await ask(page, question)
  const msg = page.locator('.notice-answer').first()
  await expect(msg).toContainText('3건')
  await expect(msg).toContainText('본문을 읽을 수 없어요')
  await expect(msg).not.toContainText('임의 게시물')
  await expect(msg).not.toContainText('없는 근거')
  await expect(msg).not.toContainText('재학생 금요일 마감')
  await expect(msg.locator('a')).toHaveCount(3)
  await expect(msg.locator('div').filter({ hasText: '신청은 금요일까지예요.' }).locator('a')).toHaveAttribute(
    'href',
    'https://www.daegu.ac.kr/article/DG159/detail/103',
  )
  await expect(msg.locator('div').filter({ hasText: '목요일에 마감해요.' }).locator('a')).toHaveAttribute(
    'href',
    'https://www.daegu.ac.kr/article/DG159/detail/104',
  )
  expect(calls).toHaveLength(1)
  expect(calls[0].body.tools).toBeUndefined()
  const payload = JSON.parse(calls[0].body.messages.at(-1).content)
  expect(payload.question).toEqual(question)
  expect(payload.posts.map((p: any) => p.body)).toEqual(['목요일 마감', '재학생 금요일 마감'])
  await ask(page, '2번은 누가 신청할 수 있어?')
  await expect(page.locator('.notice-answer').last()).toContainText('재학생이 신청할 수 있어요')
  expect(JSON.parse(calls[1].body.messages.at(-1).content).posts.map((p: any) => p.id)).toEqual(['103'])
  expect(await page.evaluate(() => (window as any).boardRequests)).toHaveLength(6)
})

test('a missing notice, an unreadable board and a failed summary are distinct', async ({ page }) => {
  const calls = await connected(page, () => ({
    choices: [{ message: { content: '{"11":"https://www.daegu.ac.kr/"}' } }],
  }))
  await mockBoard(page, {
    '/article/DG159/list?pageIndex=1': boardPage(boardRow(11, '2026-12-15')),
    '/article/DG159/detail/11': boardDetail(11, '2026-12-15', '중요 공지입니다.'),
    '/article/DG163/list?pageIndex=1': '<html>Maintenance</html>',
  })
  await ask(page, '2026-12-16 공지')
  const last = page.locator('.notice-answer').last()
  await expect(last).toContainText('올라온 글이 없어요')
  await ask(page, '채용 공고')
  await expect(last).toContainText('충분히 확인하지 못했어요')
  expect(calls).toHaveLength(0)
  await ask(page, '2026년 12월 15일 공지')
  await expect(last).toContainText('정리하지 못했어요')
  await expect(last.locator('a')).toHaveAttribute('href', 'https://www.daegu.ac.kr/article/DG159/detail/11')
  expect(calls).toHaveLength(1)
})

test('plain answers show four single-line export formats and explicit slide requests still work', async ({
  page,
}) => {
  await connected(page, (body) =>
    sse(
      JSON.stringify(body.messages.at(-1)).includes('PPTX')
        ? '[[FILE: 발표.pptx]]\n# 발표\n\n## 내용\n- 첫 번째 주제\n[[/FILE]]'
        : '간단한 답변이에요.',
    ),
  )
  await ask(page, '좋은 아침')
  await button(page, '파일로 저장').click()
  const sheet = page.getByRole('menu', { name: '파일로 저장' })
  await expect(sheet.getByRole('menuitem')).toHaveText(['PDF', 'Word (DOCX)', '텍스트 (TXT)', 'Markdown'])
  await expect(sheet.locator('small')).toHaveCount(0)
  await page.evaluate(() => (window as any).dgptBack())
  await ask(page, '발표를 PPTX로 만들어줘')
  await page.locator('.file-card').getByRole('button', { name: '열기', exact: true }).click()
  await expect.poll(() => page.evaluate(() => (window as any).opened?.[0]?.name)).toBe('발표.pptx')
})

test('campus academic calendar and meals load live official pages without markup or REF leaks', async ({
  page,
}) => {
  const calls = await connected(page, () => ({
    choices: [{ message: { content: '오늘은 비빔밥이에요. [[REF: 1]]' } }],
  }))
  const day = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10)
  const menu = JSON.stringify([{ menu_date: day, menu_content: '<p>비빔밥</p><br>국' }])
  await mockBoard(page, {
    '/restaurant/list': '<div class="contentArea">웅지관<script>ignorethis()</script></div>',
    ...Object.fromEntries([3, 4, 5].map((n) => ['meal:' + n + ':' + day, menu])),
    '/schedule/detail?schedule_info_seq=1':
      '<div class="contentArea"><h3>2026학년도</h3><table class="tbl_cal"><tr><td>12-20 종강</td></tr></table></div>',
  })
  await ask(page, '오늘 학식 뭐 나와?')
  await expect(page.locator('article .sources a')).toHaveAttribute(
    'href',
    'https://www.daegu.ac.kr/restaurant/list',
  )
  await expect(page.locator('article')).not.toContainText('[[REF')
  expect(JSON.stringify(calls[0])).toContain('비빔밥')
  expect(JSON.stringify(calls[0])).not.toContain('ignorethis')
  await ask(page, '이번 학기 종강 언제야?')
  await expect(page.locator('article').last().locator('.sources a')).toHaveAttribute(
    'href',
    'https://www.daegu.ac.kr/schedule/detail?schedule_info_seq=1',
  )
  expect(JSON.stringify(calls[1])).toContain('종강')
})

test('extracurricular queries use scoped HEART search and return direct program links', async ({ page }) => {
  const program = 'https://heart.daegu.ac.kr/ko/program/view/123'
  const calls = await connected(page, () => ({
    output: [
      {
        type: 'message',
        content: [
          {
            type: 'output_text',
            text: '프로그램을 확인했어요.',
            annotations: [{ type: 'url_citation', title: '프로그램', url: program }],
          },
        ],
      },
    ],
  }))
  await mockBoard(page, {})
  await ask(page, '비교과 활동 추천해줘')
  await expect(page.locator('article .sources a')).toHaveAttribute('href', program)
  expect(calls[0].body.tools).toEqual([
    { type: 'web_search', filters: { allowed_domains: ['heart.daegu.ac.kr'] } },
  ])
})

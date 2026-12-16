import { test } from 'node:test'
import assert from 'node:assert/strict'
import { makeRequest, parseModels, parseAnswer, emptyConnection, validate, family } from '../src/gateway.ts'
const config = { ...emptyConnection, key: 'sample-only' }
const history = [
  { role: 'user', content: '질문' },
  { role: 'assistant', content: '답변', model: 'old' },
  { role: 'user', content: '후속 질문' },
]
test('key-only model discovery and filtering', () => {
  const req = makeRequest(config)
  assert.equal(req.url, 'https://gpt-gw.daegu.ac.kr/v1/models')
  assert.equal(req.value, 'Bearer sample-only')
  assert.equal(req.body, '')
  assert.throws(() => validate({ ...config, key: 'a b' }))
  const data = [
    { id: 'gpt-test' },
    { id: 'claude-test' },
    'gpt-test',
    { id: 'other', type: 'image' },
    null,
    'embedding-x',
  ]
  assert.deepEqual(parseModels(200, JSON.stringify({ data })), ['gpt-test', 'claude-test'])
  assert.throws(() => parseModels(200, '{}'))
  assert.throws(() => parseModels(403, '{}'), /권한/)
  assert.equal(family('sonar-pro'), 'Perplexity')
})
test('three protocols retain history and strip local metadata', async () => {
  for (const [model, path, answer] of [
    ['gemini-test', 'chat/completions', { choices: [{ message: { content: '답' } }] }],
    ['claude-test', 'messages', { content: [{ type: 'text', text: '답' }] }],
    ['o3', 'responses', { output: [{ content: [{ type: 'output_text', text: '답' }] }] }],
  ]) {
    const req = makeRequest({ ...config, model, models: [model] }, history, 1)
    assert.equal(req.url, 'https://gpt-gw.daegu.ac.kr/v1/' + path)
    assert.ok(!req.body.includes(config.key))
    assert.ok(!req.body.includes('old'))
    const body = JSON.parse(req.body)
    assert.equal(body.model, model)
    assert.equal((body.messages || body.input).at(-1).content, '후속 질문')
    assert.equal(parseAnswer(200, JSON.stringify(answer)), '답')
  }
  assert.throws(() => parseAnswer(429, ''), /한도/)
  const web = makeRequest({ ...config, model: 'gpt-5', models: ['gpt-5'] }, history, 0, 'web')
  assert.equal(web.url, 'https://gpt-gw.daegu.ac.kr/v1/responses')
  assert.deepEqual(JSON.parse(web.body).tools, [
    {
      type: 'web_search',
    },
  ])
  const claudeWeb = makeRequest({ ...config, model: 'claude-x', models: ['claude-x'] }, history, 0, 'web')
  assert.ok(!JSON.parse(claudeWeb.body).tools)
  const { wantsSearch } = await import('../src/gateway.ts')
  for (const q of ['이거 검색해 줘', '내일 날씨', '오늘 뉴스']) assert.ok(wantsSearch(q), q)
  for (const q of ['조선은 언제 건국됐어?', '이 문장 번역해 줘', '맛집 찾아줘', '이 코드 버그 찾아줘'])
    assert.ok(!wantsSearch(q), q)
  assert.throws(
    () => parseAnswer(400, '{"error":{"message":"the requested model does not accept image input"}}'),
    /이미지를 받지 않아요/,
  )
  const pic = { name: 'a.jpg', type: 'image/jpeg', data: 'AAAA' }
  const withPic = [{ role: 'user', content: '봐 줘', images: [pic] }]
  const viaResponses = makeRequest({ ...config, model: 'o3', models: ['o3'], protocol: 'responses' }, withPic)
  assert.equal(viaResponses.url, 'https://gpt-gw.daegu.ac.kr/v1/chat/completions')
  const big = { ...pic, data: 'A'.repeat(10 * 1024 * 1024) }
  assert.throws(
    () =>
      makeRequest({ ...config, model: 'o3', models: ['o3'] }, [
        { role: 'user', content: 'x', images: [big] },
      ]),
    /너무 커요/,
  )
  assert.throws(() => parseAnswer(200, '<html>'))
  const { loadLanguage } = await import('../src/i18n.ts')
  await loadLanguage('en')
  try {
    assert.throws(() => parseAnswer(200, '{}'), /Couldn't read the answer/)
  } finally {
    await loadLanguage('ko')
  }
})
test('only selectable models can be used, Claude always goes to Messages', async () => {
  const { withClaude } = await import('../src/gateway.ts')
  const claudes = withClaude([])
  assert.equal(claudes.length, 8)
  for (const model of claudes) {
    assert.throws(() => makeRequest({ ...config, model, models: ['gpt-5.4'] }, history), /선택/)
    for (const protocol of ['auto', 'chat/completions', 'responses']) {
      const req = makeRequest({ ...config, model, models: [model], protocol }, history, 2)
      assert.equal(req.url, 'https://gpt-gw.daegu.ac.kr/v1/messages')
      assert.equal(JSON.parse(req.body).max_tokens, 4096)
    }
  }
  assert.deepEqual(withClaude(['gpt-5']), ['gpt-5', ...claudes])
  assert.deepEqual(withClaude(['gpt-5', 'claude-opus-5']), ['gpt-5', 'claude-opus-5'])
  assert.throws(() => parseAnswer(402, ''), /크레딧/)
  assert.throws(() => parseAnswer(409, ''), /중복/)
})
test('streams, hidden blocks, citations and personal prompts', async () => {
  const { StreamReader, extract, withoutCitations, systemPrompt, wantsCode } =
    await import('../src/gateway.ts')
  const seen = []
  const claude = new StreamReader((t) => seen.push(t))
  claude.push(
    'event: content_block_delta\ndata: {"type":"content_block_delta","delta":{"type":"text_delta","text":"안"}}\n\nevent: content_',
  )
  claude.push(
    'block_delta\ndata: {"type":"content_block_delta","delta":{"type":"text_delta","text":"녕"}}\n\n',
  )
  assert.equal(claude.text, '안녕')
  assert.deepEqual(seen, ['안', '안녕'])
  const responses = new StreamReader()
  responses.push('data: {"type":"response.output_text.delta","delta":"답"}\n\n')
  responses.push(
    'data: ' +
      JSON.stringify({
        type: 'response.completed',
        response: {
          output: [
            { content: [{ annotations: [{ type: 'url_citation', url: 'https://a.kr/x', title: 'A' }] }] },
          ],
        },
      }) +
      '\n',
  )
  responses.end()
  assert.equal(responses.text, '답')
  assert.deepEqual(responses.sources, [{ url: 'https://a.kr/x', title: 'A' }])
  const failed = new StreamReader()
  failed.push('data: {"type":"error","error":{"message":"boom"}}\n')
  assert.equal(failed.failed, 'boom')

  const out = extract('본문\n[[NEXT: 하나 | 둘 | 셋 | 넷]]\n[[MEMORY: 컴공 3학년]]')
  assert.deepEqual(out, {
    content: '본문',
    next: ['하나', '둘', '셋'],
    memory: ['컴공 3학년'],
    links: [],
    actions: [],
  })
  assert.equal(extract('본문 [[NE', true).content, '본문')
  assert.equal(extract('본문 [', true).content, '본문')
  assert.equal(
    withoutCitations(
      '맑아요 ([kma.go.kr](https://www.kma.go.kr/a?utm_source=openai)). 기온은 [기상청](https://kma.go.kr) 기준.',
    ),
    '맑아요. 기온은 기상청 기준.',
  )
  const prompt = systemPrompt('plain', 0, {
    instructions: '반말',
    memoryOn: true,
    memories: ['컴공'],
    followUps: false,
  })
  assert.match(prompt, /반말/)
  assert.match(prompt, /- 컴공/)
  assert.match(prompt, /MEMORY/)
  assert.doesNotMatch(prompt, /NEXT/)
  assert.doesNotMatch(systemPrompt('plain', 0, { memoryOn: false, memories: ['컴공'] }), /컴공/)
  assert.ok(wantsCode('이 데이터 통계 내줘') && !wantsCode('오늘 기분이 어때'))
  const stream = makeRequest({ ...config, model: 'gpt-5', models: ['gpt-5'] }, history, 0, 'code', {
    stream: true,
  })
  assert.equal(stream.url, 'https://gpt-gw.daegu.ac.kr/v1/responses')
  assert.equal(JSON.parse(stream.body).stream, true)
  assert.equal(JSON.parse(stream.body).tools[0].type, 'code_interpreter')
})
test('dark theme keeps accents and flips light surfaces', async () => {
  const { darken } = await import('../dark-theme.ts')
  const lightness = (c) =>
    Number(
      c
        .match(/([\d.]+)%\)?$|([\d.]+)% \//)
        ?.slice(1)
        .find(Boolean),
    )
  assert.ok(lightness(darken('white', 'bg')) < 15)
  assert.ok(lightness(darken('#1c2537', 'fg')) > 80)
  assert.equal(darken('#2767ed', 'bg'), '#2767ed')
  assert.equal(darken('white', 'fg'), 'white')
})
test('token usage is read from all three APIs, streamed or not', async () => {
  const { parseUsage, StreamReader } = await import('../src/gateway.ts')
  assert.deepEqual(parseUsage({ usage: { prompt_tokens: 7, completion_tokens: 42 } }), {
    input: 7,
    output: 42,
  })
  assert.deepEqual(
    parseUsage({ usage: { input_tokens: 9, output_tokens: 5, cache_read_input_tokens: 100 } }),
    { input: 109, output: 5 },
  )
  assert.equal(parseUsage({ usage: null }), null)
  const claude = new StreamReader()
  claude.push('data: {"type":"message_start","message":{"usage":{"input_tokens":24,"output_tokens":1}}}\n')
  claude.push('data: {"type":"message_delta","usage":{"output_tokens":10}}\n')
  assert.deepEqual(claude.usage, { input: 24, output: 10 })
  const chat = new StreamReader()
  chat.push('data: {"choices":[{"delta":{"content":"a"}}],"usage":null}\n')
  chat.push('data: {"choices":[],"usage":{"prompt_tokens":8,"completion_tokens":104}}\n')
  assert.deepEqual(chat.usage, { input: 8, output: 104 })
  const req = makeRequest({ ...config, model: 'gpt-5', models: ['gpt-5'] }, history, 0, 'plain', {
    stream: true,
  })
  assert.deepEqual(JSON.parse(req.body).stream_options, { include_usage: true })
})

test('file blocks split out of an answer, also while still streaming', async () => {
  const { splitFiles, flattenFiles, wantsFile } = await import('../src/gateway.ts')
  const parts = splitFiles('앞 문장\n\n[[FILE: 계획서.hwp]]\n# 제목\n본문\n[[/FILE]]\n\n뒤 문장')
  assert.deepEqual(
    parts.map((p) => p.kind),
    ['text', 'file', 'text'],
  )
  assert.equal(parts[1].name, '계획서.docx')
  assert.equal(parts[1].ext, 'docx')
  assert.equal(parts[1].body, '# 제목\n본문')
  assert.equal(parts[1].done, true)
  assert.equal(splitFiles('[[FILE: a/b.pptx]]\n## 1').at(-1).done, false)
  assert.equal(splitFiles('[[FILE: a/b.pptx]]\n## 1').at(-1).name, 'a b.pptx')
  assert.equal(splitFiles('[[FILE: 메모]]\n내용\n[[/FILE]]')[0].name, '메모.docx')
  assert.equal(flattenFiles('가\n[[FILE: x.md]]\n본문\n[[/FILE]]\n나'), '가\n\n본문\n\n나')
  assert.equal(flattenFiles('[[FILE: x.md]]\n본문\n[[/FILE]]', false), '📄 x.md')
  for (const q of [
    '이거 파일로 줘',
    'PPT로 만들어줘',
    '엑셀로 정리',
    'make it a Word document',
    '做成幻灯片',
    'ワードで',
    'xuất ra tệp',
  ])
    assert.ok(wantsFile(q), q)
  for (const q of ['오늘 점심 추천', '파이썬 리스트 설명해 줘', 'what is a file system'])
    assert.ok(!wantsFile(q), q)
})

test('school questions search daegu.ac.kr only and can point to school services', async () => {
  const { makeRequest, extract } = await import('../src/gateway.ts')
  const { wantsSchool } = await import('../src/campus.ts')
  for (const q of [
    '대구대 계절학기 언제야',
    '휴학 신청 어떻게 해',
    '이번 학기 수강정정 기간',
    '大邱大学的宿舍',
  ])
    assert.ok(wantsSchool(q), q)
  for (const q of ['파이썬 리스트 설명', '오늘 날씨', '대구 맛집 추천']) assert.ok(!wantsSchool(q), q)
  const ask = (q) =>
    JSON.parse(
      makeRequest(
        { ...config, model: 'gpt-5.4-mini', models: ['gpt-5.4-mini'] },
        [{ role: 'user', content: q }],
        0,
        'web',
      ).body,
    )
  const school = ask('대구대 장학금 종류')
  assert.deepEqual(school.tools, [
    {
      type: 'web_search',
      filters: { allowed_domains: ['daegu.ac.kr'] },
    },
  ])
  assert.match(JSON.stringify(school), /\[\[DU: id1/)
  const other = ask('오늘 서울 날씨')
  assert.deepEqual(other.tools, [
    {
      type: 'web_search',
    },
  ])
  assert.doesNotMatch(JSON.stringify(other), /\[\[DU:/)
  const out = extract('장학금은 여러 가지가 있어요.\n[[DU: scholarship | portal | nope | portal]]')
  assert.equal(out.content, '장학금은 여러 가지가 있어요.')
  assert.deepEqual(out.links, ['scholarship', 'portal'])
})

test('thinking depth, search place and MCP servers shape the request', async () => {
  const { makeRequest } = await import('../src/gateway.ts')
  const cfg = { ...config, model: 'gpt-5.4-mini', models: ['gpt-5.4-mini', 'claude-haiku-5-5'] }
  const q = [{ role: 'user', content: '안녕' }]
  const body = (personal, mode = 'plain', c = cfg) =>
    JSON.parse(makeRequest(c, q, 0, mode, { personal }).body)
  // 보통 (or unset) sends nothing; others go as reasoning_effort or reasoning.effort.
  assert.equal(body({}).reasoning_effort, undefined)
  assert.equal(body({ effort: 'medium' }).reasoning_effort, undefined)
  assert.equal(body({ effort: 'high' }).reasoning_effort, 'high')
  assert.deepEqual(body({ effort: 'low' }, 'web').reasoning, { effort: 'low' })
  assert.equal(
    JSON.stringify(body({ effort: 'high' }, 'plain', { ...cfg, model: 'claude-haiku-5-5' })).includes(
      'effort',
    ),
    false,
  )
  // Where search looks.
  assert.equal(body({ place: 'off' }, 'web').tools[0].user_location, undefined)
  assert.equal(
    body({ place: 'phone', phonePlace: { city: '대구 수성구', region: '대구광역시' } }, 'web').tools[0]
      .user_location.city,
    '대구 수성구',
  )
  for (const place of [undefined, 'school', 'phone'])
    assert.equal(body({ place }, 'web').tools[0].user_location, undefined)
  // MCP: only switched-on https servers, through Responses, with a safe label.
  const mcp = [
    { label: 'Deep Wiki!', url: 'https://mcp.deepwiki.com/mcp', on: true },
    { label: 'off', url: 'https://example.com/mcp', on: false },
    { label: 'plain', url: 'http://example.com/mcp', on: true },
  ]
  const withMcp = makeRequest(cfg, q, 0, 'plain', { personal: { mcp } })
  assert.match(withMcp.url, /\/responses$/)
  assert.deepEqual(JSON.parse(withMcp.body).tools, [
    {
      type: 'mcp',
      server_label: 'Deep_Wiki',
      server_url: 'https://mcp.deepwiki.com/mcp',
      allowed_tools: ['read_wiki_structure', 'read_wiki_contents', 'ask_wiki_question'],
      require_approval: 'never',
    },
  ])
  assert.match(makeRequest(cfg, q, 0, 'plain', { personal: {} }).url, /chat\/completions$/)
})

test('phone actions are offered from hidden markers and checked first', async () => {
  const { extract, makeRequest } = await import('../src/gateway.ts')
  const { parseAction, eventTimes, ics, wantsAction } = await import('../src/actions.ts')
  const out = extract(
    '준비했어요.\n[[ALARM: 7:05 | 1교시]]\n[[TIMER: 1500 | 공부]]\n[[EVENT: 기말고사 | 2026-12-16 | 2026-12-18 | 대구대]]\n[[MAP: 대구대학교 중앙도서관]]\n[[ALARM: 25:00 | 잘못]]',
  )
  assert.equal(out.content, '준비했어요.')
  assert.deepEqual(out.actions, [
    { kind: 'alarm', hour: 7, minute: 5, label: '1교시' },
    { kind: 'timer', seconds: 1500, label: '공부' },
    {
      kind: 'event',
      title: '기말고사',
      start: '2026-12-16',
      end: '2026-12-18',
      allDay: true,
      place: '대구대',
    },
    { kind: 'map', query: '대구대학교 중앙도서관' },
  ])
  const meeting = parseAction('EVENT', '면담 | 2026-12-20T14:00 | | 본관')
  assert.equal(meeting.allDay, false)
  assert.equal(eventTimes(meeting).end - eventTimes(meeting).begin, 3600 * 1000)
  const exam = out.actions[2]
  assert.equal(eventTimes(exam).end - eventTimes(exam).begin, 3 * 24 * 3600 * 1000)
  assert.match(ics(exam), /DTSTART;VALUE=DATE:20261216\r\nDTEND;VALUE=DATE:20261219/)
  assert.equal(parseAction('EVENT', '제목 | 내일'), null)
  assert.equal(parseAction('TIMER', '0'), null)
  for (const q of [
    '내일 7시에 깨워줘',
    '25분 타이머',
    '기말고사 일정 캘린더에 넣어줘',
    '도서관 지도 보여줘',
    'set an alarm for 7',
  ])
    assert.ok(wantsAction(q), q)
  assert.ok(!wantsAction('파이썬 리스트 설명해줘'))
  const request = (text, model = 'gpt-5.4-mini') =>
    JSON.parse(makeRequest({ ...config, model, models: [model] }, [{ role: 'user', content: text }]).body)
  const draft = request('내일 7시에 깨워줘')
  assert.match(draft.instructions, /지금은 \d{4}-\d{2}-\d{2}/)
  assert.deepEqual(
    draft.tools.map((t) => t.name),
    ['prepare_alarm', 'prepare_timer', 'prepare_event', 'prepare_map'],
  )
  assert.match(request('내일 7시에 깨워줘', 'claude-haiku-5').system, /\[\[ALARM: HH:MM/)
  assert.equal(request('안녕').tools, undefined)
  assert.equal(parseAction('EVENT', '면담 | 2026-02-30'), null)
  assert.equal(parseAction('EVENT', '면담 | 2026-01-13T12:00 | 2026-01-13T11:00'), null)
  assert.equal(parseAction('TIMER', '12.5'), null)
})

test('MCP registration, isolation and read-only filters', async () => {
  const { validMcpUrl } = await import('../src/gateway.ts')
  for (const url of [
    'https://localhost',
    'http://example.com',
    'https://127.0.0.1',
    'https://example.com/mcp?secret=fake',
    'https://name@example.com',
  ])
    assert.equal(validMcpUrl(url), false)
  const mcp = ['a', 'b'].map((host) => ({
    label: '도구',
    url: 'https://' + host + '.example.org/mcp',
    on: true,
  }))
  const req = (text, model, images) =>
    JSON.parse(
      makeRequest(
        { ...config, model, models: [model] },
        [{ role: 'user', content: text, images }],
        0,
        'plain',
        { personal: { mcp } },
      ).body,
    )
  const tools = req('hello', 'gpt-test').tools
  assert.deepEqual(
    tools.map((x) => x.server_label),
    ['server', 'server_2'],
  )
  assert.ok(tools.every((x) => x.allowed_tools.read_only))
  assert.equal(req('휴학 신청 언제야', 'gpt-test').tools, undefined)
  assert.equal(
    req('hello', 'gpt-test', [{ name: 'photo', type: 'image/jpeg', data: 'AAAA' }]).tools,
    undefined,
  )
  assert.equal(req('hello', 'claude-test').tools, undefined)
})

test('streamed function calls reject malformed arguments and only commit completed items once', async () => {
  const { StreamReader } = await import('../src/gateway.ts')
  const reader = new StreamReader()
  const item = {
    type: 'function_call',
    name: 'prepare_timer',
    arguments: JSON.stringify({ seconds: '90', label: '운동' }),
  }
  const push = (event) => reader.push('data: ' + JSON.stringify(event) + '\n\n')
  for (const args of ['malformed', '{}', '{"seconds":"-10","label":"test"}'])
    push({ type: 'response.output_item.done', item: { ...item, arguments: args } })
  assert.equal(reader.drafts.length, 0)
  push({ type: 'response.output_item.done', item })
  push({ type: 'response.completed', response: { output: [item] } })
  assert.deepEqual(reader.drafts, [{ kind: 'timer', seconds: 90, label: '운동' }])
})

test('knownServers limit each MCP endpoint to its named lookup tools', async () => {
  const { knownServers } = await import('../src/mcp.ts')
  const mcp = knownServers.map(({ label, url }) => ({ label, url, on: true }))
  const cfg = { ...config, model: 'gpt-test', models: ['gpt-test'] }
  const body = JSON.parse(
    makeRequest(cfg, [{ role: 'user', content: '인구 자료' }], 0, 'plain', { personal: { mcp } }).body,
  )
  assert.equal(body.tools.length, 4)
  for (const [i, tool] of body.tools.entries()) {
    assert.equal(tool.server_url, knownServers[i].url)
    assert.deepEqual(tool.allowed_tools, knownServers[i].tools)
    assert.ok(tool.allowed_tools.length)
    assert.ok(!tool.headers && !tool.authorization)
  }
})

test('notice lookup uses Korean dates and keeps writing requests and other schools separate', async () => {
  const { noticeQuery } = await import('../src/notices.ts')
  const now = Date.parse('2026-12-15T15:01:00Z')
  for (const q of [
    '오늘 공지 뭐 있냐',
    '오늘 뜬 학사 공지 URL을 첨부해서 알려줘',
    '대구대학교 오늘 공지 정리해줘',
    '오늘 등록된 학교 공지 알려줘',
  ]) {
    const result = noticeQuery(q, now)
    assert.equal(result.day, '2026-12-16', q)
    assert.equal(result.category, 0)
  }
  assert.equal(noticeQuery('어제 공지', now).day, '2026-12-15')
  assert.equal(noticeQuery('최근 장학금 공지').category, 2)
  assert.equal(noticeQuery('수강 신청 공지').keyword, '수강신청')
  assert.equal(noticeQuery('채용 공고 알려줘').board, 'DG163')
  for (const q of [
    '2월 30일 학사공지',
    '서울대 공지',
    '우리 동아리 공지문 작성해 줘',
    '공지 번역해 줘',
    '학사일정 알려줘',
  ])
    assert.equal(noticeQuery(q, now), undefined, q)
})

test('notice summary isolates public evidence from tools and personal data on both model families', async () => {
  const { makeRequest } = await import('../src/gateway.ts')
  for (const model of ['gpt-test', 'claude-test']) {
    const req = makeRequest(
      { ...config, model, models: [model] },
      [{ role: 'user', content: '대구대 오늘 공지 알람 맞춰줘' }],
      0,
      'plain',
      {
        noticeSummary: true,
        personal: {
          memoryOn: true,
          memories: ['unrelated-private-text'],
          mcp: [{ label: 'test', url: 'https://example.org/mcp', on: true }],
        },
      },
    )
    const data = JSON.parse(req.body)
    assert.equal(data.tools, undefined)
    assert.ok(!req.body.includes('unrelated-private-text'))
    assert.match(data.system ?? data.messages[0].content, /글번호/)
  }
})

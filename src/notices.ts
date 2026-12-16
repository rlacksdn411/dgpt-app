import { publicFiles, analyzeFile, type PublicFile } from './noticeFiles'
import type { Message, Source, Picture } from './gateway'

const origin = 'https://www.daegu.ac.kr'
const boards = {
  DG159: '학사공지',
  DG160: '국제교류·어학교육',
  DG161: '교내행사공지',
  DG162: '외부기관공고',
  DG163: '채용공고',
}
export type Board = keyof typeof boards
const categories = [
  '',
  '수업학적',
  '장학',
  '등록',
  '복지',
  '교육봉사',
  '',
  '도서관',
  '학생모집',
  '예비군',
  '행정안내',
]
type Query = {
  board: Board
  keyword?: string
  category: number
  day?: string
  selected?: Post[]
}
type Post = { id: string; title: string; posted: string; category: string }
type Evidence = Post & { body: string; images?: Picture[] }
type NoticeSource = Source & { posted: string; category: string }

export function koreanDate(now: number, offset = 0) {
  return new Date(now + (9 + offset * 24) * 3600000).toISOString().slice(0, 10)
}

// A follow-up like “2번은 언제까지 신청해?” re-reads the exact post, not today's list.
export function noticeQuery(text: string, now = Date.now(), previous?: Message): Query | undefined {
  const q = text.replace(/\s/g, '').replace(/등록된|게시된|올라온|게시한|올린|새롭게/g, '')
  if (/공지문|작성해|써줘|만들|번역|예시|문구|양식|다듬|내가쓴|공지하|공지할|공지해|https?:/.test(q)) return
  const number = q.match(/^(?:그중|위에서|아까)?(\d{1,2})번/)
  if (previous?.noticeHeading && number) {
    const src = previous.sources?.[Number(number[1]) - 1]
    const match = src?.url.match(
      /^https:\/\/www\.daegu\.ac\.kr\/article\/(DG(?:159|16[0-3]))\/detail\/(\d{1,10})$/,
    )
    if (!src?.posted || !match) return
    const selected = [{ id: match[2], title: src.title, posted: src.posted, category: src.category ?? '' }]
    return { board: match[1] as Board, category: 0, selected }
  }
  if (!/공지|채용공고|외부기관공고/.test(q)) return
  const board: Board = /국제교류|어학교육/.test(q)
    ? 'DG160'
    : /교내행사|학교행사/.test(q)
      ? 'DG161'
      : /외부기관/.test(q)
        ? 'DG162'
        : /채용/.test(q)
          ? 'DG163'
          : 'DG159'
  // Only fixed topic labels may be sent as search terms. Never send the question to the board.
  const keyword =
    board === 'DG159'
      ? q.match(
          /수강신청|수강정정|수강포기|수강변경|계절수업|국가장학|재입학|휴학|복학|졸업|전과|복수전공|교육실습|시간표|성적|근로장학/,
        )?.[0]
      : undefined
  const category = !keyword && board === 'DG159' ? categories.findIndex((c) => c && q.includes(c)) : -1
  const date = q.match(/(?:(\d{4})[년./-])?(\d{1,2})[월./-](\d{1,2})일?/)
  // An unqualified “오늘 공지” means the academic board. Leave unrelated tasks and
  // other institutions to the ordinary conversation.
  const subject = q
    .replace(date?.[0] ?? '', '')
    .replace(
      /대구대학교|대구대|우리학교|우리대학|학교|학사|오늘자?|금일|어제|그제|그저께|최근|최신|새로운|새로|새|지금|현재|뜬|나온|에|의/g,
      '',
    )
  if (
    /대학교|고등학교|중학교|초등학교|다른학교|다른대학|타대학|공지(?:사항)?을?쓰/.test(
      q.replace(/대구대학교|대구대|우리대학교|우리대학/g, ''),
    )
  )
    return
  if (!keyword && category < 1 && board === 'DG159' && !/^(?:공지|무슨공지|어떤공지)/.test(subject)) return
  if (/지난|저번|작년|이번주|이번달|한달|일주일|부터|내일|모레|그동안|일전|일간/.test(q)) return
  let day: string | undefined
  if (date) {
    const [, year, month, d] = date
    day = [year || koreanDate(now).slice(0, 4), month.padStart(2, '0'), d.padStart(2, '0')].join('-')
    const parsed = Date.parse(day)
    if (!Number.isFinite(parsed) || new Date(parsed).toISOString().slice(0, 10) !== day) return
  } else if (/오늘|금일|어제|그제|그저께/.test(q)) {
    day = koreanDate(now, /그제|그저께/.test(q) ? -2 : q.includes('어제') ? -1 : 0)
  }
  return { board, category: Math.max(0, category), day, keyword }
}

// Parse into inert template contents. Never execute the board's onclick handlers or render its HTML.
export function fragment(html: string) {
  const t = document.createElement('template')
  t.innerHTML = html
  return t.content
}
export const clean = (el?: Node | null) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim()

function parseList(html: string, board: Board, page: number, keyword?: string) {
  const doc = fragment(html)
  const table = doc.querySelector('table.board_tbl_list')
  if (!table || !clean(table.querySelector('thead')).includes('작성일')) throw Error()
  const posts: Post[] = []
  let oldest = ''
  let incomplete = false
  for (const row of table.querySelectorAll('tbody tr')) {
    const cells = row.querySelectorAll('td')
    const link = row.querySelector('td.list_left a')
    const href = link?.getAttribute('href') ?? ''
    const id =
      href.match(new RegExp('^/article/' + board + '/detail/([0-9]{1,10})(?:[?]|$)'))?.[1] ??
      link?.getAttribute('onclick')?.match(/^\s*goDetail\((\d{1,10})\);?\s*$/)?.[1]
    const posted = clean(cells[4])
    const title = clean(link)
    if (!id || !title || !/^\d{4}-\d\d-\d\d$/.test(posted)) {
      incomplete = true
      continue
    }
    if (keyword && row.classList.contains('notice_bg') && !title.replace(/\s/g, '').includes(keyword))
      continue
    posts.push({ id, title, posted, category: clean(cells[1]) })
    if (!row.classList.contains('notice_bg')) oldest = posted
  }
  if (!posts.length && !keyword) throw Error()
  const more = !!doc.querySelector(
    '.board_paging a[href*="pageIndex=' +
      (page + 1) +
      '&"], .board_paging a[href$="pageIndex=' +
      (page + 1) +
      '"]',
  )
  return { posts, more, oldest, incomplete }
}

function readDetail(html: string, post: Post, base: string) {
  const doc = fragment(html)
  const table = doc.querySelector('table.board_tbl_view')
  const title = clean(table?.querySelector('th.view_title'))
  const body = table?.querySelector('td.contentArea')
  if (
    doc.querySelector('#article_seq')?.getAttribute('value') !== post.id ||
    !clean(table?.querySelector('.view_title_right')).includes(post.posted) ||
    !title ||
    !body
  )
    throw Error()
  body.querySelectorAll('script,style,iframe,noscript,[hidden]').forEach((el) => el.remove())
  body.querySelectorAll('br,p,div,li,td,th,tr').forEach((el) => el.after(' '))
  post.title = title
  const text = clean(body)
  return {
    body: text.length > 4400 ? text.slice(0, 3600) + ' [중략] ' + text.slice(-800) : text,
    files: publicFiles(doc, base, post.id),
  }
}

function summaries(raw: string, evidence: Evidence[]) {
  const values = JSON.parse(
    raw
      .trim()
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/```$/, ''),
  )
  const result = new Map<string, string>()
  for (const { id } of evidence) {
    const summary = values?.[id]
    if (
      typeof summary === 'string' &&
      summary.trim() &&
      summary.length <= 1200 &&
      !/https?:|www\.|daegu\.ac\.kr|\[\[|<[^>]*>/i.test(summary)
    ) {
      result.set(id, summary.trim())
    }
  }
  return result
}

export async function lookupNotices(
  query: Query,
  read: (path: string) => Promise<string>,
  signal: AbortSignal,
  summarize: (posts: Evidence[]) => Promise<string>,
  withFiles = false,
) {
  const { board, category, day, keyword } = query
  const topic = keyword || categories[category]
  const base = '/article/' + board
  const label = boards[board]
  const name = label + (topic ? ' · ' + topic : '')
  const when = day ? day.replace(/^(\d{4})-0?(\d+)-0?(\d+)$/, '$1년 $2월 $3일') : '최근'
  const scope = when + ' 대구대 ' + label + '에 올라온 ' + (topic ? topic + ' 관련 ' : '') + '글'
  const filter = keyword
    ? '&searchCondition=TA.SUBJECT&searchKeyword=' + encodeURIComponent(keyword)
    : category
      ? '&category_cd=' + category
      : ''
  const boardLink = {
    title: name + ' 게시판 열기',
    url: origin + base + '/list' + (filter ? '?' + filter.slice(1) : ''),
  }
  const found = new Map<string, Post>(query.selected?.map((post) => [post.id, post]))
  let partial = false
  for (let page = 1; !query.selected && page <= 5; page++) {
    try {
      const result = parseList(await read(base + '/list?pageIndex=' + page + filter), board, page, keyword)
      partial ||= result.incomplete
      for (const post of result.posts) {
        if (day && post.posted !== day) continue
        if (category && post.category !== categories[category]) continue
        found.set(post.id, post)
      }
      // Pins repeat on every page and may be years older than the ordinary rows.
      if (day ? result.oldest && result.oldest < day : found.size >= 5) break
      if (!result.more) {
        if (!result.oldest) partial = true
        break
      }
      if (page === 5) partial = true
    } catch {
      if (signal.aborted) throw new DOMException('Aborted', 'AbortError')
      partial = true
      break
    }
  }
  if (!found.size) {
    const content = partial
      ? '대구대 ' + name + ' 게시판을 충분히 확인하지 못했어요. 게시판에서 직접 확인해 주세요.'
      : scope + '이 없어요.'
    return { content, noticeHeading: content, sources: [boardLink] }
  }
  const sorted = [...found.values()].sort(
    (a, b) => b.posted.localeCompare(a.posted) || Number(b.id) - Number(a.id),
  )
  const posts = day ? sorted : sorted.slice(0, 5)
  // Public page text is transient. Only the short answer and verified link are saved.
  const evidence: Evidence[] = []
  const attachments = new Map<string, PublicFile[]>()
  const missing = new Set<string>()
  const count = Math.min(posts.length, 8)
  let cursor = 0
  async function worker() {
    while (cursor < count && !signal.aborted) {
      const post = posts[cursor++]
      try {
        const detail = readDetail(await read(base + '/detail/' + post.id), post, base)
        let body = detail.body
        const files = detail.files
        const images: Picture[] = []
        if (files.length) attachments.set(post.id, files)
        const wanted =
          withFiles || query.selected || !body ? files : files.filter((f) => f.name.startsWith('본문 이미지'))
        const cap = query.selected || posts.length === 1 ? 3 : 1
        for (const f of wanted.slice(0, cap)) {
          try {
            const data = await analyzeFile(f, read, post.id)
            if (data.image) images.push(data.image)
            if (data.text) body += '\n[첨부 ' + f.name + '] ' + data.text
          } catch {
            missing.add(post.id)
          }
        }
        if (wanted.length > cap) missing.add(post.id)
        if (body || images.length) evidence.push({ ...post, body, images })
      } catch {
        if (signal.aborted) throw new DOMException('Aborted', 'AbortError')
      }
    }
  }
  await Promise.all([worker(), worker(), worker()])
  if (signal.aborted) throw new DOMException('Aborted', 'AbortError')
  let answers = new Map<string, string>()
  if (evidence.length) {
    evidence.sort((a, b) => Number(b.id) - Number(a.id))
    try {
      answers = summaries(await summarize(evidence), evidence)
    } catch (error) {
      if (signal.aborted) throw error
      // Even if the model is unavailable, a verified article is still useful.
    }
  }
  const sources: NoticeSource[] = posts.map(({ id, ...post }, i) => ({
    ...post,
    url: origin + base + '/detail/' + id,
    attachments: attachments.get(id),
    summary:
      (answers.has(id)
        ? answers.get(id) + (missing.has(id) ? ' 일부 첨부는 원문에서 확인해 주세요.' : '')
        : undefined) ??
      (i >= count
        ? undefined
        : evidence.some((p) => p.id === id)
          ? 'AI가 이 공지를 정리하지 못했어요. 아래 원문을 확인해 주세요.'
          : '본문을 읽을 수 없어요. 원문과 첨부파일을 확인해 주세요.'),
  }))
  const noticeHeading = query.selected
    ? '선택한 공지의 내용이에요.'
    : (partial
        ? scope + ' 중 ' + posts.length + '건을 확인했어요. 다른 공지가 더 있을 수 있어요.'
        : day
          ? scope + '은 ' + posts.length + '건이에요.'
          : scope + ' ' + posts.length + '건을 알려드릴게요.') +
      (count < posts.length ? ' 처음 8건만 본문을 확인했어요.' : '')
  const content = [
    noticeHeading,
    ...sources.map((s, i) =>
      [i + 1 + '. ' + s.title, s.posted + ' · ' + s.category, s.summary].filter(Boolean).join('\n'),
    ),
  ].join('\n\n')
  return { content, noticeHeading, sources, summarized: answers.size > 0 }
}

// Fetch recent posts in parallel so bus/scholarship/job queries don't stall on serial round trips.
export async function recentBoard(
  code: string,
  read: (path: string) => Promise<string>,
  keyword: string,
  signal: AbortSignal,
) {
  const base = '/article/' + code
  const filter = keyword ? '&searchCondition=TA.SUBJECT&searchKeyword=' + encodeURIComponent(keyword) : ''
  const list = parseList(await read(base + '/list?pageIndex=1' + filter), code as Board, 1, keyword)
  const sorted = [...new Map(list.posts.map((p) => [p.id, p])).values()].sort(
    (a, b) => Number(b.id) - Number(a.id),
  )
  const picks = sorted.slice(0, keyword === '통학버스' ? 2 : 4)
  const items = await Promise.all(
    picks.map(async (post) => {
      if (signal.aborted) return null
      const path = base + '/detail/' + post.id
      try {
        const { body } = readDetail(await read(path), post, base)
        return {
          title: post.title,
          url: origin + path,
          text: post.posted + ' ' + (body.slice(0, 2600) || '본문 확인 불가'),
        }
      } catch {
        return null
      }
    }),
  )
  if (signal.aborted) throw new DOMException('Aborted', 'AbortError')
  const result = items.filter((x): x is NonNullable<typeof x> => x !== null)
  if (!result.length) throw Error()
  return result
}

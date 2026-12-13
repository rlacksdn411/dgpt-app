// Phone actions an answer can offer: set an alarm or a timer, add a calendar event, open
// a map. The model writes a hidden marker; the app shows a card and does nothing until
// the user taps it. Android's own alarm, calendar and map apps do the work, so DGPT
// uses Android’s normal SET_ALARM permission for the clock.
export type Action =
  | { kind: 'alarm'; hour: number; minute: number; label: string }
  | { kind: 'timer'; seconds: number; label: string }
  | { kind: 'event'; title: string; start: string; end: string; allDay: boolean; place: string }
  | { kind: 'map'; query: string }

export const actionKinds = 'ALARM|TIMER|EVENT|MAP'

// Asking to do something on the phone.
export const wantsAction = (text: string) =>
  /알람|깨워|타이머|초\s*재|분\s*재|뽀모도로|캘린더|달력|일정\s*(을|를)?\s*(추가|등록|넣|저장|잡아)|리마인더|지도|길\s*찾|위치\s*(알려|보여)|어떻게\s*가|alarm|wake\s+me|timer|pomodoro|calendar|remind|schedule\s+(it|this|a)|add\s+(it|this|an?\s+event)|\bmap\b|directions|闹钟|叫醒|计时|定时|日历|日程|提醒|地图|导航|アラーム|起こして|タイマー|カレンダー|予定を|リマインド|地図|道順|báo\s*thức|hẹn\s*giờ|lịch|nhắc|bản\s*đồ|chỉ\s*đường/i.test(
    text,
  )

const two = (n: number) => String(n).padStart(2, '0')
// Told to the model with today's date, so "내일 7시" or "다음 주 월요일" can be worked out.
export function actionRule(now = new Date(), functions = false) {
  const days = ['일', '월', '화', '수', '목', '금', '토']
  const today =
    now.getFullYear() +
    '-' +
    two(now.getMonth() + 1) +
    '-' +
    two(now.getDate()) +
    ' (' +
    days[now.getDay()] +
    ') ' +
    two(now.getHours()) +
    ':' +
    two(now.getMinutes())
  if (functions)
    return (
      '지금은 ' +
      today +
      ' (기기 현지 시간)입니다. 요청한 알람, 타이머, 캘린더 일정, 지도만 prepare_ 함수로 준비하세요. 실행하려면 사용자가 직접 카드를 눌러야 하므로 이미 실행했다고 말하지 마세요. 시간이 불분명하면 먼저 질문하세요. 알람은 날짜 지정 없이 다음 도래 시각에 울립니다.'
    )
  return [
    '지금은 ' + today + ' (기기 현지 시간)입니다.',
    '사용자가 휴대폰에서 할 일(알람, 타이머, 캘린더 일정, 지도)을 부탁하면 답변 맨 끝에 아래 표식을 붙이세요. 앱이 버튼으로 보여 주고 사용자가 눌러야 실행됩니다. 부탁하지 않았으면 붙이지 마세요.',
    '- 알람: [[ALARM: HH:MM | 이름]] (24시간제)',
    '- 타이머: [[TIMER: 초 | 이름]] (예: 25분이면 1500)',
    '- 캘린더 일정: [[EVENT: 제목 | 시작 | 끝 | 장소]] 하루 종일이면 YYYY-MM-DD, 시간이 있으면 YYYY-MM-DDTHH:MM. 끝과 장소는 모르면 비워 두세요.',
    '- 지도: [[MAP: 검색어]] (예: 대구대학교 중앙도서관)',
    '여러 개가 필요하면 표식을 여러 줄로 쓰세요(최대 5개). 본문에는 무엇을 준비했는지 한두 문장으로만 말하세요.',
  ].join('\n')
}

const date = /^\d{4}-\d{2}-\d{2}$/
const dateTime = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/
const valid = (s: string) => {
  const iso = s.length === 10 ? s + 'T00:00' : s
  const d = new Date(iso)
  return (
    [d.getFullYear(), two(d.getMonth() + 1), two(d.getDate())].join('-') +
      'T' +
      two(d.getHours()) +
      ':' +
      two(d.getMinutes()) ===
    iso
  )
}

// One marker's body into an action, or null when it does not make sense.
export function parseAction(kind: string, body: string): Action | null {
  const parts = body.split('|').map((p) => p.trim())
  switch (kind.toUpperCase()) {
    case 'ALARM': {
      const m = /^(\d{1,2}):(\d{2})$/.exec(parts[0] ?? '')
      if (!m || +m[1] > 23 || +m[2] > 59) return null
      return { kind: 'alarm', hour: +m[1], minute: +m[2], label: (parts[1] ?? '').slice(0, 60) }
    }
    case 'TIMER': {
      if (!/^\d+$/.test(parts[0])) return null
      const seconds = Number(parts[0])
      if (!Number.isFinite(seconds) || seconds < 1 || seconds > 24 * 3600) return null
      return { kind: 'timer', seconds, label: (parts[1] ?? '').slice(0, 60) }
    }
    case 'EVENT': {
      const [title = '', start = '', end = '', place = ''] = parts
      const allDay = date.test(start)
      if (!title || !(allDay || dateTime.test(start)) || !valid(start)) return null
      const sameKind = allDay ? date.test(end) : dateTime.test(end)
      if (end && (!sameKind || !valid(end) || end < start || (!allDay && end === start))) return null
      const ending = end
      return {
        kind: 'event',
        title: title.slice(0, 120),
        start,
        end: ending,
        allDay,
        place: place.slice(0, 120),
      }
    }
    case 'MAP':
      return parts[0] ? { kind: 'map', query: parts[0].slice(0, 120) } : null
  }
  return null
}

// Milliseconds for Android's calendar screen. An all-day event ends the day after its
// last day; a timed one without an end lasts an hour.
export function eventTimes(e: Extract<Action, { kind: 'event' }>) {
  const at = (s: string) => new Date(s).getTime()
  const begin = at(e.start)
  const day = 24 * 3600 * 1000
  const end = e.allDay ? at(e.end || e.start) + day : e.end ? at(e.end) : begin + 3600 * 1000
  return { begin, end }
}

// A calendar file, for browsers (the phone app adds events directly).
export function ics(e: Extract<Action, { kind: 'event' }>) {
  const { begin, end } = eventTimes(e)
  const stamp = (ms: number) => {
    const d = new Date(ms)
    return e.allDay
      ? 'VALUE=DATE:' + d.getUTCFullYear() + two(d.getUTCMonth() + 1) + two(d.getUTCDate())
      : d
          .toISOString()
          .replace(/[-:]/g, '')
          .replace(/\.\d{3}/, '')
  }
  const text = (s: string) => s.replace(/[\\;,]/g, (c) => '\\' + c).replace(/\n/g, '\\n')
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//DGPT//KO',
    'BEGIN:VEVENT',
    'UID:' + begin + '-' + Math.random().toString(36).slice(2) + '@dgpt',
    'DTSTAMP:' +
      new Date()
        .toISOString()
        .replace(/[-:]/g, '')
        .replace(/\.\d{3}/, ''),
    'DTSTART' + (e.allDay ? ';' : ':') + stamp(begin),
    'DTEND' + (e.allDay ? ';' : ':') + stamp(end),
    'SUMMARY:' + text(e.title),
    ...(e.place ? ['LOCATION:' + text(e.place)] : []),
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ].join('\r\n')
}

// Responses API only prepares drafts. It cannot execute an Android intent.
const draftFields = {
  alarm: { time: '24-hour HH:MM', label: 'Alarm label' },
  timer: { seconds: 'Duration in whole seconds, 1 to 86400', label: 'Timer label' },
  event: {
    title: 'Event title',
    start: 'YYYY-MM-DD or YYYY-MM-DDTHH:MM',
    end: 'Same format as start, inclusive for all-day dates. Empty if unknown.',
    place: 'Location or empty string',
  },
  map: { query: 'Place name or address' },
}
export const phoneTools = Object.entries(draftFields).map(([kind, fields]) => ({
  type: 'function',
  name: 'prepare_' + kind,
  description: 'Prepare a ' + kind + ' card for the user to review and launch. No action has taken place.',
  strict: true,
  parameters: {
    type: 'object',
    properties: Object.fromEntries(
      Object.entries(fields).map(([name, description]) => [name, { type: 'string', description }]),
    ),
    required: Object.keys(fields),
    additionalProperties: false,
  },
}))

export function phoneDraft(item: { type?: string; name?: string; arguments?: string }): Action | null {
  if (
    item?.type !== 'function_call' ||
    typeof item.name !== 'string' ||
    !item.name.startsWith('prepare_') ||
    !item.arguments
  )
    return null
  const kind = item.name.slice('prepare_'.length)
  if (!Object.hasOwn(draftFields, kind)) return null
  try {
    const args = JSON.parse(item.arguments)
    const fields = Object.keys(draftFields[kind as keyof typeof draftFields]).map((name) => args[name])
    if (!fields.every((v) => typeof v === 'string' && !/[|\r\n]/.test(v))) return null
    return parseAction(kind, fields.join('|'))
  } catch {
    return null
  }
}

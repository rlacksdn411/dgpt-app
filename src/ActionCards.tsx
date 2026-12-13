import { AlarmClock, ArrowUpRight, CalendarPlus, MapPin, Timer } from 'lucide-react'
import { eventTimes, ics, type Action } from './actions'
import { native } from './gateway'
import { T } from './i18n'
import { saveBytes } from './export'

const icons = { alarm: AlarmClock, timer: Timer, event: CalendarPlus, map: MapPin }
const two = (n: number) => String(n).padStart(2, '0')
function details(a: Action) {
  switch (a.kind) {
    case 'alarm':
      return [two(a.hour) + ':' + two(a.minute), a.label]
    case 'timer':
      return [
        T.duration(Math.floor(a.seconds / 3600), Math.floor(a.seconds / 60) % 60, a.seconds % 60),
        a.label,
      ]
    case 'event': {
      const when = [a.start, a.end !== a.start && a.end].filter(Boolean).join(' – ').replaceAll('T', ' ')
      return [a.title, [when, a.allDay && T.allDay, a.place].filter(Boolean).join(' · ')]
    }
    case 'map':
      return [a.query]
  }
}

function execute(a: Action) {
  switch (a.kind) {
    case 'alarm':
      return native?.setAlarm?.(a.hour, a.minute, a.label)
    case 'timer':
      return native?.setTimer?.(a.seconds, a.label)
    case 'map':
      return native?.openMap?.(a.query)
    case 'event': {
      if (!native?.addEvent) {
        saveBytes('DGPT.ics', 'text/calendar', new TextEncoder().encode(ics(a)))
        return true
      }
      const { begin, end } = eventTimes(a)
      return native.addEvent(a.title, begin, end, a.allDay, a.place)
    }
  }
}
export function ActionCards({ actions, toast }: { actions: Action[]; toast: (s: string) => void }) {
  return actions.map((a, i) => {
    const Icon = icons[a.kind]
    const [title, subtitle] = details(a)
    return (
      <button
        key={i}
        className="action-card"
        onClick={() => {
          try {
            const ok = execute(a)
            if (!ok) toast(ok === undefined ? T.phoneOnly : T.actFailed)
          } catch {
            toast(T.actFailed)
          }
        }}
      >
        <span className="action-icon">
          <Icon size={21} />
        </span>
        <span className="grow">
          <strong>{title}</strong>
          {subtitle && <small>{subtitle}</small>}
          <span className="action-open">
            {T.actDo[a.kind]} <ArrowUpRight size={15} />
          </span>
        </span>
      </button>
    )
  })
}

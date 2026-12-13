import {
  BookOpen,
  Languages,
  Lightbulb,
  PenLine,
  GraduationCap,
  CalendarDays,
  Presentation,
  Mail,
} from 'lucide-react'

import { T } from './i18n'

// Icons and colors stay; the name and the text come from the current language.
const looks = [
  { icon: BookOpen, color: '#2d73ed' },
  { icon: PenLine, color: '#905ae0' },
  { icon: Languages, color: '#0a9a7c' },
  { icon: Lightbulb, color: '#ec9213' },
  { icon: GraduationCap, color: '#2867f5' },
  { icon: CalendarDays, color: '#09987c' },
  { icon: Presentation, color: '#cf672c' },
  { icon: Mail, color: '#965ae1' },
]
export const prompts = looks.map((look, i) => ({
  ...look,
  get name() {
    return T.prompts[i][0]
  },
  get text() {
    return T.prompts[i][1]
  },
}))
export const sample = {
  get question() {
    return T.sampleQuestion
  },
  get answer() {
    return T.sampleAnswer
  },
}

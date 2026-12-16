export type Theme = 'system' | 'light' | 'dark'
export type TextSize = 'small' | 'normal' | 'large'
export type Place = 'phone' | 'off'

// Active floating overlay (PopMenu or ImageLightbox) so Android Back dismisses it first.
export const overlay: { close: (() => void) | null } = { close: null }

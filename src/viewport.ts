// Android resizes the layout viewport. Safari can instead pan and resize
// only the visual viewport. Use the reported visible rect, never subtract
// the keyboard height a second time.
export function trackViewport() {
  const root = document.documentElement
  const viewport = window.visualViewport
  let frame = 0
  const update = () => {
    frame = 0
    const visible = viewport && Math.abs(viewport.scale - 1) < 0.01
    const height = Math.round(visible ? Math.min(viewport.height, window.innerHeight) : window.innerHeight)
    const top = visible ? Math.round(viewport.offsetTop) : 0
    if (height <= 0) return
    root.style.setProperty('--visible-height', height + 'px')
    root.style.setProperty('--visible-top', top + 'px')
    root.classList.toggle('compact', height <= 520 || window.innerHeight - height > 100)
  }
  function schedule() {
    if (!frame) frame = requestAnimationFrame(update)
  }
  viewport?.addEventListener('resize', schedule)
  viewport?.addEventListener('scroll', schedule)
  window.addEventListener('resize', schedule)
  window.addEventListener('pageshow', schedule)
  update()
  return () => {
    cancelAnimationFrame(frame)
    viewport?.removeEventListener('resize', schedule)
    viewport?.removeEventListener('scroll', schedule)
    window.removeEventListener('resize', schedule)
    window.removeEventListener('pageshow', schedule)
  }
}

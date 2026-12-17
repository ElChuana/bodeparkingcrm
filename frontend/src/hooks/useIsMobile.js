import { useSyncExternalStore } from 'react'

// Celular = pantalla de menos de 768 px (mismo corte que el breakpoint "md" de antd).
// Usa matchMedia en vez de Grid.useBreakpoint para que el primer render ya
// venga con el valor correcto (useBreakpoint parte vacío y hace parpadear la vista).
const QUERY = '(max-width: 767px)'

const subscribe = (cb) => {
  const mq = window.matchMedia(QUERY)
  mq.addEventListener('change', cb)
  return () => mq.removeEventListener('change', cb)
}
const getSnapshot = () => window.matchMedia(QUERY).matches

export default function useIsMobile() {
  return useSyncExternalStore(subscribe, getSnapshot, () => false)
}

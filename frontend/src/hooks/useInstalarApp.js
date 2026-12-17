import { useSyncExternalStore } from 'react'

// Instalar el CRM como app (PWA). Chrome/Android avisa con "beforeinstallprompt";
// lo guardamos apenas carga el módulo para poder mostrar nuestro propio botón.
// iPhone no tiene ese evento: ahí se explica Compartir → "Agregar a inicio".
let aviso = null
const oyentes = new Set()
const avisar = () => oyentes.forEach(f => f())

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => { aviso = e; avisar() })
  window.addEventListener('appinstalled', () => { aviso = null; avisar() })
}

const suscribir = (f) => { oyentes.add(f); return () => oyentes.delete(f) }

export const esInstalada = () =>
  typeof window !== 'undefined' &&
  (window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true)

export const esIOS = () => typeof navigator !== 'undefined' && /iphone|ipad|ipod/i.test(navigator.userAgent)

export default function useInstalarApp() {
  const evento = useSyncExternalStore(suscribir, () => aviso, () => null)
  const instalar = async () => {
    if (!evento) return false
    evento.prompt()
    const { outcome } = await evento.userChoice
    if (outcome === 'accepted') { aviso = null; avisar() }
    return outcome === 'accepted'
  }
  return { puedeInstalar: !!evento, instalar, instalada: esInstalada(), ios: esIOS() }
}

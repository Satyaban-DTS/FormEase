import { useEffect } from 'react'
import { useAppStore } from '../stores/app.store'

/**
 * Syncs the app-store theme to both:
 * 1. The <html> element's class list
 * 2. The IPC settings backend
 */
export function useThemeSync() {
  const { theme } = useAppStore()

  useEffect(() => {
    const root = document.documentElement
    const applyDark = (dark: boolean) => root.classList.toggle('dark', dark)

    if (theme === 'dark') {
      applyDark(true)
    } else if (theme === 'light') {
      applyDark(false)
    } else {
      const mq = window.matchMedia('(prefers-color-scheme: dark)')
      applyDark(mq.matches)
      const handler = (e: MediaQueryListEvent) => applyDark(e.matches)
      mq.addEventListener('change', handler)
      return () => mq.removeEventListener('change', handler)
    }
    return undefined
  }, [theme])
}

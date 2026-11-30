import { useEffect } from 'react'
import { useAppStore } from '../stores/app.store'

export function useSystemInfo() {
  const { setAppVersion, setInitialized } = useAppStore()

  useEffect(() => {
    async function init() {
      try {
        const result = await window.api.system.getVersion()
        if (result.ok && result.data) {
          setAppVersion(result.data.appVersion)
        }
      } catch (err) {
        console.warn('Failed to get system info:', err)
        // Gracefully set a fallback version
        setAppVersion('dev')
      } finally {
        setInitialized(true)
      }
    }
    init()
  }, [setAppVersion, setInitialized])
}

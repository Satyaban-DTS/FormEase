import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { PresetItem } from '@shared/types/preset.types'

export type Theme = 'light' | 'dark' | 'system'
export type Language = 'en' | 'hi' | 'bn'

interface AppState {
  theme: Theme
  language: Language
  sidebarCollapsed: boolean
  activeProjectId: string | null
  activePreset: PresetItem | null
  appVersion: string | null
  isInitialized: boolean

  setTheme: (theme: Theme) => void
  setLanguage: (language: Language) => void
  toggleSidebar: () => void
  setSidebarCollapsed: (collapsed: boolean) => void
  setActiveProject: (id: string | null) => void
  setActivePreset: (preset: PresetItem | null) => void
  setAppVersion: (v: string) => void
  setInitialized: (v: boolean) => void
}

export const useAppStore = create<AppState>()(
  persist(
    (set) => ({
      theme: 'system',
      language: 'en',
      sidebarCollapsed: false,
      activeProjectId: null,
      activePreset: null,
      appVersion: null,
      isInitialized: false,

      setTheme: (theme) => set({ theme }),
      setLanguage: (language) => set({ language }),
      toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),
      setSidebarCollapsed: (collapsed) => set({ sidebarCollapsed: collapsed }),
      setActiveProject: (id) => set({ activeProjectId: id }),
      setActivePreset: (activePreset) => set({ activePreset }),
      setAppVersion: (v) => set({ appVersion: v }),
      setInitialized: (v) => set({ isInitialized: v }),
    }),
    {
      name: 'formease-app-store',
      partialize: (s) => ({
        theme: s.theme,
        language: s.language,
        sidebarCollapsed: s.sidebarCollapsed,
      }),
    },
  ),
)

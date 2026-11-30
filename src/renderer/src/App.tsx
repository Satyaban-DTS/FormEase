import { HashRouter, Routes, Route, Navigate } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { Toaster } from 'sonner'
import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'

import { AppShell } from './components/layout/AppShell'
import { ErrorBoundary } from './components/ErrorBoundary'
import { useAppStore } from './stores/app.store'

// Pages
import { Dashboard } from './pages/Dashboard'
import { ImageResize } from './pages/ImageResize'
import { ImageCompress } from './pages/ImageCompress'
import { CropStudio } from './pages/CropStudio'
import { PhotoStudio } from './pages/PhotoStudio'
import { SignatureStudio } from './pages/SignatureStudio'
import { PdfToolkit } from './pages/PdfToolkit'
import { OcrStudio } from './pages/OcrStudio'
import { PresetLibrary } from './pages/PresetLibrary'
import { BatchProcessing } from './pages/BatchProcessing'
import { FormWizard } from './pages/FormWizard'
import { PhotoSheetMaker } from './pages/PhotoSheetMaker'
import { Projects } from './pages/Projects'
import { Settings } from './pages/Settings'
import { About } from './pages/About'

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: 1, staleTime: 30_000 },
  },
})

export default function App() {
  const { theme, language } = useAppStore()
  const { i18n } = useTranslation()

  // Sync language to i18next
  useEffect(() => {
    if (i18n.language !== language) {
      i18n.changeLanguage(language)
    }
  }, [language, i18n])

  // Apply theme to <html> element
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

  return (
    <QueryClientProvider client={queryClient}>
      <ErrorBoundary>
        <HashRouter>
          <AppShell>
            <Routes>
              <Route path="/" element={<Navigate to="/dashboard" replace />} />
              <Route path="/dashboard" element={<Dashboard />} />
              <Route path="/wizard" element={<FormWizard />} />
              <Route path="/resize" element={<ImageResize />} />
              <Route path="/compress" element={<ImageCompress />} />
              <Route path="/crop" element={<CropStudio />} />
              <Route path="/photo-studio" element={<PhotoStudio />} />
              <Route path="/signature" element={<SignatureStudio />} />
              <Route path="/pdf" element={<PdfToolkit />} />
              <Route path="/ocr" element={<OcrStudio />} />
              <Route path="/batch" element={<BatchProcessing />} />
              <Route path="/photo-sheet" element={<PhotoSheetMaker />} />
              <Route path="/presets" element={<PresetLibrary />} />
              <Route path="/projects" element={<Projects />} />
              <Route path="/settings" element={<Settings />} />
              <Route path="/about" element={<About />} />
              <Route path="*" element={<Navigate to="/dashboard" replace />} />
            </Routes>
          </AppShell>
        </HashRouter>
      </ErrorBoundary>
      <Toaster position="bottom-right" richColors closeButton />
    </QueryClientProvider>
  )
}

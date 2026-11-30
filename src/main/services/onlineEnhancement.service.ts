import { net } from 'electron'
import type {
  NetworkStatus,
  OnlineEnhancementConfig,
  OnlineOcrEnhanceResult,
} from '@shared/types/network.types'
import { SettingsRepository } from '../db/repositories'

const SETTINGS_KEY = 'onlineEnhancementConfig'

const DEFAULT_CONFIG: OnlineEnhancementConfig = {
  enabled: false,
  ocrEndpointUrl: '',
  imageEndpointUrl: '',
  apiKey: '',
  model: 'gpt-4o-mini',
}

export class OnlineEnhancementService {
  isInternetConnected(): boolean {
    try {
      return net.isOnline()
    } catch {
      return false
    }
  }

  getConfig(): OnlineEnhancementConfig {
    try {
      const repo = new SettingsRepository()
      const saved = repo.get(SETTINGS_KEY)
      if (saved && typeof saved === 'object') {
        return { ...DEFAULT_CONFIG, ...(saved as Partial<OnlineEnhancementConfig>) }
      }
    } catch {
      // Fallback if DB not initialized
    }
    return { ...DEFAULT_CONFIG }
  }

  saveConfig(patch: Partial<OnlineEnhancementConfig>): OnlineEnhancementConfig {
    const current = this.getConfig()
    const next: OnlineEnhancementConfig = {
      ...current,
      ...patch,
    }
    if (next.ocrEndpointUrl.trim()) {
      OnlineEnhancementService.validateHttpsUrl(next.ocrEndpointUrl)
    }
    if (next.imageEndpointUrl.trim()) {
      OnlineEnhancementService.validateHttpsUrl(next.imageEndpointUrl)
    }
    const repo = new SettingsRepository()
    repo.set(SETTINGS_KEY, next)
    return next
  }

  static validateHttpsUrl(rawUrl: string): string {
    const parsed = new URL(rawUrl.trim())
    if (parsed.protocol !== 'https:') {
      throw new Error('SECURITY_ERROR: Online enhancement endpoint must use HTTPS.')
    }
    return parsed.toString()
  }

  getNetworkStatus(): NetworkStatus {
    const isOnline = this.isInternetConnected()
    const cfg = this.getConfig()
    const hasApiEndpoint = Boolean(cfg.ocrEndpointUrl.trim() || cfg.imageEndpointUrl.trim())
    const activeOnline = isOnline && cfg.enabled
    return {
      isOnline,
      enhancementEnabled: cfg.enabled,
      mode: activeOnline ? 'online-enhanced' : 'offline-local',
      hasApiEndpoint,
      checkedAt: new Date().toISOString(),
    }
  }

  /**
   * Refines locally extracted OCR text using a configured HTTPS OpenAI-compatible endpoint
   * when online + enabled. Automatically falls back to the local OCR text if offline or unconfigured.
   */
  async enhanceOcrText(rawText: string, languages: string[]): Promise<OnlineOcrEnhanceResult> {
    const cfg = this.getConfig()
    if (!cfg.enabled || !this.isInternetConnected()) {
      return {
        usedOnline: false,
        text: rawText,
        note: 'Using local offline OCR output (internet or online enhancement disabled).',
      }
    }
    if (!cfg.ocrEndpointUrl.trim() || !cfg.apiKey.trim()) {
      return {
        usedOnline: false,
        text: rawText,
        note: 'Using local offline OCR output (no online OCR endpoint/key configured in Settings).',
      }
    }

    try {
      const safeUrl = OnlineEnhancementService.validateHttpsUrl(cfg.ocrEndpointUrl)
      const payload = JSON.stringify({
        model: cfg.model || 'gpt-4o-mini',
        messages: [
          {
            role: 'system',
            content: `Clean up OCR spacing and obvious character recognition errors in (${languages.join(
              ', ',
            )}) without translating or inventing information. Return only the corrected text.`,
          },
          { role: 'user', content: rawText },
        ],
        temperature: 0.1,
      })

      const responseText = await new Promise<string>((resolve, reject) => {
        const req = net.request({
          method: 'POST',
          url: safeUrl,
        })
        req.setHeader('Content-Type', 'application/json')
        req.setHeader('Authorization', `Bearer ${cfg.apiKey.trim()}`)
        let body = ''
        req.on('response', (res) => {
          if (res.statusCode < 200 || res.statusCode >= 300) {
            reject(new Error(`HTTP_${res.statusCode}`))
            return
          }
          res.on('data', (chunk) => {
            body += chunk.toString('utf-8')
          })
          res.on('end', () => resolve(body))
          res.on('error', reject)
        })
        req.on('error', reject)
        req.write(payload)
        req.end()
      })

      const parsed = JSON.parse(responseText) as {
        choices?: Array<{ message?: { content?: string } }>
        text?: string
      }
      const refined = parsed.choices?.[0]?.message?.content?.trim() || parsed.text?.trim()
      if (!refined) {
        return {
          usedOnline: false,
          text: rawText,
          note: 'Online response was empty; kept local OCR output.',
        }
      }
      return {
        usedOnline: true,
        text: refined,
        note: 'Enhanced online using configured HTTPS endpoint.',
      }
    } catch (err) {
      return {
        usedOnline: false,
        text: rawText,
        note: `Online enhancement unavailable (${
          err instanceof Error ? err.message : String(err)
        }); kept local offline OCR output.`,
      }
    }
  }
}

export const onlineEnhancementService = new OnlineEnhancementService()

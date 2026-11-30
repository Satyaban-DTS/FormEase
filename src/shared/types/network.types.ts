export interface NetworkStatus {
  isOnline: boolean
  enhancementEnabled: boolean
  mode: 'offline-local' | 'online-enhanced'
  hasApiEndpoint: boolean
  checkedAt: string
}

export interface OnlineEnhancementConfig {
  enabled: boolean
  ocrEndpointUrl: string
  imageEndpointUrl: string
  apiKey: string
  model: string
}

export interface OnlineOcrEnhanceResult {
  usedOnline: boolean
  text: string
  note: string
}

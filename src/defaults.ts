import type { AppSettingsMap } from './types'

export const DEFAULT_SETTINGS: AppSettingsMap = {
  llm: null,
  web_search: null,
  github: null,
  sources: { reddit: true, hackernews: true, github: true, pricing: true },
  scoring: {
    signalVolumeWeight: 0.25,
    recencyWeight: 0.2,
    painIntensityWeight: 0.25,
    incumbentVulnerabilityWeight: 0.15,
    marketTimingWeight: 0.15,
    strongThreshold: 0.7,
    moderateThreshold: 0.4,
  },
}

export function normalizeSettings(settings: Partial<AppSettingsMap> | null | undefined): AppSettingsMap {
  return {
    ...DEFAULT_SETTINGS,
    ...settings,
    sources: { ...DEFAULT_SETTINGS.sources, ...(settings?.sources || {}) },
    scoring: { ...DEFAULT_SETTINGS.scoring, ...(settings?.scoring || {}) },
  }
}

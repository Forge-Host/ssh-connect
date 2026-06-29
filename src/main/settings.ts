import { app } from 'electron'
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { DEFAULT_SETTINGS, type AppSettings } from '../shared/types'

/** Unverschlüsselte App-Einstellungen (Schriftgröße, Theme). */
class SettingsStore {
  private filePath: string

  constructor() {
    const dir = app.getPath('userData')
    mkdirSync(dir, { recursive: true })
    this.filePath = join(dir, 'settings.json')
  }

  get(): AppSettings {
    if (!existsSync(this.filePath)) return { ...DEFAULT_SETTINGS }
    try {
      const parsed = JSON.parse(readFileSync(this.filePath, 'utf8'))
      return { ...DEFAULT_SETTINGS, ...parsed }
    } catch {
      return { ...DEFAULT_SETTINGS }
    }
  }

  set(settings: AppSettings): AppSettings {
    const merged: AppSettings = { ...DEFAULT_SETTINGS, ...settings }
    writeFileSync(this.filePath, JSON.stringify(merged, null, 2), 'utf8')
    return merged
  }
}

export const settingsStore = new SettingsStore()

import { ipcMain, type WebContents } from 'electron'
import { store } from './store'
import { settingsStore } from './settings'
import { SshManager } from './ssh-manager'
import type {
  AppSettings,
  Connection,
  ConnectionInput,
  IpcResult,
  VaultStatus
} from '../shared/types'

/** Wrappt einen Handler in ein einheitliches IpcResult mit Fehlertext. */
function handle<T>(
  channel: string,
  fn: (...args: any[]) => T | Promise<T>
): void {
  ipcMain.handle(channel, async (_e, ...args): Promise<IpcResult<T>> => {
    try {
      const data = await fn(...args)
      return { ok: true, data }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      return { ok: false, error: message }
    }
  })
}

export function registerIpc(getWebContents: () => WebContents | null): SshManager {
  const ssh = new SshManager(getWebContents)

  // --- Vault / Master-Passwort ---
  handle<VaultStatus>('vault:status', () => ({
    exists: store.exists(),
    unlocked: store.isUnlocked()
  }))

  handle<void>('vault:unlock', (password: string) => {
    store.unlock(password)
  })

  handle<void>('vault:lock', () => {
    store.lock()
  })

  // --- Verbindungen (CRUD). Secrets werden NICHT an den Renderer gegeben. ---
  handle<Omit<Connection, 'password' | 'passphrase'>[]>('connection:list', () =>
    store.list().map(stripSecrets)
  )

  handle<Omit<Connection, 'password' | 'passphrase'>>(
    'connection:save',
    (input: ConnectionInput) => stripSecrets(store.save(input))
  )

  handle<void>('connection:delete', (id: string) => {
    store.delete(id)
  })

  // --- SSH-Sitzungen ---
  handle<string>(
    'ssh:connect',
    async (connectionId: string, cols: number, rows: number) => {
      const conn = store.get(connectionId)
      if (!conn) throw new Error('Verbindung nicht gefunden.')
      return ssh.connect(conn, cols || 80, rows || 24)
    }
  )

  // write/resize/close sind "fire and forget" -> ipcMain.on statt handle
  ipcMain.on('ssh:write', (_e, sessionId: string, data: string) => {
    ssh.write(sessionId, data)
  })
  ipcMain.on('ssh:resize', (_e, sessionId: string, cols: number, rows: number) => {
    ssh.resize(sessionId, cols, rows)
  })
  ipcMain.on('ssh:close', (_e, sessionId: string) => {
    ssh.close(sessionId)
  })

  // --- Einstellungen ---
  handle<AppSettings>('settings:get', () => settingsStore.get())
  handle<AppSettings>('settings:set', (s: AppSettings) => settingsStore.set(s))

  return ssh
}

function stripSecrets(c: Connection): Omit<Connection, 'password' | 'passphrase'> {
  const { password, passphrase, ...rest } = c
  void password
  void passphrase
  return rest
}

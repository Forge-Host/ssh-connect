import { contextBridge, ipcRenderer } from 'electron'
import type {
  AppSettings,
  Connection,
  ConnectionInput,
  IpcResult,
  VaultStatus
} from '../shared/types'

/** Verbindung ohne Secrets, wie sie der Renderer zu sehen bekommt. */
export type SafeConnection = Omit<Connection, 'password' | 'passphrase'>

export interface SshDataEvent {
  sessionId: string
  data: string
}
export interface SshStatusEvent {
  sessionId: string
  status: 'connected' | 'closed' | 'error'
  message?: string
}

function invoke<T>(channel: string, ...args: unknown[]): Promise<IpcResult<T>> {
  return ipcRenderer.invoke(channel, ...args)
}

const api = {
  vault: {
    status: () => invoke<VaultStatus>('vault:status'),
    unlock: (password: string) => invoke<void>('vault:unlock', password),
    lock: () => invoke<void>('vault:lock')
  },
  connections: {
    list: () => invoke<SafeConnection[]>('connection:list'),
    save: (input: ConnectionInput) => invoke<SafeConnection>('connection:save', input),
    delete: (id: string) => invoke<void>('connection:delete', id)
  },
  ssh: {
    connect: (connectionId: string, cols: number, rows: number) =>
      invoke<string>('ssh:connect', connectionId, cols, rows),
    write: (sessionId: string, data: string) =>
      ipcRenderer.send('ssh:write', sessionId, data),
    resize: (sessionId: string, cols: number, rows: number) =>
      ipcRenderer.send('ssh:resize', sessionId, cols, rows),
    close: (sessionId: string) => ipcRenderer.send('ssh:close', sessionId),
    onData: (cb: (e: SshDataEvent) => void) => {
      const listener = (_: unknown, payload: SshDataEvent) => cb(payload)
      ipcRenderer.on('ssh:data', listener)
      return () => ipcRenderer.removeListener('ssh:data', listener)
    },
    onStatus: (cb: (e: SshStatusEvent) => void) => {
      const listener = (_: unknown, payload: SshStatusEvent) => cb(payload)
      ipcRenderer.on('ssh:status', listener)
      return () => ipcRenderer.removeListener('ssh:status', listener)
    }
  },
  settings: {
    get: () => invoke<AppSettings>('settings:get'),
    set: (s: AppSettings) => invoke<AppSettings>('settings:set', s)
  }
}

export type Api = typeof api

contextBridge.exposeInMainWorld('api', api)

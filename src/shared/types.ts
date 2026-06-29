export type AuthType = 'password' | 'key'

export interface Connection {
  id: string
  name: string
  host: string
  port: number
  username: string
  authType: AuthType
  password?: string
  privateKeyPath?: string
  passphrase?: string
}

/** Verbindungsdaten ohne id (für Anlegen). */
export type ConnectionInput = Omit<Connection, 'id'> & { id?: string }

export interface AppSettings {
  fontSize: number
  theme: 'dark' | 'light' | 'forge'
}

export const DEFAULT_SETTINGS: AppSettings = {
  fontSize: 14,
  theme: 'forge'
}

/** Status des verschlüsselten Stores. */
export interface VaultStatus {
  /** true, wenn bereits eine connections.enc existiert. */
  exists: boolean
  /** true, wenn der Vault aktuell entsperrt (im Speicher entschlüsselt) ist. */
  unlocked: boolean
}

export type IpcResult<T = void> =
  | { ok: true; data: T }
  | { ok: false; error: string }

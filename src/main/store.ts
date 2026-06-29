import { app } from 'electron'
import { existsSync, readFileSync, writeFileSync, mkdirSync, renameSync } from 'node:fs'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { encrypt, decrypt, type EncryptedBlob } from './vault'
import type { Connection, ConnectionInput } from '../shared/types'

/**
 * Verwaltet die verschlüsselte Liste der Verbindungs-Profile.
 *
 * Lebenszyklus:
 *  - `exists()`     : prüft, ob bereits ein Vault angelegt wurde
 *  - `unlock(pw)`   : entschlüsselt einen bestehenden Vault (oder legt einen
 *                     neuen leeren an, wenn noch keiner existiert)
 *  - CRUD-Methoden  : nur nutzbar wenn entsperrt; persistieren sofort
 *  - `lock()`       : verwirft Master-Passwort & Klartext aus dem Speicher
 */
class Store {
  private filePath: string
  private masterPassword: string | null = null
  private connections: Connection[] = []

  constructor() {
    const dir = join(app.getPath('userData'), 'data')
    mkdirSync(dir, { recursive: true })
    this.filePath = join(dir, 'connections.enc')
  }

  exists(): boolean {
    return existsSync(this.filePath)
  }

  isUnlocked(): boolean {
    return this.masterPassword !== null
  }

  /**
   * Entsperrt den Vault. Existiert noch keiner, wird mit diesem Passwort ein
   * neuer leerer Vault angelegt. Wirft bei falschem Passwort.
   */
  unlock(masterPassword: string): void {
    if (!masterPassword) throw new Error('Master-Passwort darf nicht leer sein.')

    if (this.exists()) {
      const blob = JSON.parse(readFileSync(this.filePath, 'utf8')) as EncryptedBlob
      let json: string
      try {
        json = decrypt(blob, masterPassword)
      } catch {
        throw new Error('Falsches Master-Passwort.')
      }
      this.connections = JSON.parse(json) as Connection[]
      this.masterPassword = masterPassword
    } else {
      this.masterPassword = masterPassword
      this.connections = []
      this.persist()
    }
  }

  lock(): void {
    this.masterPassword = null
    this.connections = []
  }

  list(): Connection[] {
    this.assertUnlocked()
    // Kopie zurückgeben, damit der Renderer den internen Stand nicht mutiert.
    return this.connections.map((c) => ({ ...c }))
  }

  save(input: ConnectionInput): Connection {
    this.assertUnlocked()
    const normalized = this.normalize(input)

    if (input.id) {
      const idx = this.connections.findIndex((c) => c.id === input.id)
      if (idx === -1) throw new Error('Verbindung nicht gefunden.')
      const existing = this.connections[idx]
      // Beim Bearbeiten leere Secret-Felder = "unverändert lassen".
      const updated: Connection = { ...normalized, id: input.id }
      if (updated.authType === 'password' && !updated.password) {
        updated.password = existing.password
      }
      if (updated.authType === 'key' && !updated.passphrase) {
        updated.passphrase = existing.passphrase
      }
      this.connections[idx] = updated
      this.persist()
      return { ...updated }
    }

    const created: Connection = { ...normalized, id: randomUUID() }
    this.connections.push(created)
    this.persist()
    return { ...created }
  }

  delete(id: string): void {
    this.assertUnlocked()
    const before = this.connections.length
    this.connections = this.connections.filter((c) => c.id !== id)
    if (this.connections.length !== before) this.persist()
  }

  /** Liefert eine vollständige Verbindung inkl. Secrets (nur Main-intern). */
  get(id: string): Connection | undefined {
    this.assertUnlocked()
    const found = this.connections.find((c) => c.id === id)
    return found ? { ...found } : undefined
  }

  private normalize(input: ConnectionInput): Omit<Connection, 'id'> {
    const port = Number(input.port)
    return {
      name: input.name.trim() || `${input.username}@${input.host}`,
      host: input.host.trim(),
      port: Number.isFinite(port) && port > 0 ? port : 22,
      username: input.username.trim(),
      authType: input.authType === 'key' ? 'key' : 'password',
      password: input.authType === 'password' ? input.password ?? '' : undefined,
      privateKeyPath: input.authType === 'key' ? input.privateKeyPath?.trim() : undefined,
      passphrase: input.authType === 'key' ? input.passphrase : undefined
    }
  }

  private persist(): void {
    this.assertUnlocked()
    const json = JSON.stringify(this.connections)
    const blob = encrypt(json, this.masterPassword!)
    // Atomar schreiben: erst temp, dann umbenennen.
    const tmp = `${this.filePath}.tmp`
    writeFileSync(tmp, JSON.stringify(blob), 'utf8')
    renameSync(tmp, this.filePath)
  }

  private assertUnlocked(): void {
    if (!this.isUnlocked()) throw new Error('Vault ist gesperrt.')
  }
}

export const store = new Store()

import { Client, type ClientChannel } from 'ssh2'
import { readFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import type { WebContents } from 'electron'
import type { Connection } from '../shared/types'

interface Session {
  id: string
  client: Client
  stream: ClientChannel | null
}

/**
 * Verwaltet alle aktiven SSH-Sitzungen. Jede Session entspricht einem Tab im
 * Renderer. Ausgabe wird über WebContents-Events an den Renderer gestreamt:
 *   - `ssh:data`   { sessionId, data }
 *   - `ssh:status` { sessionId, status, message? }
 */
export class SshManager {
  private sessions = new Map<string, Session>()

  constructor(private getWebContents: () => WebContents | null) {}

  private emit(channel: string, payload: unknown): void {
    const wc = this.getWebContents()
    if (wc && !wc.isDestroyed()) wc.send(channel, payload)
  }

  /**
   * Baut eine neue SSH-Verbindung auf und öffnet eine PTY-Shell.
   * Gibt die sessionId zurück, sobald die Shell bereit ist.
   */
  connect(conn: Connection, cols: number, rows: number): Promise<string> {
    return new Promise((resolve, reject) => {
      const id = randomUUID()
      const client = new Client()
      const session: Session = { id, client, stream: null }
      this.sessions.set(id, session)

      let settled = false

      client.on('ready', () => {
        client.shell({ term: 'xterm-256color', cols, rows }, (err, stream) => {
          if (err) {
            if (!settled) {
              settled = true
              this.cleanup(id)
              reject(err)
            }
            return
          }
          session.stream = stream

          stream.on('data', (data: Buffer) => {
            this.emit('ssh:data', { sessionId: id, data: data.toString('utf8') })
          })
          stream.stderr.on('data', (data: Buffer) => {
            this.emit('ssh:data', { sessionId: id, data: data.toString('utf8') })
          })
          stream.on('close', () => {
            this.emit('ssh:status', { sessionId: id, status: 'closed' })
            this.cleanup(id)
          })

          this.emit('ssh:status', { sessionId: id, status: 'connected' })
          if (!settled) {
            settled = true
            resolve(id)
          }
        })
      })

      client.on('error', (err) => {
        this.emit('ssh:status', {
          sessionId: id,
          status: 'error',
          message: err.message
        })
        this.cleanup(id)
        if (!settled) {
          settled = true
          reject(err)
        }
      })

      client.on('close', () => {
        this.emit('ssh:status', { sessionId: id, status: 'closed' })
        this.cleanup(id)
      })

      try {
        client.connect(this.buildConfig(conn))
      } catch (err) {
        this.cleanup(id)
        if (!settled) {
          settled = true
          reject(err)
        }
      }
    })
  }

  write(sessionId: string, data: string): void {
    const s = this.sessions.get(sessionId)
    s?.stream?.write(data)
  }

  resize(sessionId: string, cols: number, rows: number): void {
    const s = this.sessions.get(sessionId)
    s?.stream?.setWindow(rows, cols, 0, 0)
  }

  close(sessionId: string): void {
    this.cleanup(sessionId)
  }

  closeAll(): void {
    for (const id of [...this.sessions.keys()]) this.cleanup(id)
  }

  private cleanup(sessionId: string): void {
    const s = this.sessions.get(sessionId)
    if (!s) return
    this.sessions.delete(sessionId)
    try {
      s.stream?.end()
    } catch {
      /* ignore */
    }
    try {
      s.client.end()
    } catch {
      /* ignore */
    }
  }

  private buildConfig(conn: Connection) {
    const base = {
      host: conn.host,
      port: conn.port,
      username: conn.username,
      readyTimeout: 20000,
      keepaliveInterval: 15000
    }

    if (conn.authType === 'key') {
      if (!conn.privateKeyPath) {
        throw new Error('Kein Pfad zum privaten Schlüssel angegeben.')
      }
      let privateKey: Buffer
      try {
        privateKey = readFileSync(conn.privateKeyPath)
      } catch {
        throw new Error(`Schlüsseldatei nicht lesbar: ${conn.privateKeyPath}`)
      }
      return {
        ...base,
        privateKey,
        passphrase: conn.passphrase || undefined
      }
    }

    return { ...base, password: conn.password ?? '' }
  }
}

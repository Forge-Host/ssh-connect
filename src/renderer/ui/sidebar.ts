import type { SafeConnection } from '../../preload'
import type { ConnectionInput } from '../../shared/types'

const $ = <T extends HTMLElement>(sel: string) => document.querySelector(sel) as T

/** Verwaltet die Verbindungsliste und den Anlegen/Bearbeiten-Dialog. */
export class Sidebar {
  private listEl = $<HTMLUListElement>('#conn-list')
  private dialog = $<HTMLDialogElement>('#conn-dialog')
  private form = $<HTMLFormElement>('#conn-form')
  private connections: SafeConnection[] = []

  constructor(private onOpen: (id: string) => void) {
    $('#btn-add').addEventListener('click', () => this.openDialog())
    $('#conn-cancel').addEventListener('click', () => this.dialog.close())
    $('#f-authtype').addEventListener('change', () => this.syncAuthFields())
    this.form.addEventListener('submit', (e) => this.handleSubmit(e))
  }

  async refresh(): Promise<void> {
    const res = await window.api.connections.list()
    if (!res.ok) {
      this.listEl.innerHTML = `<li class="muted" style="padding:12px">Fehler: ${res.error}</li>`
      return
    }
    this.connections = res.data
    this.render()
  }

  private render(): void {
    this.listEl.innerHTML = ''
    if (this.connections.length === 0) {
      this.listEl.innerHTML =
        '<li class="muted" style="padding:12px;font-size:13px">Noch keine Verbindungen. Mit ＋ hinzufügen.</li>'
      return
    }
    for (const c of this.connections) {
      const li = document.createElement('li')
      li.className = 'conn-item'
      li.innerHTML = `
        <span class="conn-name"></span>
        <span class="conn-sub"></span>
        <span class="conn-actions">
          <button class="edit">Bearbeiten</button>
          <button class="del">Löschen</button>
        </span>`
      ;(li.querySelector('.conn-name') as HTMLElement).textContent = c.name
      ;(li.querySelector('.conn-sub') as HTMLElement).textContent =
        `${c.username}@${c.host}:${c.port}`

      li.addEventListener('dblclick', () => this.onOpen(c.id))
      li.querySelector('.edit')!.addEventListener('click', (e) => {
        e.stopPropagation()
        this.openDialog(c)
      })
      li.querySelector('.del')!.addEventListener('click', async (e) => {
        e.stopPropagation()
        if (confirm(`Verbindung "${c.name}" löschen?`)) {
          await window.api.connections.delete(c.id)
          this.refresh()
        }
      })
      this.listEl.appendChild(li)
    }
  }

  private openDialog(conn?: SafeConnection): void {
    $('#conn-dialog-title').textContent = conn ? 'Verbindung bearbeiten' : 'Neue Verbindung'
    $<HTMLInputElement>('#f-id').value = conn?.id ?? ''
    $<HTMLInputElement>('#f-name').value = conn?.name ?? ''
    $<HTMLInputElement>('#f-host').value = conn?.host ?? ''
    $<HTMLInputElement>('#f-port').value = String(conn?.port ?? 22)
    $<HTMLInputElement>('#f-username').value = conn?.username ?? ''
    $<HTMLSelectElement>('#f-authtype').value = conn?.authType ?? 'password'
    $<HTMLInputElement>('#f-password').value = ''
    $<HTMLInputElement>('#f-keypath').value = conn?.privateKeyPath ?? ''
    $<HTMLInputElement>('#f-passphrase').value = ''
    this.syncAuthFields()
    this.dialog.showModal()
  }

  private syncAuthFields(): void {
    const type = $<HTMLSelectElement>('#f-authtype').value
    $('#auth-password').hidden = type !== 'password'
    $('#auth-key').hidden = type !== 'key'
  }

  private async handleSubmit(e: Event): Promise<void> {
    e.preventDefault()
    const id = $<HTMLInputElement>('#f-id').value
    const authType = $<HTMLSelectElement>('#f-authtype').value as 'password' | 'key'

    const input: ConnectionInput = {
      id: id || undefined,
      name: $<HTMLInputElement>('#f-name').value,
      host: $<HTMLInputElement>('#f-host').value,
      port: Number($<HTMLInputElement>('#f-port').value) || 22,
      username: $<HTMLInputElement>('#f-username').value,
      authType,
      password: authType === 'password' ? $<HTMLInputElement>('#f-password').value : undefined,
      privateKeyPath: authType === 'key' ? $<HTMLInputElement>('#f-keypath').value : undefined,
      passphrase: authType === 'key' ? $<HTMLInputElement>('#f-passphrase').value : undefined
    }

    const res = await window.api.connections.save(input)
    if (!res.ok) {
      alert(`Speichern fehlgeschlagen: ${res.error}`)
      return
    }
    this.dialog.close()
    this.refresh()
  }
}

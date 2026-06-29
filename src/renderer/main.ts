import './styles.css'
import { Sidebar } from './ui/sidebar'
import { TerminalView } from './ui/terminal'
import { DEFAULT_SETTINGS, type AppSettings } from '../shared/types'

const $ = <T extends HTMLElement>(sel: string) => document.querySelector(sel) as T

interface Tab {
  tabId: string
  connectionId: string
  name: string
  host: string
  port: number
  username: string
  sessionId: string | null
  status: 'connecting' | 'connected' | 'closed' | 'error'
  view: TerminalView
  tabEl: HTMLDivElement
}

let settings: AppSettings = { ...DEFAULT_SETTINGS }
const tabs = new Map<string, Tab>()
let activeTabId: string | null = null
let tabCounter = 0

// ---------------------------------------------------------------------------
// Lock screen
// ---------------------------------------------------------------------------
async function initLockScreen(): Promise<void> {
  const statusRes = await window.api.vault.status()
  const exists = statusRes.ok ? statusRes.data.exists : false

  const hint = $('#lock-hint')
  const confirmInput = $<HTMLInputElement>('#master-password-confirm')
  const submit = $<HTMLButtonElement>('#lock-submit')
  if (exists) {
    hint.textContent = 'Gib dein Master-Passwort ein, um deine Verbindungen zu entsperren.'
    confirmInput.hidden = true
    submit.textContent = 'Entsperren'
  } else {
    hint.textContent = 'Erstelle ein Master-Passwort. Es verschlüsselt alle gespeicherten Zugangsdaten.'
    confirmInput.hidden = false
    submit.textContent = 'Erstellen'
  }

  $<HTMLFormElement>('#lock-form').addEventListener('submit', async (e) => {
    e.preventDefault()
    const errEl = $('#lock-error')
    errEl.textContent = ''
    const pw = $<HTMLInputElement>('#master-password').value
    if (!pw) {
      errEl.textContent = 'Bitte ein Passwort eingeben.'
      return
    }
    if (!exists && pw !== confirmInput.value) {
      errEl.textContent = 'Die Passwörter stimmen nicht überein.'
      return
    }
    const res = await window.api.vault.unlock(pw)
    if (!res.ok) {
      errEl.textContent = res.error
      return
    }
    await enterApp()
  })
}

// ---------------------------------------------------------------------------
// App
// ---------------------------------------------------------------------------
let sidebar: Sidebar

async function enterApp(): Promise<void> {
  const sres = await window.api.settings.get()
  if (sres.ok) settings = sres.data
  applyTheme()

  $('#lock-screen').hidden = true
  $('#app').hidden = false

  sidebar = new Sidebar(openConnection)
  await sidebar.refresh()

  registerSshListeners()
  wireToolbar()
  window.addEventListener('resize', () => activeTab()?.view.fitNow())
}

function wireToolbar(): void {
  $('#btn-lock').addEventListener('click', async () => {
    for (const t of tabs.values()) if (t.sessionId) window.api.ssh.close(t.sessionId)
    await window.api.vault.lock()
    location.reload()
  })
  $('#btn-settings').addEventListener('click', openSettings)
  $('#settings-cancel').addEventListener('click', () =>
    $<HTMLDialogElement>('#settings-dialog').close()
  )
  $<HTMLFormElement>('#settings-form').addEventListener('submit', saveSettings)
}

// ---------------------------------------------------------------------------
// Tabs / Sessions
// ---------------------------------------------------------------------------
async function openConnection(connectionId: string): Promise<void> {
  const tabId = `tab-${++tabCounter}`
  const view = new TerminalView(settings)

  const tabEl = document.createElement('div')
  tabEl.className = 'tab connecting'
  tabEl.innerHTML = `<span class="status-dot"></span><span class="tab-name">…</span><button class="tab-close" title="Schließen">×</button>`
  tabEl.addEventListener('click', (e) => {
    if ((e.target as HTMLElement).classList.contains('tab-close')) return
    activateTab(tabId)
  })
  tabEl.querySelector('.tab-close')!.addEventListener('click', (e) => {
    e.stopPropagation()
    closeTab(tabId)
  })
  $('#tab-bar').appendChild(tabEl)

  $('#terminals').appendChild(view.element)

  const tab: Tab = {
    tabId,
    connectionId,
    name: '…',
    host: '…',
    port: 22,
    username: '…',
    sessionId: null,
    status: 'connecting',
    view,
    tabEl
  }
  tabs.set(tabId, tab)

  activateTab(tabId)
  view.open()

  // Namen sofort aus der gespeicherten Liste laden, nicht erst nach Connect.
  const listRes = await window.api.connections.list()
  if (listRes.ok) {
    const c = listRes.data.find((x) => x.id === connectionId)
    if (c) {
      tab.name = c.name
      tab.host = c.host
      tab.port = c.port
      tab.username = c.username
      ;(tabEl.querySelector('.tab-name') as HTMLElement).textContent = c.name
      updateSessionBar(tab)
    }
  }

  view.writeStatus('Verbinde …')

  // Eingaben & Resize an die Session weiterreichen.
  view.onInput((data) => {
    if (tab.sessionId) window.api.ssh.write(tab.sessionId, data)
  })
  view.onResize((cols, rows) => {
    if (tab.sessionId) window.api.ssh.resize(tab.sessionId, cols, rows)
  })

  const { cols, rows } = view.fitNow()
  const res = await window.api.ssh.connect(connectionId, cols, rows)
  if (!res.ok) {
    tab.status = 'error'
    tabEl.classList.remove('connecting')
    tabEl.classList.add('error')
    view.writeStatus(`Verbindung fehlgeschlagen: ${res.error}`)
    return
  }
  tab.sessionId = res.data
}

function activateTab(tabId: string): void {
  activeTabId = tabId
  for (const t of tabs.values()) {
    const isActive = t.tabId === tabId
    t.tabEl.classList.toggle('active', isActive)
    t.view.element.classList.toggle('active', isActive)
  }
  $('#empty-state').hidden = tabs.size > 0
  const t = tabs.get(tabId)
  if (t) {
    t.view.fitNow()
    t.view.focus()
    updateSessionBar(t)
  }
}

function closeTab(tabId: string): void {
  const t = tabs.get(tabId)
  if (!t) return
  if (t.sessionId) window.api.ssh.close(t.sessionId)
  t.view.dispose()
  t.tabEl.remove()
  tabs.delete(tabId)

  if (activeTabId === tabId) {
    const next = [...tabs.keys()].pop() ?? null
    activeTabId = next
    if (next) activateTab(next)
    else updateSessionBar(undefined)
  }
  $('#empty-state').hidden = tabs.size > 0
}

function activeTab(): Tab | undefined {
  return activeTabId ? tabs.get(activeTabId) : undefined
}

function tabBySession(sessionId: string): Tab | undefined {
  for (const t of tabs.values()) if (t.sessionId === sessionId) return t
  return undefined
}

function registerSshListeners(): void {
  window.api.ssh.onData(({ sessionId, data }) => {
    tabBySession(sessionId)?.view.write(data)
  })
  window.api.ssh.onStatus(({ sessionId, status, message }) => {
    const t = tabBySession(sessionId)
    if (!t) return
    t.status = status
    t.tabEl.classList.remove('connecting', 'connected', 'error')
    if (status === 'connected') {
      t.tabEl.classList.add('connected')
      updateTabName(t)
    } else if (status === 'error') {
      t.tabEl.classList.add('error')
      t.view.writeStatus(`Fehler: ${message ?? 'unbekannt'}`)
      if (t.tabId === activeTabId) updateSessionBar(t)
    } else if (status === 'closed') {
      t.view.writeStatus('Verbindung geschlossen.')
      if (t.tabId === activeTabId) updateSessionBar(t)
    }
  })
}

async function updateTabName(t: Tab): Promise<void> {
  const res = await window.api.connections.list()
  if (res.ok) {
    const c = res.data.find((x) => x.id === t.connectionId)
    if (c) {
      t.name = c.name
      t.host = c.host
      t.port = c.port
      t.username = c.username
      ;(t.tabEl.querySelector('.tab-name') as HTMLElement).textContent = c.name
      if (t.tabId === activeTabId) updateSessionBar(t)
    }
  }
}

function updateSessionBar(t: Tab | undefined): void {
  const bar = $<HTMLDivElement>('#session-bar')
  if (!t) {
    bar.hidden = true
    return
  }
  bar.hidden = false
  const dot = bar.querySelector('.session-status-dot') as HTMLElement
  const nameEl = bar.querySelector('.session-name') as HTMLElement
  const metaEl = bar.querySelector('.session-meta') as HTMLElement

  dot.style.background = t.status === 'connected'
    ? 'var(--green)'
    : t.status === 'error'
    ? 'var(--danger)'
    : 'var(--muted)'
  dot.style.boxShadow = t.status === 'connected'
    ? '0 0 6px color-mix(in srgb, var(--green) 60%, transparent)'
    : 'none'

  nameEl.textContent = t.name === '…' ? 'Verbinde …' : t.name
  metaEl.textContent = t.username !== '…' ? `${t.username}@${t.host}:${t.port}` : ''
  metaEl.hidden = !metaEl.textContent
}

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------
function openSettings(): void {
  $<HTMLInputElement>('#s-fontsize').value = String(settings.fontSize)
  $<HTMLSelectElement>('#s-theme').value = settings.theme
  $<HTMLDialogElement>('#settings-dialog').showModal()
}

async function saveSettings(e: Event): Promise<void> {
  e.preventDefault()
  const next: AppSettings = {
    fontSize: Number($<HTMLInputElement>('#s-fontsize').value) || DEFAULT_SETTINGS.fontSize,
    theme: $<HTMLSelectElement>('#s-theme').value as 'dark' | 'light' | 'forge'
  }
  const res = await window.api.settings.set(next)
  if (res.ok) settings = res.data
  applyTheme()
  for (const t of tabs.values()) t.view.applySettings(settings)
  $<HTMLDialogElement>('#settings-dialog').close()
}

function applyTheme(): void {
  document.body.classList.remove('theme-light', 'theme-forge')
  if (settings.theme === 'light') document.body.classList.add('theme-light')
  if (settings.theme === 'forge') document.body.classList.add('theme-forge')
}

// ---------------------------------------------------------------------------
initLockScreen()

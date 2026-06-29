import { app, BrowserWindow, shell, Menu } from 'electron'
import { join } from 'node:path'
import { registerIpc } from './ipc'
import type { SshManager } from './ssh-manager'

let mainWindow: BrowserWindow | null = null
let ssh: SshManager | null = null

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 800,
    minHeight: 500,
    backgroundColor: '#0a0e1a',
    show: false,
    title: 'SSH Connect',
    icon: join(__dirname, '../../build/icon.ico'),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false, // ssh2/crypto laufen im Main; Preload braucht Node-Bridge
      contextIsolation: true,
      nodeIntegration: false
    }
  })

  mainWindow.on('ready-to-show', () => mainWindow?.show())

  // Externe Links im Standardbrowser öffnen.
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url)
    return { action: 'deny' }
  })

  // Im Dev-Modus lädt electron-vite von einem Dev-Server, sonst aus out/.
  if (process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

app.whenReady().then(() => {
  Menu.setApplicationMenu(null)
  ssh = registerIpc(() => mainWindow?.webContents ?? null)

  createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  ssh?.closeAll()
  if (process.platform !== 'darwin') app.quit()
})

app.on('before-quit', () => {
  ssh?.closeAll()
})

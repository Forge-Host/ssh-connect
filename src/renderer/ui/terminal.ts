import { Terminal } from '@xterm/xterm'
import { FitAddon } from '@xterm/addon-fit'
import '@xterm/xterm/css/xterm.css'
import type { AppSettings } from '../../shared/types'

const THEMES: Record<string, object> = {
  dark: {
    background: '#1e1e2e',
    foreground: '#cdd6f4',
    cursor: '#f5e0dc',
    cursorAccent: '#1e1e2e',
    selectionBackground: '#585b70'
  },
  light: {
    background: '#eff1f5',
    foreground: '#4c4f69',
    cursor: '#dc8a78',
    cursorAccent: '#eff1f5',
    selectionBackground: '#acb0be'
  },
  forge: {
    background: '#0f1929',
    foreground: '#cdd8ee',
    cursor: '#6470cc',
    cursorAccent: '#ffffff',
    selectionBackground: '#273049',
    black:         '#0a0e1a',
    red:           '#f56565',
    green:         '#48bb78',
    yellow:        '#f6c90e',
    blue:          '#4c5bbf',
    magenta:       '#8a94d8',
    cyan:          '#38bdf8',
    white:         '#cdd8ee',
    brightBlack:   '#273049',
    brightRed:     '#fc8181',
    brightGreen:   '#68d391',
    brightYellow:  '#faf089',
    brightBlue:    '#6470cc',
    brightMagenta: '#a5b4fc',
    brightCyan:    '#7dd3fc',
    brightWhite:   '#e8eeff'
  }
}

/** Kapselt eine xterm-Instanz inkl. Fit-Addon für eine Sitzung. */
export class TerminalView {
  readonly term: Terminal
  private fit: FitAddon
  readonly element: HTMLDivElement

  constructor(settings: AppSettings) {
    this.element = document.createElement('div')
    this.element.className = 'term-pane'

    const fontFamily = settings.theme === 'forge'
      ? "'JetBrains Mono', 'Consolas', monospace"
      : "'Cascadia Code', 'Consolas', monospace"

    this.term = new Terminal({
      fontFamily,
      fontSize: settings.fontSize,
      cursorBlink: true,
      theme: THEMES[settings.theme] ?? THEMES.dark,
      scrollback: 5000,
      allowProposedApi: true
    })
    this.fit = new FitAddon()
    this.term.loadAddon(this.fit)
  }

  /** Muss aufgerufen werden, nachdem das Element im DOM hängt. */
  open(): void {
    this.term.open(this.element)
    this.fit.fit()
  }

  onInput(cb: (data: string) => void): void {
    this.term.onData(cb)
  }

  onResize(cb: (cols: number, rows: number) => void): void {
    this.term.onResize(({ cols, rows }) => cb(cols, rows))
  }

  write(data: string): void {
    this.term.write(data)
  }

  writeStatus(line: string): void {
    this.term.writeln(`\r\n\x1b[90m${line}\x1b[0m`)
  }

  fitNow(): { cols: number; rows: number } {
    try {
      this.fit.fit()
    } catch {
      /* element evtl. nicht sichtbar */
    }
    return { cols: this.term.cols, rows: this.term.rows }
  }

  applySettings(settings: AppSettings): void {
    this.term.options.fontSize = settings.fontSize
    this.term.options.theme = THEMES[settings.theme] ?? THEMES.dark
    this.fitNow()
  }

  focus(): void {
    this.term.focus()
  }

  dispose(): void {
    this.term.dispose()
    this.element.remove()
  }
}

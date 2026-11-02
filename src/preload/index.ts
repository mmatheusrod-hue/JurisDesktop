// Ponte mínima e segura entre a interface (sem acesso ao Node) e o processo principal.
import { contextBridge, ipcRenderer } from 'electron'

contextBridge.exposeInMainWorld('juris', {
  call: (method: string, ...args: unknown[]) => ipcRenderer.invoke('juris:call', method, args),
  startup: () => ipcRenderer.invoke('juris:startup'),
  on: (cb: (ev: { type: string; payload: unknown }) => void) => {
    const handler = (_e: unknown, ev: { type: string; payload: unknown }) => cb(ev)
    ipcRenderer.on('juris:event', handler)
    return () => ipcRenderer.removeListener('juris:event', handler)
  }
})

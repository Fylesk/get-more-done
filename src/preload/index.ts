import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import { IPC, type Action, type HostSnapshot, type NagApi } from '../shared/types'

const api: NagApi = {
  getSnapshot: () => ipcRenderer.invoke(IPC.get),
  act: (action: Action) => ipcRenderer.invoke(IPC.act, action),
  checkUpdate: () => ipcRenderer.invoke(IPC.checkUpdate),
  onSnapshot: (cb) => {
    const listener = (_event: IpcRendererEvent, snapshot: HostSnapshot) => cb(snapshot)
    ipcRenderer.on(IPC.state, listener)
    return () => ipcRenderer.removeListener(IPC.state, listener)
  },
}

contextBridge.exposeInMainWorld('nag', api)

import {contextBridge,ipcRenderer} from 'electron'
contextBridge.exposeInMainWorld('team',{
 call:(op:string,args:unknown={})=>ipcRenderer.invoke('team',op,args),
 subscribe:(fn:()=>void)=>{ipcRenderer.on('changed',()=>fn())}
})

import {Commander} from './commander'
let boss:Commander
import {allowedNavigation} from '../shared/navigation'
import {app,BrowserWindow,WebContentsView,session,ipcMain,safeStorage,dialog,type WebContents} from 'electron'
import path from 'node:path'
import fs from 'node:fs'
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'
import {validate,partition,type Op,type Args} from '../shared/model'
import {Store} from './store'
const smoke=process.argv.includes('--smoke')
const root=smoke?fs.mkdtempSync(path.join(app.getPath('temp'),'muse-test-')):path.join(app.getPath('appData'),'Muse Team Desktop')
fs.mkdirSync(root,{recursive:true})
app.setPath('userData',root)
app.commandLine.appendSwitch('disable-background-networking')
app.commandLine.appendSwitch('disable-component-update')
if(!smoke&&!app.requestSingleInstanceLock())app.quit()
const home=pathToFileURL(path.join(__dirname,'../../ui/index.html')).href
const configured=new WeakSet<Electron.Session>()
const views=new Map<string,WebContentsView>()
let warming:string[]=[]
let concealed=false
let group:string[]=[]
let win:BrowserWindow,store:Store,active='',error=''
function notify(){if(!win.isDestroyed())win.webContents.send('changed')}
function layout(){
 const [w,h]=win.getContentSize()
 for(const [id,v] of views){
 if(warming.length){
 const i=warming.indexOf(id)
 v.setVisible(!concealed&&i>=0)
 if(i>=0){
 const cols=Math.min(2,warming.length),W=Math.floor((w-280)/cols),H=Math.floor((h-320)/Math.ceil(warming.length/cols))
 v.setBounds({x:264+i%cols*W,y:100+Math.floor(i/cols)*H,width:W-4,height:H-4})
 }
 continue
 }
 if(group.length){
 const i=group.indexOf(id)
 v.setVisible(!concealed&&i>=0)
 if(i>=0){
 const rows=group.length>2?2:1,W=Math.floor((w-264)/2),H=Math.floor((h-64)/rows)
 v.setBounds({x:264+i%2*W+3,y:64+Math.floor(i/2)*H+40,width:W-6,height:H-44})
 }
 continue
 }
 v.setVisible(!concealed&&id===active)
 if(id===active)v.setBounds({x:264,y:116,width:w-264,height:h-116})
 }
}
function hide(){group=[];active='';error='';layout();notify()}
function close(id:string){
 const view=views.get(id)
 if(active===id||group.includes(id))hide()
 if(view){views.delete(id);win.contentView.removeChildView(view);view.webContents.close({waitForBeforeUnload:false})}
}
function keys(w:WebContents){
 w.on('before-input-event',(e,k)=>{
 if(boss?.state.running||k.type!=='keyDown'||!k.control||k.alt||k.shift)return
 const list=store.list().filter(a=>a.status!=='disabled')
 if(!list.length)return
 const i=list.findIndex(a=>a.id===active)
 const n=k.key==='0'?9:/^[1-9]$/.test(k.key)?Number(k.key)-1:k.code==='BracketRight'?(i+1)%list.length:k.code==='BracketLeft'?(i<=0?list.length-1:i-1):-1
 if(list[n]){e.preventDefault();open(list[n].id)}
 })
}
function open(id:string,prepare=false){
 if(!store.db.prepare("SELECT 1 FROM Account WHERE id=? AND status!='disabled'").get(id))throw Error()
 if(!views.has(id)){
 const ses=session.fromPartition(partition(id))
 if(!configured.has(ses)){
 configured.add(ses)
 ses.setPermissionRequestHandler((_w,_p,cb)=>cb(false))
 ses.setPermissionCheckHandler(()=>false)
 ses.on('will-download',e=>e.preventDefault())
 }
 const v=new WebContentsView({webPreferences:{session:ses,backgroundThrottling:true,sandbox:true,contextIsolation:true,nodeIntegration:false,webSecurity:true}})
 const wc=v.webContents
 keys(wc)
 const report=(message:string)=>{if(active===id){error=message;notify()}}
 wc.setWindowOpenHandler(()=>{report('已阻止新窗口，请在当前页验证');return {action:'deny'}})
 wc.on('did-finish-load',()=>{if(active===id&&error){error='';notify()}})
 ses.webRequest.onErrorOccurred({urls:['https://*.meta.com/*','https://*.muse.ai/*','https://muse.ai/*']},d=>{
 if(d.webContentsId!==wc.id||d.error==='net::ERR_ABORTED'||!['mainFrame','xhr'].includes(d.resourceType))return
 report('网络请求失败 '+(/^net::ERR_[A-Z_]+$/.test(d.error)?d.error:'请检查连接'))
 })
 const guard=(e:Electron.Event,url:string)=>{
 if(!allowedNavigation(url)){e.preventDefault();if(id===active){error='登录跳转被拦截，请返回 Muse 查看状态';notify()}}
 }
 wc.on('will-navigate',guard)
 wc.on('will-redirect',guard)
 wc.on('will-prevent-unload',e=>e.preventDefault())
 wc.on('did-fail-load',(_e,code,_m,_u,main)=>{if(main&&code!==-3&&id===active){error='页面加载失败，请手动刷新';notify()}})
 views.set(id,v)
 v.setBounds({x:0,y:0,width:1024,height:740})
 v.setVisible(false)
 win.contentView.addChildView(v)
 if(!smoke)void wc.loadURL('https://muse.ai/').catch(()=>{})
 }
 if(prepare)return
 group=[];active=id;error=''
 store.db.prepare('UPDATE Account SET last_used_at=? WHERE id=?').run(Date.now(),id)
 layout();notify()
}
function fillDraft(text:string,fixture:boolean){
 if(!fixture&&!['https://muse.ai','https://www.muse.ai'].includes(location.origin))return '请先登录'
 const box=Array.from(document.querySelectorAll<HTMLTextAreaElement>('textarea[aria-label="消息"],textarea[aria-label="Message"],textarea[placeholder="消息"],textarea[placeholder="Message"]')).find(x=>x.offsetWidth&&!x.disabled&&!x.readOnly)
 if(!box)return '未找到输入框'
 if(box.value===text)return '已填入'
 if(box.value)return '已保留原草稿'
 Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value')!.set!.call(box,text)
 box.dispatchEvent(new Event('input',{bubbles:true}))
 return box.value===text?'已填入':'请检查草稿'
}
function readReply(fixture:boolean){
 if(!fixture&&!['https://muse.ai','https://www.muse.ai'].includes(location.origin))return ''
 const nodes=Array.from(document.querySelectorAll<HTMLElement>('.bg-chat-user-bubble,[class*="hatch-agent-bubble-bg"],[data-message-author-role]')).filter(n=>n.getClientRects().length)
 let reply:string[]=[]
 for(const n of nodes){
 if(n.matches('.bg-chat-user-bubble,[data-message-author-role=user]'))reply=[]
 else if(n.matches('[class*="hatch-agent-bubble-bg"],[data-message-author-role=assistant]')&&!n.parentElement?.closest('[class*="hatch-agent-bubble-bg"],[data-message-author-role=assistant]'))reply.push(n.innerText.trim())
 }
 return reply.join('\n').trim().slice(0,30000)
}
async function handle(op:Op,a:Args){
 validate(op,a)
 const id=a.id||''
 if(op==='init')store.init(a.label!.trim(),a.owner!.trim())
 else if(op!=='list'){
 if(!store.ws)throw Error()
 if(op==='bossState')return boss.state
 if(op==='bossStop'){boss.stop();return boss.state}
 if(op==='bossStart'||op==='roomSend'){
 const list=store.list()
 const team=a.ids!.map(id=>{const m=list.find(x=>x.id===id&&x.status!=='disabled');if(!m)throw Error();return m})
 if(op==='roomSend'){
 if(!['并行','接力','评审','指挥官'].includes(a.label!))throw Error()
 boss.start(team,a.text!.trim(),a.label as import('../shared/mission').Mode,Date.now())
 }else boss.start(team,a.text!.trim())
 return boss.state
 }
 if(boss.state.running&&!['hide','open','privacy','flowLoad','roomLoad','roomSave'].includes(op))throw Error()
 if(op==='flowLoad')return store.flow()
 if(op==='flowSave'){store.flow(a.text!);return true}
 if(op==='roomLoad')return store.loadRoom()
 if(op==='roomSave'){store.saveRoom(a.text!);return true}
 if(op==='prepare'){
 open(id,true)
 const wc=views.get(id)!.webContents
 for(let i=0;i<40;i++){
 if(wc.isDestroyed())return '窗口已关闭'
 if(smoke||['https://muse.ai','https://www.muse.ai'].includes(new URL(wc.getURL()).origin)){
 const outcome=await wc.executeJavaScript('('+fillDraft.toString()+')('+JSON.stringify(a.text)+','+smoke+')').catch(()=>'未找到输入框')
 if(outcome==='已填入'){
 await new Promise(r=>setTimeout(r,250))
 return await wc.executeJavaScript('Array.from(document.querySelectorAll("textarea")).some(e=>e.value==='+JSON.stringify(a.text)+')')?'待手动发送':'请检查草稿'
 }
 if(outcome==='已保留原草稿')return outcome
 }
 await new Promise(r=>setTimeout(r,400))
 }
 return '请打开检查登录'
 }
 if(op==='draft'||op==='collect'){
 const wc=views.get(id)?.webContents
 if(!wc||active!==id||(!smoke&&!['https://muse.ai','https://www.muse.ai'].includes(new URL(wc.getURL()).origin)))throw Error()
 if(op==='draft')return wc.executeJavaScript('('+fillDraft.toString()+')('+JSON.stringify(a.text)+','+smoke+')')
 return wc.executeJavaScript('('+readReply.toString()+')('+smoke+')')
 }
 if(op==='group'){
 const ids=a.ids!,list=store.list()
 if(!ids.every(key=>list.some(x=>x.id===key&&x.status!=='disabled')))throw Error()
 ids.forEach(key=>open(key,true));group=ids;active='';layout();notify()
 }
 else if(op==='assign')store.assign(id,a.text!,a.stage!)
 else if(op==='fill'){
 const list=store.list()
 const result=await Promise.all(group.map(async key=>{
 const wc=views.get(key)?.webContents,account=list.find(x=>x.id===key)!
 const text=(account.task?'你的分工：'+account.task+'\n':'')+a.text!
 let outcome='请先登录'
 try{
 if(wc&&(smoke||['https://muse.ai','https://www.muse.ai'].includes(new URL(wc.getURL()).origin))){
 outcome=await wc.executeJavaScript('('+fillDraft.toString()+')('+JSON.stringify(text)+','+smoke+')')
 }
 }catch{outcome='页面不可用'}
 return account.label+' · '+outcome
 }))
 error=result.join(' / ')
 }
 else if(op==='open')open(id)
 else if(op==='hide')hide()
 else if(op==='home'){
 const wc=views.get(active)?.webContents
 if(wc&&!smoke){error='';void wc.loadURL('https://muse.ai/').catch(()=>{})}
 }
 else if(op==='reload'){error='';const wc=views.get(active)?.webContents;if(wc){if(!allowedNavigation(wc.getURL()))void wc.loadURL('https://muse.ai/').catch(()=>{});else wc.reload()}}
 else if(op==='privacy')store.db.prepare('UPDATE Workspace SET privacy=?').run(Number(a.flag))
 else{
 if(op==='remove'||op==='toggle')close(id)
 if(op==='remove'&&a.flag&&store.list().some(x=>x.id===id)){
 const s=session.fromPartition(partition(id))
 await s.clearStorageData();await s.clearCache();await s.clearAuthCache()
 }
 store.change(op,id,a.label?.trim(),a.flag)
 }
 }
 return {...store.state(active),group,error}
}
app.on('window-all-closed',()=>app.quit())
app.whenReady().then(async()=>{
 if(!safeStorage.isEncryptionAvailable())throw Error('encryption')
 store=new Store(path.join(root,'workspace.sqlite'),s=>safeStorage.encryptString(s).toString('base64'),s=>safeStorage.decryptString(Buffer.from(s,'base64')))
 win=new BrowserWindow({show:false,width:1340,height:860,minWidth:960,minHeight:640,autoHideMenuBar:true,backgroundColor:'#f5f7fa',webPreferences:{backgroundThrottling:false,sandbox:true,nodeIntegration:false,contextIsolation:true,preload:path.join(__dirname,'../preload/index.js')}})
 boss=new Commander(id=>{if(!views.has(id))open(id,true);return views.get(id)!.webContents},value=>{
 store.mission(value)
 if(!boss?.state.running&&boss)for(const id of boss.state.ids){
 const wc=views.get(id)?.webContents
 if(wc&&!wc.isDestroyed())wc.setBackgroundThrottling(true)
 }
 },smoke,store.mission(),ids=>{warming=ids;for(const id of ids)views.get(id)?.webContents.setBackgroundThrottling(false);layout()})
 win.removeMenu()
 win.webContents.setWindowOpenHandler(()=>({action:'deny'}))
 win.webContents.on('will-navigate',e=>e.preventDefault())
 keys(win.webContents)
 ipcMain.handle('team',async(e,op,a)=>{
 if(e.sender!==win.webContents||e.senderFrame!==win.webContents.mainFrame||e.senderFrame?.url!==home)throw Error('拒绝访问')
 try{return await handle(op,a)}catch{throw Error('操作未完成，请检查输入或本地存储')}
 })
 win.on('resize',layout)
 win.on('blur',()=>{if(store.ws?.privacy){concealed=true;layout()}})
 win.on('focus',()=>{concealed=false;layout()})
 win.on('close',()=>{boss.stop();for(const id of [...views.keys()])close(id)})
 app.on('second-instance',()=>{win.restore();win.focus()})
 await win.loadURL(home)
 if(!smoke){win.show();return}
 const js=(s:string)=>win.webContents.executeJavaScript(s)
 await js("team.call('init',{label:'测试',owner:'Owner'})")
 for(const label of ['A','B'])await js("team.call('create',{label:'"+label+"'})")
 const [a,b]=store.list()
 await js("team.call('open',{id:'"+a.id+"'})")
 const one=views.get(a.id)!.webContents
 const url='https://muse.ai/'
 await one.session.cookies.set({url,name:'fixture',value:'test'})
 win.webContents.sendInputEvent({type:'keyDown',keyCode:'2',modifiers:['control']})
 await new Promise(r=>setTimeout(r,400))
 assert.equal(active,b.id)
 const two=views.get(b.id)!.webContents
 assert.equal((await two.session.cookies.get({url})).length,0)
 const fixture=path.join(root,'fixture.html')
 fs.writeFileSync(fixture,'<!doctype html><title>local</title>')
 await one.loadFile(fixture);await two.loadFile(fixture)
 await one.executeJavaScript("localStorage.x='A';window.marker=42")
 assert.equal(await two.executeJavaScript("localStorage.getItem('x')"),null)
 await one.executeJavaScript("new Promise((resolve,reject)=>{const req=indexedDB.open('isolation');req.onsuccess=()=>{req.result.close();resolve(true)};req.onerror=reject})")
 assert.equal(await two.executeJavaScript("indexedDB.databases().then(xs=>xs.some(x=>x.name==='isolation'))"),false)
 open(a.id)
 assert.equal(await one.executeJavaScript('window.marker'),42)
 await handle('assign',{id:a.id,text:'策划',stage:'doing'})
 await js("document.querySelector('#split').click()")
 await new Promise(r=>setTimeout(r,250))
 assert.equal(await js("document.querySelectorAll('.member').length"),2)
 await js("document.querySelector('aside .primary').click()")
 await new Promise(r=>setTimeout(r,250))
 assert.deepEqual(group,[a.id,b.id])
 for(const wc of [one,two])await wc.executeJavaScript(`document.body.innerHTML='<textarea aria-label="消息"></textarea>';window.sent=0;onkeydown=onclick=()=>sent++;true`)
 await handle('fill',{text:'测试'})
 assert.equal(await one.executeJavaScript('document.querySelector("textarea").value'),'你的分工：策划\n测试')
 await handle('fill',{text:'不要覆盖'})
 assert.equal(await two.executeJavaScript('document.querySelector("textarea").value'),'测试')
 assert.equal(await one.executeJavaScript('sent'),0)
 assert.ok(views.get(a.id)!.getBounds().x<views.get(b.id)!.getBounds().x)
 await handle('privacy',{flag:true})
 win.emit('blur')
 assert.equal(views.get(a.id)!.getVisible(),false)
 assert.deepEqual(group,[a.id,b.id])
 win.emit('focus')
 assert.equal(views.get(b.id)!.getVisible(),true)
 console.log('TEAM + FOCUS PASS')
 await handle('hide',{})
 await js("document.querySelector('aside button').click()")
 await new Promise(r=>setTimeout(r,300))
 await js("document.querySelector('aside .add').click()")
 await new Promise(r=>setTimeout(r,300))
 assert.equal(await js("document.querySelectorAll('.person').length"),2)
 await one.executeJavaScript('document.querySelector("textarea").value=""')
 await js("document.querySelector('.person').click()")
 await new Promise(r=>setTimeout(r,300))
 assert.equal(active,a.id)
 await one.executeJavaScript(`document.body.innerHTML='<textarea aria-label="消息"></textarea><div class="hatch-agent-bubble-bg">old</div><div class="bg-chat-user-bubble">question</div><div class="hatch-agent-bubble-bg">example reply</div>';true`)
 assert.equal(await handle('draft',{id:a.id,text:'room test'}),'已填入')
 assert.equal(await handle('collect',{id:a.id}),'example reply')
 assert.equal(await one.executeJavaScript('sent'),0)
 await js("document.querySelector('aside .scroll button:last-of-type').previousElementSibling.previousElementSibling.click()")
 await new Promise(r=>setTimeout(r,200))
 await js("document.querySelector('aside .scroll button:last-of-type').click()")
 await new Promise(r=>setTimeout(r,300))
 assert.equal(JSON.parse(store.loadRoom()).lines.at(-1).text,'example reply')
 console.log('ROOM PASS')
 const click=async(selector:string)=>{
 await js('document.querySelector('+JSON.stringify(selector)+').click()').catch(()=>{throw Error(selector)})
 await new Promise(r=>setTimeout(r,200))
 }
 await click('.bar button')
 await handle('flowSave',{text:JSON.stringify({ids:[a.id,b.id],goal:'设计产品',roles:{},started:true,results:[]})})
 await click('#flow')
 for(const [idx,value] of ['plan','delivery','final'].entries()){
 await click('section .primary')
 const wc=idx===1?two:one
 assert.equal(active,idx===1?b.id:a.id)
 win.emit('blur');win.emit('focus')
 assert.equal(active,idx===1?b.id:a.id)
 const text=await js("document.querySelector('aside textarea').value")
 if(idx)assert.ok(text.includes('plan'))
 if(idx===2)assert.ok(text.includes('delivery'))
 await wc.executeJavaScript('document.body.innerHTML='+JSON.stringify('<div class="hatch-agent-bubble-bg">'+value+'</div>')+';true')
 await click('aside .scroll button:last-of-type')
 await click('aside .primary')
 assert.equal(JSON.parse(store.flow()).results[idx],value)
 }
 await click('aside button');await click('#flow')
 assert.equal(await js("document.querySelector('details p').textContent"),'final')
 console.log('WORKFLOW PASS')
 await click('aside button')
 for(const wc of [one,two])await wc.executeJavaScript(`
 document.body.innerHTML='<textarea aria-label="消息"></textarea><button aria-label="发送">send</button>'
 window.calls=[]
 document.querySelector('button').onclick=()=>{
 const box=document.querySelector('textarea')
 window.calls.push(box.value)
 const u=document.createElement('div');u.className='bg-chat-user-bubble';u.innerText='你：'+String.fromCharCode(10,10)+box.value;document.body.append(u);box.value=''
 const r=document.createElement('div');r.className='hatch-agent-bubble-bg';r.innerText='reply'+window.calls.length;document.body.append(r)
 };true`)
 await click('#commander')
 await js(`(()=>{const x=document.querySelector('.compose textarea');Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(x,'模拟指挥');x.dispatchEvent(new Event('input',{bubbles:true}))})()`)
 await new Promise(r=>setTimeout(r,100))
 await click('#launchMission')
 for(let i=0;i<60&&boss.state.running;i++)await new Promise(r=>setTimeout(r,100))
 assert.equal(boss.state.phase,'已完成')
 assert.equal(boss.state.entries.length,4)
 assert.ok(await one.executeJavaScript("calls.length===2&&calls[1].includes('reply2')"))
 assert.ok(await two.executeJavaScript("calls.length===2&&calls[0].includes('reply1')"))
 await handle('bossStart',{ids:[a.id,b.id],text:'stop'})
 await handle('bossStop',{})
 await new Promise(r=>setTimeout(r,200))
 assert.equal(await one.executeJavaScript('calls.length'),2)
 console.log('BOSS PASS + STOP PASS');await new Promise(r=>setTimeout(r,1600));console.log(await js('document.querySelectorAll("aside button").length'),boss.state.phase)
 await click('aside button')
 await click('aside .add')
 for(const [mode,count] of [['并行',2],['指挥官',4]] as const){
 await js("Array.from(document.querySelectorAll('.compose button')).find(b=>b.textContent==='"+mode+"').click()")
 await js(`(()=>{const x=document.querySelector('.compose textarea');Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(x,'请生成示例摘要');x.dispatchEvent(new Event('input',{bubbles:true}))})()`)
 await new Promise(r=>setTimeout(r,100))
 await click('#sendNow')
 for(let i=0;i<60&&boss.state.running;i++)await new Promise(r=>setTimeout(r,100))
 await new Promise(r=>setTimeout(r,900))
 assert.equal(boss.state.phase,'已完成')
 assert.equal(JSON.parse(store.loadRoom()).received,count)
 assert.equal(await js("document.querySelector('.history .line:last-child p').textContent"),boss.state.entries.at(-1)!.body)
 console.log('ROOM AUTO PASS',mode)
 }
 const extra=Array.from({length:8},(_,k)=>store.change('create','','Test-'+(k+3))!)
 const ten=store.list().map(x=>x.id)
 for(const id of extra){
 open(id,true)
 const wc=views.get(id)!.webContents
 await wc.loadFile(fixture)
 await wc.executeJavaScript(`
 document.body.innerHTML='<textarea aria-label="消息"></textarea><button aria-label="发送">send</button>'
 window.calls=[]
 document.querySelector('button').onclick=()=>{
 const box=document.querySelector('textarea')
 window.calls.push(box.value)
 const u=document.createElement('div');u.className='bg-chat-user-bubble';u.innerText='你：'+String.fromCharCode(10,10)+box.value;document.body.append(u);box.value=''
 const r=document.createElement('div');r.className='hatch-agent-bubble-bg';r.innerText='reply'+window.calls.length;document.body.append(r)
 };true`)

 }
 assert.equal(new Set(ten.map(id=>views.get(id)!.webContents.session)).size,10)
 win.webContents.sendInputEvent({type:'keyDown',keyCode:'0',modifiers:['control']})
 await new Promise(r=>setTimeout(r,350))
 assert.equal(active,ten[9])
 hide()
 for(const op of ['roomSend','bossStart'] as const){
 const args={ids:ten,text:'capacity test'}
 await handle(op,op==='roomSend'?{...args,label:'并行'}:args)
 for(let i=0;i<200&&boss.state.running;i++)await new Promise(r=>setTimeout(r,100))
 assert.equal(boss.state.phase,'已完成')
 assert.equal(boss.state.entries.length,op==='roomSend'?10:20)
 console.log(op,'PASS',boss.state.entries.length)
 }
 for(const id of extra)await handle('remove',{id,flag:true})
 await handle('remove',{id:b.id,flag:true})
 assert.equal(store.list().length,1)
 await js("team.call('list')")
 assert.ok(await js("!!document.querySelector('#root button')"))
 console.log('SMOKE PASS: IPC, workspace, two partitions, cookies, localStorage, IndexedDB, Ctrl+2, retained page, delete')
 win.close()
}).catch(e=>{if(smoke)console.error(e);else dialog.showErrorBox('无法启动','请检查系统加密服务和本地数据库。');app.exit(1)})





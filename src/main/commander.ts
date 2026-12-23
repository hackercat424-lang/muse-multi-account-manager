import type {WebContents} from 'electron'
import {randomUUID} from 'node:crypto'
import {setTimeout as delay} from 'node:timers/promises'
import {dispatch,type Mode,type Mission} from '../shared/mission'
import type {Account} from '../shared/model'
function page(action:string,fixture:boolean,text:string,marker:string){
 if(!fixture&&!['https://muse.ai','https://www.muse.ai'].includes(location.origin))return '等待登录'
 const box=Array.from(document.querySelectorAll<HTMLTextAreaElement>('textarea[aria-label="消息"],textarea[aria-label="Message"],textarea[placeholder="消息"],textarea[placeholder="Message"]')).find(x=>x.offsetWidth&&!x.disabled&&!x.readOnly)
 const generating=Array.from(document.querySelectorAll<HTMLElement>('button[aria-label*="停止"],button[aria-label*="Stop"]')).some(x=>x.offsetWidth)
 if(action==='read'){
 const nodes=Array.from(document.querySelectorAll<HTMLElement>('.bg-chat-user-bubble,[class*="hatch-agent-bubble-bg"],[data-message-author-role]'))
 let found=false,parts:string[]=[]
 for(let i=nodes.length-1;i>=0;i--){
 const n=nodes[i]
 if(!n.getClientRects().length)continue
 if(n.matches('.bg-chat-user-bubble,[data-message-author-role=user]')){
 found=marker.startsWith('plain:')?n.innerText.trim().replace(/^(?:你|You)[:：]\s*/i,'')===marker.slice(6)&&!n.hasAttribute('data-before-dispatch'):n.innerText.includes(marker);break
 }else if(n.matches('[class*="hatch-agent-bubble-bg"],[data-message-author-role=assistant]')&&!n.parentElement?.closest('[class*="hatch-agent-bubble-bg"],[data-message-author-role=assistant]'))parts.unshift(n.innerText.trim())
 }
 return found?(generating?'生成中':'回复:'+parts.join('\n').trim().slice(0,30000)):'等待发送确认'
 }
 if(!box)return /登录|Log in|Sign in/i.test(document.body.innerText)&&!document.querySelector('textarea')?'请先登录':'未找到消息框，请检查登录'
 if(generating)return '已有对话正在生成'
 if(action==='send'){
 if(box.value!==text)return '草稿已变化，已停止'
 const btn=Array.from(document.querySelectorAll<HTMLButtonElement>('button[aria-label],button[title]')).find(x=>x.offsetWidth&&!x.disabled&&/^(发送|发送消息|Send|Send message)$/i.test(x.ariaLabel||x.title))
 if(marker.startsWith('plain:'))document.querySelectorAll('.bg-chat-user-bubble,[data-message-author-role=user]').forEach(n=>n.setAttribute('data-before-dispatch','1'))
 if(btn)btn.click()
 else{
 box.focus()
 box.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',code:'Enter',keyCode:13,which:13,bubbles:true,cancelable:true}))
 }
 return 'ok'
 }
 if(box.value)return '已有草稿，请手动处理后再下达任务'
 if(action==='fill'){
 Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value')!.set!.call(box,text)
 box.dispatchEvent(new Event('input',{bubbles:true}))
 }
 return 'ok'
}
export class Commander{
 state:Mission
 private stopFlag=false
 constructor(private get:(id:string)=>WebContents,private persist:(s:string)=>void,private test:boolean,saved:string,private warm:(ids:string[])=>void=()=>{}){
 this.state=saved?JSON.parse(saved):{ids:[],goal:'',running:false,entries:[],phase:'就绪'}
 if(this.state.running)this.finish('上次任务中断，未重发')
 }
 private save(){this.persist(JSON.stringify(this.state))}
 private finish(phase:string){this.state.running=false;this.state.phase=phase;this.save()}
 stop(){if(this.state.running){this.stopFlag=true;this.state.phase='正在停止，不再派发'}}
 private check(){if(this.stopFlag)throw Error('已停止，已发送的消息不会撤回')}
 private async invoke(a:Account,action:string,text='',marker=''){
 this.check()
 const wc=this.get(a.id)
 if(wc.isDestroyed())throw Error('会话已关闭')
 const script='('+page.toString()+')(...'+JSON.stringify([action,this.test,text,marker])+')'
 const result:string=await wc.executeJavaScript(script).catch(()=>{throw Error('网页加载中或连接中断')})
 this.check()
 return result
 }
 start(team:Account[],goal:string,mode:Mode="指挥官",round?:number){
 if(this.state.running||team.length<(round?1:2)||!goal.trim())throw Error()
 this.stopFlag=false
 this.state={round,status:{},ids:team.map(a=>a.id),goal,phase:'检查登录及草稿',running:true,entries:[]}
 this.save()
 void this.run(team,goal,mode).catch(e=>this.finish(this.stopFlag?'已停止，已发送的消息不会撤回':this.state.phase+' · '+e.message))
 }
 private async run(team:Account[],goal:string,mode:Mode){
 for(const a of team)this.state.status![a.id]="排队中"
 for(let index=0;index<team.length;index+=4){
 this.check()
 const batch=team.slice(index,index+4)
 for(const a of batch){this.get(a.id);this.state.status![a.id]="检查登录"}
 this.warm(batch.map(a=>a.id))
 try{await Promise.all(batch.map(async a=>{
 this.state.phase='检查账号 '+(index+1)+'–'+(index+batch.length)+' / '+team.length
 for(let t=0;t<40;t++){
 const result=await this.invoke(a,'ready').catch(()=>{this.check();return '页面加载失败'})
 if(result==='ok'){this.state.status![a.id]='就绪';break}
 if(result.includes('草稿')||t===39){this.state.status![a.id]=result;break}
 await delay(500)
 }
 }))}finally{this.warm([])}
 }
 const available=team.filter(a=>this.state.status![a.id]==='就绪')
 if(!available.length||mode!=='并行'&&(!available.includes(team[0])||available.length<2&&team.length>1))throw Error('部分账号未就绪，请查看成员状态')
 const roundState=this.state
 const send=async(a:Account,step:string,body:string)=>{
 this.state.status![a.id]=step+'中'
 try{
 const marker=mode==='并行'?'plain:'+goal:'[协作 '+randomUUID().slice(0,12)+']'
 const prompt=mode==='并行'?goal:marker+'\n'+body
 this.state.phase=a.label+' · '+step
 for(const action of ['fill','send']){
 if(action==='send')await delay(this.test?40:450)
 const result=await this.invoke(a,action,prompt,marker)
 if(result!=='ok')throw Error(result)
 }
 let stable=0,last='',seen=false
 for(let i=0;i<300;i++){
 await delay(this.test?25:800)
 const r=await this.invoke(a,'read','',marker)
 if(r.startsWith('回复:')||r==='生成中')seen=true
 if(seen)this.state.status![a.id]='等待完整回复'
 if(!seen&&i>24)throw Error('未确认发送，请检查原会话，未自动重发')
 const reply=r.startsWith('回复:')?r.slice(3):''
 stable=reply&&reply===last?stable+1:0;last=reply
 if(stable>=(this.test?2:7)){
 this.state.status![a.id]='已回复'
 this.state.entries.push({name:a.label,step,body:reply})
 this.save()
 return reply
 }
 }
 throw Error('回复超时，请检查会话')
 }catch(e){
 roundState.status![a.id]=this.stopFlag?'已停止':(e as Error).message
 throw e
 }
 }
 const jobs:Promise<string>[]=[]
 try{
 await dispatch(mode,available,goal,(a,step,body)=>{
 const job=send(a,step,body);jobs.push(job);return job
 })
 }finally{await Promise.allSettled(jobs)}
 this.check()
 this.finish(available.length===team.length?'已完成':'部分账号未就绪，其他成员已回复')
 }
}


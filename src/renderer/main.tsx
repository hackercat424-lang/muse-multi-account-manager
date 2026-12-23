import React,{useState,useEffect} from 'react'
import {createRoot} from 'react-dom/client'
import type {Op,Args,State,Account} from '../shared/model'
import './style.css'
declare global{interface Window{team:{call:(op:Op,a?:Args)=>Promise<State>,subscribe:(f:()=>void)=>void}}}
import Boss from './Boss'
import Flow from './Flow'
import Team from './Team'
import Room from './Room'
function App(){
 const [boss,setBoss]=useState(false)
 const [flow,setFlow]=useState(false)
 const [room,setRoom]=useState(false)
 const [team,showTeam]=useState(false)
 const [s,set]=useState<State>(),[form,edit]=useState<{kind:'create'|'rename'|'remove',account?:Account}>(),[err,fail]=useState('')
 async function run(op:Op,a:Args={}){
 try{const data=await window.team.call(op,a);set(data);fail('');if(data.active){edit(undefined);setBoss(false)};return true}
 catch{fail('操作未完成，请检查名称或本地存储。');return false}
 }
 useEffect(()=>{window.team.subscribe(()=>void run('list'));void run('list')},[])
 if(!s)return <center>{err||'正在打开本地工作区…'}</center>
 const brand=<strong><i>М</i> Muse Team</strong>
 if(!s.workspace)return <main className="welcome"><form onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);run('init',{label:String(f.get('label')),owner:String(f.get('owner'))})}}>
 {brand}<h1>创建本地工作区</h1><p>登录状态只保留在这台电脑。请仅添加自己的 Muse 账号。</p>
 工作区名称<input name="label" required maxLength={40} placeholder="我的工作室"/>负责人昵称<input name="owner" required maxLength={40} placeholder="你的名字"/><em>{err}</em><button className="primary">创建工作区 →</button></form></main>
 if(boss&&!s.active)return <Boss s={s} exit={()=>setBoss(false)}/>
 if(flow)return <Flow s={s} run={run} exit={()=>{setFlow(false);run("hide")}}/>
 if(room&&!s.group.length)return <Room s={s} run={run} exit={()=>{setRoom(false);run('hide')}}/>
 if(s.group.length||team&&!s.active)return <Team s={s} err={err} run={run} exit={()=>{showTeam(false);run('hide')}}/>
 const current=s.accounts.find(a=>a.id===s.active)
 const manage=async(kind:'create'|'rename'|'remove',account?:Account)=>{if(await run('hide'))edit({kind,account})}
 return <><aside>{brand}<button id="commander" className="primary" onClick={async()=>{if(await run('hide'))setBoss(true)}}>Boss 指挥官　✦</button><button className="add" onClick={async()=>{edit(undefined);showTeam(false);if(await run('hide'))setRoom(true)}}>群聊工作台　✦</button><button id="flow" onClick={async()=>{edit(undefined);if(await run('hide'))setFlow(true)}}>手动协作</button><button id="split" onClick={async()=>{edit(undefined);if(await run('hide'))showTeam(true)}}>并排查看</button><label>我的账号　{s.accounts.length} 个</label>
 <div className="scroll">{s.accounts.map((a,i)=><button key={a.id} disabled={a.status==='disabled'} className={'user '+(a.id===s.active?'on':'')} onClick={()=>run('open',{id:a.id})}><b>{a.label.slice(0,2)}</b><span>{a.label}<small>{a.status==='disabled'?'已停用':a.id===s.active?'正在查看':'额度未知'}</small></span><small>{i<10?'⌃ '+((i+1)%10):''}</small></button>)}</div>
 <button className="add" onClick={()=>manage('create')}>＋ 添加账号</button>
 <button onClick={()=>{edit(undefined);run('hide')}}>账号管理</button>
 <label><input type="checkbox" checked={s.privacy} onChange={e=>run('privacy',{flag:e.target.checked})}/> 窗口失焦时隐藏网页</label></aside>
 <main><header><span>{s.workspace}　 /　{current?.label||'账号管理'}</span><small>本地工作区　 ·　 {s.owner} / Owner</small></header>
 <nav>{current?<><span>{err||s.error||'muse.ai　 ·　 验证后卡住可返回 Muse'}</span><button title="保留当前登录分区，重新打开 Muse 首页" onClick={()=>run('home')}>返回 Muse</button><button onClick={()=>run('reload')}>刷新</button><button onClick={()=>run('hide')}>隐藏网页</button></>:<><span>{err||'隔离分区　 /　 Ctrl + 1–9、0 切换前十个账号'}</span><button className="primary" onClick={()=>manage('create')}>＋ 添加账号</button></>}</nav>
 {!current&&(form?<form key={form.kind+form.account?.id} onSubmit={async e=>{
 e.preventDefault();const f=new FormData(e.currentTarget),id=form.account?.id,label=String(f.get('label'))
 if(await run(form.kind,form.kind==='remove'?{id,flag:f.has('clear')}:form.kind==='create'?{label}:{id,label}))edit(undefined)
 }}><h2>{{create:'添加账号',rename:'修改名称',remove:'删除账号'}[form.kind]}</h2>
 {form.kind==='remove'?<><p>确认移除「{form.account?.label}」？移除后无法重新关联原分区。</p><label><input type="checkbox" name="clear" defaultChecked/> 同时清除该分区的登录数据及缓存</label></>:<>本地名称<input name="label" autoFocus required maxLength={40} defaultValue={form.account?.label} placeholder="例如 J2 · 策划"/><p>名称仅供识别，无需填写密码。保存后点击账号打开内嵌登录页。</p></>}
 <button type="button" onClick={()=>edit(undefined)}>取消</button> <button className="primary">{form.kind==='remove'?'确认删除':'保存'}</button></form>:<section>
 <small>WORKSPACE　 /　 01</small><h1>{s.accounts.length?'账号管理':'添加第一个 Muse 账号'}</h1>
 <p>每个账号使用独立的登录分区。切换账号时保留当前页面，退出后不会自动打开网页。</p>
 {s.accounts.map((a,i)=>{const id=a.id,off=a.status==='disabled';return <article key={id}><b>{String(i+1).padStart(2,'0')}</b><span>{a.label}</span>
 <button disabled={!i} onClick={()=>run('move',{id,flag:false})}>↑</button><button disabled={i===s.accounts.length-1} onClick={()=>run('move',{id,flag:true})}>↓</button>
 <button onClick={()=>manage('rename',a)}>改名</button><button onClick={()=>run('toggle',{id})}>{off?'启用':'停用'}</button><button onClick={()=>manage('remove',a)}>删除</button><button className="primary" disabled={off} onClick={()=>run('open',{id})}>打开</button></article>})}
 {!s.accounts.length&&<button className="primary" onClick={()=>manage('create')}>＋ 添加账号</button>}</section>)}</main></>
}
createRoot(document.getElementById('root')!).render(<App/>)


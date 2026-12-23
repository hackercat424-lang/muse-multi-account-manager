import React,{useState} from 'react'
import type {State,Op,Args} from '../shared/model'
const stages={todo:'待处理',doing:'进行中',blocked:'已阻塞',done:'已完成'}
export default function Team({s,run,exit,err}:{s:State,run:(op:Op,a?:Args)=>Promise<boolean>,exit:()=>void,err:string}){
 const accounts=s.accounts.filter(a=>a.status!=='disabled')
 const [ids,pick]=useState(s.group.length?s.group:accounts.slice(0,2).map(a=>a.id))
 const [q,type]=useState('')
 const [tasks,setTasks]=useState<Record<string,string>>({})
 const [pending,setPending]=useState(false)
 const live=s.group.length>0
 const selected=ids.map(id=>accounts.find(a=>a.id===id)!).filter(Boolean)
 const page=Math.max(0,ids.indexOf(s.group[0]))
 async function start(){
 setPending(true)
 for(const a of selected)if(tasks[a.id]!==undefined&&tasks[a.id]!==a.task){
 if(!await run('assign',{id:a.id,text:tasks[a.id],stage:a.stage!})){setPending(false);return}
 }
 await run('group',{ids:ids.slice(0,4)});setPending(false)
 }
 return <><aside><strong><i>М</i> 团队协作</strong>
 <button onClick={exit}>← 返回账号管理</button>
 {live&&ids.length>4&&<div className="chips">{Array.from({length:Math.ceil(ids.length/4)},(_,i)=><button key={i} className={page===i*4?'on':''} onClick={()=>run('group',{ids:ids.slice(i*4,i*4+4)})}>{i*4+1}–{Math.min(ids.length,i*4+4)}</button>)}</div>}
 <div className="scroll">
 <label>{live?'本轮分工':'选择 2–10 个账号'}　{ids.length} / 10</label>
 {(live?selected:accounts).map(a=><div key={a.id} className="member">
 <div>{!live&&<input type="checkbox" checked={ids.includes(a.id)} disabled={ids.length>=10&&!ids.includes(a.id)} onChange={e=>pick(e.target.checked?[...ids,a.id]:ids.filter(id=>id!==a.id))}/>} {a.label}</div>
 {ids.includes(a.id)&&(live?<><p>{a.task||'共同讨论'}</p><select value={a.stage} onChange={e=>run('assign',{id:a.id,text:a.task||'',stage:e.target.value})}>{Object.entries(stages).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></>:<textarea rows={2} maxLength={160} placeholder="例如：评审方案风险" value={tasks[a.id]??a.task??''} onChange={e=>setTasks({...tasks,[a.id]:e.target.value})}/>)}
 </div>)}
 </div>
 {live?<><button onClick={()=>run('hide')}>调整账号与分工</button>
 <textarea rows={4} maxLength={4000} placeholder="填写共同问题，或粘贴上一轮结论" value={q} onChange={e=>type(e.target.value)}/>
 <button className="primary" disabled={!q.trim()||pending} onClick={async()=>{setPending(true);await run('fill',{text:q});setPending(false)}}>填入当前页草稿</button><small>请在各窗口手动发送，已有草稿会保留。</small></>:<button className="primary" disabled={pending||ids.length<2} onClick={start}>保存分工并开始协作</button>}
 {err&&<em>{err}</em>}</aside>
 <main><header><span>{live?'并排协作':'组建团队'}　/　{s.workspace}</span><small>{live?'手动发送 · 独立会话':'本机工作区'}</small></header>
 {live?<div className="grid">{s.group.map((id,i)=><div key={id}><span>{page+i+1}　{accounts.find(a=>a.id===id)?.label}</span></div>)}</div>:<section><small>TEAM　 /　 {ids.length} 个账号</small><h1>同一个问题，分头处理</h1><p>{accounts.length<2?'请返回账号管理，添加或启用至少两个账号。':'在左侧写下每个账号的分工。开始后，每页最多并排显示四个账号，问题会与各自的分工一起填入草稿。'}</p>
 {selected.map((a,i)=><article key={a.id}><b>{String(i+1).padStart(2,'0')}</b><span>{a.label}　·　{(tasks[a.id]??a.task)||'共同讨论'}</span></article>)}</section>}
 {live&&s.error&&<div className="result">{s.error}</div>}</main></>
}

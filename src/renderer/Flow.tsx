import React,{useEffect,useState} from 'react'
import {brief,type Job} from '../shared/brief'
import type {State,Op,Args} from '../shared/model'
const api=window.team.call as unknown as (op:Op,a?:Args)=>Promise<any>
export default function Flow({s,run,exit}:{s:State,run:(op:Op,a?:Args)=>Promise<boolean>,exit:()=>void}){
 const list=s.accounts.filter(a=>a.status!=='disabled')
 const [j,set]=useState<Job>({ids:list.slice(0,2).map(a=>a.id),goal:'',roles:Object.fromEntries(list.map(a=>[a.id,a.task||''])),results:[],started:false})
 const [ready,load]=useState(false),[msg,say]=useState(''),[preview,show]=useState(''),[reset,check]=useState(false),[custom,edit]=useState<string|null>(null)
 useEffect(()=>{api('flowLoad').then(v=>{if(v)set(JSON.parse(v));load(true)}).catch(()=>say('本地进度读取失败'))},[])
 const i=j.results.length,n=j.ids.length,done=i>n,who=j.ids[i%n]
 const names=j.ids.map(id=>list.find(a=>a.id===id)?.label||'账号不可用')
 const missing=j.ids.some(id=>!list.some(a=>a.id===id))
 const draft=custom??brief(j,names)
 const steps=['负责人拆解',...names.slice(1).map(x=>x+' 交付'),'负责人汇总']
 useEffect(()=>{show('');say('')},[s.active,i])
 async function update(p:Partial<Job>){
 const next={...j,...p};set(next)
 try{await api('flowSave',{text:JSON.stringify(next)})}catch{say('进度未保存，请检查存储')}
 }
 if(!ready)return <center>{msg||'正在恢复进度…'}<button onClick={exit}>返回</button></center>
 if(s.active)return <div className="room"><aside><button onClick={()=>run('hide')}>← 返回协作进度</button>
 {s.active===who&&!done&&j.started?<><strong>{steps[i]}</strong>
 <div className="scroll"><small>即将分享给 {names[i%n]} · 可编辑</small>
 <textarea rows={8} value={draft} onChange={e=>edit(e.target.value)}/>
 <button disabled={!draft.trim()||draft.length>12000} onClick={async()=>{try{say(await api('draft',{id:who,text:draft}))}catch{say('请检查登录状态')}}}>填入右侧草稿</button>
 <p>{draft.length>12000?'请精简到 12000 字内。':'在右侧手动发送，等回复完整后读取。'}</p>
 <button onClick={async()=>{try{const t=await api('collect',{id:who});show(t);say(t?'请核对是否为本轮回复':'未识别，请粘贴回复')}catch{say('读取失败，可手动粘贴')}}}>读取最近回复</button>
 <textarea rows={7} maxLength={30000} value={preview} placeholder="核对或粘贴本轮交付内容" onChange={e=>show(e.target.value)}/>
 <small>{i===0?'确认后计划将加入每名成员的草稿。':i<n?'确认后交付内容将加入负责人的汇总草稿。':'确认后保存最终成果。'}</small></div>
 <small>{msg}</small><button className="primary" disabled={!preview.trim()} onClick={async()=>{const r=preview.trim();show('');edit(null);await update({results:[...j.results,r]});await run('hide')}}>{i===n?'保存最终成果':'确认交付，生成下一步'}</button></>:<p>当前账号不属于本步骤，请返回进度页。</p>}</aside>
 <main><header>{names[i%n]}　/　{steps[i]}</header><nav>{s.error||'请核对草稿后手动发送'}<button onClick={()=>run('home')}>返回 Muse</button></nav></main></div>
 return <div className="room"><aside><strong><i>М</i> 团队协作</strong><button onClick={exit}>← 返回账号管理</button>
 <div className="scroll">{!j.started?<><label>选择 2–10 个账号</label>{list.map(a=><div key={a.id} className="member">
 <input type="checkbox" checked={j.ids.includes(a.id)} disabled={n>=10&&!j.ids.includes(a.id)} onChange={e=>update({ids:e.target.checked?[...j.ids,a.id]:j.ids.filter(x=>x!==a.id)})}/> {a.label}
 {j.ids.includes(a.id)&&<><textarea rows={2} maxLength={160} placeholder="职责与交付要求" value={j.roles[a.id]||''} onChange={e=>update({roles:{...j.roles,[a.id]:e.target.value}})}/><button disabled={a.id===j.ids[0]} onClick={()=>update({ids:[a.id,...j.ids.filter(x=>x!==a.id)]})}>{a.id===j.ids[0]?'负责人':'设为负责人'}</button></>}</div>)}</>:steps.map((v,k)=><div className="member" key={k}>{k<i?'✓ ':k===i?'→ ':'○ '}{v}</div>)}</div>
 {msg&&<small>{msg}</small>}
 {(j.started||missing)&&<button onClick={()=>{if(!reset){check(true);return}check(false);edit(null);update({ids:j.ids.filter(id=>list.some(a=>a.id===id)),started:false,results:[],goal:''})}}>{reset?'确认清除本轮进度':'新任务'}</button>}{reset&&<button onClick={()=>check(false)}>取消</button>}</aside>
 <main><header>团队协作　 /　 {s.workspace}　 ·　 本机保存进度</header><section>
 {missing&&<p>有账号已停用或移除，请恢复账号或新建任务。</p>}
 {!j.started?<><h1>这次团队要完成什么？</h1><p>负责人先拆解任务，每位成员按计划交付，最后由负责人汇总并检查成果。</p>
 <textarea rows={6} maxLength={3000} value={j.goal} placeholder="描述目标、限制和需要交付的成果…" onChange={e=>update({goal:e.target.value})}/>
 {names.map((x,k)=><article key={k}><b>{k?'0'+k:'主'}</b><span>{x}　·　{j.roles[j.ids[k]]||'待分工'}</span></article>)}
 <button className="primary" disabled={missing||n<2||!j.goal.trim()} onClick={()=>{edit(null);update({started:true})}}>生成负责人任务</button></>:<>
 <small>已交付 {i} / {n+1}</small><h1>{done?'最终成果':steps[i]}</h1><p>{j.goal}</p>
 {!done&&<><button className="primary" disabled={missing} onClick={()=>run('open',{id:who})}>打开 {names[i%n]}，核对任务草稿 →</button><details><summary>查看下一步草稿</summary><p>{draft}</p></details></>}
 {j.results.map((v,k)=><details key={k} open={k===i-1}><summary>{steps[k]} · {names[k%n]}</summary><p>{v}</p></details>).reverse()}
 {i>0&&<button onClick={()=>{edit(null);update({results:j.results.slice(0,-1)})}}>撤回最后一次交付</button>}
 </>}</section></main></div>
}

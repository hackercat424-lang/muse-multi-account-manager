import React,{useEffect,useState} from 'react'
import type {Mission} from '../shared/mission'
import type {State,Op,Args} from '../shared/model'
const call=window.team.call as unknown as (op:Op,args?:Args)=>Promise<Mission>
export default function Boss({s,exit}:{s:State,exit:()=>void}){
 const list=s.accounts.filter(x=>x.status!=='disabled')
 const lead=list.find(x=>x.label.trim().toLowerCase()==='boss')||list[0]
 const [ids,pick]=useState(lead?[lead.id,...list.filter(x=>x!==lead).slice(0,9).map(x=>x.id)]:[])
 const [q,type]=useState(''),[job,set]=useState<Mission>(),[pending,wait]=useState(false),[err,fail]=useState('')
 useEffect(()=>{
 let live=true
 const refresh=async()=>{try{const value=await call('bossState');if(live)set(value)}catch{if(live)fail('读取进度失败')}}
 if(!job)call('bossState').then(v=>{if(!live)return;set(v);if(v.ids.length&&v.ids.every(id=>list.some(a=>a.id===id)))pick(v.ids)})
 if(!job?.running)return ()=>{live=false}
 const timer=setInterval(refresh,700)
 return ()=>{live=false;clearInterval(timer)}
 },[job?.running])
 const running=!!job?.running
 async function start(){
 wait(true);fail('')
 try{set(await call('bossStart',{ids,text:q}));type('')}catch{fail('启动失败，请检查成员和任务。')}finally{wait(false)}
 }
 return <div className="room"><aside><strong><i>М</i> Boss 指挥官</strong>
 <button disabled={running||pending} onClick={exit}>← 账号管理</button>
 <div className="scroll"><label>负责人</label><select style={{width:'100%'}} disabled={running||pending} value={ids[0]} onChange={e=>pick([e.target.value,...ids.filter(x=>x!==e.target.value)].slice(0,10))}>{list.map(a=><option key={a.id} value={a.id}>{a.label}</option>)}</select>
 <label>参与成员 · 最多 9 名</label>{list.filter(a=>a.id!==ids[0]).map(a=><label className="member" key={a.id}><input type="checkbox" disabled={running||pending||ids.length>=10&&!ids.includes(a.id)} checked={ids.includes(a.id)} onChange={e=>pick(e.target.checked?[...ids,a.id]:ids.filter(id=>id!==a.id))}/> {a.label}<small style={{display:'block'}}>{a.task||'由负责人分工'}</small></label>)}</div>
 <small>任务与本轮成果会在选中的账号间共享。每轮最多发送 {2*ids.length} 条消息，使用各账号额度。已有草稿不会被覆盖。</small></aside>
 <main style={{display:'flex',flexDirection:'column'}}><header><span>自动协作　/　{job?.phase||'读取进度…'}</span>{running&&<button onClick={()=>call('bossStop').then(set)}>停止任务</button>}</header>
 <div className="history">{!job?.goal?<center><h2>给 Boss 下达一项任务</h2>负责人拆解　→　成员交付　→　交叉评审　→　最终汇报</center>:<>
 <div className="line mine"><small>你的任务</small><p>{job.goal}</p></div>
 {[...job.entries].reverse().map((x,i)=><details key={job.goal+x.step+x.name+i} open={i===0}><summary>{x.name}　·　{x.step}</summary><p style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{x.body}</p></details>)}</>}</div>
 <div className="compose"><textarea disabled={running||pending} maxLength={4000} value={q} rows={3} onChange={e=>type(e.target.value)} placeholder="输入目标、要求和交付物，Boss 会自动安排团队完成。"/>
 <div className="chips"><span>{err||(!running&&job?.goal?'下达新任务将替换本地上一轮记录':'仅在点击下达任务后自动发送')}</span>
 <button id="launchMission" className="primary" disabled={!job||running||pending||ids.length<2||!q.trim()} onClick={start}>{running?'执行中…':'下达任务并自动发送'}</button></div></div></main></div>
}

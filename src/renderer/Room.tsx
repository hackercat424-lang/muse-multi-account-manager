import React,{useState,useEffect,useRef} from 'react'
import type {State,Args,Op} from '../shared/model'
import './room.css'
import type {Mission} from '../shared/mission'
type Line={by:string,name:string,text:string,time:number,kind:string}
type Data={round?:number,received?:number,name:string,ids:string[],context:string,lines:Line[],mode:string}
const api=window.team.call as unknown as (op:Op,a?:Args)=>Promise<any>
const modes=['并行','评审','接力','指挥官']
export default function Room({s,run,exit}:{s:State,run:(o:Op,a?:Args)=>Promise<boolean>,exit:()=>void}){
 const all=s.accounts.filter(a=>a.status!=='disabled')
 const [d,set]=useState<Data>({name:'协作群',ids:all.slice(0,10).map(a=>a.id),context:'',lines:[],mode:'并行'})
 const [ready,load]=useState(false),[msg,say]=useState(''),[q,type]=useState(''),[target,to]=useState(''),[share,mark]=useState<number[]>([]),[preview,show]=useState(''),[search,find]=useState(''),[confirm,ask]=useState(false)
 const atBottom=useRef(true)
 const [limit,expand]=useState(60),[details,toggle]=useState(true)
 const offset=Math.max(0,d.lines.length-limit)
 const busy=false
 const [job,track]=useState<Mission>(),[starting,start]=useState(false)
 const progress=job?.status||{}; const running=starting||!!job?.running
 const log=useRef<HTMLDivElement>(null)
 const member=all.find(a=>a.id===s.active),team=all.filter(a=>d.ids.includes(a.id))
 useEffect(()=>{api('roomLoad').then(v=>{if(v)set(JSON.parse(v));load(true)}).catch(()=>say('读取失败，请返回账号管理。'))},[])
 useEffect(()=>{
 const el=log.current
 if(!el)return
 atBottom.current=true
 const stick=()=>{if(atBottom.current)el.scrollTop=el.scrollHeight}
 const observer=new ResizeObserver(stick)
 observer.observe(el);stick()
 return ()=>observer.disconnect()
 },[s.active,ready])
 useEffect(()=>{const el=log.current;if(el&&atBottom.current)el.scrollTop=el.scrollHeight},[d.lines.length])
 useEffect(()=>{show('');say('')},[s.active])
 function update(p:Partial<Data>){
 const next={...d,...p}
 const payload=JSON.stringify(next)
 if(payload.length>1999000){say('记录已满，请清空后继续');return}
 set(next);api('roomSave',{text:payload}).catch(()=>say('本次更改保存失败'))
 }
 function append(kind:string,text:string,by='',name='我'){
 update({lines:[...d.lines,{kind,text,by,name,time:Date.now()}]})
 }
 const last=React.useMemo(()=>d.lines.map(x=>x.kind).lastIndexOf('议题'),[d.lines])
 const topic=d.lines[last]
 const selected=team.filter(a=>!target||target===a.id).sort((a,b)=>Number(b.label.toLowerCase()==='boss')-Number(a.label.toLowerCase()==='boss'))
 const context=share.slice().sort((a,b)=>a-b).map(i=>d.lines[i]).filter(Boolean).map(x=>x.name+'：'+x.text).join('\n')
 useEffect(()=>{
 if(!ready||!d.round||job?.round===d.round&&!job.running&&job.entries.length<=(d.received||0))return
 let live=true
 async function refresh(){
 const v:Mission=await api('bossState')
 if(!live||v.round!==d.round)return
 track(v)
 if(v.entries.length>(d.received||0)){
 const incoming=v.entries.slice(d.received||0).map(x=>({by:'auto',name:x.name,text:x.body,time:Date.now(),kind:x.step}))
 update({lines:[...d.lines,...incoming],received:v.entries.length})
 }
 }
 refresh().catch(()=>say('进度读取失败'))
 const timer=setInterval(()=>refresh().catch(()=>say('进度读取失败')),650)
 return ()=>{live=false;clearInterval(timer)}
 },[ready,d,job?.running])
 async function sendNow(text:string){
 if(!text.trim()||busy||running||!selected.length)return
 const body=[text.trim(),d.context&&'共享背景：'+d.context,context&&'引用材料：'+context].filter(Boolean).join('\n')
 if(body.length>4000||selected.length>10){say('请限制在 4000 字和 10 名成员内');return}
 atBottom.current=true;start(true)
 try{
 const v:Mission=await api('roomSend',{ids:selected.map(a=>a.id),text:body,label:d.mode})
 track(v)
 update({round:v.round,received:0,lines:[...d.lines,{by:'',name:'我',kind:d.mode,text:text.trim(),time:Date.now()}]})
 say('');type('');mark([])
 }catch{say('未启动，请检查是否已有任务执行中')}
 finally{start(false)}
 }
 function prompt(id:string,question=topic?.text){
 const a=team.find(x=>x.id===id),first=selected[0]?.id===id
 const guide=d.mode==='并行'?'独立提出方案和依据':d.mode==='评审'?(first?'提交方案或根据评审反馈修订':'找出方案风险并提出改进建议'):d.mode==='接力'?'承接选中的上轮内容，补充下一步成果':first?'为以下成员分配工作或汇总已有成果：'+team.map(m=>m.label).join('、'):'根据分工和所附指令交付你的部分'
 return [a?.task?'你的分工：'+a.task:'',guide,d.context&&'共享背景：'+d.context,context&&'引用材料：\n'+context,'本轮议题：'+question].filter(Boolean).join('\n')
 }
 const next=selected[(selected.indexOf(member!)+1)%selected.length]
 function avatar(name:string){return /[0-9]$/.test(name)?name.slice(0,1).toUpperCase()+name.slice(-1):name.slice(0,2).toUpperCase()}
 const messages=React.useMemo(()=>d.lines.slice(offset).map((x,k)=>{const i=k+offset;return <div key={i} className={x.by?'line':'line mine'}>{x.by&&<b className="face" data-tone={x.name.charCodeAt(x.name.length-1)%4}>{avatar(x.name)}</b>}<small><strong>{x.name}</strong>　{x.kind}　{new Date(x.time).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'})}</small><p>{x.text}</p>
 {i!==last&&<button className={share.includes(i)?'on':''} onClick={()=>mark(share.includes(i)?share.filter(j=>j!==i):[...share,i])}>{share.includes(i)?'✓ 已引用':'引用'}</button>}</div>}),[d.lines,share,offset,last])
 if(!ready)return <center>{msg||'读取群聊…'}<button onClick={exit}>返回</button></center>
 if(member)return <div className="room"><aside><button onClick={()=>run('hide')}>← 返回群聊</button><h3>{member.label}</h3>
 <div className="scroll">{topic&&selected.includes(member)?<><small>{progress[member.id]||'待填入草稿'} · 请核对内容</small><p>{prompt(member.id)}</p><button className="primary" onClick={async()=>{try{say(await api('draft',{id:member.id,text:prompt(member.id)}))}catch{say('请检查登录或缩短草稿至 12000 字内')}}}>填入当前账号</button></>:<p>本轮未指定此账号</p>}
 <p>在右侧手动发送，等回复完整后再读取。</p>
 {next&&next!==member&&<button onClick={()=>run('open',{id:next.id})}>切换到 {next.label} →</button>}
 <button onClick={async()=>{try{const text=await api('collect',{id:member.id});show(text);say(text?'核对来源和内容后再收录':'未识别到回复，可手动粘贴')}catch{say('请先登录 Muse')}}}>读取最近回复</button>
 <textarea rows={6} value={preview} maxLength={30000} onChange={e=>show(e.target.value)} placeholder="回复预览，也可手动粘贴"/>
 <button className="primary" disabled={!preview.trim()} onClick={()=>{append('回复',preview.trim(),member.id,member.label);show('');run('hide')}}>收进群聊</button></div><small>{msg}</small></aside>
 <main><header>{d.name}　/　{member.label}</header><nav>{s.error||'独立 Muse 会话 · 不自动发送'}<button onClick={()=>run('home')}>返回 Muse</button></nav></main></div>
 return <div className="room"><div className="bar"><strong><i>М</i> Muse Team</strong><span>团队协作　 /　 群聊工作台</span><button disabled={running} onClick={exit}>账号管理</button></div>
 <div className={"desk"+(details?"":" collapsed")}><div className="rail"><input placeholder="搜索账号" value={search} onChange={e=>find(e.target.value)}/>
 <h3 className="groupname">#　{d.name}　{team.length}</h3><small>群成员</small>
 {team.filter(a=>a.label.includes(search)).map((a,i)=><button disabled={running} className="person" key={a.id} onClick={()=>run('open',{id:a.id})}><b data-tone={a.label.charCodeAt(a.label.length-1)%4}>{avatar(a.label)}</b><span>{a.label}<small>{a.task||'Muse 网页'}</small></span>›</button>)}
 <small>选择成员可查看原会话。</small></div>
 <div className="dialog"><header><span>{d.name}　({team.length})</span><button onClick={()=>{type('');mark([]);to('');say('输入新的议题后开始下一轮')}}>新议题</button><button className="detailBtn" aria-expanded={details} onClick={()=>toggle(!details)}>{details?"收起详情":"群聊详情"}</button></header>
 <div className="history" ref={log} onScroll={e=>{const el=e.currentTarget;atBottom.current=el.scrollHeight-el.scrollTop-el.clientHeight<48}}>{!d.lines.length&&<center><h2>开始团队讨论</h2>选择并行让大家各自回答，或选择指挥官自动分工。<br/>回复会自动显示在这里。</center>}
 {offset>0&&<button className="older" onClick={()=>{const el=log.current!,h=el.scrollHeight,y=el.scrollTop;expand(limit+60);requestAnimationFrame(()=>{el.scrollTop=y+el.scrollHeight-h})}}>查看更早的消息 · 还有 {offset} 条</button>}{messages}</div>
 <div className="compose">
 <div className="chips phase"><span>{job?.phase||'就绪 · 发送后自动收取回复'}</span>{running&&<button onClick={()=>api('bossStop')}>停止</button>}
 {topic&&!d.round&&!running&&<button id="resume" onClick={()=>sendNow(topic.text)}>发送上条议题</button>}</div>
 <div className="chips states">{selected.map(a=><button disabled={running} key={a.id} data-done={job?.status?.[a.id]==='已回复'} onClick={()=>run('open',{id:a.id})}>{a.label} · {job?.status?.[a.id]||'待命'}</button>)}</div>
 <div className="chips">{modes.map(m=><button disabled={running} key={m} className={d.mode===m?'on':''} onClick={()=>update({mode:m})}>{m}</button>)}<select disabled={running} value={target} onChange={e=>to(e.target.value)}><option value="">@ 全体</option>{team.map(a=><option key={a.id} value={a.id}>@ {a.label}</option>)}</select></div>
 <textarea rows={2} maxLength={4000} onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing){e.preventDefault();sendNow(q)}}} placeholder="输入消息，Enter 发送，Shift + Enter 换行" value={q} onChange={e=>type(e.target.value)}/>
 <div className="chips"><span>{msg||(share.length?'已引用 '+share.length+' 条':'发送给 '+selected.length+' 位成员')}</span><button disabled={running||!q.trim()} onClick={()=>{append('结论',q.trim());type('')}}>记录结论</button><button className="primary" id="sendNow" disabled={running||busy||!q.trim()||!selected.length} onClick={()=>sendNow(q)}>发送　↑</button></div></div></div>
 <div className="rail" inert={running}><h3>群聊详情</h3><small>群名称</small><input maxLength={30} value={d.name} onChange={e=>update({name:e.target.value})}/>
 <h4>调整群成员 · {team.length}/10</h4>{all.map(a=><label key={a.id}><input type="checkbox" disabled={team.length>=10&&!d.ids.includes(a.id)} checked={d.ids.includes(a.id)} onChange={e=>{to('');update({ids:e.target.checked?[...d.ids,a.id]:d.ids.filter(v=>v!==a.id)})}}/> {a.label}</label>)}
 <h4>共享背景</h4><textarea rows={5} placeholder="会随消息发给本轮成员" maxLength={2000} value={d.context} onChange={e=>update({context:e.target.value})}/>
 <p>{d.mode==='并行'?'各成员同时收到消息，独立回答。':d.mode==='接力'?'按顺序传递前面成员的答复。':(selected[0]?.label||'首位成员')+(d.mode==='评审'?' 负责提案，其他成员评审。':' 负责分工和汇总。')}</p>
 <button onClick={()=>{if(confirm){update({lines:[],round:undefined,received:0});track(undefined);mark([])}ask(!confirm)}}>{confirm?'确认清空本地记录':'清空群聊记录'}</button>{confirm&&<button onClick={()=>ask(false)}>取消</button>}</div></div></div>
}


import {it,expect} from 'vitest'
import {Store} from '../src/main/store'
import {partition,validate} from '../src/shared/model'
function db(){
 const s=new Store(':memory:',v=>'enc:'+v,v=>v.slice(4))
 s.init('studio','example-owner')
 return s
}
it('creates one owner only and preserves the workspace',()=>{
 const s=db()
 expect(()=>s.init('other','owner')).toThrow()
 expect(s.state().owner).toBe('example-owner')
 expect(s.db.prepare('select role,name from Member').get()).toEqual({role:'owner',name:'enc:example-owner'})
})
it('keeps partition identity across rename and reorder',()=>{
 const s=db(),a=s.change('create','','A')!,b=s.change('create','','B')!
 s.change('rename',a,'A2')
 s.change('move',a,'',true)
 expect(s.list().map(x=>x.label)).toEqual(['B','A2'])
 expect(s.db.prepare('select partition from Account where id=?').pluck().get(a)).toBe('persist:muse-'+a)
 expect(partition(a)).not.toBe(partition(b))
})
it('disables, removes and audits accounts',()=>{
 const s=db(),id=s.change('create','','demo')!
 s.change('toggle',id)
 expect(s.list()[0].status).toBe('disabled')
 s.change('remove',id)
 expect(s.list()).toHaveLength(0)
 expect(s.db.prepare('select action from AuditEvent order by id').pluck().all()).toEqual(['init','create','toggle','remove'])
})
it('rejects malformed IPC',()=>{
 expect(()=>validate('create',{label:'  '})).toThrow()
 expect(()=>validate('list',{owner:'x'})).toThrow()
 expect(()=>validate('open',{id:'../foo'})).toThrow()
 expect(()=>validate('remove',{id:'bad',flag:true})).toThrow()
 expect(()=>validate('create',{label:'J2'})).not.toThrow()
})
import {allowedNavigation} from '../src/shared/navigation'
it('allows the Muse sign-in redirect cycle only on approved origins',()=>{
 for(const host of ['www.facebook.com','www.instagram.com']){
 expect(allowedNavigation('https://'+host+'/aymh/redirect-cycle/?test=1')).toBe(true)
 expect(allowedNavigation('https://'+host+'/')).toBe(false)
 }
 expect(allowedNavigation('https://auth.meta.com/login/')).toBe(true)
 expect(allowedNavigation('https://auth.meta.com.example.org/login/')).toBe(false)
 expect(allowedNavigation('https://auth.muse.ai/aymh/')).toBe(true)
 for(const url of ['https://auth.muse.ai.example.org','http://auth.muse.ai','https://muse.ai:8443','file:///x','invalid'])expect(allowedNavigation(url)).toBe(false)
})
it('stores encrypted assignments and rejects duplicate team IDs',()=>{
 const s=db(),id=s.change('create','','A')!
 s.assign(id,'review','doing')
 expect(s.list()[0]).toMatchObject({task:'review',stage:'doing'})
 expect(s.db.prepare('select task from TeamAssignment').pluck().get()).toBe('enc:review')
 expect(()=>validate('group',{ids:[id,id]})).toThrow()
 expect(()=>validate('fill',{text:' '})).toThrow()
 s.change('remove',id)
 expect(s.db.prepare('select count(*) from TeamAssignment').pluck().get()).toBe(0)
})
it('round trips an encrypted local discussion',()=>{
 const s=db()
 s.saveRoom('{"name":"local"}')
 expect(s.loadRoom()).toBe('{"name":"local"}')
 expect(s.db.prepare('select payload from Room').pluck().get()).toBe('enc:{"name":"local"}')
 expect(()=>validate('collect',{id:'unknown'})).toThrow()
})
import {brief} from '../src/shared/brief'
it('routes the plan to workers and all contributions to the lead',()=>{
 const j={ids:['a','b','c'],goal:'产品',roles:{b:'设计'},started:true,results:['计划','设计稿']}
 expect(brief(j,['A','B','C'])).toContain('计划')
 expect(brief(j,['A','B','C'])).not.toContain('设计稿')
 j.results.push('评审稿')
 const result=brief(j,['A','B','C'])
 expect(result).toContain('设计稿')
 expect(result).toContain('评审稿')
 const s=db()
 s.flow(JSON.stringify(j))
 expect(JSON.parse(s.flow())).toEqual(j)
})
import {coordinate} from '../src/shared/mission'
it('Boss dispatches, peers review one another and results return to Boss',async()=>{
 const calls:string[]=[]
 const group=['Boss','A','B','C'].map(label=>({id:label,label,status:'active'}))
 await coordinate(group,'goal',async(a,step,text)=>{calls.push(text);return a.label+'-'+step})
 expect(calls).toHaveLength(8)
 expect(calls[1]).toContain('Boss-拆解任务')
 expect(calls[4]).toContain('B-执行分工')
 expect(calls[6]).toContain('A-执行分工')
 for(const id of ['A','B','C'])expect(calls[7]).toContain(id+'-交叉评审')
})
import {dispatch} from '../src/shared/mission'
it('routes a direct mention and review or relay in the same room',async()=>{
 const team=['A','B'].map(label=>({id:label,label,status:'active'}))
 for(const mode of ['评审','接力','指挥官'] as const){
 const prompts:string[]=[]
 await dispatch(mode,mode==='指挥官'?team.slice(0,1):team,'test',async(a,k,p)=>{prompts.push(p);return '交付-'+a.label})
 expect(prompts.length).toBe(mode==='评审'?3:mode==='接力'?2:1)
 if(prompts.length>1)expect(prompts[1]).toContain('交付-A')
 }
})
it('allows 10 participants and limits each execution wave to 3',async()=>{
 const s=db()
 for(let i=0;i<10;i++)s.change('create','','Example '+i)
 const team=s.list(),ids=team.map(a=>a.id)
 validate('roomSend',{ids,text:'demo',label:'并行'})
 validate('bossStart',{ids,text:'demo'})
 expect(()=>validate('bossStart',{ids:[...ids,s.change('create','','Extra')!],text:'demo'})).toThrow()
 let peak=0,count=0,total=0
 await coordinate(team,'sample',async a=>{
 total++;peak=Math.max(peak,++count)
 await new Promise(r=>setTimeout(r,10))
 count--;return a.label
 })
 expect(peak).toBe(3);expect(total).toBe(20)
})

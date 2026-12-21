export const ops=['roomSend','bossStart','bossState','bossStop','prepare','flowLoad','flowSave','roomLoad','roomSave','draft','collect','group','assign','fill','list','init','create','rename','toggle','remove','move','open','hide','home','reload','privacy'] as const
export type Op=typeof ops[number]
export type Args={ids?:string[],text?:string,stage?:string,id?:string,label?:string,owner?:string,flag?:boolean}
export type Account={task?:string,stage?:string,id:string,label:string,status:string}
export type State={group:string[],workspace:string,owner:string,accounts:Account[],active:string,privacy:boolean,error?:string}
export function partition(id:string){
 if(!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(id))throw Error('无效账号')
 return 'persist:muse-'+id
}
export function validate(op:Op,a:Args){
 if(!ops.includes(op)||!a||Object.getPrototypeOf(a)!==Object.prototype)throw Error('请求无效')
 const fields:Record<Op,string[]>={roomSend:["ids","text","label"],bossStart:["ids","text"],bossState:[],bossStop:[],prepare:["id","text"],flowLoad:[],flowSave:["text"],roomLoad:[],roomSave:["text"],draft:["id","text"],collect:["id"],group:["ids"],assign:["id","text","stage"],fill:["text"],list:[],init:['label','owner'],create:['label'],rename:['id','label'],toggle:['id'],remove:['id','flag'],move:['id','flag'],open:['id'],hide:[],home:[],reload:[],privacy:['flag']}
 const keys=fields[op]
 if(Object.keys(a).length!==keys.length)throw Error('参数错误')
 for(const key of keys){
 const v=a[key as keyof Args]
 if(key==='ids'){
 if(!Array.isArray(v)||v.length<(op==="roomSend"?1:2)||v.length>(op==="roomSend"?6:4)||new Set(v).size!==v.length)throw Error()
 for(const id of v){if(typeof id!=='string')throw Error();partition(id)}
 }else if(key==='text'){
 if(typeof v!=='string'||v.length>((op==='roomSave'||op==='flowSave')?2000000:op==='assign'?160:(op==='draft'||op==='prepare')?12000:4000)||v.includes('\0')||(op==='fill'||(op==='draft'||op==='prepare'))&&!v.trim())throw Error()
 }else if(key==='stage'){
 if(typeof v!=='string'||!['todo','doing','blocked','done'].includes(v))throw Error()
 }else if(key==='flag'){if(typeof v!=='boolean')throw Error('参数错误')}
 else if(typeof v!=='string'||!v.trim()||v.length>40||/[\x00-\x1f]/.test(v))throw Error('请填写有效名称')
 else if(key==='id')partition(v)
 }
}


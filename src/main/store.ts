import DB from 'better-sqlite3'
import {randomUUID} from 'node:crypto'
import {partition,type Account} from '../shared/model'
export class Store{
 db:DB.Database
 constructor(file:string,private enc:(x:string)=>string,private dec:(x:string)=>string){
 const db=this.db=new DB(file)
 db.pragma('journal_mode = WAL')
 db.pragma('foreign_keys = ON')
 if(!db.pragma('user_version',{simple:true}))db.transaction(()=>db.exec(`
 CREATE TABLE Member(id TEXT PRIMARY KEY,name TEXT,role TEXT,device_id TEXT,joined_at INTEGER);
 CREATE TABLE Workspace(id INTEGER PRIMARY KEY CHECK(id=1),name TEXT,owner TEXT REFERENCES Member(id),privacy INTEGER DEFAULT 0);
 CREATE TABLE Account(id TEXT PRIMARY KEY,label TEXT,partition TEXT UNIQUE,owner_member_id TEXT REFERENCES Member(id),proxy_json TEXT,timezone TEXT,status TEXT,sort_order INTEGER,last_used_at INTEGER);
 CREATE TABLE AuditEvent(id INTEGER PRIMARY KEY,actor_member_id TEXT,device TEXT,action TEXT,target TEXT,at INTEGER,detail_masked TEXT);
 PRAGMA user_version=1;`))()
 if(db.pragma('user_version',{simple:true})===1)db.transaction(()=>db.exec(`
 CREATE TABLE TeamAssignment(account_id TEXT PRIMARY KEY REFERENCES Account(id) ON DELETE CASCADE,task TEXT,stage TEXT,updated_at INTEGER);
 PRAGMA user_version=2;`))()
 if(db.pragma('user_version',{simple:true})===2)db.transaction(()=>db.exec(`
 CREATE TABLE Room(id INTEGER PRIMARY KEY CHECK(id=1),payload TEXT NOT NULL);
 PRAGMA user_version=3;`))()
 }
 mission(text?:string){
 this.db.exec('CREATE TABLE IF NOT EXISTS Mission(id INTEGER PRIMARY KEY CHECK(id=1),payload TEXT NOT NULL)')
 if(text!==undefined){this.db.prepare('INSERT OR REPLACE INTO Mission VALUES(1,?)').run(this.enc(text));return text}
 const value=this.db.prepare('SELECT payload FROM Mission').pluck().get() as string
 return value?this.dec(value):''
 }
 flow(text?:string){
 this.db.exec('CREATE TABLE IF NOT EXISTS Workflow(id INTEGER PRIMARY KEY CHECK(id=1),payload TEXT NOT NULL)')
 if(text!==undefined)this.db.prepare('INSERT OR REPLACE INTO Workflow VALUES(1,?)').run(this.enc(text))
 const value=this.db.prepare('SELECT payload FROM Workflow').pluck().get() as string
 return value?this.dec(value):''
 }
 saveRoom(text:string){
 this.db.prepare('INSERT OR REPLACE INTO Room VALUES(1,?)').run(this.enc(text))
 }
 loadRoom(){
 const value=this.db.prepare('SELECT payload FROM Room WHERE id=1').pluck().get() as string
 return value?this.dec(value):''
 }
 assign(id:string,text:string,stage:string){
 this.db.transaction(()=>{
 this.db.prepare('INSERT OR REPLACE INTO TeamAssignment VALUES(?,?,?,?)').run(id,this.enc(text),stage,Date.now())
 this.audit('assignment.'+stage,id)
 })()
 }
 get ws(){return this.db.prepare('SELECT w.*,m.name AS who,m.device_id FROM Workspace w JOIN Member m ON w.owner=m.id').get() as any}
 audit(action:string,id:string){
 const w=this.ws
 this.db.prepare("INSERT INTO AuditEvent VALUES(NULL,?,?,?,?,?,'')").run(w.owner,w.device_id,action,id,Date.now())
 }
 init(label:string,name:string){
 this.db.transaction(()=>{
 if(this.ws)throw Error('已初始化')
 const id=randomUUID()
 this.db.prepare("INSERT INTO Member VALUES(?,?,'owner',?,?)").run(id,this.enc(name),randomUUID(),Date.now())
 this.db.prepare('INSERT INTO Workspace VALUES(1,?,?,0)').run(this.enc(label),id)
 this.audit('init',id)
 })()
 }
 list(){
 return (this.db.prepare('SELECT id,label,status,task,stage FROM Account LEFT JOIN TeamAssignment ON account_id=id ORDER BY sort_order,Account.rowid').all() as Account[]).map(a=>({...a,task:a.task?this.dec(a.task):"",stage:a.stage||"todo",label:this.dec(a.label)}))
 }
 state(active=''){
 const w=this.ws
 return {workspace:w?this.dec(w.name):'',owner:w?this.dec(w.who):'',privacy:!!w?.privacy,accounts:this.list(),active}
 }
 change(op:string,id:string,label='',flag=false){
 return this.db.transaction(()=>{
 const list=this.list(),i=list.findIndex(a=>a.id===id)
 if(!this.ws||op!=='create'&&i<0)throw Error('账号不存在')
 if(op==='create'){
 id=randomUUID()
 this.db.prepare("INSERT INTO Account VALUES(?,?,?,?,NULL,?,'auth_expired',(SELECT coalesce(max(sort_order),0)+1 FROM Account),NULL)").run(id,this.enc(label),partition(id),this.ws.owner,Intl.DateTimeFormat().resolvedOptions().timeZone)
 }else if(op==='remove')this.db.prepare('DELETE FROM Account WHERE id=?').run(id)
 else if(op==='rename')this.db.prepare('UPDATE Account SET label=? WHERE id=?').run(this.enc(label),id)
 else if(op==='toggle')this.db.prepare("UPDATE Account SET status=CASE WHEN status='disabled' THEN 'auth_expired' ELSE 'disabled' END WHERE id=?").run(id)
 else if(op==='move'){
 const j=i+(flag?1:-1)
 if(!list[j])return
 ;[list[i],list[j]]=[list[j],list[i]]
 list.forEach((a,k)=>this.db.prepare('UPDATE Account SET sort_order=? WHERE id=?').run(k,a.id))
 }else throw Error('未知操作')
 this.audit(op,id)
 return id
 })()
 }
}

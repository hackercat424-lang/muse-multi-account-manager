export function allowedNavigation(raw:string){
 try{
 const u=new URL(raw)
 if(u.protocol!=='https:'||u.port||u.username||u.password)return false
 if(['muse.ai','www.muse.ai','auth.muse.ai','auth.meta.com'].includes(u.hostname))return true
 return ['www.facebook.com','www.instagram.com'].includes(u.hostname)
   && u.pathname==='/aymh/redirect-cycle/'
 }catch{return false}
}

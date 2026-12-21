export type Job={ids:string[],goal:string,roles:Record<string,string>,results:string[],started:boolean}
export function brief(j:Job,names:string[]){
 const i=j.results.length
 const team=j.ids.map((id,n)=>names[n]+'：'+(j.roles[id]||'协作成员')).join('\n')
 const intro='目标：'+j.goal+'\n团队分工：\n'+team+'\n'
 if(!i)return intro+'你是负责人 '+names[0]+'。请按姓名分解任务，写清每人的交付物、约束及验收条件。'
 if(i<names.length)return intro+'你是 '+names[i]+'。请根据下面的计划完成自己负责的部分，直接交付成果并列出风险。\n负责人计划：\n'+j.results[0]
 return intro+'你是负责人 '+names[0]+'。对照原计划检查交付，解决分歧并输出最终成品和未完成项。\n'+j.results.map((r,k)=>(k?names[k]+' 的交付':'原计划')+'：\n'+r).join('\n')
}

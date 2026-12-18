import keys from './fields.json'
const fields=new Set(keys)
export const files=['dynamic12','pools13','balance14','desk15']
export function validate(data:any){
 const check=(v:any,depth=0)=>{
  if(depth>32)throw Error('depth')
  if(v===null||typeof v==='boolean'||(Number.isFinite(v)&&Math.abs(v)<1e9))return
  if(typeof v==='string'&&/^(?:20\d\d-\d\d-\d\d|gap|extra)$/.test(v))return
  if(Array.isArray(v)){for(const item of v)check(item,depth+1);return}
  if(typeof v!=='object')throw Error('type')
  for(const [k,item] of Object.entries(v)){
   if(!fields.has(k))throw Error('unknown field '+k)
   if(k==='id'&&![7745,6028,8958,9493,8471].includes(item as number))throw Error('shop')
   check(item,depth+1)
  }
 }
 if(Object.keys(data).sort().join()!==[...files,'last'].sort().join())throw Error('keys')
 for(const k of [...files,'last'])check(data[k])
 for(const k of files){
  const a=data[k].days||data[k].results
  if(!Array.isArray(a)||!a.length||a.some(d=>typeof d.day!=='string'))throw Error(k)
 }
 if(!data.desk15.map?.polys?.length||data.desk15.days.length<4||data.desk15.days.some(d=>d.frames?.length!==24||!Number.isInteger(d.score?.n)||!Number.isInteger(d.score?.peakTP)||d.frames.some(x=>x.zones?.length!==8)))throw Error('desk')
 if(data.last&&(!data.last.frames?.length||!data.last.day||data.last.frames.some(x=>x.zones?.length!==8)))throw Error('last')
 return data
}

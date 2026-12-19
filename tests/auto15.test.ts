import {test,expect} from 'bun:test'
import {Database} from 'bun:sqlite'
import {save,read} from '../src/hex'
import {mergeRecovery,missing} from '../src/auto15'
import {archive} from '../publisher/archive15'
test('recovery preserves live events, skips future, retries stale, deduplicates',()=>{
 const db=new Database(':memory:')
 db.exec('CREATE TABLE hex_cache(k TEXT PRIMARY KEY,payload TEXT)')
 const day='2026-12-18',now=Date.parse(day+'T14:45:30+03:00')
 const live=[{t:840,status:'ok',decision:{t:840,n:2}},{t:855,status:'vpn'}]
 save(db,'live15/'+day,live)
 const frames=[840,855,870,885,900].map(t=>({t,n:1}))
 const data={orders:[{parts:[{ready:850}]}],last:855}
 expect(missing(db,day,now)).toEqual([855,870,885])
 expect(mergeRecovery(db,day,frames,data,now)).toBe(1)
 expect(mergeRecovery(db,day,frames,{...data,last:900},now)).toBe(2)
 expect(mergeRecovery(db,day,frames,data,now)).toBe(0)
 expect(read(db,'live15/'+day)).toEqual(live)
 expect(archive(db)?.frames.map(f=>[f.t,f.actual,f.n])).toEqual([[840,true,2],[855,false,1],[870,false,1],[885,false,1]])
 save(db,'live15/'+day,[...live,{status:'ok',t:855,decision:{t:855,n:8}}])
 expect(archive(db)?.frames[1].n).toBe(8)
 db.close()
})

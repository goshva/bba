import {readFileSync} from 'node:fs'
import {join} from 'node:path'
export const files=['dynamic12','pools13','balance14','desk15']
export function validateBundle(data:any){
 if(!data||typeof data!=='object'||Array.isArray(data))throw Error('bundle: object expected')
 const known=['hex_cache','pilot_evidence','daily_observations','geoheat_cache','shops','zones','slots','schema_migrations','source_audit','spatial_audit']
 const keys=Object.keys(data).sort().join()
 if(keys!==known.sort().join())throw Error('bundle: tables '+keys)
 for(const t of known){
  if(!Array.isArray(data[t]))throw Error('bundle: '+t+' array')
  if(data[t].length>200000)throw Error('bundle: '+t+' too large')
 }
 for(const r of data.hex_cache||[]){if(typeof r?.k!=='string'||typeof r?.payload!=='string')throw Error('bundle: hex_cache row')}
 for(const r of data.pilot_evidence||[]){if(typeof r?.day!=='string'||typeof r?.kind!=='string'||typeof r?.payload!=='string')throw Error('bundle: pilot_evidence row')}
 for(const r of data.daily_observations||[]){if(typeof r?.shop_no!=='string'||typeof r?.date!=='string')throw Error('bundle: daily row')}
 for(const r of data.geoheat_cache||[]){if(typeof r?.snapshot!=='string')throw Error('bundle: geoheat row')}
 return true
}
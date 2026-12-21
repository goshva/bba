import type { Database } from 'bun:sqlite';
import { shops } from './superset';

type Point=[number,number];
type Zone={minutes:number,polygons:Point[][][]};
type Store={id:string,name:string,type:string,address:string,point:Point,zones:Zone[]};
type Snapshot={updatedAt:number,stores:Store[]};
const ids=shops.map(String);
const origin='https://geoheat.int.vkusvill.ru';
const point=(p:any):p is Point=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite)
  && Math.abs(p[0])<=180 && Math.abs(p[1])<=90;
const label=(s:unknown)=>typeof s==='string'?s.trim().slice(0,200):'';

function normalize(details:any,zones:any,selected=ids):Store[]{
  if(!Array.isArray(details?.stores)||zones?.type!=='FeatureCollection'||!Array.isArray(zones.features)) throw Error();
  const stores=new Map<string,Store>();
  for(const s of details.stores){
    const id=String(s.store_id);
    if(!selected.includes(id)) continue;
    if(stores.has(id)||!point(s.coordinates)) throw Error();
    stores.set(id,{id,name:label(s.store_name),type:label(s.type),address:label(s.address),point:s.coordinates,zones:[]});
  }
  for(const f of zones.features){
    const store=stores.get(String(f.properties?.store_number));
    if(!store) continue;
    const match=/^([1-9]\d{0,2})_min$/.exec(f.properties.zone_type);
    if(!match) continue;
    const g=f.geometry;
    const polygons=g?.type==='Polygon'?[g.coordinates]:g?.type==='MultiPolygon'?g.coordinates:null;
    if(!Array.isArray(polygons)||!polygons.length||!polygons.every(p=>Array.isArray(p)&&p.length&&
      p.every(r=>Array.isArray(r)&&r.length>=4&&r.every(point)))) throw Error();
    store.zones.push({minutes:Number(match[1]),polygons});
  }
  return selected.flatMap(id=>stores.get(id)??[]);
}

export function readGeoheat(db:Database):Snapshot|null{
  const row=db.query('SELECT snapshot FROM geoheat_cache WHERE id=1').get() as {snapshot:string}|null;
  return row?JSON.parse(row.snapshot):null;
}

export type PolygonCheck=(stage:string,body:{from:string,to:string,store_ids:string[],check_type:'online',
  polygon:{type:'Polygon',coordinates:Point[][]}})=>Promise<any>;
export type AuditLayers=(snapshot:Snapshot,get:(stage:string,path:string)=>Promise<any>,polygon?:PolygonCheck)=>Promise<void>;
export async function refreshGeoheat(db:Database,env:Record<string,string|undefined>=Bun.env,
  send:(url:string,options:RequestInit)=>Promise<Response>=fetch,audit?:AuditLayers,timeoutMs=audit?70000:40000,selected=ids){
  const http:Record<string,number>={};
  let stage='config';
  try{
    const email=env.GEOHEAD_LOGIN,password=env.GEOHEAD_PASS;
    if(!email||!password) throw Error();
    const headers=new Headers({Accept:'application/json','Content-Type':'application/json',Origin:origin,Referer:origin+'/login'});
    const signal=AbortSignal.timeout(timeoutMs);
    async function request(step:string,path:string,body?:string){
      stage=step;
      const response=await send(origin+path,{method:body?'POST':'GET',headers:new Headers(headers),body,redirect:'manual',signal});
      http[step]=response.status;
      if(!response.ok) throw Object.assign(Error(),{status:response.status});
      return response.json() as Promise<any>;
    }
    const token=(await request('login','/api/v1/auth/login',JSON.stringify({email,password})))?.access_token;
    if(typeof token!=='string'||!token||/[;\s]/.test(token)) throw Error();
    headers.set('Cookie','accessToken='+token);
    headers.set('Authorization','Bearer '+token);
    const filter='?store_numbers='+selected.join(',');
    const details=await request('stores','/api/v1/stores/details'+filter);
    const zones=await request('zones','/api/v1/delivery-zones'+filter);
    stage='schema';
    const snapshot={updatedAt:Date.now(),stores:normalize(details,zones,selected)};
    stage='sqlite';
    if(selected===ids)db.query('INSERT OR REPLACE INTO geoheat_cache(id,snapshot) VALUES(1,?)').run(JSON.stringify(snapshot));
    if(audit) await audit(snapshot,(stage,path)=>request(stage,path),
      (stage,body)=>request(stage,'/api/v1/stores/polygon-metrics',JSON.stringify(body)));
    return {ok:true,stage:'ready',http};
  }catch{
    return {ok:false,stage,http};
  }
}

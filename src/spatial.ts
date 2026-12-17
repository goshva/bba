import type {Database} from 'bun:sqlite';
import {refreshGeoheat,type AuditLayers} from './geoheat';
import {probe,shops,yesterday} from './superset';

type CheckRow={
  id:string;
  online?:number;
  inside?:number;
  west?:number;
  east?:number;
  cell?:number;
  delivered?:number;
};
function count(value:unknown){
  if(typeof value==='string' && /^\d+$/.test(value)) value=Number(value);
  return typeof value==='number' && Number.isSafeInteger(value) && value>=0?value:undefined;
}

// Geoheat's polygon form sends the day following the selected date as "to".
export function spatialWindow(now=Date.now()){
  return {from:yesterday(now-86400000),to:yesterday(now)};
}

export function spatialSample(period:ReturnType<typeof spatialWindow>){
  const rows:CheckRow[]=[];
  const inspect:AuditLayers=async(snapshot,_get,polygon)=>{
    if(!polygon)throw Error();
    for(const store of snapshot.stores){
      if(store.type!=='Даркстор'||!shops.includes(Number(store.id)))continue;
      const [x,y]=store.point;
      const id=store.id;
      const row:CheckRow={id};
      rows.push(row);
      async function sample(key:'inside'|'west'|'east'|'cell',left:number,right:number,halfHeight=.005){
        const low=y-halfHeight,high=y+halfHeight;
        const result=await polygon!(key+id,{...period,store_ids:[id],check_type:'online',
          polygon:{type:'Polygon',coordinates:[[[left,low],[right,low],[right,high],[left,high],[left,low]]]}});
        const data=result?.stores?.[id];
        const total=count(data?.order_count),part=count(data?.polygon_order_count);
        if(total===undefined||part===undefined||part>total) return;
        if(key==='inside')row.online=total;
        if(row.online===total)row[key]=part;
      }
      await sample('inside',x-.01,x+.01);
      if(id==='7745' && row.inside!==undefined){
        await sample('west',x-.01,x);
        await sample('east',x,x+.01);
        await sample('cell',x-.0016,x+.0016,.0009);
      }
    }
  };
  return {inspect,rows};
}

export function readSpatial(db:Database){
  const row=db.query('SELECT report FROM spatial_audit WHERE id=1').get() as {report:string}|null;
  return row?JSON.parse(row.report):null;
}

export async function runSpatial(db:Database){
  const period=spatialWindow();
  const {inspect,rows}=spatialSample(period);
  const delivered=new Map<string,number>();
  const compare=()=>probe(Bun.env,fetch,false,{day:period.from,ids:shops,save:results=>{
      for(const row of results){
        const n=count(row.qty_orders_delivered);
        if(n!==undefined)delivered.set(String(row.shopno),n);
      }
    }});
  const previous=readSpatial(db);
  const reuse=previous?.day===period.from && previous.geo.ok && !previous.superset.ok
    && Date.now()-previous.checkedAt<600000;
  if(reuse) rows.push(...previous.rows);
  const [geo,first]=await Promise.all([reuse?previous.geo:refreshGeoheat(db,Bun.env,fetch,inspect),compare()]);
  // Retry only when the failed step received no HTTP response.
  const retry=['login','dataset','csrf','chart'].includes(first.stage) && first.http[first.stage]===undefined;
  const ss=retry ? await compare() : first;
  for(const row of rows)row.delivered=delivered.get(row.id);
  const report={day:period.from,checkedAt:reuse?previous.checkedAt:Date.now(),rows,geo,superset:{ok:ss.ok,http:ss.http,stage:ss.stage}};
  const preserve=previous?.day===period.from && previous.superset.ok && !ss.ok;
  if(geo.ok && !preserve && rows.some(r=>r.inside!==undefined)){
    db.query('INSERT OR REPLACE INTO spatial_audit(id,report) VALUES(1,?)').run(JSON.stringify(report));
  }
  return report;
}

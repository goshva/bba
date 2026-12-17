import {test,expect} from 'bun:test';
import {spatialChecks,layerChecks,counts} from '../src/audit';
import {shops} from '../src/superset';

const day='2026-12-15';
const columns=['shopno','geo','date_supply','id_courier','id_order','id_delivery_job'].map(column_name=>({column_name,type:'String'}));
const chart=async(_stage:string,body:any)=>{
  const q=body.queries[0];
  const row=Object.fromEntries(q.metrics.map((m:any)=>[m.label,m.label==='n_id_order'?102:1]));
  return {result:[{data:[{shopno:7745,...row,extra:'private-value'}]}]};
};

test('audit requests only five aggregate groups for one day and strips unknown response fields',async()=>{
  let body:any;
  const rows=await counts(async(stage,b)=>{body=b;return chart(stage,b)},day,3035,['id_order','geo']);
  expect(body.queries).toHaveLength(1);
  const q=body.queries[0];
  expect(q.columns).toEqual(['shopno']);
  expect(q.row_limit).toBe(5);
  expect(q.filters[0].val).toEqual(shops);
  expect(q.time_range).toContain(day);
  expect(q.time_range).toContain('+1, day');
  expect(q.metrics.every((m:any)=>m.aggregate==='COUNT_DISTINCT')).toBe(true);
  expect(rows).toEqual({'7745':{id_order:102,geo:1}});
});

test('missing fields, one geo string and denied 5431 do not invalidate 3035 evidence',async()=>{
  const audit=spatialChecks(day);
  const alt=['shopno','id_order','date_supply','latitude','longitude'].map(column_name=>({column_name}));
  await expect(audit.inspect({columns},async(stage,b)=>{
    if(stage==='counts5431')throw Error('denied');
    return chart(stage,b);
  },day,async()=>({result:{id:5431,columns:alt}}))).rejects.toThrow();
  expect(audit.rows()?.['7745'].id_order).toBe(102);
  expect(audit.rows()?.['8471']).toBeUndefined();
  expect(audit.fields.find(f=>f.key==='geo')?.status).toBe('review');
  expect(audit.fields.find(f=>f.key==='id_shift')?.status).toBe('missing');
  expect(audit.fields.find(f=>f.key==='id_delivery_job')?.status).toBe('review');
});

test('audit rejects out-of-scope shop, duplicates and null counts',async()=>{
  for(const rows of [[{shopno:1234,n_geo:1}],[{shopno:7745,n_geo:1},{shopno:7745,n_geo:1}],[{shopno:7745,n_geo:null}]]){
    await expect(counts(async()=>({result:[{data:rows}]}),day,3035,['geo'])).rejects.toThrow();
  }
});

test('layer audit scopes neighbors, keeps empty cells unconfirmed and isolates failed checks',async()=>{
  const geo=layerChecks(day);
  const calls:string[]=[];
  await geo.inspect({updatedAt:1,stores:[{id:'7745',type:'Даркстор',point:[37,55],address:'private-value',name:'test',zones:[]}]},async(stage,path)=>{
    calls.push(path);
    if(stage==='layers')return {custom_layers:[{name:'private-value',status:'READY'}]};
    if(stage==='neighbors')return {features:[1,2,3,4].map(store_id=>({properties:{store_id,type:'ВкусВилл'}}))};
    if(stage==='iso')throw Error('private-value');
    return {features:[]};
  });
  expect(calls).toContain('/api/v1/delivery-zones?store_numbers=1,2,3');
  expect(calls.some(p=>p.includes('from='+day+'&to='+day))).toBe(true);
  expect(geo.fields.find(f=>f.key==='iso')?.status).toBe('unchecked');
  expect(geo.fields.find(f=>f.key==='cells')?.status).toBe('review');
  expect(JSON.stringify(geo)).not.toContain('private-value');
});

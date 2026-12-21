import {test,expect} from 'bun:test';
import {openDatabase} from '../src/db';
import {readGeoheat,refreshGeoheat} from '../src/geoheat';

const config={GEOHEAD_LOGIN:'example',GEOHEAD_PASS:'private-value'};
const stores=[
  {store_id:'6028',type:'Даркстор',coordinates:[37,55],extra:'private-value'},
  {store_id:'8471',type:'Микромаркет',coordinates:[37,56]},
  {store_id:'1111',type:'Другое',coordinates:[35,55]}
];
const polygon=[[[37,55],[37,56],[38,56],[37,55]]];
const feature={properties:{store_number:'6028',zone_type:'15_min'},geometry:{type:'MultiPolygon',coordinates:[polygon]}};
function transport(calls:string[],features:unknown[]){
  const responses=[{access_token:'private-value'},{stores},{type:'FeatureCollection',features}];
  return async(url:string,options:RequestInit)=>{
    calls.push(options.method+' '+new URL(url).pathname+new URL(url).search);
    return Response.json(responses.shift());
  };
}

test('Geoheat restricts the store list and caches only map fields, preserving empty zones',async()=>{
  const db=openDatabase(':memory:');
  const calls:string[]=[];
  const result=await refreshGeoheat(db,config,transport(calls,[feature]));
  expect(result.ok).toBe(true);
  expect(calls).toEqual(['POST /api/v1/auth/login','GET /api/v1/stores/details?store_numbers=7745,6028,8958,8471,9493','GET /api/v1/delivery-zones?store_numbers=7745,6028,8958,8471,9493']);
  const snapshot=readGeoheat(db)!;
  expect(snapshot.stores.map(s=>s.id)).toEqual(['6028','8471']);
  expect(snapshot.stores[0].zones).toEqual([{minutes:15,polygons:[polygon]}]);
  expect(snapshot.stores[1].type).toBe('Микромаркет');
  expect(snapshot.stores[1].zones).toEqual([]);
  expect(JSON.stringify({snapshot,result})).not.toContain('private-value');
  db.close();
});

test('Geoheat preserves the last snapshot on authorization or geometry failure',async()=>{
  const db=openDatabase(':memory:');
  await refreshGeoheat(db,config,transport([],[feature]));
  const before=readGeoheat(db);
  const failure=await refreshGeoheat(db,config,async()=>new Response('private-value',{status:401}));
  expect(failure).toEqual({ok:false,stage:'login',http:{login:401}});
  const malformed=await refreshGeoheat(db,config,transport([],[{...feature,geometry:null}]));
  expect(malformed.stage).toBe('schema');
  expect(readGeoheat(db)).toEqual(before);
  db.close();
});
test('a user-selected shop has its own source filter and preserves the reference snapshot',async()=>{
  const db=openDatabase(':memory:');
  try{
    await refreshGeoheat(db,config,transport([],[feature]));
    const before=readGeoheat(db);
    const calls:string[]=[];
    const result=await refreshGeoheat(db,config,transport(calls,[feature]),async snapshot=>{
      expect(snapshot.stores.map(s=>s.id)).toEqual(['1111']);
      expect(snapshot.stores[0].zones).toEqual([]);
    },10000,['1111']);
    expect(result.ok).toBe(true);
    expect(calls.slice(1).every(path=>path.endsWith('store_numbers=1111'))).toBe(true);
    expect(readGeoheat(db)).toEqual(before);
  }finally{db.close()}
});

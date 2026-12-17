import { expect, test } from 'bun:test';
import { probe } from '../src/superset';

const env={SUPERSET_URL:'https://example.invalid',SUPERSET_USERNAME:'sample',SUPERSET_PASSWORD:'private-value'};
const dataset={result:{id:3035,columns:['date_supply','shopno','geo','order_slot','unknown'].map(column_name=>({column_name})),
  metrics:[{metric_name:'qty_orders_delivered'}]}};

test('DDS login, dataset, CSRF, one bounded grouped query, safe report',async()=>{
  const paths:string[]=[];
  let query:any, authenticated=false, protectedPost=false;
  const report=await probe(env,async(url,init)=>{
    paths.push(url.pathname);
    const headers=new Headers(init.headers);
    if(paths.length===1) return Response.json({access_token:'private-value'});
    if(paths.length===2){
      authenticated=headers.get('Authorization')==='Bearer private-value';
      return Response.json(dataset);
    }
    if(paths.length===3) return Response.json({result:'private-value'},{headers:{'Set-Cookie':'session=private-value; Secure'}});
    protectedPost=headers.get('X-CSRFToken')==='private-value' && headers.get('Cookie')==='session=private-value';
    query=JSON.parse(String(init.body));
    return Response.json({result:[{data:[{shopno:'7745',qty_orders_delivered:123}]}]});
  });
  expect(paths).toEqual(['/api/v1/security/login','/api/v1/dataset/3035','/api/v1/security/csrf_token/','/api/v1/chart/data']);
  expect(authenticated && protectedPost).toBe(true);
  expect(query.datasource.id).toBe(3035);
  expect(query.queries).toHaveLength(1);
  const q=query.queries[0];
  expect(q.columns).toEqual(['shopno']);
  expect(q.row_limit).toBe(5);
  expect(q.filters[0]).toEqual({col:'shopno',op:'IN',val:[7745,6028,8958,8471,9493]});
  expect(q.filters[1].val).toBe(q.time_range);
  expect(q.time_range).toContain('+1, day');
  expect(report.ok).toBe(true);
  expect(report.found).toEqual([7745]);
  expect(report.tested).toEqual(['qty_orders_delivered']);
  expect(report.columns).toContain('geo');
  expect(JSON.stringify(report)).not.toMatch(/unknown|private-value|"qty_orders_delivered":123/);
});

test('missing configuration or insecure URL sends nothing',async()=>{
  let calls=0;
  for(const config of [{},{...env,SUPERSET_URL:'http://example.invalid'}]){
    expect((await probe(config,async()=>{calls++;return new Response()})).stage).toBe('config');
  }
  expect(calls).toBe(0);
});

test('401 stops login without retry or error body disclosure',async()=>{
  let calls=0;
  const report=await probe(env,async()=>{calls++;return Response.json({error:'private-value'},{status:401})});
  expect(calls).toBe(1);
  expect(report.ok).toBe(false);
  expect(report.http).toEqual({login:401});
  expect(JSON.stringify(report)).not.toContain('private-value');
});

test('JWT skips login and a dataset denial blocks chart access',async()=>{
  const report=await probe({...env,SUPERSET_ACCESS_TOKEN:'sample'},async()=>new Response(null,{status:403}));
  expect(report.http).toEqual({dataset:403});
  expect(report.ok).toBe(false);
});

test('HTTP 200 alone does not confirm access and network failures have no HTTP status',async()=>{
  const html=await probe(env,async()=>new Response('<html>sign in</html>'));
  expect(html.ok).toBe(false);
  expect(html.http).toEqual({login:200});
  const failed=await probe(env,async()=>{throw new Error('private-value')});
  expect(failed.http).toEqual({});
  expect(JSON.stringify(failed)).not.toContain('private-value');
});

test('8471 lookup is optional, limited to a single shop number and distinguishes empty results',async()=>{
  let body:any;
  const responses=[dataset,{result:'example'},{result:[{data:[]}]},{result:[{data:[]}]}];
  const result=await probe({...env,SUPERSET_ACCESS_TOKEN:'example'},async(_,init)=>{
    if(init.body) body=JSON.parse(String(init.body));
    return Response.json(responses.shift());
  },true);
  expect(result.lookup).toBe('no_rows');
  expect(result.tested).toEqual([]);
  expect(body.queries).toEqual([{columns:['shopno'],filters:[{col:'shopno',op:'IN',val:[8471]}],row_limit:1}]);
});

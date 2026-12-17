import {expect,test} from 'bun:test';
import {spatialSample,spatialWindow} from '../src/spatial';

const period={from:'2026-12-14',to:'2026-12-15'};
const snapshot={updatedAt:1,stores:['7745','8471','9999'].map(id=>({
  id,type:id==='8471'?'Микромаркет':'Даркстор',name:'',address:'',point:[37,55] as [number,number],zones:[]
}))};

test('Geoheat polygon date upper bound is exclusive and Moscow-local',()=>{
  expect(spatialWindow(Date.parse('2026-12-15T21:00:00Z'))).toEqual(period);
  expect(spatialWindow(Date.parse('2026-12-15T20:59:59Z'))).toEqual({from:'2026-12-13',to:'2026-12-14'});
});

test('pilot split uses adjacent rectangles and the selected store only',async()=>{
  const {inspect,rows}=spatialSample(period);
  const calls:any[]=[];
  await inspect(snapshot,async()=>null,async(_,body)=>{
    calls.push(body);
    return {stores:{7745:{polygon_order_count:[7,0,7,2][calls.length-1],order_count:10,extra:'private-value'}},
      total_polygon:{order_count:200}};
  });
  expect(calls.length).toBe(4);
  for(const body of calls){
    expect(body.store_ids).toEqual(['7745']);
    expect(body.check_type).toBe('online');
    expect(body.polygon.coordinates[0][0]).toEqual(body.polygon.coordinates[0][4]);
  }
  const [whole,west,east]=calls.map(c=>c.polygon.coordinates[0]);
  expect(west[1]).toEqual(east[0]);
  expect(west[0]).toEqual(whole[0]);
  expect(east[2]).toEqual(whole[2]);
  expect(rows).toEqual([{id:'7745',inside:7,online:10,west:0,east:7,cell:2}]);
});

test('missing or inconsistent store sample cannot become a zero or an area total',async()=>{
  for(const n of [null,undefined,-1,12,1.5]){
    const {inspect,rows}=spatialSample(period);
    await inspect(snapshot,async()=>null,async()=>({stores:{7745:{polygon_order_count:n,order_count:10}},total_polygon:{order_count:400}}));
    expect(rows).toEqual([{id:'7745'}]);
  }
});

import {test,expect} from 'bun:test';
import {runInNewContext} from 'node:vm';
import {grid,sampleOf,summary} from '../src/grid';

const center:[number,number]=[37,55];
const [box,...cells]=grid(center);

test('5x5 cells tile the entire square with shared vertices and ~200 m edges',()=>{
  expect(cells.length).toBe(25);
  expect(cells[0].ring[3]).toEqual(box.ring[3]);
  expect(cells[24].ring[1]).toEqual(box.ring[1]);
  for(const [i,{ring:r}] of cells.entries()){
    expect(r[4]).toEqual(r[0]);
    if(i%5<4)expect([r[1],r[2]]).toEqual([cells[i+1].ring[0],cells[i+1].ring[3]]);
    if(i<20)expect([r[0],r[1]]).toEqual([cells[i+5].ring[3],cells[i+5].ring[2]]);
    expect(Math.abs((r[1][0]-r[0][0])*63994-200)).toBeLessThan(0.1);
    expect(Math.abs((r[2][1]-r[1][1])*111324-200)).toBeLessThan(0.1);
  }
});

test('missing numbers are distinct from explicit zero and invalid counts fail closed',()=>{
  const read=(n:unknown)=>sampleOf({stores:{7745:{polygon_order_count:n,order_count:10,polygon_mean_delivery_time:null}}});
  expect(read(0)).toEqual({orders:0,online:10,minutes:null});
  expect(read('1').minutes).toBeNull();
  for(const v of [null,'',11,-1,1.1])expect(()=>read(v)).toThrow();
});

function fixture(){
  const sample=(orders:number,minutes:number)=>({orders,minutes,online:10});
  return {day:'2026-12-14',center,zones:[{minutes:30,polygons:[[box.ring]]}],zoneTime:1,started:1,updated:1,elapsed:100,
    samples:{total:sample(4,25),A1:sample(1,10),A2:sample(3,30)},
    requests:cells.slice(2).map(a=>({id:a.id,status:404,ms:100}))};
}
test('partial coverage retains missing cells, weights by orders and distinguishes an interrupted run',()=>{
  const run=fixture();
  expect(summary(run)).toMatchObject({checked:true,complete:false,loaded:2,sum:4,weighted:25,difference:0});
  run.samples.total.orders=5;
  expect(summary(run).difference).toBe(-1);
  run.requests.pop();
  expect(summary(run)).toMatchObject({checked:false,difference:null});
});
test('map shows only observed values and overlays the delivery polygon',async()=>{
  const source=await Bun.file(import.meta.dir+'/../public/grid.js').text();
  const draw=runInNewContext(source+'\ndemandMap',{geoColors:{30:'#2262ca'},number:String,esc:String});
  const svg=draw({...fixture(),areas:grid(center)});
  expect(svg.match(/data-cell=/g)).toHaveLength(25);
  expect(svg.match(/url\(#g-missing\)/g)).toHaveLength(23);
  expect(svg.match(/class="g-time"/g)).toHaveLength(2);
  expect(svg).toContain('data-zone="30"');
  expect(svg).not.toContain('NaN');
});

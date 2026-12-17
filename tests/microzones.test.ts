import {test,expect} from 'bun:test';
import {components,borders,propose} from '../src/microzones';
import {grid} from '../src/grid';
import {runInNewContext} from 'node:vm';

const center:[number,number]=[37,55];
const areas=grid(center);
const ids=areas.slice(1).map(a=>a.id);
function input(){
  const samples:Record<string,{orders:number,minutes:number|null,online:number}>={};
  const requests=[];
  for(const [i,id] of ids.entries()){
    if([1,4,7,8,11,15].includes(i))requests.push({id,status:404,ms:20});
    else samples[id]={orders:20,minutes:i+1,online:380};
  }
  samples.total={orders:380,minutes:null,online:380};
  return {samples,requests,center,day:'test',zones:[],started:0,updated:1,elapsed:1,zoneTime:1};
}
test('edge adjacency excludes diagonal and row wrap',()=>{
  expect(components([0,6,4,5,9])).toHaveLength(2);
  expect(components([4,5])).toHaveLength(2);
  expect(components([0,6])).toHaveLength(2);
});
test('boundary detector handles holes and excludes shared outside edges',()=>{
  const outer=areas[0].ring;
  const hole=areas[13].ring.map(([x,y]):[number,number]=>[(x+37)/2,(y+55)/2]);
  const zones=[{minutes:20,polygons:[[outer,hole]]}];
  expect(borders(areas[13].ring,zones)).toEqual([20]);
  expect(borders(areas[1].ring,zones)).toEqual([]);
});
test('partition covers the square, reports bridges and accounts only for measured cells',async()=>{
  const run=input(),plan=propose(run)!;
  expect(plan.groups).toHaveLength(3);
  expect(plan.parts.flatMap(p=>p.cells).sort()).toEqual(ids);
  expect(plan.parts.flatMap(p=>p.missing)).toHaveLength(6);
  expect(plan.parts.flatMap(p=>p.via).length).toBeGreaterThan(0);
  for(const p of plan.parts){
    const measured=p.cells.filter(k=>run.samples[k]);
    expect(components([...measured,...p.via].map(k=>ids.indexOf(k)))).toHaveLength(1);
    expect(p.orders).toBe(measured.length*20);
    expect(p.orders).toBeGreaterThanOrEqual(180);
    expect(p.orders).toBeLessThanOrEqual(220);
    expect(p.minutes).toBeCloseTo(measured.reduce((n,k)=>n+run.samples[k].minutes!,0)/measured.length);
  }
  const draw=runInNewContext((await Bun.file(import.meta.dir+'/../public/grid.js').text())+'\ndemandMap',{number:String,esc:String});
  const svg=draw({...run,areas,plan});
  expect(svg).toContain('stroke-linecap="round"');
  expect(svg.match(/url\(#g-missing\)/g)).toHaveLength(6);
  expect(svg).not.toContain('NaN');
});
test('unverified totals or interrupted runs suppress proposals',()=>{
  const run=input();
  run.samples.total.orders++;
  expect(propose(run)).toBeNull();
  run.samples.total.orders--;
  run.requests.pop();
  expect(propose(run)).toBeNull();
});

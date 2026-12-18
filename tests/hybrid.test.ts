import {test,expect} from 'bun:test';
import {inside,network,type Poly} from '../src/roads';
import {coverage,split,design,type Sample} from '../src/hybrid';
import {route} from '../src/compare11';
import {roster} from '../src/shifts';
const outer:Poly=[[[37,55],[37.02,55],[37.02,55.02],[37,55.02],[37,55]]];
test('arbitrary cuts cover the polygon without filling holes, overlaps are rejected',()=>{
 const shape=[...outer,[[37.001,55.001],[37.002,55.001],[37.002,55.002],[37.001,55.002],[37.001,55.001]]] as Poly;
 expect(inside([37.0015,55.0015],shape)).toBeFalse();
 const parts=split(shape,[37.01,55.01],1,0,0)!;
 expect(coverage([shape],parts).gap).toBeLessThan(1e-6);
 expect(()=>coverage([shape],[...parts,parts[0]])).toThrow();
 expect(()=>coverage([shape],[parts[0]])).toThrow();
});
test('one-way roads give different outbound and return paths',()=>{
 const elements:any[]=Array.from({length:11},(_,i)=>({type:'node',id:i,lon:37+i*.001,lat:55}));
 elements.push({type:'way',tags:{highway:'residential',oneway:'yes'},nodes:[0,1,2,3,4,5,6,7,8,9,10,0]});
 const net=network({osm3s:{timestamp_osm_base:'test'},elements},[37,55]);
 const a=net.access([37.001,55]),b=net.access([37.002,55]);
 expect(a.back).toBeGreaterThan(a.out);
 const matrix=net.matrix([a,b]);
 expect(matrix(a,b)).toBeLessThan(matrix(b,a));
});
test('return after the last stop holds the courier across slot boundaries',()=>{
 const stops=[{out:6,back:22},{out:3,back:19}] as Sample[];
 const r=route(stops,()=>4,3);
 expect(r.elapsed).toEqual([6,13]);
 expect(r.back).toBe(22);
 const job={at:100,travel:r.travel,returnTime:r.back,zone:0,count:2,sla:45,order:60};
 const s=roster([job,{...job,at:134}],[[]],15,true,false);
 expect(s.starts).toBe(2);expect(s.slots[1].returning).toBe(1);
});
test('B C D create connected arbitrary polygons with measured volumes',async()=>{
 const p:Sample[]=[];
 for(let i=0;i<20;i++)for(let j=0;j<20;j++){
  const x=(i-9.5)*.0627,y=(j-9.5)*.11132;
  p.push({x,y,p:[37.01+x/62.7,55.01+y/111.32],node:0,w:1,iso:5,snap:0,back:4,out:4,bx:x,by:y,slots:Array(12).fill(1),load:Array(12).fill(1)});
 }
 for(const m of ['B','C','D']){
  const z=await design({shape:[outer],center:[37.01,55.01],control:400,zones:[1,2]},p,m,async a=>p.filter(t=>inside(t.p,a)).length);
  expect(z).toHaveLength(2);expect(z[0].n+z[1].n).toBe(400);
  expect(coverage([outer],z.map(x=>x.poly)).overlap).toBeLessThan(1e-6);
 }
});

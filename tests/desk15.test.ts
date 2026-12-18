import {test,expect} from 'bun:test';
import {observe,frame,train,ticks} from '../src/desk15';
import {reserve} from '../src/replay15';
import {clock15,delay15,freshness} from '../src/live15';
const geo:any={points:[{km:1,w:1}],layouts:[0,1,2].map(()=>({polys:[[]],zone:[0],edges:[[]]}))};
const make=(id:string,opt={})=>({id,parts:[{created:910,ready:930,start:965,end:995,c:'c'+id,cancel:null,window:960,due:1020,distance:1,express:false,sla:45,...opt}]});
const model=train([make('c')]);
test('BBA15 ignores future starts, courier, cancellation, delivery and final outcome',()=>{
 const rows=[make('a'),make('b',{start:939,end:970})];
 const disturbed=[{...make('a',{start:null,end:null,c:null,cancel:962}),late:true},make('b',{start:939,end:1111}),make('x',{created:965,ready:980,start:985})];
 expect(frame(rows,960,geo,model)).toEqual(frame(disturbed,960,geo,model));
 expect(observe(rows,960).find(x=>x.id==='a')!.c).toBeNull();
});
test('BBA15 cancellation becomes visible at the event only',()=>{
 const a=[make('a',{cancel:961})];expect(observe(a,960)).toHaveLength(1);expect(observe(a,961)).toHaveLength(0);
});
test('BBA15 issue one incremental request after two observations',()=>{
 const x={...frame([make('a')],930,geo,model).decision,target:6};
 expect(reserve(x).call).toBe(0);expect(reserve(x,3,1).call).toBe(2);expect(reserve(x,5,6).call).toBe(0);
});
test('BBA15 clock boundaries and stale source',()=>{
 const a=Date.parse('2026-12-17T12:59:59Z');
 expect(clock15(a).t).toBe(945);expect(clock15(a+1000).t).toBe(960);
 expect(delay15(a)).toBe(2500);expect(ticks).toHaveLength(24);
 expect(freshness({orders:[make('x')]},960)).toBe(30);
});
test('BBA15 express separated and cap enforced',()=>{
 const a=Array.from({length:18},(_,i)=>make(String(i),{express:i===0,due:1100}));
 const x=frame(a,960,geo,model).decision;
 expect(x.pools.every(p=>p.n<=8&&(!p.express||p.n===1))).toBe(true);
 expect(x.pools.reduce((n,p)=>n+p.n,0)).toBe(18);
});

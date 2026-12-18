import {test,expect} from 'bun:test';
import {check} from '../src/shift-source';
import {roster,jobsFor,adjacency} from '../src/shifts';
import {runInNewContext} from 'node:vm';
const job=(at:number,zone=0)=>({at,zone,sla:45,order:60,travel:45,count:5});
const edges=[[1],[0,2],[1]];
test('return crosses the boundary and prevents premature dispatch',()=>{
 const s=roster([job(70),job(120,1),job(130,1)],edges,15,true,false);
 expect(s.slots[1]).toMatchObject({carry:1,returning:1,starts:1,staff:2,transfers:1});
 expect(s.trips.map(x=>x.driver)).toEqual([1,2,1]);
 expect(s.slots[0].carryOut).toBe(s.slots[1].carry);
});
test('only neighboring areas can share a driver and the full trip must fit a shift',()=>{
 const jobs=[job(0),job(60,1),job(119,1),job(670,1)];
 expect(roster(jobs,edges,15,true,false).starts).toBe(3);
 expect(roster(jobs,edges,15,false,false).starts).toBe(4);
 expect(roster([job(0),job(60,2)],edges,15,true,false).starts).toBe(2);
 expect(roster([job(0),job(660)],edges,15,true,false).starts).toBe(1);
});
test('same initial conditions including midnight returns',()=>{
 const a=[job(0),job(65,1),job(1390)];
 const x=roster(a,edges,15,true),y=roster(a,edges,15,false);
 expect(x.previous).toBe(y.previous);
 expect(x.slots[0].carry).toBe(1);
 expect(x.slots[0].carry).toBe(y.slots[0].carry);
});
const row={hour:0,order:60,sla:45,count:8,late:1,delivery:32};
test('SLA groups stay separate, preserve order counts and ignore missing spatial weights',()=>{
 const a=jobsFor([row,{...row,order:120,sla:null,count:2}],[{slots:[null]},{slots:[15]}] as any,5,'sla');
 expect(a.map(j=>[j.zone,j.count,j.travel])).toEqual([[1,5,45],[1,3,45],[1,2,90]]);
 expect(()=>jobsFor([row],[{slots:[null]}] as any,5,'sla')).toThrow();
 expect(jobsFor([row],[{slots:[1]}] as any,5,'average')[0].travel).toBe(32);
});
test('source rejects duplicate and mismatched SLA segments',()=>{
 const control=[{shopno:7745,time_supply:0,sla_order_time:60,qty_orders_delivered:8,qty_not_in_slot_above_all:1}];
 check([row],control);
 expect(()=>check([row,row],control)).toThrow();
 expect(()=>check([{...row,count:9}],control)).toThrow();
});
test('sharing an edge is required, a corner is insufficient',()=>{
 const box=(x:number,y:number)=>({poly:[[[x,y],[x+1,y],[x+1,y+1],[x,y+1],[x,y]]]});
 expect(adjacency([box(0,0),box(1,0),box(1,1)] as any)).toEqual(edges);
});
test('shift panel renders scenario, missing profile and errors',async()=>{
 const mount=runInNewContext((await Bun.file(import.meta.dir+'/../public/shifts.js').text())+'\nmountShifts');
 const nodes:any={},root:any={querySelector:(k:string)=>nodes[k]??={value:k.includes('slot')?0:5}};
 const s=roster([job(0)],edges,15,true,false);
 await mount(root,'test',async()=>({shared:s,fixed:s,total:5,missing:[],sla:[],edges}));
 const body=nodes['[data-k="body"]'];
 expect(body.innerHTML).toContain('Новые смены');
 expect(nodes['[data-k="zones"]'].innerHTML).toContain('М1');
 await mount(root,'test',async()=>null);expect(body.textContent).toContain('нет проверенных');
});

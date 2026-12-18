import {test,expect} from 'bun:test';
import {geometry,area,metricKey} from '../src/hex';
import {partition,scenario,connected,reconcile} from '../src/hex-plan';
import pc from 'polygon-clipping';
import {runInNewContext} from 'node:vm';
test('overlapping service rings retain holes, H3 tiles cover their union once',()=>{
 const box=(d:number)=>[[37-d,55-d],[37+d,55-d],[37+d,55+d],[37-d,55+d],[37-d,55-d]];
 const p=[box(.01),box(.002)];
 const {cells,shape}=geometry({zones:[{minutes:30,polygons:[p]},{minutes:60,polygons:[p]}]} as any);
 const union=pc.union(cells[0].poly,...cells.slice(1).map(c=>c.poly));
 expect(union[0].length).toBe(2);
 expect(pc.xor(union,shape).reduce((a,p)=>a+area(p),0)).toBeLessThan(.00001);
 expect(new Set(cells.map(c=>c.id)).size).toBe(cells.length);
 expect(metricKey('a',shape[0],0)).not.toBe(metricKey('a',shape[0],2));
});
test('partition is connected, deterministic and complete',()=>{
 const arr=Array.from({length:10},(_,i)=>({x:i/3,y:0,n:40,profile:Array(12).fill(1/12),cycle:40}));
 const edges=arr.map((_,i)=>[i-1,i+1].filter(j=>j>=0&&j<arr.length));
 const result=partition(arr,edges);
 expect(result).toHaveLength(2);
 expect(result.every(g=>connected(g,edges))).toBeTrue();
 expect(result.flat().sort()).toEqual([0,1,2,3,4,5,6,7,8,9]);
 expect(partition(arr,edges)).toEqual(result);
 expect(()=>partition(arr,edges.map(()=>[]))).toThrow();
});
test('slot controls catch offsetting mismatches and cycles include returns',()=>{
 const rows=[Array(12).fill(3),Array(12).fill(4)];
 expect(reconcile([36,48],rows,Array(12).fill(7))).toBeTrue();
 rows[0][0]++;rows[0][1]--;
 expect(reconcile([36,48],rows,Array(12).fill(7))).toBeFalse();
 expect(scenario(36,40)).toEqual({trips:8,staff:3});
 expect(scenario(36,75)).toEqual({trips:8,staff:8});
 expect(scenario(36,121)).toBeNull();
});
test('map renders and recalculates a slot',async()=>{
 const mount=runInNewContext((await Bun.file(import.meta.dir+'/../public/hex.js').text())+'\nmountHex');
 const poly=[[[37,55],[37.01,55],[37.01,55.01],[37,55]]];
 const nodes:any={},root:any={querySelector:(k:string)=>nodes[k]??={value:k==='#hx-time'?-1:k==='#hx-pool'?5:40}};
 const slots=Array(12).fill(36);
 mount(root,{cells:[{poly,n:432,h3:'x'}],center:poly[0][0],shape:[poly],slots,zones:[{id:1,n:432,members:[0],poly,slots,peakHour:0,peak:36}],heat:[],at:1,day:'test',area:1,control:432});
 expect(nodes['#hx-map'].innerHTML).not.toContain('NaN');
 nodes['#hx-time'].value=4;nodes['#hx-cycle'].value=75;nodes['#hx-cycle'].onchange();
 expect(nodes['#hx-title'].textContent).toContain('08:00');
 expect(nodes['#hx-table'].innerHTML).toContain('<td>8</td>');
});

import {test,expect} from 'bun:test';
import {episodes,timeline,compare,type Leg} from '../src/balance14';
import {tasks,plan,schedule} from '../src/reserve14';
const leg=(start:number,end:number,ready:number,c=1):Leg=>({start,end,ready,c,window:960,due:1020,late:Number(end>1020),hour:16,order:60,slot:0,deliverySla:45,distance:2});
test('BBA14 continuous episodes, clipped return and no duplicate riders',()=>{
 const a=[leg(930,962,925),leg(931,966,928),leg(970,1000,955)];
 const e=episodes(a);expect(e.a.length).toBe(2);expect(e.clipped).toBe(1);
 const r=timeline(a).rows;expect(r.length).toBe(360);
 expect(r[120].driving).toBe(1);expect(r[126].returning).toBe(1);
 expect(r[130].returns).toBe(1);expect(r[130].driving).toBe(1);
 expect(r[126].queue).toBe(1);
});
test('BBA14 ready, pending pool and window boundaries',()=>{
 const r=timeline([leg(980,1010,900),leg(981,1012,970)]).rows;
 expect(r[119].future).toBe(1);expect(r[120].forming).toBe(1);
 expect(r[130].packed).toBe(2);expect(r[140].queue).toBe(1);
 expect(r[141].queue).toBe(0);
});
test('BBA14 no idle supply during long gaps',()=>{
 const e=episodes([leg(880,900,870),leg(1050,1080,1040)]);
 expect(e.gaps.length).toBe(0);expect(e.a[1].first).toBe(true);
});
test('BBA14 no time gain when another order is still being picked',()=>{
 expect(tasks([leg(1010,1040,940),leg(1011,1045,1009)])).toHaveLength(0);
 expect(tasks([leg(1000,1010,960)])).toHaveLength(0);
 expect(plan([leg(1000,1010,960)]).chosen.n).toBe(0);
});
test('BBA14 additional driver cannot leave again before return',()=>{
 const j={at:950,latest:960,c:1,duration:40,peak:1,earlier:0,size:1,start:990};
 expect(schedule([j,j],[],1).peak).toBe(1);
 expect(schedule([j,j],[],2).arrivals).toEqual([945,945]);
 expect(schedule([j,{...j,at:970,latest:995}],[],1).peak).toBe(2);
 expect(schedule([j],[],1,975).peak).toBe(0);
});
test('BBA14 recurring idle intervals are not double booked',()=>{
 const j={at:950,latest:960,c:1,duration:40,peak:1,earlier:0,size:1,start:990};
 const z=schedule([j,j],[{c:2,lo:940,hi:1000,bound:1050}],1);
 expect(z.peak).toBe(2);expect(z.pre).toBe(1);
});
test('BBA14 segment mismatch gives no comparison',()=>{
 const a=compare([],[[leg(960,1000,950)],[],[],[]]);
 expect(a.n).toBe(0);expect(a.match[0].wait).toBeNull();
});

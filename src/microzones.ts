import {grid,summary} from './grid';
import type {readGrid} from './grid';
import type {readGeoheat} from './geoheat';

type Run=NonNullable<ReturnType<typeof readGrid>>;
type Zones=NonNullable<ReturnType<typeof readGeoheat>>['stores'][number]['zones'];
type Point=[number,number];
const row=(i:number)=>Math.floor(i/5),col=(i:number)=>i%5;
const indices=Array.from({length:25},(_,i)=>i);
const neighbors=indices.map(i=>indices.filter(j=>Math.abs(row(i)-row(j))+Math.abs(col(i)-col(j))===1));

export function components(cells:number[]){
  const left=new Set(cells),groups:number[][]=[];
  for(const start of cells){
    if(!left.delete(start))continue;
    const queue=[start];
    for(const i of queue)for(const j of neighbors[i])if(left.delete(j))queue.push(j);
    groups.push(queue);
  }
  return groups;
}

// Check every segment, including holes and narrow slivers that miss the cell centre.
export function borders(ring:Point[],zones:Zones){
  const [[west,south],,[east,north]]=ring;
  function intersects(a:Point,b:Point){
    let lo=0,hi=1;
    for(const [k,min,max] of [[0,west,east],[1,south,north]]){
      const d=b[k]-a[k];
      if(!d){if(a[k]<=min||a[k]>=max)return false;continue}
      const u=(min-a[k])/d,v=(max-a[k])/d;
      lo=Math.max(lo,Math.min(u,v));hi=Math.min(hi,Math.max(u,v));
      if(lo>=hi)return false;
    }
    return true;
  }
  return [...new Set(zones.filter(z=>z.polygons.some(p=>p.some(r=>
    r.some((a,i)=>intersects(a,r[(i+1)%r.length]))))).map(z=>z.minutes))];
}

function bridges(known:number[],missing:number[]){
  // At most six unknowns in this pilot. Return one minimal set, never impute demand.
  let best=missing;
  for(let mask=0;mask<2**missing.length;mask++){
    const via=missing.filter((_,k)=>mask&(1<<k));
    if(via.length<best.length&&components([...known,...via]).length===1)best=via;
    if(!best.length)break;
  }
  return best;
}

export function propose(run:Run){
  const s=summary(run);
  if(!s.checked||s.difference!==0||s.sum<360||s.sum>440||s.loaded<19)return null;
  const cells=grid(run.center).slice(1);
  const id=(i:number)=>cells[i].id;
  const sample=(i:number)=>run.samples[id(i)];
  const edges=cells.map(c=>borders(c.ring,run.zones as Zones));
  const orders=(list:number[])=>list.reduce((n,i)=>n+sample(i).orders,0);
  const groups=components(indices.filter(sample)).map(orders);
  function describe(list:number[]){
    const known=list.filter(sample),missing=list.filter(i=>!sample(i));
    const count=orders(known);
    const minutes=known.some(i=>sample(i).orders&&sample(i).minutes===null)?null:
      known.reduce((n,i)=>n+sample(i).orders*(sample(i).minutes??0),0)/count;
    const couriers=Math.ceil(count/47.5);
    return {cells:list.map(id),missing:missing.map(id),via:bridges(known,missing).map(id),
      orders:count,minutes,couriers,load:count/(50*couriers)*100,
      boundary:known.filter(i=>edges[i].length).map(id)};
  }
  let best:ReturnType<typeof describe>[]|null=null,rank:number[]=[];
  let candidates=0;
  // Monotone dividing lines. Both sides include a full row or column.
  for(const vertical of [true,false])for(let code=0;code<1024;code++){
    const cuts=Array.from({length:5},(_,i)=>1+((code>>(2*i))&3));
    const side=indices.map(i=>vertical?col(i)<cuts[row(i)]:row(i)<cuts[col(i)]);
    const parts=[indices.filter(i=>side[i]),indices.filter(i=>!side[i])];
    if(parts.some(p=>{const n=orders(p.filter(sample));return n<180||n>220}))continue;
    candidates++;
    const pair=parts.map(describe);
    const [a,b]=pair;
    const length=cuts.slice(1).reduce((n,c,i)=>n+Math.abs(c-cuts[i]),5);
    const score=[a.via.length+b.via.length,pair.filter(p=>p.load<85||p.load>95).length,
      length,Math.abs(a.orders-b.orders),
      a.minutes===null||b.minutes===null?Infinity:Math.abs(a.minutes-b.minutes)];
    const k=score.findIndex((v,i)=>v!==rank[i]);
    if(!best||(k>=0&&score[k]<rank[k])){best=pair;rank=score}
  }
  return best?{groups,candidates,parts:best,dividerMeters:rank[2]*200,
    borders:Object.fromEntries(indices.map(i=>[id(i),edges[i]]))}:null;
}

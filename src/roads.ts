export type Point=[number,number];
export type Poly=Point[][];
export const dist=(a:Point,b:Point)=>Math.hypot((a[0]-b[0])*62.7,(a[1]-b[1])*111.32);
export function inside(p:Point,poly:Poly){
 let hit=false;
 for(const ring of poly)for(let i=1;i<ring.length;i++){
  const [x,y]=ring[i-1],[u,v]=ring[i];
  if((y>p[1])!==(v>p[1])&&p[0]<(u-x)*(p[1]-y)/(v-y)+x)hit=!hit;
 }
 return hit;
}
type Edge=[number,number];
function shortest(g:Edge[][],src:number){
 const t=g.map(()=>Infinity),prev=g.map(()=>-1),heap:Edge[]=[[src,0]];
 t[src]=0;
 while(heap.length){
  const [u,c]=heap[0],last=heap.pop()!;
  if(heap.length){
   let i=0;
   while(2*i+1<heap.length){
    let j=2*i+1;
    if(j+1<heap.length&&heap[j+1][1]<heap[j][1])j++;
    if(last[1]<=heap[j][1])break;
    heap[i]=heap[j];i=j;
   }
   heap[i]=last;
  }
  if(c!==t[u])continue;
  for(const [v,w] of g[u]){
   const d=w+c;if(d>=t[v])continue;
   t[v]=d;prev[v]=u;
   let j=heap.length;
   while(j>0&&heap[(j-1)>>1][1]>d){heap[j]=heap[(j-1)>>1];j=(j-1)>>1}
   heap[j]=[v,d];
  }
 }
 return {t,prev};
}
export function network(osm:any,center:Point){
 if(osm.remark||!osm.osm3s?.timestamp_osm_base)throw Error('Incomplete OSM');
 const loc=new Map<number,Point>();
 for(const e of osm.elements)if(e.type==='node')loc.set(e.id,[e.lon,e.lat]);
 const nodes:Point[]=[],ids=new Map<number,number>(),g:Edge[][]=[],reverse:Edge[][]=[];
 function index(id:number){
  if(!loc.has(id))throw Error('Incomplete street');
  if(!ids.has(id)){ids.set(id,nodes.length);nodes.push(loc.get(id)!);g.push([]);reverse.push([])}
  return ids.get(id)!;
 }
 let ways=0;
 for(const e of osm.elements){
  if(e.type!=='way')continue;
  const t=e.tags;
  if(!t?.highway||['no','private'].includes(t.access)||['motorway','motorway_link','steps','construction','proposed'].includes(t.highway))continue;
  const walk=t.bicycle==='dismount'||t.bicycle==='no'||(['path','footway','pedestrian'].includes(t.highway)&&!['yes','designated'].includes(t.bicycle));
  if(walk&&t.foot==='no')continue;
  const speed=walk?5:15;
  const one=walk?'no':t['oneway:bicycle']??t.oneway??(t.junction==='roundabout'?'yes':'no');
  for(let i=1;i<e.nodes.length;i++){
   const a=index(e.nodes[i-1]),b=index(e.nodes[i]),time=60*dist(nodes[a],nodes[b])/speed;
   if(one!=='-1'){g[a].push([b,time]);reverse[b].push([a,time])}
   if(!['yes','true','1'].includes(one)){g[b].push([a,time]);reverse[a].push([b,time])}
  }
  ways++;
 }
 const nearest=(p:Point,valid:(i:number)=>boolean)=>{
   let best=Infinity,id=-1;
   for(let i=0;i<nodes.length;i++){
    const dx=(p[0]-nodes[i][0])*62.7;
    if(Math.abs(dx)>=best)continue;
    const d=Math.hypot(dx,(p[1]-nodes[i][1])*111.32);
    if(d<best&&valid(i)){best=d;id=i}
   }
   return {id,d:best};
 };
 const hub=nearest(center,i=>g[i].length>0&&reverse[i].length>0);
 if(hub.d>.25)throw Error('No local road at hub');
 const out=shortest(g,hub.id),back=shortest(reverse,hub.id);
 const reachable=out.t.map((t,i)=>Number.isFinite(t+back.t[i]));
 if(reachable.filter(Boolean).length<10)throw Error('Isolated hub');
 function access(p:Point){
  const {id,d}=nearest(p,i=>reachable[i]);
  let branch=id;
  while(out.t[branch]>3&&out.prev[branch]>=0)branch=out.prev[branch];
  const walk=12*(d+hub.d);
  return {node:id,out:out.t[id]+walk,back:back.t[id]+walk,snap:d,branch:nodes[branch]};
 }
 // Cache only travel between sample nodes, not a full city-wide matrix.
 function matrix(samples:{node:number,snap:number}[]){
  const used=[...new Set(samples.map(v=>v.node))];
  const pos=new Map(used.map((id,i)=>[id,i]));
  const cache=new Map<number,Float32Array>();
  return (a:{node:number,snap:number},b:{node:number,snap:number})=>{
   if(a===b)return 0;
   let costs=cache.get(a.node);
   if(!costs){
    const t=shortest(g,a.node).t;
    costs=Float32Array.from(used.map(id=>t[id]));cache.set(a.node,costs);
   }
   return costs[pos.get(b.node)!]+12*(a.snap+b.snap);
  };
 }
 return {access,matrix,stats:{ways,nodes:nodes.length,connected:reachable.filter(Boolean).length,hub:hub.d,date:osm.osm3s.timestamp_osm_base}};
}

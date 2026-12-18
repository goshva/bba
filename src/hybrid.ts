import pc from 'polygon-clipping';
import {area} from './hex';
import {inside,dist,network,type Poly,type Point} from './roads';
import type {Demand} from './shift-source';
export const sum=(v:number[])=>v.reduce((a,b)=>a+b,0);
const periods=Array.from({length:12},(_,i)=>i);
const avg=(p:Sample[],get:(x:Sample)=>number)=>sum(p.map(x=>x.w*get(x)))/sum(p.map(x=>x.w));
export type Sample={node:number,p:Point,x:number,y:number,w:number,out:number,back:number,iso:number,snap:number,bx:number,by:number,slots:number[],load:number[]};
export function prepare(base:any,iso:any[],rows:Demand[],osm:any){
 const net=network(osm,base.center),points:Sample[]=[];
 const sla=periods.map(h=>{
  const rr=rows.filter(r=>Math.floor(r.hour/2)===h),n=sum(rr.map(r=>r.count));
  if(!n)throw Error('Missing SLA');
  return sum(rr.map(r=>r.count*(r.sla??90)))/n;
 });
 const [x0,y0]=base.center;
 for(const z of base.zones)for(const id of z.members){
  const cell=base.cells[id],r=cell.poly[0];
  if(!cell.n)continue;
  const samples:Point[]=[];
  const xx=r.map((v:Point)=>v[0]),yy=r.map((v:Point)=>v[1]);
  const x1=Math.min(...xx),y1=Math.min(...yy),dx=Math.max(...xx)-x1,dy=Math.max(...yy)-y1;
  for(let m=7;!samples.length&&m<=56;m*=2)for(let i=0;i<m;i++)for(let j=0;j<m;j++){
   const p:Point=[x1+dx*(i+.5)/m,y1+dy*(j+.5)/m];
   if(inside(p,cell.poly))samples.push(p);
  }
  if(!samples.length)throw Error('No sample '+id);
  for(const p of samples){
   const {node,out,back,snap,branch}=net.access(p);
   const band=iso.find(s=>inside(p,s.poly))?.minutes??35;
   const w=cell.n/samples.length;
   const slots=z.slots.map((n:number|null)=>w*(n??0)/z.n);
   const load=slots.map((n:number,h:number)=>n*(sla[h]+back)/600);
   points.push({node,p,x:(p[0]-x0)*62.7,y:(p[1]-y0)*111.32,w,out,back,iso:band,snap,bx:(branch[0]-x0)*62.7,by:(branch[1]-y0)*111.32,slots,load});
  }
 }
 if(Math.abs(sum(points.map(p=>p.w))-base.control)>1e-5)throw Error('Demand mismatch');
 return {points,stats:net.stats,sla,between:net.matrix(points)};
}
function scatter(a:Sample[],mode:string){
 const xx=avg(a,p=>p.x),yy=avg(a,p=>p.y);
 let score=avg(a,p=>(p.x-xx)**2+(p.y-yy)**2);
 if(mode!=='B'){
  const bx=avg(a,p=>p.bx),by=avg(a,p=>p.by),t=avg(a,p=>p.out+p.back),iso=avg(a,p=>p.iso);
  score+=avg(a,p=>3*((p.bx-bx)**2+(p.by-by)**2)+((p.out+p.back-t)/9)**2+((p.iso-iso)/8)**2);
 }
 return score;
}
type Block={poly:Poly,points:Sample[],n:number,k:number};
export function cuts(b:Block,center:Point,mode:string){
 const {poly,points,k}=b;
 const left=Math.floor(k/2),ratio=left/k;
 const all=sum(points.map(p=>p.w));
 const workload=periods.map(i=>sum(points.map(p=>p.load[i])));
 const peak=Math.max(...workload);
 const candidates=[];
 for(let step=0;step<36;step++){
  const theta=step*Math.PI/18,dx=Math.cos(theta),dy=Math.sin(theta);
  const pos=(p:Sample)=>p.x*dx+p.y*dy;
  const sorted=[...points].sort((a,b)=>pos(a)-pos(b));
  const metric=(p:Sample)=>mode==='B'?p.w:mode==='C'?p.w*(10+p.out+p.back):p.w*.55+all*.45*sum(p.load)/sum(workload);
  const target=ratio*sum(sorted.map(metric));
  let i=0,v=0;
  while(i<sorted.length-1&&v<target)v+=metric(sorted[i++]);
  if(!i||i===sorted.length)continue;
  const l=sorted.slice(0,i),r=sorted.slice(i);
  const share=sum(l.map(p=>p.w))/all;
  let score=share*scatter(l,mode)+(1-share)*scatter(r,mode);
  if(mode==='D')score+=sum(periods.map(h=>((sum(l.map(p=>p.load[h]))-ratio*workload[h])/peak)**2))*12+10*(share-ratio)**2;
  candidates.push({dx,dy,sorted,pos,score,i});
 }
 return {left,ratio,candidates:candidates.sort((a,b)=>a.score-b.score),center};
}
export function split(poly:Poly,center:Point,dx:number,dy:number,t:number){
 const at=(d:number,s:number):Point=>[center[0]+(dx*d-dy*s)/62.7,center[1]+(dy*d+dx*s)/111.32];
 const side=(d:number)=>pc.intersection(poly,[[at(t,-12),at(t,12),at(d,12),at(d,-12),at(t,-12)]]);
 const a=side(-12),b=side(12);
 if(a.length!==1||b.length!==1||a[0][0].length<4||b[0][0].length<4)return null;
 return [a[0],b[0]];
}
export async function design(base:any,points:Sample[],mode:string,measure:(p:Poly)=>Promise<number>){
 async function recurse(b:Block):Promise<Block[]>{
  if(b.k===1)return [b];
  const {left,ratio,candidates,center}=cuts(b,base.center,mode);
  let best:any=null;
  for(const c of candidates){
   const {dx,dy,sorted,pos}=c;
   const share=sum(sorted.slice(0,c.i).map(p=>p.w))/sum(sorted.map(p=>p.w));
   const target=b.n*(ratio+Math.max(-.08,Math.min(.08,share-ratio))*(mode==='C'?.85:mode==='D'?.65:0));
   let lo=1,hi=sorted.length-1,i=c.i;
   for(let iteration=0;iteration<4&&lo<=hi;iteration++){
    const a=pos(sorted[i-1]),v=pos(sorted[i]),t=(a+v)/2;
    if(v-a<1e-10){i++;if(i>hi)break;continue}
    const halves=split(b.poly,center,dx,dy,t);
    if(!halves)break;
    const n=await measure(halves[0]);
    if(n<=0||n>=b.n)break;
    const error=Math.abs(n-target);
    if(!best||error<best.error)best={halves,n,error,one:sorted.slice(0,i),two:sorted.slice(i)};
    if(error<=Math.max(8,3*b.k))break;
    if(n<target)lo=i+1;else hi=i-1;
    i=Math.max(lo,Math.min(hi,i+Math.round((target-n)*sorted.length/b.n)));
   }
   if(best)break;
  }
  if(!best)throw Error('No connected split');
  const {halves,n,one,two}=best;
  return [...await recurse({poly:halves[0],points:one,n,k:left}),...await recurse({poly:halves[1],points:two,n:b.n-n,k:b.k-left})];
 }
 const blocks=await recurse({poly:base.shape[0],n:base.control,k:base.zones.length,points});
 return blocks.map((b,i)=>({id:i+1,n:b.n,poly:b.poly}));
}
export function coverage(shape:Poly[],polys:Poly[]){
 const u=pc.union(polys[0],...polys.slice(1));
 const gap=sum(pc.xor(u,shape).map(area));
 let overlap=0;
 for(let i=0;i<polys.length;i++)for(let j=0;j<i;j++)overlap+=sum(pc.intersection(polys[i],polys[j]).map(area));
 if(!Number.isFinite(gap+overlap)||gap+overlap>1e-5)throw Error('Coverage mismatch '+gap+' '+overlap);
 return {gap,overlap};
}
export function accessMetrics(poly:Poly,points:Sample[]){
 const p=points.filter(v=>inside(v.p,poly));
 if(!p.length)throw Error('Empty zone');
 return {out:avg(p,v=>v.out),back:avg(p,v=>v.back),snap:avg(p,v=>v.snap),iso:avg(p,v=>v.iso),scatter:scatter(p,'C')};
}

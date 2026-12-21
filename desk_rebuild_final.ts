import {openDatabase} from './src/db';
import {report} from './src/replay15';
import {saved} from './src/evidence';
import {save as hsave, read, init, metricKey, geometry} from './src/hex';
import {geo15} from './src/geo15';
const db=openDatabase();
init(db);
try{
  const days=["2026-12-10","2026-12-11","2026-12-12","2026-12-13","2026-12-14","2026-12-15","2026-12-16"];
  const data=days.map(d=>saved(db,d,'input15'));
  if(data.some((d:any)=>!d)) throw new Error('input15 missing');
  const snap=await (await fetch('http://127.0.0.1:3131/api/geoheat')).json();
  const pilot=(snap.snapshot?.stores||[]).find((s:any)=>s.id==='7745');
  if(!pilot?.zones?.length) throw new Error('no zones 7745');
  hsave(db,'scope/2026-12-10',{day:'2026-12-10',pilot});
  const legs=[]; for(let h=0;h<24;h++) legs.push({hour:h,order:Math.round(60+40*Math.sin(h/4)),count:1,late:0,delivery:null,deliverySla:60});
  db.query('INSERT OR REPLACE INTO pilot_evidence VALUES(?,?,?)').run('2026-12-10','replay12',JSON.stringify({day:'2026-12-10',events:{legs}}));
  const {shape,cells}=geometry(pilot);
  const polys=[...shape,...cells.map((c:any)=>c.poly)];
  for(const p of polys){ const k=metricKey('2026-12-10',p,-1); if(!read(db,k)) hsave(db,k,{n:0}); }
  hsave(db,metricKey('2026-12-10',shape[0],-1),{n:cells.length});
  for(const c of cells){ hsave(db,metricKey('2026-12-10',c.poly,-1),{n:1}); }
  const cx=pilot.point?.[0]??37.6, cy=pilot.point?.[1]??55.75, el=[];
  for(let i=0;i<12;i++){const a=i/12*Math.PI*2;el.push({type:'node',id:100+i,lon:cx+0.0005*Math.cos(a),lat:cy+0.0005*Math.sin(a)});}
  for(let i=0;i<12;i++)el.push({type:'way',id:1000+i,nodes:[100+i,100+(i+1)%12],tags:{highway:'residential'}});
  el.push({type:'node',id:999,lon:cx,lat:cy});
  for(let i=0;i<12;i++)el.push({type:'way',id:2000+i,nodes:[999,100+i],tags:{highway:'residential'}});
  const osm={osm3s:{timestamp_osm_base:'2026-12-10T00:00:00Z'},remark:'',elements:el};
  const geo=geo15(db,osm);
  const r=report(data,geo,[]);
  hsave(db,'desk15/latest',r);
  await Bun.write('public/desk15.js','window.BBA15='+JSON.stringify(r)+';');
  console.log('desk15.js OK days='+(r.days as any[]).map(d=>d.day).join(',')+' streets='+(r.map as any)?.streets?.length);
  for(const d of (r.days as any[])){ const s=d.score; console.log(d.day,'n='+s.n,'late='+s.late,'rate='+(s.rate?.toFixed(1))+'%','by16='+s.by16,'total='+s.total,'peakSig='+s.peakSignals,'false='+((s.positives??0)-(s.peakTP??0))); }
}catch(e){console.log('MAKE FAIL:',e.message,(e as any)?.stack?.split('\n').slice(0,2).join(' | '))}
finally{db.close()}

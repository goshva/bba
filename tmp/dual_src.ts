import {readFileSync,writeFileSync} from 'node:fs';
let s=readFileSync('cloud/server.ts','utf8');
// 1) helpers: принимать и Database, и object (fallback). Маленький слой: shops2/daily2/desk2/geoheat2 читают из object если не db.
// проще: если bundle === null (sqlite), но data != null — собрать object-версии через новый map.
const injectAfter=`const asBundle=(b:any)=>b; // no-op тайп-метка`;
// Вместо переписывания всех helper'ов — добавим data-fallback в guard и в shops: если bundle null → отвечать из data (память).
s=s.replace("if(p.startsWith('/api/')){\n   if(!bundle)return reply(JSON.stringify({ok:false,code:'NO_DATA',message:'Копия базы не принята'}),404,'application/json')",
  "if(p.startsWith('/api/')){\n   const src:any=bundle||data;\n   if(!src)return reply(JSON.stringify({ok:false,code:'NO_DATA',message:'Копия базы не принята'}),404,'application/json')");
// заменить все вызовы bundle на src в теле /api (shops(bundle), dailyFacts(bundle,…), desk15(bundle), deskDays(bundle), geoheat(bundle), day0())
s=s.replace(/const rows=dailyFacts\(bundle,shop,date\)/g,'const rows=dailyFacts(src,shop,date)');
s=s.replace(/const d=desk15\(bundle\);return reply/g,'const d=desk15(src);return reply');
s=s.replace(/if(p==='\/api\/grid')return reply\(JSON.stringify\(\{ok:true,grid:\{day:day0\(\),days:deskDays\(bundle\)\}\)\}\)/g,"if(p==='/api/grid')return reply(JSON.stringify({ok:true,grid:{day:day0(src),days:deskDays(src)}}))");
s=s.replace(/if(p==='\/api\/geoheat')\{const g=geoheat\(bundle\);return/g,'if(p===\'/api/geoheat\'){const g=geoheat(src);return');
s=s.replace(/const shop=u.searchParams.get\('shop'\)\|\|'7745',date=u.searchParams.get\('date'\)\|\|day0\(\)/g,"const shop=u.searchParams.get('shop')||'7745',date=u.searchParams.get('date')||day0(src)");
s=s.replace("if(p==='/')return reply(home(bundle,time),200)","if(p==='/')return reply(home(src,time),200)");
s=s.replace("for(const [name,key] of Object.entries(reportMap)){try{const r=bundle?bundleReport(bundle,key):null;","for(const [name,key] of Object.entries(reportMap)){try{const r=(bundle||data)?bundleReport(bundle||data,key):null;");
s=s.replace('const deskDaysRows=()=>bundle?deskDays(bundle):[]','const deskDaysRows=()=>(bundle||data)?deskDays(bundle||data):[]');
s=s.replace('const shopsRows=()=>bundle?shops(bundle).map(s=>({shopNo:s.shop_no,kind:s.kind,title:s.title})):[]','const shopsRows=()=>(bundle||data)?shops(bundle||data).map(s=>({shopNo:s.shop_no,kind:s.kind,title:s.title})):[]');
s=s.replace('const day0=()=>bundle?deskDays(bundle)[0]||\'\' :\'\'','const day0=(b:any)=>(b||bundle||data)?deskDays(b||bundle||data)[0]||\'\' :\'\'');
writeFileSync('cloud/server.ts',s);console.log('dual-source patch ok');

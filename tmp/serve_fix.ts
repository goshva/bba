import {readFileSync,writeFileSync} from 'node:fs';
let s=readFileSync('cloud/server.ts','utf8');
// заменяем on-demand чтение: любой существующий файл из public/web (не только preload-все) + отчёты из bundle
const oldBlock=` const staticRoots=[join(import.meta.dir,'..','public'),join(import.meta.dir,'web')]
 const staticMap=new Map<string,string>()
 for(const root of staticRoots){for(const n of scanDir(root)){if(staticMap.has('/'+n))continue;try{staticMap.set('/'+n,readFileSync(join(root,n),'utf8'))}catch{}}}
 const reportBody=new Map<string,string>()
 for(const [name,key] of Object.entries(reportMap)){try{const r=bundle?bundleReport(bundle,key):null;const body='window.'+reportGlobal(name)+'='+JSON.stringify(r||null)+';'+(name==='desk15.js'?'window.savedFrame='+JSON.stringify(r&&Array.isArray(r.days)?r.days[r.days.length-1]:null)+';':'');reportBody.set('/'+name,body)}catch{}}`;
const newBlock=` const staticRoots=[join(import.meta.dir,'..','public'),join(import.meta.dir,'web')]
 const staticFile=(p:string)=>{for(const root of staticRoots){try{return readFileSync(join(root,p.slice(1)),'utf8')}catch{}}return undefined}
 const reportBody=new Map<string,string>()
 for(const [name,key] of Object.entries(reportMap)){try{const r=bundle?bundleReport(bundle,key):null;const body='window.'+reportGlobal(name)+'='+JSON.stringify(r||null)+';'+(name==='desk15.js'?'window.savedFrame='+JSON.stringify(r&&Array.isArray(r.days)?r.days[r.days.length-1]:null)+';':'');reportBody.set('/'+name,body)}catch{}}`;
if(!s.includes(oldBlock)){console.log('old block not found');process.exit(1)}
s=s.replace(oldBlock,newBlock);
// в handle: const staticFile=staticMap.get(p)  ->  const staticFile=staticFile(p)
s=s.replace('const staticFile=staticMap.get(p)','const staticFileV=staticFile(p)');
// staticMap check: if(staticFile!==undefined)  -> if(staticFileV!==undefined)
s=s.replace('if(staticFile!==undefined){if(p.endsWith(\'.js\')&&reportBody.has(p))return reply(reportBody.get(p)!,200,\'application/javascript\');return reply(staticFile,200,p.endsWith(\'.css\')?\'text/css\':p.endsWith(\'.js\')?\'application/javascript\':p.endsWith(\'.svg\')?\'image/svg+xml\':\'text/html\')}','if(staticFileV!==undefined){if(p.endsWith(\'.js\')&&reportBody.has(p))return reply(reportBody.get(p)!,200,\'application/javascript\');return reply(staticFileV,200,p.endsWith(\'.css\')?\'text/css\':p.endsWith(\'.js\')?\'application/javascript\':p.endsWith(\'.svg\')?\'image/svg+xml\':\'text/html\')}');
writeFileSync('cloud/server.ts',s);console.log('patched: any existing file served');

import {readFileSync,writeFileSync} from 'node:fs';
let s=readFileSync('cloud/server.ts','utf8');
const start=s.indexOf('const reportBody=new Map<string,string>()');
const end=s.indexOf('const day0=',start);
const neu="const reportBodyAt=(p:string)=>{const m=reportMap[p.slice(1)];if(!m)return undefined;try{const r=(bundle||data)?bundleReport(bundle||data,m):null;const body='window.'+reportGlobal(p.slice(1))+'='+JSON.stringify(r||null)+';'+(p.includes('desk15.js')?'window.savedFrame='+JSON.stringify(r&&Array.isArray(r.days)?r.days[r.days.length-1]:null)+';':'');return body}catch{return undefined}}";
if(start<0||end<0){console.log('маркеры не найдены',start,end);process.exit(1)}
s=s.slice(0,start)+neu+'\n'+s.slice(end);
// route: reportBody.has/get → reportBodyAt
s=s.replace('if(p.endsWith(\'.js\')&&reportBody.has(p))return reply(reportBody.get(p)!,200,\'application/javascript\');','if(p.endsWith(\'.js\')&&reportBodyAt(p)!==undefined)return reply(reportBodyAt(p),200,\'application/javascript\');');
writeFileSync('cloud/server.ts',s);console.log('lazy reportBody готово (desk15.js/dynamic12.js/pools13.js/balance14.js пересчитываются при запросе из bundle||data)');

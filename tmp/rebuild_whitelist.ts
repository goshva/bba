import {readFileSync,writeFileSync} from 'node:fs';
// сервер должен раздавать ВСЕ файлы из public/ и cloud/web (объединение), а не фикс-список.
// заменяем staticNames на сканирование каталогов.
let s=readFileSync('cloud/server.ts','utf8');
const start=s.indexOf("const staticNames=['index.html'");
const end=s.indexOf("]';",start)+3;
const repl=`const staticNames=[...new Set([...scanDir(join(import.meta.dir,'..','public')),...scanDir(join(import.meta.dir,'web'))])];`;
s=s.slice(0,start)+repl+s.slice(end);
// add scanDir helper before create()
const helper=`function scanDir(d:string){try{return (require('node:fs').readdirSync(d,{withFileTypes:true}) as any[]).filter(f=>f.isFile()).map(f=>f.name)}catch{return []}}\n`;
s=s.replace('export function create(dir:string,pass:string,key:string,local=false){',helper+'export function create(dir:string,pass:string,key:string,local=false){');
writeFileSync('cloud/server.ts',s);
console.log('patched');

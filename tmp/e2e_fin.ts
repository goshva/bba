import {snapshot,publish} from '../publisher/pack';
const s=snapshot('data/bba.sqlite'),raw=JSON.stringify(s);
const r=await publish('http://127.0.0.1:8210','o8Dxnp9cGt0DqTI47i1jdMku6EwSYpxwAM6DPaipP87Y',raw);
console.log('publish',r.hash.slice(0,16),'updated',r.updated>0);
// cookie login (cookie имя bba-sid с jar от curl уже в файле; bun читает jar? нет — передадим sid из jar)
const fs=require('fs');const jar=fs.readFileSync('tmp/cz.jar','utf8');const sid=(jar.match(/bba-sid=([^;]+)/)||[])[1]||'';
const j='bba-sid='+sid;
const sh=await (await fetch('http://127.0.0.1:8210/api/shops',{headers:{'Cookie':j}})).json();console.log('shops ok',sh.ok,'n',sh.shops?.length,'first',sh.shops?.[0]?.shopNo);
const home=await (await fetch('http://127.0.0.1:8210/',{headers:{'Cookie':j}})).text();
console.log('home is local UI:',home.includes('Операционная диагностика')?'ДА (локальный интерфейс)':'НЕТ home='+home.match(/<h1[^>]*>[^<]+<\/h1>/)?.[0]);
const desk=await (await fetch('http://127.0.0.1:8210/desk15.js',{headers:{'Cookie':j}})).text();console.log('desk15 data head',desk.slice(0,40),'len',desk.length,'isNull?',desk.includes('BBA15=null'));
const st=await (await fetch('http://127.0.0.1:8210/api/startup',{headers:{'Cookie':j}})).json();console.log('startup ok',st.ok,'day',st.day);
const dg=await (await fetch('http://127.0.0.1:8210/api/diagnostics?shop=7745&date=2026-12-20',{headers:{'Cookie':j}})).json();console.log('diag ok',dg.ok,'facts',dg.data?.dailyFacts?.length);
const d12=await (await fetch('http://127.0.0.1:8210/dynamic12.js',{headers:{'Cookie':j}})).text();console.log('dynamic12 honest null',d12==='window.BBA12=null;');
const ro=await fetch('http://127.0.0.1:8210/api/superset',{method:'POST'});console.log('superset POST 405',ro.status===405);
const ro2=await fetch('http://127.0.0.1:8210/api/geoheat',{method:'POST'});console.log('geoheat POST 405',ro2.status===405);
const nk=await fetch('http://127.0.0.1:8210/sync',{method:'POST',headers:{'Content-Type':'application/gzip'}});console.log('sync noid 403',nk.status===403);
const no=await fetch('http://127.0.0.1:8210/desk15.js');console.log('desk15 nocookie 401',no.status===401);
// static local UI:
const idx=await (await fetch('http://127.0.0.1:8210/index.html',{headers:{'Cookie':j}})).text();console.log('index.html local h1',idx.match(/<h1[^>]*>[^<]+<\/h1>/)?.[0]);
const grid=(await (await fetch('http://127.0.0.1:8210/grid.js',{headers:{'Cookie':j}})).text()).slice(0,20);console.log('grid.js len',grid.length);

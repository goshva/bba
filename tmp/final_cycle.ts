import {snapshot} from '../publisher/pack';
const s=snapshot('data/bba.sqlite'),raw=JSON.stringify(s),gz=require('zlib').gzipSync(raw),hash=Bun.SHA256.hash(raw,'hex');
// 1) login
const lr=await fetch('http://127.0.0.1:8124/login',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:'password=ZTkBwZtKfRbXXOpOSwbgMg=='});
const cookie=lr.headers.get('set-cookie')||'';
const sid=(cookie.match(/sid=([^;]+)/)||[])[1]||'';
console.log('login',lr.status,'sid set',sid?'yes':'NO');
// 2) sync
const sr=await fetch('http://127.0.0.1:8124/sync',{method:'POST',headers:{'Authorization':'Bearer o8Dxnp9cGt0DqTI47i1jdMku6EwSYpxwAM6DPaipP87Y','Content-Type':'application/gzip','X-Snapshot-SHA256':hash},body:gz});
console.log('sync',sr.status);
const j='sid='+sid;
// 3) api/shops
const sh=await (await fetch('http://127.0.0.1:8124/api/shops',{headers:{'Cookie':j}})).json();console.log('shops ok',sh.ok,'n',sh.shops?.length);
// 4) home
const home=await (await fetch('http://127.0.0.1:8124/',{headers:{'Cookie':j}})).text();console.log('home:',home.includes('Доставка в вечерний пик')?'ДОСТАВКА (данные!)':'Копия базы (пусто)');
// 5) desk15
const d15=await (await fetch('http://127.0.0.1:8124/desk15.js',{headers:{'Cookie':j}})).text();console.log('desk15.js head',d15.slice(0,50),'len',d15.length);
// 6) diag
const dg=await (await fetch('http://127.0.0.1:8124/api/diagnostics?shop=7745&date=2026-12-20',{headers:{'Cookie':j}})).json();console.log('diag ok',dg.ok,'facts',dg.data?.dailyFacts?.length);
// 7) startup
const st=await (await fetch('http://127.0.0.1:8124/api/startup',{headers:{'Cookie':j}})).json();console.log('startup day',st.day,'ok',st.ok);
// 8) readonly POST
const ro=await fetch('http://127.0.0.1:8124/api/superset',{method:'POST'});console.log('superset POST',ro.status);
const ro2=await fetch('http://127.0.0.1:8124/api/geoheat',{method:'POST'});console.log('geoheat POST',ro2.status);
const ro3=await fetch('http://127.0.0.1:8124/api/import/darkstore',{method:'POST'});console.log('import POST',ro3.status);
// 9) без cookie
const no=await fetch('http://127.0.0.1:8124/desk15.js');console.log('desk15 no cookie',no.status);

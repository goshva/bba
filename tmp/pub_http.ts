import {snapshot,publish} from '../publisher/pack';
const s=snapshot('data/bba.sqlite'),raw=JSON.stringify(s);
const r=await publish('http://127.0.0.1:8245','o8Dxnp9cGt0DqTI47i1jdMku6EwSYpxwAM6DPaipP87Y',raw);
const fs=require('fs');const sid=(fs.readFileSync('tmp/ch.jar','utf8').match(/bba-sid=([^;]+)/)||[])[1]||'';
const j='bba-sid='+sid;
const sh=await (await fetch('http://127.0.0.1:8245/api/shops',{headers:{'Cookie':j}})).json();
const home=await (await fetch('http://127.0.0.1:8245/',{headers:{'Cookie':j}})).text();
const desk=await (await fetch('http://127.0.0.1:8245/desk15.js',{headers:{'Cookie':j}})).text();
console.log('publish updated',r.updated>0,'shops ok',sh.ok,'n',sh.shops?.length,'home local UI',home.includes('Операционная диагностика')?'ДА':'НЕТ home='+home.match(/<h1[^>]*>[^<]+<\/h1>/)?.[0],'desk15 bytes',desk.length,'null',desk.includes('BBA15=null'));

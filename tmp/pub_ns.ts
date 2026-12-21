import {snapshot,publish} from '../publisher/pack';
const s=snapshot('data/bba.sqlite'),raw=JSON.stringify(s);
const r=await publish('http://127.0.0.1:8247','o8Dxnp9cGt0DqTI47i1jdMku6EwSYpxwAM6DPaipP87Y',raw);
const fs=require('fs');const sid=(fs.readFileSync('tmp/ns.jar','utf8').match(/bba-sid=([^;]+)/)||[])[1]||'';const j='bba-sid='+sid;
const sh=await (await fetch('http://127.0.0.1:8247/api/shops',{headers:{'Cookie':j}})).json();
const home=await (await fetch('http://127.0.0.1:8247/',{headers:{'Cookie':j}})).text();
const desk=await (await fetch('http://127.0.0.1:8247/desk15.js',{headers:{'Cookie':j}})).text();
console.log('publish updated',r.updated>0,'shops ok',sh.ok,'n',sh.shops?.length,'home local',home.includes('Операционная диагностика')?'ДА':'НЕТ','desk15 bytes',desk.length,'null',desk.includes('BBA15=null'));

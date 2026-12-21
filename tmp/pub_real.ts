import {snapshot,publish} from '../publisher/pack';
const s=snapshot('data/bba.sqlite'),raw=JSON.stringify(s);
try{const r=await publish('http://127.0.0.1:8200/sync','o8Dxnp9cGt0DqTI47i1jdMku6EwSYpxwAM6DPaipP87Y',raw);console.log('publish',JSON.stringify(r).slice(0,120));}catch(e){console.log('publish ERR',e.message);}

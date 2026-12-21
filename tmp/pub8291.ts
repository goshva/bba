import {snapshot,publish} from '../publisher/pack';
const s=snapshot('data/bba.sqlite'),raw=JSON.stringify(s);
try{const r=await publish('http://127.0.0.1:8291','o8Dxnp9cGt0DqTI47i1jdMku6EwSYpxwAM6DPaipP87Y',raw);console.log('publish updated',r.updated>0,'hash',r.hash.slice(0,12));}catch(e){console.log('PUB ERR',e.message);}

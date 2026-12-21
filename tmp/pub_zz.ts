import {snapshot,publish} from '../publisher/pack';
const s=snapshot('data/bba.sqlite'),raw=JSON.stringify(s);
const r=await publish('http://127.0.0.1:8301','o8Dxnp9cGt0DqTI47i1jdMku6EwSYpxwAM6DPaipP87Y',raw);
console.log('PUBLISH updated',r.updated>0,'hash',r.hash.slice(0,10));

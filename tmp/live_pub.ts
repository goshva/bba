import {snapshot,publish} from '../publisher/pack';
const s=snapshot('data/bba.sqlite'),raw=JSON.stringify(s);
try{const r=await publish('https://bba-egorsha.mia0.amvera.tech','o8Dxnp9cGt0DqTI47i1jdMku6EwSYpxwAM6DPaipP87Y',raw);console.log('LIVE publish',r.hash.slice(0,16),'updated',r.updated>0);}catch(e){console.log('LIVE publish ERR',e.message,'status',e?.cause?.status||'');}

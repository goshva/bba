import {snapshot} from '../publisher/pack';
const raw=JSON.stringify(snapshot('data/bba.sqlite')),hash=Bun.SHA256.hash(raw,'hex');console.log(hash);

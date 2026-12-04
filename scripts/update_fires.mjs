import {collect} from '../web/lib/fire-data.mjs';
import {writeFile,rename,mkdir} from 'node:fs/promises';
const output=new URL('../web/data/fires-live.json',import.meta.url);
const data=await collect();await mkdir(new URL('../web/data/',import.meta.url),{recursive:true});
await writeFile(output.pathname+'.tmp',JSON.stringify(data));await rename(output.pathname+'.tmp',output);
console.log(JSON.stringify({generated:data.generated_at,latest:data.latest_detection,points:data.points.length,coverage:data.coverage}));

// INPE observations, not fire perimeters or counts of distinct incidents.
import boundary from './amazon-boundary.json' with { type: 'json' };
export function inside(lon,lat) {
 const ring=(r)=>{let yes=false;for(let i=0,j=r.length-1;i<r.length;j=i++){const [x,y]=r[i],[xx,yy]=r[j];if(((y>lat)!==(yy>lat))&&lon<(xx-x)*(lat-y)/(yy-y)+x)yes=!yes;}return yes;};
 return boundary.some(p=>ring(p[0])&&!p.slice(1).some(ring));
}
export const SOURCE = 'https://dataserver-coids.inpe.br/queimadas/queimadas/focos/csv/';
export const HOURS = 72;
export function csv(text) {
  const rows=[];let row=[],field='',quote=false;
  for(let i=0;i<text.length;i++){const c=text[i];if(c==='"'){if(quote&&text[i+1]==='"'){field+='"';i++;}else quote=!quote;}else if(!quote&&(c===','||c==='\n')){row.push(field.trim());field='';if(c==='\n'){if(row.some(Boolean))rows.push(row);row=[];}}else if(c!=='\r')field+=c;}
  if(field||row.length){row.push(field.trim());rows.push(row);}return rows;
}
export function parseDetections(text, now=Date.now()) {
  const [header,...rows]=csv(text.replace(/^\uFEFF/,''));
  if(!header?.includes('lat')||!(header.includes('data_hora_gmt')||header.includes('data')))throw new Error('Unexpected INPE CSV schema');
  const at=Object.fromEntries(header.map((s,i)=>[s,i]));
  const out=[];
  for(const row of rows){
    const time=Date.parse(row[at.data_hora_gmt ?? at.data].replace(' ','T')+'Z'),lat=Number(row[at.lat]),lon=Number(row[at.lon]);
    if(!Number.isFinite(time)||time<now-HOURS*3600000||time>now+300000||!Number.isFinite(lat)||!Number.isFinite(lon)||lat<-20||lat>7||lon<-75||lon>-43)continue;
    if(!inside(lon,lat))continue;
    const value=k=>row[at[k]]?.trim()?Number(row[at[k]]):null;
    out.push({id:`${row[at.satelite]}:${time}:${lat.toFixed(4)}:${lon.toFixed(4)}`,lat,lon,t:Math.floor(time/1000),sat:row[at.satelite],city:row[at.municipio]||'',state:row[at.estado]||'',cityId:row[at.municipio_id],frp:value('frp')});
  }return out;
}
export function pack(rows, now=Date.now(), coverage={}) {
  const unique=new Map();for(const p of rows)if(!unique.has(p.id)||(!unique.get(p.id).city&&p.city))unique.set(p.id,p);
  const points=[...unique.values()].sort((a,b)=>a.t-b.t);
  const cities=[],names=new Map(),satellites=[...new Set(points.map(p=>p.sat))];
  for(const p of points){const key=p.cityId||`${p.state}:${p.city}`;if(!names.has(key)){names.set(key,cities.length);cities.push([p.city,p.state,key]);}p.c=names.get(key);}
  return {version:1,generated_at:new Date(now).toISOString(),latest_detection:points.length?new Date(points.at(-1).t*1000).toISOString():null,window_hours:HOURS,region:'Brazilian Legal Amazon',source:'INPE Programa Queimadas',source_url:'https://data.inpe.br/queimadas/',coverage,satellites,cities,fields:['lat','lon','unix_seconds','satellite_index','city_index','frp_mw'],points:points.map(p=>[p.lat,p.lon,p.t,satellites.indexOf(p.sat),p.c,p.frp])};
}
export async function collect({now=Date.now(),fetcher=fetch}={}) {
 const stamp=d=>d.toISOString().slice(0,10).replaceAll('-','');
 const days=Array.from({length:4},(_,i)=>stamp(new Date(now-i*86400000)));
 const read=async url=>{const r=await fetcher(url,{signal:AbortSignal.timeout(20000)});if(!r.ok)throw new Error(`INPE ${r.status}`);return r.text();};
 const daily=await Promise.allSettled(days.map(d=>read(`${SOURCE}diario/Brasil/focos_diario_br_${d}.csv`)));
 // Ten-minute batches fill the gap before the daily file is rebuilt. IDs dedupe the overlap.
 const edge=Math.floor(now/600000)*600000;
 const recent=Array.from({length:6},(_,i)=>{const d=new Date(edge-i*600000);return `${stamp(d)}_${d.toISOString().slice(11,16).replace(':','')}`;});
 const batches=await Promise.allSettled(recent.map(d=>read(`${SOURCE}10min/focos_10min_${d}.csv`)));
 const rows=[];const missing=[];
 daily.forEach((r,i)=>{if(r.status==='fulfilled')rows.push(...parseDetections(r.value,now));else missing.push(days[i]);});
 batches.forEach(r=>{if(r.status==='fulfilled')rows.push(...parseDetections(r.value,now));});
 if(daily.every(r=>r.status==='rejected'))throw new Error('INPE daily feed unavailable');
 return pack(rows,now,{daily_files:days.length-missing.length,missing_days:missing,recent_batches:batches.filter(r=>r.status==='fulfilled').length});
}

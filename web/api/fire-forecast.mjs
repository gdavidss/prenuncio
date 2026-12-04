export default async function handler(req,res){
 if(req.method!=='GET'&&req.method!=='HEAD'){res.statusCode=405;return res.end();}
 try{const r=await fetch('https://storage.googleapis.com/prenuncio-fire-public-484918/forecast.json',{signal:AbortSignal.timeout(10000)});if(!r.ok)throw Error();const data=await r.json();res.setHeader('Cache-Control','public, s-maxage=300, stale-while-revalidate=300');res.setHeader('Access-Control-Allow-Origin','*');res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data));}
 catch{res.statusCode=503;res.setHeader('Cache-Control','no-store');res.end(JSON.stringify({error:'Forecast unavailable'}));}
}

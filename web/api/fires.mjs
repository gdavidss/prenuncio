import { collect } from '../lib/fire-data.mjs';
let saved=null,until=0;
export default async function handler(req,res){
 res.setHeader('Access-Control-Allow-Origin','*');
 if(req.method!=='GET'&&req.method!=='HEAD'){res.statusCode=405;return res.end();}
 try{
  if(!saved||Date.now()>until){saved=await collect();until=Date.now()+300000;}
  res.setHeader('Cache-Control','public, s-maxage=300, stale-while-revalidate=300');
  res.setHeader('Content-Type','application/json');res.statusCode=200;return res.end(JSON.stringify(saved));
 }catch{
  res.setHeader('Cache-Control','no-store');res.statusCode=503;return res.end(JSON.stringify({error:'INPE feed temporarily unavailable'}));
 }
}

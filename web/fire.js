const $=id=>document.getElementById(id), q=new URLSearchParams(location.search);
const en=q.get('lang')==='en',locale=en?'en-US':'pt-BR', words=en?{
 heading:'Fire in the Amazon',obs:'Detected',forecast:'Next 7 days',places:'Most detections',all:'Show all',share:'Share map',copied:'Link copied',now:'Now',replay:'Replay',key:'Recent detection',method:'How to read this map',explain:'Each point is a satellite heat detection. One fire can be detected many times. Clouds and fire beneath the canopy can prevent detection. Points do not measure burned area.',scope:'The map covers the Brazilian Legal Amazon. All available satellites. The number of detections is not a count of distinct fires.',unknown:'Recent location',window:h=>`detections in ${h} hours`,updated:'Latest observation',loading:'Fetching INPE data…',offline:'Showing a saved snapshot',empty:'No detections in this window.',riskTitle:'Where to look first',riskDesc:'Experimental forecast. Areas ranked by expected satellite fire detections over the next seven days. This is not a fire-spread simulation.',source:'INPE · Programa Queimadas',partial:'Some daily files are unavailable.',future:'Previsões'}:{
 heading:'Fogo na Amazônia',obs:'Detectado',forecast:'Próximos 7 dias',places:'Onde há mais detecções',all:'Ver tudo',share:'Compartilhar mapa',copied:'Link copiado',now:'Agora',replay:'Rever',key:'Detecção recente',method:'Como ler este mapa',explain:'Cada ponto é uma detecção de calor por satélite. Um incêndio pode aparecer muitas vezes. Nuvens e fogo sob a copa podem impedir a detecção. Os pontos não mostram a área queimada.',scope:'O mapa cobre a Amazônia Legal brasileira e reúne todos os satélites disponíveis. O total não representa incêndios distintos.',unknown:'Localização recente',window:h=>`detecções em ${h} horas`,updated:'Última observação',loading:'Buscando dados do INPE…',offline:'Exibindo uma captura salva',empty:'Nenhuma detecção neste intervalo.',riskTitle:'Onde olhar primeiro',riskDesc:'Previsão experimental. Áreas ordenadas pela previsão de detecções de fogo nos próximos sete dias. O modelo não simula a propagação de incêndios.',source:'INPE · Programa Queimadas',partial:'Alguns arquivos diários estão indisponíveis.',future:'Previsões'};
$('heading').textContent=words.heading;document.title=words.heading+' — Prenúncio';document.documentElement.lang=locale;
$('observed').textContent=words.obs;$('predicted').textContent=words.forecast;$('places-title').textContent=words.places;$('reset').textContent=words.all;$('share-place').querySelector('span').textContent=words.share;$('now').textContent=words.now;$('method').querySelector('summary').textContent=words.method;$('method-text').textContent=words.explain;$('coverage').textContent=words.scope;$('freshness').textContent=words.loading;$('map-key').querySelector('span').textContent=words.key;$('forecast-title').textContent=words.riskTitle;$('forecast-description').textContent=words.riskDesc;
$('language').textContent=en?'PT':'EN';$('language').onclick=()=>{q.set('lang',en?'pt':'en');location.search=q.toString();};$('forecast-link').textContent=en?'Forecasts':'Previsões';$('forecast-link').href=`/?story=0#k=scar12&l=${en?'en':'pt'}`;
const fmt=n=>new Intl.NumberFormat(locale).format(n),when=t=>new Intl.DateTimeFormat(locale,{day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit',timeZone:'America/Sao_Paulo'}).format(new Date(t));
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const title=s=>s.toLocaleLowerCase(locale).replace(/(^|\s)(\p{L})/gu,(_,a,b)=>a+b.toLocaleUpperCase(locale));
const map=L.map('fire-map',{zoomControl:false,minZoom:3,maxZoom:14,zoomSnap:.1,wheelDebounceTime:20,attributionControl:true});
L.control.zoom({position:'bottomright'}).addTo(map);
L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',{maxZoom:17,crossOrigin:'anonymous',attribution:'Imagery © Esri'}).addTo(map);
const mobile=()=>innerWidth<=760;
const home=(animate=false)=>map.fitBounds([[-18,-74],[5.3,-44]],{paddingTopLeft:mobile()?[15,280]:[410,90],paddingBottomRight:mobile()?[15,180]:[50,190],animate:animate&&!matchMedia('(prefers-reduced-motion:reduce)').matches,duration:.55});home();
let data=null,forecast=null,until=Date.now()/1000,windowHours=[6,24,72].includes(+q.get('hours'))?+q.get('hours'):24,city=q.get('city'),playing=null,riskMode=false,px=[],visible=[],lastList='',fallback=false;
const pane=map.createPane('fire-detections');pane.style.zIndex='440';pane.style.pointerEvents='none';
// Leaflet owns the canvas transform, matching tiles and boundaries during animated
// zoom, wheel, drag and flyTo. Reproject only when its view bounds settle.
const FireCanvas=L.Canvas.extend({
 _updatePaths(){this._origin=this._map.getPixelOrigin().add(this._bounds.min);if(data)project();},
 _draw(){} // Detections are batched below instead of thousands of Path objects.
});
const fireLayer=new FireCanvas({pane:'fire-detections',padding:.5}).addTo(map);
const canvas=fireLayer._container,ctx=fireLayer._ctx;
canvas.classList.add('fire-canvas');
fireLayer._origin=map.getPixelOrigin().add(fireLayer._bounds.min);
const dpr=L.Browser.retina?2:1;
const canvasPoint=ll=>map.project(ll,fireLayer._zoom).round().subtract(fireLayer._origin);
let projectedData=null,world=[];
function project(){
 if(!data)return;
 // Mercator projection is independent of the viewport; compute it once per feed.
 if(projectedData!==data){world=data.points.map(p=>map.project([p[0],p[1]],0));projectedData=data;}
 const scale=map.getZoomScale(fireLayer._zoom,0),origin=fireLayer._origin;
 px=world.map(p=>L.point(Math.round(p.x*scale)-origin.x,Math.round(p.y*scale)-origin.y));draw();
}
function draw(){
 if(!data)return;
 ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,canvas.width/dpr,canvas.height/dpr);visible=[];
 if(riskMode&&forecast){drawRisk();return;}
 const min=until-windowHours*3600,buckets=[[],[],[],[]],r=fireLayer._zoom>8?3:2;
 for(let i=0;i<data.points.length;i++){
  const p=data.points[i],xy=px[i];
  if(!xy||p[2]<min||p[2]>until||(city&&data.cities[p[4]][2]!==city))continue;
  if(xy.x<0||xy.y<0||xy.x>canvas.width/dpr||xy.y>canvas.height/dpr)continue;
  visible.push(i);const age=(until-p[2])/3600;buckets[age<2?3:age<8?2:age<24?1:0].push(xy);
 }
 // Four paint calls, oldest first, instead of one fill per detection.
 const colors=['#b95931','#f37937','#ffb44c','#ffe5a0'];
 for(let k=0;k<4;k++){
  ctx.beginPath();for(const xy of buckets[k]){ctx.moveTo(xy.x+r,xy.y);ctx.arc(xy.x,xy.y,r,0,Math.PI*2);}
  ctx.fillStyle=colors[k];ctx.globalAlpha=k>=2?.93:.72;ctx.fill();
 }
 ctx.globalAlpha=1;
}
function drawRisk(){for(const p of forecast.cells){const a=canvasPoint([p[0]+forecast.cell_degrees/2,p[1]-forecast.cell_degrees/2]),b=canvasPoint([p[0]-forecast.cell_degrees/2,p[1]+forecast.cell_degrees/2]);ctx.fillStyle=p[2]===1?'#ffd46b':p[2]===5?'#f19b38':'#d3652e';ctx.globalAlpha=.7;ctx.fillRect(a.x,a.y,Math.max(1,b.x-a.x),Math.max(1,b.y-a.y));}ctx.globalAlpha=1;}
addEventListener('resize',()=>{map.invalidateSize();if(!city)home();});
fetch('/lib/amazon-boundary.json').then(r=>r.json()).then(b=>{const rings=b.map(p=>p.map(r=>r.map(([x,y])=>[y,x])));L.polygon(rings,{fill:false,color:'#c9ddba',weight:1,opacity:.6,interactive:false}).addTo(map)});
function selectionPoints(){const min=until-windowHours*3600;return data.points.filter(p=>p[2]>=min&&p[2]<=until&&(!city||data.cities[p[4]][2]===city));}
function link(){if(!data)return;const u=new URL(location.href);const center=map.getCenter();u.searchParams.set('lat',center.lat.toFixed(4));u.searchParams.set('lon',center.lng.toFixed(4));u.searchParams.set('z',map.getZoom().toFixed(2));u.searchParams.set('lang',en?'en':'pt');u.searchParams.set('hours',windowHours);if(city)u.searchParams.set('city',city);else u.searchParams.delete('city');if(riskMode)u.searchParams.set('view','forecast');else u.searchParams.delete('view');if(Math.abs(until-Date.parse(data.generated_at)/1000)>120)u.searchParams.set('at',Math.round(until));else u.searchParams.delete('at');history.replaceState(null,'',u);}
function render(list=true){if(!data)return;const selected=selectionPoints();$('count').textContent=fmt(selected.length);$('count-label').textContent=words.window(windowHours);$('time-label').textContent=Math.abs(until-Date.parse(data.generated_at)/1000)<120?words.now:words.replay;$('time-date').textContent=when(until*1000)+' · Brasília';$('time').value=(until-Date.parse(data.generated_at)/1000)/3600+72;
 document.querySelectorAll('[data-hours]').forEach(b=>b.setAttribute('aria-pressed',+b.dataset.hours===windowHours));$('reset').hidden=!city;
 if(list){const counts=new Map();for(const p of selected)if(data.cities[p[4]][0])counts.set(p[4],(counts.get(p[4])||0)+1);const top=[...counts].sort((a,b)=>b[1]-a[1]).slice(0,5);const html=top.map(([id,n])=>{const c=data.cities[id];return `<li><button data-city="${esc(c[2])}"><span><span class="city">${esc(title(c[0])||words.unknown)}</span><span class="state">${esc(title(c[1]))}</span></span><span class="place-count">${fmt(n)}</span></button></li>`}).join('')||`<li>${words.empty}</li>`;if(html!==lastList){$('places').innerHTML=html;lastList=html;}}
 draw();}
function histogram(){const counts=new Array(72).fill(0),end=Date.parse(data.generated_at)/1000;for(const p of data.points){const k=Math.floor((p[2]-(end-72*3600))/3600);if(k>=0&&k<72)counts[k]++;}const max=Math.max(...counts,1);$('histogram').innerHTML=counts.map((n,i)=>`<rect x="${i*10}" y="${44-40*n/max}" width="8" height="${Math.max(1,40*n/max)}" fill="#d1783d" opacity=".6"/>`).join('');$('start-date').textContent=when((end-72*3600)*1000);$('end-date').textContent=when(end*1000);}
function freshness(){const age=Date.now()-Date.parse(data.generated_at),old=age>2*3600000;$('freshness').dataset.stale=String(old||fallback||!!data.coverage.missing_days?.length);$('freshness').textContent=`${fallback?words.offline+' · ':''}${words.updated}: ${data.latest_detection?when(Date.parse(data.latest_detection))+' · Brasília':'—'}${data.coverage.missing_days?.length?' · '+words.partial:''}`;$('coverage').textContent=words.scope+(data.coverage.missing_days?.length?' '+words.partial:'')+(old?' '+(en?'This snapshot is more than two hours old.':'Esta captura tem mais de duas horas.'):'');}
async function load(){try{const r=await fetch('/api/fires',{signal:AbortSignal.timeout(45000)});if(!r.ok)throw Error();data=await r.json();fallback=false;}catch{if(!data){const r=await fetch('/data/fires-live.json');if(!r.ok)throw Error('Feed unavailable');data=await r.json();}fallback=true;}if(!data?.points||!data.generated_at)throw Error('Invalid feed');until=Math.min(Date.parse(data.generated_at)/1000,+q.get('at')||Infinity);if(until<Date.parse(data.generated_at)/1000-72*3600)until=Date.parse(data.generated_at)/1000;histogram();freshness();project();render();if(city)focusCity(city,false);else if(q.has('lat')&&Number.isFinite(+q.get('lat'))&&Number.isFinite(+q.get('lon'))&&+q.get('lat')>=-20&&+q.get('lat')<=7&&+q.get('lon')>=-75&&+q.get('lon')<=-43)map.setView([+q.get('lat'),+q.get('lon')],Math.max(3,Math.min(14,+q.get('z')||5)),{animate:false});if(q.get('view')==='forecast'&&forecast)setRisk(true);}
function stop(){playing?.kill();playing=null;$('play').innerHTML='<svg viewBox="0 0 20 20"><path d="m6 3 11 7-11 7Z"/></svg>';$('play').setAttribute('aria-label',en?'Play last 72 hours':'Reproduzir últimas 72 horas');}
$('play').onclick=()=>{if(!data||riskMode)return;if(playing){stop();link();return;}const end=Date.parse(data.generated_at)/1000,start=end-72*3600;const clock={t:until>=end-60?start:until};$('play').innerHTML='<svg viewBox="0 0 20 20"><path d="M5 3h4v14H5zm7 0h4v14h-4z"/></svg>';$('play').setAttribute('aria-label',en?'Pause replay':'Pausar');let tick=0;playing=gsap.to(clock,{t:end,duration:18*(end-clock.t)/(72*3600),ease:'none',onUpdate:()=>{until=clock.t;render(++tick%15===0)},onComplete:()=>{stop();render();link()}});};
$('time').oninput=()=>{if(!data)return;stop();until=Date.parse(data.generated_at)/1000-(72-+$('time').value)*3600;render()};$('time').onchange=link;
$('now').onclick=()=>{if(!data)return;stop();until=Date.parse(data.generated_at)/1000;render();link()};
for(const b of document.querySelectorAll('[data-hours]'))b.onclick=()=>{windowHours=+b.dataset.hours;render();link()};
function focusCity(id,animate=true){city=id;const points=selectionPoints();if(points.length){const bounds=L.latLngBounds(points.map(p=>[p[0],p[1]]));map.flyToBounds(bounds,{maxZoom:10,paddingTopLeft:mobile()?[30,300]:[430,110],paddingBottomRight:mobile()?[30,200]:[80,200],duration:animate?.6:0,animate:animate&&!matchMedia('(prefers-reduced-motion:reduce)').matches});}render();link();}
$('places').onclick=e=>{const b=e.target.closest('[data-city]');if(b)focusCity(b.dataset.city)};
$('reset').onclick=()=>{city=null;home();render();link()};
map.on('click',e=>{if(riskMode||!data)return;const pt=canvasPoint(e.latlng);let best=null,dist=12;for(const i of visible){const d=pt.distanceTo(px[i]);if(d<dist){dist=d;best=data.points[i];}}if(!best)return;const p=best,c=data.cities[p[4]];L.popup().setLatLng([p[0],p[1]]).setContent(`<div class="fire-popup"><b>${esc(title(c[0])||words.unknown)}</b><br>${esc(title(c[1]))}<small>${esc(when(p[2]*1000))} · Brasília<br>${esc(data.satellites[p[3]])}<br>${p[0].toFixed(4)}, ${p[1].toFixed(4)}</small></div>`).openOn(map);});
$('share-place').onclick=async()=>{if(!data)return;link();try{await navigator.clipboard.writeText(location.href);$('share-place').querySelector('span').textContent=words.copied;setTimeout(()=>$('share-place').querySelector('span').textContent=words.share,2000)}catch{prompt(en?'Copy this link':'Copie este link',location.href)}};
function setRisk(on){if(!forecast&&on)return;riskMode=on;stop();$('observed').setAttribute('aria-pressed',!on);$('predicted').setAttribute('aria-pressed',on);$('observed-summary').hidden=on;$('forecast-summary').hidden=!on;document.querySelector('.windows').hidden=on;$('timebar').hidden=on;$('places').hidden=on;$('place-heading').hidden=on;$('map-key').querySelector('span').textContent=on?(en?'Priority bands: top 1%, 5%, 10%':'Faixas de prioridade: 1%, 5%, 10%'):words.key;if(on){city=null;home(true);$('freshness').textContent=(en?'Forecast issued ':'Previsão emitida em ')+when(Date.parse(forecast.issued_at));}else freshness();project();link();}
$('observed').onclick=()=>setRisk(false);$('predicted').onclick=()=>setRisk(true);
load().catch(()=>{$('freshness').textContent=en?'INPE data is unavailable. Please try again shortly.':'Os dados do INPE estão indisponíveis. Tente novamente em instantes.'});
fetch('/api/fire-forecast').then(r=>{if(!r.ok)throw Error();return r.json()}).catch(()=>fetch('/data/fire-forecast.json').then(r=>r.ok?r.json():null)).then(f=>{if(!f||Date.parse(f.valid_until)<Date.now())return;forecast=f;$('predicted').hidden=false;$('model-note').textContent=en?f.note_en:f.note_pt;if(q.get('view')==='forecast'&&data)setRisk(true)}).catch(()=>{});
setInterval(()=>{if(!playing&&!riskMode&&Math.abs(until-Date.parse(data?.generated_at)/1000)<120)load().catch(()=>{});else if(data)freshness()},300000);
window.fireDemo={map,home,focusCity,get data(){return data},get until(){return until},seek(h){until=Date.parse(data.generated_at)/1000-(72-h)*3600;render()},setRisk,get ready(){return !!data}};

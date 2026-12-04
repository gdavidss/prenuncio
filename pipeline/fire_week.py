"""Independent 7-day fire-detection model. Does not alter the annual PRODES benchmark.
Target: AQUA afternoon thermal detections in each 0.1-degree Legal Amazon cell.
A forecast at UTC day D uses detections strictly before D. All labels finish before fitting.
Train 2017–2022, select versus persistence on 2023, report untouched 2024–2025.
This ranks satellite activity; it does not estimate fire spread or calibrated fire probability.
"""
from pathlib import Path
import json,sys,glob,datetime
import numpy as np
import pandas as pd
import lightgbm as lgb
from scipy.ndimage import uniform_filter, distance_transform_edt
from shapely.geometry import shape
from shapely import contains_xy
ROOT=Path(__file__).resolve().parents[1]; OUT=ROOT/'data/fire-live';OUT.mkdir(exist_ok=True)
C=.1; W=-74; N=6; ROWS=250; COLS=310
START=np.datetime64('2014-01-01'); TODAY=np.datetime64(datetime.datetime.now(datetime.timezone.utc).date())
DAYS=int((TODAY-START)/np.timedelta64(1,'D')); rng=np.random.default_rng(43)
boundary=json.load(open(ROOT/'web/lib/amazon-boundary.json'))
geom=shape({'type':'MultiPolygon','coordinates':boundary})
lat=N-(np.arange(ROWS)+.5)*C;lon=W+(np.arange(COLS)+.5)*C
xx,yy=np.meshgrid(lon,lat);mask=contains_xy(geom,xx,yy);idx=np.flatnonzero(mask);lookup=np.full(ROWS*COLS,-1,np.int32);lookup[idx]=np.arange(len(idx))
cache=OUT/f'daily-{TODAY}.npz'
if cache.exists(): daily=np.load(cache)['daily']
else:
 daily=np.zeros((DAYS,len(idx)),np.uint16)
 paths=[]
 for y in range(2014,2026):
  paths+=list((ROOT/'data/raw/fire').rglob(f'focos_br_ref_{y}.csv'))
 paths+=sorted((ROOT/'data/raw/fire_2026').glob('aqua_2026*.csv'))
 for path in paths:
  df=pd.read_csv(path);dt='data_pas' if 'data_pas' in df else 'data_hora_gmt'
  if 'satelite' in df:df=df[df.satelite=='AQUA_M-T']
  rr=np.floor((N-df.lat.to_numpy())/C).astype(int);cc=np.floor((df.lon.to_numpy()-W)/C).astype(int)
  day=(pd.to_datetime(df[dt]).to_numpy().astype('datetime64[D]')-START).astype(int)
  valid=(rr>=0)&(rr<ROWS)&(cc>=0)&(cc<COLS)&(day>=0)&(day<DAYS)
  day=day[valid];cell=lookup[rr[valid]*COLS+cc[valid]];valid=cell>=0
  np.add.at(daily,(day[valid],cell[valid]),1)
  print(path.name,int(daily.sum()),flush=True)
 np.savez_compressed(cache,daily=daily)
print('daily',daily.shape,int(daily.sum()),flush=True)
prefix=np.concatenate([np.zeros((1,len(idx)),np.uint32),np.cumsum(daily,axis=0,dtype=np.uint32)])
def total(a,b):return (prefix[max(0,b)]-prefix[max(0,a)]).astype(np.float32)
def spread(v,size=5):
 grid=np.zeros((ROWS,COLS),np.float32);grid.ravel()[idx]=v
 return uniform_filter(grid,size=size,mode='constant').ravel()[idx]
NAMES=['lat','lon','sin_day','cos_day','last1','last7','last28','last90','previous_year28','neighbors7','neighbors28','distance7']
def feats(d):
 a=total(d-7,d);b=total(d-28,d);c=total(d-379,d-351)
 grid=np.ones((ROWS,COLS),bool);grid.ravel()[idx[a>0]]=False
 dist=distance_transform_edt(grid).ravel()[idx]*C*111
 doy=int((START+np.timedelta64(d,'D')-np.datetime64(str(START+np.timedelta64(d,'D'))[:4]+'-01-01'))/np.timedelta64(1,'D'))
 return np.column_stack([yy.ravel()[idx],xx.ravel()[idx],np.full(len(idx),np.sin(doy*2*np.pi/365.25)),np.full(len(idx),np.cos(doy*2*np.pi/365.25)),total(d-1,d),a,b,total(d-90,d),c,spread(a),spread(b),np.minimum(dist,500)]).astype(np.float32)
def year(d):return int(str(START+np.timedelta64(d,'D'))[:4])
origins=list(range(int((np.datetime64('2017-01-02')-START)/np.timedelta64(1,'D')),DAYS-6,7))
def build(origins):
 xs=[];ys=[];weights=[]
 for d in origins:
  y=total(d,d+7);pos=np.flatnonzero(y>0);neg=np.flatnonzero(y==0);n=min(1800,len(neg));selected=np.r_[pos,rng.choice(neg,n,replace=False)]
  xs.append(feats(d)[selected]);ys.append(y[selected]);weights.append(np.r_[np.ones(len(pos)),np.full(n,len(neg)/max(n,1))])
 return np.concatenate(xs),np.concatenate(ys),np.concatenate(weights)
def fit(origins):
 X,y,w=build(origins);print('fit',X.shape,flush=True)
 model=lgb.train({'objective':'poisson','metric':'poisson','num_leaves':31,'learning_rate':.05,'min_data_in_leaf':100,'lambda_l2':5,'num_threads':4,'verbosity':-1,'seed':43},lgb.Dataset(X,label=y,weight=w,feature_name=NAMES),num_boost_round=180)
 return model
model=fit([d for d in origins if year(d+6)<=2022])
def cap(p,y):
 n=max(1,int(len(p)*.05));order=np.argsort(-p,kind='stable')[:n]
 return float(y[order].sum()/y.sum()) if y.sum() else None
results={}
for y in [2023,2024,2025]:
 rows=[]
 for d in origins:
  if year(d)!=y or year(d+6)!=y:continue
  X=feats(d);truth=total(d,d+7)
  rows.append({'date':str(START+np.timedelta64(d,'D')),'detections':int(truth.sum()),'model':cap(model.predict(X),truth),'persistence':cap(X[:,9]+.1*X[:,10]+.01*X[:,8],truth)})
 results[str(y)]={'weeks':len(rows),'model_cap5':float(np.mean([r['model'] for r in rows if r['model'] is not None])),'persistence_cap5':float(np.mean([r['persistence'] for r in rows if r['persistence'] is not None])),'weekly':rows}
 print(y,{k:v for k,v in results[str(y)].items() if k!='weekly'},flush=True)
selected='lightgbm' if results['2023']['model_cap5']>results['2023']['persistence_cap5'] else 'persistence'
report={'target':'AQUA_M-T detections over next 7 days','resolution_degrees':C,'cells':len(idx),'fit_years':'2017–2022','selection_year':2023,'test_years':[2024,2025],'selected':selected,'results':results,'inputs':NAMES,'weather_inputs':False,'scope':'Brazilian Legal Amazon','issued_at':datetime.datetime.now(datetime.timezone.utc).isoformat()}
json.dump(report,open(OUT/'evaluation.json','w'),indent=2)
X=feats(DAYS)
if selected=='lightgbm':
 live=fit(origins);live.save_model(str(OUT/'model.txt'));score=live.predict(X)
else:score=X[:,9]+.1*X[:,10]+.01*X[:,8]
order=np.argsort(-score,kind='stable');top=order[:int(len(idx)*.1)];cells=[]
for rank,k in enumerate(top):cells.append([round(float(yy.ravel()[idx[k]]),3),round(float(xx.ravel()[idx[k]]),3),1 if rank<len(idx)*.01 else 5 if rank<len(idx)*.05 else 10])
cap24=results['2024']['model_cap5' if selected=='lightgbm' else 'persistence_cap5'];cap25=results['2025']['model_cap5' if selected=='lightgbm' else 'persistence_cap5']
forecast={'model':'prenuncio-fire-week-1','selected':selected,'issued_at':report['issued_at'],'origin':str(TODAY)+'T00:00:00Z','valid_until':str(TODAY+np.timedelta64(7,'D'))+'T00:00:00Z','cell_degrees':C,'cells':cells,'evaluation':{y:{k:v for k,v in results[y].items() if k!='weekly'} for y in results},'note_pt':f'Modelo experimental de detecções AQUA para sete dias. Células de cerca de 11 km. No teste, os 5% de células mais bem classificados concentraram {cap24:.0%} das detecções em 2024 e {cap25:.0%} em 2025 (média semanal). Sem meteorologia ou simulação de propagação.','note_en':f'Experimental seven-day AQUA detection model. Roughly 11 km cells. The top 5% captured {cap24:.0%} of detections in 2024 and {cap25:.0%} in 2025 (weekly mean). No weather input or fire-spread simulation.'}
json.dump(forecast,open(ROOT/'web/data/fire-forecast.json','w'),separators=(',',':'))
print('forecast written',selected,len(cells),flush=True)

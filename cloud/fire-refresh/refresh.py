"""Daily inference for frozen fire-week-1 weights. Refreshes observations, not benchmark scores.
Only the two dedicated Prenúncio buckets are writable by this job's service account.
"""
import io,json,datetime,urllib.request
from concurrent.futures import ThreadPoolExecutor
import numpy as np
import pandas as pd
import lightgbm as lgb
from scipy.ndimage import uniform_filter,distance_transform_edt
from google.cloud import storage
client=storage.Client();private=client.bucket('prenuncio-fire-state-484918');public=client.bucket('prenuncio-fire-public-484918')
def download(name):return private.blob(name).download_as_bytes()
state=np.load(io.BytesIO(download('recent.npz')))
daily=state['daily'];idx=state['idx'];start=np.datetime64(str(state['start']));today=np.datetime64(datetime.datetime.now(datetime.timezone.utc).date());days=int((today-start)/np.timedelta64(1,'D'))
if days<daily.shape[0]:raise RuntimeError('Clock precedes cached observations')
if days>daily.shape[0]:daily=np.pad(daily,((0,days-daily.shape[0]),(0,0)))
lookup=np.full(250*310,-1,np.int32);lookup[idx]=np.arange(len(idx))
def pull(offset):
 day=today-np.timedelta64(offset,'D');stamp=str(day).replace('-','')
 url=f'https://dataserver-coids.inpe.br/queimadas/queimadas/focos/csv/diario/Brasil/focos_diario_br_{stamp}.csv'
 with urllib.request.urlopen(url,timeout=45) as r:df=pd.read_csv(r)
 required={'satelite','lat','lon','data_hora_gmt'}
 if not required.issubset(df.columns):raise RuntimeError('Unexpected INPE schema')
 df=df[df.satelite=='AQUA_M-T'];rr=np.floor((6-df.lat.to_numpy())/.1).astype(int);cc=np.floor((df.lon.to_numpy()+74)/.1).astype(int)
 valid=(rr>=0)&(rr<250)&(cc>=0)&(cc<310);cell=lookup[rr[valid]*310+cc[valid]];row=np.zeros(len(idx),np.uint16);np.add.at(row,cell[cell>=0],1)
 return int((day-start)/np.timedelta64(1,'D')),row
# All expected files must succeed; otherwise preserve the previous published forecast.
with ThreadPoolExecutor(max_workers=4) as pool:
 for d,row in pool.map(pull,range(1,15)):
  if d>=0:daily[d]=row
if daily[-7:].sum()==0:raise RuntimeError('No reference-satellite detections in last week')
daily=daily[-400:];start=today-np.timedelta64(len(daily),'D');d=len(daily)
prefix=np.concatenate([np.zeros((1,len(idx)),np.uint32),np.cumsum(daily,axis=0,dtype=np.uint32)])
def total(a,b):return (prefix[max(0,b)]-prefix[max(0,a)]).astype(np.float32)
def spread(v):
 g=np.zeros((250,310),np.float32);g.ravel()[idx]=v;return uniform_filter(g,size=5,mode='constant').ravel()[idx]
a=total(d-7,d);b=total(d-28,d);c=total(d-379,d-351);g=np.ones((250,310),bool);g.ravel()[idx[a>0]]=False
lat=6-(idx//310+.5)*.1;lon=-74+(idx%310+.5)*.1;doy=int((today-np.datetime64(str(today)[:4]+'-01-01'))/np.timedelta64(1,'D'))
X=np.column_stack([lat,lon,np.full(len(idx),np.sin(doy*2*np.pi/365.25)),np.full(len(idx),np.cos(doy*2*np.pi/365.25)),total(d-1,d),a,b,total(d-90,d),c,spread(a),spread(b),np.minimum(distance_transform_edt(g).ravel()[idx]*.1*111,500)]).astype(np.float32)
model=lgb.Booster(model_str=download('model.txt').decode());score=model.predict(X,num_threads=2);order=np.argsort(-score,kind='stable')[:int(len(idx)*.1)]
f=json.loads(download('forecast-template.json'));f['issued_at']=datetime.datetime.now(datetime.timezone.utc).isoformat();f['origin']=str(today)+'T00:00:00Z';f['valid_until']=str(today+np.timedelta64(7,'D'))+'T00:00:00Z';f['observations_through']=str(today-np.timedelta64(1,'D'))
f['cells']=[[round(float(lat[k]),3),round(float(lon[k]),3),1 if rank<len(idx)*.01 else 5 if rank<len(idx)*.05 else 10] for rank,k in enumerate(order)]
blob=public.blob('forecast.json');blob.cache_control='public,max-age=300';blob.upload_from_string(json.dumps(f,separators=(',',':')),content_type='application/json')
buf=io.BytesIO();np.savez_compressed(buf,daily=daily,idx=idx,start=str(start));private.blob('recent.npz').upload_from_string(buf.getvalue(),content_type='application/octet-stream')
print(json.dumps({'origin':f['origin'],'cells':len(f['cells']),'last7_reference_detections':int(daily[-7:].sum())}))

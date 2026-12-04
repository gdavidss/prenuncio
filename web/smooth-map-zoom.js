// Continuous pointer-anchored zoom for Leaflet 1.9.4. The stock wheel handler
// ignores input during CSS zoom transitions. Use Leaflet's pinch rendering path
// to transform all layers together, then redraw once the gesture settles.
export function smoothMapZoom(map) {
 const container=map.getContainer(),reduce=matchMedia('(prefers-reduced-motion:reduce)');
 const state={target:null,anchor:null,point:null,time:0,frame:0,direction:0};
 let starting=false;
 function finish(){
  cancelAnimationFrame(state.frame);state.frame=0;
  if(state.target===null)return;
  state.target=null;state.direction=0;map._moveEnd(true);
 }
 function step(now){
  const current=map.getZoom(),dt=Math.max(0,Math.min(64,now-state.time)),gap=state.target-current;
  const done=reduce.matches||Math.abs(gap)<.002;
  const zoom=done?state.target:current+gap*(1-Math.exp(-dt/65));
  state.time=now;
  const center=map.unproject(map.project(state.anchor,zoom).subtract(state.point.subtract(map.getSize().divideBy(2))),zoom);
  map._move(center,zoom,{pinch:true,round:false});
  if(done)finish();else state.frame=requestAnimationFrame(step);
 }
 function by(delta,point=map.getSize().divideBy(2)){
  if(!Number.isFinite(delta)||delta===0)return;
  if(state.target===null){
   map._stop();state.target=map.getZoom();state.time=performance.now();
   state.point=point;state.anchor=map.containerPointToLatLng(point);
   starting=true;map._moveStart(true,false);starting=false;
  }
  // Reversing the gesture should reverse the motion immediately, not first
  // finish travelling toward the previous target.
  if(state.direction&&Math.sign(delta)!==state.direction)state.target=map.getZoom();
  state.direction=Math.sign(delta);
  state.target=Math.max(map.getMinZoom(),Math.min(map.getMaxZoom(),state.target+delta));
  if(point.distanceTo(state.point)>.5){state.point=point;state.anchor=map.containerPointToLatLng(point);}
  if(!state.frame)state.frame=requestAnimationFrame(step);
 }
 function wheel(event){
  if(event.target.closest('.leaflet-control, .leaflet-popup'))return;
  event.preventDefault();
  const pixels=event.deltaY*(event.deltaMode===1?100/3:event.deltaMode===2?map.getSize().y:1);
  by(-pixels*(event.ctrlKey?.02:.005),map.mouseEventToContainerPoint(event));
 }
 function externalMove(){if(!starting)finish();}
 function doubleClick(event){by(event.originalEvent.shiftKey?-1:1,event.containerPoint);}
 const zoomIn=map.zoomIn,zoomOut=map.zoomOut;
 map.scrollWheelZoom.disable();map.doubleClickZoom.disable();
 map.zoomIn=(delta=map.options.zoomDelta)=>(by(delta),map);
 map.zoomOut=(delta=map.options.zoomDelta)=>(by(-delta),map);
 container.addEventListener('wheel',wheel,{passive:false});
 container.addEventListener('pointerdown',finish);
 map.on('movestart',externalMove);map.on('dblclick',doubleClick);
 map.once('unload',()=>{
  cancelAnimationFrame(state.frame);container.removeEventListener('wheel',wheel);
  container.removeEventListener('pointerdown',finish);map.off('movestart',externalMove);map.off('dblclick',doubleClick);
  map.zoomIn=zoomIn;map.zoomOut=zoomOut;
 });
}

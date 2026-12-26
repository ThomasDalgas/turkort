'use strict';
// Coordinates are in metres in the diagram's local projection.
function walkMeter(xs, ys, saved = {}) {
  const segments = [];
  let length = 0;
  for (let i=1;i<xs.length;i++) {
    const x=xs[i-1], y=ys[i-1], dx=xs[i]-x, dy=ys[i]-y;
    const size=Math.hypot(dx,dy);
    if (!size) continue;
    segments.push({x,y,ux:dx/size,uy:dy/size,size,start:length});
    length+=size;
  }
  let walked=saved.walked||0, along=saved.along??null;
  let last=null, outside=false, since=null;
  function sample(x,y,accuracy,time) {
    if (!(accuracy<=30)) {
      since=null;
      return null;
    }
    const step=last ? Math.hypot(x-last.x,y-last.y) : 0;
    const elapsed=last ? (time-last.time)/1000 : 0;
    if (last && elapsed<=0) return null;
    if (last && step>elapsed*4+Math.max(12,accuracy+last.accuracy) && elapsed<30) { since=null; return null; }
    if (!last || step>=Math.max(5,accuracy,last.accuracy)) {
      if (last && elapsed<120 && step<=elapsed*4+10) walked+=step;
      last={x,y,accuracy,time};
    }
    let nearest=Infinity, best=Infinity, matched=0;
    for (const s of segments) {
      const dx=x-s.x, dy=y-s.y;
      const t=Math.max(0,Math.min(s.size,dx*s.ux+dy*s.uy));
      const distance=Math.hypot(dx-t*s.ux,dy-t*s.uy);
      nearest=Math.min(nearest,distance);
      const at=s.start+t;
      // Prefer nearby legs at crossings, then the forward leg on retraced paths.
      const delta=along===null ? 0 : at-along;
      const score=distance+(along===null && at>50 ? 6 : 0)+Math.min(35,0.12*Math.abs(delta))+(delta < -0.5 ? 4 : 0);
      if (score<best) { best=score; matched=at; }
    }
    if (nearest>50+accuracy) {
      if (since===null) since=time;
      if (time-since>=10000) outside=true;
    } else {
      since=null;
      if (nearest<35) outside=false;
    }
    if (nearest<=35) along=matched;
    return {walked,along,remaining:along===null?null:length-along,nearest,outside,length};
  }
  return {sample,length,pause(){last=null; since=null; outside=false;}};
}

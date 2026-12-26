'use strict';
const $ = selector => document.querySelector(selector);
const state = $('#state');
function shape(parent, tag, attrs) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k,v] of Object.entries(attrs)) node.setAttribute(k,v);
  $(parent).append(node);
  return node;
}
async function start() {
  const encoded = location.hash.slice(1);
  if (!encoded) { state.textContent = 'Scan turens QR-kode for at åbne kortet.'; return; }
  if (encoded.length > 150000) throw Error();
  const bytes = Uint8Array.from(atob(encoded.replaceAll('-','+').replaceAll('_','/')), c=>c.charCodeAt(0));
  const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip')).getReader();
  const chunks = [];
  let size = 0;
  while (true) {
    const {value,done} = await reader.read();
    if (done) break;
    if ((size += value.length)>500000) throw Error();
    chunks.push(value);
  }
  const [r,xml] = JSON.parse(await new Blob(chunks).text());
  const doc = new DOMParser().parseFromString(xml,'application/xml');
  const coords = tag => Array.from(doc.querySelectorAll(tag), p=>[+p.getAttribute('lat'),+p.getAttribute('lon')]);
  const pts = coords('trkpt'), via = coords('wpt');
  if (pts.length<2 || via.length!==3 || r.length!==11) throw Error();
  $('#title').textContent = r[0];
  $('#info').textContent = (+r[2]/1000).toFixed(1).replace('.',',')+' km · '+r[1];
  $('#land').setAttribute('points',r[9]);
  for (const points of r[10].split(';')) if(points) shape('#roads','polyline',{points});
  $('#track').setAttribute('points',r[8]);
  for (const text of r.slice(3,7)) {
    const item=document.createElement('li');
    item.textContent=text;
    $('#directions').append(item);
  }
  $('#file').href=URL.createObjectURL(new Blob([xml],{type:'application/gpx+xml'}));
  const file=new File([xml],'Tur.gpx',{type:'application/gpx+xml'});
  for(const link of [$('#file'),$('#saveTrack')]) {
    link.href=$('#file').href;
    link.download=file.name;
  }
  const share={files:[file]};
  if(navigator.share && navigator.canShare?.(share)) {
    const button=$('#shareTrack');
    button.style.display='inline-block';
    button.onclick=async()=>{
      $('#shareStatus').textContent='';
      try { await navigator.share(share); }
      catch(e) {
        if(e.name!=='AbortError') $('#shareStatus').textContent='Gem GPX-filen og åbn den i din navigationsapp.';
      }
    };
  }
  $('#maps').href='https://www.google.com/maps/dir/?'+new URLSearchParams({api:1,travelmode:'walking',destination:via[0].join(','),waypoints:via.slice(1).join('|')});
  // Match the source diagrams' local equirectangular projection.
  const xs=pts.map(p=>p[1]*63100), ys=pts.map(p=>p[0]*111320);
  const mid=a=>(Math.min(...a)+Math.max(...a))/2;
  const span=a=>Math.max(...a)-Math.min(...a);
  const cx=mid(xs), cy=mid(ys), scale=400/(1.28*Math.max(span(xs),span(ys)));
  const project=([lat,lon])=>[200+(lon*63100-cx)*scale,200-(lat*111320-cy)*scale];
  via.forEach((v,i)=>{
    const [x,y]=project(v);
    shape('#markers','circle',{cx:x,cy:y,r:10,fill:'#fff2d6'});
    shape('#markers','text',{x,y:y+4,'text-anchor':'middle','font-size':12,fill:'#102938'}).textContent='HAB'[i];
  });
  const button=$('#gps'), fix=$('#fix'), dot=$('#here');
  let watch=null, position=null, zoom=1;
  function view() {
    const side=400/zoom;
    const origin=v=>Math.max(0,Math.min(400-side,v-side/2));
    const [x,y]=position||[200,200];
    $('svg').setAttribute('viewBox',[origin(x),origin(y),side,side].join(' '));
    $('#pin').setAttribute('r',6/zoom);
    $('#pin').setAttribute('stroke-width',2/zoom);
    $('#track').setAttribute('stroke-width',3/zoom);
  }
  $('#zoom').onclick=()=>{
    zoom=zoom===1?3:1;
    $('#zoom').textContent=zoom===1?'Zoom ind':'Hele turen';
    view();
  };
  const key='walk:'+encoded.slice(-24);
  let saved;
  try { saved=JSON.parse(sessionStorage.getItem(key))||{}; } catch { saved={}; }
  let meter=walkMeter(xs,ys,saved);
  function distance(m) {
    return m<1000 ? Math.round(m)+' m' : (m/1000).toFixed(2).replace('.',',')+' km';
  }
  function display({walked=0,along=null,outside=false,nearest=0}) {
    $('#walked').textContent=distance(walked);
    $('#left').textContent=along===null?'–':distance(meter.length-along);
    $('progress').value=along===null?0:along/meter.length;
    const warning=$('#warning');
    warning.hidden=!outside;
    if(outside) warning.textContent='Du er ca. '+distance(nearest)+' fra ruten. Tjek den gule linje.';
    try { sessionStorage.setItem(key,JSON.stringify({walked,along})); } catch {}
  }
  display(saved);
  $('#reset').onclick=()=>{
    if(!confirm('Vil du nulstille den målte distance?')) return;
    meter=walkMeter(xs,ys);
    display({});
  };
  function hide() {
    position=null;
    dot.setAttribute('visibility','hidden');
    view();
  }
  function stop() {
    if(watch!==null) navigator.geolocation.clearWatch(watch);
    watch=null;
    meter.pause();
    document.querySelector("#warning").hidden=true;
    button.textContent='Vis min position';
    hide();
    fix.textContent='GPS er slået fra.';
  }
  function update({coords,timestamp}) {
    if(watch===null) return;
    const sample=meter.sample(coords.longitude*63100,coords.latitude*111320,coords.accuracy,timestamp);
    if(sample) display(sample);
    const [x,y]=project([coords.latitude,coords.longitude]);
    if(Math.min(x,y)<0 || Math.max(x,y)>400) {
      hide();
      fix.textContent='Du er uden for kortet.';
      return;
    }
    position=[x,y];
    dot.setAttribute('transform','translate('+x+' '+y+')');
    dot.setAttribute('visibility','visible');
    $('#radius').setAttribute('r',coords.accuracy*scale);
    fix.textContent='Blå prik · nøjagtighed ca. '+Math.round(coords.accuracy)+' m';
    if(coords.accuracy>30) fix.textContent='Usikker GPS · afstandsmåling sat på pause';
    view();
  }
  button.onclick=()=>{
    if(watch!==null) return stop();
    if(!navigator.geolocation) { fix.textContent='Åbn kortet i Safari eller Chrome for GPS.'; return; }
    button.textContent='Stop GPS';
    fix.textContent='Finder din position …';
    watch=navigator.geolocation.watchPosition(update,err=>{
      hide();
      if(err.code===1) {
        stop();
        fix.textContent='Tillad placering i browseren, og prøv igen.';
      } else fix.textContent='Afventer GPS-signal …';
    },{enableHighAccuracy:true,timeout:30000,maximumAge:0});
  };
  addEventListener('pagehide',stop);
  $('main').hidden=false;
  state.textContent='Kort indlæst · Hold fanen åben uden net';
  if ('serviceWorker' in navigator) {
    try {
      await navigator.serviceWorker.register('./sw.js');
      await navigator.serviceWorker.ready;
      state.textContent='✓ Kort klar til offlinebrug';
    } catch { /* The open tab still works without a connection. */ }
  }
}
start().catch(()=>{state.textContent='Kortet kunne ikke åbnes. Scan igen i en opdateret Safari eller Chrome.';});

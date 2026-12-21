'use strict';
let geoSnapshot,geoBusy=false,geoId='',geoMinutes=0;
const geoColors={15:'#007c73',20:'#6e40b9',30:'#2262ca',60:'#bb6311'};

async function openGeoheat(id='',refresh=false){
  geoId=id;
  geoMinutes=0;
  if(geoBusy) return;
  geoBusy=true;
  $('geo-refresh').disabled=true;
  $('geo-state').textContent='Загрузка…';
  let error='';
  try{
    if(!refresh){
      geoSnapshot=(await api('/api/geoheat')).snapshot;
      drawGeoheat();
    }
    if(refresh || !geoSnapshot || Date.now()-geoSnapshot.updatedAt>86400000){
      const {snapshot,check}=await api('/api/geoheat','POST',{});
      geoSnapshot=snapshot;
      if(!check.ok) error='Обновление не удалось · '+check.stage+' '+(check.http[check.stage]||'');
    }
  }catch{error='Не удалось связаться с BBA'}
  finally{
    geoBusy=false;
    $('geo-refresh').disabled=false;
    $('geo-state').textContent=[error,geoSnapshot?'Снимок Geoheat · '+new Date(geoSnapshot.updatedAt).toLocaleString('ru-RU'):''].filter(Boolean).join(' / ');
    drawGeoheat();
  }
}

function drawGeoheat(){
  const stores=geoSnapshot?.stores||[];
  const active=stores.find(s=>s.id===geoId);
  const layers=$('geo-layers'),list=$('geo-list'),map=$('geo-map');
  for(const node of [map,layers,list]) node.replaceChildren();
  $('geo-detail').textContent='';
  const showAll=geoId===null;
  $('geo-title').textContent=showAll?'Все точки':active?active.type+' '+active.id:'Точка '+geoId;
  if(!stores.length)return;
  function choose(parent,title,selected,action){
    const button=document.createElement('button');
    button.type='button';
    button.setAttribute('aria-pressed',String(selected));
    button.textContent=title;
    button.onclick=action;
    parent.append(button);
    return button;
  }
  function focus(id){geoId=id;geoMinutes=0;drawGeoheat()}
  choose(list,'Все точки · '+stores.length,showAll,()=>focus(null));
  for(const store of stores){
    const button=choose(list,store.id+' · '+store.type,store===active,()=>focus(store.id));
    const label=document.createElement('small');
    label.textContent=store.address||store.name;
    button.append(label);
  }

  if(!showAll&&!active) return;
  const zones=(active?.zones||[]).slice().sort((a,b)=>b.minutes-a.minutes);
  if(zones.length){
    choose(layers,'Все зоны',!geoMinutes,()=>{geoMinutes=0;drawGeoheat()});
    for(const minutes of new Set(zones.map(z=>z.minutes).reverse())){
      const button=choose(layers,minutes+' мин',geoMinutes===minutes,()=>{geoMinutes=minutes;drawGeoheat()});
      button.style.borderLeft='5px solid '+(geoColors[minutes]||'#2262ca');
    }
  }
  if(active) $('geo-detail').textContent=[active.address,active.point.slice().reverse().map(v=>v.toFixed(5)).join(', '),
    zones.length?'':'Geoheat не вернул зоны доставки'].filter(Boolean).join(' · ');
  const visible=zones.filter(z=>!geoMinutes||geoMinutes===z.minutes);
  // Local equirectangular projection in kilometres, centred on the selected store.
  const [lon,lat]=(active||stores[0]).point;
  const project=([x,y])=>[(x-lon)*111.32*Math.cos(lat*Math.PI/180),(lat-y)*111.32];
  const points=showAll?stores:[active];
  let left=Infinity,right=-Infinity,top=Infinity,bottom=-Infinity;
  function include(p){
    const [x,y]=project(p);
    left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);
  }
  points.forEach(s=>include(s.point));
  for(const z of visible) for(const poly of z.polygons) for(const ring of poly) ring.forEach(include);
  const scale=Math.min(580/Math.max(.1,right-left),340/Math.max(.1,bottom-top));
  function xy(p){
    const [x,y]=project(p);
    return [(340+(x-(left+right)/2)*scale).toFixed(2),(210+(y-(top+bottom)/2)*scale).toFixed(2)];
  }
  const description='Geoheat · '+points.map(s=>s.id).join(', ')+(visible.length?' · зоны '+visible.map(z=>z.minutes).join(', ')+' мин':'');
  let svg='<svg viewBox="0 0 680 420" role="img" aria-label="'+esc(description)+'">';
  for(const z of visible){
    const color=geoColors[z.minutes]||'#2262ca';
    for(const poly of z.polygons){
      const d=poly.map(r=>'M'+r.map(p=>xy(p).join(',')).join('L')+'Z').join('');
      svg+='<path d="'+d+'" fill-rule="evenodd" fill="'+color+'" fill-opacity=".12" stroke="'+color+'" stroke-width="1.8"><title>'+z.minutes+' мин</title></path>';
    }
  }
  const km=[.01,.02,.05,.1,.2,.5,1,2,5,10,20,50,100].filter(v=>v*scale<=110).pop();
  if(km) svg+='<path d="M20 394v6h'+(km*scale)+'v-6" fill="none" stroke="#394a61" stroke-width="2"/><text x="20" y="389">'+(km<1?km*1000+' м':km+' км')+'</text>';
  svg+='<text x="634" y="26">С ↑</text>';
  const labels=[];
  for(const s of points){
    const [x,y]=xy(s.point).map(Number);
    let offset=-26;
    if(labels.some(([a,b])=>Math.abs(a-x)<54&&Math.abs(b-y)<35))offset=12;
    labels.push([x,y]);
    const color=s===active?'#154cc0':'#29445f';
    svg+='<g data-id="'+s.id+'" transform="translate('+x+' '+y+')"><circle r="7" stroke="white" stroke-width="3" fill="'+color+'"/><rect x="-24" y="'+offset+'" width="48" height="19" rx="5" fill="'+color+'"/><text x="0" y="'+(offset+14)+'" fill="white" text-anchor="middle">'+s.id+'</text></g>';
  }
  map.innerHTML=svg+'</svg>';
  for(const marker of map.querySelectorAll('g[data-id]')) marker.onclick=()=>focus(marker.dataset.id);
}

$('geo-refresh').onclick=()=>openGeoheat(geoId,true);
$('bench-cards').onclick=e=>{
  const id=e.target.closest('[data-map]')?.dataset.map;
  if(id){$('shop-select').value=id;load();navigate('geoheat')}
};

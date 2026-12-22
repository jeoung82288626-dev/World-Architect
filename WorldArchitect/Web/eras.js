// Keep the spatial parts separate. Biographies, attachments and links stay on the shared record.
export const spatialKinds = ['regions','people','places'];
const pinKeys = ['id','mapId','region','point','regionPoint','absent'];
const regionKeys = ['id','mapId','parent','name','note','owner','color','shapes','locked','absent'];
function position(kind,item) {
  const keys = kind === 'regions' ? regionKeys : pinKeys;
  return Object.fromEntries(keys.map(key=>[key,item[key] ?? (key==='point'||key==='regionPoint'?null:key==='absent'||key==='locked'?false:'')]));
}

export function snapshot(view) {
  const result = {backgrounds:(view.currentEra?.backgrounds || []).map(layer=>({...layer}))};
  for (const kind of spatialKinds) result[kind] = structuredClone(view[kind].map(item=>position(kind,item)));
  return result;
}

export function project(base,key) {
  const era = key && base.eras.find(e=>e.id===key);
  if (!era) return base;
  const view = {...base,currentEra:era};
  for (const kind of spatialKinds) {
    const rows = new Map(era[kind].map(item=>[item.id,item]));
    view[kind] = base[kind].map(item=>({...item,...position(kind,rows.get(item.id))}));
  }
  return view;
}

export function storeSpatial(base,key,kind,item) {
  const index = base[kind].findIndex(x=>x.id===item.id);
  if (index < 0) {
    // A new record is in the directory everywhere, visible only on the map where it was created.
    base[kind].push(key ? {...item,absent:true} : item);
    for (const era of base.eras) era[kind].push({...position(kind,item),absent:era.id!==key});
    return;
  }
  if (!key) {
    base[kind][index] = item;
    return;
  }
  const era = base.eras.find(e=>e.id===key);
  const at = era[kind].findIndex(x=>x.id===item.id);
  era[kind][at] = position(kind,item);
  const shared = {...item};
  for (const prop of Object.keys(era[kind][at])) delete shared[prop];
  Object.assign(base[kind][index],shared);
}

export function removeSpatial(w,id) {
  for (const era of w.eras || []) {
    const parent = era.regions.find(x=>x.id===id)?.parent || '';
    for (const kind of spatialKinds) {
      era[kind] = era[kind].filter(x=>x.id!==id);
      for (const item of era[kind]) {
        if (item.parent===id) item.parent=parent;
        if (item.region===id) {
          item.region=parent;
          delete item.regionPoint;
        }
      }
    }
    era.backgrounds = era.backgrounds.filter(layer=>layer.mapId!==id);
  }
}

export function mapChanges(view,previous) {
  const changes = [];
  for (const kind of spatialKinds) {
    const before = new Map(previous[kind].map(item=>[item.id,item]));
    for (const item of view[kind]) {
      const old = before.get(item.id);
      if (!old || (old.absent && item.absent)) continue;
      const fields = [];
      if (!!old.absent !== !!item.absent) fields.push(item.absent?'지도에서 숨김':'지도에 등장');
      else if (kind === 'regions') {
        if (old.name!==item.name) fields.push(old.name+' → '+item.name);
        if ((old.owner || '')!==(item.owner || '')) fields.push((old.owner || '미지정')+' → '+(item.owner || '미지정'));
        if (old.color!==item.color) fields.push('색상');
        if (JSON.stringify(old.shapes)!==JSON.stringify(item.shapes)) fields.push('경계');
        if ((old.parent || '')!==(item.parent || '')) fields.push('상위 지역');
        if ((old.note || '')!==(item.note || '')) fields.push('지역 설명');
      } else {
        if ((old.mapId || '')!==(item.mapId || '')) fields.push('소속 지도');
        if ((old.region || '')!==(item.region || '')) fields.push('소속 지역');
        if (String(old.point || '')!==String(item.point || '')) fields.push('위치');
        if (String(old.regionPoint || '')!==String(item.regionPoint || '')) fields.push('지역 이미지 위치');
      }
      if (fields.length) changes.push({kind,item,fields});
    }
  }
  return changes;
}

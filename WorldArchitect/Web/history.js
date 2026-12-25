import { spatialKinds } from './eras.js';

// put() only replaces a row, or appends a new spatial row on each era.
// Keep unrelated rows and immutable image bytes shared by the undo stack.
export function copyForRecord(source,kind,id,eraKey) {
  const next={...source,[kind]:source[kind].slice()};
  if (!spatialKinds.includes(kind)) return next;
  const index=source[kind].findIndex(item=>item.id===id);
  if (index>=0 && !eraKey) return next;
  if (index>=0) next[kind][index]={...source[kind][index]};
  next.eras=source.eras.map(era=>index<0 || era.id===eraKey ? {...era,[kind]:era[kind].slice()} : era);
  return next;
}

// Deletion, rewiring and other multi-record changes still require isolated copies.
export function copyForChange(source) {
  const next=structuredClone(source);
  next.map=source.map;
  next.maps.forEach((m,i)=>m.image=source.maps[i].image);
  next.regions.forEach((r,i)=>{if(r.image)r.image=source.regions[i].image;});
  next.eras.forEach((e,i)=>e.backgrounds.forEach((layer,j)=>layer.image=source.eras[i].backgrounds[j].image));
  if (source.artwork?.length) {
    // Share immutable image bytes and keep gallery references identical to their attachments.
    next.artwork.forEach((entry,i)=>entry.image=source.artwork[i].image);
    if (source.cover) next.cover=source.cover;
    for (const kind of ['people','places','notes']) source[kind].forEach((r,i)=>{
      if (r.image) next[kind][i].image=r.image;
      if (r.images) next[kind][i].images=r.images.slice();
    });
  }
  return next;
}

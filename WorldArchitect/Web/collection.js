export const pageSize = 64;
export function getPage(list,requested=0) {
  const total = list.length;
  const pages = Math.ceil(total/pageSize);
  const index = Math.max(0,Math.min(requested,pages-1));
  const offset = pageSize*index;
  return {total,pages,index,offset,rows:list.slice(offset,offset+pageSize)};
}

export function directory(w,kind,region,folded,search,filter={}) {
  const query = search.trim().toLowerCase();
  if (kind!=='regions') {
    const items=w[kind].filter(item=>{
      if (region && item.region!==region) return false;
      if (filter.only==='stars' && !item.favorite) return false;
      if (filter.only==='absent' && !item.absent) return false;
      if (filter.only==='unplaced' && (item.absent || (w.imageRegion?item.regionPoint:item.point))) return false;
      return !query || item.name.toLowerCase().includes(query) || item.role?.toLowerCase().includes(query);
    });
    if (filter.sort==='name') items.sort((a,b)=>a.name.localeCompare(b.name,'ko',{numeric:true}));
    if (filter.sort==='importance') items.sort((a,b)=>(b.importance||0)-(a.importance||0));
    return items.map(item=>({item}));
  }
  const groups = new Map(), counts = new Map();
  for (const person of w.people) counts.set(person.region,(counts.get(person.region) || 0)+1);
  for (const item of w.regions) {
    const key = item.parent || '';
    if (!groups.has(key)) groups.set(key,[]);
    groups.get(key).push(item);
  }
  const rows = [],pending = [];
  function enqueue(key,depth) {
    const children = groups.get(key) || [];
    for (let i=children.length-1;i>=0;i--) pending.push({item:children[i],depth});
  }
  enqueue(region || '',0);
  while (pending.length) {
    const {item,depth} = pending.pop();
    if (!query || item.name.toLowerCase().includes(query))
      rows.push({item,depth:query?0:depth,children:!query && groups.has(item.id),count:counts.get(item.id)||0});
    if (query || !folded.has(item.id)) enqueue(item.id,depth+1);
  }
  return rows;
}

// Group only markers visible at the current zoom. Members retain their original coordinates.
export function groupPins(pins,view,selected,hot) {
  const groups = new Map();
  const visible = [];
  for (const entry of pins) {
    const {point:[x,y],item} = entry;
    const px = view.ox+x*view.w, py = view.oy+y*view.h;
    if (px<0 || py<0 || px>view.width || py>view.height) continue;
    if (item.id===selected || item.id===hot) { visible.push(entry); continue; }
    const cell = Math.floor(x*view.w/74)+','+Math.floor(y*view.h/64);
    if (!groups.has(cell)) groups.set(cell,[]);
    groups.get(cell).push(entry);
  }
  for (const [cell,entries] of groups) {
    if (entries.length===1) { visible.push(entries[0]); continue; }
    let x=0,y=0;
    for (const {point} of entries) { x+=point[0]; y+=point[1]; }
    visible.push({cell,entries,point:[x/entries.length,y/entries.length]});
  }
  return visible;
}

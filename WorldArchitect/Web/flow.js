// Layer the forward edges, reserving separate lanes above the graph for returns.
// A cycle or an unreachable component is still editable in the diagram.
export function planFlow(nodes) {
  const lookup = new Map(nodes.map(n=>[n.id,n]));
  const incoming = new Map(nodes.map(n=>[n.id,0]));
  for (const n of nodes) for (const {target} of n.choices) {
    if (lookup.has(target)) incoming.set(target,incoming.get(target)+1);
  }
  const depth = new Map(), done = new Set();
  const roots = nodes.filter(n=>n.type==='시작' || !incoming.get(n.id));
  function walk(root) {
    if (done.has(root.id)) return;
    const queue = [root];
    for (let i=0;i<queue.length;i++) {
      const n=queue[i];
      if (done.has(n.id)) continue;
      done.add(n.id);
      const level=depth.get(n.id) || 0;
      depth.set(n.id,level);
      for (const {target} of n.choices) {
        const next=lookup.get(target);
        if (!next || done.has(target) || next.type==='시작') continue;
        depth.set(target,Math.max(depth.get(target) || 0,level+1));
        incoming.set(target,incoming.get(target)-1);
        if (incoming.get(target)===0) queue.push(next);
      }
    }
  }
  roots.forEach(walk);
  nodes.forEach(walk);
  const columns=[];
  for (const node of nodes) (columns[depth.get(node.id)] ??= []).push(node);
  const rows = columns.reduce((max,col)=>Math.max(max,col.length),1);
  const positions = new Map();
  columns.forEach((column,d)=>column.forEach((node,i)=>{
    positions.set(node.id,{x:34+d*324,y:48+(i+(rows-column.length)/2)*148});
  }));
  const edges=[];
  let lanes=0;
  for (const n of nodes) {
    const start=positions.get(n.id);
    const groups = new Map();
    for (const c of n.choices) if (positions.has(c.target)) {
      if (!groups.has(c.target)) groups.set(c.target,[]);
      groups.get(c.target).push(c);
    }
    const allowed=[...groups.values()].map(group=>group.length===1 ? group[0] :
      {target:group[0].target,label:group.length+'개 선택지',condition:group.map(c=>c.label).join(' / ')});
    allowed.forEach((c,i)=>{
      const end=positions.get(c.target);
      const offset=(i-(allowed.length-1)/2)*Math.min(19,66/allowed.length);
      const outside=end.x!==start.x+324;
      edges.push({from:n.id,to:c.target,label:c.label,condition:c.condition,
        offset,lane:outside?++lanes:0});
    });
  }
  for (const pos of positions.values()) pos.y+=lanes*38;
  return {positions,edges,width:Math.max(1,columns.length)*324-64,height:rows*148+48+lanes*38};
}

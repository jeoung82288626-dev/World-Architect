import { avatar, esc, btn, ib, empty, options, icon } from './ui.js';

const pairId = (a,b) => [a,b].sort().join(':');

// Older linked characters appear as dashed lines until a named relationship is added.
function getEdges(w, people) {
  const edges = [...w.relations];
  const pairs = new Set(edges.map(r=>pairId(r.from,r.to)));
  for (const person of w.people) for (const other of person.links || []) {
    const pair = pairId(person.id,other);
    if (!people.has(other) || other===person.id || pairs.has(pair)) continue;
    edges.push({from:person.id,to:other,name:'관련 기록',mutual:true,color:'var(--dim)'});
    pairs.add(pair);
  }
  return edges;
}

function graph(people, relations, center) {
  const ring = people.filter(p=>p.id !== center);
  const count = ring.length;
  const rx = Math.max(200, count*30);
  const ry = Math.max(163, count*24);
  const point = new Map();
  for (const [i,p] of ring.entries()) {
    const angle = count<=2 ? Math.PI*i : (i*2/count-.5)*Math.PI;
    point.set(p.id, count === 1 && !center ? [0,0] : [rx*Math.cos(angle),ry*Math.sin(angle)]);
  }
  if (center) point.set(center,[0,0]);
  const nodes = people.map(p=>{
    const [x,y] = point.get(p.id);
    return `<button class="characterNode ${p.id===center?'center':''} ${y<-1?'above':''}"
      data-action="people" data-key="${p.id}" title="${esc(p.name)} 상세" style="left:${x}px;top:${y}px">
      ${avatar(p)}<strong>${esc(p.name)}</strong></button>`;
  }).join('');
  const paths = [], labels = [];
  const groups = new Map();
  for (const r of relations) {
    const key = pairId(r.from,r.to);
    if (!groups.has(key)) groups.set(key,[]);
    groups.get(key).push(r);
  }
  for (const group of groups.values()) group.forEach((r,i)=>{
    const [x1,y1] = point.get(r.from), [x2,y2] = point.get(r.to);
    const len = Math.hypot(x2-x1,y2-y1) || 1;
    const dx = (x2-x1)/len, dy = (y2-y1)/len;
    const offset = (i-(group.length-1)/2)*42*(r.from===group[0].from?1:-1);
    const mx = (x1+x2)/2, my = (y1+y2)/2;
    const cx = mx-2*dy*offset, cy = my+2*dx*offset;
    const trim = (x,y)=>{
      const f = 37/Math.max(1,Math.hypot(cx-x,cy-y));
      return [x+(cx-x)*f,y+(cy-y)*f];
    };
    const start = trim(x1,y1), end = trim(x2,y2);
    const arrow = ([x,y]) => `<path fill="${r.color}" d="M0 0 L-11 -5 L-11 5 Z" transform="translate(${x} ${y}) rotate(${Math.atan2(y-cy,x-cx)*180/Math.PI})"/>`;
    paths.push(`<path d="M${start} Q${cx},${cy} ${end}" fill="none" stroke="${r.color}" stroke-width="2"
      ${r.id?'':'stroke-dasharray="5 6"'} />${r.id?arrow(end)+(r.mutual?arrow(start):''):''}`);
    labels.push(`<button data-action="${r.id?'editTool':'nameLink'}" data-key="${r.id || r.from+':'+r.to}"
      class="edgeTag" title="${esc(r.name)} · ${r.id?'관계 편집':'관계 지정'}"
      style="left:${mx-dy*offset}px;top:${my+dx*offset}px;--edge:${r.color}">${esc(r.name)}</button>`);
  });
  return `<div class="network scroll"><div class="networkBoard" style="min-width:${rx*2+175}px;min-height:${ry*2+186}px">
    <div class="networkCenter"><svg width="2" height="2" viewBox="-1 -1 2 2" aria-hidden="true">${paths.join('')}</svg>
      ${labels.join('')}${nodes}</div></div></div>`;
}

export function relationships(w,s) {
  const people = new Map(w.people.map(p=>[p.id,p]));
  const center = people.get(s.focusPerson)?.id;
  const all = getEdges(w,people);
  const edges = all.filter(r=>!center || r.from===center || r.to===center);
  const shown = new Set(edges.flatMap(r=>[r.from,r.to]));
  const compact = !center && w.people.length>40;
  const nodes = w.people.filter(p=>(!center && !compact) || p.id===center || shown.has(p.id));
  const network = !w.people.length ? empty('UsersRound','지도에서 인물을 먼저 추가해 주세요.',btn('map','Map','지도로 이동','outline')) :
    !nodes.length ? empty('UsersRound','인물을 선택하거나 첫 관계를 추가하세요.') :
    nodes.length>48 ? empty('UsersRound',center ? '연결이 많습니다. 오른쪽 목록에서 개별 관계를 선택하세요.' : '오른쪽에서 중심 인물을 선택하면 해당 관계망을 볼 수 있습니다.') :
    graph(nodes,edges,center);
  const entries = edges.map(r=>`<div class="relationEntry ${r.id && r.id===s.toolItem?'highlight':''}">
    <div class="row"><i class="swatch" style="--swatch:${r.color}"></i><b>${esc(r.name)}</b>
      <span class="spacer"></span>${r.id?ib('editTool','Pencil','관계 편집',r.id)+ib('deleteTool','Trash2','관계 삭제',r.id,'danger'):
        btn('nameLink','Plus','관계 지정','compact',r.from+':'+r.to)}</div>
    <div class="pairNames">${btn('people','',people.get(r.from).name,'',r.from)}
      <span>${r.mutual?'↔':'→'}</span>${btn('people','',people.get(r.to).name,'',r.to)}</div>
    ${r.note?`<p>${esc(r.note)}</p>`:''}</div>`).join('');
  return `<div class="splitView">
    ${network}
    <aside class="relationsPane"><div class="relHead">
      <div class="row between"><h3>인물 관계</h3><small>${nodes.length}명 · ${edges.length}개</small></div>
      <select id="focusPerson" aria-label="관계도 중심 인물">${options([['',compact?'관계가 있는 인물':'전체 인물'],...w.people.map(p=>[p.id,p.name])],center)}</select>
    </div><div class="scroll">${entries || empty('Link2',w.people.length<2?'관계를 만들려면 인물이 두 명 이상 필요합니다.':'관계를 추가해 인물을 연결하세요.')}</div>
    <p class="relHint">${icon('Info',15)} 인물을 누르면 상세 기록이 열립니다.${edges.some(r=>!r.id)?' 점선은 관련 기록입니다.':''}</p></aside></div>`;
}

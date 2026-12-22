// Only compare dates with a common scale. Unknown dates are not treated as year zero.
function stamp(value,order) {
  const label = String(value ?? '').trim();
  const explicit = order!=null && order!=='';
  const parts = (label.match(/\d+/g) || []).map(Number).slice(0,3);
  if (explicit) parts[0]=Number(order);
  else if (!parts.length) return null;
  else if (/기원전|\bBC\b|^\s*-/i.test(label)) parts[0] *= -1;
  if (!parts.every(Number.isFinite)) return null;
  const calendar = explicit?'':label.split(/\d/)[0].replace(/기원전|기원후|BC|AD|[\s.-]/gi,'').toLowerCase();
  return {calendar,parts};
}
function earlier(a,b) {
  if (!a || !b || (a.calendar && b.calendar && a.calendar!==b.calendar)) return false;
  for (let i=0; i<Math.min(a.parts.length,b.parts.length); i++) {
    if (a.parts[i]!==b.parts[i]) return a.parts[i]<b.parts[i];
  }
  return false;
}

function reachable(nodes,edges) {
  const pending = [...nodes], seen = new Set(pending);
  for (let i=0;i<pending.length;i++) {
    for (const key of edges.get(pending[i]) || []) {
      if (!seen.has(key)) { seen.add(key); pending.push(key); }
    }
  }
  return seen;
}

const normalize = s=>String(s || '').trim().replace(/\s+/g,'').toLowerCase();
// Remember review decisions without retaining a copy of the user's field text.
function signatureOf(value) {
  const text = JSON.stringify(value);
  let code = 2166136261;
  for (let i=0;i<text.length;i++) code=Math.imul(code ^ text.charCodeAt(i),16777619);
  return (code>>>0).toString(36);
}
const titles = {regions:'지역',people:'인물',places:'장소',notes:'설정',events:'사건',quests:'퀘스트',scenes:'장면'};
const actions = {events:'showEvent',quests:'showQuest',scenes:'showScene'};
const ref = (kind,r)=>({action:actions[kind] || kind, id:r.id, name:r.name, kind:titles[kind]});

export function inspectWorld(w) {
  const issues = [];
  const add = (level,rule,description,refs,signature='')=>{
    const key = [rule,...refs.map(r=>r.id).sort(),signatureOf(signature)].join('|');
    issues.push({key,level,rule,description,refs,dismissed:w.dismissed.includes(key)});
  };
  const records = new Map();
  const dates = new Map();
  for (const kind of Object.keys(titles)) {
    const names = new Map();
    for (const item of w[kind]) {
      const record = ref(kind,item);
      records.set(item.id,record);
      const group = (kind==='regions'||kind==='places'?item.mapId:kind==='notes'?item.category:'') || '';
      const name = group+':'+normalize(item.name);
      if (!names.has(name)) names.set(name,[]);
      names.get(name).push(record);
      const properties = new Map();
      for (const [name,value] of item.fields || []) {
        const field = normalize(name);
        if (!field || !value.trim() || ['퀘스트','주요사건','메모','에피소드'].includes(field)) continue;
        if (!properties.has(field)) properties.set(field,new Set());
        properties.get(field).add(value.trim());
      }
      for (const [name,values] of properties) {
        if (values.size>1) add('확인','같은 항목에 다른 내용',`‘${item.name}’에 ‘${name}’ 항목이 서로 다른 내용으로 ${values.size}번 기록되어 있습니다.`,[record],[name,[...values]]);
      }
      if (kind==='people') {
        const field = keys=>(item.fields || []).find(([k])=>keys.includes(normalize(k)))?.[1];
        const birth = item.birth || field(['출생','출생연도','생년','출생시점','출생년도']);
        const death = item.death || field(['사망','사망연도','몰년','사망시점','사망년도']);
        const born = stamp(birth), died = stamp(death);
        dates.set(item.id,{birth,death,born,died});
        if (earlier(died,born)) add('충돌','생몰 시점이 뒤바뀜',`${item.name}의 사망 시점(${death})이 출생 시점(${birth})보다 이릅니다.`,[record],[birth,death]);
      }
    }
    for (const [key,group] of names) if (group.length>1) {
      add('확인',titles[kind]+' 이름 중복',`‘${group[0].name}’ 이름을 쓰는 ${titles[kind]} 기록이 ${group.length}개 있습니다. 서로 다른 기록인지 확인하세요.`,group,key);
    }
  }

  const visits = new Map();
  for (const event of w.events) {
    const time = stamp(event.year,event.order);
    if (!time) continue;
    const places = event.links.filter(id=>records.get(id)?.action==='places');
    for (const key of event.links) {
      const life = dates.get(key);
      if (!life) continue;
      const person=records.get(key), entry=records.get(event.id);
      const before = earlier(time,life.born);
      if (before || earlier(life.died,time)) {
        const when = before?'출생 전':'사망 후';
        const limit = before?life.birth:life.death;
        add('확인',when+' 사건에 연결됨',`‘${event.name}’(${event.year})에 ${person.name}의 기록이 연결되어 있습니다. ${before?'출생':'사망'} 시점은 ${limit}입니다. 회상이나 간접 언급인지 확인하세요.`,
          [person,entry],[limit,event.year,event.order]);
      }
      if (time.parts.length===3 && places.length===1) {
        const at = JSON.stringify([time.calendar,time.parts,key]);
        const previous = visits.get(at);
        const place = records.get(places[0]);
        if (previous && previous.place.id!==place.id) {
          add('확인','같은 날 여러 장소에 등장',`${person.name} · ${event.year}에 ${previous.place.name}와 ${place.name}의 사건에 연결되어 있습니다. 이동이 가능한 일정인지 확인하세요.`,
            [person,previous.entry,entry],[at,place.id,previous.place.id]);
        }
        visits.set(at,{place,entry});
      }
    }
  }
  for (const group of ['people','places','notes','regions']) {
    for (const item of w[group]) for (const id of item.links || []) {
      if (!records.has(id)) add('충돌','연결된 기록 없음','대상 기록을 찾지 못했습니다. 관련 기록 연결을 다시 저장하세요.',[records.get(item.id)],id);
    }
  }

  // Each back edge points into the current path, not to a previously completed branch.
  const questLinks = new Map(w.quests.map(q=>[q.id,q.next]));
  const visited = new Set(), pending = new Set();
  for (const q of w.quests) {
    if (visited.has(q.id)) continue;
    const stack = [{id:q.id,index:0}];
    while (stack.length) {
      const current=stack.at(-1);
      pending.add(current.id);
      const target=questLinks.get(current.id)?.[current.index++];
      if (!target) {
        visited.add(current.id);
        pending.delete(current.id);
        stack.pop();
      } else if (pending.has(target)) {
        const path=stack.slice(stack.findIndex(x=>x.id===target)).map(x=>records.get(x.id));
        add('확인','후속 퀘스트 순환','진행 경로가 이전 퀘스트로 돌아옵니다. 반복 퀘스트인지 확인하세요.',path);
      } else if (!visited.has(target)) stack.push({id:target,index:0});
    }
  }

  if (w.scenes.length) {
    const entries = w.scenes.filter(s=>s.type==='시작').map(s=>s.id);
    const endings = w.scenes.filter(s=>s.type==='결말').map(s=>s.id);
    const links = new Map(w.scenes.map(s=>[s.id,s.choices.map(choice=>choice.target)]));
    const reverse = new Map(w.scenes.map(s=>[s.id,[]]));
    for (const [id,targets] of links) for (const target of targets) reverse.get(target)?.push(id);
    const accessible = reachable(entries,links), canFinish = reachable(endings,reverse);
    if (!entries.length) add('확인','시작 장면 미지정','첫 장면의 유형을 시작으로 지정하세요.',[records.get(w.scenes[0].id)]);
    if (!endings.length) add('확인','결말 미지정','이야기에 결말로 지정된 장면이 없습니다.',[records.get(w.scenes.at(-1).id)]);
    for (const scene of w.scenes) {
      const here = [records.get(scene.id)];
      if (entries.length && !accessible.has(scene.id)) {
        add('충돌','도달할 수 없는 장면',`시작 장면에서 ‘${scene.name}’으로 이어지는 선택지가 없습니다.`,here);
      } else if (scene.type!=='결말' && !scene.choices.length) {
        add('확인','다음 장면 미연결',`‘${scene.name}’에 선택지를 추가하거나 결말로 지정하세요.`,here);
      } else if (endings.length && !canFinish.has(scene.id)) {
        add('충돌','결말로 갈 수 없는 경로',`‘${scene.name}’에서 진행할 수 있는 모든 경로에 결말이 없습니다.`,here);
      }
    }
  }
  return issues.sort((a,b)=>Number(a.level!=='충돌')-Number(b.level!=='충돌'));
}

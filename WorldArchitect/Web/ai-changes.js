import { questStates, questTypes, sceneTypes } from './model.js';
import { stages } from './store.js';
import { storeSpatial } from './eras.js';
import { check, keys, norm, clip, find, string, validPoint, labels, indexFor, publicChecks } from './ai-index.js';

export const fields = {
  name:'이름',role:'직업 · 역할',note:'본문',story:'배경 이야기',owner:'지배 세력',
  importance:'중요도',birth:'출생',death:'사망',year:'연도',stage:'작성 상태',
  condition:'선행 조건',objective:'목표',reward:'보상',success:'성공 결과',failure:'실패 결과',
  status:'진행 상태',type:'유형',region:'지역',point:'지도 위치',category:'카테고리',giver:'의뢰인',
  location:'관련 장소',links:'연결 기록',
  from:'시작 인물',to:'상대 인물',mutual:'관계 방향',next:'후속 퀘스트',event:'관련 사건',
  quest:'관련 퀘스트',choices:'장면 선택지',addChoices:'선택지 추가',addLinks:'연결 추가',addNext:'후속 퀘스트 추가'
};
const writable = {
  people:['name','role','importance','birth','death','note','story','stage','point','addLinks'],
  places:['name','note','story','point','addLinks'], regions:['name','owner','note'],
  notes:['name','note','year','stage','addLinks'], events:['name','note','year','addLinks'],
  quests:['name','objective','condition','reward','success','failure','status','type','addNext'],
  scenes:['name','note','type','addChoices','addLinks'],
  relations:['name','note','mutual']
};
const creation = {
  people:['region','links'],places:['region','links'],notes:['category','links'],
  events:['links'],quests:['giver','location','next'],scenes:['links','event','quest','choices'],
  relations:['from','to'],categories:[]
};
const appendKeys={addNext:'next',addChoices:'choices',addLinks:'links'};
const targets={
  region:['regions'],category:['categories'],giver:['people'],location:['regions','places'],
  from:['people'],to:['people'],event:['events'],quest:['quests'],
  links:['regions','people','places','notes'],next:['quests'],choices:['scenes']
};
const invalidChars=/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u202A-\u202E\u2066-\u2069]/;
function text(value,max=12000,single=false) {
  check(string(value,max) && value.trim() && !invalidChars.test(value) && !/[\uD800-\uDFFF]/u.test(value) && !(single && /[\r\n]/.test(value)),
    '빈 내용, 글자 수 또는 지원하지 않는 제어 문자를 확인하세요.');
  return single?value.trim():value;
}

// All spans address the saved original. Never search the result of a previous
// replacement, and never interpret a user's text as a regex or replacement syntax.
const proseFields=['note','story','condition','objective','reward','success','failure'];
function editText(current,values,allowed,updates) {
  const edits=values.textEdits;
  check(Array.isArray(edits) && edits.length>=1 && edits.length<=8,'부분 수정은 기록마다 1~8곳을 지정하세요.');
  const grouped=new Map();
  for (const edit of edits) {
    keys(edit,['field','find','replace','start']);
    const {field}=edit;
    check(proseFields.includes(field) && allowed.includes(field) && !Object.hasOwn(values,field),
      '수정 가능한 본문만 지정하세요. 같은 항목의 전체 수정과 부분 수정은 함께 할 수 없습니다.');
    const source=current[field],needle=text(edit.find,1000),replacement=text(edit.replace,2000);
    check(typeof source==='string' && needle!==replacement,'수정할 원문이나 바뀐 문구를 확인하세요.');
    const start='start' in edit?edit.start:source.indexOf(needle);
    check(Number.isSafeInteger(start) && start>=0 && source.startsWith(needle,start),
      '원문이 일치하지 않습니다. find_passages로 원문과 위치를 다시 확인하세요.');
    check('start' in edit || source.indexOf(needle,start+1)<0,
      '원문이 여러 번 나옵니다. find_passages의 start를 지정하세요.');
    if (!grouped.has(field)) grouped.set(field,[]);
    grouped.get(field).push({field,find:needle,replace:replacement,start});
  }
  for (const [field,list] of grouped) {
    const original=current[field],parts=[];
    let cursor=0;
    for (const edit of list.sort((a,b)=>a.start-b.start)) {
      check(edit.start>=cursor,'부분 수정 범위가 서로 겹칩니다.');
      parts.push(original.slice(cursor,edit.start),edit.replace);
      cursor=edit.start+edit.find.length;
    }
    parts.push(original.slice(cursor));
    updates[field]=parts.join('');
    check(updates[field]!==original,'기존 기록과 달라진 내용이 없습니다.');
  }
  return [...grouped.values()].flat();
}
function fieldValue(kind,key,value,resolve) {
  if (key==='point') {
    check(validPoint(value),'지도 위치는 0과 1 사이의 좌표 한 쌍이어야 합니다.');
    return [...value];
  }
  if (key==='importance') {
    check(Number.isInteger(value) && value>=1 && value<=5,'중요도는 1부터 5까지입니다.');
    return value;
  }
  if (key==='mutual') {
    check(typeof value==='boolean','관계 방향을 확인하세요.');
    return value;
  }
  const field=appendKeys[key]||key;
  if (['links','next','choices'].includes(field)) {
    check(Array.isArray(value) && value.length<=12 && (field===key || value.length),
      '한 기록의 새 연결은 1~12개까지 가능합니다.');
    if (field==='choices') return value.map(c=>{
      keys(c,['target','label','condition']);
      return {target:resolve(c.target,field),label:text(c.label,90,true),
        condition:c.condition===undefined||c.condition===''?'':text(c.condition,500)};
    });
    const ids=value.map(id=>resolve(id,field));
    check(new Set(ids).size===ids.length,'중복된 연결이 있습니다.');
    return ids;
  }
  if (Object.hasOwn(targets,key)) return resolve(value,key);
  if (key==='stage') check(stages.includes(value),'작성 상태를 확인하세요.');
  if (key==='status') check(questStates.includes(value),'퀘스트 상태를 확인하세요.');
  if (key==='type') check((kind==='quests'?questTypes:sceneTypes).includes(value),'퀘스트나 장면 유형을 확인하세요.');
  const short=['name','role','year','birth','death','owner','stage','status','type'].includes(key);
  return text(value,key==='name'?(kind==='relations'?50:90):short?100:12000,short);
}

// Resolve all proposal-local aliases before validating references, including forward links.
// IDs are reserved only in memory. They become library IDs only after a successful author save.
export function prepareProposal(w,state,context,a) {
  check(Array.isArray(a.changes) && a.changes.length>0 && a.changes.length<=12,'한 번에 1~12개 기록을 제안하세요.');
  check(!('reason' in a) || (string(a.reason,400) && !invalidChars.test(a.reason)));
  const aliases=new Map(),seen=new Set();
  const rows=a.changes.map((change,index)=>{
    keys(change,['kind','id','ref','values']);
    const {kind}=change;
    check(typeof kind==='string' && Object.hasOwn(labels,kind),'수정할 수 없는 기록 종류입니다.');
    const existing=Object.hasOwn(change,'id');
    check(existing?Object.hasOwn(writable,kind):Object.hasOwn(creation,kind),
      index+1+'번 기록은 이 방식으로 추가하거나 편집할 수 없습니다.');
    if (existing) find(w,change.id,[kind]);
    const row={kind,index,id:change.id,recordId:existing?change.id:crypto.randomUUID(),requires:[]};
    if ('ref' in change) {
      check(!existing && string(change.ref,33) && /^@[a-zA-Z][a-zA-Z0-9_-]{0,31}$/.test(change.ref) && !aliases.has(change.ref),
        '새 기록마다 @person1 같은 고유한 영문 참조 이름을 사용하세요.');
      row.ref=change.ref;
      aliases.set(row.ref,row);
    }
    return row;
  });
  for (const row of rows) {
    const {kind,index,id,recordId}=row;
    const values=a.changes[index].values;
    const current=id && find(w,id,[kind]).item;
    const allowed=writable[kind]||['name'];
    const updates={};
    function resolve(raw,field) {
      check(string(raw,128) && raw,'기록 ID 또는 같은 수정안의 @참조를 입력하세요.');
      const alias=aliases.get(raw);
      if (raw.startsWith('@')) check(alias,'같은 수정안에 정의되지 않은 @참조가 있습니다.');
      if (alias) check(targets[field].includes(alias.kind),'연결할 기록의 종류가 맞지 않습니다.');
      const target=alias?alias.recordId:find(w,raw,targets[field]).item.id;
      check(target!==recordId || field==='choices','자기 자신을 연결할 수 없습니다.');
      if (alias && alias.index!==index && !row.requires.includes(alias.index)) row.requires.push(alias.index);
      return target;
    }
    try {
      keys(values,current?[...allowed,'textEdits']:[...allowed.filter(k=>!Object.hasOwn(appendKeys,k)),...creation[kind]]);
      for (const [key,value] of Object.entries(values)) {
        if (key==='textEdits') {
          row.edits=editText(current,values,allowed,updates);
          continue;
        }
        check(!(current && proseFields.includes(key) && current[key]?.length>12000),
          '긴 본문은 덮어쓸 수 없습니다. find_passages로 필요한 부분을 찾고 textEdits를 사용하세요.');
        const clean=fieldValue(kind,key,value,resolve);
        if (current && Object.hasOwn(appendKeys,key)) {
          const previous=current[appendKeys[key]]||[];
          check(!clean.some(v=>previous.some(x=>key==='addChoices'?x.target===v.target && x.label===v.label && (x.condition||'')===v.condition:x===v)),
            '이미 존재하는 연결을 추가할 수 없습니다.');
        }
        if (!current || JSON.stringify(current[key])!==JSON.stringify(clean)) updates[key]=clean;
      }
      check(Object.keys(updates).length,'기존 기록과 달라진 내용이 없습니다.');
      check(current || (updates.name && (kind!=='events'||updates.year)),'새 기록에는 이름이 필요하며 사건에는 연도도 필요합니다.');
      if (!current) {
        if (kind==='quests') { updates.type??='서브'; updates.status??='미시작'; }
        if (kind==='people') updates.importance??=3;
        if (kind==='people'||kind==='notes') updates.stage??='작성 중';
        if (kind==='scenes') updates.type??='장면';
        if (kind==='relations') {
          check(updates.from && updates.to && updates.from!==updates.to,'관계에 서로 다른 두 인물을 지정하세요.');
          updates.mutual??=true;
        }
      }
      check(!(updates.point && current?.absent),'현재 시점에서 숨긴 기록은 이동할 수 없습니다.');
      const pair=kind==='relations'?[updates.from,updates.to].join('/'):'';
      const key=current?'id/'+id:kind+'/'+pair+'/'+norm(updates.name);
      check(!seen.has(key),'같은 기록의 변경은 하나로 합쳐 주세요.');
      seen.add(key);
      const area=updates.region && find(w,updates.region,['regions']).item;
      const mapId=current?(current.mapId||''):area?(area.mapId||''):state.mapId;
      Object.assign(row,{name:current?.name||updates.name,mapId,updates});
    } catch (err) { throw new Error((index+1)+'번 '+labels[kind]+' · '+err.message); }
  }
  const batch={context,proposalId:crypto.randomUUID(),reason:a.reason||'',rows};
  const ix=indexFor(w);
  ix.issues??=publicChecks(w);
  const before=new Set(ix.issues.map(x=>x.key));
  // Preview only changed objects on the projected era. Never clone image bytes or private text.
  const view={...w,eras:[]};
  for (const kind of new Set(rows.map(r=>r.kind))) {
    const touched=new Set(rows.filter(r=>r.kind===kind && r.id).map(r=>r.id));
    view[kind]=w[kind].map(x=>touched.has(x.id)?{...x}:x);
  }
  applyRows(view,'',batch,context,rows.map(r=>r.index));
  const issues=publicChecks(view).filter(x=>!before.has(x.key));
  batch.warningCount=issues.length;
  batch.warnings=issues.slice(0,8).map(issue=>({level:issue.level,rule:issue.rule,description:clip(issue.description,400)}));
  return batch;
}

export function summarizeProposal(batch,status) {
  return {status,saved:false,count:batch.rows.length,
    ...(status==='preview'?{}:{proposalId:batch.proposalId}),
    warningCount:batch.warningCount,warnings:batch.warnings,
    rows:batch.rows.map(r=>({number:r.index+1,kind:r.kind,id:r.id,ref:r.ref,name:r.name,fields:Object.keys(r.updates),
      ...(r.edits?{textEdits:r.edits.map(({field,start})=>({field,start}))}:{}),
      requires:r.requires.map(i=>i+1)}))};
}

export function requiredRows(batch,indices) {
  const selected=new Set(indices);
  for (const i of selected) for (const dep of batch.rows[i].requires) selected.add(dep);
  return [...selected].filter(i=>!indices.includes(i));
}

// Only the author's review dialog commits a detached copy. No application command is exposed.
export function applyRows(base,era,proposal,context,indices) {
  check(proposal.context===context && context,'원본이나 시점이 변경되었습니다. 수정안을 다시 요청하세요.');
  check(indices.length && indices.every(i=>Number.isInteger(i) && proposal.rows[i]) &&
    new Set(indices).size===indices.length,'반영할 기록을 선택하세요.');
  check(!requiredRows(proposal,indices).length,'함께 필요한 새 기록을 선택하세요.');
  for (const i of indices) {
    const {kind,id,recordId,updates,mapId}=proposal.rows[i];
    if (id) {
      const target=base[kind].find(x=>x.id===id);
      check(target,'원본을 찾지 못했습니다. 다시 요청하세요.');
      for (const [field,value] of Object.entries(updates)) {
        if (Object.hasOwn(appendKeys,field)) {
          const key=appendKeys[field];
          target[key]=[...(target[key]||[]),...value];
          continue;
        }
        const layer=era && (kind==='regions'||field==='point')?
          base.eras.find(e=>e.id===era)?.[kind].find(x=>x.id===id):target;
        check(layer,'시점의 기록이 변경되었습니다.');
        layer[field]=value;
      }
    } else {
      const item={id:recordId,...updates};
      if (kind==='people'||kind==='places') storeSpatial(base,era,kind,{mapId,links:[],...item});
      else if (kind==='quests') base.quests.push({next:[],...item});
      else if (kind==='scenes') base.scenes.push({choices:[],links:[],...item});
      else if (kind==='events') base.events.push({era,links:[],...item});
      else if (kind==='relations') base.relations.push({color:'#c78a46',...item});
      else if (kind==='categories') base.categories.push({pinned:false,...item});
      else if (kind==='notes') base.notes.push({links:[],...item});
    }
  }
}

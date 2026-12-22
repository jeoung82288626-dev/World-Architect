const titles={notes:'세계관 설정',regions:'지역',people:'등장인물',places:'장소',events:'사건',scenes:'장면',quests:'퀘스트'};
export function selections(w,current) {
  const result=[];
  if (current) result.push(['single','현재 기록 · '+current.name]);
  for (const [kind,name] of Object.entries(titles)) {
    if (!w[kind].length) continue;
    result.push([kind,name+' 전체 ('+w[kind].length+')']);
    if (kind==='notes') {
      const counts=new Map();
      for (const n of w.notes) counts.set(n.category||'',(counts.get(n.category||'')||0)+1);
      for (const c of [...w.categories,{id:'',name:'미분류'}]) if (counts.has(c.id))
        result.push(['category/'+c.id,'　'+c.name+' ('+counts.get(c.id)+')']);
    }
  }
  return result;
}

// Allow only explicit public fields. Never dump raw records, author notes or hidden metadata.
export function manuscript(w,{scope,current,story=false,custom=false,onlyStars=false}) {
  const category=scope.startsWith('category/');
  const group=category?'notes':scope;
  const items=(scope==='single'?[current]:Object.hasOwn(titles,group)?w[group]:[])
    .filter(x=>x && (!category || (x.category||'')===scope.slice(9)) && (!onlyStars || x.favorite));
  const blocks=items.map(item=>{
    const parts=[item.name];
    const row=(label,text)=>{ if (text) parts.push(label+'\n'+text); };
    if (item.role || item.year) parts.push([item.role,item.year].filter(Boolean).join(' · '));
    if (item.note) parts.push(item.note);
    row('목표',item.objective);
    if (story) {
      row('배경 이야기',item.story);
      row('선행 조건',item.condition);row('보상',item.reward);
      row('성공 결과',item.success);row('실패 결과',item.failure);
      for (const c of item.choices || []) row('선택지',c.label);
    }
    if (custom) for (const [key,value] of item.fields || []) row(key||'기타',value);
    return parts.join('\n\n');
  });
  return {count:blocks.length,text:blocks.length?[w.name,...blocks].join('\n\n────────────────────\n\n')+'\n':''};
}

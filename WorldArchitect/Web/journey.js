const key='world-architect-recent-v1';
export function lastOpened() {
  try {
    const values=JSON.parse(localStorage.getItem(key));
    if (Array.isArray(values)) return values.filter(x=>x && typeof x.w==='string' && typeof x.id==='string' &&
      ['people','regions','places','notes'].includes(x.kind)).slice(0,24);
  } catch { /* Storage may be disabled. */ }
  return [];
}
export function remember(w,kind,id,era) {
  const list=lastOpened().filter(r=>r.w!==w.id || r.id!==id);
  if (kind) list.unshift({w:w.id,kind,id,era});
  try {localStorage.setItem(key,JSON.stringify(list.slice(0,24)));} catch { /* Session-only navigation remains available. */ }
}
export function forgetWorld(id) {
  try {localStorage.setItem(key,JSON.stringify(lastOpened().filter(r=>r.w!==id)));} catch { /* Already absent from library. */ }
}

function address(s) {
  const keys=s.mode==='map'?[s.mapId,s.region,s.kind,s.selected,s.list,s.preferWorld]:
    s.mode==='notes'?[s.category,s.note]:[s.tool,s.toolItem,s.focusPerson,s.flow];
  return JSON.stringify([s.mode,s.era,...keys]);
}

export class PageHistory {
  #pages=[];
  #position=-1;
  get previous(){return this.#position>0;}
  get next(){return this.#position+1<this.#pages.length;}
  capture(s,replace=false) {
    const id=address(s);
    if (!replace && this.#pages[this.#position]?.id!==id) {
      this.#pages.splice(this.#position+1);
      if (this.#pages.length>=48) this.#pages.shift();
      this.#position=this.#pages.length;
    }
    // Store UI state only. Undo/redo, worlds and image payloads are kept out of navigation.
    const {recent,folded,...page}=s;
    this.#pages[this.#position]={id,page};
  }
  go(offset) {
    if (!this.#pages[this.#position+offset]) return null;
    this.#position+=offset;
    return structuredClone(this.#pages[this.#position].page);
  }
}

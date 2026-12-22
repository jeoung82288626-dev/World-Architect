import { $, $$, icon, ib, btn, esc, avatar, markDrawing, toast } from './ui.js';
import { Overview } from './overview.js';
import { colors } from './store.js';
import { takeMap, returnMap } from './map-image.js';
import { groupPins, directory } from './collection.js';
import { childMap, pinPoint } from './model.js';

const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const inside = p => p.every(n => n >= 0 && n <= 1);
const labelNames = { areas:'지역 경계', names:'지역 이름', places:'장소', people:'등장인물' };

export function bounds(shapes) {
  let left = 1, top = 1, right = 0, bottom = 0;
  for (const shape of shapes) {
    if (shape.type === 'erase') continue;
    for (const [x,y] of shape.points) {
      left = Math.min(left,x);
      top = Math.min(top,y);
      right = Math.max(right,x);
      bottom = Math.max(bottom,y);
    }
  }
  return { x:(left+right)/2, y:(top+bottom)/2, w:right-left, h:bottom-top };
}

function limits(region) {
  const box = bounds(region.shapes);
  let margin=0;
  for (const shape of region.shapes) margin = Math.max(margin,shape.size || 0);
  return {...box,margin};
}

export class Atlas {
  constructor(host, actions, prefs) {
    this.host = host;
    this.actions = actions;
    this.layers = prefs.layers;
    this.view = prefs.view;
    this.tool = 'pan';
    this.radius = 32;
    this.temp = document.createElement('canvas');
    host.innerHTML = `
      <canvas class="surface" aria-label="세계 지도"></canvas><div class="markers"></div>
      <div class="mapTools float"></div>
      <div class="mapCorner float">${ib('layers','Layers','레이어 표시 설정')}
        ${ib('fullscreen','Maximize','지도 크게 보기')}</div>
      <div class="layers float" hidden>${Object.entries(labelNames).map(([key,label]) =>
        `<label><input type="checkbox" value="${key}" ${this.layers[key] ? 'checked' : ''}>${label}</label>`).join('')}</div>
      <div class="drawingBar float" hidden></div>
      <div class="mapZoom float">${ib('minus','Minus','축소')}<button data-map="fit" class="percent" title="지도 전체 맞춤">100%</button>
        ${ib('plus','Plus','확대')}<span class="divider"></span>${ib('fit','Scan','지도 전체 맞춤')}${ib('overview','Map','미니맵 표시 전환')}</div>
      <div class="overviewMap float" role="group" tabindex="0" aria-label="미니맵. 클릭하거나 방향키로 이동" hidden>
        <canvas aria-hidden="true"></canvas><i></i></div>
      <div class="surfaceChoice"></div><div class="mapHint"></div>`;
    this.overview=new Overview(host,this.view,()=>this.paint());
    this.canvas = $('.surface',host);
    this.context = this.canvas.getContext('2d');
    this.markers = $('.markers',host);
    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(host);
    this.events();
  }

  releaseMap() {
    returnMap(this.source);
    this.source=null;
    this.image=this.preview=this.mapFile=null;
  }

  destroy() {
    this.releaseMap();
    clearTimeout(this.clickTimer);
    this.observer.disconnect();
    this.overview.reset();
    this.canvas.width=this.temp.width=1;
    if (this.patch) this.patch.width=1;
    cancelAnimationFrame(this.frame);
    this.host = null;
  }

  async update(world, region, selected, focus) {
    this.world = world;
    this.areas = world.imageRegion ? [] :
      directory(world,'regions','',new Set(),'').map(row=>row.item).filter(area=>!area.absent);
    this.boxes = new Map(this.areas.map(area=>[area,limits(area)]));
    this.region = region;
    this.selected = selected;
    this.host.classList.toggle('illustration',Boolean(world.imageRegion));
    this.canvas.setAttribute('aria-label',world.imageRegion ? region.name+' 지역 이미지' : '세계 지도');
    $('.surfaceChoice',this.host).innerHTML = !region?.image ? '' : world.imageRegion ?
      btn('switchSurface','MapPinned','지도에서 보기') : btn('switchSurface','Image','지역 이미지');
    this.controls();
    const firstPaint=!this.image || this.mapFile!==world.map;
    if (firstPaint) {
      if (!this.width || !this.height) this.resize();
      // The same era can render again before its new background finishes decoding.
      if (this.source?.file !== world.map) {
        clearTimeout(this.clickTimer);
        cancelAnimationFrame(this.frame);
        this.frame = 0;
        this.overview.reset();
        const incoming=takeMap(world.map);
        this.releaseMap();
        this.markers.replaceChildren();
        this.context.clearRect(0,0,this.canvas.width,this.canvas.height);
        this.source=incoming;
      }
      const job=this.source;
      let result;
      try { result=await job.ready; }
      catch (error) {
        if (this.source!==job || this.world!==world) return;
        this.releaseMap();
        throw error;
      }
      if (!result || this.source!==job || this.world!==world) return;
      this.mapFile=world.map;
      this.image=result.image;
      this.preview=result.preview;
    }
    this.rebuildMarkers();
    if (focus === 'region' && region) {
      if (world.imageRegion) this.fit();
      else this.fitRegion();
    }
    if (focus === 'all') this.fit();
    const pin = selected && pinPoint(selected,world.imageRegion);
    if (focus === 'pin' && pin) {
      [this.view.x,this.view.y] = pin;
      this.view.z = Math.max(1.6, this.view.z);
    }
    if (firstPaint) {
      // Publish the bitmap and its labels together before the next presentation.
      this.drawNow();
    } else this.paint();
  }

  controls() {
    const edit = Boolean(this.draft);
    const tools = this.world?.imageRegion ? [['pan','Hand','이동'],['place','MapPinPlus','장소']] : [
      ['pan','Hand','이동'], ['poly','Pentagon','다각형'], ['brush','Brush','브러시'],
      edit ? ['erase','Eraser','지우개'] : ['place','MapPinPlus','장소']
    ];
    $('.mapTools', this.host).innerHTML = tools.map(([key, glyph, label]) =>
      btn(key, glyph, label, this.tool === key ? 'active' : '')).join('');
    const bar = $('.drawingBar',this.host);
    bar.hidden = !edit && this.tool !== 'place' && this.tool !== 'position';
    const stroke = ['brush','erase'].includes(this.tool);
    if (!bar.hidden) {
      bar.innerHTML = `${edit ? (stroke ?
        `<span>굵기</span><input type="range" min="6" max="110" value="${this.radius}" aria-label="브러시 굵기">`
        : `<span>${this.tool === 'pan' ? '지도 이동' : '꼭짓점 ${this.vertices.length}개'}</span>`)
        : `<span>${this.tool === 'place' || this.toPosition?.kind === 'places' ? '장소를 표시할 곳' : '인물을 배치할 곳'}을 클릭하세요</span>`}
        ${edit ? ib('undoStroke','Undo2','마지막 획 되돌리기') : ''}
        ${btn('cancel','','취소','muted')}${edit ? btn('done','Check','완료','primary') : ''}`;
      if (stroke) $('input',bar).oninput = e => this.radius = Number(e.target.value);
    }
    this.host.dataset.tool = this.tool;
    $('.mapHint',this.host).textContent = this.tool === 'poly' ?
      '첫 점을 누르면 경계가 닫힙니다. 점을 끌어 수정하세요.' : '';
    this.markers.inert = edit;
  }

  begin(tool, region) {
    if (region?.locked) return toast('지역 상세 정보에서 경계 잠금을 해제해 주세요.');
    if (!this.draft || region) {
      this.original = region;
      this.draft = structuredClone(region?.shapes ?? []);
      this.vertices = [];
      this.color = region?.color || colors[this.world.regions.length % colors.length];
    }
    this.tool = tool;
    this.controls();
    this.paint();
  }

  position(item, kind = 'people') {
    this.cancel();
    this.toPosition = {item,kind};
    this.tool = 'position';
    this.controls();
  }

  cancel() {
    this.draft = null;
    this.vertices = [];
    this.original = null;
    this.drag = null;
    this.toPosition = null;
    this.tool = 'pan';
    this.controls();
    this.paint();
    markDrawing(false);
  }

  finishPoly() {
    if (!this.vertices.length) return true;
    if (this.vertices.length < 3) {
      toast('경계는 세 점 이상 필요합니다. 점을 더 찍거나 되돌리세요.');
      return false;
    }
    this.draft.push({ type:'poly', points:this.vertices });
    this.vertices = [];
    this.controls();
    this.paint();
    return true;
  }

  undoStroke() {
    if (this.vertices.length) this.vertices.pop();
    else this.draft?.pop();
    this.controls();
    this.paint();
  }

  handle(key) {
    if (key === 'overview') {
      this.overview.toggle();
      this.paint();
    } else if (key === 'layers') {
      const list = $('.layers',this.host);
      list.hidden = !list.hidden;
    } else if (key === 'fullscreen') {
      this.host.classList.toggle('fullscreen');
      $('[data-action="fullscreen"]',this.host).innerHTML = icon(this.host.classList.contains('fullscreen') ? 'Minimize' : 'Maximize');
      this.resize();
    } else if (key === 'plus' || key === 'minus') {
      this.zoom(key === 'plus' ? 1.25 : .8);
    } else if (key === 'fit') this.fit();
    else if (key === 'cancel') this.cancel();
    else if (key === 'undoStroke') this.undoStroke();
    else if (key === 'done') {
      if (!this.finishPoly()) return;
      if (!this.draft.some(s => s.type !== 'erase')) return toast('지도 위에 구역을 그려 주세요.');
      this.actions.area(this.original, this.draft, this.color);
    } else if (key === 'pan' || key === 'place') {
      this.tool = key;
      this.controls();
    } else if (['brush','erase','poly'].includes(key)) {
      if (this.draft && key !== 'poly' && !this.finishPoly()) return;
      this.begin(key);
    }
  }

  events() {
    const host = this.host;
    host.addEventListener('click', e => {
      const control = e.target.closest('.float button');
      if (!control) return;
      e.stopPropagation();
      this.handle(control.dataset.action || control.dataset.map);
    });
    $('.layers',host).onchange = e => {
      this.layers[e.target.value] = e.target.checked;
      this.rebuildMarkers();
      this.paint();
    };
    host.onwheel = e => {
      if (e.target.closest('.float')) return;
      e.preventDefault();
      this.zoom(Math.exp(-e.deltaY * .0016),this.local(e));
    };
    this.canvas.onpointerdown = e => this.down(e);
    this.canvas.onpointermove = e => this.move(e);
    this.canvas.onpointerup = e => this.up(e);
    this.canvas.onpointercancel = () => {
      this.drag = null;
      this.paint();
    };
    this.canvas.onpointerleave = () => {
      if (!this.drag) {
        this.cursor = null;
        this.hover('');
        this.paint();
      }
    };
    this.canvas.oncontextmenu = event => {
      event.preventDefault();
      if (this.draft) this.undoStroke();
    };
    host.ondragover = event => {
      if (!event.dataTransfer.types.includes('application/worldarchitect-person')) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = 'move';
    };
    host.ondrop = event => {
      event.preventDefault();
      const key = event.dataTransfer.getData('application/worldarchitect-person');
      const person = this.world.people.find(x => x.id === key);
      const p = this.relative(this.local(event));
      if (person && this.image && inside(p) && !this.draft) this.actions.movePin('people',person,p,this.hit(p));
    };
  }

  local(event) {
    const box = this.canvas.getBoundingClientRect();
    return [event.clientX - box.left,event.clientY - box.top];
  }
  relative([x,y]) { return [(x-this.ox)/this.w,(y-this.oy)/this.h]; }
  screen([x,y]) { return [this.ox+x*this.w,this.oy+y*this.h]; }
  resize() {
    if (!this.host) return;
    const width=this.host.clientWidth, height=this.host.clientHeight;
    const dpr=Math.min(devicePixelRatio || 1, 2);
    if (this.width===width && this.height===height && this.dpr===dpr) return;
    this.width=width;
    this.height=height;
    this.dpr=dpr;
    this.canvas.width = this.temp.width = Math.round(this.width*this.dpr);
    this.canvas.height = this.temp.height = Math.round(this.height*this.dpr);
    // Resizing clears the backing store. Paint in the same frame during panel transitions.
    if (this.image) this.drawNow();
  }
  drawNow() {
    cancelAnimationFrame(this.frame);
    this.frame=0;
    this.geometry();
    this.draw();
  }
  fit() {
    Object.assign(this.view,{ x:.5,y:.5,z:1 });
    this.paint();
  }
  fitRegion() {
    const box = bounds(this.region.shapes);
    const scale = Math.min(this.width/this.image.width,this.height/this.image.height);
    const w = Math.max(box.w, .04)*this.image.width*scale;
    const h = Math.max(box.h, .04)*this.image.height*scale;
    Object.assign(this.view,{ x:box.x, y:box.y,
      z:clamp(Math.min(this.width*.78/w, (this.height-120)*.85/h),1,12) });
    this.paint();
  }
  zoom(multiplier, anchor = [this.width/2,this.height/2]) {
    if (!this.image) return;
    const p = this.relative(anchor);
    const z = clamp(this.view.z * multiplier,.3,30);
    const ratio = this.view.z/z;
    this.view.x = p[0]+(this.view.x-p[0])*ratio;
    this.view.y = p[1]+(this.view.y-p[1])*ratio;
    this.view.z = z;
    this.paint();
  }
  geometry() {
    const scale = this.view.z*Math.min(this.width/this.image.width,this.height/this.image.height);
    this.w = this.image.width*scale;
    this.h = this.image.height*scale;
    this.view.x = clamp(this.view.x,0,1);
    this.view.y = clamp(this.view.y,0,1);
    this.ox = this.width/2-this.view.x*this.w;
    this.oy = this.height/2-this.view.y*this.h;
  }

  path(points, closed) {
    const path = new Path2D();
    path.moveTo(...this.screen(points[0]));
    for (let i=1;i<points.length;i++) path.lineTo(...this.screen(points[i]));
    if (points.length === 1) path.lineTo(...this.screen(points[0]));
    if (closed) path.closePath();
    return path;
  }

  hit(p) {
    if (!inside(p)) return null;
    const ctx = this.context;
    const point = this.screen(p);
    ctx.save();
    ctx.resetTransform();
    ctx.lineCap = ctx.lineJoin = 'round';
    for (let i=this.areas.length-1;i>=0;i--) {
      const area = this.areas[i];
      const box = this.boxes.get(area);
      if (Math.abs(p[0]-box.x)>(box.w+box.margin)/2 || Math.abs(p[1]-box.y)>(box.h+box.margin*this.w/this.h)/2) continue;
      for (let j=area.shapes.length-1;j>=0;j--) {
        const s = area.shapes[j];
        const poly = s.type === 'poly';
        const path = this.path(s.points,poly);
        if (!poly) ctx.lineWidth = s.size * this.w;
        if (poly ? ctx.isPointInPath(path,...point) : ctx.isPointInStroke(path,...point)) {
          if (s.type === 'erase') break;
          ctx.restore();
          return area;
        }
      }
    }
    ctx.restore();
    return null;
  }

  hover(key) {
    if (key === this.hot) return;
    this.hot = key;
    for (const id of [this.lastHot,key]) {
      if (!id) continue;
      const active=id===key;
      this.pinIndex?.get(id)?.classList.toggle('hot',active);
      document.querySelector(`.entityRow[data-key="${CSS.escape(id)}"]`)?.classList.toggle('hot',active);
    }
    this.lastHot=key;
    this.paint();
  }

  rebuildMarkers() {
    if (!this.image) return;
    clearTimeout(this.clickTimer);
    this.markers.replaceChildren();
    this.markers.classList.toggle('dense',this.layers.names && this.areas.length>48);
    this.pinIndex = new Map();
    this.visible = new Map();
    this.viewport = null;
    this.pins = [];
    const add = (item, kind, point, content) => {
      const node = document.createElement('button');
      node.type = 'button';
      node.className = 'marker ' + kind;
      node.dataset.key = item.id;
      node.classList.toggle('chosen',this.selected?.id === item.id || this.region?.id === item.id);
      node.title = item.name;
      node.point = point;
      node.innerHTML = content;
      node.onmouseenter = () => this.hover(item.id);
      node.onmouseleave = () => this.hover('');
      const open = () => {
        this.actions.open(kind,item.id);
        this.host?.classList.remove('fullscreen');
      };
      const child = childMap(this.world,item.id);
      if (child) {
        node.title += ' · 두 번 눌러 '+child.name+' 열기';
        node.classList.add('hasMap');
        node.onclick = e => {
          clearTimeout(this.clickTimer);
          if (e.detail>=2) this.actions.switchMap(child.id);
          else if (e.detail) this.clickTimer = setTimeout(open,320);
          else open();
        };
      } else node.onclick = open;
      this.markers.append(node);
      this.pinIndex.set(item.id,node);
      return node;
    };
    if (this.layers.names) for (const region of this.areas) {
      if (region.id === this.region?.id) continue;
      const {x,y} = this.boxes.get(region);
      add(region,'regions',[x,y],
        `<i class="swatch" style="--swatch:${region.color}"></i><span>${esc(region.name)}</span>`);
    }
    if (this.layers.places) for (const place of this.world.places) {
      const point = pinPoint(place,this.world.imageRegion);
      if (place.absent || !point) continue;
      this.pins.push({item:place,kind:'places',point});
    }
    if (this.layers.people) for (const person of this.world.people) {
      const point = pinPoint(person,this.world.imageRegion);
      if (person.absent || !point || (this.region && person.region !== this.region.id && this.selected?.id !== person.id)) continue;
      if (!this.region && person.region && this.selected?.id !== person.id && !this.actions.allPeople()) continue;
      this.pins.push({item:person,kind:'people',point});
    }
    this.addPin=({item,kind,point})=>add(item,kind,point,
      (kind==='people'?avatar(item):`<em>${icon('MapPin',19)}</em>`)+`<span>${esc(item.name)}</span>`);
    if (this.pins.length<=48) {
      this.pins.forEach(this.addPin);
      this.pins=[];
    }
  }

  updateGroups() {
    if (!this.pins?.length) return;
    const viewport=[this.ox,this.oy,this.w,this.h,this.width,this.height].join(':');
    if (viewport===this.viewport) return;
    this.viewport=viewport;
    const next=new Map();
    for (const row of groupPins(this.pins,this,this.selected?.id)) {
      const key=row.item?.id ?? 'group:'+row.cell;
      let node=this.visible.get(key);
      if (row.item) node ??= this.addPin(row);
      else {
        if (!node) {
          node=document.createElement('button');
          node.type='button';
          node.className='marker pinGroup';
          node.onclick=()=>this.actions.pinList(node.entries);
          this.markers.append(node);
        }
        node.point=row.point;
        node.entries=row.entries;
        node.textContent=row.entries.length.toLocaleString('ko-KR');
        node.title='겹친 인물·장소 '+node.textContent+'개 보기';
      }
      for (const member of row.entries || [row]) this.pinIndex.set(member.item.id,node);
      node.classList.toggle('hot',this.pinIndex.get(this.hot)===node);
      next.set(key,node);
    }
    for (const [key,node] of this.visible) {
      if (next.has(key)) continue;
      for (const {item} of node.entries || []) if (this.pinIndex.get(item.id)===node) this.pinIndex.delete(item.id);
      if (this.pinIndex.get(key)===node) this.pinIndex.delete(key);
      node.remove();
    }
    this.visible=next;
  }

  paint() {
    if (!this.image || !this.host) return;
    this.geometry();
    if (!this.frame) this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      this.draw();
    });
  }

  drawArea(shapes, color, emphasis, editing, clip) {
    // Only clear and composite the pixels covered by this region. Keep all
    // strokes together, including erasers, so the order and opacity survive.
    // A fractional backing-store size needs the original full-surface scaling.
    const small=clip && clip[2]<=128 && clip[3]<=128 &&
      this.width*this.dpr===this.temp.width && this.height*this.dpr===this.temp.height;
    const [x,y,w,h]=small ? clip : [0,0,this.temp.width,this.temp.height];
    if (!w || !h) return;
    let scratch=this.temp;
    if (small) {
      if (!this.patch) {
        this.patch=document.createElement('canvas');
        this.patch.width=this.patch.height=128;
      }
      scratch=this.patch;
    }
    const mask=scratch.getContext('2d');
    mask.resetTransform();
    mask.clearRect(0,0,w,h);
    mask.setTransform(this.dpr,0,0,this.dpr,-x,-y);
    mask.lineJoin = mask.lineCap = 'round';
    mask.fillStyle = mask.strokeStyle = color;
    for (const shape of shapes) {
      const poly = shape.type === 'poly';
      const path = this.path(shape.points,poly);
      mask.globalCompositeOperation = shape.type === 'erase' ? 'destination-out' : 'source-over';
      mask.globalAlpha = poly ? .52 : 1;
      if (poly) mask.fill(path);
      mask.lineWidth = poly ? (emphasis ? 3.2 : 2) : shape.size*this.w;
      mask.globalAlpha = 1;
      mask.stroke(path);
    }
    const ctx = this.context;
    ctx.save();
    ctx.globalAlpha = editing ? .68 : emphasis ? .62 : .29;
    if (small) {
      ctx.resetTransform();
      ctx.drawImage(scratch,0,0,w,h,x,y,w,h);
    } else ctx.drawImage(this.temp,0,0,this.width,this.height);
    ctx.restore();
  }

  dot(point, size, color) {
    const ctx = this.context;
    ctx.beginPath();
    ctx.arc(...this.screen(point),size,0,Math.PI*2);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = '#fff';
    ctx.stroke();
  }

  draw() {
    const ctx = this.context;
    ctx.setTransform(this.dpr,0,0,this.dpr,0,0);
    ctx.clearRect(0,0,this.width,this.height);
    ctx.save();
    ctx.beginPath();
    ctx.rect(this.ox,this.oy,this.w,this.h);
    ctx.clip();
    const bitmap=this.preview && this.w*this.dpr<=this.preview.width && this.h*this.dpr<=this.preview.height ?
      this.preview:this.image;
    if (this.preview && bitmap===this.image) this.source.usedFullSize=true;
    ctx.drawImage(bitmap,this.ox,this.oy,this.w,this.h);
    if (this.layers.areas) for (const area of this.areas) {
      if (area.id === this.original?.id) continue;
      const box=this.boxes.get(area);
      const [x,y]=this.screen([box.x,box.y]);
      const rx=(box.w+box.margin)*this.w/2+3, ry=(box.h*this.h+box.margin*this.w)/2+3;
      if (x+rx<0 || x-rx>this.width || y+ry<0 || y-ry>this.height) continue;
      const left=Math.max(0,Math.floor((x-rx)*this.dpr));
      const top=Math.max(0,Math.floor((y-ry)*this.dpr));
      const right=Math.min(this.temp.width,Math.ceil((x+rx)*this.dpr));
      const bottom=Math.min(this.temp.height,Math.ceil((y+ry)*this.dpr));
      if (left<right && top<bottom)
        this.drawArea(area.shapes,area.color,area.id === this.hot || area.id === this.region?.id,false,
          [left,top,right-left,bottom-top]);
    }
    if (this.draft) {
      this.drawArea(this.draft,this.color,true,true);
      if (this.tool === 'poly') {
        for (const s of this.draft) if (s.type === 'poly') for (const p of s.points) this.dot(p,4,this.color);
        if (this.vertices.length) {
          const preview = [...this.vertices];
          if (this.cursor) preview.push(this.cursor);
          ctx.lineWidth = 2.5;
          ctx.strokeStyle = '#fff';
          ctx.fillStyle = this.color + '55';
          const path = this.path(preview,false);
          ctx.fill(path);
          ctx.stroke(path);
          this.vertices.forEach((p,i) => this.dot(p,i === 0 ? 6 : 4,this.color));
        }
      }
      if (this.cursor && ['brush','erase'].includes(this.tool)) this.dot(this.cursor,this.radius/2,'#17243242');
    }
    ctx.restore();
    this.overview.draw(this);
    const mini=this.overview.box;
    const avoid=!mini.hidden && mini.offsetWidth ? [mini.offsetLeft, mini.offsetTop]:null;
    this.updateGroups();
    // Keep pin coordinates exact. Shift region captions away from nearby pin labels.
    const pins = [];
    for (const node of this.markers.children) {
      if (!node.classList.contains('regions')) pins.push(this.screen(node.point));
    }
    for (const node of this.markers.children) {
      const [left,top] = this.screen(node.point);
      node.hidden = left < 0 || left > this.width || top < 0 || top > this.height;
      let caption = top;
      if (node.hidden) continue;
      const isRegion = node.classList.contains('regions');
      if (isRegion) {
        for (const [x,y] of pins) {
          if (Math.abs(left-x)>82 || caption<y-41 || caption>y+66) continue;
          caption = caption < y && y > 67 ? y-42 : y+67;
        }
      }
      // The label may slide inward, but a place or person stays anchored to its exact point.
      node.style.setProperty('--pin-x',left+'px');
      if (isRegion) {
        caption = Math.abs(caption-top)<=72 && caption<this.height-16 ? caption : top;
        if (avoid && left>avoid[0]-82 && caption>avoid[1]-24) {
          // Do not leave an inaccessible half-label behind the overview.
          node.hidden=true;
          continue;
        }
        node.style.top = clamp(caption,24,this.height-24)+'px';
      } else {
        node.classList.toggle('labelAbove',top > this.height-55);
        node.style.top = top+'px';
      }
    }
    const percent=$('.percent',this.host), label=Math.round(this.view.z*100)+'%';
    if (percent.textContent!==label) percent.textContent=label;
  }

  down(e) {
    if (!this.image || (e.button !== 0 && e.button !== 1)) return;
    $('.layers',this.host).hidden = true;
    const start = this.local(e);
    const p = this.relative(start);
    this.canvas.setPointerCapture(e.pointerId);
    const drag = this.drag = { start, point:p, view:{...this.view}, type:e.button === 1 ? 'move' : this.tool };
    if (drag.type === 'move' || drag.type === 'pan') return;
    if (!inside(p)) {
      this.drag = null;
      return;
    }
    if (drag.type === 'poly') {
      if (this.vertices.length >= 3 && distance(start,this.screen(this.vertices[0])) <= 10) {
        this.finishPoly();
        this.drag = null;
        return;
      }
      const lists = [this.vertices,...this.draft.filter(s => s.type === 'poly').map(s => s.points)];
      for (const list of lists) {
        const index = list.findIndex(v => distance(start,this.screen(v)) < 7);
        if (index >= 0) {
          drag.vertex = { list,index };
          return;
        }
      }
    }
    if (drag.type === 'brush' || drag.type === 'erase') {
      drag.stroke = { type:drag.type, size:this.radius/this.w, points:[p] };
      this.draft.push(drag.stroke);
      markDrawing();
      this.paint();
    }
  }

  move(e) {
    if (!this.image) return;
    const mouse = this.local(e);
    const p = this.cursor = this.relative(mouse);
    const drag = this.drag;
    if (!drag) {
      if (this.tool === 'pan' && this.layers.areas) {
        const area = this.hit(p);
        this.hover(area?.id || '');
        this.canvas.style.cursor = area ? 'pointer' : 'grab';
      } else {
        this.canvas.style.cursor = this.tool === 'pan' ? 'grab' : 'crosshair';
        if (this.draft) this.paint();
      }
      return;
    }
    if (distance(mouse,drag.start) > 4) drag.moved = true;
    if ((drag.type === 'pan' || drag.type === 'move') && drag.moved) {
      this.view.x = drag.view.x-(mouse[0]-drag.start[0])/this.w;
      this.view.y = drag.view.y-(mouse[1]-drag.start[1])/this.h;
      this.canvas.style.cursor = 'grabbing';
    } else if (drag.vertex) {
      drag.vertex.list[drag.vertex.index] = p.map(n=>clamp(n,0,1));
      markDrawing();
    } else if (drag.stroke && inside(p) && distance(mouse,this.screen(drag.stroke.points.at(-1))) >= 1.5) {
      drag.stroke.points.push(p);
    }
    this.paint();
  }

  up(e) {
    const drag = this.drag;
    this.drag = null;
    if (!drag || !this.image || drag.stroke || drag.vertex) return;
    const p = this.relative(this.local(e));
    if (!inside(p)) return;
    if (drag.type === 'poly') {
      this.vertices.push(p);
      markDrawing();
      this.controls();
      this.paint();
    } else if (drag.type === 'place') {
      this.actions.place(p,this.hit(p));
    } else if (drag.type === 'position') {
      const {item,kind} = this.toPosition;
      this.cancel();
      this.actions.movePin(kind,item,p,this.hit(p));
    } else if (drag.type === 'pan' && !drag.moved && !this.draft && this.layers.areas) {
      const area = this.hit(p);
      if (area) {
        this.actions.open('regions',area.id);
        this.host?.classList.remove('fullscreen');
      }
    }
  }
}

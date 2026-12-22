const clip=x=>Math.max(0,Math.min(x,1));

export function viewport(view) {
  const x=clip(-view.ox/view.w), y=clip(-view.oy/view.h);
  const right=clip((view.width-view.ox)/view.w), bottom=clip((view.height-view.oy)/view.h);
  return [x,y,right-x,bottom-y];
}

export class Overview {
  constructor(host,view,paint) {
    this.button=host.querySelector('[data-action=overview]');
    this.box=host.querySelector('.overviewMap');
    this.canvas=this.box.querySelector('canvas');
    this.rect=this.box.querySelector('i');
    try {
      const saved=localStorage.getItem('overview');
      if (saved!==null) this.enabled=saved==='yes';
    } catch { /* Use automatic display. */ }
    const move=e=>{
      const rect=this.canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      view.x=clip((e.clientX-rect.left)/rect.width);
      view.y=clip((e.clientY-rect.top)/rect.height);
      paint();
    };
    this.box.onpointerdown=e=>{
      if (e.button!==0) return;
      this.box.setPointerCapture(e.pointerId);
      move(e);
    };
    this.box.onpointermove=e=>{ if (this.box.hasPointerCapture(e.pointerId)) move(e); };
    this.box.onkeydown=e=>{
      const d={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];
      if (!d || e.altKey || e.ctrlKey) return;
      e.preventDefault();
      const step=(e.shiftKey ? .45 : .15)/view.z;
      view.x+=d[0]*step;
      view.y+=d[1]*step;
      paint();
    };
  }
  toggle() {
    this.enabled=this.box.hidden;
    try { localStorage.setItem('overview',this.enabled?'yes':'no'); } catch { /* Session only. */ }
  }
  reset() {
    this.box.hidden=true;
    this.file=null;
    this.canvas.width=1;
  }
  draw(atlas) {
    const show=(this.enabled ?? (atlas.width>=510 && atlas.view.z>=1.5)) && !atlas.draft;
    if (this.button.getAttribute('aria-pressed')!==String(show)) this.button.setAttribute('aria-pressed',String(show));
    if (this.button.disabled!==!!atlas.draft) this.button.disabled=!!atlas.draft;
    if (this.box.hidden===show) this.box.hidden=!show;
    if (!show) return;
    if (this.file!==atlas.mapFile) {
      const image=atlas.preview || atlas.image;
      const scale=Math.min(320/image.width,244/image.height);
      this.canvas.width=Math.max(1,Math.round(image.width*scale));
      this.canvas.height=Math.max(1,Math.round(image.height*scale));
      const ctx=this.canvas.getContext('2d');
      // Keep a small preview. Full-resolution resampling blocks input on large maps.
      ctx.imageSmoothingQuality='low';
      ctx.drawImage(image,0,0,this.canvas.width,this.canvas.height);
      this.file=atlas.mapFile;
    }
    const [x,y,w,h]=viewport(atlas);
    const position=`left:${100*x}%;top:${100*y}%;width:${100*w}%;height:${100*h}%`;
    if (position!==this.position) {
      this.position=position;
      this.rect.style.cssText=position;
    }
  }
}

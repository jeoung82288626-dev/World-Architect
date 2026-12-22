const assert=require('node:assert/strict');

// Compare the clipped mask with the whole-surface path on a neutral background.
exports.shapes=async function(page) {
  const verify=await page.evaluate(async()=>{
    const {Atlas}=await import('./atlas.js');
    let view;
    const draw=Atlas.prototype.draw;
    Atlas.prototype.draw=function(...args){view=this;draw.apply(this,args);};
    document.querySelector('[data-map=fit]').click();
    const next=()=>new Promise(r=>requestAnimationFrame(r));
    for(let i=0;i<60&&!view;i++)await next();
    Atlas.prototype.draw=draw;
    const results=[];
    const poly={type:'poly',points:[[.08,.23],[.14,.23],[.14,.28],[.08,.28]]};
    const brush={type:'brush',size:.012,points:[[.075,.26],[.14,.30]]};
    const erase={type:'erase',size:.018,points:[[.1,.20],[.12,.31]]};
    const test={id:'test',name:'동쪽 들판',color:'#d71caa',shapes:[poly,brush,erase]};
    const more={...test,id:'test2',shapes:[{type:'brush',size:.056,points:[[.75,.5],[.89,.46],[.94,.39]]}]};
    await view.update({...view.world,regions:[...view.world.regions,test,more]},null,null,'all');
    await next();
    const paper=document.createElement('canvas');
    paper.width=view.image.width;paper.height=view.image.height;
    const bg=paper.getContext('2d');bg.fillStyle='#eeeeee';bg.fillRect(0,0,paper.width,paper.height);
    view.image=paper;
    view.canvas=document.createElement('canvas');
    view.context=view.canvas.getContext('2d',{willReadFrequently:true});
    const base=view.drawArea;
    for (const [dpr,width,height,zoom,center] of [[1,740,740,1,.5],[1.5,603,639,1,.5],[2,740,740,1.1,.49],[1,527,703,2.2,.28],[1.25,501,611,1.56,.4]]) {
      view.dpr=dpr;view.width=width;view.height=height;
      view.canvas.width=view.temp.width=Math.round(dpr*width);
      view.canvas.height=view.temp.height=Math.round(dpr*height);
      Object.assign(view.view,{x:center,z:zoom});
      view.geometry();
      const read=()=>view.context.getImageData(0,0,view.canvas.width,view.canvas.height).data;
      view.drawArea=function(...args){return base.call(this,...args.slice(0,4))};
      view.draw();const ref=read();
      view.drawArea=base;view.draw();const cropped=read();
      let max=0,changed=0,pixels=0;
      for(let i=0;i<ref.length;i+=4){
        let delta=0;
        for(let j=i;j<i+4;j++)delta=Math.max(delta,Math.abs(ref[j]-cropped[j]));
        max=Math.max(max,delta);if(delta)changed++;if(delta>6)pixels++;
      }
      results.push({dpr,zoom,max,changed,pixels});
    }
    return results;
  });
  for(const row of verify) assert.ok(row.changed===0, 'Region comparison '+JSON.stringify(row));
    console.log('Polygon, brush and eraser parity across '+verify.length+' viewport and zoom combinations');
};

exports.pan=async function(page,load,open) {
  await load();
  await page.evaluate(async()=>{
  const {readLibrary,write}=await import('./store.js');
  const w=(await readLibrary())[0];w.eras=[];w.events.forEach(e=>e.era='');
  w.regions=[];w.people=[];w.places=[];
  for(let i=0;i<240;i++){
  const x=i%20/20+.005,y=Math.floor(i/20)/12+.005;
  w.regions.push({id:'r'+i,name:'구역 '+i,color:'#a0b53c',shapes:[{type:'poly',points:[[x,y],[x+.04,y],[x+.04,y+.07],[x,y+.07]]}]});
  }
  await write(w);});
  await load();await open();
  const stats=await page.evaluate(async()=>{
   const {Atlas}=await import('./atlas.js');
   const events=[];let view;const original=Atlas.prototype.draw;
   Atlas.prototype.draw=function(...a){view=this;const t=performance.now();original.apply(this,a);events.push([Math.round(performance.now()-t),Math.round(performance.now())]);};
   document.querySelector('.mapStage [data-map=fit]').click();
   const next=()=>new Promise(resolve=>requestAnimationFrame(resolve));
   while(!view)await next();
   for(let i=0;i<20;i++){view.view.x=.5+i*.001;view.paint();await next();}
   const delta=events.slice(1).map((r,i)=>r[1]-events[i][1]);
   return {count:view.areas.length,labels:view.markers.querySelectorAll('.marker.regions').length,elapsed:delta.reduce((a,b)=>a+b)};
  });
  assert.equal(stats.count,240);
  assert.equal(stats.labels,240);
  console.log('pan 240 regions 20 steps',stats.elapsed+'ms');
};

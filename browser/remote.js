const clamp = (v,min=0,max=1) => Math.min(max,Math.max(min,v))
const $ = id => document.getElementById(id)
export function frame(rect,w,h) {
  const scale = Math.min(rect.width/w,rect.height/h)
  return {x:rect.left+(rect.width-w*scale)/2,y:rect.top+(rect.height-h*scale)/2,w:w*scale,h:h*scale}
}
export function shortcuts(app) {
  const defaults=['⌘C','⌘V','⌘Z','⌘A','⌘F','⌘Tab','⌘Space']
  const extras=/Xcode/i.test(app)?['⌘R','⌘.','⇧⌘K','⌘B']:
    /Terminal|iTerm|终端|Warp|Ghostty/i.test(app)?['⌃C','⌃D','⌃L','↑']:
    /Codex|ChatGPT|Claude/i.test(app)?['⌘N','⇧↵','⌘K','⌘L']:
    /Safari|Chrome|Firefox|Edge/i.test(app)?['⌘L','⌘T','⌘W','⇧⌘T']:
    /Finder|访达/i.test(app)?['⌘N','⇧⌘G','⌘↑','Space']:[]
  return [...new Set(['Esc','↵',...extras,...defaults,'Tab','⌫','←','↑','↓','→','Space'])]
}
export function keyEvent(label) {
  const keys={Esc:'escape','↵':'return',Tab:'tab',Space:'space','⌫':'delete','↑':'up','↓':'down','←':'left','→':'right'}
  const modifiers=Object.entries({'⌘':'command','⇧':'shift','⌃':'control'}).filter(([s])=>label.includes(s)).map(([,name])=>name)
  const k=label.replace(/[⌘⇧⌃]/g,'')
  return {key:{key:keys[k]?{named:{_0:keys[k]}}:{character:{_0:k.toLowerCase()}},modifiers}}
}
export function remote(input,allowed) {
  let pos={x:.5,y:.5}, lastMove=0, direct=false,zoom=1,dx=0,dy=0,app
  let active,hold,drag=false,moved=false,two=false,downAt,prev,initialGap,initialZoom
  const origins=new Map(),points=new Map(),media=[$('screen'),$('live')]
  const storage=(k,v)=>{try{if(v==null)return localStorage.getItem(k); localStorage.setItem(k,v)}catch{}}
  const send=e=>{if(allowed())input(e)}
  function button(down,b='left'){
    if(down)input({pointerMove:{...pos}})
    input({pointerButton:{button:b,down,...pos}})
  }
  function click(b='left'){if(allowed()){lastMove=Date.now();button(true,b);button(false,b)}}
  function release(){
    clearTimeout(hold)
    if(drag)button(false)
    origins.clear();points.clear();drag=moved=two=false;active=null
  }
  function mode(v){
    release();direct=v;storage('skidesk.mode',v?'touch':'pad')
    $('touch').setAttribute('aria-pressed',String(v))
    $('relative').setAttribute('aria-pressed',String(!v))

  }
  $('touch').onclick=()=>mode(true); $('relative').onclick=()=>mode(false)
  mode(storage('skidesk.mode')!=='pad')
  $('speed').value=storage('skidesk.speed')||1
  $('speed').onchange=()=>storage('skidesk.speed',$('speed').value)
  function geometry(){
    const el=media.find(m=>!m.hidden)
    if(!el)return
    const w=el.videoWidth||el.naturalWidth,h=el.videoHeight||el.naturalHeight
    if(w&&h)return frame(el.getBoundingClientRect(),w,h)
  }
  function transform(z,x=0,y=0){
    const box=$('stage').getBoundingClientRect(),g=geometry()
    const limit=(size,total)=>Math.max(0,(size/zoom*z-total)/2)
    const mx=limit(g?.w||0,box.width),my=limit(g?.h||0,box.height)
    dx=clamp(x,-mx,mx);dy=clamp(y,-my,my);zoom=z
    for(const el of media)el.style.transform='translate('+dx+'px,'+dy+'px) scale('+zoom+')'
    $('zoom').textContent=Number(z.toFixed(1))+'×'
  }
  const fit=()=>transform(1)
  $('zoom').onclick=()=>transform(zoom>=2.9?1:zoom>=1.9?3:2)
  $('fit').onclick=()=>{fit();$('settings').close()}
  function absolute(p,edge=false){
    const g=geometry()
    if(!g)return false
    const x=(p.x-g.x)/g.w,y=(p.y-g.y)/g.h
    if(!edge&&(x<0||x>1||y<0||y>1))return false
    pos={x:clamp(x,0,.9999),y:clamp(y,0,.9999)};lastMove=Date.now();return true
  }
  const gap=()=>{const [a,b]=points.values();return Math.hypot(a.x-b.x,a.y-b.y)}
  const point=e=>({x:e.clientX,y:e.clientY})
  for(const el of media){
    const absoluteMode=()=>direct
    el.oncontextmenu=e=>e.preventDefault()
    el.onpointerdown=e=>{
      if((active&&el!==active)||!geometry())return
      if(points.size>=2||two){moved=true;return}
      e.preventDefault();try{el.setPointerCapture(e.pointerId)}catch{};active=el
      const p=point(e);points.set(e.pointerId,p);origins.set(e.pointerId,p)
      if(points.size===2){
        clearTimeout(hold);if(drag){button(false);drag=false;moved=true}
        two=true;initialGap=gap();initialZoom=zoom;return
      }
      downAt=prev=p
      hold=setTimeout(()=>{
        if(!moved&&!two&&allowed()&&(!absoluteMode()||absolute(p))){
          drag=true;button(true)
        }
      },420)
    }
    el.onpointermove=e=>{
      if(!points.has(e.pointerId))return
      const p=point(e),old=points.get(e.pointerId)
      points.set(e.pointerId,p)
      if(two){
        const start=origins.get(e.pointerId)
        if(!moved&&Math.hypot(p.x-start.x,p.y-start.y)<7)return
        if(points.size<2){moved=true;return}
        const d=gap()
        if(initialGap>8&&Math.abs(d-initialGap)>8){
          moved=true;transform(clamp(initialZoom*d/initialGap,1,4),dx,dy)
        }else if(Math.hypot(p.x-old.x,p.y-old.y)>1){
          moved=true;send({scroll:{dx:(p.x-old.x)/2,dy:(p.y-old.y)/2}})
        }
        return
      }
      if(!moved&&!drag&&Math.hypot(p.x-downAt.x,p.y-downAt.y)<(e.pointerType==="mouse"?3:10))return
      clearTimeout(hold);moved=true
      const x=p.x-prev.x,y=p.y-prev.y;prev=p
      if(absoluteMode()&&!drag){
        if(zoom>1)transform(zoom,dx+x,dy+y)
        else if(absolute(p))send({pointerMove:pos})
        return
      }
      if(absoluteMode())absolute(p,true)
      else {
        const g=geometry();if(!g)return
        const speed=Number($('speed').value)*clamp(.55+Math.hypot(x,y)/12,.55,2)
        const width=Math.max(300,g.w)
        pos={x:clamp(pos.x+x*speed/width),y:clamp(pos.y+y*speed/width*g.w/g.h)}
      }
      pos.x=Math.min(.9999,pos.x);pos.y=Math.min(.9999,pos.y)
      lastMove=Date.now();send({pointerMove:pos})
    }
    el.onpointerup=e=>{
      if(!points.delete(e.pointerId)||points.size)return
      if(!drag&&!moved&&(!absoluteMode()||absolute(downAt))){
        click(two || (e.pointerType==='mouse' && e.button===2) ? 'right' : 'left')
      }
      release()
    }
    el.onlostpointercapture=el.onpointercancel=e=>{if(points.has(e.pointerId))release()}
    el.onwheel=e=>{e.preventDefault();send({scroll:{dx:-e.deltaX,dy:-e.deltaY}})}
  }
  window.addEventListener('blur',release)
  window.addEventListener('resize',()=>{release();fit()})
  document.addEventListener('visibilitychange',()=>{if(document.hidden)release()})
  function context({app:name,cursorX,cursorY}){
    if(!active&&Date.now()-lastMove>1600&&cursorX>=0&&cursorX<=1&&cursorY>=0&&cursorY<=1)pos={x:cursorX,y:cursorY}
    if(name===app)return
    app=name;$('app').textContent=name
    $('keys').replaceChildren(...shortcuts(name).map(k=>{
      const b=document.createElement('button');b.textContent=k;b.onclick=()=>send(keyEvent(k));return b
    }))
  }
  context({app:'Mac'})
  return {release,fit,context}
}

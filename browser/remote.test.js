import test from 'node:test'
import assert from 'node:assert/strict'
import {frame,shortcuts,keyEvent} from './remote.js'
import {sealPair,openPair} from './lock.js'
test('letterboxing and Mac shortcuts',()=>{
  assert.deepEqual(frame({left:0,top:10,width:400,height:300},1600,900),{x:0,y:47.5,w:400,h:225})
  assert.ok(shortcuts('Xcode').includes('⌘R'))
  assert.deepEqual(keyEvent('⇧⌘T'),{key:{key:{character:{_0:'t'}},modifiers:['command','shift']}})
  assert.deepEqual(keyEvent('⌘↑').key.key,{named:{_0:'up'}})
})
test('local PRF vault requires the same authenticator output, fails closed on cancellation',async()=>{
  let prf=crypto.getRandomValues(new Uint8Array(32))
  Object.defineProperty(navigator,'credentials',{configurable:true,value:{
    create:async()=>({rawId:new Uint8Array([1]),getClientExtensionResults:()=>({prf:{enabled:true}})}),
    get:async options=>{
      assert.equal(options.publicKey.userVerification,'required')
      if(!prf)throw Error('cancel')
      return {getClientExtensionResults:()=>({prf:{results:{first:prf}}})}
    }
  }})
  try{
    const record=await sealPair('host','id',crypto.getRandomValues(new Uint8Array(32)))
    const key=await openPair(structuredClone(record))
    assert.equal(key.proofKey.extractable,false)
    assert.equal(key.sessionKey.extractable,false)
    prf=crypto.getRandomValues(new Uint8Array(32))
    await assert.rejects(openPair(record))
    prf=null
    await assert.rejects(openPair(record))
  }finally{delete navigator.credentials}
})
import {remote} from './remote.js'
test('touch input ignores margins, tracks relative motion, scrolls, and releases drag on cancellation', async()=>{
  const els={}, events=[]
  const el=id=>els[id]??={style:{},setAttribute(){},setPointerCapture(){},replaceChildren(){},getBoundingClientRect:()=>({width:400,height:400,left:0,top:0})}
  globalThis.document={getElementById:el,createElement:()=>({}),addEventListener(){}}
  globalThis.window={addEventListener(){}}
  try{
    const image=el('screen'), pad=image
    image.naturalWidth=400;image.naturalHeight=200
    const point=(x,y,i=1)=>({pointerId:i,clientX:x,clientY:y,preventDefault(){}})
    const g=remote(e=>events.push(e),()=>true)
    el('touch').onclick()
    image.onpointerdown(point(10,10));image.onpointerup(point(10,10))
    assert.equal(events.length,0)
    image.onpointerdown(point(100,200));image.onpointerup(point(100,200))
    assert.deepEqual(events[0].pointerMove,{x:.25,y:.5})
    assert.deepEqual(events[1].pointerButton,{button:'left',down:true,x:.25,y:.5})
    for(const mode of ['touch','relative']){
      el(mode).onclick()
      const finger={...point(100,200),pointerType:'touch',button:2}
      image.onpointerdown(finger);image.onpointerup(finger)
      assert.deepEqual(events.slice(-2).map(e=>e.pointerButton.button),['left','left'])
      image.onpointerdown(point(100,200));image.onpointerdown(point(170,200,2))
      image.onpointermove(point(172,202,2))
      image.onpointerup(point(100,200));image.onpointerup(point(172,202,2))
      assert.deepEqual(events.slice(-2).map(e=>e.pointerButton.button),['right','right'])
    }
    el('relative').onclick()
    pad.onpointerdown(point(100,100));pad.onpointermove(point(120,100));pad.onpointerup(point(120,100))
    assert.ok(events.at(-1).pointerMove.x>.25)
    pad.onpointerdown(point(80,100));pad.onpointerdown(point(100,100,2))
    pad.onpointermove(point(80,110));assert.equal(events.at(-1).scroll.dy,5)
    g.release()
    pad.onpointerdown(point(80,100));await new Promise(r=>setTimeout(r,450))
    assert.equal(events.at(-1).pointerButton.down,true)
    pad.onpointercancel(point(80,100));assert.equal(events.at(-1).pointerButton.down,false)
  }finally{delete globalThis.document;delete globalThis.window}
})

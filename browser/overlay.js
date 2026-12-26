import { keyEvent } from './remote.js'

// A single placeholder gives iOS something to delete even when no text is buffered.
export function directKeyboard(send, allowed) {
  const get=id=>document.getElementById(id)
  const root=document.documentElement, field=get('draft'), toggle=get('type')
  const anchor='\u200b'
  let composing=false, finishing=false
  function clear(){
    field.value=anchor
    field.setSelectionRange(1,1)
  }
  function text(value){
    if(!allowed()||!value)return
    for(const part of value.split(/(\r\n|\n|\r)/)){
      if(!part)continue
      if(/^[\r\n]/.test(part))send(keyEvent('↵'))
      else send({text:{_0:part,method:'type',submit:false}})
    }
  }
  // Only access the local clipboard in response to an explicit paste gesture.
  const paste=get('paste')
  const notice=message=>{get('status').textContent=message}
  function sendPaste(value){
    if(!allowed())return
    if(!value)return notice('剪贴板没有可粘贴的文字')
    if(value.length>16000)return notice('请分段粘贴，每次最多 16000 个字符')
    send({text:{_0:value,method:'paste',submit:false}})
    clear()
    notice('已发送粘贴请求')
  }
  paste.onclick=async()=>{
    if(!allowed()||composing||paste.disabled)return
    paste.disabled=true
    try {
      const value=await navigator.clipboard.readText()
      if(!document.hidden)sendPaste(value)
    }catch{
      notice('请允许 Safari 粘贴，或使用系统粘贴')
    }finally{paste.disabled=false}
  }
  field.onpaste=e=>{
    if(composing||!e.clipboardData)return
    e.preventDefault()
    sendPaste(e.clipboardData.getData('text/plain'))
  }
  function viewport(){
    const v=window.visualViewport
    if(!v)return
    root.style.setProperty('--bar-y',Math.round(v.offsetTop+v.height)+'px')
  }
  function close(){
    composing=finishing=false
    root.classList.remove('typing')
    toggle.setAttribute('aria-pressed','false')
    field.blur()
    field.value=''
  }
  field.onblur=()=>{if(root.classList.contains('typing'))close()}
  toggle.onclick=()=>{
    if(root.classList.contains('typing'))return close()
    if(!allowed())return
    viewport()
    root.classList.add('typing')
    toggle.setAttribute('aria-pressed','true')
    clear()
    field.focus({preventScroll:true})
  }
  get('dismiss').onclick=close
  get('keyboard').onpointerdown=e=>{if(e.target!==field)e.preventDefault()}
  field.addEventListener('compositionstart',()=>{composing=true})
  field.addEventListener('compositionend',e=>{
    composing=false
    finishing=true
    text(e.data)
    // WebKit may dispatch a final insertFromComposition in this same turn.
    setTimeout(()=>{if(finishing&&!composing){finishing=false;clear()}},0)
  })
  function special(e,k){
    e.preventDefault()
    if(allowed())send(keyEvent(k))
    clear()
  }
  field.onkeydown=e=>{
    if(composing||e.isComposing||e.keyCode===229)return
    const k={Enter:e.shiftKey?'⇧↵':'↵',Tab:'Tab',Backspace:'⌫',Escape:'Esc',ArrowUp:'↑',ArrowDown:'↓',ArrowLeft:'←',ArrowRight:'→'}[e.key]
    if(k)special(e,k)
  }
  field.onbeforeinput=e=>{
    if(composing||e.isComposing||finishing||!e.cancelable)return
    if(e.inputType==='deleteContentBackward')special(e,'⌫')
    if(['insertParagraph','insertLineBreak'].includes(e.inputType))special(e,'↵')
  }
  field.oninput=e=>{
    if(composing||e.isComposing||finishing)return
    if(e.inputType==='deleteContentBackward')special(e,'⌫')
    else {text(field.value.replace(anchor,''));clear()}
  }
  window.visualViewport?.addEventListener('resize',viewport)
  window.visualViewport?.addEventListener('scroll',viewport)
  const hide=get('hide'), restore=get('restore')
  hide.onclick=()=>{close();root.classList.add('quiet')}
  restore.onclick=()=>root.classList.remove('quiet')
  document.addEventListener('visibilitychange',()=>{if(document.hidden)close()})
  return {close}
}

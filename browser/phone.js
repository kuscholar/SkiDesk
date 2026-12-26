import { directKeyboard } from './overlay.js'
import { remote } from './remote.js'
import { sealPair, openPair } from './lock.js'
import { base64, device, rememberedDevice } from './protocol.js'
import { trustedDevice } from './trusted.js'

const byId = id => document.getElementById(id)
const [join, controls, displays, camera, share, mic, live, screen] =
  ['join','controls','displays','camera','share','mic','live','screen'].map(byId)
const status = message => { byId('status').textContent = message }
// Fullscreen the document so the controls and keyboard stay with the stream.
// Safari can restrict element fullscreen. Keep the same layout in that case.
const expand = byId('expand')
const root = document.documentElement
function setExpanded(active) {
  root.classList.toggle('expanded', active)
  expand.setAttribute('aria-pressed', String(active))
  expand.setAttribute('aria-label',active?'退出全屏':'全屏')
}
expand.onclick = async () => {
  if (root.classList.contains('expanded')) {
    if (document.fullscreenElement) {
      try { await document.exitFullscreen() } catch { return }
    }
    setExpanded(false)
    return
  }
  setExpanded(true)
  if (document.fullscreenEnabled && root.requestFullscreen) {
    try { await root.requestFullscreen() } catch { /* Keep the viewport layout. */ }
  }
}
document.addEventListener('fullscreenchange', () => setExpanded(document.fullscreenElement === root))


const params = new URLSearchParams(location.hash.slice(1))
history.replaceState(null, '', '/')
let handshake, socket, session, peer, fallback, selected, switchTimer, reconnect
let candidates = []
let retries = 0, paired = false, ended = false, snapshots = false
let cameraPending = false
let micTurn = 0, cameraTurn = 0, audio, input, captureTimer, cameraStream

function send(value) {
  if (session && socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(session.seal(value)))
}
const inputEvent = event => send({ input: { _0: event } })
const voice = event => inputEvent({ voice: { _0: event } })
function stopTracks(stream) { stream?.getTracks().forEach(track => track.stop()) }
function mute() {
  micTurn++
  if (input) {
    voice({ end: {} })
    status('Phone muted · check Skydive on the Mac')
  }
  stopTracks(input)
  input = null
  audio?.close().catch(() => {})
  audio = null
  mic.textContent = '语音'
  mic.setAttribute('aria-pressed', 'false')
}
function hideCamera() {
  cameraTurn++
  cameraPending = false
  clearInterval(captureTimer)
  stopTracks(cameraStream)
  cameraStream = camera.srcObject = null
  camera.hidden = true
  share.setAttribute('aria-pressed', 'false')
  share.textContent = '相机'
  send({ camera: {} })
}
let working = false, canControl = false, streamRequested = false
const touch = byId('touch')
const allowed=()=>(!live.hidden||!screen.hidden)&&canControl&&!working&&!controls.disabled&&!switchTimer
const gestures=remote(inputEvent,allowed)
const keyboard=directKeyboard(inputEvent,allowed)
const settings=byId('settings'),quality=byId('quality'),protect=byId('protect')
const icons={
 hide:'M3 3L21 21 M3 12Q5 8 7 7 M10 6Q17 5 21 12Q20 14 18 16 M15 18Q7 20 3 12',
 restore:'M4 8L12 16L20 8',
 expand:'M4 10V4H10 M14 4H20V10 M20 14V20H14 M10 20H4V14',
 close:'M6 6L18 18M6 18L18 6',
 type:'M2 5H22V19H2Z M6 9H6.1 M10 9H10.1 M14 9H14.1 M18 9H18.1 M6 12H6.1 M10 12H10.1 M14 12H14.1 M18 12H18.1 M8 15.5H16',
 options:'M3 7H7 M11 7H21 M3 17H13 M17 17H21 M11 7a2 2 0 1 1-4 0a2 2 0 1 1 4 0 M17 17a2 2 0 1 1-4 0a2 2 0 1 1 4 0'}
for(const [id,path] of Object.entries(icons))byId(id).innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="'+path+'"/></svg>'
byId('options').onclick=()=>settings.showModal()
let windowMode=false, lockedRecord, protectedPair=false, contextTimer
function contextPoll(){
  if(session&&!document.hidden&&!controls.disabled)send({desktop:{_0:{contextRequest:{}}}})
}
function updateDisplays(info) {
  displays.replaceChildren(...info.displays.map(d=>new Option(d.name,d.id,false,d.id===selected)))
  displays.disabled=info.displays.length<2
}
function streamConfig(){
  const level=quality.value==='auto'?(navigator.connection?.saveData||/2g|3g/.test(navigator.connection?.effectiveType)?'low':'normal'):quality.value
  const [edge,fps,kbps,jpeg]=({low:[1024,24,1600,.45],normal:[1600,30,4200,.62],high:[2160,60,9000,.76]})[level]
  return {edge,fps,kbps,jpeg}
}
function beginStream(){
  keyboard.close();gestures.release();gestures.fit()
  clearTimeout(fallback);clearTimeout(switchTimer)
  controls.disabled=true;screen.hidden=live.hidden=true
  const old=peer;peer=null;old?.close();candidates=[]
  snapshots=false
  byId('windowMode').textContent=windowMode?'回到桌面':'单窗口'
  byId('windowMode').setAttribute('aria-pressed',String(windowMode))
  switchTimer=setTimeout(()=>socket?.close(),12500)
  if(windowMode)return useSnapshots()
  const {edge,fps,kbps}=streamConfig()
  send({startStream:{_0:{displayId:selected,maxLongEdge:edge,maxFramerate:fps,maxBitrateKbps:kbps}}})
  fallback=setTimeout(useSnapshots,5500)
}
quality.onchange=()=>{settings.close();beginStream()}
byId('windowMode').onclick=()=>{settings.close();windowMode=!windowMode;beginStream()}
byId('extend').onclick=()=>{
  settings.close()
  const ratio=Math.min(.8,Math.min(innerWidth,innerHeight)/Math.max(innerWidth,innerHeight))
  send({desktop:{_0:{extend:{width:Math.max(600,Math.round(640*ratio)*2),height:1280}}}})
  status('正在创建竖屏桌面…')
}
byId('lockNow').onclick=()=>{
  if(protectedPair){end('遥控已锁定');location.replace('/')}
}
protect.onclick=async()=>{
  if(!handshake?.protect||protectedPair||protect.disabled)return
  protect.disabled=true
  try{
    const record=await handshake.protect(sealPair)
    if(ended)return
    await trustedDevice('save',record)
    protectedPair=true
    byId('lockNow').hidden=false
    protect.textContent='已启用通行密钥'
    byId('protection').textContent='下次打开时验证通行密钥以解锁配对。Mac 锁屏仍需单独登录。'
  }catch{
    protect.disabled=false
    byId('protection').textContent='已取消或设备不支持 PRF，配对保护未更改。'
  }
}
function reset() {
  clearInterval(contextTimer)
  settings.close()
  windowMode=false;working=false
  clearTimeout(fallback)
  clearTimeout(switchTimer)
  switchTimer = null
  gestures.release()
  keyboard.close()
  document.documentElement?.classList.remove('quiet')
  clearTimeout(reconnect)
  controls.disabled = true
  streamRequested = canControl = false
  mute()
  hideCamera()
  session = null
  candidates = []
  const prior=peer;peer=null;prior?.close()
  socket?.close()
  socket = null
  live.srcObject = null
  screen.removeAttribute('src')
  screen.hidden = live.hidden = true
}
function end(message) {
  ended = true
  byId('pair').hidden = byId('saved').hidden = true
  send({ bye: {} })
  reset()
  join.hidden = false
  join.textContent = '返回连接页'
  join.onclick = () => location.replace('/')
  controls.hidden = true
  status(message)
}
byId('close').onclick = () => end('连接已结束')
byId('stop').onclick = () => { mute(); inputEvent({ action: { _0: 'stopAgent' } }) }
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { mute(); hideCamera() }
  else if (paired && !socket && !ended) connect()
})
window.addEventListener('pagehide', () => end('Session ended.'))

mic.onclick = async () => {
  if (audio) return mute()
  const turn = ++micTurn
  try {
    const ctx = audio = new AudioContext()
    mic.textContent = '取消'
    await ctx.resume()
    await ctx.audioWorklet.addModule('/audio.js')
    if (turn !== micTurn) return
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    if (turn !== micTurn || document.hidden) return stopTracks(stream)
    input = stream
    const node = new AudioWorkletNode(ctx, 'pcm')
    let seq = 0
    node.port.onmessage = ({ data }) => {
      if (turn !== micTurn) return
      if (socket.bufferedAmount > 128 * 1024) { mute(); status('Audio paused · slow connection'); return }
      voice({ chunk: { seq: ++seq, pcm: base64(new Uint8Array(data)) } })
    }
    ctx.createMediaStreamSource(stream).connect(node).connect(ctx.destination)
    stream.getAudioTracks()[0].onended = () => { if (turn === micTurn) mute() }
    voice({ begin: { sampleRate: 16000 } })
    status('Phone mic on · waiting for Skydive')
    mic.textContent = '静音'
    mic.setAttribute('aria-pressed', 'true')
  } catch {
    if (turn === micTurn) { mute(); status('Check microphone access') }
  }
}

share.onclick = async () => {
  if (cameraStream || share.textContent === '取消') return hideCamera()
  const turn = ++cameraTurn
  share.textContent = '取消'
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } })
    if (cameraTurn !== turn || document.hidden) return stopTracks(stream)
    camera.srcObject = cameraStream = stream
    camera.hidden = false
    await camera.play()
    if (cameraTurn !== turn) return
    share.setAttribute('aria-pressed', 'true')
    share.textContent = '关闭相机'
    stream.getVideoTracks()[0].onended = () => { if (cameraTurn === turn) hideCamera() }
    const canvas = document.createElement('canvas')
    captureTimer = setInterval(() => {
      if (cameraPending || !camera.videoWidth || socket.bufferedAmount > 8192 || turn !== cameraTurn) return
      const scale = Math.min(1, (input ? 360 : 640) / Math.max(camera.videoWidth, camera.videoHeight))
      canvas.width = camera.videoWidth * scale
      canvas.height = camera.videoHeight * scale
      canvas.getContext('2d').drawImage(camera, 0, 0, canvas.width, canvas.height)
      const jpeg = canvas.toDataURL('image/jpeg', .52).split(',')[1]
      if (jpeg && jpeg.length < 160000) { cameraPending = true; send({ camera: { jpeg } }) }
    }, 300)
  } catch {
    if (turn === cameraTurn) { hideCamera(); status('Check camera access') }
  }
}

displays.onchange = () => {
  settings.close()
  gestures.release()
  gestures.fit()
  if(windowMode){windowMode=false;selected=Number(displays.value);beginStream();return}
  displays.disabled = true
  status('Switching display…')
  send({ selectDisplay: { id: Number(displays.value) } })
  switchTimer = setTimeout(() => socket?.close(), 6500)
}
function ready() {
  if(controls.disabled){
    clearTimeout(switchTimer);switchTimer=null
    clearInterval(contextTimer)
    contextTimer=setInterval(contextPoll,1400)
    setTimeout(contextPoll,60)
    protect.disabled=!handshake?.protect||protectedPair
    if(protectedPair){
      protect.textContent='已启用通行密钥'
      byId('lockNow').hidden=false
      byId('protection').textContent='保护此浏览器的配对。Mac 锁屏仍需单独登录。'
    }
  }
  const el=snapshots?screen:live
  byId('stats').textContent=(snapshots?'JPEG':'WebRTC')+' · '+(el.videoWidth||el.naturalWidth)+' × '+(el.videoHeight||el.naturalHeight)
  clearTimeout(fallback)
  retries = 0
  if (controls.disabled) status(canControl ? '已连接' : 'View only · allow Accessibility on Mac')
  controls.disabled = false
}
function useSnapshots() {
  if (snapshots || !session) return
  snapshots = true
  candidates = []
  const prior=peer;peer=null;prior?.close()
  live.hidden = true
  const {edge,jpeg}=streamConfig()
  send({startGlance:{_0:{displayId:selected,frontWindow:windowMode,adaptive:quality.value==="auto",maxLongEdge:Math.min(edge,1920),maxFramesPerSecond:12,jpegQuality:jpeg,window:1}}})
}
async function offer(sdp) {
  if (snapshots) return
  const pc = peer = new RTCPeerConnection()
  pc.onicecandidate = ({ candidate: c }) => {
    if (peer === pc && c) send({ ice: { _0: { sdp: c.candidate, sdpMid: c.sdpMid, sdpMLineIndex: c.sdpMLineIndex } } })
  }
  pc.ondatachannel = ({ channel }) => {
    if (channel.label !== 'control' || peer !== pc) return channel.close()
    channel.onmessage = ({ data }) => {
      if (peer !== pc) return
      try { receive({ hostEvent: { _0: JSON.parse(data) } }) }
      catch { status('Could not read Mac status') }
    }
  }
  pc.ontrack = ({ track }) => {
    if (peer !== pc) return
    const receiver=pc.getReceivers().find(r=>r.track===track)
    try{if(receiver && 'jitterBufferTarget' in receiver)receiver.jitterBufferTarget=35}catch{}
    live.srcObject = new MediaStream([track])
    live.hidden = false
    live.onplaying = () => { if (peer === pc) ready() }
  }
  pc.onconnectionstatechange = () => {
    if (peer === pc && ['failed','disconnected'].includes(pc.connectionState)) useSnapshots()
  }
  try {
    await pc.setRemoteDescription({ type: 'offer', sdp })
    if (peer !== pc) return
    for (const candidate of candidates.splice(0)) await pc.addIceCandidate(candidate).catch(() => {})
    await pc.setLocalDescription(await pc.createAnswer())
    if (peer === pc) send({ answer: { _0: { kind: 'answer', sdp: pc.localDescription.sdp } } })
  } catch { if (peer === pc) useSnapshots() }
}
function receive(msg) {
  if (msg.cameraAck) cameraPending = false
  if (msg.bye) return end(msg.bye.reason || 'Mac ended the session.')
  if (msg.hostInfo) {
    const info = msg.hostInfo._0
    if (!info.supportsLiveSwitch || !info.supportsCamera) return end('Update SkiDesk on the Mac.')
    if (!paired && remember.checked && handshake?.credential) {
      handshake.credential().then(key => trustedDevice('save', key)).then(() => {
        if (!ended) {
          byId('savedNotice').textContent = '已记住此设备'
          setTimeout(() => { byId('savedNotice').textContent = '' }, 4000)
        }
      }).catch(() => {
        if (!ended) byId('savedNotice').textContent = 'Could not save device. Pair again next visit.'
      })
    }
    if(!protectedPair && !restored)protect.textContent="启用通行密钥"
    paired = true
    canControl = info.permissions.accessibility
    touch.disabled = byId('type').disabled = working || !canControl
    byId('stop').disabled = !canControl
    if (!canControl) {keyboard.close();gestures.release()}
    if (!info.permissions.screenRecording) {
      if (streamRequested) return end('Screen access was removed on the Mac.')
      return status('Paired · waiting for Screen Recording on Mac')
    }
    updateDisplays(info)
    if (streamRequested) {
      status(canControl ? '已连接' : 'View only · allow Accessibility on Mac')
      return
    }
    streamRequested = true
    if (!info.displays.some(d => d.id === selected)) selected = info.displays.find(d => d.isMain)?.id
    updateDisplays(info)
    status('正在连接画面…')
    beginStream()
  }
  const desktop=msg.desktop?._0
  if(desktop?.context)gestures.context(desktop.context)
  if(desktop?.ready){
    displays.value=String(desktop.ready._0)
    displays.onchange()
  }
  if(desktop?.unavailable){
    if(windowMode){
      clearTimeout(switchTimer);switchTimer=null
      controls.disabled=false
      gestures.release()
      live.hidden=screen.hidden=true
      byId('windowMode').textContent='回到桌面'
    }
    status(desktop.unavailable._0)
  }
  if (msg.displaySelected) {
    clearTimeout(switchTimer)
    switchTimer = null
    selected = msg.displaySelected.id
    displays.disabled = false
    status('已连接')
  }
  if (msg.offer) void offer(msg.offer._0.sdp)
  if (msg.ice && !snapshots) {
    const c = msg.ice._0
    const candidate = { candidate: c.sdp, sdpMid: c.sdpMid, sdpMLineIndex: c.sdpMLineIndex }
    if (peer?.remoteDescription) peer.addIceCandidate(candidate).catch(() => {})
    else if (candidates.length < 128) candidates.push(candidate)
  }
  if (msg.frame && snapshots) {
    const current = socket
    screen.onload = () => {
      if (current !== socket) return
      if(!snapshots)return
      ready()
      send({ frameAck: {} })
    }
    screen.onerror = () => { if (current === socket) socket.close() }
    screen.hidden = false
    screen.src = 'data:image/jpeg;base64,' + msg.frame._0.jpeg
  }
  const event = msg.hostEvent?._0
  if (event?.notice) status(event.notice._0)
  if (event?.skydive && streamRequested) {
    const state = event.skydive._0
    working = !!state.status?.startsWith('Working')
    touch.disabled = byId('type').disabled = working || !canControl
    if (working) {keyboard.close();gestures.release()}
    if (state.status) status(state.status)
    if (!input && state.buttons.includes('Unmute microphone')) status('Skydive mic muted')
    if (input && (state.status?.startsWith('Listening') || state.buttons.includes('Mute microphone')))
      status('Skydive is listening')
  }
  if (event?.voice) {
    const voiceState = event.voice._0
    mic.disabled = !voiceState.available
    if (input && (!voiceState.available || (!voiceState.active && voiceState.message))) mute()
    if (voiceState.message) status(voiceState.message)
  }
}
function connect() {
  if (socket || ended) return
  clearTimeout(reconnect)
  join.hidden = true
  status(paired ? '重新连接…' : restored ? '正在连接…' : '请在 Mac 上批准连接')
  const state = handshake()
  const ws = socket = new WebSocket('wss://' + location.host + '/session')
  let lastResponse = Date.now()
  const heartbeat = setInterval(() => {
    if (socket !== ws || !session) return
    if (Date.now() - lastResponse > 20000) return ws.close()
    inputEvent({ ping: { sentAt: Date.now() } })
  }, 5000)
  ws.onmessage = async ({ data }) => {
    if (socket !== ws) return
    try {
      if (data === 'ready') return ws.send(JSON.stringify(state.hello))
      const wire = JSON.parse(data)
      if (session) {
        const msg = session.open(wire)
        lastResponse = Date.now()
        return receive(msg)
      }
      if (wire.rejected) return end(wire.rejected._0.message || 'Pairing declined. Reload and choose New code on the Mac.')
      const result = await state.authenticate(wire.challenge._0)
      if (socket !== ws || ws.readyState !== WebSocket.OPEN) return
      lastResponse = Date.now()
      session = result.session
      ws.send(JSON.stringify(result.auth))
    } catch { if (socket === ws) end('Verification failed. Reload and choose New code on the Mac.') }
  }
  ws.onclose = () => {
    clearInterval(heartbeat)
    if (socket !== ws) return
    reset()
    status('连接已断开')
    if (paired && retries++ < 5 && !document.hidden) reconnect = setTimeout(connect, 1000 * retries)
    else { join.hidden = false; join.textContent = '重试' }
  }
}
const pair = byId('pair'), code = byId('code')
const remember = byId('remember'), saved = byId('saved')
let restored = false
join.onclick = connect
function showPairing() {
  status('在 Mac 上选择 Safari')
  pair.hidden = false
  controls.hidden = true
  try {
    handshake = device(params)
    code.hidden = code.disabled = true
    byId('codeLabel').hidden = true
    status('Ready to pair')
  } catch { handshake = null }
}
async function openDevice() {
  controls.hidden = true
  join.hidden = true
  try {
    const key = await trustedDevice('get')
    if (ended) return
    if (key) {
      if(key.ciphertext){
        protectedPair=true
        lockedRecord=key
        byId('resume').textContent='使用通行密钥连接'
      } else handshake = rememberedDevice(key)
      restored = true
      saved.hidden = false
      status('已记住 Mac')
      return
    }
  } catch {
    remember.disabled = true
    byId('savedNotice').textContent = 'Saved access unavailable in this browser'
  }
  if (!ended) showPairing()
}
byId('resume').onclick = async () => {
  if(lockedRecord){
    try{handshake=rememberedDevice(await openPair(lockedRecord))}
    catch{status('未解锁，请重试通行密钥');return}
  }
  saved.hidden = true
  controls.hidden = false
  connect()
}
byId('forget').onclick = async () => {
  if (!window.confirm('Forget this Mac? Connecting again will require approval on the Mac.')) return
  byId('resume').disabled = true
  try {
    await trustedDevice('forget')
    location.replace('/')
  } catch {
    byId('resume').disabled = false
    status('Could not forget this Mac')
  }
}
openDevice()
pair.onsubmit = async event => {
  event.preventDefault()
  if (ended) return
  if (handshake) {
    pair.hidden = true
    controls.hidden = false
    return connect()
  }
  if (code.disabled || !/^[0-9]{8}$/.test(code.value)) return
  code.disabled = true
  const body = code.value
  code.value = ''
  try {
    const response = await fetch('/pair', {
      method: 'POST', headers: { 'Content-Type': 'text/plain' }, body, cache: 'no-store', redirect: 'error'
    })
    if (!response.ok) {
      status(response.status === 401 ? 'Incorrect code. Try again.' : 'Choose New code on the Mac.')
      return
    }
    const fragment = await response.text()
    if (ended) return
    handshake = device(new URLSearchParams(fragment))
    pair.hidden = true
    controls.hidden = false
    connect()
  } catch { status('Check Tailscale and choose New code on the Mac.') }
  finally { code.disabled = false }
}

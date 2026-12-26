// Only the local pairing secret is sealed. No Mac password is requested.
const random=n=>crypto.getRandomValues(new Uint8Array(n))
async function unwrapKey(record) {
  const credential=await navigator.credentials.get({publicKey:{
    challenge:random(32),allowCredentials:[{type:'public-key',id:record.credentialId}],
    userVerification:'required',extensions:{prf:{eval:{first:record.salt}}}
  }})
  const result=credential.getClientExtensionResults().prf?.results?.first
  if(!result)throw Error('PRF unavailable')
  return crypto.subtle.importKey('raw',result,'AES-GCM',false,['encrypt','decrypt'])
}
const params=r=>({name:'AES-GCM',iv:r.iv,additionalData:new TextEncoder().encode(JSON.stringify([r.host,r.id]))})
export async function sealPair(host,id,key) {
  const cred=await navigator.credentials.create({publicKey:{
    rp:{name:'SkiDesk Remote'},user:{id:random(32),name:'SkiDesk '+id.slice(0,6),displayName:'SkiDesk Remote'},
    challenge:random(32),pubKeyCredParams:[{type:'public-key',alg:-7}],
    authenticatorSelection:{residentKey:'required',userVerification:'required',authenticatorAttachment:'platform'},
    extensions:{prf:{}}
  }})
  if(!cred.getClientExtensionResults().prf?.enabled)throw Error('PRF unavailable')
  const record={host,id,credentialId:cred.rawId,salt:random(32),iv:random(12)}
  const aes=await unwrapKey(record)
  record.ciphertext=await crypto.subtle.encrypt(params(record),aes,key)
  return record
}
export async function openPair(record) {
  const aes=await unwrapKey(record)
  const raw=new Uint8Array(await crypto.subtle.decrypt(params(record),aes,record.ciphertext))
  try {
    return {host:record.host,id:record.id,
      proofKey:await crypto.subtle.importKey('raw',raw,{name:'HMAC',hash:'SHA-256'},false,['sign']),
      sessionKey:await crypto.subtle.importKey('raw',raw,'HKDF',false,['deriveBits'])}
  } finally { raw.fill(0) }
}

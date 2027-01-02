const utf8 = new TextEncoder()

function sizeBytes(n, bits) {
  const mask = (1 << bits) - 1
  return Uint8Array.of(n >>> (3 * bits) & mask, n >>> (2 * bits) & mask, n >>> bits & mask, n & mask)
}

function sizeOf(bytes, bits) {
  return bytes.reduce((value, byte) => value * (1 << bits) + byte, 0)
}

function textFrame(value, version) {
  const text = value.replace(/\0/g, '')
  if (version === 4) return new Blob([Uint8Array.of(3), utf8.encode(text)])
  const bytes = new Uint8Array(3 + 2 * text.length)
  bytes.set([1, 255, 254])
  const view = new DataView(bytes.buffer)
  for (let i = 0; i < text.length; i++) view.setUint16(3 + 2 * i, text.charCodeAt(i), true)
  return new Blob([bytes])
}

async function existingTag(file) {
  let offset = 0
  let tag
  while (offset < file.size) {
    const h = new Uint8Array(await file.slice(offset, offset + 10).arrayBuffer())
    if (String.fromCharCode(...h.slice(0, 3)) !== 'ID3') break
    if (h.length !== 10 || h[3] < 2 || h[3] > 4 || h.slice(6).some(n => n > 127)) throw Error('Invalid ID3 header')
    const start = offset + 10
    const end = start + sizeOf(h.slice(6), 7)
    offset = end + (h[3] === 4 && (h[5] & 16) ? 10 : 0)
    if (offset >= file.size) throw Error('Missing audio')
    if (!tag && h[3] >= 3 && !(h[5] & 192)) tag = {start, end, version:h[3]}
  }
  return {offset, tag}
}

export async function tagMp3(file, info, picture) {
  const {offset, tag} = await existingTag(file)
  const version = tag?.version || 3
  const bits = version === 4 ? 7 : 8
  const frames = []
  const replaced = new Set()
  function add(id, payload) {
    frames.push(id, sizeBytes(payload.size, bits), new Uint8Array(2), payload)
    replaced.add(id)
  }
  for (const [id, value] of [['TIT2', info.title], ['TPE1', info.artist], ['TALB', info.album]]) {
    if (value) add(id, textFrame(value, version))
  }
  if (picture?.size && ['image/jpeg', 'image/png'].includes(picture.type)) {
    add('APIC', new Blob([Uint8Array.of(0), picture.type, Uint8Array.of(0, 3, 0), picture]))
  }
  if (tag) {
    let pos = tag.start
    while (pos + 10 <= tag.end) {
      const header = new Uint8Array(await file.slice(pos, pos + 10).arrayBuffer())
      const id = String.fromCharCode(...header.slice(0, 4))
      const size = sizeOf(header.slice(4, 8), bits)
      if (!/^[A-Z0-9]{4}$/.test(id) || !size || pos + 10 + size > tag.end) break
      if (!replaced.has(id)) frames.push(file.slice(pos, pos + 10 + size))
      pos += 10 + size
    }
  }
  const body = new Blob(frames)
  if (body.size >= 2 ** 28) throw Error('ID3 tag too large')
  return new Blob(['ID3', Uint8Array.of(version, 0, 0), sizeBytes(body.size, 7), body, file.slice(offset)], {type:'audio/mpeg'})
}

import { lazyImages } from '/assets/js/images.js'

let queueStyle

function loadQueueStyle() {
  if (!queueStyle) queueStyle = new Promise((resolve, reject) => {
    const sheet = document.createElement('link')
    sheet.rel = 'stylesheet'
    sheet.href = '/assets/queue.css'
    sheet.onload = () => resolve()
    sheet.onerror = () => {
      sheet.remove()
      queueStyle = null
      reject(Error('Queue stylesheet unavailable'))
    }
    document.head.appendChild(sheet)
  })
  return queueStyle
}

function normalizeHash(hash) {
  if (!/^#[a-f0-9]{64}$/i.test(hash)) return hash
  const digits = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz'
  let value = BigInt('0x' + hash.slice(1, 33))
  let id = ''
  for (let i = 0; i < 22; i++) {
    id = digits[Number(value % 62n)] + id
    value /= 62n
  }
  return '#' + id
}

export async function legacyLink(signal) {
  const original = location.hash
  const hash = normalizeHash(original).slice(1)
  if (!/^[a-zA-Z0-9]{22}$/.test(hash) || document.querySelector('a[href="#' + hash + '"]')) return false
  const section = location.pathname.split('/')[1]
  try {
    const response = await fetch('/data/' + section + '.json', {signal})
    const rows = await response.json()
    const match = rows.find(row => row[4].some(track => track[0] === hash))
    if (match && !signal.aborted && location.hash === original && match[0] !== location.pathname.split('/')[2]) {
      location.replace('/' + section + '/' + match[0] + '/#' + hash)
      return true
    }
  } catch {
  }
  return false
}

function mediaUrl(folder, file) {
  return file.startsWith('https://') ? file : 'https://raw.githubusercontent.com/xmp3/' + folder + '/' + file
}

function trackFilename(title) {
  const clean = value => value.trim().replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')
  return clean(title).replace(/\.mp3$/i, '') + '.mp3'
}

async function captureCover(cover) {
  try {
    const url = cover.src
    if (!cover.naturalWidth) await cover.decode()
    if (url !== cover.src || !cover.naturalWidth || !cover.naturalHeight) return
    const canvas = document.createElement('canvas')
    const scale = Math.min(1, 800 / Math.max(cover.naturalWidth, cover.naturalHeight))
    canvas.width = Math.round(cover.naturalWidth * scale)
    canvas.height = Math.round(cover.naturalHeight * scale)
    canvas.getContext('2d').drawImage(cover, 0, 0, canvas.width, canvas.height)
    return await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', .9))
  } catch {
    return null
  }
}

async function saveTrack(url, filename, info, picture) {
  const response = await fetch(url)
  if (!response.ok || response.status === 206) throw Error('Incomplete download')
  const file = await response.blob()
  if (!file.size || file.type.startsWith('text/')) throw Error('Invalid audio')
  const link = document.createElement('a')
  const { tagMp3 } = await import('./tags.js')
  const tagged = await tagMp3(file, info, await picture)
  link.href = URL.createObjectURL(tagged)
  link.download = filename
  try {
    document.body.appendChild(link)
    link.click()
  } finally {
    link.remove()
    setTimeout(() => URL.revokeObjectURL(link.href), 30000)
  }
}

function formatTime(seconds) {
  const pad = n => String(Math.floor(n)).padStart(2, '0')
  return pad(seconds / 60) + ':' + pad(seconds % 60)
}

function parseLyrics(text) {
  const lines = []
  for (const line of text.split(/\r?\n/)) {
    const stamp = /\[(\d+):(\d+(?:\.\d+)?)\]/g
    const words = line.replace(stamp, '').trim()
    let match
    while ((match = stamp.exec(line))) {
      lines.push({ time: Number(match[1]) * 60 + Number(match[2]), words })
    }
  }
  return lines.sort((a, b) => a.time - b.time)
}

function updateMarquee(node) {
  const text = node.textContent
  node.classList.remove('marquee-scroll')
  node.classList.add('truncate')
  node.removeAttribute('data-text')
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const width = node.parentElement.clientWidth
  if (width && node.scrollWidth > width + 1) {
    node.dataset.text = text
    node.classList.remove('truncate')
    node.classList.add('marquee-scroll')
    node.style.setProperty('--marquee-duration', Math.max(node.scrollWidth / 56, 6) + 's')
  }
}

function imageColor(image) {
  try {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 1
    const ctx = canvas.getContext('2d')
    ctx.drawImage(image, 0, 0, 1, 1)
    const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data
    return 'rgb(' + [r, g, b] + ')'
  } catch {
    return ''
  }
}

function tintCover(image, wrapper) {
  image.style.display = 'block'
  const color = imageColor(image)
  if (color) wrapper.style.background = 'linear-gradient(180deg, ' + color + ', #111 50em)'
  return color
}

export function mountPlayer(signal, takeOver = () => {}, replaceRoute = url => history.replaceState(history.state, '', url), root, initialHash) {
  if (signal.aborted) return
  const byId = id => root ? root.querySelector('#' + id) : document.getElementById(id)
  let tracks = [...(root || document).querySelectorAll('.listitem[attr-file]:not(.hidden)')]
  const cover = byId('cover')
  const wrapper = byId('wrapper')
  const title = byId('title')
  const artist = byId('artist')
  const playPause = byId('play-pause')
  const repeat = byId('repeat')
  const repeatIcon = repeat.innerHTML
  const trackIcon = '<svg aria-hidden="true" class="large" viewBox="0 0 16 16"><path d="M0 4.75A3.75 3.75 0 0 1 3.75 1h.75v1.5h-.75A2.25 2.25 0 0 0 1.5 4.75v5A2.25 2.25 0 0 0 3.75 12H5v1.5H3.75A3.75 3.75 0 0 1 0 9.75zM12.25 2.5a2.25 2.25 0 0 1 2.25 2.25v5A2.25 2.25 0 0 1 12.25 12H9.81l1.018-1.018a.75.75 0 0 0-1.06-1.06L6.939 12.75l2.829 2.828a.75.75 0 1 0 1.06-1.06L9.811 13.5h2.439A3.75 3.75 0 0 0 16 9.75v-5A3.75 3.75 0 0 0 12.25 1h-.75v1.5z"/><path d="m8 1.85.77.694H6.095V1.488q1.046-.077 1.507-.385.474-.308.583-.913h1.32V8H8z"/><path d="M8.77 2.544 8 1.85v.693z"/></svg>'
  const mute = byId('volume')
  const volume = byId('volume-control')
  const seek = byId('seekbar')
  const current = byId('current-duration')
  const total = byId('total-duration')
  const download = byId('download')
  const status = byId('audio-status')
  const lyrics = byId('lyrics').querySelector('h6')
  if (!tracks.length) {
    title.textContent = 'No tracks available'
    artist.textContent = ''
    wrapper.querySelectorAll('button,input').forEach(control => { control.disabled = true })
    return
  }

  const audio = document.createElement('audio')
  audio.preload = 'none'
  audio.setAttribute('playsinline', '')
  let ownsPlayback = false
  const main = root || document.querySelector('main')
  let route = location.pathname + location.search
  let collectionArt = main.dataset.profile
  let pendingArtist
  let mode = 'off'
  let mini
  let queue
  let coverColor
  let compact = Boolean(root)
  const playIcon = playPause.innerHTML
  const pauseIcon = '<svg viewBox="0 0 16 16" class="size-5"><path d="M2 1h5v14H2zM9 1h5v14H9z"/></svg>'
  const soundIcon = mute.innerHTML
  const mutedIcon = '<svg viewBox="0 0 16 16" class="size-5"><path d="M8 1 3 5H1v6h2l5 4zM10 6l1-1 2 2 2-2 1 1-2 2 2 2-1 1-2-2-2 2-1-1 2-2z"/></svg>'
  const session = navigator.mediaSession
  const on = (node, type, callback) => node.addEventListener(type, callback, { signal })
  let index = -1
  let generation = 0
  let lyricRequest
  let lines = []
  let lineIndex = -1

  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)')
  let lyricView
  let lyricMotion

  function stopLyricMotion() {
    if (!lyricMotion) return
    lyricMotion.onfinish = null
    lyricMotion.cancel()
    lyricMotion = null
  }

  function changeLine(words) {
    stopLyricMotion()
    if (!lyrics.animate || reducedMotion.matches) {
      lyrics.textContent = words
      return
    }
    const visible = { opacity: 1, filter: 'blur(0px)', transform: 'translateY(0)' }
    const faded = { opacity: 0, filter: 'blur(2px)' }
    const easing = 'cubic-bezier(0.4,0,0.2,1)'
    function enter() {
      lyrics.textContent = words
      if (!words) return
      lyricMotion = lyrics.animate([
        { ...faded, transform: 'translateY(32px)' }, visible
      ], { duration: 300, easing })
    }
    if (!lyrics.textContent) return enter()
    lyricMotion = lyrics.animate([
      visible, { ...faded, transform: 'translateY(-32px)' }
    ], { duration: 180, easing, fill: 'forwards' })
    lyricMotion.onfinish = () => {
      stopLyricMotion()
      enter()
    }
  }

  function renderLyrics() {
    if (compact) return
    const previousLine = lineIndex
    const time = audio.currentTime
    while (lineIndex >= 0 && lines[lineIndex].time > time) lineIndex--
    while (lineIndex + 1 < lines.length && lines[lineIndex + 1].time <= time) lineIndex++
    const words = lineIndex < 0 ? '' : lines[lineIndex].words
    if (previousLine !== lineIndex) {
      changeLine(words)
      lyricView?.highlight(lineIndex)
    }
  }

  async function loadLyrics() {
    if (compact || lyricRequest) return
    const item = tracks[index]
    const path = item.getAttribute('attr-lyrics') || item.getAttribute('attr-file').replace(/\.mp3$/i, '.lrc')
    if (!/\.lrc(?:[?#]|$)/i.test(path)) return
    const request = lyricRequest = new AbortController()
    try {
      const response = await fetch(mediaUrl('lyrics', path), { signal: request.signal })
      if (!response.ok) return
      const text = await response.text()
      if (request.signal.aborted) return
      lines = parseLyrics(text)
      renderLyrics()
      if (!lines.some(line => line.words)) return
      if (!lyricView) {
        const { createLyrics } = await import('./lyrics.js')
        if (request.signal.aborted || signal.aborted) return
        lyricView = createLyrics({setupShare, wrapper, title, artist, seek, current, total, playPause, reducedMotion,
          jump(time) {
            if (seek.disabled) return
            audio.currentTime = time
            updatePosition()
          }
        })
      }
      lyricView.setLines(lines, lineIndex)
    } catch {
    }
  }

  function renderPlayback() {
    const playing = !audio.paused && !audio.error && !audio.ended
    playPause.innerHTML = playing ? pauseIcon : playIcon
    playPause.setAttribute('aria-label', playing ? 'Pause' : 'Play')
    if (mini) {
      mini.toggle.innerHTML = playPause.innerHTML
      mini.toggle.setAttribute('aria-label', playing ? 'Pause' : 'Play')
    }
    if (ownsPlayback) window.dispatchEvent(new Event('playbackchange'))
    queue?.sync()
    lyricView?.sync()
    if (ownsPlayback && session) session.playbackState = playing ? 'playing' : 'paused'
  }

  function failure() {
    status.textContent = 'Unable to play this track. Try again or select another track.'
    renderPlayback()
  }

  function cancelAdvance() {
    pendingArtist?.abort()
    pendingArtist = null
  }

  function prepare() {
    if (!ownsPlayback) {
      const previousBar = takeOver()
      ownsPlayback = true
      mini = createMini(previousBar)
      setCompact(compact)
      updateMini()
      paintArt()
      renderPlayback()
      document.body.appendChild(audio)
      bindMediaSession(true)
      publishTrack()
    }
  }

  async function play() {
    cancelAdvance()
    if (signal.aborted) return
    prepare()
    const token = generation
    status.textContent = ''
    if (!audio.hasAttribute('src')) audio.src = download.href
    else if (audio.error) audio.load()
    try {
      await audio.play()
    } catch (error) {
      if (token === generation && error.name !== 'AbortError') failure()
    }
  }

  function paintRange(control) {
    const percent = 100 * Number(control.value) / Number(control.max)
    control.style.setProperty('--fill', percent + '%')
  }

  function durationChanged() {
    const valid = Number.isFinite(audio.duration) && audio.duration > 0
    seek.disabled = !valid
    seek.max = valid ? audio.duration : 1
    paintRange(seek)
    total.textContent = valid ? formatTime(audio.duration) : '00:00'
    lyricView?.sync()
  }

  function updatePosition() {
    const time = audio.currentTime
    if (mini) {
      const ratio = audio.duration > 0 ? Math.min(1, time / audio.duration) : 0
      mini.progress.style.transform = 'scaleX(' + ratio + ')'
    }
    if (compact) return
    seek.value = time
    paintRange(seek)
    const elapsed = formatTime(time)
    if (current.textContent !== elapsed) {
      current.textContent = elapsed
      seek.setAttribute('aria-valuetext', elapsed)
    }
    renderLyrics()
    lyricView?.sync()
  }

  function marquee() {
    if (mini) updateMarquee(mini.name)
    if (compact) return
    updateMarquee(title)
    updateMarquee(artist)
    lyricView?.resize()
  }

  function fromHash(value = location.hash) {
    const hash = normalizeHash(value)
    const found = tracks.findIndex(item => item.hash === hash)
    if (found >= 0) return found
    const legacy = /^#\d+$/.test(hash) ? Number(hash.slice(1)) - 1 : -1
    return legacy >= 0 && legacy < tracks.length ? legacy : 0
  }

  function select(next, autoplay) {
    cancelAdvance()
    generation++
    audio.pause()
    stopLyricMotion()
    if (lyricRequest) lyricRequest.abort()
    lyricRequest = null
    lines = []
    lineIndex = -1
    lyricView?.setLines([], -1)
    lyrics.textContent = status.textContent = ''
    if (index >= 0) {
      tracks[index].setAttribute('attr-selected', 'false')
      tracks[index].removeAttribute('aria-current')
    }
    index = (next + tracks.length) % tracks.length
    const item = tracks[index]
    item.setAttribute('attr-selected', 'true')
    item.setAttribute('aria-current', 'true')
    title.textContent = item.getAttribute('attr-title')
    artist.textContent = item.getAttribute('attr-artist')
    if (mini) updateMini()
    if (!compact) syncPage()

    const image = mediaUrl('images', item.getAttribute('attr-cover'))
    if (cover.getAttribute('src') !== image) {
      applyColor('')
      wrapper.style.background = ''
      cover.style.display = 'none'
      paintArt()
      cover.src = image
    }
    const file = item.getAttribute('attr-file')
    download.href = mediaUrl('tracks', file)
    download.download = trackFilename(title.textContent)
    if (audio.hasAttribute('src')) {
      audio.removeAttribute('src')
      audio.load()
    }
    seek.disabled = true
    seek.max = 1
    seek.value = 0
    paintRange(seek)
    current.textContent = total.textContent = '00:00'
    seek.setAttribute('aria-valuetext', '00:00')
    renderPlayback()
    if (ownsPlayback) publishTrack()
    if (autoplay) play()
  }

  function publishTrack() {
    if (session && window.MediaMetadata) {
      session.metadata = new MediaMetadata({
        title: title.textContent, artist: artist.textContent, artwork: [{ src: cover.src }]
      })
    }
  }

  function setupShare(button) {
    button.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24" style="fill:none;stroke:currentColor;stroke-width:2"><circle cx="6" cy="12" r="3"/><circle cx="18" cy="5" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 10.5 6.8-4m-6.8 7 6.8 4"/></svg>'
    let timer
    on(button, 'click', async () => {
      const url = new URL((tracks[index].getAttribute('data-origin') || route.split('?')[0]) + tracks[index].hash, location.origin).href
      const data = {title: artist.textContent + ' - ' + title.textContent, url}
      try {
        if (navigator.share && (!navigator.canShare || navigator.canShare(data))) {
          await navigator.share(data)
          return
        }
      } catch (error) {
        if (error.name === 'AbortError' || signal.aborted) return
      }
      try {
        await navigator.clipboard.writeText(url)
        clearTimeout(timer)
        button.dataset.notice = 'Link copied'
        timer = setTimeout(() => { delete button.dataset.notice }, 1800)
      } catch {
        window.prompt('Copy track link', url)
      }
    })
  }

  setupShare(byId('share'))

  function syncPage() {
    if (location.pathname + location.search !== route) return
    if (location.hash !== tracks[index].hash) history.replaceState(history.state, '', tracks[index].hash)
    document.title = title.textContent + ' | ' + artist.textContent
    marquee()
  }

  function createMini(previousBar) {
    const bar = previousBar || document.createElement('aside')
    bar.id = 'mini-player'
    bar.className = 'column'
    bar.setAttribute('aria-label', 'Now playing')
    if (!previousBar) bar.innerHTML = '<div class="mini-row"><a class="mini-open"><canvas class="mini-art" width="132" height="132" aria-hidden="true"></canvas><span class="mini-copy"><span class="mini-title"><strong class="truncate"></strong></span><span class="secondary truncate"></span></span></a><button class="btn mini-toggle"></button><button class="btn mini-next" aria-label="Next track"></button></div><span class="mini-rail"><span class="mini-progress"></span></span>'
    const find = selector => bar.querySelector(selector)
    const toggle = find('.mini-toggle')
    const skip = find('.mini-next')
    skip.innerHTML = nextButton.innerHTML
    on(toggle, 'click', () => audio.paused || audio.error ? play() : audio.pause())
    on(skip, 'click', next)
    const open = find('a')
    on(open, 'click', event => {
      if (compact || event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
      event.preventDefault()
      main.scrollTop = 0
    })
    if (!previousBar) document.body.appendChild(bar)
    return {bar, toggle, open, art: find('.mini-art'), name: find('strong'),
      subtitle: find('.secondary'), progress: find('.mini-progress')}
  }

  function paintArt() {
    if (!mini) return
    const art = mini.art
    art.width = 132
    if (!cover.naturalWidth || cover.style.display === 'none') return
    const side = Math.min(cover.naturalWidth, cover.naturalHeight)
    art.getContext('2d')?.drawImage(cover, (cover.naturalWidth - side) / 2,
      (cover.naturalHeight - side) / 2, side, side, 0, 0, art.width, art.height)
  }

  function applyColor(color) {
    coverColor = color || ''
    wrapper.style.setProperty('--lyrics-color', coverColor)
    if (mini) mini.bar.style.backgroundColor = coverColor
  }

  function updateMini() {
    mini.bar.style.backgroundColor = coverColor
    mini.open.href = route + tracks[index].hash
    mini.name.textContent = title.textContent
    mini.subtitle.textContent = artist.textContent
    updateMarquee(mini.name)
    mini.progress.style.transform = 'scaleX(0)'
  }

  function setCompact(value) {
    compact = value
    mini.bar.hidden = !compact
    if (compact) document.body.dataset.hasMini = 'true'
    else delete document.body.dataset.hasMini
  }

  function minimize() {
    queue?.close()
    if (!mini) return false
    setCompact(true)
    updateMarquee(mini.name)
    lyricView?.close()
    stopLyricMotion()
    updatePosition()
    return true
  }

  function expand() {
    setCompact(false)
    main.scrollTop = 0
    const target = location.hash ? fromHash() : index
    if (target !== index) select(target, false)
    else syncPage()
    lineIndex = -1
    lyrics.textContent = ''
    durationChanged()
    updatePosition()
    if (audio.hasAttribute('src')) loadLyrics()
  }

  function toggleMute() {
    audio.muted = !audio.muted
    mute.innerHTML = audio.muted ? mutedIcon : soundIcon
    mute.setAttribute('aria-pressed', String(audio.muted))
  }

  function setMode(value) {
    mode = value
    audio.loop = mode === 'track' && !queue?.waitingForEnd()
    if (repeat.dataset.repeat !== mode) repeat.innerHTML = mode === 'track' ? trackIcon : repeatIcon
    repeat.dataset.repeat = mode
    const label = {off: 'Repeat off', track: 'Repeat track', artist: 'Repeat'}[mode]
    repeat.title = label
    repeat.setAttribute('aria-label', label)
    queue?.sync()
  }

  async function advanceArtist() {
    const url = main.dataset.nextArtist
    if (!url || url === route.split('?')[0]) return select(0, true)
    if (pendingArtist) return
    const request = pendingArtist = new AbortController()
    try {
      const response = await fetch(url, {signal: request.signal, mode: 'same-origin'})
      if (!response.ok || response.redirected) throw Error('Collection unavailable')
      const html = await response.text()
      if (request.signal.aborted || signal.aborted) return
      const template = document.createElement('template')
      template.innerHTML = html
      const page = template.content.querySelector('main[data-next-artist]')
      const name = page?.querySelector('#collection-name')
      const rows = [...(page?.querySelectorAll('nav .listitem[attr-file]') || [])]
      if (!name || !rows.length) throw Error('Invalid collection')
      if (!compact && location.pathname + location.search === route) {
        replaceRoute(url + rows[0].getAttribute('href'))
      }
      route = url
      collectionArt = page.dataset.profile
      main.dataset.nextArtist = page.dataset.nextArtist
      main.querySelector('#collection-name').textContent = name.textContent
      images.reset()
      main.querySelector('nav').replaceChildren(...rows)
      tracks = rows
      index = -1
      main.scrollTop = 0
      select(0, true)
    } catch (error) {
      if (!request.signal.aborted && !signal.aborted) {
        status.textContent = 'Unable to load the next collection. Press Next to retry.'
        renderPlayback()
      }
    } finally {
      if (pendingArtist === request) pendingArtist = null
    }
  }

  function step(delta, autoplay) {
    const target = queue ? queue.step(delta) : index + delta
    if (target === tracks.length && autoplay && mode === 'off') return advanceArtist()
    select(target === tracks.length && queue ? queue.first() : target, autoplay)
  }

  const next = () => step(1, true)
  const queueButton = byId('queue')
  queueButton.innerHTML = '<svg aria-hidden="true" viewBox="0 0 16 16"><path d="M15 15H1v-1.5h14zm0-4.5H1V9h14zm-14-7A2.5 2.5 0 0 1 3.5 1h9a2.5 2.5 0 0 1 0 5h-9A2.5 2.5 0 0 1 1 3.5m2.5-1a1 1 0 0 0 0 2h9a1 1 0 1 0 0-2z"/></svg>'
  const queueError = 'Unable to open the queue. Try again.'
  on(queueButton, 'click', async () => {
    if (queueButton.disabled) return
    queueButton.disabled = true
    try {
      if (!queue) {
        const [{ createQueue }] = await Promise.all([import('./queue.js'), loadQueueStyle()])
        if (signal.aborted || compact || !main.isConnected) return
        queue = createQueue({wrapper, images, playPause, repeat, audio, signal,
          state: () => ({tracks, index, mode})})
      }
      if (status.textContent === queueError) status.textContent = ''
      queue.open()
    } catch {
      status.textContent = queueError
    } finally {
      queueButton.disabled = false
    }
  })

  function ended() {
    if (queue?.finishTrack()) return
    if (mode === 'track') {
      audio.currentTime = 0
      play()
    } else next()
  }
  const previous = () => step(-1, true)
  on(download, 'click', async event => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
    event.preventDefault()
    if (download.hasAttribute('aria-busy')) return
    const token = generation
    download.setAttribute('aria-busy', 'true')
    const failureMessage = 'Download failed. Please try again.'
    if (status.textContent === failureMessage) status.textContent = ''
    try {
      const info = {
        title: title.textContent.replace(/\.mp3$/i, '').trim(),
        artist: artist.textContent,
        album: tracks[index].getAttribute('attr-album') || ''
      }
      await saveTrack(download.href, download.download, info, captureCover(cover))
    } catch {
      if (token === generation) status.textContent = failureMessage
    } finally {
      download.removeAttribute('aria-busy')
    }
  })
  on(cover, 'load', () => {
    applyColor(tintCover(cover, wrapper))
    paintArt()
  })
  on(cover, 'error', () => { cover.style.display = 'none'; applyColor('') })
  on(playPause, 'click', () => audio.paused || audio.error ? play() : audio.pause())
  on(repeat, 'click', () => {
    const advancing = Boolean(pendingArtist)
    cancelAdvance()
    setMode({off:'artist', artist:'track', track:'off'}[mode])
    if (advancing && audio.ended) ended()
  })
  on(mute, 'click', toggleMute)
  on(volume, 'input', () => {
    audio.volume = volume.valueAsNumber / 100
    paintRange(volume)
    if (audio.muted && audio.volume) toggleMute()
  })
  on(seek, 'input', () => {
    if (!seek.disabled) audio.currentTime = seek.valueAsNumber
    paintRange(seek)
  })
  const nextButton = byId('next')
  on(nextButton, 'click', () => step(1, ownsPlayback))
  on(byId('previous'), 'click', () => step(-1, ownsPlayback))
  on(audio, 'loadedmetadata', durationChanged)
  on(audio, 'durationchange', durationChanged)
  on(audio, 'timeupdate', updatePosition)
  on(audio, 'play', renderPlayback)
  on(audio, 'playing', () => {
    loadLyrics()
    if (ownsPlayback && collectionArt !== undefined) {
      window.dispatchEvent(new CustomEvent('listened', {detail:{
        route, name:main.querySelector('#collection-name').textContent, art:collectionArt
      }}))
    }
  })
  on(audio, 'pause', renderPlayback)
  on(audio, 'ended', ended)
  on(audio, 'error', failure)
  on(window, 'resize', marquee)
  on(window, 'hashchange', () => {
    if (!root && !compact && location.pathname + location.search === route && fromHash() !== index) select(fromHash(), false)
  })
  on(wrapper, 'click', event => {
    if (event.defaultPrevented || event.button || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return
    const clicked = tracks.indexOf(event.target.closest('.listitem'))
    if (clicked < 0) return
    event.preventDefault()
    if (clicked === index) playPause.click()
    else select(clicked, true)
  })

  const handlers = {
    play, pause: () => audio.pause(), nexttrack: next, previoustrack: previous,
    seekto: event => {
      if (!seek.disabled && Number.isFinite(event.seekTime)) audio.currentTime = event.seekTime
    }
  }
  function bindMediaSession(enabled) {
    if (!session) return
    for (const action of Object.keys(handlers)) {
      try {
        session.setActionHandler(action, enabled ? handlers[action] : null)
      } catch {
      }
    }
  }
  signal.addEventListener('abort', () => {
    cancelAdvance()
    generation++
    stopLyricMotion()
    if (lyricRequest) lyricRequest.abort()
    lyricView?.close()
    if (!ownsPlayback) return
    bindMediaSession(false)
    if (session) {
      session.metadata = null
      session.playbackState = 'none'
    }
    audio.pause()
    audio.removeAttribute('src')
    audio.load()
    audio.remove()
    if (mini) {
      mini.bar.remove()
      delete document.body.dataset.hasMini
    }
  }, { once: true })
  setMode(mode)
  const images = lazyImages(signal, null)
  if (root) {
    root.removeAttribute('data-profile')
    const close = document.createElement('button')
    close.className = 'btn collapse-player'
    close.setAttribute('aria-label', 'Minimize player')
    close.innerHTML = '<svg viewBox="0 0 24 24"><path d="m3 7 9 9 9-9 1.5 1.5L12 19 1.5 8.5z"/></svg>'
    on(close, 'click', () => history.back())
    wrapper.querySelector('.column').prepend(close)
  }
  select(fromHash(initialHash), false)
  return {
    main, minimize, expand, prepare,
    get route() { return route },
    get revision() { return main.dataset.revision },
    get started() { return audio.hasAttribute('src') },
    get playing() { return !audio.paused && !audio.error && !audio.ended },
    get hash() { return tracks[index].hash },
    choose(hash) {
      const target = fromHash(hash)
      if (target !== index) select(target, true)
      else if (audio.paused || audio.error) play()
      else audio.pause()
    },
    releaseBar() {
      const bar = mini?.bar
      mini = null
      return bar
    },
    cachedPage(url, open) {
      if (root && !open) return null
      if (url.pathname + url.search !== route || (url.hash && normalizeHash(url.hash) !== tracks[index].hash)) return null
      return {page: 'player', title: title.textContent, children: [main]}
    }
  }
}

function artistHeader(profile, url, signal) {
  const hero = profile.querySelector('.artist-hero')
  const photo = hero.querySelector('img')
  const name = profile.querySelector('h1')
  const bar = profile.querySelector('header')
  const small = bar.querySelector('span')
  small.textContent = name.textContent
  const motion = matchMedia('(prefers-reduced-motion: reduce)')
  let distance, previous

  function render() {
    const offset = Math.min(distance, Math.max(0, profile.scrollTop))
    if (offset === previous) return
    previous = offset
    const progress = offset / distance
    photo.style.transform = motion.matches ? '' : 'translateY(' + offset * .9 + 'px)'
    photo.style.opacity = 1 - progress
    name.style.opacity = Math.min(1, (1 - progress) * 4)
    bar.style.setProperty('--shade', Math.min(1, progress * 1.15))
    small.style.opacity = Math.max(0, (progress - .8) * 5)
  }

  function measure() {
    distance = Math.max(1, hero.offsetHeight - bar.offsetHeight)
    previous = null
    render()
  }

  profile.addEventListener('scroll', render, {passive:true, signal})
  if (window.ResizeObserver) {
    const observer = new ResizeObserver(measure)
    observer.observe(hero)
    observer.observe(bar)
    signal.addEventListener('abort', () => observer.disconnect(), {once:true})
  } else window.addEventListener('resize', measure, {signal})
  measure()
  if (!url) return
  photo.addEventListener('load', () => {
    const color = imageColor(photo)
    if (color) profile.style.setProperty('--portrait', color)
    photo.hidden = false
  }, {signal, once:true})
  photo.src = url
}

function popularTracks(source, list, rows, linked, signal) {
  if (rows.length <= 5) return
  const extra = document.createElement('div')
  extra.id = 'popular-extra'
  for (const row of rows.slice(5)) extra.appendChild(row)
  list.appendChild(extra)
  const button = document.createElement('button')
  button.type = 'button'
  button.className = 'popular-toggle'
  button.setAttribute('aria-controls', extra.id)
  list.after(button)

  function setExpanded(value) {
    extra.inert = !value
    source.dataset.expanded = String(value)
    button.setAttribute('aria-expanded', String(value))
    button.textContent = value ? 'Show less' : 'Show more'
  }

  setExpanded(rows.indexOf(linked) >= 5 || source.dataset.expanded === 'true')
  button.addEventListener('click', async () => {
    if (button.disabled) return
    const expand = extra.inert
    if (!extra.animate || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setExpanded(expand)
      return
    }
    button.disabled = true
    const fade = (from, to, duration, delay = 0) => {
      const frames = [{opacity:from}, {opacity:to}]
      const options = {duration, delay, fill:'backwards'}
      button.animate(frames, options)
      return extra.animate(frames, options)
    }
    try {
      await fade(1, 0, 150).finished
      if (signal.aborted) return
      const height = extra.offsetHeight
      setExpanded(expand)
      extra.animate([{height:height + 'px'}, {height:extra.offsetHeight + 'px'}],
        {duration:240, easing:'cubic-bezier(.4,0,.2,1)'})
      await fade(0, 1, 180, 200).finished
    } finally {
      button.disabled = false
    }
  }, {signal})
}

export function mountProfile(source, signal, current, create) {
  const route = location.pathname + location.search
  const profile = document.createElement('main')
  profile.className = 'profile'
  profile.tabIndex = -1
  profile.innerHTML = '<div class="column"><header><a class="btn" aria-label="Back"><svg viewBox="0 0 24 24"><path d="M11 2 1 12l10 10 1.5-1.5L5 13h18v-2H5l7.5-7.5z"/></svg></a><span class="truncate" aria-hidden="true"></span></header><div class="artist-hero"><img hidden alt="" crossorigin="anonymous" decoding="async"><h1></h1></div><h2>Popular</h2></div>'
  profile.querySelector('h1').textContent = source.querySelector('#collection-name').textContent
  const back = profile.querySelector('a')
  if (source.dataset.revision) back.href = '/library/'
  else back.href = new URL('../', location.href)
  if (history.state?.internal) back.addEventListener('click', event => {
    if (event.button || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return
    event.preventDefault()
    history.back()
  }, {signal})
  const list = source.querySelector('nav').cloneNode(true)
  list.hidden = false
  list.setAttribute('aria-label', 'Popular')
  const rows = [...list.children]
  rows.forEach((row, i) => {
    const number = document.createElement('span')
    number.className = 'rank'
    number.textContent = i + 1
    row.prepend(number)
  })
  profile.querySelector('.column').appendChild(list)
  const target = normalizeHash(location.hash)
  const linked = rows.find(row => row.hash === target)
  popularTracks(source, list, rows, linked, signal)
  source.replaceWith(profile)
  artistHeader(profile, source.dataset.profile, signal)
  lazyImages(signal, list)

  let selected
  function sync() {
    const player = current()
    const row = player?.route === route ? rows.find(item => item.hash === player.hash) : null
    if (selected && selected !== row) {
      selected.removeAttribute('aria-current')
      selected.setAttribute('attr-selected', 'false')
    }
    selected = row
    if (row) {
      row.setAttribute('aria-current', 'true')
      row.setAttribute('attr-selected', String(player.playing))
    }
  }

  window.addEventListener('playbackchange', sync, {signal})
  list.addEventListener('click', event => {
    const row = event.target.closest('.listitem')
    if (!row || event.button || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return
    event.preventDefault()
    const live = current()
    const player = live?.route === route && live.revision === source.dataset.revision ? live : create(source.cloneNode(true), row.hash)
    player.choose(row.hash)
  }, {signal})

  if (rows.length && !current()?.started && (current()?.route !== route || location.hash && current().hash !== normalizeHash(location.hash))) {
    create(source.cloneNode(true), location.hash).prepare()
  }
  sync()
  if (linked) linked.scrollIntoView({block:'nearest'})
  return profile
}

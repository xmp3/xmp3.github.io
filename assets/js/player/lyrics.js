export function createLyrics({setupShare, wrapper, title, artist, seek, current, total, playPause, reducedMotion, jump}) {
  let css = document.getElementById('lyrics-style')
  if (!css) {
    css = document.createElement('link')
    css.id = 'lyrics-style'
    css.rel = 'stylesheet'
    css.href = '/assets/lyrics.css'
    document.head.appendChild(css)
  }

  const card = document.createElement('div')
  card.className = 'lyric-card'
  const share = '<button type="button" class="btn size-10 share-track" aria-label="Share track"></button>'
  card.innerHTML = '<button type="button" class="lyric-open" aria-haspopup="dialog" aria-label="Open full-screen lyrics"><span>Lyrics</span><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M14 4h6v6M4 14v6h6M20 4l-6 6M4 20l6-6"/></svg><span class="lyric-preview"></span></button>' + share
  const open = card.querySelector('.lyric-open')
  const preview = open.lastElementChild
  setupShare(card.querySelector('.share-track'))
  const dialog = document.createElement('dialog')
  dialog.className = 'lyric-screen'
  dialog.setAttribute('aria-label', 'Synced lyrics')
  dialog.innerHTML = '<div class="lyric-heading column"><button type="button" aria-label="Close lyrics" autofocus><svg aria-hidden="true" viewBox="0 0 24 24"><path d="m4 8 8 8 8-8"/></svg></button><div class="min-w-0 text-sm"><strong class="truncate"></strong><span class="truncate"></span></div></div><div class="lyric-lines column"></div><div class="lyric-controls column"><input class="w-full" type="range" min="0" step="0.1" aria-label="Playback position"><div class="flex justify-between text-xs"><span></span><span></span></div><button type="button" class="btn size-14 rounded-full bg-white"></button>' + share + '</div>'
  setupShare(dialog.querySelector('.share-track'))
  const list = dialog.querySelector('.lyric-lines')
  const slider = dialog.querySelector('input')
  const toggle = dialog.querySelector('.lyric-controls button')
  const [elapsed, duration] = dialog.querySelectorAll('.lyric-controls span')
  const heading = dialog.querySelector('strong')
  const subtitle = dialog.querySelector('.lyric-heading span')
  card.hidden = true
  wrapper.querySelector('nav').before(card, dialog)
  let lines = []
  let active = -1
  let resumeTimer
  let previousIcon

  let start = 0

  function scrollToRow(box, row, instant) {
    const top = row ? row.offsetTop - (box.clientHeight - row.offsetHeight) / 2 : 0
    box.scrollTo({top: Math.max(0, top), behavior: instant || reducedMotion.matches ? 'auto' : 'smooth'})
  }

  function centerPreview() {
    if (!card.hidden) scrollToRow(preview, preview.children[Math.max(active, 0) - start], true)
  }

  function resize() {
    centerPreview()
    center(true)
  }

  if (!css.sheet) css.addEventListener('load', resize, {once:true})

  function center(instant = false) {
    if (!dialog.open || resumeTimer) return
    scrollToRow(list, list.children[Math.max(active, 0)], instant)
  }

  function followAfterScroll() {
    clearTimeout(resumeTimer)
    resumeTimer = setTimeout(() => {
      resumeTimer = null
      center()
    }, 3500)
  }

  function sync() {
    if (!dialog.open) return
    slider.disabled = seek.disabled
    slider.max = seek.max
    slider.value = seek.value
    slider.style.setProperty('--fill', seek.style.getPropertyValue('--fill'))
    elapsed.textContent = current.textContent
    duration.textContent = total.textContent
    slider.setAttribute('aria-valuetext', current.textContent)
    const label = playPause.getAttribute('aria-label')
    if (previousIcon !== label) {
      previousIcon = label
      toggle.innerHTML = playPause.innerHTML
      toggle.setAttribute('aria-label', label === 'Pause' ? 'Pause' : 'Play')
    }
  }

  function lineNode(index, full) {
    const node = document.createElement(full ? 'button' : 'span')
    node.textContent = lines[index].words || '♪'
    if (full) {
      node.type = 'button'
      node.dataset.index = index
    }
    if (index === active) node.setAttribute('aria-current', 'true')
    return node
  }

  function highlight(index) {
    if (card.hidden) return
    const prev = active
    list.children[prev]?.removeAttribute('aria-current')
    active = index
    list.children[active]?.setAttribute('aria-current', 'true')
    const first = Math.max(0, active - 5)
    const rows = preview.children
    const end = Math.min(lines.length, first + 11)
    if (start >= end || first >= start + rows.length) {
      preview.replaceChildren()
      start = first
    }
    while (start < first) {
      rows[0].remove()
      start++
    }
    while (start + rows.length > end) preview.lastElementChild.remove()
    while (start > first) preview.prepend(lineNode(--start, false))
    while (start + rows.length < end) preview.appendChild(lineNode(start + rows.length, false))
    const old = rows[prev - first]
    const animate = old && active >= 0 && Math.abs(prev - active) === 1 && !reducedMotion.matches && !dialog.open
    if (animate) scrollToRow(preview, old, true)
    old?.removeAttribute('aria-current')
    rows[active - first]?.setAttribute('aria-current', 'true')
    scrollToRow(preview, rows[Math.max(active, 0) - first], !animate)
    center()
  }

  function close() {
    clearTimeout(resumeTimer)
    resumeTimer = null
    if (dialog.open) dialog.close()
  }

  function setLines(data, index) {
    close()
    list.replaceChildren()
    lines = data
    card.hidden = !lines.some(line => line.words)
    preview.replaceChildren()
    active = -1
    if (!card.hidden) highlight(index)
  }

  open.onclick = () => {
    heading.textContent = title.textContent
    subtitle.textContent = artist.textContent
    if (!list.childElementCount) {
      list.replaceChildren(...lines.map((line, i) => {
        if (line.words) return lineNode(i, true)
        const gap = document.createElement('span')
        gap.className = 'lyric-gap'
        gap.textContent = '♪'
        return gap
      }))
    }
    dialog.showModal()
    sync()
    center(true)
  }
  dialog.querySelector('.lyric-heading button').onclick = close
  dialog.oncancel = () => { clearTimeout(resumeTimer); resumeTimer = null }
  toggle.onclick = () => playPause.click()
  slider.oninput = () => {
    clearTimeout(resumeTimer)
    resumeTimer = null
    jump(slider.valueAsNumber)
  }
  list.onclick = event => {
    const row = event.target.closest('button')
    if (!row || seek.disabled) return
    clearTimeout(resumeTimer)
    resumeTimer = null
    jump(lines[Number(row.dataset.index)].time)
    center(true)
  }
  list.addEventListener('wheel', followAfterScroll, {passive:true})
  list.addEventListener('touchmove', followAfterScroll, {passive:true})
  return {setLines, highlight, sync, close, resize}
}

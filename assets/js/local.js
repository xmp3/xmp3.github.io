import {lazyImages} from './images.js'

const check = 'M11.748 6.03a.75.75 0 0 0-1.06-1.06l-4.47 4.47-1.405-1.406a.75.75 0 1 0-1.061 1.06l2.466 2.467 5.53-5.53z"></path></svg>'
const checkedIcon = '<svg aria-hidden="true" viewBox="0 0 16 16"><path d="M0 8a8 8 0 1 1 16 0A8 8 0 0 1 0 8' + check
const selectedIcon = '<svg aria-hidden="true" viewBox="0 0 16 16"><path fill-rule="evenodd" d="M2 0h12q2 0 2 2v12q0 2-2 2H2q-2 0-2-2V2q0-2 2-2z' + check
const key = 'xmp3.playlists'
const recent = 'xmp3.recent'
const personal = id => '/playlist/?id=' + encodeURIComponent(id)
const art = path => !path || path.startsWith('https://') ? path : 'https://raw.githubusercontent.com/xmp3/images/' + path
const id = () => new URLSearchParams(location.search).get('id')
const selected = () => read(key).find(item => item.id === id())
const identity = route => route.startsWith('/playlist/?') ? route : route.split('/')[2]

function read(name) {
  try {
    const value = JSON.parse(localStorage.getItem(name))
    if (Array.isArray(value)) return value
  } catch {}
  return []
}

function save(name, value) {
  try {
    localStorage.setItem(name, JSON.stringify(value))
    return true
  } catch {
    if (name === key) window.alert('Unable to save. Check your browser storage.')
    return false
  }
}

export function record(item) {
  if (item.route.startsWith('/playlist/?') && !read(key).some(p => personal(p.id) === item.route)) return
  const previous = read(recent)
  if (previous[0]?.route === item.route && previous[0].art === item.art && previous[0].name === item.name) return
  const rows = previous.filter(row => identity(row.route) !== identity(item.route))
  if (save(recent, [item, ...rows.slice(0,7)])) window.dispatchEvent(new Event('recentchange'))
}

function element(tag, text, cls) {
  const node = document.createElement(tag)
  if (text) node.textContent = text
  if (cls) node.className = cls
  return node
}

function picture(url) {
  const box = element('span','♪','tile-art')
  if (url) {
    const img = element('img', '', 'fallback-image-img')
    img.alt = ''
    img.dataset.src = url
    box.append(img)
  }
  return box
}

export function shelf(page, signal) {
  const home = page === 'home'
  const list = document.querySelector(home ? '#recent' : '#saved')
  const catalogPlaylists = new Set(list.dataset.playlists?.split(' '))
  if (home) lazyImages(signal, document.querySelector('#sections'))
  const images = lazyImages(signal, null)
  function draw() {
    images.reset()
    list.replaceChildren()
    const history = home ? read(recent).slice(0,8) : []
    const playlists = home && !history.some(row => row.route.startsWith('/playlist/?')) ? [] : read(key).map(p => ({route:personal(p.id), name:p.name, art:art(p.tracks[0]?.[3])}))
    const items = home ? history.map(row => row.route.startsWith('/playlist/?') ? playlists.find(p => p.route === row.route) : row).filter(Boolean) : playlists
    for (const item of items) {
      if (!/^\/(?!\/)[\w/?=-]+$/.test(item.route)) continue
      const link = element('a')
      link.href = item.route
      if (home && !item.route.startsWith('/playlist/?') && !catalogPlaylists.has(identity(item.route))) link.className = 'recent-artist'
      link.append(picture(item.art), element('strong', item.name))
      list.append(link)
    }
    if (!home && !list.childElementCount) list.append(element('p', 'Use Create to make your first playlist.'))
    images.observe(list)
  }
  draw()
  window.addEventListener('storage', draw, {signal})
  if (home) window.addEventListener('recentchange', draw, {signal})
}

function modal(cls, html) {
  const dialog = element('dialog','',cls + ' local-modal column')
  dialog.innerHTML = html
  document.body.append(dialog)
  dialog.onclose = () => dialog.remove()
  dialog.onclick = event => {
    if (event.target !== dialog) return
    const r = dialog.getBoundingClientRect()
    if (event.clientY < r.top || event.clientX < r.left || event.clientX > r.right || event.clientY > r.bottom) dialog.close()
  }
  const label = dialog.querySelector('label, strong')
  if (label) dialog.setAttribute('aria-label', label.textContent)
  dialog.showModal()
  return dialog
}

function nameForm(initial, submit, signal) {
  const editing = Boolean(signal)
  const title = editing ? 'Name and details' : 'Give your playlist a name'
  const action = editing ? 'Save' : 'Create'
  const box = modal('name-playlist', '<form><label for="playlist-name">' + title + '</label><input id="playlist-name" aria-label="Playlist name" autofocus required maxlength="80" autocomplete="off"><button type="button">Cancel</button><button class="solid">' + action + '</button></form>')
  const input = box.querySelector('input')
  const saveButton = box.querySelector('.solid')
  const close = () => box.close()
  input.value = initial
  input.focus()
  input.select()
  input.oninput = () => {
    const name = input.value.trim()
    saveButton.disabled = !name || (editing && name === initial)
  }
  input.oninput()
  box.querySelector('button').onclick = close
  signal?.addEventListener('abort', close, {once:true})
  box.addEventListener('close', () => signal?.removeEventListener('abort', close), {once:true})
  box.querySelector('form').onsubmit = event => {
    event.preventDefault()
    input.oninput()
    if (!signal?.aborted && !saveButton.disabled) submit(input.value.trim(), box)
  }
}

export function createPlaylist() {
  if (document.querySelector('dialog[open]')) return
  const menu = modal('create-menu', '<button class="choice"><span>♫</span><strong>Playlist<small>Build a playlist with songs you like</small></strong></button><button class="dismiss" aria-label="Close">×</button>')
  menu.querySelector('.dismiss').onclick = () => menu.close()
  menu.querySelector('.choice').onclick = () => {
    menu.close()
    const existing = read(key)
    let n = existing.length + 1
    while (existing.some(p => p.name === 'My playlist #' + n)) n++
    nameForm('My playlist #' + n, (name, box) => {
      const entry = {id:Array.from(crypto.getRandomValues(new Uint32Array(3)), v => v.toString(36)).join(''), name, tracks:[], revision:1}
      if (!save(key,[entry,...read(key)])) return
      const link = element('a')
      link.href = personal(entry.id)
      box.append(link)
      box.close()
      link.click()
    })
  }
}

export function populate() {
  const p = selected()
  const main = document.querySelector('main')
  if (!p) {
    main.innerHTML = '<div class="shelf"><h1>Playlist unavailable</h1><a href="/library/">Your Library</a></div>'
    return false
  }
  document.title = p.name + ' | xmp3'
  main.dataset.profile = art(p.tracks[0]?.[3]) || ''
  main.dataset.revision = p.revision
  main.querySelector('#collection-name').textContent = p.name
  const template = document.querySelector('#local-row').content.firstElementChild
  const list = main.querySelector('nav')
  for (const [uid,title,artist,cover,file,album,origin] of p.tracks) {
    const row = template.cloneNode(true)
    row.href = '#' + uid
    row.dataset.origin = origin
    for (const [field,value] of Object.entries({title,artist,cover,file,album})) row.setAttribute('attr-' + field,value)
    row.querySelector('img').dataset.src = art(cover)
    row.querySelector('.primary').textContent = title
    row.querySelector('.secondary').textContent = artist
    list.append(row)
  }
  return true
}

function playlistOptions(signal, onDelete, onRename) {
  const entry = selected()
  if (!entry) return
  const panel = modal('playlist-options', '<div></div><button class="edit"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M3 6h18M3 12h18M3 18h18"/></svg>Edit playlist</button><button class="rename"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="m3 21 1-5L17 3a2.83 2.83 0 0 1 4 4L8 20zM15 5l4 4"/></svg>Name and details</button><button class="delete"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M3 6h18M9 6V3h6v3M5 6l1.5 15h11L19 6M10 10v7m4-7v7"/></svg>Delete playlist</button>')
  panel.setAttribute('aria-label', 'Playlist options')
  panel.querySelector('div').append(picture(art(entry.tracks[0]?.[3])), element('strong',entry.name,'truncate'))
  const lifetime = new AbortController()
  lazyImages(lifetime.signal, panel)
  const dismiss = () => panel.close()
  signal.addEventListener('abort', dismiss, {once:true})
  panel.onclose = () => {
    lifetime.abort()
    signal.removeEventListener('abort', dismiss)
    panel.remove()
  }
  panel.querySelector('.edit').onclick = async () => {
    let editor
    try {
      editor = await import('./editor.js')
    } catch {
      window.alert('Unable to open the editor. Please try again.')
      return
    }
    if (!panel.open || signal.aborted) return
    panel.close()
    editor.editPlaylist(entry, signal, {modal, element, picture, art, lazyImages, selectedIcon}, tracks => {
      const all = read(key)
      const current = all.find(p => p.id === entry.id)
      if (!current || current.revision !== entry.revision) {
        window.alert('This playlist has changed. Reopen it to see the latest version.')
        return false
      }
      current.tracks = tracks
      current.revision++
      if (!save(key, all)) return false
      window.dispatchEvent(new Event('refreshplaylist'))
      const toast = element('div','Playlist updated','playlist-toast column')
      toast.setAttribute('role','status')
      document.body.append(toast)
      setTimeout(() => toast.remove(), 2300)
      return true
    })
  }
  panel.querySelector('.rename').onclick = () => {
    panel.close()
    nameForm(entry.name, (name, box) => {
      const all = read(key)
      const current = all.find(p => p.id === entry.id)
      if (!current || current.name !== entry.name || id() !== entry.id) {
        window.alert('This playlist has changed. Reopen it to see the latest version.')
        return
      }
      current.name = name
      if (!save(key, all)) return
      const route = personal(entry.id)
      const history = read(recent)
      const item = history.find(row => row.route === route)
      if (item) {
        item.name = name
        save(recent, history)
      }
      box.close()
      onRename(route, name)
    }, signal)
  }
  panel.querySelector('.delete').onclick = () => {
    panel.close()
    const box = modal('confirm-delete','<strong>Delete playlist</strong><p id="delete-question"></p><button class="delete">Delete</button><button class="cancel" autofocus>Cancel</button>')
    box.setAttribute('aria-describedby','delete-question')
    box.querySelector('p').textContent = 'Are you sure you want to delete “' + entry.name + '”?'
    const cancel = () => box.close()
    box.querySelector('.cancel').onclick = cancel
    signal.addEventListener('abort', cancel, {once:true})
    box.addEventListener('close', () => signal.removeEventListener('abort', cancel), {once:true})
    box.querySelector('.delete').onclick = () => {
      if (signal.aborted || entry.id !== id()) return
      const all = read(key)
      const current = all.find(p => p.id === entry.id)
      if (current && (current.name !== entry.name || current.revision !== entry.revision)) {
        window.alert('This playlist has changed. Reopen it to see the latest version.')
        box.close()
        window.dispatchEvent(new Event('refreshplaylist'))
        return
      }
      if (current && !save(key, all.filter(p => p.id !== entry.id))) return
      const route = personal(entry.id)
      save(recent, read(recent).filter(row => row.route !== route))
      box.close()
      onDelete(route)
    }
  }
}

export function controls(profile, signal, onDelete, onRename) {
  const more = element('button','','btn playlist-more')
  more.setAttribute('aria-label','Playlist options')
  more.setAttribute('aria-haspopup','dialog')
  more.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24"><circle cx="12" cy="4" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="12" cy="20" r="2"/></svg>'
  more.onclick = () => playlistOptions(signal, onDelete, (route, name) => {
    profile.querySelector('h1').textContent = name
    profile.querySelector('header span').textContent = name
    document.title = name + ' | xmp3'
    onRename(route, name)
  })
  profile.querySelector('header').append(more)
  const heading = profile.querySelector('h2')
  const list = profile.querySelector('nav')
  heading.textContent = 'Songs'
  heading.hidden = !list.children.length
  list.setAttribute('aria-label','Songs')
  const add = element('button','＋ Add to this playlist','solid add-tracks')
  heading.before(add)
  add.onclick = () => picker(signal)
}

let catalog
async function picker(signal) {
  const box = modal('song-picker', document.querySelector('#picker-layout').innerHTML)
  const back = box.querySelector('button')
  back.append(document.querySelector('.profile header a svg').cloneNode(true))
  const output = box.querySelector('section')
  const input = box.querySelector('input')
  const lifetime = new AbortController()
  const images = lazyImages(lifetime.signal, null)
  let changed = false
  const close = () => box.close()
  back.onclick = close
  signal.addEventListener('abort', close, {once:true})
  box.addEventListener('close', () => {
    signal.removeEventListener('abort', close)
    lifetime.abort()
    if (changed && !signal.aborted) window.dispatchEvent(new Event('refreshplaylist'))
  })
  const spinner = element('div', '', 'spinner')
  spinner.setAttribute('role', 'status')
  spinner.setAttribute('aria-label', 'Loading')
  output.replaceChildren(spinner)
  try {
    if (!catalog) {
      const res = await fetch('/data/tracks.json', {signal:lifetime.signal})
      if (!res.ok) throw Error()
      catalog = await res.json()
    }
  } catch {
    output.textContent = 'Unable to load songs. Close and try again.'
    return
  }
  if (!box.open) return
  const normalize = text => text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'')
  const keys = catalog.map(t => normalize(t[1] + ' ' + t[2]))
  const playlist = selected()
  if (!playlist) return close()
  const included = new Set(playlist.tracks.map(t => t[0]))
  let matches, cursor
  function batch() {
    const nodes = document.createDocumentFragment()
    for (const track of matches.slice(cursor,cursor+25)) {
      const [uid,title,artist,cover] = track
      const button = element('button')
      const text = element('span','','min-w-0')
      text.append(element('strong',title,'truncate'),element('small',artist,'truncate'))
      const icon = element('span')
      button.append(picture(art(cover)),text,icon)
      function mark() {
        const added = included.has(uid)
        button.setAttribute('aria-pressed', String(added))
        button.setAttribute('aria-label', (added ? 'Remove ' : 'Add ') + title + ' by ' + artist)
        icon.innerHTML = added ? checkedIcon : '+'
      }
      mark()
      button.onclick = () => {
        const all = read(key)
        const p = all.find(item => item.id === id())
        if (!p || p.revision !== playlist.revision) {
          changed = true
          window.alert('This playlist has changed. Reopen it to see the latest version.')
          return close()
        }
        const add = !included.has(uid)
        p.tracks = p.tracks.filter(t => t[0] !== uid)
        if (add) p.tracks.push(track)
        p.revision++
        if (!save(key,all)) return
        playlist.revision = p.revision
        changed = true
        if (add) included.add(uid)
        else included.delete(uid)
        mark()
      }
      nodes.append(button)
    }
    cursor += 25
    images.observe(nodes)
    output.append(nodes)
  }
  function search() {
    const terms = normalize(input.value.trim()).split(/\s+/)
    matches = catalog.filter((_,i) => terms.every(t => keys[i].includes(t)))
    if (!input.value.trim()) matches.sort((a,b) => included.has(b[0]) - included.has(a[0]))
    cursor = 0
    images.reset()
    output.textContent = matches.length ? '' : 'No results'
    output.scrollTop = 0
    do {
      batch()
    } while (cursor < matches.length && output.clientHeight > 0 && output.scrollHeight <= output.clientHeight)
  }
  output.onscroll = () => {
    if (cursor < matches.length && output.scrollTop + output.clientHeight >= output.scrollHeight - 120) batch()
  }
  input.oninput = search
  search()
}

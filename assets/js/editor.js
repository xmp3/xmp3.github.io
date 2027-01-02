export function editPlaylist(entry, signal, {modal, element, picture, art, lazyImages, selectedIcon}, commit) {
  const box = modal('playlist-editor', `
    <header>
      <button class="back btn" aria-label="Back"></button>
      <strong aria-live="polite">Edit playlist</strong>
      <div hidden>
        <button class="undo" aria-label="Undo"><svg viewBox="0 0 24 24"><path d="M8 3 3 8l5 5M4 8h10a6 6 0 0 1 0 12H9"/></svg></button>
        <button class="redo" aria-label="Redo"><svg viewBox="0 0 24 24"><path d="m16 3 5 5-5 5m4-5H10a6 6 0 0 0 0 12h5"/></svg></button>
      </div>
      <button class="save">Save</button>
    </header>
    <section aria-label="Songs"></section>
    <footer>
      <button class="select">Select</button>
      <button class="exit" hidden></button>
      <button class="move" hidden>Move</button>
      <button class="remove" hidden>Remove</button>
      <button class="top" hidden>To top</button>
      <button class="bottom" hidden>To bottom</button>
    </footer>`)
  const find = selector => box.querySelector(selector)
  const back = find('.back')
  back.append(document.querySelector('.profile header a svg').cloneNode(true))
  const list = find('section')
  const undo = find('.undo')
  const redo = find('.redo')
  const save = find('.save')
  const select = find('.select')
  const remove = find('.remove')
  const heading = find('strong')
  const exit = find('.exit')
  const relocate = find('.move')
  const top = find('.top')
  const bottom = find('.bottom')
  let moving = false
  const lifetime = new AbortController()
  const images = lazyImages(lifetime.signal, null)
  const history = [entry.tracks]
  const marked = new Set()
  let index = 0
  let selecting = false
  const close = () => box.close()
  signal.addEventListener('abort', close, {once:true})
  box.addEventListener('close', () => {
    lifetime.abort()
    signal.removeEventListener('abort', close)
  }, {once:true})
  back.onclick = () => selecting ? show(index) : close()
  box.addEventListener('cancel', event => {
    if (!selecting) return
    event.preventDefault()
    exit.onclick()
  })
  save.onclick = () => {
    if (!signal.aborted && !save.disabled && commit(history[index])) close()
  }
  undo.onclick = () => { if (index) show(index - 1) }
  redo.onclick = () => { if (index + 1 < history.length) show(index + 1) }
  select.onclick = () => {
    selecting = true
    draw()
  }
  exit.onclick = () => {
    if (!moving) return show(index)
    moving = false
    actions()
  }
  relocate.onclick = () => {
    moving = true
    actions()
  }
  top.onclick = () => place(true)
  bottom.onclick = () => place(false)

  function place(first) {
    const picked = [], rest = []
    for (const track of history[index]) {
      if (marked.has(track[0])) picked.push(track)
      else rest.push(track)
    }
    change(first ? picked.concat(rest) : rest.concat(picked))
    list.scrollTop = first ? 0 : list.scrollHeight
  }

  function actions() {
    heading.textContent = selecting ? marked.size + ' selected' : 'Edit playlist'
    exit.hidden = !selecting
    exit.textContent = moving ? '‹' : '×'
    exit.setAttribute('aria-label', moving ? 'Back' : 'Cancel selection')
    relocate.hidden = remove.hidden = !selecting || moving
    relocate.disabled = remove.disabled = !marked.size
    top.hidden = bottom.hidden = !moving
  }

  remove.onclick = () => {
    if (marked.size) change(history[index].filter(t => !marked.has(t[0])))
  }

  function show(next) {
    index = next
    selecting = moving = false
    marked.clear()
    draw()
  }

  function change(next, keepSelection = false) {
    if (next.length === history[index].length && next.every((t,i) => t === history[index][i])) return show(index)
    history.length = index + 1
    history.push(next)
    if (!keepSelection) return show(index + 1)
    index++
    draw()
  }

  function move(from,to) {
    if (from === to || to < 0 || to >= history[index].length) return
    const next = history[index].slice()
    next.splice(to,0,next.splice(from,1)[0])
    change(next, selecting)
    list.children[to].querySelector('.grip').focus({preventScroll:true})
    list.children[to].scrollIntoView({block:'nearest'})
  }

  function reorder(grip,row,from) {
    grip.onkeydown = e => {
      if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return
      e.preventDefault()
      move(from, from + (e.key === 'ArrowUp' ? -1 : 1))
    }
    grip.onpointerdown = event => {
      if (event.button !== 0 || !event.isPrimary) return
      const start = event.clientY
      const height = row.offsetHeight
      const top = list.scrollTop
      const last = list.children.length - 1
      let to = from
      grip.setPointerCapture(event.pointerId)
      row.classList.add('dragging')
      function shift(dest, value) {
        const step = Math.sign(dest - from)
        for (let i = from; i !== dest; i += step) list.children[i+step].style.transform = value
      }
      grip.onpointermove = e => {
        const bounds = list.getBoundingClientRect()
        if (e.clientY < bounds.top + 32) list.scrollTop -= 12
        if (e.clientY > bounds.bottom - 32) list.scrollTop += 12
        const delta = Math.max(-from * height, Math.min((last - from) * height, e.clientY - start + list.scrollTop - top))
        const dest = from + Math.round(delta / height)
        if (dest !== to) {
          shift(to,'')
          to = dest
          shift(to,'translateY(' + Math.sign(from-to)*height + 'px)')
        }
        row.style.transform = 'translateY(' + delta + 'px)'
      }
      grip.onlostpointercapture = () => {
        if (row.isConnected) shift(to,'')
        row.style.transform = ''
        row.classList.remove('dragging')
        grip.onpointermove = grip.onpointerup = null
      }
      grip.onpointerup = () => move(from,to)
    }
  }

  function draw() {
    const tracks = history[index]
    const scroll = list.scrollTop
    undo.disabled = index === 0
    redo.disabled = index === history.length - 1
    find('header div').hidden = selecting || history.length === 1
    heading.hidden = !selecting && history.length > 1
    save.hidden = selecting
    save.disabled = tracks.length === entry.tracks.length && tracks.every((t,i) => t === entry.tracks[i])
    select.hidden = selecting
    select.disabled = !tracks.length
    actions()
    const nodes = document.createDocumentFragment()
    if (!tracks.length) nodes.append(element('p','No songs in this playlist.'))
    tracks.forEach(([uid,title,artist,cover],i) => {
      const row = element('div','','edit-track')
      const action = element('button')
      action.setAttribute('aria-label', (selecting ? 'Select ' : 'Remove ') + title)
      const text = element('span','','min-w-0')
      text.append(element('strong',title,'truncate'),element('small',artist,'truncate'))
      row.append(action,picture(art(cover)),text)
      const grip = element('button','','grip')
      grip.setAttribute('aria-label','Reorder ' + title)
      grip.onclick = event => event.stopPropagation()
      row.append(grip)
      reorder(grip,row,i)
      if (selecting) {
        const paint = () => {
          const checked = marked.has(uid)
          action.setAttribute('aria-pressed', String(checked))
          action.innerHTML = checked ? selectedIcon : ''
          row.classList.toggle('marked', checked)
        }
        paint()
        row.onclick = () => {
          if (marked.has(uid)) marked.delete(uid)
          else marked.add(uid)
          if (!marked.size) moving = false
          paint()
          actions()
        }
      } else {
        action.onclick = () => change(tracks.filter(t => t[0] !== uid))
      }
      nodes.append(row)
    })
    images.reset()
    list.replaceChildren(nodes)
    list.scrollTop = scroll
    images.observe(list)
  }
  draw()
}

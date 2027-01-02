export function createQueue({wrapper, images, playPause, repeat, audio, signal, state}) {
  const dialog = document.createElement('dialog')
  dialog.className = 'queue-sheet column'
  dialog.setAttribute('aria-label', 'Queue')
  dialog.innerHTML = `
    <button class="q-grip" aria-label="Close queue" autofocus></button>
    <div class="q-heading">
      <div class="min-w-0"><h2><b>Queue</b> <sup aria-live="polite"></sup></h2><div class="truncate">Playing from <span></span></div></div>
      <button class="q-edit">Edit</button>
    </div>
    <div class="q-list"></div>
    <div class="q-tools">
      <button class="q-shuffle" aria-pressed="false" aria-label="Shuffle">
        <svg aria-hidden="true" viewBox="0 0 16 16"><path d="M13.151.922a.75.75 0 1 0-1.06 1.06L13.109 3H11.16a3.75 3.75 0 0 0-2.873 1.34l-6.173 7.356A2.25 2.25 0 0 1 .39 12.5H0V14h.391a3.75 3.75 0 0 0 2.873-1.34l6.173-7.356a2.25 2.25 0 0 1 1.724-.804h1.947l-1.017 1.018a.75.75 0 0 0 1.06 1.06L15.98 3.75zM.391 3.5H0V2h.391c1.109 0 2.16.49 2.873 1.34L4.89 5.277l-.979 1.167-1.796-2.14A2.25 2.25 0 0 0 .39 3.5z"/><path d="m7.5 10.723.98-1.167.957 1.14a2.25 2.25 0 0 0 1.724.804h1.947l-1.017-1.018a.75.75 0 1 1 1.06-1.06l2.829 2.828-2.829 2.828a.75.75 0 1 1-1.06-1.06L13.109 13H11.16a3.75 3.75 0 0 1-2.873-1.34l-.787-.938z"/></svg><span class="truncate">Shuffle</span>
      </button>
      <button class="q-repeat">Repeat</button>
      <button class="q-timer" aria-pressed="false">
        <svg viewBox="0 0 24 24"><circle cx="12" cy="14" r="8.5"/><path d="M9 1h6m-3 0v4m0 5v4"/></svg>Timer
      </button>
    </div>
    <div class="q-actions" hidden>
      <button class="q-clear" aria-label="Clear selection" hidden>×</button>
      <button class="q-top" disabled>Move to top</button>
      <button class="q-remove" disabled>Remove</button>
    </div>
    <div class="q-notice" role="status" hidden><span></span><button hidden>Undo</button></div>
    <dialog class="q-clock column" aria-label="Timer">
      <button class="q-grip" aria-label="Close timer"></button><h2>Timer</h2>
      <div class="q-times"></div>
    </dialog>`
  wrapper.appendChild(dialog)
  const find = s => dialog.querySelector(s)
  const list = find('.q-list')
  const grip = find('.q-grip')
  const edit = find('.q-edit')
  const shuffle = find('.q-shuffle')
  const loop = find('.q-repeat')
  const timer = find('.q-timer')
  const clock = find('.q-clock')
  const notice = find('.q-notice')
  const undo = find('.q-notice button')
  const clear = find('.q-clear')
  const top = find('.q-top')
  const remove = find('.q-remove')
  const selected = new Set()
  let noticeTimeout, timerValue = 0
  let source, current, toggle, order, original, timeout
  let editing = false

  function updateOrder() {
    const {tracks, index} = state()
    if (source !== tracks) {
      source = tracks
      order = tracks.map((_, i) => i)
      original = null
      current = -1
    }
    if (!order.includes(index)) order.push(index)
    return order.indexOf(index)
  }

  function step(delta) {
    const pos = updateOrder() + delta
    return pos < 0 ? order.at(-1) : order[pos] ?? source.length
  }

  function dismiss() {
    clearTimeout(noticeTimeout)
    notice.hidden = true
    undo.onclick = null
  }

  function showNotice(message, restore) {
    dismiss()
    find('.q-notice span').textContent = message
    undo.hidden = !restore
    undo.onclick = restore
    notice.hidden = false
    noticeTimeout = setTimeout(dismiss, restore ? 5000 : 2500)
  }

  function updateActions() {
    const count = selected.size
    find('.q-heading sup').textContent = count ? '(' + count + ')' : ''
    clear.hidden = !count
    top.disabled = remove.disabled = !count
  }

  function changeEdit(value) {
    editing = value
    selected.clear()
    updateActions()
    dialog.classList.toggle('q-editing', value)
    find('.q-heading b').textContent = value ? 'Edit queue' : 'Queue'
    edit.textContent = value ? '×' : 'Edit'
    edit.setAttribute('aria-label', value ? 'Finish editing' : 'Edit queue')
    find('.q-tools').hidden = value
    find('.q-actions').hidden = !value
  }

  clear.onclick = () => {
    selected.clear()
    draw()
  }

  function applySelection(deleting) {
    if (!selected.size) return
    const before = order
    const shuffled = original
    const start = order.indexOf(current) + 1
    const upcoming = order.slice(start)
    const marked = upcoming.filter(id => selected.has(id))
    const rest = upcoming.filter(id => !selected.has(id))
    order = order.slice(0, start).concat(deleting ? [] : marked, rest)
    original = null
    selected.clear()
    dismiss()
    draw(!deleting, true)
    if (deleting) showNotice(marked.length === 1 ? '1 track removed' : marked.length + ' tracks removed', () => {
      dismiss()
      order = before
      original = shuffled
      selected.clear()
      draw(false, true)
    })
  }

  top.onclick = () => applySelection(false)
  remove.onclick = () => applySelection(true)

  function move(from, to) {
    if (to <= order.indexOf(current) || to >= order.length || from === to) return
    dismiss()
    order.splice(to, 0, order.splice(from, 1)[0])
    original = null
    draw()
  }

  function handle(button, pos) {
    button.className = 'q-handle'
    button.setAttribute('aria-label', 'Reorder ' + source[order[pos]].getAttribute('attr-title'))
    button.onkeydown = event => {
      const delta = {ArrowUp:-1, ArrowDown:1}[event.key]
      if (!delta) return
      event.preventDefault()
      const id = order[pos]
      move(pos, pos + delta)
      source[id].parentElement.querySelector('.q-handle')?.focus()
    }
    button.onpointerdown = event => {
      if (event.button !== 0) return
      const row = button.parentElement
      const height = row.offsetHeight
      const origin = event.clientY
      const scroll = list.scrollTop
      let dest = pos
      button.setPointerCapture(event.pointerId)
      let shifted = []
      function resetRows() {
        for (const sibling of shifted) sibling.style.transform = ''
        shifted = []
      }
      button.onpointermove = e => {
        const bounds = list.getBoundingClientRect()
        if (e.clientY < bounds.top + height + 32) list.scrollTop -= 10
        if (e.clientY > bounds.bottom - 32) list.scrollTop += 10
        const delta = e.clientY - origin + list.scrollTop - scroll
        const first = order.indexOf(current)
        const offset = Math.max((first + 1 - pos) * height, Math.min((order.length - 1 - pos) * height, delta))
        const next = pos + Math.round(offset / height)
        if (next !== dest) {
          resetRows()
          dest = next
          const direction = Math.sign(dest - pos)
          for (let i = pos; i !== dest; i += direction) {
            const sibling = list.children[i + direction - first]
            sibling.style.transform = 'translateY(' + (-direction * height) + 'px)'
            shifted.push(sibling)
          }
        }
        row.classList.add('q-moving')
        row.style.transform = 'translateY(' + offset + 'px)'
      }
      button.onlostpointercapture = () => {
        resetRows()
        row.classList.remove('q-moving')
        row.style.transform = ''
        button.onpointermove = null
      }
      button.onpointerup = () => move(pos, dest)
    }
  }

  function draw(reset = false, animate = false) {
    const pos = updateOrder()
    if (current !== state().index) {
      dismiss()
      selected.clear()
    }
    current = state().index
    const scroll = reset ? 0 : list.scrollTop
    const previous = new Map()
    if (animate && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      for (const row of list.children) previous.set(row.dataset.id, row.offsetTop - list.scrollTop)
    }
    const nodes = document.createDocumentFragment()
    for (let i = pos; i < order.length; i++) {
      const id = order[i]
      const box = document.createElement('div')
      const button = document.createElement('button')
      box.className = 'q-row'
      box.dataset.id = id
      if (id === current) {
        toggle = button
        toggle.className = 'q-toggle btn'
      } else {
        handle(button, i)
        if (editing) {
          const check = document.createElement('input')
          check.type = 'checkbox'
          check.checked = selected.has(id)
          check.setAttribute('aria-label', 'Select ' + source[id].getAttribute('attr-title'))
          check.onchange = () => {
            if (check.checked) selected.add(id)
            else selected.delete(id)
            updateActions()
          }
          box.append(check)
          box.onclick = event => {
            if (event.target.closest('button,input')) return
            event.preventDefault()
            check.click()
          }
        }
      }
      box.append(source[id], button)
      nodes.append(box)
    }
    updateActions()
    images.reset()
    list.replaceChildren(nodes)
    list.scrollTop = scroll
    if (previous.size) {
      for (const row of list.children) {
        const offset = previous.get(row.dataset.id) - row.offsetTop + list.scrollTop
        if (offset && row.animate) row.animate([{transform:'translateY(' + offset + 'px)'}, {transform:'none'}], {duration:260, easing:'ease-out'})
      }
    }
    images.observe(list)
    find('.q-heading span').textContent = wrapper.querySelector('#collection-name').textContent
    shuffle.setAttribute('aria-pressed', String(Boolean(original)))
    shuffle.disabled = order.length - pos < 3 && !original
    sync()
  }

  function sync() {
    if (!dialog.open) return
    const {tracks, index, mode} = state()
    if (tracks !== source || current !== index) return draw(true)
    toggle.innerHTML = playPause.innerHTML
    const paused = playPause.getAttribute('aria-label') === 'Play'
    toggle.setAttribute('aria-label', paused ? 'Play' : 'Pause')
    toggle.onclick = () => playPause.click()
    dialog.classList.toggle('q-paused', paused)
    if (loop.dataset.repeat !== mode) {
      const label = mode === 'track' ? 'Repeat track' : 'Repeat'
      loop.innerHTML = repeat.innerHTML + '<span class="truncate">' + label + '</span>'
      loop.dataset.repeat = mode
      loop.setAttribute('aria-pressed', String(mode !== 'off'))
      loop.setAttribute('aria-label', label)
    }
  }

  edit.onclick = () => {
    changeEdit(!editing)
    draw(true)
  }
  loop.onclick = () => repeat.click()
  shuffle.onclick = () => {
    dismiss()
    const start = order.indexOf(current) + 1
    if (original) {
      const played = new Set(order.slice(0, start))
      order = [...played, ...original.filter(id => !played.has(id))]
      original = null
    } else {
      original = order.slice()
      for (let i = order.length - 1; i > start; i--) {
        const j = start + Math.floor(Math.random() * (i - start + 1))
        const id = order[i]
        order[i] = order[j]
        order[j] = id
      }
      if (order.every((v, i) => original[i] === v)) order.push(order.splice(start, 1)[0])
    }
    draw(true)
  }
  function setTimer(value) {
    clearTimeout(timeout)
    timerValue = value
    timer.setAttribute('aria-pressed', String(value !== 0))
    audio.loop = state().mode === 'track' && value !== -1
    if (value > 0) timeout = setTimeout(() => {
      audio.pause()
      setTimer(0)
    }, value * 60000)
  }

  function finishTrack() {
    if (timerValue !== -1) return false
    setTimer(0)
    audio.pause()
    sync()
    return true
  }

  timer.onclick = () => {
    const times = find('.q-times')
    times.replaceChildren()
    for (const value of [5, 10, 15, 30, 45, 60, -1, 0]) {
      if (!value && !timerValue) continue
      const option = document.createElement('button')
      option.textContent = value === -1 ? 'End of track' : value === 60 ? '1 hour' : value ? value + ' minutes' : 'Turn off timer'
      option.setAttribute('aria-pressed', String(value === timerValue))
      option.onclick = () => {
        setTimer(value)
        clock.close()
        showNotice(value ? 'Timer set.' : 'Timer turned off.')
      }
      times.append(option)
    }
    showSheet(clock)
    times.scrollTop = 0
  }

  function close() {
    dismiss()
    if (clock.open) clock.close()
    if (dialog.open) dialog.close()
    images.reset()
  }

  function showSheet(panel) {
    panel.showModal()
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
      panel.animate?.([{transform:'translateY(100%)'}, {transform:'translateY(0)'}],
        {duration:250, easing:'cubic-bezier(.2,.7,.25,1)'})
    }
  }

  function expand(value) {
    dialog.dataset.expanded = String(value)
    grip.setAttribute('aria-expanded', String(value))
  }

  grip.onkeydown = event => {
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return
    event.preventDefault()
    expand(event.key === 'ArrowUp')
  }

  function bindSheet(panel, knob, hide) {
    const queue = panel === dialog
    let drag, blockClick = false
    function start(y) {
      blockClick = false
      drag = {y, height:panel.offsetHeight, full:panel.dataset.expanded === 'true', delta:0}
    }
    function move(y) {
      const delta = y - drag.y
      if (!drag.delta && Math.abs(delta) < 6) return
      drag.delta = delta
      blockClick = true
      panel.style.transition = 'none'
      const minimum = drag.full ? innerHeight * .66 : drag.height
      const next = drag.height - delta
      if (queue) panel.style.height = Math.min(innerHeight, Math.max(minimum, next)) + 'px'
      panel.style.transform = 'translateY(' + Math.max(0, minimum - next) + 'px)'
    }
    function finish(cancel = false) {
      if (!drag) return
      const {delta, full, height} = drag
      drag = null
      panel.style.transition = panel.style.transform = panel.style.height = ''
      if (cancel) return
      if (delta > (full ? height * .48 : 52)) hide()
      else if (queue && Math.abs(delta) > 38) expand(delta < 0)
    }
    panel.addEventListener('click', event => {
      if (!blockClick || !event.detail) return
      blockClick = false
      event.preventDefault()
      event.stopImmediatePropagation()
    }, true)
    panel.addEventListener('pointerdown', () => { blockClick = false }, true)
    knob.onclick = hide
    panel.onclick = event => {
      if (event.target !== panel) return
      const rect = panel.getBoundingClientRect()
      if (event.clientY < rect.top || event.clientX < rect.left || event.clientX > rect.right) hide()
    }
    knob.onpointerdown = e => {
      if (e.button !== 0) return
      knob.setPointerCapture(e.pointerId)
      start(e.clientY)
    }
    knob.onpointermove = e => { if (drag) move(e.clientY) }
    knob.onpointerup = () => finish()
    knob.onlostpointercapture = () => finish(true)
    if (!queue) return
    let touch
    panel.ontouchstart = e => {
      if (e.touches.length !== 1 || e.target.closest('button,input,.q-clock')) return
      const inList = e.target.closest('.q-list')
      if (inList && list.scrollTop > 0 && !e.target.closest('.q-row:first-child')) return
      touch = e.touches[0]
    }
    panel.addEventListener('touchmove', e => {
      if (!touch) return
      const point = e.touches[0]
      if (!drag) {
        const dy = point.clientY - touch.clientY
        if (Math.abs(dy) < 5) return
        if (!e.cancelable || Math.abs(point.clientX - touch.clientX) > Math.abs(dy) ||
            (dy < 0 && panel.dataset.expanded === 'true')) {
          touch = null
          return
        }
        start(touch.clientY)
      }
      e.preventDefault()
      move(point.clientY)
    }, {passive:false})
    panel.ontouchend = panel.ontouchcancel = e => {
      if (touch) finish(e.type === 'touchcancel')
      touch = null
    }
    list.onwheel = e => {
      if (e.ctrlKey || list.scrollTop > 0 || !e.deltaY) return
      if ((e.deltaY > 0) === (panel.dataset.expanded === 'true')) return
      e.preventDefault()
      expand(e.deltaY > 0)
    }
  }

  bindSheet(dialog, grip, close)
  bindSheet(clock, find('.q-clock .q-grip'), () => clock.close())
  dialog.oncancel = event => {
    if (event.target !== dialog) return
    event.preventDefault()
    if (editing) edit.click()
    else close()
  }
  signal.addEventListener('abort', () => {
    clearTimeout(timeout)
    close()
  }, {once:true})
  return {
    open() {
      changeEdit(false)
      expand(false)
      showSheet(dialog)
      draw(true)
    },
    close, sync, step, finishTrack, waitingForEnd: () => timerValue === -1, first: () => order[0]
  }
}

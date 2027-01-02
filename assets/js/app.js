import { startRouter } from './router.js'

let profile
let active
startRouter(async (signal, replaceRoute) => {
  const page = document.body.dataset.page
  const expanded = active && active.player.main === document.querySelector('main')
  document.body.toggleAttribute?.('data-expanded', Boolean(expanded))
  window.dispatchEvent(new Event('screenchange'))
  if (expanded) {
    active.player.expand()
    return
  }
  profile = null
  active?.player.minimize()
  let local
  if (['home','library','personal'].includes(page)) {
    local = await import('./local.js')
    if (signal.aborted) return
    if (page !== 'personal') return local.shelf(page, signal)
    const available = local.populate()
    const revision = document.querySelector('main').dataset.revision
    if (active?.player.route === location.pathname + location.search && !active.player.started &&
        (!available || active.player.revision !== revision)) {
      active.lifetime.abort()
      active = null
    }
    if (!available) return
  } else if (page !== 'player') {
    const { mountSearch } = await import('./search.js')
    if (!signal.aborted) return mountSearch(signal)
    return
  }
  const { mountPlayer, legacyLink, mountProfile } = await import('./player/index.js')
  if (signal.aborted || (!local && await legacyLink(signal)) || signal.aborted) return

  function create(root, hash) {
    const lifetime = new AbortController()
    const view = { lifetime }
    view.player = mountPlayer(lifetime.signal, () => {
      const bar = active?.player.releaseBar()
      active?.lifetime.abort()
      active = view
      return bar
    }, replaceRoute, root, hash)
    signal.addEventListener('abort', () => {
      if (active !== view) lifetime.abort()
    }, { once: true })
    return view.player
  }

  const main = document.querySelector('main')
  if (main.dataset.profile !== undefined) {
    if (!local) profile = {route: location.pathname + location.search, title: document.title, page: 'player', children: [main]}
    const display = mountProfile(main, signal, () => active?.player, create)
    if (local) local.controls(display, signal, route => {
      if (active?.player.route === route && !active.player.started) {
        active.lifetime.abort()
        active = null
      }
      history.replaceState(null, '', '/library/')
      window.dispatchEvent(new Event('refreshplaylist'))
    }, (route, name) => {
      main.querySelector('#collection-name').textContent = name
      if (active?.player.route === route) active.player.main.querySelector('#collection-name').textContent = name
    })
  } else create()
}, (url, open) => {
  if (!open && profile?.route === url.pathname + url.search) return profile
  return active?.player.cachedPage(url, open)
})

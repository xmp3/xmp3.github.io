const tabs = document.getElementById('tabs')
tabs.innerHTML = `
<a href="/" data-tab="home"><svg viewBox="0 0 24 24"><path d="M2 9 12 2l10 7v13h-7v-8H9v8H2Z"/></svg>Home</a>
<a href="/search/" data-tab="search"><svg viewBox="0 0 24 24"><circle cx="10" cy="10" r="8"/><path d="m16 16 6 6"/><path class="filled" fill-rule="evenodd" d="M10 1a9 9 0 1 0 5.15 16.38L21 23l2-2-5.62-5.85A9 9 0 0 0 10 1m0 3a6 6 0 1 0 0 12 6 6 0 1 0 0-12"/></svg>Search</a>
<a href="/library/" data-tab="library"><svg viewBox="0 0 24 24"><path d="M14.5 2.134a1 1 0 0 1 1 0l6 3.464a1 1 0 0 1 .5.866V21a1 1 0 0 1-1 1h-6a1 1 0 0 1-1-1V3a1 1 0 0 1 .5-.866M16 4.732V20h4V7.041zM3 22a1 1 0 0 1-1-1V3a1 1 0 0 1 2 0v18a1 1 0 0 1-1 1m6 0a1 1 0 0 1-1-1V3a1 1 0 0 1 2 0v18a1 1 0 0 1-1 1"/><path class="filled" d="M15 3.5V21h6V6.5z"/></svg>Your Library</a>
<button aria-haspopup="dialog"><svg viewBox="0 0 24 24"><path d="M2 12h20M12 2v20"/><path class="filled" d="M10.5 2h3v8.5H22v3h-8.5V22h-3v-8.5H2v-3h8.5z"/></svg>Create</button>`
for (const svg of tabs.querySelectorAll('svg')) svg.setAttribute('aria-hidden','true')
function highlight() {
  const page = document.body.dataset.page
  const key = page === 'home' ? 'home' : ['library','personal'].includes(page) ? 'library' : 'search'
  for (const link of tabs.querySelectorAll('a')) {
    if (link.dataset.tab === key) link.setAttribute('aria-current','page')
    else link.removeAttribute('aria-current')
  }
}
highlight()
window.addEventListener('screenchange', highlight)
tabs.querySelector('button').onclick = async () => (await import('./local.js')).createPlaylist()
window.addEventListener('listened', async ({detail}) => (await import('./local.js')).record(detail))

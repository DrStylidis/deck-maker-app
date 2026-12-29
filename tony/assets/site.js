// Tony's home page: the live demo, Tony who follows the pointer over the desk, and the night sky.
// Nothing here talks to a server. Each part rolls by itself until you touch it.
(() => {
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches
  const seen = (el, fn) => new IntersectionObserver(([e]) => fn(e.isIntersecting), { threshold: 0.25 }).observe(el)

  // ---- The bar: small once the page has moved, and it underlines the part you are reading -----
  const stuck = () => document.documentElement.classList.toggle('stuck', scrollY > 40)
  addEventListener('scroll', stuck, { passive: true })
  stuck()
  const links = new Map([...document.querySelectorAll('header nav a[href^="#"]')].map((a) => [a.hash.slice(1), a]))
  if (links.size) {
    const spy = new IntersectionObserver((entries) => {
      for (const e of entries) if (e.isIntersecting) links.forEach((a, id) => (id === e.target.id ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current')))
    }, { rootMargin: '-45% 0px -50% 0px' })
    links.forEach((_, id) => { const part = document.getElementById(id); if (part) spy.observe(part) })
  }

  // ---- The live demo: Tony's real screens in a frame, with made-up data ----------------------
  const demo = document.querySelector('.demo')
  if (demo && matchMedia('(min-width: 700px)').matches) {
    const frame = demo.querySelector('iframe')
    const chips = document.querySelector('.rooms')
    const rooms = demo.dataset.rooms.split(',')
    const WIDTH = 1180 // below this the frame is scaled down, so the app keeps a window it was made for
    let at = 0, timer = 0, idle = 0, rolling = !still, visible = false, preview = null

    const fit = () => {
      const k = Math.min(1, demo.clientWidth / WIDTH)
      frame.style.width = demo.clientWidth / k + 'px'
      frame.style.height = demo.clientHeight / k + 'px'
      frame.style.transform = `scale(${k})`
    }
    new ResizeObserver(fit).observe(demo)

    const mark = () => {
      chips.classList.toggle('rolling', rolling && visible)
      chips.querySelectorAll('button').forEach((b, i) => b.setAttribute('aria-pressed', String(i === at)))
    }
    const next = () => {
      clearTimeout(timer)
      if (rolling && visible && preview) timer = setTimeout(() => show((at + 1) % rooms.length), 6500)
    }
    const show = async (i) => {
      at = i
      mark()
      // Restart the chip's progress line.
      chips.classList.remove('rolling'); void chips.offsetWidth; mark()
      try { await preview.go(rooms[at]) } catch { /* a room the demo lacks is skipped */ }
      next()
    }
    // A touch stops the tour; twenty quiet seconds start it again.
    const hold = () => {
      rolling = false
      clearTimeout(timer); clearTimeout(idle)
      mark()
      if (!still) idle = setTimeout(() => { rolling = true; mark(); next() }, 20000)
    }

    rooms.forEach((name, i) => {
      const b = document.createElement('button')
      b.type = 'button'
      b.textContent = name
      b.onclick = () => { hold(); if (preview) show(i) }
      chips.append(b)
    })

    frame.addEventListener('load', async () => {
      const inner = frame.contentWindow
      for (let n = 0; n < 100 && !inner.__preview; n++) await new Promise((r) => setTimeout(r, 100))
      if (!inner.__preview) return // the picture stays
      preview = inner.__preview
      await preview.settled()
      if (inner.document.getElementById('root').innerText.length < 80) { preview = null; return } // he did not start: the picture stays
      // Inside the frame the visitor chooses the room, so no chip is marked until the tour goes on.
      const own = () => { hold(); chips.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', 'false')) }
      for (const type of ['pointerdown', 'keydown', 'wheel']) inner.addEventListener(type, own, { capture: true, passive: true })
      demo.classList.add('live')
      mark(); next()
    })
    seen(demo, (on) => { visible = on; mark(); next() })
    fit()
    frame.src = frame.dataset.src
  }

  // ---- The Tony key: he follows the pointer, and writes where you click ----------------------
  const desk = document.querySelector('.desk')
  if (desk) {
    const tony = desk.querySelector('.shadow')
    const wins = [...desk.querySelectorAll('.win')]
    let x = 40, y = 40, tx = 40, ty = 40, busy = null, touched = 0, tour = 0, onScreen = false

    const move = () => {
      x += (tx - x) * 0.14; y += (ty - y) * 0.14
      tony.style.transform = `translate(${x}px, ${y}px)`
      if (Math.abs(tx - x) + Math.abs(ty - y) > 0.5) requestAnimationFrame(move); else moving = false
    }
    let moving = false
    const go = (nx, ny) => {
      tx = Math.max(0, Math.min(desk.clientWidth - tony.offsetWidth, nx))
      ty = Math.max(0, Math.min(desk.clientHeight - tony.offsetHeight, ny))
      if (still) { x = tx; y = ty; tony.style.transform = `translate(${x}px, ${y}px)` }
      else if (!moving) { moving = true; requestAnimationFrame(move) }
    }
    const park = (win) => {
      const box = win.querySelector('.box').getBoundingClientRect(), d = desk.getBoundingClientRect()
      go(box.right - d.left - tony.offsetWidth * 0.55, box.bottom - d.top - tony.offsetHeight * 0.35)
    }
    const write = (win) => {
      clearInterval(busy)
      wins.forEach((w) => { w.classList.remove('on', 'done'); w.querySelector('.out').textContent = '' })
      win.classList.add('on')
      park(win)
      const out = win.querySelector('.out'), text = win.dataset.draft
      if (still) { out.textContent = text; win.classList.add('done'); return }
      let n = 0
      busy = setInterval(() => {
        out.textContent = text.slice(0, (n += 2))
        if (n >= text.length) { clearInterval(busy); win.classList.add('done') }
      }, 28)
    }

    desk.addEventListener('pointermove', (e) => {
      touched = Date.now()
      if (e.pointerType !== 'mouse' || desk.querySelector('.win.on:not(.done)')) return
      const d = desk.getBoundingClientRect()
      go(e.clientX - d.left + 18, e.clientY - d.top + 14)
    })
    wins.forEach((win) => {
      win.addEventListener('click', () => { touched = Date.now(); write(win) })
      win.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); write(win) } })
    })
    // Left alone, he walks from window to window by himself.
    const walk = () => {
      if (onScreen && !still && Date.now() - touched > 9000) write(wins[tour++ % wins.length])
    }
    seen(desk, (on) => { onScreen = on; if (on && !tour) setTimeout(walk, 900) })
    setInterval(walk, 7500)
    go(desk.clientWidth * 0.46, desk.clientHeight * 0.62)
  }

  // ---- People: a night sky; a touched star shows its constellation -----------------------------
  const sky = document.querySelector('.universe svg')
  if (sky) {
    const NS = 'http://www.w3.org/2000/svg'
    const el = (name, attrs, parent, text) => {
      const node = document.createElementNS(NS, name)
      for (const k in attrs) node.setAttribute(k, attrs[k])
      if (text) node.textContent = text
      parent.append(node)
      return node
    }
    // name, x, y, size (how often you talk), light (how lately), circle, what is open
    const people = [
      ['Omar', 1010, 520, 5, 1, 'investors', 'Asked for the Q4 numbers 2 days ago'],
      ['Hanna Ek', 1180, 470, 3.4, 0.8, 'investors'],
      ['David Chen', 1330, 560, 3, 0.55, 'investors'],
      ['Norrö Fund', 1120, 630, 2.4, 0.4, 'investors'],
      ['Kim Sato', 700, 560, 5.4, 1, 'team'],
      ['Ines Costa', 560, 480, 4.2, 0.9, 'team'],
      ['Nils Edberg', 830, 690, 3.8, 0.85, 'team', 'Waits for your yes on the release'],
      ['Sofia Rossi', 590, 700, 3, 0.6, 'team'],
      ['Maria Berg', 1390, 700, 4.4, 0.95, 'customers', 'Asked about the pilot 6 days ago'],
      ['Viktor Frisk', 1250, 770, 3, 0.6, 'customers'],
      ['Tara Ahl', 1470, 600, 2.6, 0.45, 'customers'],
      ['Uma Boman', 1080, 800, 2.4, 0.4, 'customers'],
      ['Mum', 330, 720, 3.6, 0.7, 'home'],
      ['Petra', 220, 590, 4.6, 1, 'home'],
      ['Sven', 420, 800, 2.6, 0.5, 'home']
    ]
    const defs = el('defs', {}, sky)
    const glow = el('radialGradient', { id: 'dusk', cx: '50%', cy: '100%', r: '70%' }, defs)
    el('stop', { offset: '0', 'stop-color': '#6a4a8c', 'stop-opacity': '.55' }, glow)
    el('stop', { offset: '1', 'stop-color': '#070d1c', 'stop-opacity': '0' }, glow)
    el('rect', { x: 0, y: 520, width: 1600, height: 380, fill: 'url(#dusk)' }, sky)
    // Far stars, from a fixed seed so the sky is the same on every visit.
    let seed = 7
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
    for (let i = 0; i < 150; i++) el('circle', { cx: rnd() * 1600, cy: rnd() * 860, r: 0.5 + rnd() * 1.1, fill: '#fff', opacity: 0.15 + rnd() * 0.45 }, sky)
    el('path', { d: 'M0 880 C 300 850, 520 895, 820 872 S 1350 855, 1600 880 V900 H0Z', fill: '#04070f' }, sky)
    const links = el('g', { class: 'links' }, sky)
    const stars = people.map(([name, x, y, size, light, circle, open]) => {
      const g = el('g', { class: 'star', tabindex: 0, role: 'button', 'aria-label': open ? `${name}. ${open}` : name }, sky)
      el('circle', { cx: x, cy: y, r: 26, fill: 'transparent' }, g)
      el('circle', { cx: x, cy: y, r: size * 4.5, fill: '#fff', opacity: 0.1 * light }, g)
      el('path', { d: `M${x - size * 3.4} ${y}H${x + size * 3.4}M${x} ${y - size * 3.4}V${y + size * 3.4}`, stroke: '#fff', 'stroke-width': 0.8, opacity: 0.5 * light }, g)
      el('circle', { cx: x, cy: y, r: size, fill: '#fff5dc', opacity: 0.35 + 0.65 * light }, g)
      if (open) el('circle', { class: 'ring', cx: x, cy: y, r: size + 7 }, g)
      el('text', { x: x + size + 12, y: y + 5 }, g, name)
      return { g, name, x, y, circle, open }
    })
    const who = el('g', { class: 'who' }, sky)
    let hovered = 0, turn = 0, onScreen = false

    const light = (star) => {
      links.replaceChildren(); who.replaceChildren()
      stars.forEach((s) => s.g.classList.toggle('lit', s.circle === star.circle))
      for (const s of stars) if (s !== star && s.circle === star.circle) el('line', { x1: star.x, y1: star.y, x2: s.x, y2: s.y }, links)
      if (star.open) {
        const w = Math.max(star.name.length * 10, star.open.length * 7.4) + 32
        const left = Math.min(star.x - 16, 1580 - w)
        el('rect', { x: left, y: star.y + 22, width: w, height: 62, rx: 12 }, who)
        el('text', { x: left + 16, y: star.y + 48 }, who, star.name)
        el('text', { x: left + 16, y: star.y + 70 }, who, star.open)
      }
    }
    stars.forEach((star) => {
      const touch = () => { hovered = Date.now(); light(star) }
      star.g.addEventListener('pointerenter', touch)
      star.g.addEventListener('click', touch)
      star.g.addEventListener('focus', touch)
    })
    // Left alone, the sky shows one constellation after another.
    const order = [0, 8, 4, 12, 6]
    const roll = () => {
      if (onScreen && Date.now() - hovered > 8000) light(stars[order[turn++ % order.length]])
    }
    seen(sky.parentElement, (on) => { onScreen = on; if (on && !turn) roll() })
    if (!still) setInterval(roll, 4200)
    else light(stars[0])
  }
})()

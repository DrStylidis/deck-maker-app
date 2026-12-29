/* eslint-disable @typescript-eslint/explicit-function-return-type -- plain JavaScript, no types */
// window.api for the browser preview of Tony's renderer (classic script, runs before the app).
//
// Mirrors src/preload/index.ts: every call resolves, with fixture data from fixtures.js where a
// screen depends on it. Anything not implemented here falls through to a deep Proxy that returns
// a harmless value chosen by name and logs `[preview] unstubbed <path>` once.
//
// Query string:  ?theme=dark|light  ?view=<sidebar label>  ?now=2026-10-05T08:40  ?empty=1
//                ?lang=en|de|fr|es (the language the app starts in; English without it)
// Console:       __preview.go('Schedule')  __preview.fire('chat:chunk', 'Hello')
;(function () {
  'use strict'

  const params = new URLSearchParams(window.location.search)
  const EMPTY = params.get('empty') === '1' || params.get('empty') === 'true'
  const THEME_PARAM =
    params.get('theme') === 'dark' || params.get('theme') === 'light' ? params.get('theme') : null
  const VIEW = params.get('view')
  const LANGUAGES = ['en', 'de', 'fr', 'es']
  const LANG_PARAM = LANGUAGES.includes(params.get('lang')) ? params.get('lang') : 'en'

  // ---- Errors, collected for __preview.errors() ------------------------------------------------

  const errors = []
  window.addEventListener('error', (e) => errors.push(`error: ${e.message}`))
  window.addEventListener('unhandledrejection', (e) => {
    const r = e.reason
    errors.push(`unhandled rejection: ${(r && r.message) || r}`)
  })
  const consoleError = console.error.bind(console)
  console.error = (...args) => {
    errors.push(
      `console.error: ${args
        .map((a) => (a && a.message) || String(a))
        .join(' ')
        .slice(0, 500)}`
    )
    consoleError(...args)
  }

  // ---- Scrolling as in Electron ----------------------------------------------------------------
  // Current Chrome answers scrollIntoView(), scrollTo() and scrollBy() with a promise. The app runs
  // on Electron's older Chromium, where they answer nothing, and has effects that return that
  // answer (finance/months.tsx): React then takes the promise for a clean-up and the screen fails
  // with "destroy_ is not a function". Here they answer nothing again.
  if (typeof Element !== 'undefined') {
    for (const name of ['scrollIntoView', 'scrollTo', 'scrollBy', 'scroll']) {
      const real = Element.prototype[name]
      if (typeof real !== 'function') continue
      Element.prototype[name] = function (...args) {
        real.apply(this, args)
      }
    }
  }

  // ---- Nothing leaves the page ----------------------------------------------------------------
  // In the app a link to a website opens the person's browser. Here it opens nothing: every link
  // to another site and every window.open is a no-op, so the preview never sends anybody anywhere.
  if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
    document.addEventListener(
      'click',
      (e) => {
        const a = e.target && e.target.closest ? e.target.closest('a[href]') : null
        if (!a) return
        const href = a.getAttribute('href') || ''
        if (/^(https?:)?\/\//i.test(href) && new URL(a.href).origin !== window.location.origin) e.preventDefault()
        else if (/^(mailto|tel|x-apple\.systempreferences):/i.test(href)) e.preventDefault()
      },
      true
    )
    window.open = () => null
  }

  // ---- Frozen clock ------------------------------------------------------------------------
  // Date.now() and new Date() (no arguments) return the same local moment for the whole session;
  // timers (setTimeout, setInterval, requestAnimationFrame, performance.now) are left alone.

  const RealDate = window.Date
  const DEFAULT_NOW = '2026-10-05T08:40'
  function parseNow(raw) {
    if (!raw) return null
    const m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?)?$/.exec(raw.trim())
    if (m)
      return new RealDate(
        +m[1],
        +m[2] - 1,
        +m[3],
        +(m[4] || 0),
        +(m[5] || 0),
        +(m[6] || 0)
      ).getTime()
    const t = RealDate.parse(raw)
    return Number.isFinite(t) ? t : null
  }
  const FROZEN = parseNow(params.get('now')) ?? parseNow(DEFAULT_NOW)

  function PreviewDate(...args) {
    if (!new.target) return new RealDate(FROZEN).toString()
    return args.length === 0 ? new RealDate(FROZEN) : new RealDate(...args)
  }
  PreviewDate.prototype = RealDate.prototype
  PreviewDate.now = () => FROZEN
  PreviewDate.parse = RealDate.parse
  PreviewDate.UTC = RealDate.UTC
  Object.defineProperty(PreviewDate, 'name', { value: 'Date' })
  window.Date = PreviewDate

  // ---- Fixtures ----------------------------------------------------------------------------

  if (!window.__previewFixtures) {
    console.error('[preview] fixtures.js did not load; every list will be empty')
  }
  const F = window.__previewFixtures
    ? window.__previewFixtures.build({
        now: new RealDate(FROZEN),
        empty: EMPTY,
        taskDates: params.get('taskDates')
      })
    : {}

  const clone = (v) => (v === undefined ? v : JSON.parse(JSON.stringify(v)))

  // Calls still answering; __preview.settled() waits for this to stay at zero.
  let pending = 0
  let lastActivity = RealDate.now()
  function track(promise) {
    pending++
    lastActivity = RealDate.now()
    const done = () => {
      pending--
      lastActivity = RealDate.now()
    }
    promise.then(done, done)
    return promise
  }
  // Answers come back a tick later, as over IPC.
  const ok = (v) => track(new Promise((r) => setTimeout(() => r(clone(v)), 0)))
  const wait = (ms, v) => track(new Promise((r) => setTimeout(() => r(clone(v)), ms)))
  const dbNow = () => new RealDate(FROZEN).toISOString().slice(0, 19).replace('T', ' ')
  let seq = 0
  const newId = (prefix) => `${prefix}-preview-${++seq}`

  // ---- Event bus behind every on* subscription -----------------------------------------------

  const listeners = new Map()
  function subscribe(channel, cb) {
    if (typeof cb !== 'function') return () => {}
    if (!listeners.has(channel)) listeners.set(channel, new Set())
    listeners.get(channel).add(cb)
    return () => {
      const set = listeners.get(channel)
      if (set) set.delete(cb)
    }
  }
  // The chat callbacks receive (payload, sessionId) or (sessionId); preload passes null when absent.
  const ARITY = {
    'chat:chunk': 2,
    'chat:tool-call': 2,
    'chat:status': 2,
    'chat:waiting-approval': 2,
    'chat:done': 1
  }
  function fire(channel, ...args) {
    const set = listeners.get(channel)
    const n = ARITY[channel]
    if (n) while (args.length < n) args.push(null)
    if (!set || set.size === 0) {
      console.info('[preview] fire: nothing listens on', channel)
      return 0
    }
    for (const cb of [...set]) {
      try {
        cb(...args)
      } catch (err) {
        console.error('[preview] listener for', channel, 'threw', err)
      }
    }
    return set.size
  }
  const on = (channel) => (cb) => subscribe(channel, cb)

  // ---- Theme ---------------------------------------------------------------------------------

  // Without ?theme the app is in 'auto', which follows the system appearance (prefers-color-scheme).
  const systemTheme = () =>
    window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches
      ? 'dark'
      : 'light'
  let themeSource = THEME_PARAM || 'auto'
  let theme = THEME_PARAM || systemTheme()

  // ---- Mutable state the screens read back ---------------------------------------------------

  const S = {
    briefing: clone(F.briefing || null),
    completedKeys: clone(F.completedKeys || []),
    focus: clone(F.focus || null),
    emails: clone(F.emails || []),
    tasks: clone(F.taskList || []),
    approvals: clone(F.approvals || []),
    deadlines: clone(F.deadlines || { ok: true, today: '', active: [], closed: [] }),
    chats: clone(F.chats || []),
    chatMessages: clone(F.chatMessages || {}),
    currentChat: F.currentChat || null,
    freudChats: clone(F.freudChats || []),
    freudMessages: clone(F.freudMessages || {}),
    currentFreud: F.currentFreud || null,
    automations: clone(F.automations || []),
    skills: clone(F.skills || []),
    goals: clone(F.goals || []),
    agents: clone(F.agents || []),
    settings: clone(F.settings || {}),
    context: F.agentContext || '',
    threads: clone(F.linkedinThreads || []),
    projects: clone(F.studioProjects || []),
    studioArchived: clone(F.studioArchived || {}),
    insights: clone(F.behaviorInsights || null),
    accounts: clone(F.accounts || {}),
    ai: clone(F.aiStatus || null),
    sky: clone(F.peopleSky || { people: [], reading: null, problem: '', hidden: 0, connected: true, me: '' }),
    inbox: clone(F.linkedinInbox || []),
    transcripts: clone(F.transcriptItems || []),
    transcriptServices: clone(F.transcriptServices || { granola: { connected: false }, wispr: { connected: false } }),
    finance: clone(F.financeView || null),
    suggestions: clone(F.suggestions || []),
    memory: clone(F.memoryRows || []),
    openAtLogin: true
  }

  const said = (value) => ok({ ok: true, value })
  const today = () => ymd(new RealDate(FROZEN))
  const taskAnswer = () => ({ ok: true, today: today(), tasks: S.tasks })
  // Every change to the list reaches Today and Plan, as tasks:updated does.
  const tasksChanged = () => {
    setTimeout(() => fire('tasks:updated'), 0)
    return ok(taskAnswer())
  }
  const peopleChanged = () => setTimeout(() => fire('people:updated'), 0)
  const inboxOf = (account) => ({
    emails: S.emails.filter((e) => (e.account || 'outlook') === (account || 'outlook')),
    fetchedAt: new RealDate(FROZEN - 4 * 60000).toISOString(),
    refreshing: false,
    error: null
  })
  // Today with the task list as it is now laid over the page that was written
  // (withLiveTasks in src/main/services/ai/briefing-live.ts): the list alone says which tasks are done.
  const tasksForToday = () => S.tasks.filter((t) => t.day && t.day <= today()).sort((a, b) => Number(a.completed) - Number(b.completed))
  function liveBriefing() {
    if (!S.briefing) return { briefing: null, completedKeys: [] }
    const now = today()
    const old = (S.briefing.sections.find((s) => s.type === 'tasks') || { items: [] }).items
    const tasks = tasksForToday()
    const items = tasks.map((t) => {
      const was = old.find((i) => i.sourceId === t.id)
      const due = !t.dueDate || t.dueDate > now ? '' : t.dueDate === now ? 'Due today' : `Was due ${new RealDate(t.dueDate + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' })}`
      return { title: was ? was.title : t.name, body: (was && was.body) || due, urgency: t.dueDate && t.dueDate <= now ? 'urgent' : 'normal', source: 'task', key: was ? was.key : t.name, sourceId: t.id }
    })
    const rest = S.briefing.sections.filter((s) => s.type !== 'tasks')
    return {
      briefing: Object.assign({}, S.briefing, { quiet: false, sections: items.length > 0 ? [...rest.slice(0, 2), { type: 'tasks', items }, ...rest.slice(2)] : rest }),
      completedKeys: [...S.completedKeys.filter((k) => !k.startsWith('tasks:')), ...items.filter((_, i) => tasks[i].completed).map((i) => 'tasks:' + i.key)]
    }
  }
  const financeAnswer = () => ok(S.finance ? { ok: true, view: S.finance } : { ok: false, error: 'No data' })

  function chatSummaryTouch(list, id, patch) {
    const c = list.find((x) => x.sessionId === id)
    if (c) Object.assign(c, patch)
  }

  function eventsBetween(start, end) {
    const all = F.weekEvents || []
    return all.filter((e) => {
      const day = e.startTime.slice(0, 10)
      if (e.isAllDay) {
        const last = e.endTime.slice(0, 10)
        return day <= end && last > start
      }
      return day >= start && day <= end
    })
  }
  function ymd(d) {
    const p = (n) => String(n).padStart(2, '0')
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
  }

  // A canned streamed reply, so typing into a chat shows the live states.
  function simulateReply(prefix, store, sessionKey, text) {
    const sid = sessionKey
    const reply = (prefix === 'freud' && F.freudReply) || F.cannedReply || 'Noted. (This is the browser preview; nothing was sent.)'
    const messages = (store[sid] = store[sid] || [])
    messages.push({
      id: newId('msg'),
      session_id: sid,
      role: 'user',
      content: text,
      tool_calls_json: null,
      created_at: dbNow()
    })
    const words = reply.split(/(?<= )/)
    const withSid = prefix === 'chat'
    setTimeout(
      () =>
        withSid ? fire('chat:status', { phase: 'reasoning', reasoningChars: 120 }, sid) : null,
      150
    )
    // Tony looks something up first; Freud only listens.
    setTimeout(() => (withSid ? fire('chat:tool-call', { toolName: 'search_emails', status: 'start' }, sid) : null), 250)
    setTimeout(() => (withSid ? fire('chat:tool-call', { toolName: 'search_emails', status: 'done', result: '3 emails' }, sid) : null), 650)
    setTimeout(() => (withSid ? fire('chat:status', { phase: 'generating' }, sid) : null), 700)
    words.forEach((w, i) =>
      setTimeout(() => fire(`${prefix}:chunk`, w, ...(withSid ? [sid] : [])), 750 + i * 35)
    )
    const doneAt = 800 + words.length * 35
    return new Promise((resolve) => {
      setTimeout(() => {
        messages.push({
          id: newId('msg'),
          session_id: sid,
          role: 'assistant',
          content: reply,
          tool_calls_json: null,
          created_at: dbNow()
        })
        fire(`${prefix}:done`, ...(withSid ? [sid] : []))
        resolve({ response: reply, sessionId: sid })
      }, doneAt)
    })
  }

  function deadlineAct(id, change) {
    const d = S.deadlines
    if (!d.ok) return ok(d)
    const all = [...d.active, ...d.closed]
    const item = all.find((x) => x.id === id)
    if (!item) return ok({ ok: false, error: 'No such deadline' })
    change(item)
    d.active = all.filter((x) => x.status === 'open' || x.status === 'suggested')
    d.closed = all.filter((x) => !(x.status === 'open' || x.status === 'suggested'))
    setTimeout(() => fire('deadlines:updated'), 0)
    return ok(d)
  }

  function decide(id) {
    const before = S.approvals.length
    S.approvals = S.approvals.filter((a) => a.id !== id)
    return before !== S.approvals.length
  }

  // The outreach message with this id, from the live fixtures.
  function findOutreachMessage(id) {
    const o = F.outreach
    if (!o) return null
    for (const list of Object.values(o.messages || {})) {
      const m = (list || []).find((x) => x.id === id)
      if (m) return m
    }
    return null
  }

  // ---- p47: the day follows the plain-screen actions (R1–R7) --------------------------------
  // All of these act on F.outreach.day; each does nothing when the day has no row for the id.

  const dayFirm = (contactId) => ((F.outreach && F.outreach.day && F.outreach.day.firms) || []).find((f) => f.contactId === contactId)
  const dayFirmId = (messageId) => ((F.outreach && F.outreach.day && F.outreach.day.firms) || []).find((f) => f.messageId === messageId)
  const dayNudge = (messageId) => ((F.outreach && F.outreach.day && F.outreach.day.nudges) || []).find((n) => n.messageId === messageId)
  const dayNow = () => new RealDate(FROZEN).toISOString()
  const markSent = (row) => {
    if (!row || row.sentAt != null) return
    row.sentAt = dayNow()
    if (F.outreach && F.outreach.day) F.outreach.day.sent += 1
  }
  const dropFirm = (contactId) => {
    const o = F.outreach
    if (!o || !o.day) return
    o.day.firms = o.day.firms.filter((f) => f.contactId !== contactId)
  }
  // p60 fix1 R3: the nudge's new status text comes from the contact's own text.
  const nudgeStatus = (contactId, step) => {
    const c = ((F.outreach && F.outreach.contacts) || []).find((x) => x.id === contactId)
    const text = c && c.status && typeof c.status.text === 'string' ? c.status.text : ''
    const withoutDue = text.replace(' · nudge due today', '')
    return { kind: 'contacted', text: step === 2 ? withoutDue + ' · nudge on 12 Oct' : withoutDue }
  }
  const dropNudge = (messageId) => {
    const o = F.outreach
    if (!o || !o.day) return
    o.day.nudges = o.day.nudges.filter((n) => n.messageId !== messageId)
  }
  // p55: a Sent log row for a message and its contact (R2–R3).
  const sentRow = (m) =>
    Object.assign(
      {
        messageId: m.id,
        contactId: m.contactId,
        firm: '',
        person: '',
        step: m.step,
        channel: m.channel,
        sentAt: m.sentAt,
        back: 'none',
        intent: '',
        nextAction: '',
        nextActionAt: null
      },
      (() => {
        const c = ((F.outreach && F.outreach.contacts) || []).find((x) => x.id === m.contactId)
        return c ? { firm: c.firm, person: c.person } : {}
      })()
    )
  const addSentRow = (m) => {
    const o = F.outreach
    if (!o) return
    if (!o.sentLog) o.sentLog = []
    o.sentLog.push(clone(sentRow(m)))
  }
  // p60 R1: a send touches the stored contact and every one of the contact's day rows.
  const contacted = (contactId, status) => {
    const o = F.outreach
    const c = ((o && o.contacts) || []).find((x) => x.id === contactId)
    if (!c) return
    const at = dbNow()
    c.stage = 'contacted'
    c.lastContactedAt = at
    if (c.firstContactedAt === null || c.firstContactedAt === undefined) c.firstContactedAt = at
    c.status = clone(status)
    for (const row of ((o && o.day && o.day.firms) || []).filter((f) => f.contactId === contactId))
      row.status = clone(status)
    for (const n of ((o && o.day && o.day.nudges) || []).filter((x) => x.contactId === contactId))
      n.status = clone(status)
  }
  const firmIds = () => (((F.outreach && F.outreach.day) || {}).firms || []).map((f) => f.contactId)
  const dayRowFor = (contact) =>
    Object.assign(
      { contactId: contact.id, firm: contact.firm, person: contact.person, role: contact.role, fit: contact.fit, messageId: null, sentAt: null },
      clone({ reach: contact.reach, status: contact.status })
    )
  // p61 R1: the message draftOne answers today, for the given channel. It stores nothing.
  // p64 R2: the letter opens with the first name and holds {{why_you}} until it is written.
  const letterFor = (contactId, channel) => {
    const c = ((F.outreach && F.outreach.contacts) || []).find((x) => x.id === contactId)
    const first = c && typeof c.person === 'string' && c.person.trim() !== '' ? c.person.trim().split(/\s+/)[0] : 'there'
    return {
      contactId,
      step: 0,
      channel: channel || 'email',
      subject: 'Seed round — a letter from the user',
      body: `Hi ${first},\n\n{{why_you}}\n\nthe user`,
      status: 'draft',
      lintJson: JSON.stringify({ ok: false, problems: ['unfilled slot: why_you'] }),
      scheduledAt: null,
      approvedAt: null,
      sentAt: null,
      graphMessageId: null,
      internetMessageId: null,
      error: null,
      createdAt: dbNow()
    }
  }
  // p64 T10: a person arriving reopens the contact's drafts so they carry the first name.
  const readdressDrafts = (contactId) => {
    const o = F.outreach
    const list = ((o && o.messages) || {})[contactId]
    if (!Array.isArray(list)) return
    for (const m of list)
      if (m && m.status === 'draft' && m.channel === 'email' && typeof m.body === 'string' && m.body.indexOf('Hi ') === 0)
        m.body = letterFor(contactId, m.channel).body
  }
  // p61 R2: a day firm row with no letter yet that can be reached gets its draft.
  // p64 R3: a firm that already has its step-0 draft for the row's channel keeps it.
  const letterForRow = (row) => {
    if (!row || row.messageId !== null) return
    const kind = row.reach && row.reach.kind
    if (!(kind === 'email' && row.reach.address) && !(kind === 'form' && typeof row.reach.address === 'string')) return
    const o = F.outreach
    const existing = (((o && o.messages) || {})[row.contactId] || []).find(
      (x) => x.step === 0 && x.channel === kind && x.status === 'draft'
    )
    if (existing) {
      row.messageId = existing.id
      return
    }
    const m = Object.assign(clone(letterFor(row.contactId, kind)), { id: newId('om') })
    if (!o.messages) o.messages = {}
    if (!o.messages[row.contactId]) o.messages[row.contactId] = []
    o.messages[row.contactId].push(clone(m))
    row.messageId = m.id
  }

  // ---- Studio's media ------------------------------------------------------------------------
  // The fixtures name every clip and track /__preview/media/<id>.mp4. The clips are in fixtures.js
  // as data (five small films of moving light) and become blob URLs here; the music is made on the
  // spot, a soft chord pad in a WAV. So the player has picture and sound with no file to fetch.

  const MEDIA_URL = /^\/__preview\/media\/([\w-]+)\.mp4$/
  const blobUrls = new Map()
  function clipBlob(id) {
    const data = ((window.__previewFixtures || {}).media || {})[id]
    if (!data) return null
    const bytes = atob(data.slice(data.indexOf(',') + 1))
    const buffer = new Uint8Array(bytes.length)
    for (let i = 0; i < bytes.length; i++) buffer[i] = bytes.charCodeAt(i)
    return new Blob([buffer], { type: 'video/mp4' })
  }
  // 48 seconds, 16 kHz, 8 bit, mono: four chords that come round, each note a few soft partials.
  function musicBlob(id) {
    const RATE = 16000
    const SECONDS = 48
    const tunes = {
      'q-music-jazz': { beat: 0.6, chords: [[146.8, 220, 261.6, 349.2], [98, 246.9, 293.7, 349.2], [130.8, 196, 246.9, 329.6], [110, 207.7, 277.2, 329.6]] },
      'q-music-guns': { beat: 0.48, chords: [[82.4, 123.5, 164.8, 246.9], [98, 146.8, 196, 246.9], [110, 164.8, 220, 261.6], [73.4, 110, 146.8, 220]] },
      'q-music-pop': { beat: 0.5, chords: [[130.8, 196, 261.6, 329.6], [196, 246.9, 293.7, 392], [220, 261.6, 329.6, 440], [174.6, 220, 261.6, 349.2]] },
      'q-music-ambient': { beat: 1, chords: [[110, 164.8, 220, 329.6], [87.3, 130.8, 174.6, 261.6], [130.8, 196, 261.6, 392], [98, 146.8, 196, 293.7]] }
    }
    const tune = tunes[id]
    if (!tune) return null
    const n = RATE * SECONDS
    const wav = new Uint8Array(44 + n)
    const view = new DataView(wav.buffer)
    const text = (at, word) => [...word].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)))
    text(0, 'RIFF')
    view.setUint32(4, 36 + n, true)
    text(8, 'WAVEfmt ')
    view.setUint32(16, 16, true)
    view.setUint16(20, 1, true)
    view.setUint16(22, 1, true)
    view.setUint32(24, RATE, true)
    view.setUint32(28, RATE, true)
    view.setUint16(32, 1, true)
    view.setUint16(34, 8, true)
    text(36, 'data')
    view.setUint32(40, n, true)
    const bar = tune.beat * 8
    for (let i = 0; i < n; i++) {
      const time = i / RATE
      const chord = tune.chords[Math.floor(time / bar) % tune.chords.length]
      const inBar = time % bar
      const inBeat = time % tune.beat
      // the chord swells in and out with the bar; the root is plucked on every beat
      const swell = Math.min(1, inBar / 0.4) * Math.min(1, (bar - inBar) / 0.4)
      let v = 0
      for (let k = 1; k < chord.length; k++) v += Math.sin(2 * Math.PI * chord[k] * time) * 0.16 + Math.sin(4 * Math.PI * chord[k] * time) * 0.03
      v = v * swell + Math.sin(2 * Math.PI * chord[0] * time) * 0.3 * Math.exp(-inBeat * 5)
      wav[44 + i] = 128 + Math.round(Math.max(-1, Math.min(1, v)) * 110)
    }
    return new Blob([wav], { type: 'audio/wav' })
  }
  function mediaUrl(url) {
    const m = typeof url === 'string' ? MEDIA_URL.exec(url) : null
    if (!m || typeof URL === 'undefined' || !URL.createObjectURL) return url
    if (!blobUrls.has(m[1])) {
      const blob = clipBlob(m[1]) || musicBlob(m[1])
      blobUrls.set(m[1], blob ? URL.createObjectURL(blob) : url)
    }
    return blobUrls.get(m[1])
  }
  /** A copy of a project, a timeline or a media list with every preview URL made playable. */
  function playable(value) {
    return JSON.parse(JSON.stringify(value === undefined ? null : value), (key, v) => (key === 'url' ? mediaUrl(v) : v))
  }
  const answerPlayable = (v) => track(new Promise((r) => setTimeout(() => r(playable(v)), 0)))

  // ---- The API, namespace by namespace (same order as src/preload/index.ts) -----------------

  const api = {
    briefing: {
      generate: () => {
        fire('briefing:progress', "Reading this morning's mail")
        setTimeout(() => fire('briefing:progress', 'Checking this week'), 300)
        setTimeout(() => fire('briefing:progress', 'Writing the briefing'), 600)
        if (EMPTY || !F.briefing) return wait(900, {})
        S.briefing = Object.assign(clone(F.briefing), { generatedAt: dbNow() })
        return wait(900, { briefing: S.briefing })
      },
      latest: () => ok(EMPTY ? { briefing: null, completedKeys: [] } : liveBriefing()),
      history: () =>
        ok({
          briefings: F.briefingHistory || [],
          completedCounts: F.briefingCompletedCounts || {}
        }),
      toggleComplete: (itemKey, source) => {
        // A task is ticked in the list itself; Today only shows it.
        const row = source === 'task' ? ((liveBriefing().briefing || { sections: [] }).sections.find((s) => s.type === 'tasks') || { items: [] }).items.find((x) => 'tasks:' + x.key === itemKey) : null
        const task = row && S.tasks.find((t) => t.id === row.sourceId)
        if (task) {
          task.completed = !task.completed
          if (S.focus && S.focus.itemKey === itemKey) S.focus.doneAt = task.completed ? dbNow() : null
          setTimeout(() => fire('tasks:updated'), 0)
          return ok({ completedKeys: liveBriefing().completedKeys })
        }
        const i = S.completedKeys.indexOf(itemKey)
        if (i >= 0) S.completedKeys.splice(i, 1)
        else S.completedKeys.push(itemKey)
        // Main ticks today's one thing with the row it came from.
        if (S.focus && S.focus.itemKey === itemKey) S.focus.doneAt = i >= 0 ? null : dbNow()
        return ok({ completedKeys: liveBriefing().completedKeys })
      },
      focus: () => ok({ focus: EMPTY ? null : S.focus }),
      setFocus: (input) => {
        S.focus = {
          day: S.focus ? S.focus.day : '',
          title: String(input.title || '').trim(),
          why: input.why || '',
          source: input.source,
          itemKey: input.itemKey || null,
          sourceId: input.sourceId || null,
          chosenBy: 'user',
          doneAt: null
        }
        return ok({ focus: S.focus })
      },
      focusDone: (done) => {
        if (S.focus) S.focus.doneAt = done ? dbNow() : null
        return ok({ focus: S.focus })
      },
      restart: () => ok(null),
      restartStart: () => ok({}),
      restartSkip: () => ok(undefined),
      onProgress: on('briefing:progress'),
      onUpdated: on('briefing:updated')
    },

    emails: {
      fetch: (account) => wait(120, inboxOf(account)),
      cached: (account) => ok(inboxOf(account)),
      onUpdated: on('emails:updated'),
      approveDraft: (draftId, content) => {
        const e = S.emails.find((x) => x.draft && x.draft.id === draftId)
        if (e) Object.assign(e.draft, { content, status: 'approved' })
        return ok({ success: true })
      },
      send: (draftId) => {
        const e = S.emails.find((x) => x.draft && x.draft.id === draftId)
        if (e) e.draft.status = 'sent'
        return wait(400, { success: true })
      },
      rejectDraft: (draftId) => {
        const e = S.emails.find((x) => x.draft && x.draft.id === draftId)
        if (e) e.draft.status = 'rejected'
        return ok({ success: true })
      },
      generateDraft: (emailId) => {
        const e = S.emails.find((x) => x.id === emailId)
        if (!e) return ok({ error: 'Email not found' })
        const draft = (F.makeDraft && F.makeDraft(e)) || null
        if (draft) e.draft = draft
        return wait(700, draft ? { draft } : { error: 'Could not draft a reply' })
      },
      markRead: (emailId, isRead) => {
        const e = S.emails.find((x) => x.id === emailId)
        if (e) e.isRead = !!isRead
        return ok({ success: true })
      },
      archive: (emailId) => {
        S.emails = S.emails.filter((x) => x.id !== emailId)
        return ok({ success: true })
      },
      getById: (emailId) =>
        ok({ email: (F.allEmails || S.emails).find((x) => x.id === emailId) || null }),
      findBySubject: (subject) => {
        const s = String(subject || '')
          .toLowerCase()
          .replace(/^(re|sv|fw|fwd):\s*/i, '')
        const hit = (F.allEmails || S.emails).find((x) => x.subject.toLowerCase().includes(s))
        return ok({ email: hit || null })
      },
      resolve: ({ emailId } = {}) =>
        ok({ email: (F.allEmails || S.emails).find((x) => x.id === emailId) || S.emails[0] || null, via: 'cache' })
    },

    schedule: {
      today: () => {
        const start = new RealDate(FROZEN)
        const next = new RealDate(start.getFullYear(), start.getMonth(), start.getDate() + 1)
        return wait(100, { events: eventsBetween(ymd(start), ymd(next)), timezone: F.timezone })
      },
      range: (startDate, endDate) => {
        const okDate = (d) => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d)
        if (!okDate(startDate) || !okDate(endDate) || endDate < startDate) {
          return ok({
            error: 'startDate and endDate must be YYYY-MM-DD, start before end',
            events: []
          })
        }
        return wait(100, { events: eventsBetween(startDate, endDate), timezone: F.timezone })
      },
      calendars: () => ok({ calendars: F.calendars || [], self: F.selfAddress || null }),
      eventContext: (eventId) => {
        const known = (F.eventContexts || {})[eventId]
        return wait(
          250,
          {
            ok: true,
            context: known || {
              agenda: null,
              organizer: null,
              people: [],
              emails: [],
              recaps: [],
              prepNote: null
            }
          }
        )
      },
      setTravel: () => ok({}),
      prepNow: () => wait(1200, { ok: true, prepNote: F.eventPrepNote || 'A short prep note.' }),
      createEvent: () => ok({ success: true, eventId: newId('evt') }),
      updateEvent: () => ok({ success: true }),
      deleteEvent: () => ok({ success: true }),
      onConflicts: on('schedule:conflicts-detected')
    },

    tasks: {
      list: () => ok(taskAnswer()),
      add: (task) => {
        const t = task || {}
        if (typeof t.name !== 'string' || !t.name.trim()) return ok({ ok: false, error: 'Write something first.' })
        S.tasks.push(Object.assign({ id: newId('task'), notes: '', project: '', dueDate: '', day: today(), minutes: null, steps: [], tags: [], completed: false }, t, { name: t.name.trim() }))
        return tasksChanged()
      },
      update: (id, change) => {
        const t = S.tasks.find((x) => x.id === id)
        if (t) Object.assign(t, change || {})
        return tasksChanged()
      },
      complete: (id, done) => {
        const t = S.tasks.find((x) => x.id === id)
        if (t) t.completed = done !== false
        return tasksChanged()
      },
      delete: (id) => {
        S.tasks = S.tasks.filter((x) => x.id !== id)
        return tasksChanged()
      },
      fromNote: (note) => {
        const lines = String(note || '').split(/\n|[.;]\s/).map((l) => l.trim()).filter(Boolean).slice(0, 6)
        if (lines.length === 0) return ok({ ok: false, error: 'Write something first.' })
        for (const name of lines) S.tasks.push({ id: newId('task'), name, notes: '', project: '', dueDate: '', day: today(), minutes: 15, steps: [], tags: [], completed: false })
        return wait(900, taskAnswer()).then((r) => (fire('tasks:updated'), r))
      },
      steps: (id) => {
        const t = S.tasks.find((x) => x.id === id)
        if (!t) return ok({ ok: false, error: 'That task is no longer on the list.' })
        t.steps = ['Open what you need for it', 'Do the first part, ten minutes at most', 'Finish it and tick it off'].map((title) => ({ title, done: false }))
        return wait(900, taskAnswer()).then((r) => (fire('tasks:updated'), r))
      },
      onUpdated: on('tasks:updated')
    },

    // The mailboxes: signing out takes the row out of the menu, signing in brings it back.
    accounts: (() => {
      const tell = () => setTimeout(() => fire('accounts:updated', clone(S.accounts)), 0)
      const addresses = clone(F.accounts || {})
      const set = (account, connected) => {
        const a = S.accounts[account]
        if (!a) return ok({ error: 'That mailbox is not known.' })
        a.connected = connected
        a.address = connected ? (addresses[account] || {}).address || null : null
        const left = ['outlook', 'gmail'].filter((x) => S.accounts[x].connected)
        S.accounts.main = left.includes(S.accounts.main) ? S.accounts.main : left[0] || null
        tell()
        return wait(connected ? 500 : 0, { success: true })
      }
      return {
        status: () => ok(S.accounts),
        signIn: (account) => set(account, true),
        signOut: (account) => set(account, false),
        deleteEverything: () => ok({ error: 'This is a demo with invented data: there is nothing of yours to delete.' }),
        choose: (change) => {
          const c = change || {}
          if (c.main === 'outlook' || c.main === 'gmail') S.accounts.main = c.main
          if (typeof c.busyInBoth === 'boolean') S.accounts.busyInBoth = c.busyInBoth
          tell()
          return ok({ success: true })
        },
        onUpdated: on('accounts:updated')
      }
    })(),

    setup: {
      status: () => ok({ needed: false, founderFirstName: 'Alex', features: { studio: true, linkedin: true } }),
      finish: () => ok({ ok: true })
    },

    // The models: the one on this Mac is ready. A key is never checked anywhere.
    ai: (() => {
      const push = () => setTimeout(() => fire('ai:status', clone(S.ai)), 0)
      const now = () => (S.ai.prefersCloud && S.ai.hasKey ? 'cloud' : S.ai.mac.download.state === 'ready' ? 'mac' : S.ai.hasKey ? 'cloud' : null)
      const change = (fn) => {
        fn()
        S.ai.hasKey = S.ai.savedKeys.length > 0
        if (!S.ai.savedKeys.includes(S.ai.activeKey)) S.ai.activeKey = S.ai.savedKeys[0] || null
        S.ai.now = now()
        push()
        return ok(undefined)
      }
      return {
        status: () => ok(S.ai),
        download: () => change(() => (S.ai.mac.download = { state: 'ready' })),
        cancelDownload: () => ok(undefined),
        preferCloud: (on) => change(() => (S.ai.prefersCloud = on === true)),
        setKey: (provider, key, agreed) => {
          if (typeof key !== 'string' || key.trim().length < 8) return ok({ ok: false, error: 'That does not look like a key.' })
          if (agreed !== true) return ok({ ok: false, error: 'Tick the box first: without it nothing may go online.' })
          change(() => {
            if (!S.ai.savedKeys.includes(provider)) S.ai.savedKeys.push(provider)
            S.ai.activeKey = provider
          })
          return wait(500, { ok: true, key: { remaining: null } })
        },
        useKey: (provider) => change(() => S.ai.savedKeys.includes(provider) && (S.ai.activeKey = provider)),
        keyInfo: (provider) => ok(S.ai.savedKeys.includes(provider) ? { ok: true, key: { remaining: null } } : { ok: false, error: 'No key yet.' }),
        clearKey: (provider) => change(() => (S.ai.savedKeys = S.ai.savedKeys.filter((p) => p !== provider))),
        onStatus: on('ai:status')
      }
    })(),

    health: {
      status: () =>
        ok(
          F.health || {
            outlook: true,
            things3: true,
            apiKey: true,
            lastBriefing: null,
            dailyCost: 0
          }
        )
    },

    auth: {
      microsoftSignIn: () => ok({ success: true }),
      microsoftStatus: () => ok({ configured: true, connected: true }),
      microsoftSignOut: () => ok({ configured: true, connected: false })
    },

    settings: {
      openAtLogin: (next) => {
        if (typeof next === 'boolean') S.openAtLogin = next
        return ok(S.openAtLogin)
      },
      get: () => ok(S.settings),
      update: (patch) => {
        Object.assign(S.settings, patch || {})
        return ok({ success: true })
      },
      getContext: () => ok({ content: S.context }),
      saveContext: (content) => {
        S.context = String(content || '')
        return ok({ success: true })
      },
      resetContext: () => {
        S.context = F.agentContext || ''
        return ok({ content: S.context })
      },
      proposedUpdates: () => wait(600, { updates: F.proposedUpdates || null }),
      testLocalLLM: () => wait(500, F.testLocalLLM || { ok: true }),
      usage: () => ok(F.usage),
      mcpStatus: () => ok({ servers: F.mcpServers || [] }),
      exportTrajectories: () =>
        wait(400, {
          ok: true,
          outPath: '/tmp/tony-preview/trajectories.jsonl',
          sessionsWritten: 12,
          sessionsSkipped: 3
        })
    },

    chat: {
      send: (message) => {
        let sid = S.currentChat
        if (!sid) {
          sid = newId('chat')
          S.currentChat = sid
        }
        if (!S.chats.find((c) => c.sessionId === sid)) {
          S.chats.unshift({
            sessionId: sid,
            firstUserMessage: String(message),
            title: null,
            pinned: false,
            archived: false,
            lastMessageAt: dbNow(),
            messageCount: 0
          })
        }
        chatSummaryTouch(S.chats, sid, { lastMessageAt: dbNow() })
        return simulateReply('chat', S.chatMessages, sid, String(message))
      },
      history: () =>
        ok({
          messages: S.currentChat ? S.chatMessages[S.currentChat] || [] : [],
          sessionId: S.currentChat,
          live: null,
          running: false
        }),
      clear: () => {
        S.currentChat = newId('chat')
        S.chatMessages[S.currentChat] = []
        return ok({ sessionId: S.currentChat })
      },
      goOn: () => ok({ response: '', sessionId: S.currentChat }),
      stop: () => ok({ stopped: false }),
      listChats: () => ok({ chats: S.chats }),
      loadChat: (id) => {
        if (!S.chatMessages[id] && !S.chats.find((c) => c.sessionId === id))
          return ok({ error: 'Not a chat conversation' })
        S.currentChat = id
        return ok({ sessionId: id, messages: S.chatMessages[id] || [] })
      },
      newChat: () => {
        S.currentChat = newId('chat')
        S.chatMessages[S.currentChat] = []
        return ok({ sessionId: S.currentChat })
      },
      updateChat: (id, patch) => {
        chatSummaryTouch(S.chats, id, patch || {})
        return ok({ ok: true })
      },
      reorderChats: (orderedIds) => {
        const ids = Array.isArray(orderedIds) ? orderedIds : []
        S.chats.sort((a, b) => {
          const ia = ids.indexOf(a.sessionId)
          const ib = ids.indexOf(b.sessionId)
          return (ia < 0 ? 1e9 : ia) - (ib < 0 ? 1e9 : ib)
        })
        return ok({ ok: true, placed: ids.length })
      },
      deleteChat: (id) => {
        const n = (S.chatMessages[id] || []).length
        S.chats = S.chats.filter((c) => c.sessionId !== id)
        delete S.chatMessages[id]
        if (S.currentChat === id) S.currentChat = S.chats.length ? S.chats[0].sessionId : null
        return ok({
          ok: true,
          messages: n,
          forgotten: { signals: 0, approvals: 0, pausedLoops: 0, lessons: 0, receipts: 0 },
          sessionId: S.currentChat
        })
      },
      onChunk: on('chat:chunk'),
      onToolCall: on('chat:tool-call'),
      onDone: on('chat:done'),
      onWaitingApproval: on('chat:waiting-approval'),
      onStatus: on('chat:status')
    },

    agent: {
      pendingApprovals: () => ok(S.approvals),
      approve: (id) => ok(decide(id) ? { success: true } : { error: 'Approval not found' }),
      reject: (id) => ok(decide(id) ? { success: true } : { error: 'Approval not found' }),
      approveMany: (ids) => {
        const list = Array.isArray(ids) ? ids : []
        const failed = []
        let done = 0
        for (const id of list) {
          if (decide(id)) done++
          else failed.push({ id, error: 'Approval not found (already decided?)' })
        }
        return ok({ done, failed })
      },
      rejectMany: (ids) => api.agent.approveMany(ids),
      sessions: () => ok(F.sessions || []),
      stopSession: () => ok({ stopped: true }),
      sessionActions: (id) => wait(150, (F.sessionActions || {})[id] || []),
      runNow: () =>
        wait(1200, {
          success: true,
          sessionId: newId('session'),
          summary: 'Nothing new since the morning sweep.'
        }),
      clearActivity: () =>
        ok({ deleted: { agent_sessions: 0, agent_actions: 0, approval_queue: 0 } }),
      onActivity: on('agent:activity')
    },

    goals: {
      list: () => ok({ goals: S.goals }),
      update: (id, updates) => {
        const g = S.goals.find((x) => x.id === id)
        if (g) Object.assign(g, updates || {})
        return ok({ success: true })
      }
    },

    meetings: {
      list: () => wait(120, { meetings: F.meetings || [] })
    },

    skills: {
      list: () => ok({ skills: S.skills }),
      toggle: (id, enabled) => {
        const s = S.skills.find((x) => x.id === id)
        if (s) s.enabled = enabled ? 1 : 0
        return ok({ success: true })
      },
      create: () => ok({ success: true }),
      delete: (id) => {
        S.skills = S.skills.filter((x) => x.id !== id)
        return ok({ success: true })
      }
    },

    agents: {
      list: () => ok({ agents: S.agents }),
      toggle: (id, enabled) => {
        const a = S.agents.find((x) => x.id === id)
        if (a) a.enabled = enabled ? 1 : 0
        return ok({ success: true })
      },
      messages: () => ok({ messages: [] })
    },

    automations: {
      list: () => said(S.automations),
      // As ruleFrom() in services/agent/plain-rules.ts makes it.
      add: (a) => {
        const text = a && typeof a.text === 'string' ? a.text.trim() : ''
        if (!text) return ok({ ok: false, error: 'Write what Tony should do.' })
        const [, h, m] = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(a.time) || []
        if (!h) return ok({ ok: false, error: 'Choose a time.' })
        const days = { day: '* * *', weekday: '* * 1-5', week: `* * ${a.day}`, month: `${a.day} * *` }[a.every]
        if (!days) return ok({ ok: false, error: 'Choose how often.' })
        const plain = a.what === 'task' || a.what === 'remind'
        S.automations.push({
          id: newId('rule'),
          name: text.length > 80 ? `${text.slice(0, 79)}…` : text,
          description: '',
          trigger_type: 'schedule',
          trigger_config: JSON.stringify({ cron: `${Number(m)} ${Number(h)} ${days}` }),
          action_agent: plain ? a.what : 'coordinator',
          action_prompt: text,
          requires_approval: !plain && a.askFirst !== false ? 1 : 0,
          enabled: 1,
          last_fired_at: null,
          fire_count: 0,
          created_at: dbNow()
        })
        return said(undefined)
      },
      enable: (id, enabled) => {
        const r = S.automations.find((x) => x.id === id)
        if (r) r.enabled = enabled ? 1 : 0
        return ok({ ok: true })
      },
      delete: (id) => {
        S.automations = S.automations.filter((x) => x.id !== id)
        return ok({ ok: true })
      },
      suggestions: () =>
        said({ suggestions: S.suggestions, growth: F.growth || { since: null, finished: 0, people: 0, remembered: 0, meetings: 0 } }),
      // A yes does what the offer says; either answer takes it off the list for good.
      answer: (key, yes) => {
        const offer = S.suggestions.find((x) => x.key === key)
        S.suggestions = S.suggestions.filter((x) => x.key !== key)
        if (offer && yes === true && key.startsWith('steps:')) api.tasks.steps(key.slice(6))
        if (offer && yes === true && key.startsWith('repeat:')) {
          const name = (/“(.+)”/.exec(offer.title) || [])[1] || offer.title
          api.automations.add({ what: 'task', text: name, every: 'week', day: 1, time: '06:00', askFirst: false })
        }
        return said(undefined)
      }
    },

    transcripts: (() => {
      const updated = () => setTimeout(() => fire('transcripts:updated'), 0)
      const row = ({ id, source, title, startedAt, people, steps }) => ({ id, source, title, startedAt, people, steps })
      const keep = (title, text) => {
        if (String(text || '').trim().length < 20) return ok({ ok: false, error: 'There is too little text in it to read.' })
        const id = newId('tr')
        S.transcripts.unshift({ id, source: 'transcript', title, startedAt: new RealDate(FROZEN).toISOString(), people: [], steps: [], summary: '', transcript: String(text).trim() })
        updated()
        return said(id)
      }
      return {
        list: () => said({ items: S.transcripts.map(row), services: S.transcriptServices, syncing: false }),
        get: (id) => said(S.transcripts.find((x) => x.id === id) || null),
        connect: (service) => {
          if (S.transcriptServices[service]) S.transcriptServices[service] = { connected: true }
          updated()
          return wait(500, { ok: true, value: undefined })
        },
        disconnect: (service) => {
          if (S.transcriptServices[service]) S.transcriptServices[service] = { connected: false }
          updated()
          return said(undefined)
        },
        sync: () => wait(700, { ok: true, value: undefined }),
        addFile: (bytes, name) =>
          keep(String(name || 'Meeting').replace(/\.[^.]+$/, '').replace(/_+/g, ' '), bytes && bytes.length ? new TextDecoder().decode(bytes) : ''),
        addText: (title, text) => keep(String(title || '').trim() || 'Meeting', text),
        summarize: (id) => {
          const t = S.transcripts.find((x) => x.id === id)
          if (!t) return ok({ ok: false, error: 'This transcript is no longer here.' })
          t.summary = 'A short conversation about why the assistant runs on the laptop, and what it forgets: what it has not needed for a while.'
          t.steps = [{ text: 'Alex sends the link to the episode when it is out', added: false }]
          updated()
          return wait(1200, { ok: true, value: undefined })
        },
        takeStep: (id, text) => {
          const t = S.transcripts.find((x) => x.id === id)
          const step = t && t.steps.find((x) => x.text === text)
          if (step && !step.added) {
            step.added = true
            S.tasks.push({ id: newId('task'), name: text, notes: `From the meeting "${t.title}".`, project: '', dueDate: '', day: '', minutes: null, steps: [], tags: [], completed: false })
            fire('tasks:updated')
          }
          updated()
          return said(undefined)
        },
        remove: (id) => {
          S.transcripts = S.transcripts.filter((x) => x.id !== id)
          updated()
          return said(undefined)
        },
        onUpdated: on('transcripts:updated')
      }
    })(),

    // The night sky of people. Every change answers { ok, value } and tells the screens (people:updated).
    people: (() => {
      const find = (id) => S.sky.people.find((p) => p.id === id)
      const gone = () => ok({ ok: false, error: 'This person is no longer in the sky.' })
      const done = (value) => {
        peopleChanged()
        return said(value)
      }
      const closeOpen = (openId) => {
        for (const p of S.sky.people) if (p.open && p.open.id === openId) p.open = null
        const thread = S.inbox.find((c) => 'li:' + c.id === openId)
        if (thread) {
          thread.waiting = false
          setTimeout(() => fire('linkedin:updated'), 0)
        }
      }
      return {
        sky: () => said(S.sky),
        look: () => said(undefined),
        add: (name) => {
          const n = String(name || '').trim()
          if (!n) return ok({ ok: false, error: 'Write a name first.' })
          const id = 'n:' + n.toLowerCase()
          if (!find(id))
            S.sky.people.push({ id, name: n, who: `You added ${n.split(' ')[0]} yourself`, address: '', x: 0.5, y: 0.5, star: true, days: [], talk: [], from: [], with: [], added: true, open: null })
          return done(id)
        },
        talked: (id) => {
          const p = find(id)
          if (!p) return gone()
          if (p.days[0] !== 0) p.days.unshift(0)
          p.talk.unshift({ ago: 0, text: 'You talked', via: 'hand' })
          const hand = p.from.find((f) => f.via === 'hand')
          if (hand) hand.days.unshift(0)
          else p.from.unshift({ via: 'hand', days: [0], thread: '' })
          p.open = null
          return done(undefined)
        },
        notNow: (id) => {
          const p = find(id)
          if (!p) return gone()
          p.open = null
          const d = new RealDate(FROZEN)
          d.setDate(d.getDate() + 3)
          while (d.getDay() === 0 || d.getDay() === 6) d.setDate(d.getDate() + 1)
          return done(d.toLocaleDateString('en-GB', { weekday: 'long' }))
        },
        settle: (openId) => {
          closeOpen(String(openId || ''))
          return done(undefined)
        },
        toTask: (openId) => {
          const p = S.sky.people.find((x) => x.open && x.open.id === openId)
          if (!p) return ok({ ok: false, error: 'This step is already on your list.' })
          S.tasks.push({ id: newId('task'), name: p.open.what, notes: p.open.how + '.', project: '', dueDate: '', day: '', minutes: null, steps: [], tags: [], completed: false })
          for (const t of S.transcripts) for (const step of t.steps) if (step.text === p.open.what) step.added = true
          p.open = null
          fire('tasks:updated')
          fire('transcripts:updated')
          return done(undefined)
        },
        hide: (id) => {
          if (!find(id)) return gone()
          S.sky.people = S.sky.people.filter((p) => p.id !== id)
          S.sky.hidden += 1
          return done(undefined)
        },
        showHidden: () => {
          S.sky.hidden = 0
          return done(undefined)
        },
        freeTimes: () => said(F.freeTimes || []),
        write: (id, subject, text) => {
          const p = find(id)
          if (!p) return gone()
          if (!p.address) return ok({ ok: false, error: `Tony has no address for ${p.name}.` })
          if (!String(subject || '').trim()) return ok({ ok: false, error: 'Give it a subject first.' })
          if (!String(text || '').trim()) return ok({ ok: false, error: 'There is nothing in it yet.' })
          if (p.days[0] !== 0) p.days.unshift(0)
          p.talk.unshift({ ago: 0, text: String(subject).trim(), via: 'outlook' })
          p.open = null
          peopleChanged()
          return wait(500, { ok: true, value: undefined })
        },
        onUpdated: on('people:updated')
      }
    })(),

    // "Time to go" has its own small window (#leave); nothing is due in the preview.
    leave: {
      current: () => ok(null),
      answer: () => ok(undefined),
      onChanged: on('leave:changed')
    },

    freud: {
      send: (message) => {
        let sid = S.currentFreud
        if (!sid) {
          sid = newId('freud')
          S.currentFreud = sid
        }
        if (!S.freudChats.find((c) => c.sessionId === sid))
          S.freudChats.unshift({ sessionId: sid, firstUserMessage: String(message), title: null, pinned: false, archived: false, lastMessageAt: dbNow(), messageCount: 0 })
        chatSummaryTouch(S.freudChats, sid, { lastMessageAt: dbNow(), messageCount: (S.freudMessages[sid] || []).length + 2 })
        return simulateReply('freud', S.freudMessages, sid, String(message))
      },
      history: () =>
        ok({
          messages: S.currentFreud ? S.freudMessages[S.currentFreud] || [] : [],
          sessionId: S.currentFreud,
          live: null,
          running: false
        }),
      goOn: () => ok({ response: '', sessionId: S.currentFreud }),
      clear: () => {
        S.currentFreud = newId('freud')
        S.freudMessages[S.currentFreud] = []
        return ok({ sessionId: S.currentFreud })
      },
      sessions: () => ok({ sessions: F.freudSessions || [] }),
      sessionDetail: (id) =>
        ok({ session: (F.freudSessions || []).find((x) => x.id === id) || null }),
      profile: () =>
        ok({
          profile: F.freudProfile || {
            themes: {},
            barriers: {},
            distortions: {},
            insights: [],
            recentMood: []
          }
        }),
      listChats: () => ok({ chats: S.freudChats }),
      loadChat: (id) => {
        S.currentFreud = id
        return ok({ sessionId: id, messages: S.freudMessages[id] || [] })
      },
      newChat: () => {
        // A blank open chat is reused, as in the app.
        if (S.currentFreud && (S.freudMessages[S.currentFreud] || []).length === 0) return ok({ sessionId: S.currentFreud })
        S.currentFreud = newId('freud')
        S.freudMessages[S.currentFreud] = []
        return ok({ sessionId: S.currentFreud })
      },
      updateChat: (id, patch) => {
        chatSummaryTouch(S.freudChats, id, patch || {})
        return ok({ ok: true })
      },
      reorderChats: (orderedIds) => {
        const ids = Array.isArray(orderedIds) ? orderedIds : []
        S.freudChats.sort((a, b) => {
          const ia = ids.indexOf(a.sessionId)
          const ib = ids.indexOf(b.sessionId)
          return (ia < 0 ? 1e9 : ia) - (ib < 0 ? 1e9 : ib)
        })
        return ok({ ok: true, placed: ids.length })
      },
      deleteChat: (id) => {
        S.freudChats = S.freudChats.filter((c) => c.sessionId !== id)
        delete S.freudMessages[id]
        if (S.currentFreud === id) {
          S.currentFreud = newId('freud')
          S.freudMessages[S.currentFreud] = []
        }
        return ok({ ok: true, sessionId: S.currentFreud })
      },
      onChunk: on('freud:chunk'),
      onToolCall: on('freud:tool-call'),
      onDone: on('freud:done')
    },

    contextGraph: {
      snapshot: (filters) => {
        const g = F.graph || { nodes: [], edges: [] }
        const types =
          filters && Array.isArray(filters.nodeTypes) && filters.nodeTypes.length
            ? filters.nodeTypes
            : null
        const nodes = types ? g.nodes.filter((n) => types.includes(n.node_type)) : g.nodes
        const ids = new Set(nodes.map((n) => n.id))
        const edges = g.edges.filter((e) => ids.has(e.subject_id) && ids.has(e.object_id))
        return wait(150, { ok: true, nodes, edges })
      },
      nodeDetails: (nodeId) => {
        const d = F.graphNodeDetails ? F.graphNodeDetails(nodeId) : null
        return ok(d || { ok: false, error: 'Node not found' })
      },
      edges: (nodeId) => {
        const d = F.graphNodeDetails ? F.graphNodeDetails(nodeId) : null
        return ok({ ok: true, neighbors: d && d.ok ? d.neighbors : [] })
      },
      search: (query) => {
        const q = String(query || '').toLowerCase()
        // Like the real handler: search hits carry no source_type and no first_seen_at.
        const nodes = ((F.graph && F.graph.nodes) || [])
          .filter(
            (n) =>
              q &&
              (n.label.toLowerCase().includes(q) ||
                n.aliases.some((a) => a.toLowerCase().includes(q)))
          )
          .map((n) => ({
            id: n.id,
            slug: n.slug,
            label: n.label,
            node_type: n.node_type,
            aliases: n.aliases,
            mention_count: n.mention_count,
            last_seen_at: n.last_seen_at
          }))
        return ok({ ok: true, nodes })
      },
      edgeEvidence: (subjectId, objectId) =>
        ok(
          F.graphEdgeEvidence
            ? F.graphEdgeEvidence(subjectId, objectId)
            : { ok: true, endpoints: { subject: '', object: '' }, evidence: [] }
        ),
      merge: () => ok({ ok: true })
    },

    attachments: {
      saveImage: () => ok({ id: newId('img'), mediaType: 'image/png' }),
      saveDocument: (_bytes, name) =>
        ok({
          document: {
            id: newId('doc'),
            name: String(name || 'document.pdf'),
            pages: 3,
            chars: 5400
          }
        }),
      getImage: () => ok({ dataUrl: F.placeholderImage })
    },

    voice: {
      transcribe: () => wait(500, { ok: true, text: 'Thursday next week works, in the morning.' }),
      askMic: () => ok(false)
    },

    // Other AI apps: ?share=off shows the card switched off.
    share: (() => {
      let status = {
        enabled: params.get('share') !== 'off',
        running: params.get('share') !== 'off',
        claudeCodeCommand:
          'claude mcp add --scope user tony -- /usr/bin/nc -U "/Users/alex/Library/Application Support/Tony/mcp.sock"',
        clients: { 'claude-desktop': 'available', cursor: 'absent' }
      }
      return {
        status: () => ok(status),
        set: (enabled) => {
          status = { ...status, enabled: enabled === true, running: enabled === true }
          return ok(status)
        },
        connect: (client) => {
          status = { ...status, clients: { ...status.clients, [client]: 'connected' } }
          return ok({ ok: true, status })
        }
      }
    })(),

    // The Tony key. Its panel is this page at `#key` (a 560x380 window in the app):
    //   /?key=ready#key   ready (default) | writing | finish | rewrite | error | blocked
    // The Settings card follows ?keyStatus=on (default) | off | untrusted | nolisten | missing.
    key: (() => {
      const draft =
        'Hi Anna,\n\nThursday at 14:30 works well. I will bring the draft of the final report, and we can go through the budget then.\n\nAlex'
      const base = { phase: 'ready', app: 'Slack', mode: 'reply', replaces: false, text: draft, message: '' }
      const overlays = {
        ready: base,
        writing: { ...base, phase: 'writing', text: draft.slice(0, 41) },
        finish: { ...base, mode: 'finish', replaces: true },
        rewrite: { ...base, mode: 'rewrite', app: 'Outlook' },
        error: { ...base, phase: 'error', text: '', message: 'The local model is not reachable right now.' },
        blocked: { ...base, phase: 'blocked', text: '', message: 'This is a password field. The key stays out of it.' }
      }
      const on0 = {
        enabled: true,
        trigger: 'left-option',
        ignore: ['example.com'],
        paused: false,
        helper: 'ok',
        pane: 'System & App Protection Override',
        listedAs: 'Tony'
      }
      const statuses = {
        on: on0,
        off: { ...on0, enabled: false },
        untrusted: { ...on0, helper: 'untrusted' },
        nolisten: { ...on0, helper: 'nolisten' },
        missing: { ...on0, helper: 'missing' }
      }
      let status = statuses[params.get('keyStatus')] || on0
      let overlay = overlays[params.get('key')] || base
      const show = (next) => {
        overlay = next
        return fire('key:state', next)
      }
      return {
        status: () => ok(status),
        openSettings: () => ok(null),
        configure: (patch) => {
          status = { ...status, ...patch }
          return ok(status)
        },
        current: () => ok(overlay),
        change: (instruction, text) => {
          show({ ...overlay, phase: 'writing', text: '' })
          return wait(700, null).then(() => {
            show({ ...overlay, phase: 'ready', text: `${text}\n\n(${instruction})` })
          })
        },
        cancel: () => ok(null),
        insert: () => ok(null),
        onState: on('key:state')
      }
    })(),

    theme: {
      get: () => ok(theme),
      getSync: () => theme,
      getSource: () => ok(themeSource),
      set: (mode) => {
        themeSource = mode === 'dark' || mode === 'light' ? mode : 'auto'
        theme = themeSource === 'auto' ? systemTheme() : themeSource
        setTimeout(() => fire('theme:changed', theme), 0)
        return ok(undefined)
      },
      onChange: on('theme:changed')
    },

    // The four languages of the app; a choice in Settings reaches every screen (language:changed).
    language: (() => {
      let language = LANG_PARAM
      return {
        getSync: () => language,
        set: (next) => {
          if (!LANGUAGES.includes(next)) return ok(undefined)
          language = next
          setTimeout(() => fire('language:changed', next), 0)
          return ok(undefined)
        },
        onChange: on('language:changed')
      }
    })(),

    sky: {
      get: () => ok(F.skySnapshot || { fix: null, weather: null }),
      onUpdated: on('sky:updated')
    },

    // Money. Saving or marking a subscription changes the list; nothing is read from a disk here.
    finance: (() => {
      const words = (minor, currency) => {
        const swedish = currency === 'SEK'
        const whole = String(Math.floor(minor / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, swedish ? ' ' : ',')
        return `${whole}${swedish ? ',' : '.'}${String(minor % 100).padStart(2, '0')} ${currency}`
      }
      const retotal = () => {
        const perMonth = {}
        for (const sub of S.finance.active) {
          if (sub.trial || sub.amountMinor === null || !sub.currency || !sub.interval) continue
          perMonth[sub.currency] = (perMonth[sub.currency] || 0) + (sub.interval === 'yearly' ? sub.amountMinor / 12 : sub.amountMinor)
        }
        S.finance.totals = Object.keys(perMonth).sort().map((currency) => ({ currency, month: words(Math.round(perMonth[currency]), currency) }))
      }
      return {
        view: () => financeAnswer(),
        save: (key, form) => {
          if (!S.finance) return financeAnswer()
          const f = form || {}
          const name = String(f.name || '').trim()
          if (!name) return ok({ ok: false, error: 'Give it a name first.' })
          const minor = f.amount === '' || f.amount == null ? null : Math.round(Number(String(f.amount).replace(/\s/g, '').replace(',', '.')) * 100)
          if (minor !== null && !(minor >= 0)) return ok({ ok: false, error: 'Write the price as a number, like 99 or 14.50.' })
          const interval = f.interval === 'monthly' || f.interval === 'yearly' ? f.interval : null
          const currency = f.currency || null
          const patch = { name, amountMinor: minor, currency, amountLabel: minor === null || !currency ? '' : words(minor, currency), interval }
          const old = key ? S.finance.active.find((x) => x.key === key) : null
          if (old) Object.assign(old, patch)
          else
            S.finance.active.push(
              Object.assign(
                { key: name.toLowerCase(), nextDate: null, when: '', trial: false, soon: false, duplicate: false, emailId: null, file: null, away: null, lastDate: f.lastDate || null, lastSeen: f.lastDate ? 'today' : '', byHand: true },
                patch
              )
            )
          retotal()
          return financeAnswer()
        },
        mark: (key, state) => {
          if (!S.finance) return financeAnswer()
          const all = [...S.finance.active, ...S.finance.away]
          const sub = all.find((x) => x.key === key)
          if (!sub) return ok({ ok: false, error: 'That subscription is no longer here.' })
          sub.away = state === 'active' ? null : state
          S.finance.active = all.filter((x) => x.away === null)
          S.finance.away = all.filter((x) => x.away !== null)
          retotal()
          return financeAnswer()
        },
        lookOnMac: () =>
          wait(900, S.finance ? { ok: true, look: { read: 0, left: 0, found: 0, denied: [], onlineOnly: 0 }, view: S.finance } : { ok: false, error: 'No data' }),
        monthLook: (onNow) => {
          if (S.finance) S.finance.monthLook = { on: onNow === true, when: 'on 31 October' }
          return financeAnswer()
        },
        showFile: () => ok(true)
      }
    })(),

    behavior: {
      backfill: () =>
        wait(400, {
          ok: true,
          dryRun: false,
          sessionsProcessed: 0,
          unitsInserted: 0,
          segmentsSeen: 0
        }),
      embedBackfill: () =>
        wait(400, {
          ok: true,
          dryRun: false,
          unitsMissing: 0,
          embedded: 0,
          failed: 0,
          pipelineReady: true
        }),
      extractSession: () => ok({ ok: true, units: 0, segments: 0 }),
      stats: () => ok(F.behaviorStats || { totalUnits: 0, recent: [] }),
      clusterNow: () =>
        wait(600, {
          ok: true,
          unitsTotal: 412,
          unitsWithEmbedding: 412,
          kUsed: 6,
          centroidsMatched: 6,
          centroidsFresh: 0,
          clustersRelabeled: 0,
          clustersKept: 6,
          modelLabels: 0,
          heuristicLabels: 0,
          durationMs: 840
        }),
      listClusters: () => ok(F.behaviorClusters || []),
      getAnalysis: () => ok(F.behaviorAnalysis || { ok: true, source: 'cache' }),
      writeGraph: () => ok({ ok: true, clustersWritten: 6, unitsProcessed: 412, durationMs: 300 }),
      normalizeMoods: () =>
        ok({ ok: true, total: 0, cached: 0, heuristic: 0, modelCalls: 0, skipped: 0 }),
      heatmap: () => ok(F.behaviorHeatmap || { ok: true, cells: [], max_count: 0 }),
      moodTable: () => ok(F.behaviorMoodTable || { ok: true, rows: [] }),
      insights: () => ok(S.insights || { ok: true, insights: [], source: 'cache' }),
      pinInsight: (id) => {
        const i = S.insights && S.insights.insights && S.insights.insights.find((x) => x.id === id)
        if (i) i.pinned = true
        return ok({ ok: true })
      },
      unpinInsight: (id) => {
        const i = S.insights && S.insights.insights && S.insights.insights.find((x) => x.id === id)
        if (i) i.pinned = false
        return ok({ ok: true })
      },
      insightEvidence: (id) => {
        const i = S.insights && S.insights.insights && S.insights.insights.find((x) => x.id === id)
        if (!i) return ok({ ok: true, evidence: null })
        return ok({
          ok: true,
          evidence: {
            insight_id: i.id,
            cluster_label: i.cluster_label,
            axis_value: i.axis_value,
            n: i.n,
            span_days: i.span_days,
            lift: i.lift,
            unit_ids: i.unit_ids,
            earliest_at: i.earliest_at,
            latest_at: i.latest_at
          }
        })
      },
      userPatterns: () => wait(150, F.userPatterns || { ok: false, error: 'No data' }),
      report: (rangeDays) =>
        wait(150, F.behaviorReport ? { ok: true, report: F.behaviorReport(rangeDays === 7 || rangeDays === 30 ? rangeDays : 14) } : { ok: false, error: 'No data' })
    },

    userModel: {
      facts: () =>
        ok(F.userModelFacts || { ok: true, groups: [], total: 0, pinned: 0, rejected: 0 }),
      setState: () => ok({ ok: true, changed: true }),
      refresh: () => wait(400, { ok: true, written: 0, skipped: 0, pruned: 0 }),
      dumpPrompt: (purpose) =>
        ok({ ok: true, file: `/tmp/tony-preview/user-model-${purpose}.txt`, chars: 3120 }),
      openExport: () => ok({ ok: true })
    },

    memory: {
      summary: () =>
        ok(
          F.memorySummary || {
            ok: true,
            people: 0,
            topics: 0,
            projects: 0,
            tasks: 0,
            memories: 0,
            freudSessions: 0,
            chatsThisWeek: 0,
            emails: 0
          }
        ),
      list: (limit) => ok({ ok: true, rows: S.memory.slice(0, typeof limit === 'number' ? limit : 2000) }),
      forget: (input) => {
        const i = input || {}
        const before = S.memory.length
        S.memory = S.memory.filter((m) => !(m.scope === i.scope && m.category === i.category && m.key === i.key))
        return ok({ ok: true, erased: S.memory.length < before })
      }
    },

    // LinkedIn: the conversations as the model on this Mac sorted them. Links open nothing here.
    linkedin: {
      status: () => ok({ ok: true, waiting: S.inbox.filter((c) => c.waiting && (c.kind === null || c.kind === 'answer')).length }),
      list: () => ok({ ok: true, threads: S.inbox, connected: true, sorting: false }),
      check: () => wait(400, { ok: true, days: 30 }),
      settings: () => ok(undefined),
      done: (id) => {
        const c = S.inbox.find((x) => x.id === id)
        if (c) c.waiting = false
        for (const p of S.sky.people) if (p.open && p.open.id === 'li:' + id) p.open = null
        setTimeout(() => {
          fire('linkedin:updated')
          fire('people:updated')
        }, 0)
        return ok({ ok: true })
      },
      open: () => ok({ ok: true }),
      onUpdated: on('linkedin:updated')
    },

    studio: {
      render: () =>
        wait(800, {
          id: newId('video'),
          ok: false,
          error: 'Rendering to a file needs the app on your Mac. The preview above is the video.'
        }),
      list: () => ok(F.studioVideos || []),
      delete: () => ok({ ok: true }),
      reveal: () => ok({ ok: true }),
      composeMusic: () =>
        wait(600, { ok: false, error: 'Composing music needs the app on your Mac: the model that writes it runs there.' }),
      writeLyrics: () => wait(400, { ok: true, lyrics: F.studioLyrics || '' }),
      onMusicProgress: on('studio:musicgen-progress'),
      transcripts: () => ok(F.studioTranscripts || {}),
      transcribe: () =>
        wait(400, { ok: false, error: 'Hearing the words in a clip needs the app on your Mac.' }),
      onTranscribeProgress: on('studio:transcribe-progress'),
      // Newest change first, as the app's own list; the first one opens.
      projectsList: () => answerPlayable([...S.projects].sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : a.updatedAt > b.updatedAt ? -1 : 0))),
      projectCreate: (title, format) => {
        const p = F.makeStudioProject(title, format, dbNow())
        S.projects.unshift(p)
        return ok(p)
      },
      projectOpen: (id) => {
        const p = S.projects.find((x) => x.id === id)
        if (!p) return ok(null)
        const chats = clone((F.studioChats || {})[id] || [])
        return answerPlayable({
          project: p,
          messages: clone((F.studioMessages || {})[id] || []),
          archivedCount: (S.studioArchived[id] || []).length,
          conversationId: chats.length ? chats[0].sessionId : 'conv-' + id,
          chats
        })
      },
      chatList: (id) => ok({ chats: clone((F.studioChats || {})[id] || []) }),
      chatOpen: (id) => ok({ messages: clone((F.studioMessages || {})[id] || []) }),
      chatNew: (id) => ok({ conversationId: 'conv-' + id + '-new' }),
      cutout: () => ok({ ok: true, url: null }),
      onMatteProgress: on('studio:matte-progress'),
      projectPin: (id, pinned) => {
        const p = S.projects.find((x) => x.id === id)
        if (p) p.pinned = !!pinned
        return ok({ ok: !!p })
      },
      projectRestore: (id, messageId) => {
        const p = S.projects.find((x) => x.id === id)
        if (!p) return ok({ error: 'Video not found' })
        const message = {
          id: ++seq + 1000,
          role: 'assistant',
          content: 'Restored the version from ' + dbNow().slice(11, 16) + '.',
          createdAt: dbNow(),
          hasTimeline: true
        }
        p.updatedAt = dbNow()
        return ok(Object.assign({}, p, { message }))
      },
      chatArchived: (id) => ok(S.studioArchived[id] || []),
      projectSave: (id, patch) => {
        const p = S.projects.find((x) => x.id === id)
        if (!p) return ok({ error: 'No such project' })
        Object.assign(p, patch || {}, { updatedAt: dbNow() })
        return ok(p)
      },
      projectDelete: (id) => {
        S.projects = S.projects.filter((x) => x.id !== id)
        return ok({ ok: true })
      },
      chatSend: () =>
        wait(700, {
          ok: true,
          reply: 'In this demo I can only talk: the video stays as it is. In the app I cut, caption and score it on your Mac, and you watch it change.',
          timeline: null,
          messageId: ++seq
        }),
      chatClear: (id) => {
        const live = (F.studioMessages || {})[id] || []
        S.studioArchived[id] = (S.studioArchived[id] || []).concat(clone(live))
        F.studioMessages[id] = []
        return ok({ ok: true })
      },
      mediaPaths: (files) => Array.from(files || []).map((f) => `/preview/${f.name}`),
      mediaImport: () => ok({ imported: [], errors: [] }),
      mediaOpenDialog: () => ok({ imported: [], errors: [] }),
      mediaList: () => answerPlayable(F.studioMedia || []),
      mediaRemove: () => ok({ ok: true }),
      onImportProgress: on('studio:import-progress'),
      onProgress: on('studio:progress'),
      onDone: on('studio:done'),
      // What needs the Mac itself (files, camera, the models) says so, or answers nothing.
      pickOutput: () => ok(null),
      cover: () => ok(null),
      exportMusic: () => ok(null),
      renderUrl: () => ok({ ok: false, error: 'The finished video plays in the app, not in this demo.' }),
      voices: () => ok(F.studioVoices || []),
      voiceAdd: () => ok(null),
      readScript: () => wait(600, { ok: false, error: 'Reading a script aloud needs the app on your Mac.' }),
      tryVoice: () => wait(400, { ok: false, error: 'Reading a script aloud needs the app on your Mac.' }),
      onVoiceProgress: on('studio:voice-progress'),
      retakes: () => wait(400, { ok: true, proposals: [] }),
      chatStatus: () => ok({ running: false, projectId: null, title: null }),
      chatStop: () => ok({ stopped: false }),
      onChatFinished: on('studio:chat-finished'),
      chatUpdate: () => ok({ ok: true }),
      chatReorder: (_id, orderedIds) => ok({ ok: true, placed: Array.isArray(orderedIds) ? orderedIds.length : 0 }),
      chatDelete: () => ok({ ok: true, deleted: 0 }),
      askCamera: () => ok(false),
      recordStart: () => ok({ ok: false, error: 'Recording needs the app on your Mac.' }),
      recordChunk: () => ok({ ok: false, error: 'Recording needs the app on your Mac.' }),
      recordFinish: () => ok({ ok: false, error: 'Recording needs the app on your Mac.' }),
      recordCancel: () => ok({ ok: true }),
      tighten: () => wait(500, { ok: true, drops: [], skipped: 0 }),
      takes: () => answerPlayable({ takes: (F.studioMedia || []).filter((m) => m.kind === 'video' && /^Take /.test(m.name)), raw: [] }),
      takeImport: () => ok({ ok: false, error: 'Recording needs the app on your Mac.' }),
      takeDelete: () => ok({ ok: true }),
      writeScript: (request) =>
        wait(900, {
          ok: true,
          script:
            F.studioScript ||
            `${(request && request.topic) || 'Your topic'}.\n\nHere is the one thing I wish I had known a year ago.\n\nSay it once, show it once, and stop.`
        }),
      songLyrics: () => ok({ ok: true, lyrics: F.studioLyrics || '', heard: false }),
      lyricLines: () => ok({ ok: true, lines: [] }),
      modelsReady: () => ok({ music: true, voice: true }),
      stopJob: () => ok(undefined)
    },

    deadlines: {
      list: () => ok(S.deadlines),
      confirm: (id) =>
        deadlineAct(id, (d) => {
          d.status = 'open'
        }),
      dismiss: (id) =>
        deadlineAct(id, (d) => {
          d.status = 'dismissed'
        }),
      done: (id) =>
        deadlineAct(id, (d) => {
          d.status = 'done'
        }),
      reopen: (id) =>
        deadlineAct(id, (d) => {
          d.status = 'open'
        }),
      setDate: (id, dueDate) =>
        deadlineAct(id, (d) => {
          d.dueDate = dueDate
          d.dueLabel = dueDate
          d.status = 'open'
        }),
      onUpdated: on('deadlines:updated')
    },

    // Outreach (outreach-ux p12): reads serve the fixtures. `edit` and
    // `campaignsUpdate` change the fixtures (outreachEdit / outreachPatchCampaign);
    // the other writes answer a plausible value and change nothing.
    outreach: {
      campaignsList: () => ok({ ok: true, data: clone((F.outreach && F.outreach.campaign) ? [F.outreach.campaign] : []) }),
      campaignsCreate: (input) =>
        ok({ ok: true, data: clone((F.outreach && F.outreach.campaign) || (input || {})) }),
      // p79 R7: deleting the list empties it; campaignsList answers [] after.
      campaignsDelete: () => {
        if (F.outreach) F.outreach.campaign = null
        fire('outreach:updated')
        return ok({ ok: true, data: [] })
      },
      campaignsUpdate: (id, patch) =>
        ok({ ok: true, data: (F.outreach && F.outreach.campaign) ? window.__previewFixtures.outreachPatchCampaign(F.outreach, patch || {}) : Object.assign({}, clone((F.outreach && F.outreach.campaign) || {}), patch || {}) }),
      approve: (id) =>
        ok({ ok: true, data: Object.assign({}, clone(findOutreachMessage(id) || { id: id }), { status: 'approved', approvedAt: dbNow() }) }),
      skip: (id) => {
        if (dayNudge(id)) dropNudge(id) // R5: a nudge leaves the day
        fire('outreach:updated') // p55 R4
        return ok({ ok: true, data: Object.assign({}, clone(findOutreachMessage(id) || { id: id }), { status: 'skipped' }) })
      },
      sendTest: (id) => ok({ ok: true, data: { ok: true, internetMessageId: '<preview-test-' + id + '@seed.example.vc>' } }),
      // p109 R2: answers carry skrapp (false when the fixture has none); skrapp follows the key.
      keysSet: (name, key) =>
        ok({ ok: true, data: Object.assign({ skrapp: false }, clone((F.outreach && F.outreach.keys) || { verifier: false, hunter: false, verifierCredits: 120 }), name === 'skrapp' ? { skrapp: key !== '' } : name === 'verifier' ? { verifier: true, verifierCredits: 120 } : { hunter: true }) }),
      edit: (id, subject, body) => {
        const o = F.outreach
        const changed = o ? window.__previewFixtures.outreachEdit(o, id, subject, body) : null
        return ok({ ok: true, data: changed ? clone(changed) : { id: id, subject: subject || '', body: body || '' } })
      },
      contactsList: (campaignId) =>
        ok({ ok: true, data: clone((F.outreach && F.outreach.contacts) || []) }),
      contactDetail: (id) => {
        const o = F.outreach || {}
        const c = (o.contacts || []).find((x) => x.id === id)
        if (!c) return ok({ ok: false, error: 'No such contact' })
        return ok({
          ok: true,
          data: {
            contact: clone(c),
            messages: clone((o.messages || {})[id] || []),
            events: clone((o.events || {})[id] || []),
            research: null,
            suppression: null
          }
        })
      },
      contactUpdate: (id, patch) => {
        const c = ((F.outreach || {}).contacts || []).find((x) => x.id === id) // p61 R3
        if (!c) return ok({ ok: false, error: 'No such contact' })
        const wasNone =
          c.reach && c.reach.kind === 'none' && (c.reach.text || '') !== 'Nothing'
        const p = patch || {}
        Object.assign(c, p)
        readdressDrafts(id) // p64 T10: existing drafts pick up the first name
        if (wasNone) {
          const person = c.person || ''
          if (p.email) {
            c.reach = { kind: 'email', text: 'Email · ' + c.email, address: c.email, guessed: false }
            c.status = { kind: 'ready', text: 'Not contacted' }
          } else if (p.linkedinUrl && String(p.linkedinUrl).includes('/in/')) {
            c.reach = { kind: 'linkedin', text: 'LinkedIn · ' + person, address: c.linkedinUrl, guessed: false }
            c.status = { kind: 'ready', text: 'Not contacted' }
          } else if (person) {
            c.reach = { kind: 'none', text: 'No address for ' + person + ' yet', address: '', guessed: false }
            c.status = { kind: 'needs_contact', text: 'No address for ' + person + ' yet' }
          }
        }
        const row = dayFirm(id)
        if (row) {
          row.person = c.person
          row.role = c.role
          row.reach = clone(c.reach)
          row.status = clone(c.status)
          letterForRow(row) // p61 R2: now that it is reachable, the row gets its letter
        }
        fire('outreach:updated') // p55 R4
        return ok({ ok: true, data: clone(c) })
      },
      contactStage: (id, stage) => {
        if (stage === 'passed') dropFirm(id) // p47 R3: passing takes the firm off the day
        const c = ((F.outreach || {}).contacts || []).find((x) => x.id === id)
        if (c) c.stage = stage // p60 R4: the stored contact gets the stage
        if (stage === 'meeting' || stage === 'passed') {
          if (c) c.status = stage === 'meeting' ? { kind: 'meeting', text: 'Meeting' } : { kind: 'passed', text: 'Passed' }
          const o = F.outreach // p60 R4: both take the contact off day.replies
          if (o && o.day) o.day.replies = (o.day.replies || []).filter((r) => r.contactId !== id)
          // p64 R1: the contact's newest Sent row carries the result (mirrors main's outcome).
          if (o && Array.isArray(o.sentLog)) {
            const rows = o.sentLog.filter((r) => r.contactId === id)
            let newest = null
            for (const r of rows)
              if (newest === null || new Date(r.sentAt).getTime() >= new Date(newest.sentAt).getTime()) newest = r
            if (newest && stage === 'meeting' && newest.back !== 'bounced') {
              newest.back = 'meeting'
              newest.intent = ''
            } else if (newest && stage === 'passed' && newest.back === 'none') newest.back = 'passed'
          }
        }
        fire('outreach:updated') // p55 R4
        return ok({ ok: true, data: Object.assign({}, ((F.outreach || {}).contacts || []).find((x) => x.id === id) || {}, { stage }) })
      },
      importFile: () =>
        ok({
          ok: true,
          data: { created: 0, updated: 0, unchanged: 0, suppressed: 0, skipped: 0, layout: '', teamEdits: 0, cancelled: 0 }
        }),
      exportSheet: () => ok({ ok: true, data: 'firm,person,email\nHarborlight Ventures,Astrid Holm,astrid@harborlight.example.vc' }),
      overview: () => ok({ ok: true, data: clone((F.outreach && F.outreach.overview) || null) }),
      draftOne: (contactId) =>
        ok({ ok: true, data: Object.assign(clone(letterFor(contactId, 'email')), { id: newId('om') }) }), // p61 R1
      keysStatus: () => ok({ ok: true, data: Object.assign({ skrapp: false }, clone((F.outreach && F.outreach.keys) || { verifier: true, hunter: false, verifierCredits: 120 })) }), // p109 R2
      // Batch actions (p61/p62): writes answer a plausible value and change nothing.
      research: (contactId) =>
        ok({
          ok: true,
          data: {
            firmSummary: 'An early-stage firm backing developer tooling, in this invented preview.',
            investments: ['A tooling company', 'A data company'],
            personHeadline: 'Partner who writes about developer tooling.',
            recentPost: 'On building for developers.',
            sources: ['https://pitch.saltbarn.example.vc'],
            builtAt: dbNow()
          }
        }),
      fitScore: (campaignId, ids) =>
        ok({ ok: true, data: { scored: Array.isArray(ids) ? ids.length : 0, failed: [] } }),
      partnerFind: (contactId) =>
        ok({ ok: true, data: [] }),
      partnerPick: (contactId, index, as) => {
        const c = ((F.outreach || {}).contacts || []).find((x) => x.id === contactId) // p61 R4
        if (!c) return ok({ ok: false, error: 'No such contact' })
        let cand = null
        try {
          const list = JSON.parse(c.candidatesJson || '[]')
          cand = Array.isArray(list) ? list[index] : null
        } catch (err) {
          cand = null
        }
        if (!cand) return ok({ ok: false, error: 'No such candidate' })
        return api.outreach.contactUpdate(contactId, {
          person: cand.name,
          role: cand.title,
          linkedinUrl: cand.profileUrl,
          introVia: as === 'partner' ? 'Partner intro' : ''
        })
      },
      linkedinPrepare: (contactId, whyYouShort) => {
        const c = ((F.outreach || {}).contacts || []).find((x) => x.id === contactId)
        const url = c && c.linkedinUrl !== '' ? c.linkedinUrl : 'https://linkedin.example.vc/in/preview'
        return ok({
          ok: true,
          data: {
            note: (whyYouShort || 'A short note for the preview') + ' — the user',
            chars: (whyYouShort || 'A short note for the preview').length + 8,
            trimmed: true,
            steps: ['Open the profile', 'Paste the note', 'Connect', 'Send'],
            profileUrl: url
          }
        })
      },
      linkedinMarkSent: (contactId) =>
        ok({ ok: true, data: Object.assign({}, ((F.outreach || {}).contacts || []).find((x) => x.id === contactId) || { id: contactId }, { warmStatus: 'connected' }) }),
      verifyRun: (campaignId, ids, force) =>
        ok({
          ok: true,
          data: { verified: Array.isArray(ids) ? ids.length : 0, guessed: 0, missing: 0, failed: [] }
        }),
      emailFind: (ids) =>
        ok({ ok: true, data: { found: Array.isArray(ids) ? ids.length : 0, failed: [] } }),
      sequenceStart: (ids) => ok({ ok: true, data: { done: Array.isArray(ids) ? ids.length : 0, failed: [] } }),
      sequencePause: (ids) => ok({ ok: true, data: { done: Array.isArray(ids) ? ids.length : 0, failed: [] } }),
      sequenceResume: (ids) => ok({ ok: true, data: { done: Array.isArray(ids) ? ids.length : 0, failed: [] } }),
      sequenceApprove: (ids) => ok({ ok: true, data: { done: Array.isArray(ids) ? ids.length : 0, failed: [] } }),
      notesAdd: (contactId, text) =>
        ok({
          ok: true,
          data: { id: newId('oe'), contactId, kind: 'note', at: dbNow(), data: { text } }
        }),
      linkedinConnected: (contactId) =>
        ok({ ok: true, data: Object.assign({}, ((F.outreach || {}).contacts || []).find((x) => x.id === contactId) || { id: contactId }, { warmStatus: 'connected' }) }),
      lineup: () => ok({ ok: true, data: clone((F.outreach && F.outreach.lineup) || null) }),
      lineupWrite: (campaignId, keep, strike) =>
        ok({ ok: true, data: { queued: Array.isArray(keep) ? keep.length : 0 } }),
      readiness: () => ok({ ok: true, data: clone((F.outreach && F.outreach.readiness) || null) }),
      firmAddressesApply: () => ok({ ok: true, data: { updated: 1 } }),
      stats: () => ok({ ok: true, data: clone((F.outreach && F.outreach.stats) || null) }),
      replyDraft: () => ok({ ok: true, data: { ok: true, draftId: 'draft-1' } }),
      sentLog: () =>
        ok({
          ok: true,
          data: clone((F.outreach && F.outreach.sentLog) || []).sort(
            (a, b) => new Date(b.sentAt).getTime() - new Date(a.sentAt).getTime() || (b.messageId > a.messageId ? 1 : b.messageId < a.messageId ? -1 : 0)
          )
        }),
      formSent: (contactId) => {
        markSent(dayFirm(contactId)) // R2: an unsent day firm is sent
        // p55 R3: the contact's own draft step-0 form message is sent, even off the day
        const o = F.outreach
        const m = (((o && o.messages) || {})[contactId] || []).find(
          (x) => x.step === 0 && x.channel === 'form' && x.status === 'draft'
        )
        if (m) {
          m.status = 'sent'
          m.sentAt = dayNow()
          addSentRow(m)
          // p60 R2: the form send touches the contact
          contacted(contactId, { kind: 'contacted', text: 'Contacted today through their form' })
        }
        fire('outreach:updated') // p55 R4
        return ok({ ok: true, data: Object.assign({}, ((F.outreach || {}).contacts || []).find((x) => x.id === contactId) || { id: contactId }, { stage: 'contacted' }) })
      },
      queueLater: (contactId) => {
        dropFirm(contactId) // R3: later means off the day
        fire('outreach:updated') // p55 R4
        return ok({ ok: true, data: Object.assign({}, ((F.outreach || {}).contacts || []).find((x) => x.id === contactId) || { id: contactId }) })
      },
      queueSkip: (messageId) => ok({ ok: true, data: { id: messageId, status: 'skipped' } }),
      routeSet: (contactId, route) => {
        // p79 R6: the way also moves the day firm's reach.
        const c = ((F.outreach || {}).contacts || []).find((x) => x.id === contactId) || { id: contactId }
        const reach =
          route === 'form'
            ? { kind: 'form', text: 'Their pitch form', address: '', guessed: false }
            : route === 'linkedin'
              ? { kind: 'linkedin', text: 'LinkedIn · ' + (c.person || ''), address: c.linkedinUrl || '', guessed: false }
              : { kind: 'email', text: 'Email · ' + (c.email || ''), address: c.email || '', guessed: false }
        if (c) c.reach = clone(reach)
        const firm = dayFirm(contactId)
        if (firm) firm.reach = clone(reach)
        fire('outreach:updated')
        return ok({ ok: true, data: Object.assign({}, clone(c), { route }) })
      },
      whyYouWrite: () =>
        ok({ ok: true, data: 'You wrote about developer tooling last spring, and this round is exactly that.' }),
      // p109 R3: fill the sentence into the message in place.
      whyYouFill: (messageId) => {
        const m = findOutreachMessage(messageId)
        if (!m) return ok({ ok: true, data: null })
        m.body = String(m.body || '').replace('{{why_you}}', 'You back early AI teams, and we turn expert judgement into agents companies license.')
        fire('outreach:updated')
        return ok({ ok: true, data: clone(m) })
      },
      // p109 R4: the other new calls of p99.
      todayRepick: () => {
        const day = F.outreach && F.outreach.day
        fire('outreach:updated')
        return ok({ ok: true, data: ((day && day.firms) || []).map((f) => f.contactId) })
      },
      emailFindOne: () => ok({ ok: true, data: { email: 'partner@firm.example.vc', status: 'verified' } }),
      prepProgress: () => ok({ ok: true, data: clone((F.outreach && F.outreach.prep) || null) }),
      prepStop: () => {
        const o = F.outreach
        if (o && o.prep) o.prep.running = false
        return ok({ ok: true, data: clone((o && o.prep) || null) })
      },
      draftRefresh: (messageId) =>
        ok({
          ok: true,
          data: { id: messageId, status: 'draft', lintJson: JSON.stringify({ ok: true, problems: [] }), updatedAt: dbNow() }
        }),
      today: () => ok({ ok: true, data: clone((F.outreach && F.outreach.today) || null) }),
      // p26: the plain screens' actions; p47: each write moves the day (R1–R7).
      sendNow: (messageId) => {
        if (messageId) {
          const m = findOutreachMessage(messageId)
          if (m && m.status === 'draft') {
            // p60 R2–R3: a draft step-0 email or nudge touches its contact, and the nudge stays
            if (m.step === 0)
              contacted(m.contactId, {
                kind: 'contacted',
                text: 'Contacted today by email · no reply yet · nudge on 12 Oct'
              })
            else if (m.step === 2 || m.step === 3)
              contacted(m.contactId, nudgeStatus(m.contactId, m.step))
            m.status = 'sent'
            m.sentAt = dayNow()
            addSentRow(m)
          }
          const firm = dayFirmId(messageId)
          if (firm) markSent(firm) // p55 R1: a day firm is sent
          else if (dayNudge(messageId)) markSent(dayNudge(messageId)) // p60 R3: a nudge stays, sent
        }
        fire('outreach:updated') // p55 R4
        return ok({ ok: true, data: { ok: true, internetMessageId: '<preview>' } })
      },
      listResume: () => {
        fire('outreach:updated') // p55 R4
        return ok({ ok: true, data: clone((F.outreach && F.outreach.campaign) || {}) })
      },
      day: () => ok({ ok: true, data: clone((F.outreach && F.outreach.day) || null) }), // R6
      todayAdd: (campaignId, ids) => {
        const o = F.outreach
        const day = o && o.day
        if (!day) return ok({ ok: true, data: [] })
        for (const id of Array.isArray(ids) ? ids : []) {
          if (day.firms.some((f) => f.contactId === id)) continue // R4: already on the day
          const c = ((o && o.contacts) || []).find((x) => x.id === id)
          if (!c) continue
          const row = dayRowFor(c) // R4: a new unsent row per contact
          letterForRow(row) // p61 R2: a reachable row gets its letter
          day.firms.push(row)
        }
        fire('outreach:updated') // p55 R4
        return ok({ ok: true, data: firmIds() })
      },
      todayRemove: (campaignId, contactId) => {
        dropFirm(contactId) // R3: off the day
        fire('outreach:updated') // p55 R4
        return ok({ ok: true, data: firmIds() })
      },
      todaySwap: (campaignId, contactId) => {
        dropFirm(contactId) // R3: swapped out, off the day
        fire('outreach:updated') // p55 R4
        return ok({ ok: true, data: firmIds() })
      },
      // p69/p79: saved messages (List settings) — every answer is an outreach list or one message.
      templatesList: () => ok({ ok: true, data: clone(((F.outreach && F.outreach.templates) || []).map((t) => Object.assign({}, t))) }),
      templatesCreate: (listId, input) => {
        const o = F.outreach
        if (!o) return ok({ ok: true, data: [] })
        if (!o.templates) o.templates = []
        const t = input || {}
        const name = typeof t.name === 'string' ? t.name.trim() : ''
        if (name === '') {
          fire('outreach:updated')
          return ok({ ok: false, error: 'name must be 1–60 characters' })
        }
        o.templates.push({ id: newId('tpl'), name, subject: typeof t.subject === 'string' ? t.subject.trim() : '', body: typeof t.body === 'string' ? t.body.trim() : '' })
        fire('outreach:updated')
        return ok({ ok: true, data: clone(o.templates) })
      },
      templatesRemove: (listId, id) => {
        const o = F.outreach
        if (o && o.templates) o.templates = o.templates.filter((t) => t.id !== id)
        fire('outreach:updated')
        return ok({ ok: true, data: clone((o && o.templates) || []) })
      },
      // p79 R5: apply a saved message, or switch to my own words.
      // p84 R1: {{deck_link}} fills the message's deck; R2: Standard redrafts the letter.
      templatesApply: (messageId, templateId) => {
        const m = findOutreachMessage(messageId)
        const o = F.outreach
        if (m && templateId && o) {
          const t = (o.templates || []).find((x) => x.id === templateId)
          if (t) {
            const c = ((o.contacts || []).find((x) => x.id === m.contactId) || {})
            const first = c.person && String(c.person).trim() !== '' ? String(c.person).trim().split(/\s+/)[0] : ''
            const deck = 'https://deck.example.vc/d/' + m.contactId
            const sub = (s) =>
              typeof s === 'string'
                ? s.replace(/\{\{first_name\}\}/g, first).replace(/\{\{firm\}\}/g, c.firm || '').replace(/\{\{deck_link\}\}/g, deck)
                : s
            m.subject = sub(t.subject)
            m.body = sub(t.body)
          }
        } else if (m && templateId === '' && o) {
          const l = letterFor(m.contactId, m.channel)
          m.subject = l.subject
          m.body = l.body
        }
        fire('outreach:updated')
        return ok({ ok: true, data: clone(m || { id: messageId }) })
      },
      templatesOwn: (messageId) => {
        const m = findOutreachMessage(messageId)
        if (m) {
          const o = F.outreach
          const c = o && (o.contacts || []).find((x) => x.id === m.contactId)
          const first = c && c.person && String(c.person).trim() !== '' ? String(c.person).trim().split(/\s+/)[0] : ''
          m.subject = ''
          m.body = `Hi ${first},\n\n\n\nAlex Berg`
        }
        fire('outreach:updated')
        return ok({ ok: true, data: clone(m || { id: messageId }) })
      },
      // p79 R3: the choice screen picks today's firms and starts.
      todayChoose: (listId, ids, templateId) => {
        const o = F.outreach
        const day = o && o.day
        const list = Array.isArray(ids) ? ids : []
        if (day) {
          day.firms = list.map((id) => {
            const existing = day.firms.find((f) => f.contactId === id)
            if (existing) return existing
            const c = ((o && o.contacts) || []).find((x) => x.id === id)
            const row = c ? dayRowFor(c) : { contactId: id, firm: '', person: '', role: '', messageId: null, sentAt: null }
            if (c) letterForRow(row)
            return row
          })
          day.chosen = true
        }
        fire('outreach:updated')
        return ok({ ok: true, data: list })
      },
      linkedinSent: (contactId, note) => {
        markSent(dayFirm(contactId)) // R2: an unsent day firm is sent
        const o = F.outreach // p55 R3: the note becomes a sent linkedin_note message
        const m = {
          id: newId('om'),
          contactId,
          step: 0,
          channel: 'linkedin_note',
          subject: '',
          body: note || '',
          status: 'sent',
          sentAt: dayNow()
        }
        if (o) {
          if (!o.messages) o.messages = {}
          if (!o.messages[contactId]) o.messages[contactId] = []
          o.messages[contactId].push(clone(m))
          addSentRow(m)
          // p60 R2: the LinkedIn send touches the contact
          contacted(contactId, { kind: 'contacted', text: 'Contacted today on LinkedIn' })
        }
        fire('outreach:updated') // p55 R4
        return ok({ ok: true, data: Object.assign({}, ((F.outreach || {}).contacts || []).find((x) => x.id === contactId) || { id: contactId }, { stage: 'contacted' }) })
      },
      partnerFindAll: () => ok({ ok: true, data: clone((F.outreach && F.outreach.partner) || null) }),
      partnerFindStop: () => {
        const o = F.outreach
        if (o && o.partner) o.partner.running = false
        return ok({ ok: true, data: clone((F.outreach && F.outreach.partner) || null) })
      },
      partnerProgress: () => ok({ ok: true, data: clone((F.outreach && F.outreach.partner) || null) }),
      dkim: () => ok({ ok: true, data: (F.outreach && F.outreach.dkim) || 'unknown' }),
      onUpdated: on('outreach:updated')
    }
  }

  // ---- Fallback for anything not implemented above -------------------------------------------

  const logged = new Set()
  function logGap(path) {
    if (logged.has(path)) return
    logged.add(path)
    console.info('[preview] unstubbed', path)
  }

  // A value that is an empty list and also answers the usual envelope fields:
  // r.length / r.map work, r.ok is true, r.items / r.chats / r.threads … are [] and r.error is undefined.
  function flexible(base) {
    return new Proxy(base, {
      get(target, prop, receiver) {
        if (prop in target || typeof prop === 'symbol') return Reflect.get(target, prop, receiver)
        if (prop === 'then' || prop === 'toJSON') return undefined
        if (prop === 'ok' || prop === 'success') return true
        if (prop === 'error') return undefined
        if (/^(total|count|done)$/.test(prop) || /Count$/.test(prop)) return 0
        if (/s$/.test(prop)) return []
        return undefined
      }
    })
  }

  function harmless(path, name) {
    if (/^on[A-Z]/.test(name)) {
      const channel =
        path.split('.')[0] +
        ':' +
        name.slice(2).replace(/[A-Z]/g, (c, i) => (i ? '-' : '') + c.toLowerCase())
      return (cb) => subscribe(channel, cb)
    }
    if (/Sync$/.test(name)) return () => null
    if (
      /^(list|history)/.test(name) ||
      /^get.*s$/.test(name) ||
      name === 'sessions' ||
      name === 'messages'
    ) {
      return () => Promise.resolve(flexible([]))
    }
    return () => Promise.resolve(flexible({}))
  }

  function deep(path) {
    const fn = function () {
      /* the Proxy below answers every get and call */
    }
    return new Proxy(fn, {
      get(_t, prop) {
        if (typeof prop === 'symbol' || prop === 'then') return undefined
        return deep(`${path}.${String(prop)}`)
      },
      apply(_t, _this, args) {
        logGap(path)
        const name = path.split('.').pop()
        return harmless(path, name)(...args)
      }
    })
  }

  function wrap(obj, path) {
    return new Proxy(obj, {
      get(target, prop, receiver) {
        if (typeof prop === 'symbol') return Reflect.get(target, prop, receiver)
        if (prop in target) {
          const v = Reflect.get(target, prop, receiver)
          if (v && typeof v === 'object' && !Array.isArray(v))
            return wrap(v, path ? `${path}.${prop}` : prop)
          return v
        }
        if (prop === 'then' || prop === 'toJSON') return undefined
        return deep(path ? `${path}.${prop}` : prop)
      }
    })
  }

  window.api = wrap(api, '')

  // ---- __preview helpers and ?view= ----------------------------------------------------------

  // Sidebar labels (in English), older names and view ids, to the view id the shell switches on.
  const VIEW_OF = {
    today: 'briefing',
    briefing: 'briefing',
    mail: 'emails',
    outlook: 'emails',
    emails: 'emails',
    gmail: 'gmail',
    linkedin: 'linkedin',
    plan: 'schedule',
    schedule: 'schedule',
    tasks: 'tasks',
    people: 'people',
    transcripts: 'transcripts',
    meetings: 'transcripts',
    money: 'finance',
    finance: 'finance',
    studio: 'studio',
    freud: 'freud',
    patterns: 'behavior',
    behavior: 'behavior',
    automations: 'automations',
    log: 'activity',
    activity: 'activity',
    'waiting for you': 'activity',
    done: 'history',
    history: 'history',
    settings: 'settings'
  }
  const norm = (s) =>
    String(s || '')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase()

  // The sidebar item whose text (minus a trailing badge count) or aria-label is `label`;
  // navigation landmarks first, then the whole page in document order (the sidebar comes first).
  function findNav(label) {
    const want = norm(label)
    const passes = [
      'nav button, nav a, aside button, aside a, [role="navigation"] button, [role="navigation"] a',
      'button, a, [role="tab"], [role="link"], [role="button"]'
    ]
    for (const selector of passes) {
      for (const el of document.querySelectorAll(selector)) {
        const text = norm((el.textContent || '').replace(/\d+\s*$/, ''))
        const aria = norm(el.getAttribute('aria-label') || el.getAttribute('title'))
        if (text === want || aria === want) return el
      }
    }
    return null
  }

  function go(label, timeoutMs = 8000) {
    return new Promise((resolve) => {
      const started = RealDate.now()
      const tryClick = () => {
        // A known screen is asked for the way the app's own screens ask (tony:navigate), in any language.
        const view = VIEW_OF[norm(label)]
        if (view && document.querySelector('nav')) {
          window.dispatchEvent(new CustomEvent('tony:navigate', { detail: view }))
          resolve(true)
          return
        }
        const el = view ? null : findNav(label)
        if (el) {
          el.click()
          resolve(true)
          return
        }
        if (RealDate.now() - started > timeoutMs) {
          console.warn('[preview] no sidebar item labelled', label)
          resolve(false)
          return
        }
        setTimeout(tryClick, 100)
      }
      tryClick()
    })
  }

  // Resolves once no stubbed call has been in flight for `quietMs` (and the entrance animations
  // have had time to finish); sets <html data-preview-ready="1"> for tools that wait on a selector.
  function settled(quietMs = 600, timeoutMs = 10000) {
    const started = RealDate.now()
    return new Promise((resolve) => {
      const check = () => {
        const quiet = pending === 0 && RealDate.now() - lastActivity >= quietMs
        if (quiet || RealDate.now() - started > timeoutMs) {
          document.documentElement.dataset.previewReady = '1'
          resolve(quiet)
          return
        }
        setTimeout(check, 50)
      }
      check()
    })
  }

  window.__preview = {
    go: (label) => {
      delete document.documentElement.dataset.previewReady
      // The screen changes a moment after it is asked for; its calls start then.
      return go(label)
        .then((found) => new Promise((r) => setTimeout(() => r(found), 350)))
        .then((found) => settled().then(() => found))
    },
    fire,
    settled,
    now: () => new RealDate(FROZEN),
    empty: EMPTY,
    fixtures: F,
    state: S,
    unstubbed: () => [...logged],
    errors: () => [...errors]
  }

  const start = () => {
    const navigated = VIEW ? go(VIEW) : Promise.resolve(true)
    navigated.then(() => settled())
  }
  if (document.readyState === 'complete') start()
  else window.addEventListener('load', start, { once: true })
})()

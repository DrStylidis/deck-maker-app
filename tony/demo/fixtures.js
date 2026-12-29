/* eslint-disable @typescript-eslint/explicit-function-return-type -- plain JavaScript, no types */
// Fixture data for the browser preview (classic script, loaded before stub-api.js).
//
// Everything here is invented. It reproduces the world of the Open Sky mockups
// (docs/design/open-sky/*.html): Monday 5 October 2026 at 08:40, three meetings, two drafts and a
// LinkedIn reply waiting for a yes, the Halden Fund final report due Friday 9 October, Sam's clinic
// shifts, and a clash on Wednesday (the Meridale call inside board prep). The person is Alex Berg,
// founder of Farrowdale Labs; every name, firm, fund and supplier is made up, and every address is
// under example.com or example.org (the Outreach list keeps its .example.vc addresses).
//
// Shapes follow what the real ipcMain handlers return (src/main/ipc/*), including their formats,
// quirks included, so a screen that works here works on real data:
//   - calendar times are Graph local wall-clock strings: '2026-10-05T11:00:00.0000000'
//   - mail receivedAt is Graph UTC: '2026-10-05T05:52:00Z'
//   - database times are SQLite UTC strings: '2026-10-05 06:39:00' (no zone; parse with db-time.ts)
//   - Things due dates are AppleScript text: 'Monday, 5 October 2026 at 00:00:00' (new Date()
//     cannot parse it, so the real Tasks screen shows "Invalid Date" and never an overdue task)
//   - flags stored in SQLite come back as 0 / 1
// stub-api.js calls build({ now, empty }) once at start-up and serves the result.
;(function () {
  'use strict'

  // ---- Time helpers (all inputs are local wall-clock on the user's machine) --------------------

  const p2 = (n) => String(n).padStart(2, '0')
  function at(day, hm) {
    const [y, m, d] = day.split('-').map(Number)
    const [hh, mm] = (hm || '00:00').split(':').map(Number)
    return new Date(y, m - 1, d, hh, mm, 0)
  }
  /** Graph calendar wall-clock: '2026-10-05T11:00:00.0000000'. */
  const graph = (day, hm) => `${day}T${hm || '00:00'}:00.0000000`
  /** SQLite datetime('now') form, UTC: '2026-10-05 06:39:00'. */
  const db = (day, hm) => at(day, hm).toISOString().slice(0, 19).replace('T', ' ')
  /** ISO with Z, as new Date().toISOString() writes it. */
  const iso = (day, hm) => at(day, hm).toISOString()
  /** Graph mail receivedDateTime: UTC, whole seconds. */
  const gz = (day, hm) => at(day, hm).toISOString().slice(0, 19) + 'Z'
  const ymd = (d) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`
  const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
  const MONTHS = [
    'January',
    'February',
    'March',
    'April',
    'May',
    'June',
    'July',
    'August',
    'September',
    'October',
    'November',
    'December'
  ]
  /** Things due date as AppleScript `date as text` writes it on the user's Mac. */
  function things(day) {
    const d = at(day, '00:00')
    return `${DAYS[d.getDay()]}, ${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()} at 00:00:00`
  }
  /** Deadline labels as services/deadlines/view.ts makes them: "Fri 9 Oct", "due in 4 days", stage. */
  function dueParts(due, today) {
    if (!due) return { dueLabel: 'No date found', countdown: 'date unknown', stage: null }
    const d = new Date(due + 'T12:00:00Z')
    const dueLabel = `${DAYS[d.getUTCDay()].slice(0, 3)} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()].slice(0, 3)}`
    const days = Math.round(
      (Date.UTC(...due.split('-').map((n, i) => (i === 1 ? n - 1 : +n))) -
        Date.UTC(...today.split('-').map((n, i) => (i === 1 ? n - 1 : +n)))) /
        86400000
    )
    const countdown =
      days === 0
        ? 'due today'
        : days === 1
          ? 'due tomorrow'
          : days > 1
            ? `due in ${days} days`
            : days === -1
              ? 'overdue by 1 day'
              : `overdue by ${-days} days`
    const stage =
      days < 0
        ? 'overdue'
        : days === 0
          ? 't0'
          : days === 1
            ? 't1'
            : days <= 3
              ? 't3'
              : days <= 7
                ? 't7'
                : 'far'
    return { dueLabel, countdown, stage }
  }

  // ---- The people -----------------------------------------------------------------------------

  const ME = { name: 'Alex Berg', address: 'alex@farrowdale.example.com' }
  const P = {
    maria: { name: 'Maria Lindqvist', address: 'maria.lindqvist@wrenfield.example.com' },
    erik: { name: 'Erik Sundberg', address: 'erik.sundberg@haldenfund.example.com' },
    lena: { name: 'Lena Ahl', address: 'lena.ahl@haldenfund.example.com' },
    nils: { name: 'Nils Ekström', address: 'nils@farrowdale.example.com' },
    sara: { name: 'Sara Holm', address: 'sara@farrowdale.example.com' },
    ahmed: { name: 'Ahmed Rahimi', address: 'ahmed@farrowdale.example.com' },
    johan: { name: 'Johan Nyberg', address: 'johan.nyberg@meridale.example.com' },
    karin: { name: 'Karin Wallin', address: 'karin@northlight.example.com' },
    sam: { name: "Sam Berg", address: "sam.berg@example.org" }
  }

  function build(opts) {
    const now = opts && opts.now instanceof Date ? opts.now : new Date(2026, 9, 5, 8, 40)
    const EMPTY = !!(opts && opts.empty)
    const L = (list) => (EMPTY ? [] : list)
    const TODAY = '2026-10-05'

    // ---- Calendar: the week of 5 to 11 October 2026 ------------------------------------------

    const ev = (id, day, from, to, title, more) =>
      Object.assign(
        {
          id,
          title,
          startTime: graph(day, from),
          endTime: graph(day, to),
          isOnline: false,
          isAllDay: false,
          attendees: [],
          showAs: 'busy'
        },
        more || {}
      )
    const teams = { location: 'Video call', isOnline: true }
    const maria = { owner: "Sam", showAs: 'busy' }

    const weekEvents = [
      // Monday 5
      ev(
        'evt-mon-standup',
        '2026-10-05',
        '09:00',
        '09:15',
        'Stand-up',
        Object.assign({ attendees: [P.sara.name, P.nils.name, P.ahmed.name] }, teams)
      ),
      ev(
        'evt-mon-halden',
        '2026-10-05',
        '11:00',
        '12:00',
        'Halden Fund call',
        Object.assign(
          {
            attendees: [P.erik.name, P.lena.name],
            prepNote:
              'The new template adds a budget table. Your Q3 figures are still missing from it. Erik asked on Friday about the September spend; the answer is on page 2 of your draft. The report itself is due Friday 9 October.'
          },
          teams
        )
      ),
      ev('evt-mon-maria-clinic', '2026-10-05', '13:00', '15:00', 'Clinic', maria),
      ev('evt-mon-design-review', '2026-10-05', '15:30', '16:30', 'Design review', {
        location: 'Office, room Sky',
        attendees: [P.nils.name, P.sara.name, P.ahmed.name]
      }),
      // Tuesday 6
      ev(
        'evt-tue-investor',
        '2026-10-06',
        '08:30',
        '09:30',
        'Investor call',
        Object.assign({ attendees: [P.karin.name] }, teams)
      ),
      ev('evt-tue-maria-clinic', '2026-10-06', '13:00', '17:00', 'Clinic', maria),
      ev('evt-tue-dentist', '2026-10-06', '16:00', '16:45', 'Dentist', {
        location: 'Odengatan 12'
      }),
      // Wednesday 7: the Meridale call lands inside board prep
      ev('evt-wed-workshop-prep', '2026-10-07', '09:00', '10:30', 'Workshop prep', {
        attendees: [P.sara.name]
      }),
      ev('evt-wed-board-prep', '2026-10-07', '13:00', '15:00', 'Board prep', {
        location: 'Office',
        conflictsWith: ['Meridale call']
      }),
      ev(
        'evt-wed-meridale',
        '2026-10-07',
        '14:00',
        '14:45',
        'Meridale call',
        Object.assign({ attendees: [P.johan.name], conflictsWith: ['Board prep'] }, teams)
      ),
      ev('evt-wed-maria-evening', '2026-10-07', '14:00', '21:00', 'Evening shift', maria),
      // Thursday 8
      ev('evt-thu-maria-clinic', '2026-10-08', '08:00', '12:00', 'Clinic', maria),
      ev('evt-thu-client-workshop', '2026-10-08', '09:00', '12:00', 'Client workshop', {
        location: 'Wrenfield, Mill Lane 40',
        attendees: [P.maria.name, P.sara.name]
      }),
      ev(
        'evt-thu-erik',
        '2026-10-08',
        '14:00',
        '14:30',
        'Call with Erik',
        Object.assign({ attendees: [P.erik.name] }, teams)
      ),
      // Friday 9
      {
        id: 'evt-fri-halden-due',
        title: 'Halden Fund report due',
        startTime: graph('2026-10-09', '00:00'),
        endTime: graph('2026-10-10', '00:00'),
        isOnline: false,
        isAllDay: true,
        attendees: [],
        showAs: 'free'
      },
      ev('evt-fri-week-review', '2026-10-09', '10:00', '10:45', 'Week review', {
        attendees: [P.nils.name, P.sara.name, P.ahmed.name],
        location: 'Office'
      }),
      // Weekend
      ev('evt-sat-padel', '2026-10-10', '11:00', '12:30', 'Padel', {
        location: 'Padel Hall Southside',
        showAs: 'tentative'
      }),
      ev('evt-sun-family-lunch', '2026-10-11', '13:00', '15:00', 'Family lunch', { showAs: 'free' })
    ]

    // ---- Briefing (written 07:05) -----------------------------------------------------------

    const item = (title, body, urgency, source, key, sourceId, time) => {
      const it = { title, body, urgency, source, key, sourceId }
      if (time) it.time = time
      return it
    }
    const briefing = {
      id: '6f1d2c0a-5b7e-4c1a-9d3e-2a8b7c4e0705',
      generatedAt: db(TODAY, '07:05'),
      headline:
        'You have three meetings, two drafts need your yes, and the Halden Fund report is due Friday. The 11:00 call is the one that matters today: Halden Fund changed the report template on Friday, so I moved your numbers into the new one and put it in your prep notes.',
      stats: {
        emailsProcessed: 14,
        emailsNeedAttention: 4,
        meetingsToday: 3,
        tasksDue: 2,
        tasksOverdue: 1
      },
      sections: [
        {
          type: 'priority',
          items: [
            item(
              'Reply to Maria Lindqvist about the workshop date',
              'I drafted a reply proposing Thursday 15 October, 09:00 to 12:00.',
              'urgent',
              'email',
              'Workshop date',
              'msg-maria-workshop'
            ),
            item(
              'Move the design review to tomorrow, 10:00',
              'Nils is free then. Sending it updates three guests.',
              'urgent',
              'calendar',
              'Design review',
              'evt-mon-design-review'
            ),
            item(
              'Halden Fund changed the final report template',
              'The new one adds a budget table. Your Q3 figures are still missing from it.',
              'normal',
              'email',
              'Updated template for final reports',
              'msg-halden-template'
            )
          ]
        },
        {
          type: 'schedule',
          items: [
            item(
              'Stand-up',
              'Fifteen minutes on a video call with Sara, Nils and Ahmed.',
              'low',
              'calendar',
              'Stand-up',
              'evt-mon-standup',
              '09:00–09:15'
            ),
            item(
              'Halden Fund call',
              'With Erik Sundberg and Lena Ahl. Your prep notes are ready.',
              'urgent',
              'calendar',
              'Halden Fund call',
              'evt-mon-halden',
              '11:00–12:00'
            ),
            item(
              'Design review',
              'Nils, Sara and Ahmed. I proposed moving it to tomorrow at 10:00.',
              'normal',
              'calendar',
              'Design review',
              'evt-mon-design-review',
              '15:30–16:30'
            )
          ]
        },
        {
          type: 'tasks',
          items: [
            item(
              'Fill in the Q3 figures in the Halden Fund budget table',
              'Due today. The table is on page 4 of the new template.',
              'urgent',
              'task',
              'Fill in the Q3 figures in the Halden Fund budget table',
              'task-budget-table'
            ),
            item(
              'Send Meridale the updated cash-flow plan',
              "Due today. Johan asked for it before Wednesday's call.",
              'normal',
              'task',
              'Send Meridale the updated cash-flow plan',
              'task-cashflow'
            )
          ]
        },
        {
          type: 'low_priority',
          items: [
            item(
              'Sara shared the Q4 roadmap draft',
              "For Friday's week review; nothing to do before then.",
              'low',
              'email',
              'Q4 roadmap draft',
              'msg-sara-roadmap'
            ),
            item(
              'Nils sent the design review slides',
              'Twelve slides. Worth a look if the review stays today.',
              'low',
              'email',
              'Design review slides',
              'msg-nils-slides'
            ),
            item(
              'Padel on Saturday is confirmed',
              'Court 3 at 11:00.',
              'low',
              'email',
              'Booking confirmed: Saturday 10 October',
              'msg-padel'
            ),
            item(
              'Cloudharbor invoice for September',
              'Paid automatically, 41 USD.',
              'low',
              'email',
              'Your invoice for September',
              'msg-cloudharbor'
            ),
            item(
              'Morning Brief morning newsletter',
              'Nothing about your companies.',
              'low',
              'email',
              'The Monday letter',
              'msg-breakit'
            )
          ]
        },
        {
          type: 'tomorrow',
          items: [
            item(
              'Investor call with Karin Wallin',
              '08:30 on a video call. She asked for the September numbers.',
              'normal',
              'calendar',
              'Investor call',
              'evt-tue-investor',
              '08:30–09:30'
            ),
            item(
              'Dentist',
              '16:00 at Odengatan 12. Sam is at the clinic until 17:00.',
              'low',
              'calendar',
              'Dentist',
              'evt-tue-dentist',
              '16:00–16:45'
            )
          ]
        },
        {
          type: 'linkedin',
          items: [
            item(
              'Anna Ek asked you to speak at Northern AI Days',
              'A real invitation, not a pitch. My reply asking for the date and the audience is waiting for your yes.',
              'normal',
              'linkedin',
              'li-anna-ek',
              'li-anna-ek'
            )
          ]
        }
      ]
    }
    const completedKeys = [
      'low_priority:Your invoice for September',
      'low_priority:The Monday letter'
    ]

    const olderBriefing = (id, day, hm, headline, stats, n) => ({
      id,
      generatedAt: db(day, hm),
      headline,
      stats,
      sections: [
        { type: 'priority', items: briefing.sections[0].items.slice(0, n) },
        { type: 'schedule', items: briefing.sections[1].items.slice(0, 2) },
        { type: 'tasks', items: briefing.sections[2].items.slice(0, 1) },
        { type: 'low_priority', items: briefing.sections[3].items.slice(0, 3) }
      ]
    })
    const briefingHistory = [
      briefing,
      olderBriefing(
        'brf-2026-10-04-0730',
        '2026-10-04',
        '07:30',
        'A quiet Sunday: family lunch is next week, and nothing in the inbox needs you before Monday.',
        {
          emailsProcessed: 6,
          emailsNeedAttention: 0,
          meetingsToday: 0,
          tasksDue: 0,
          tasksOverdue: 1
        },
        0
      ),
      olderBriefing(
        'brf-2026-10-02-0705',
        '2026-10-02',
        '07:05',
        "Friday: Halden Fund sent a new report template, and Sam's week is in from the screenshot.",
        {
          emailsProcessed: 19,
          emailsNeedAttention: 3,
          meetingsToday: 2,
          tasksDue: 3,
          tasksOverdue: 0
        },
        2
      ),
      olderBriefing(
        'brf-2026-10-01-0705',
        '2026-10-01',
        '07:05',
        'Two calls and the Meridale application. Johan wants the cash-flow plan before next Wednesday.',
        {
          emailsProcessed: 22,
          emailsNeedAttention: 5,
          meetingsToday: 2,
          tasksDue: 2,
          tasksOverdue: 1
        },
        3
      )
    ]
    // The real handler reads completedCounts from a legacy table nothing writes any more: always {}.
    const briefingCompletedCounts = {}

    // ---- Email ------------------------------------------------------------------------------

    // Drafts are written as Alex; what only Alex can decide stays a gap in brackets.
    const MARIA_REPLY =
      'Hi Maria,\n\nThank you for the three dates. Thursday 15 October suits me best, from 09:00 to 12:00 in the big room at Mill Lane 40.\n\nI will send the agenda by [which day], so everyone can read it before we meet.\n\nBest,\nAlex'

    // preview = the first 150 characters of the plain-text body, as graph/mail.ts makes it.
    const mail = (id, from, subject, body, received, classification, more) =>
      Object.assign(
        {
          id,
          fromName: from.name,
          fromAddress: from.address,
          subject,
          preview: body.slice(0, 150),
          body,
          receivedAt: received,
          isRead: false,
          classification,
          hasAttachments: false
        },
        more || {}
      )

    const emails = [
      mail(
        'msg-maria-workshop',
        P.maria,
        'Workshop date',
        'Hi Alex,\n\nThanks for the call last week. For the workshop we could do Tuesday 13, Thursday 15 or Friday 16 October; mornings work best for us. We have the big room at Mill Lane 40 on all three.\n\nCould you let me know which one suits you, and send the agenda you mentioned?\n\nBest,\nMaria',
        gz(TODAY, '07:52'),
        'important',
        {
          draft: {
            id: 'draft-maria-workshop',
            emailId: 'msg-maria-workshop',
            content: MARIA_REPLY,
            open: ['Which of the three dates suits you?', 'When do you send the agenda?'],
            gaps: ['[which day]'],
            status: 'pending',
            createdAt: iso(TODAY, '08:39')
          }
        }
      ),
      mail(
        'msg-halden-template',
        P.lena,
        'Updated template for final reports',
        'Dear project coordinators,\n\nFrom 2 October the final report uses a new template. The main change is a budget table (section 4) where actual costs are reported per quarter.\n\nReports already started in the old template can be moved over; the text sections are unchanged.\n\nKind regards,\nLena Ahl\nHalden Fund',
        gz('2026-10-02', '16:10'),
        'important',
        { hasAttachments: true }
      ),
      mail(
        'msg-erik-agenda',
        P.erik,
        'Re: Agenda for Monday',
        'Thanks, the agenda looks good. Could we also touch on the September spend? Lena will join for the first half.\n\n/Erik',
        gz(TODAY, '08:21'),
        'important',
        { isRead: true }
      ),
      mail(
        'msg-johan-meridale',
        P.johan,
        'Meridale innovation loan, next steps',
        'Hi Alex,\n\nGood to talk on Thursday. For the committee we would like the application by the 20th, together with the updated cash-flow plan. If the 20th is tight, tell me and we will find a way.\n\nSpeak on Wednesday,\nJohan',
        gz('2026-10-01', '15:42'),
        'important',
        { isRead: true }
      ),
      mail(
        'msg-nils-slides',
        P.nils,
        'Design review slides',
        'Here are the slides for this afternoon. Twelve slides, mostly the new onboarding flow. If we move to tomorrow I am free from 10.\n\n/Nils',
        gz(TODAY, '07:58'),
        'normal',
        { hasAttachments: true }
      ),
      mail(
        'msg-sara-roadmap',
        P.sara,
        'Q4 roadmap draft',
        'First draft of the Q4 roadmap for Friday. Comments welcome, no rush.\n\nSara',
        gz('2026-10-04', '21:14'),
        'normal',
        { hasAttachments: true }
      ),
      mail(
        'msg-padel',
        { name: 'Padel Hall Southside', address: 'booking@padelhall.example.com' },
        'Booking confirmed: Saturday 10 October',
        'Your booking is confirmed: court 3, Saturday 10 October, 11:00 to 12:30. Cancel up to 24 hours before.',
        gz('2026-10-04', '18:03'),
        'noise',
        { isRead: true }
      ),
      mail(
        'msg-cloudharbor',
        { name: 'Cloudharbor', address: 'billing@cloudharbor.example.com' },
        'Your invoice for September',
        'Your invoice for September is ready.\n\nAmount: 41.00 USD\nPaid with the card ending 4242.',
        gz('2026-10-03', '02:11'),
        'noise',
        { isRead: true }
      ),
      mail(
        'msg-breakit',
        { name: 'Morning Brief', address: 'letter@morningbrief.example.com' },
        'The Monday letter',
        'The week in tech deals, and who raised money over the weekend.',
        gz(TODAY, '06:00'),
        'noise'
      )
    ]
    // The deadline mail has left the Inbox; getById still finds it.
    const deadlineMail = mail(
      'msg-halden-report',
      P.lena,
      'Final report for project 2025-01873',
      'Dear Alex,\n\nA reminder that the final report for project 2025-01873 is due.\n\nReporting date: 9 October 2026\n\nUse the report template on the project page.\n\nKind regards,\nLena Ahl\nHalden Fund',
      gz('2026-09-14', '10:30'),
      'normal',
      { isRead: true }
    )
    // The Piren reply has left the Inbox too; getById and resolve still find it.
    const pirenMail = mail(
      'mail-piren',
      { name: 'Rafael Costa', address: 'rafael@piren.example.vc' },
      'Re: Following up, Rafael',
      'Hi Alex,\n\nInteresting — send the one-pager and I will look at Q2.\n\nRafael',
      gz('2026-10-04', '13:40'),
      'normal',
      { isRead: false }
    )

    function makeDraft(email) {
      const first = String(email.fromName || '').split(' ')[0] || 'there'
      return {
        id: `draft-${email.id}`,
        emailId: email.id,
        content: `Hi ${first},\n\nThank you for your message. I have read it and will come back to you by [which day].\n\nBest,\nAlex`,
        open: ['When do you answer?'],
        gaps: ['[which day]'],
        status: 'pending',
        createdAt: now.toISOString()
      }
    }

    // What came to the Gmail address: home, friends, and the receipts of small subscriptions.
    const gmail = (...args) => Object.assign(mail(...args), { account: 'gmail' })
    const gmailEmails = [
      gmail('gm-sam-shifts', P.sam, 'Clinic shifts this week', 'Monday 13 to 17, Wednesday 08 to 14, Friday 13 to 19. Can you take the dentist run on Tuesday?\n\nSam', gz(TODAY, '07:31'), 'important'),
      gmail('gm-leo-padel', { name: 'Leo Fransson', address: 'leo.fransson@example.org' }, 'Padel on Saturday', 'Court 3 at 11:00 is booked. Axel is in. Are you?\n\nLeo', gz('2026-10-04', '19:20'), 'important', { isRead: true }),
      gmail('gm-freja-house', { name: 'Freja Berg', address: 'freja.berg@example.org' }, 'Dad’s 70th', 'I have asked the place by the water for the 24th. They need a number by Friday. Twelve of us?\n\nFreja', gz('2026-10-03', '20:05'), 'normal'),
      gmail('gm-brieflane', { name: 'Brieflane', address: 'billing@brieflane.example.com' }, 'Your free trial ends tomorrow', 'Your free trial ends on 6 October. After that Brieflane is 12.00 USD a month, charged to the card ending 4242.', gz('2026-10-04', '09:00'), 'noise', { isRead: true }),
      gmail('gm-namestead', { name: 'Namestead', address: 'billing@namestead.example.com' }, 'Your domain renews on 9 October', 'Your domain renews on 9 October 2026 for 189,00 SEK. Nothing to do if the card on file is still right.', gz('2026-10-02', '06:12'), 'noise', { isRead: true }),
      gmail('gm-soundloft', { name: 'Soundloft', address: 'receipts@soundloft.example.com' }, 'Receipt for September', 'Thank you. 119,00 SEK was paid on 18 September.', gz('2026-09-18', '04:40'), 'noise', { isRead: true })
    ]

    // ---- Things tasks --------------------------------------------------------------------------

    // Real data: dueDate is AppleScript text and isOverdue is always false (main cannot parse that
    // text either). With ?taskDates=iso the dates are 'YYYY-MM-DD' and overdue is computed, to see
    // the screen as it is meant to look.
    const ISO_TASKS = !!(opts && opts.taskDates === 'iso')
    const task = (id, name, day, project, tags, more) =>
      Object.assign(
        {
          id,
          name,
          dueDate: day ? (ISO_TASKS ? day : things(day)) : undefined,
          project,
          tags,
          completed: false,
          isOverdue: ISO_TASKS && !!day && at(day, '00:00') < at(ymd(now), '00:00')
        },
        more || {}
      )
    const tasks = [
      task(
        '5Kq8tVb3Xw1nYc7Hd2Lm9P',
        'Fill in the Q3 figures in the Halden Fund budget table',
        '2026-10-05',
        'Halden Fund',
        ['Deep work'],
        { notes: 'Section 4 of the new template. Actual costs per quarter.' }
      ),
      task('8Rf2kLp6Wq4zTn1Ys5Bh3G', 'Send Meridale the updated cash-flow plan', '2026-10-05', 'Meridale', [
        'Email'
      ]),
      task('2Hd7mXc9Pv3bQk8Lr6Ty1N', 'Renew the company domain', '2026-10-02', 'Admin', []),
      task(
        '9Wn4sJt1Kc6yRb2Mx8Fq5D',
        'Confirm the workshop room with Maria',
        '2026-10-06',
        'Wrenfield',
        ['Email']
      ),
      task(
        '3Lb8qRy5Nd2wHx7Kc1Vm6S',
        'Halden Fund final report',
        '2026-10-08',
        'Halden Fund',
        ['Deadline'],
        { notes: "Due Friday 9 October. Reporting date taken from Lena Ahl's mail." }
      ),
      task(
        '6Ty1pMk4Bz9cWn3Dq7Hr2J',
        "Comment on Sara's Q4 roadmap draft",
        '2026-10-09',
        'Farrowdale Labs',
        []
      ),
      task('4Cv6nGh8Lx2tPq5Wy9Kb1R', 'Meridale application', undefined, 'Meridale', ['Someday']),
      task('7Mz3wQd1Rj8kVb6Ns2Lp4X', 'Restring the padel racket', undefined, 'Personal', [])
    ]

    // ---- Deadlines found in mail ----------------------------------------------------------------

    const TODAY_NOW = ymd(now)
    const dl = (more) =>
      Object.assign(
        {
          dueTime: null,
          altDate: null,
          altLabel: null,
          startLabel: null,
          hint: null,
          hasTask: false,
          taskRemoved: false,
          receiptSeen: false,
          reminderCount: 0
        },
        dueParts(more.dueDate, TODAY_NOW),
        more
      )
    const deadlines = {
      ok: true,
      today: TODAY_NOW,
      active: L([
        dl({
          id: 'dl-halden-final',
          status: 'open',
          title: 'Halden Fund final report',
          dueDate: '2026-10-09',
          evidence: 'Reporting date: 9 October 2026',
          fromName: P.lena.name,
          fromAddress: P.lena.address,
          subject: 'Final report for project 2025-01873',
          emailId: 'msg-halden-report',
          kind: 'submission',
          hasTask: true
        }),
        dl({
          id: 'dl-meridale-application',
          status: 'suggested',
          title: 'Meridale application',
          dueDate: '2026-10-20',
          evidence: 'we would like the application by the 20th',
          fromName: P.johan.name,
          fromAddress: P.johan.address,
          subject: 'Meridale innovation loan, next steps',
          emailId: 'msg-johan-meridale',
          kind: 'submission',
          hint: 'The wording is vague.'
        })
      ]),
      closed: L([
        dl({
          id: 'dl-vat-q3',
          status: 'done',
          title: 'VAT return for July to September',
          dueDate: '2026-09-26',
          evidence: 'Deklarationen ska vara inlämnad senast 26 september 2026',
          fromName: "The Tax Office",
          fromAddress: 'noreply@taxoffice.example.com',
          subject: 'Påminnelse: momsdeklaration',
          emailId: null,
          kind: 'payment',
          hasTask: true,
          receiptSeen: true
        }),
        dl({
          id: 'dl-northern-ai-cfp',
          status: 'dismissed',
          title: 'Northern AI Days call for speakers',
          dueDate: '2026-09-30',
          evidence: 'Submit your talk by 30 September',
          fromName: 'Northern AI Days',
          fromAddress: 'speakers@northernaidays.example.com',
          subject: 'Last call for speakers',
          emailId: null,
          kind: 'submission'
        })
      ])
    }

    // ---- Approvals, agent sessions and their actions (Activity) ---------------------------------

    const mariaArgs = {
      to_address: P.maria.address,
      to_name: P.maria.name,
      subject: 'Re: Workshop date',
      body: MARIA_REPLY.replace('[which day]', 'Friday')
    }
    const reviewArgs = {
      subject: 'Design review',
      startDateTime: '2026-10-06T10:00:00',
      endDateTime: '2026-10-06T11:00:00',
      location: 'Office, room Sky',
      attendees: [P.nils.address, P.sara.address, P.ahmed.address],
      body: 'Hi all,\n\nI would like to move today\'s design review to Tuesday at 10:00. Same room.\n\nAlex'
    }
    const annaReply =
      'Hi Anna, thank you for thinking of me for Northern AI Days. Could you share the date and who the audience is? Then I can give you a proper answer.'
    const annaArgs = {
      thread_id: 'li-anna-ek',
      outbox_id: 'out-anna-1',
      to: 'Anna Ek',
      headline: 'Programme lead, Northern AI Days',
      profile_url: 'https://www.linkedin.com/in/anna-ek-example',
      reply: annaReply,
      verdict: 'probing',
      category: 'speaking_invitation',
      reason: 'A real invitation; the date and audience are still unknown',
      suspicious: false
    }

    const approvals = L([
      {
        id: 'apr-review-move',
        session_id: 'chat-design-review',
        action_type: 'create_calendar_event',
        title: 'Move the design review',
        description: 'To Tuesday 6 October, 10:00. Updates three guests.',
        data_json: JSON.stringify(reviewArgs),
        status: 'pending',
        risk_level: 'medium',
        created_at: db(TODAY, '08:36'),
        resolved_at: null
      },
      {
        id: 'apr-maria-reply',
        session_id: 'chat-halden-workshop',
        action_type: 'send_email',
        title: 'Reply to Maria Lindqvist',
        description: 'Proposes Thursday 15 October for the workshop.',
        data_json: JSON.stringify(mariaArgs),
        status: 'pending',
        risk_level: 'medium',
        created_at: db(TODAY, '08:39'),
        resolved_at: null
      },
      {
        id: 'apr-anna-linkedin',
        session_id: 'linkedin:out-anna-1',
        action_type: 'linkedin_reply',
        title: 'LinkedIn reply to Anna Ek',
        description: `${annaArgs.verdict} · ${annaArgs.category}: ${annaArgs.reason}`,
        data_json: JSON.stringify(annaArgs),
        status: 'pending',
        risk_level: 'medium',
        created_at: db(TODAY, '08:02'),
        resolved_at: null
      }
    ])

    // agent:sessions: newest first. Chat sessions stay 'running' with completed_at null; completed_at
    // is ISO; errors is a JSON string. Statuses seen in real data: running, completed, failed,
    // waiting_approval, stopped, expired.
    const session = (id, trigger, status, start, end, summary, toolCalls, cost, errors) => ({
      id,
      trigger,
      status,
      started_at: start,
      completed_at: end,
      summary,
      tool_calls: toolCalls,
      total_cost_usd: cost,
      errors: errors ? JSON.stringify(errors) : null
    })
    const sessions = L([
      session('chat-halden-workshop', 'chat', 'running', db(TODAY, '08:37'), null, null, 4, 0),
      session('chat-design-review', 'chat', 'running', db(TODAY, '08:35'), null, null, 3, 0),
      session(
        'session-meeting-prep-0830',
        'meeting_prep',
        'completed',
        db(TODAY, '08:30'),
        iso(TODAY, '08:31'),
        'Prep note for the Halden Fund call at 11:00: the new template, the September spend, the Friday deadline.',
        4,
        0
      ),
      session(
        'session-agenda-erik',
        'manual',
        'completed',
        db(TODAY, '08:10'),
        iso(TODAY, '08:12'),
        'Sent the agenda for the 11:00 call to Erik Sundberg.',
        3,
        0
      ),
      session(
        'linkedin:out-anna-1',
        'linkedin',
        'waiting_approval',
        db(TODAY, '08:02'),
        null,
        null,
        1,
        0
      ),
      session(
        'linkedin:out-jonas-1',
        'linkedin',
        'completed',
        db(TODAY, '07:55'),
        iso(TODAY, '07:58'),
        'Jonas Berg: a sales pitch. The reply was not sent.',
        2,
        0
      ),
      session('chat-dentist', 'chat', 'running', db(TODAY, '07:40'), null, null, 2, 0),
      session(
        'session-morning-0700',
        'morning_sweep',
        'completed',
        db(TODAY, '07:00'),
        iso(TODAY, '07:05'),
        'Read 14 emails, checked this week, drafted 2 replies.',
        11,
        0
      ),
      session(
        'session-evening-1004',
        'evening_sweep',
        'completed',
        db('2026-10-04', '18:00'),
        iso('2026-10-04', '18:02'),
        'Nothing new tonight. Tomorrow starts with the stand-up at 09:00.',
        6,
        0
      ),
      session(
        'session-vip-1004',
        'vip_check',
        'failed',
        db('2026-10-04', '12:30'),
        iso('2026-10-04', '12:30'),
        null,
        1,
        0,
        [{ category: 'NETWORK', message: 'Graph request failed: 503 Service Unavailable' }]
      ),
      session(
        'chat-old-invoices',
        'chat',
        'expired',
        db('2026-09-12', '10:52'),
        db('2026-09-13', '10:52'),
        null,
        2,
        0
      )
    ])

    // agent:session-actions: oldest first; output_json is the tool's result text (cut to 1000
    // characters, not necessarily JSON) and null while pending.
    const action = (id, sessionId, tool, input, output, status, created) => ({
      id,
      session_id: sessionId,
      tool_name: tool,
      input_json: input == null ? null : JSON.stringify(input),
      output_json: output == null ? null : String(output),
      status,
      created_at: created
    })
    const sessionActions = {
      'chat-halden-workshop': [
        action(
          'act-cw-1',
          'chat-halden-workshop',
          'search_emails',
          { query: 'Halden Fund', days: 14 },
          '3 emails from haldenfund.example.com in the last 14 days.',
          'executed',
          db(TODAY, '08:37')
        ),
        action(
          'act-cw-2',
          'chat-halden-workshop',
          'list_deadlines',
          {},
          'Open: Halden Fund final report, Fri 9 Oct (due in 4 days).',
          'executed',
          db(TODAY, '08:37')
        ),
        action(
          'act-cw-3',
          'chat-halden-workshop',
          'fetch_calendar',
          { start_date: '2026-10-15', end_date: '2026-10-15' },
          'Thu 15 Oct: no events before 13:00.',
          'executed',
          db(TODAY, '08:38')
        ),
        action(
          'act-cw-4',
          'chat-halden-workshop',
          'send_email',
          mariaArgs,
          null,
          'pending_approval',
          db(TODAY, '08:39')
        )
      ],
      'chat-design-review': [
        action(
          'act-dr-1',
          'chat-design-review',
          'fetch_calendar',
          { start_date: '2026-10-06', end_date: '2026-10-06' },
          'Tue 6 Oct: Investor call 08:30, Dentist 16:00.',
          'executed',
          db(TODAY, '08:35')
        ),
        action(
          'act-dr-2',
          'chat-design-review',
          'find_free_slots',
          { date: '2026-10-06', minutes: 60 },
          '1. 10:00 to 11:00  2. 11:00 to 12:00  3. 14:00 to 15:00',
          'executed',
          db(TODAY, '08:35')
        ),
        action(
          'act-dr-3',
          'chat-design-review',
          'create_calendar_event',
          reviewArgs,
          null,
          'pending_approval',
          db(TODAY, '08:36')
        )
      ],
      'session-meeting-prep-0830': [
        action(
          'act-mp-1',
          'session-meeting-prep-0830',
          'search_emails',
          { query: 'Halden Fund', days: 30 },
          '5 emails.',
          'executed',
          db(TODAY, '08:30')
        ),
        action(
          'act-mp-2',
          'session-meeting-prep-0830',
          'get_person_context',
          { name: 'Erik Sundberg' },
          'Halden Fund programme officer; 12 threads.',
          'executed',
          db(TODAY, '08:30')
        ),
        action(
          'act-mp-3',
          'session-meeting-prep-0830',
          'read_document',
          { name: 'Final report draft.docx' },
          'Page 2: September spend 412 000 SEK.',
          'executed',
          db(TODAY, '08:31')
        ),
        action(
          'act-mp-4',
          'session-meeting-prep-0830',
          'save_meeting_prep',
          { event_id: 'evt-mon-halden' },
          'Saved.',
          'executed',
          db(TODAY, '08:31')
        )
      ],
      'session-agenda-erik': [
        action(
          'act-ae-1',
          'session-agenda-erik',
          'search_emails',
          { query: 'Agenda for Monday' },
          '1 email.',
          'executed',
          db(TODAY, '08:10')
        ),
        action(
          'act-ae-2',
          'session-agenda-erik',
          'send_email',
          { to_address: P.erik.address, to_name: P.erik.name, subject: 'Agenda for Monday' },
          'Sent.',
          'approved',
          db(TODAY, '08:12')
        )
      ],
      'linkedin:out-anna-1': [
        action(
          'act-li-anna',
          'linkedin:out-anna-1',
          'linkedin_reply',
          annaArgs,
          null,
          'pending_approval',
          db(TODAY, '08:02')
        )
      ],
      'linkedin:out-jonas-1': [
        action(
          'act-li-jonas-1',
          'linkedin:out-jonas-1',
          'read_linkedin_thread',
          { thread_id: 'li-jonas-berg' },
          'not_worth · sales_pitch',
          'executed',
          db(TODAY, '07:55')
        ),
        action(
          'act-li-jonas-2',
          'linkedin:out-jonas-1',
          'linkedin_reply',
          { to: 'Jonas Berg' },
          null,
          'rejected',
          db(TODAY, '07:58')
        )
      ],
      'chat-dentist': [
        action(
          'act-dt-1',
          'chat-dentist',
          'find_free_slots',
          { date: '2026-10-06', minutes: 45 },
          '1. 16:00 to 16:45',
          'executed',
          db(TODAY, '07:40')
        ),
        action(
          'act-dt-2',
          'chat-dentist',
          'create_calendar_event',
          {
            subject: 'Dentist',
            startDateTime: '2026-10-06T16:00:00',
            endDateTime: '2026-10-06T16:45:00'
          },
          'Created.',
          'approved',
          db(TODAY, '07:41')
        )
      ],
      'session-morning-0700': [
        action(
          'act-ms-1',
          'session-morning-0700',
          'fetch_emails',
          { days: 1 },
          '14 emails.',
          'executed',
          db(TODAY, '07:00')
        ),
        action(
          'act-ms-2',
          'session-morning-0700',
          'fetch_calendar',
          { start_date: '2026-10-05', end_date: '2026-10-11' },
          '18 events, 1 conflict (Wed 14:00).',
          'executed',
          db(TODAY, '07:01')
        ),
        action(
          'act-ms-3',
          'session-morning-0700',
          'fetch_tasks',
          {},
          '8 to-dos.',
          'executed',
          db(TODAY, '07:01')
        ),
        action(
          'act-ms-4',
          'session-morning-0700',
          'draft_reply',
          { email_id: 'msg-maria-workshop' },
          'Draft generated (confidence: 0.86).',
          'executed',
          db(TODAY, '07:03')
        ),
        action(
          'act-ms-5',
          'session-morning-0700',
          'save_briefing',
          {},
          'Saved briefing 6f1d2c0a-5b7e-4c1a-9d3e-2a8b7c4e0705',
          'executed',
          db(TODAY, '07:05')
        )
      ],
      'session-vip-1004': [
        action(
          'act-vip-1',
          'session-vip-1004',
          'fetch_emails',
          { vip_only: true },
          'Graph request failed: 503 Service Unavailable',
          'error',
          db('2026-10-04', '12:30')
        )
      ]
    }

    // ---- Main chat ---------------------------------------------------------------------------

    const msg = (id, sessionId, role, content, created, toolCallsJson) => ({
      id,
      session_id: sessionId,
      role,
      content,
      tool_calls_json: toolCallsJson || null,
      created_at: created
    })
    const CW = 'chat-halden-workshop'
    // The real chat stores a tool round as a 'tool_result' row: content = the tool results,
    // tool_calls_json = the assistant turn that asked for them (text + tool_use blocks).
    const chatMessages = {
      [CW]: [
        msg('m-cw-1', CW, 'user', 'What do I still owe Halden Fund this week?', db(TODAY, '08:37')),
        msg(
          'm-cw-2',
          CW,
          'tool_result',
          JSON.stringify([
            {
              type: 'tool_result',
              tool_use_id: 'toolu_cw_01',
              content:
                '3 emails from haldenfund.example.com in the last 14 days: "Updated template for final reports" (2 Oct), "Re: Agenda for Monday" (5 Oct), "Final report for project 2025-01873" (14 Sep).'
            },
            {
              type: 'tool_result',
              tool_use_id: 'toolu_cw_02',
              content:
                'Open: Halden Fund final report, Fri 9 Oct (due in 4 days), on your list for Thursday.'
            }
          ]),
          db(TODAY, '08:37'),
          JSON.stringify([
            { type: 'text', text: 'Let me check your Halden Fund mail and the deadlines.' },
            {
              type: 'tool_use',
              id: 'toolu_cw_01',
              name: 'search_emails',
              input: { query: 'Halden Fund', days: 14 }
            },
            { type: 'tool_use', id: 'toolu_cw_02', name: 'list_deadlines', input: {} }
          ])
        ),
        msg(
          'm-cw-3',
          CW,
          'assistant',
          'One thing: the final report, due **Friday 9 October**. They changed the template last Friday, so I moved your numbers into the new one. The budget table still needs your Q3 figures.',
          db(TODAY, '08:37')
        ),
        msg(
          'm-cw-4',
          CW,
          'user',
          'Draft a reply to Maria. Thursday next week works, in the morning.',
          db(TODAY, '08:39')
        ),
        msg(
          'm-cw-5',
          CW,
          'tool_result',
          JSON.stringify([
            {
              type: 'tool_result',
              tool_use_id: 'toolu_cw_03',
              content: 'Waiting for your approval (medium risk)'
            }
          ]),
          db(TODAY, '08:39'),
          JSON.stringify([
            { type: 'tool_use', id: 'toolu_cw_03', name: 'send_email', input: mariaArgs }
          ])
        ),
        msg(
          'm-cw-6',
          CW,
          'assistant',
          'Here it is, in your own words and from your address. It is waiting for your yes in the Log.',
          db(TODAY, '08:39')
        )
      ],
      'chat-design-review': [
        msg(
          'm-dr-1',
          'chat-design-review',
          'user',
          'Can the design review move to tomorrow?',
          db(TODAY, '08:35')
        ),
        msg(
          'm-dr-2',
          'chat-design-review',
          'assistant',
          'Nils is free tomorrow from 10:00 to 11:00. Shall I send the change? It updates three guests.',
          db(TODAY, '08:36')
        ),
        msg('m-dr-3', 'chat-design-review', 'user', 'Yes, prepare it.', db(TODAY, '08:36'))
      ],
      'chat-halden-pinned': [
        msg(
          'm-vp-1',
          'chat-halden-pinned',
          'user',
          'Keep track of everything about the Halden Fund reporting here.',
          db('2026-09-28', '09:12')
        ),
        msg(
          'm-vp-2',
          'chat-halden-pinned',
          'assistant',
          'Will do. The final report is due 9 October; I will add anything new to this chat.',
          db('2026-09-28', '09:12')
        )
      ]
    }
    const chatSummary = (sessionId, first, title, pinned, archived, last, count) => ({
      sessionId,
      firstUserMessage: first,
      title,
      pinned,
      archived,
      lastMessageAt: last,
      messageCount: count
    })
    const chats = L([
      chatSummary(
        'chat-halden-pinned',
        'Keep track of everything about the Halden Fund reporting here.',
        'Halden Fund reporting',
        true,
        false,
        db('2026-10-02', '16:30'),
        11
      ),
      chatSummary(
        CW,
        'What do I still owe Halden Fund this week?',
        'Halden Fund and the workshop reply',
        false,
        false,
        db(TODAY, '08:39'),
        4
      ),
      chatSummary(
        'chat-design-review',
        'Can the design review move to tomorrow?',
        'Moving the design review',
        false,
        false,
        db(TODAY, '08:36'),
        3
      ),
      chatSummary(
        'chat-linkedin-replies',
        'Which LinkedIn messages need me?',
        'LinkedIn replies',
        false,
        false,
        db('2026-10-04', '20:15'),
        9
      ),
      chatSummary(
        'chat-demo-captions',
        'Add captions to the demo clip',
        'Captions for the demo clip',
        false,
        false,
        db('2026-10-04', '16:02'),
        12
      ),
      chatSummary(
        'chat-maria-week',
        "Here is Sam's week, put it in my calendar",
        "Sam's week from the screenshot",
        false,
        false,
        db('2026-10-02', '19:40'),
        5
      ),
      chatSummary(
        'chat-meridale',
        'Help me with the Meridale application',
        'Meridale application',
        false,
        false,
        db('2026-10-01', '14:05'),
        14
      ),
      chatSummary(
        'chat-workshop-agenda',
        'Draft an agenda for the Wrenfield workshop',
        'Workshop agenda',
        false,
        false,
        db('2026-09-29', '10:20'),
        7
      ),
      chatSummary(
        'chat-old-invoices',
        'Which invoices are unpaid?',
        null,
        false,
        true,
        db('2026-09-12', '11:00'),
        6
      )
    ])

    // ---- Freud ---------------------------------------------------------------------------------

    const FR = 'freud-2026-10-04'
    const freudMessages = {
      [FR]: [
        msg(
          'm-fr-1',
          FR,
          'user',
          'I keep pushing the Halden Fund report to the last week. Why do I do that?',
          db('2026-10-04', '21:02')
        ),
        msg(
          'm-fr-2',
          FR,
          'assistant',
          'You have said twice this month that reports feel like *proving* rather than *building*. When a task reads as an exam, starting it late keeps the verdict away a little longer. What would the report look like if it were written for Erik, who already likes the project?',
          db('2026-10-04', '21:03')
        ),
        msg(
          'm-fr-3',
          FR,
          'user',
          'Shorter, honestly. And less defensive.',
          db('2026-10-04', '21:05')
        ),
        msg(
          'm-fr-4',
          FR,
          'assistant',
          'Then start there: one page for Erik, in your own words, before the template. The budget table can come after.',
          db('2026-10-04', '21:05')
        )
      ]
    }
    const freudChats = L([
      chatSummary(
        FR,
        'I keep pushing the Halden Fund report to the last week. Why do I do that?',
        null,
        false,
        false,
        db('2026-10-04', '21:05'),
        4
      ),
      chatSummary(
        'freud-2026-09-27',
        'Weekly reflection',
        'Weekly reflection, week 39',
        true,
        false,
        db('2026-09-27', '20:30'),
        10
      ),
      chatSummary(
        'freud-2026-09-20',
        'I felt flat after the investor call',
        null,
        false,
        false,
        db('2026-09-20', '22:10'),
        6
      )
    ])
    const freudSessions = L([
      {
        id: 'fs-2026-10-04',
        session_id: FR,
        session_type: 'deep_dive',
        trigger: 'chat',
        themes_json: JSON.stringify(['procrastination on reports', 'need for approval']),
        barriers_json: JSON.stringify(['reports feel like exams']),
        insights_json: JSON.stringify(['Starting late keeps the verdict away']),
        recommendations_json: JSON.stringify([
          'Write one page for Erik before opening the template'
        ]),
        cognitive_distortions_json: JSON.stringify(['fortune telling']),
        mood_assessment: 'reflective',
        summary: 'Why the Halden Fund report keeps sliding to the last week.',
        created_at: db('2026-10-04', '21:06')
      },
      {
        id: 'fs-2026-09-27',
        session_id: 'freud-2026-09-27',
        session_type: 'weekly_reflection',
        trigger: 'schedule',
        themes_json: JSON.stringify(['energy', 'family time']),
        barriers_json: JSON.stringify(['late evenings']),
        insights_json: JSON.stringify(['Best work happens before 11:00']),
        recommendations_json: JSON.stringify(['Protect Tuesday and Thursday mornings']),
        cognitive_distortions_json: JSON.stringify([]),
        mood_assessment: 'calm',
        summary: 'Week 39: steady, tired on Thursday.',
        created_at: db('2026-09-27', '20:30')
      },
      {
        id: 'fs-2026-09-20',
        session_id: 'freud-2026-09-20',
        session_type: 'nudge',
        trigger: 'investor call',
        themes_json: JSON.stringify(['need for approval']),
        barriers_json: JSON.stringify([]),
        insights_json: JSON.stringify(['A flat call is not a no']),
        recommendations_json: JSON.stringify(['Write down what was actually said']),
        cognitive_distortions_json: JSON.stringify(['mind reading']),
        mood_assessment: 'low',
        summary: 'Flat after the investor call.',
        created_at: db('2026-09-20', '22:10')
      }
    ])
    const freudProfile = EMPTY
      ? { themes: {}, barriers: {}, distortions: {}, insights: [], recentMood: [] }
      : {
          themes: {
            'need for approval': 5,
            'procrastination on reports': 3,
            energy: 3,
            'family time': 2
          },
          barriers: { 'reports feel like exams': 3, 'late evenings': 2 },
          distortions: { 'mind reading': 2, 'fortune telling': 2 },
          insights: [
            'Best work happens before 11:00',
            'Starting late keeps the verdict away',
            'A flat call is not a no'
          ],
          recentMood: ['reflective', 'calm', 'low', 'calm']
        }

    // ---- Granola meetings ----------------------------------------------------------------------

    const meetings = L([
      {
        id: 'gr-halden-0929',
        title: 'Halden Fund mid-term check-in',
        date: iso('2026-09-29', '11:00'),
        durationMinutes: 42,
        participants: [ME.name, P.erik.name, P.lena.name],
        panelTitle: 'AI Summary',
        panelHtml:
          '<h3>Decisions</h3><ul><li>The final report is due 9 October.</li><li>September spend goes in the budget table.</li></ul><h3>Action items</h3><ul><li>Alex: send the agenda for 5 October.</li><li>Erik: confirm whether travel counts as project cost.</li></ul>',
        hasTranscript: true
      },
      {
        id: 'gr-wrenfield-0928',
        title: 'Workshop planning with Wrenfield',
        date: iso('2026-09-28', '14:00'),
        durationMinutes: 30,
        participants: [ME.name, P.maria.name],
        panelTitle: 'AI Summary',
        panelHtml:
          '<p>Maria wants a half-day workshop in mid-October for eight people.</p><ul><li>Three possible dates, mornings.</li><li>Alex brings the agenda.</li></ul>',
        hasTranscript: true
      },
      {
        id: 'gr-standup-1002',
        title: 'Stand-up',
        date: iso('2026-10-02', '09:00'),
        durationMinutes: 14,
        participants: [ME.name, P.sara.name, P.nils.name, P.ahmed.name],
        panelTitle: 'Meeting Analysis',
        panelHtml:
          '<ul><li>Onboarding flow ready for review on Monday.</li><li>Q4 roadmap draft by Sunday.</li></ul>',
        hasTranscript: false
      },
      {
        id: 'gr-meridale-1001',
        title: 'Meridale innovation loan',
        date: iso('2026-10-01', '10:00'),
        durationMinutes: 55,
        participants: [ME.name, P.johan.name],
        panelTitle: 'AI Summary',
        panelHtml:
          '<p>The committee meets on 27 October. Application and cash-flow plan wanted by the 20th.</p>',
        hasTranscript: true
      }
    ])

    // ---- LinkedIn --------------------------------------------------------------------------------

    const thread = (id, name, headline, status, more) =>
      Object.assign(
        {
          id,
          url: `https://www.linkedin.com/messaging/thread/${id}/`,
          participant_name: name,
          participant_headline: headline,
          participant_profile_url: `https://www.linkedin.com/in/${id.replace(/^li-/, '')}-example`,
          participant_degree: '2nd',
          kind: 'direct',
          status,
          status_reason: null,
          verdict: null,
          category: null,
          verdict_reason: null,
          verdict_confidence: null,
          contact_class: 'unknown',
          contact_signals: null,
          contact_override: null,
          suspicious: 0,
          agent_turns: 0,
          turn_failures: 0,
          last_inbound_at: null,
          last_outbound_at: null,
          notified_intervene_at: null,
          acknowledged_at: null,
          first_seen_at: db('2026-10-01', '09:00'),
          updated_at: db(TODAY, '08:02'),
          list_fingerprint: null,
          last_inbound_external_id: null,
          last_processed_external_id: null,
          handed_over_at: null,
          muted_at: null,
          hasPendingDraft: false
        },
        more || {}
      )
    const linkedinThreads = L([
      thread('li-anna-ek', 'Anna Ek', 'Programme lead, Northern AI Days', 'needs_approval', {
        verdict: 'probing',
        category: 'speaking_invitation',
        verdict_reason: 'A real invitation; the date and audience are still unknown',
        verdict_confidence: 0.82,
        agent_turns: 1,
        last_inbound_at: iso(TODAY, '07:48'),
        hasPendingDraft: true,
        first_seen_at: db(TODAY, '07:48')
      }),
      thread('li-dimitrios', 'Dimitrios Papadakis', 'CTO at Kyma Robotics', 'intervene', {
        participant_degree: '1st',
        contact_class: 'known',
        contact_signals: JSON.stringify(['1st degree', 'earlier messages']),
        verdict: 'intervene',
        category: 'personal',
        verdict_reason: 'An old friend asking to meet in Stockholm next week',
        verdict_confidence: 0.93,
        last_inbound_at: iso('2026-10-04', '19:20'),
        notified_intervene_at: db('2026-10-04', '19:22'),
        acknowledged_at: db('2026-10-04', '20:00')
      }),
      thread('li-lisa-forsberg', 'Lisa Forsberg', 'Talent partner, Nordic Search', 'probing', {
        verdict: 'probing',
        category: 'recruiting',
        verdict_reason: 'Asks about a board role; unclear which company',
        verdict_confidence: 0.64,
        agent_turns: 1,
        last_inbound_at: iso('2026-10-03', '10:12'),
        last_outbound_at: db('2026-10-03', '10:30')
      }),
      thread('li-jonas-berg', 'Jonas Berg', 'Growth at LeadRocket', 'not_worth', {
        participant_degree: '3rd',
        verdict: 'not_worth',
        category: 'sales_pitch',
        verdict_reason: 'A sales pitch for outbound lead generation',
        verdict_confidence: 0.95,
        agent_turns: 1,
        last_inbound_at: iso(TODAY, '07:50')
      }),
      thread('li-founders-group', 'Founders Stockholm', null, 'ineligible', {
        kind: 'group',
        status_reason: 'Group conversation',
        last_inbound_at: iso('2026-10-02', '12:00')
      }),
      thread('li-promo', 'Sponsored', 'Promoted message', 'ineligible', {
        kind: 'sponsored',
        status_reason: 'Sponsored message',
        last_inbound_at: iso('2026-09-30', '08:00')
      })
    ])
    // As db/linkedin.ts filters: 'all' leaves out ineligible threads, which no tab shows.
    const linkedinFilters = {
      all: ['new', 'probing', 'needs_approval', 'intervene', 'not_worth', 'handed_over', 'muted'],
      needs_you: ['needs_approval', 'intervene'],
      probing: ['new', 'probing'],
      closed: ['not_worth', 'handed_over', 'muted']
    }
    const linkedinMessages = {
      'li-anna-ek': [
        {
          externalId: 'li-m-1',
          author: 'them',
          text: 'Hi Alex! We are putting together the programme for Northern AI Days and would love a 20-minute talk from you on AI assistants that people actually trust. Interested?',
          sentAt: iso(TODAY, '07:48')
        }
      ],
      'li-dimitrios': [
        {
          externalId: 'li-m-2',
          author: 'them',
          text: 'The user! I am in Stockholm next week for a conference. Dinner on Wednesday or Thursday?',
          sentAt: iso('2026-10-04', '19:20')
        }
      ],
      'li-lisa-forsberg': [
        {
          externalId: 'li-m-3',
          author: 'them',
          text: 'Hello Alex, I am working on a board search for a Nordic health-tech company and your profile came up. Would you be open to a short call?',
          sentAt: iso('2026-10-03', '10:12')
        },
        {
          externalId: 'li-m-4',
          author: 'tony',
          text: 'Thank you for reaching out. Which company is it, and what would the role involve?',
          sentAt: iso('2026-10-03', '10:30')
        }
      ],
      'li-jonas-berg': [
        {
          externalId: 'li-m-5',
          author: 'them',
          text: 'Hi Alex, we help B2B founders book 30+ meetings a month with outbound. 15 minutes this week?',
          sentAt: iso(TODAY, '07:50')
        }
      ],
      'li-founders-group': [
        {
          externalId: 'li-m-6',
          author: 'them',
          text: 'Reminder: breakfast meetup on Friday at 08:00.',
          sentAt: iso('2026-10-02', '12:00')
        }
      ],
      'li-promo': []
    }
    function linkedinThreadDetail(id) {
      const t = linkedinThreads.find((x) => x.id === id)
      if (!t) return null
      const outbox =
        id === 'li-anna-ek'
          ? [
              {
                id: 'out-anna-1',
                thread_id: id,
                text: annaReply,
                origin: 'approved',
                status: 'awaiting_approval',
                scheduled_send_at: iso(TODAY, '08:02'),
                sent_at: null,
                error: null,
                approval_id: 'apr-anna-linkedin',
                created_at: db(TODAY, '08:02'),
                in_reply_to_external_id: 'li-m-1',
                matched_external_id: null,
                attempts: 0,
                updated_at: db(TODAY, '08:02')
              }
            ]
          : id === 'li-lisa-forsberg'
            ? [
                {
                  id: 'out-lisa-1',
                  thread_id: id,
                  text: linkedinMessages[id][1].text,
                  origin: 'auto',
                  status: 'sent',
                  scheduled_send_at: iso('2026-10-03', '10:28'),
                  sent_at: iso('2026-10-03', '10:30'),
                  error: null,
                  approval_id: null,
                  created_at: db('2026-10-03', '10:20'),
                  in_reply_to_external_id: 'li-m-3',
                  matched_external_id: 'li-m-4',
                  attempts: 1,
                  updated_at: db('2026-10-03', '10:30')
                }
              ]
            : []
      return {
        ok: true,
        thread: JSON.parse(JSON.stringify(t)),
        messages: linkedinMessages[id] || [],
        outbox
      }
    }
    const linkedinStatus = {
      ok: true,
      enabled: true,
      transport: 'ok',
      selfName: ME.name,
      selfProfileUrl: 'https://www.linkedin.com/in/alex-berg-example',
      lastPollAt: iso(TODAY, '08:30'),
      counts: EMPTY
        ? { intervene: 0, unacknowledgedIntervene: 0, needsApproval: 0, probing: 0, sentToday: 0 }
        : { intervene: 1, unacknowledgedIntervene: 0, needsApproval: 1, probing: 1, sentToday: 0 },
      fake: false
    }
    const linkedinDryRun = {
      reply: annaReply,
      verdict: 'probing',
      category: 'speaking_invitation',
      reason: 'A real invitation; the date and audience are still unknown',
      confidence: 0.82,
      suspicious: false
    }

    // ---- Automations, skills, goals, agents ------------------------------------------------------

    // automations:list is SELECT *: trigger_config is a JSON string, flags are 0/1, plus the columns
    // the renderer type does not declare. The rule engine knows four trigger types.
    const rule = (
      id,
      name,
      description,
      triggerType,
      config,
      agent,
      prompt,
      approval,
      enabled,
      lastFired,
      count,
      created,
      more
    ) =>
      Object.assign(
        {
          id,
          name,
          description,
          trigger_type: triggerType,
          trigger_config: JSON.stringify(config),
          action_agent: agent,
          action_prompt: prompt,
          requires_approval: approval,
          enabled,
          last_fired_at: lastFired,
          fire_count: count,
          created_at: created,
          trigger_logic: 'simple',
          compound_config: null,
          created_by: 'user',
          model_override: null,
          max_concurrent: 1,
          backpressure_strategy: 'skip',
          last_error: null,
          consecutive_failures: 0
        },
        more || {}
      )
    // Mostly the plain kinds, which need no online model: a task for the list, a reminder, a look at the web.
    const automations = L([
      rule('rule-monday-plan', 'Plan the week', '', 'schedule', { cron: '0 7 * * 1' }, 'task', 'Plan the week', 0, 1, db('2026-10-05', '07:00'), 31, db('2026-03-02', '09:10')),
      rule('rule-invoices', 'Send the invoices', '', 'schedule', { cron: '0 9 1 * *' }, 'task', 'Send the invoices', 0, 1, db('2026-10-01', '09:00'), 7, db('2026-03-09', '11:20')),
      rule('rule-stretch', 'Stand up and stretch', '', 'schedule', { cron: '0 15 * * 1-5' }, 'remind', 'Stand up and stretch', 0, 1, db('2026-10-02', '15:00'), 142, db('2026-03-16', '15:02')),
      rule('rule-mum', 'Call Mum', '', 'schedule', { cron: '30 18 * * 0' }, 'remind', 'Call Mum', 0, 1, db('2026-10-04', '18:30'), 29, db('2026-03-20', '19:44')),
      rule(
        'rule-halden-calls',
        'New calls from Halden Fund',
        '',
        'watch',
        { cron: '0 8 * * 1-5', urls: ['https://haldenfund.example.com/calls'] },
        'coordinator',
        'Tell me when Halden Fund opens a new call for proposals.',
        0,
        1,
        db('2026-10-05', '08:00'),
        88,
        db('2026-05-19', '10:00')
      ),
      rule(
        'rule-week-review',
        'Write me a short review of the week',
        '',
        'schedule',
        { cron: '0 16 * * 5' },
        'coordinator',
        'Write me a short review of the week: what got done, what slipped, who is waiting.',
        1,
        1,
        db('2026-10-02', '16:00'),
        18,
        db('2026-05-29', '16:30')
      ),
      rule(
        'rule-reflection',
        'A look back at the week with Freud',
        '',
        'schedule',
        { cron: '0 20 * * 0' },
        'freud_agent',
        'Look back at the week with me.',
        0,
        0,
        db('2026-09-27', '20:00'),
        12,
        db('2026-06-14', '20:05')
      ),
      rule('rule-talk-title', 'Send the title of the talk to Anna', '', 'at', { at: iso('2026-10-08', '09:00') }, 'remind', 'Send the title of the talk to Anna', 0, 1, null, 0, db('2026-10-03', '10:12'))
    ])

    const skill = (id, name, description, tools, builtin, enabled, more) =>
      Object.assign(
        {
          id,
          name,
          description,
          tools_json: JSON.stringify(tools),
          prompt_context: null,
          builtin,
          enabled,
          created_at: db('2026-06-01', '10:00'),
          version: 1,
          success_count: 0,
          failure_count: 0,
          last_used_at: null,
          auto_generated: 0,
          performance_score: 0.5
        },
        more || {}
      )
    const skills = L([
      skill(
        'email',
        'Email',
        'Read, search, draft and send email (sending needs your yes).',
        ['fetch_emails', 'search_emails', 'draft_reply', 'send_email'],
        1,
        1,
        {
          success_count: 412,
          failure_count: 9,
          last_used_at: db(TODAY, '08:39'),
          performance_score: 0.94
        }
      ),
      skill(
        'calendar',
        'Calendar',
        'Read the week, find free slots, create and move events.',
        ['fetch_calendar', 'find_free_slots', 'create_calendar_event', 'update_calendar_event'],
        1,
        1,
        {
          success_count: 288,
          failure_count: 6,
          last_used_at: db(TODAY, '08:36'),
          performance_score: 0.96
        }
      ),
      skill(
        'tasks',
        'Things',
        'Read and add tasks in Things 3.',
        ['fetch_tasks', 'add_task', 'complete_task'],
        1,
        1,
        {
          success_count: 131,
          failure_count: 2,
          last_used_at: db(TODAY, '07:01'),
          performance_score: 0.97
        }
      ),
      skill(
        'deadlines',
        'Deadlines',
        'Find dates in mail and keep the deadline ledger.',
        ['list_deadlines', 'confirm_deadline'],
        1,
        1,
        {
          success_count: 57,
          failure_count: 1,
          last_used_at: db(TODAY, '08:37'),
          performance_score: 0.95
        }
      ),
      skill(
        'linkedin',
        'LinkedIn',
        'Read the inbox and reply after your yes.',
        ['read_linkedin_thread', 'linkedin_reply'],
        1,
        1,
        {
          success_count: 23,
          failure_count: 3,
          last_used_at: db(TODAY, '08:02'),
          performance_score: 0.85
        }
      ),
      skill(
        'halden-report',
        'Halden Fund reporting',
        'Fill Halden Fund report templates from the project drafts.',
        ['search_emails', 'read_document'],
        0,
        1,
        {
          auto_generated: 1,
          version: 3,
          success_count: 4,
          failure_count: 1,
          last_used_at: db('2026-10-02', '17:00'),
          performance_score: 0.78
        }
      ),
      skill('studio', 'Studio', 'Edit videos on the Studio timeline.', ['studio_edit'], 1, 0)
    ])

    const goal = (id, title, description, expr, schedule, enabled, checked, status) => ({
      id,
      title,
      description,
      check_expression: expr,
      schedule,
      enabled,
      last_checked_at: checked,
      last_status: status,
      created_at: db('2026-06-01', '10:00')
    })
    const goals = L([
      goal(
        'inbox_under_control',
        'Inbox under control',
        'Nothing important waits more than a day for a reply.',
        'unanswered_important_older_than_hours(24) == 0',
        'hourly',
        1,
        db(TODAY, '08:00'),
        'met'
      ),
      goal(
        'meetings_prepped',
        'Meetings prepped',
        'Every external meeting today has a prep note an hour before.',
        'meetings_without_prep(today) == 0',
        'every_15min',
        1,
        db(TODAY, '08:30'),
        'met'
      ),
      goal(
        'tasks_reviewed',
        'Tasks reviewed',
        'Overdue tasks are moved or done by the evening sweep.',
        'overdue_tasks() == 0',
        'on_sweep',
        1,
        db('2026-10-04', '18:00'),
        'not met: 1 overdue'
      ),
      goal(
        'weekends_free',
        'Weekends with the family',
        'No work events on Saturday and Sunday.',
        'work_events(weekend) == 0',
        'on_sweep',
        0,
        null,
        null
      )
    ])

    const agents = L([
      {
        id: 'coordinator',
        name: 'Coordinator',
        description: 'Routes work to the other agents.',
        skill_ids: JSON.stringify(['email', 'calendar', 'tasks', 'memory']),
        model: 'inkling',
        system_prompt: null,
        memory_namespace: null,
        max_tool_calls: 25,
        builtin: 1,
        enabled: 1,
        created_at: db('2026-06-01', '10:00')
      },
      {
        id: 'general',
        name: 'General',
        description: 'The main assistant.',
        skill_ids: JSON.stringify(['email', 'calendar', 'tasks', 'deadlines']),
        model: 'inkling',
        system_prompt: null,
        memory_namespace: null,
        max_tool_calls: 20,
        builtin: 1,
        enabled: 1,
        created_at: db('2026-06-01', '10:00')
      },
      {
        id: 'email',
        name: 'Email',
        description: 'Triage and drafts.',
        skill_ids: JSON.stringify(['email']),
        model: 'inkling',
        system_prompt: null,
        memory_namespace: 'email',
        max_tool_calls: 12,
        builtin: 1,
        enabled: 1,
        created_at: db('2026-06-01', '10:00')
      },
      {
        id: 'calendar',
        name: 'Calendar',
        description: 'Scheduling and prep.',
        skill_ids: JSON.stringify(['calendar']),
        model: 'inkling',
        system_prompt: null,
        memory_namespace: 'calendar',
        max_tool_calls: 12,
        builtin: 1,
        enabled: 1,
        created_at: db('2026-06-01', '10:00')
      },
      {
        id: 'tasks',
        name: 'Tasks',
        description: 'Things 3.',
        skill_ids: JSON.stringify(['tasks']),
        model: 'inkling',
        system_prompt: null,
        memory_namespace: null,
        max_tool_calls: 8,
        builtin: 1,
        enabled: 1,
        created_at: db('2026-06-01', '10:00')
      }
    ])

    // ---- Settings ----------------------------------------------------------------------------------

    const settings = {
      name: 'Alex',
      about: 'Founder of Farrowdale Labs, a company of five that builds an assistant for small teams. Best before 11:00. Sam is my partner and works clinic shifts.',
      morningSweedTime: '07:00',
      middaySweepTime: '12:00',
      eveningSweedTime: '18:00',
      maxDailyCostUsd: 5,
      autonomyMode: 'balanced',
      leaveAlerts: true,
      leaveMinutes: 25,
      keepAwake: true,
      sleepStart: '01:00',
      sleepEnd: '06:00',
      founderName: 'Alex Berg'
    }
    const agentContext =
      '# About Alex\n\nFounder of Farrowdale Labs (Stockholm). Works best before 11:00. Sam is your partner; the clinic shifts are context, never a conflict.\n\n# How to write\n\nShort, warm, no exclamation marks. Every message to someone else opens with "I\'m Tony, Alex\'s AI assistant."\n\n# Current projects\n\n- Halden Fund project 2025-01873: final report due 9 October 2026.\n- Wrenfield workshop with Maria Lindqvist, mid-October.\n- Meridale innovation loan application.'
    const proposedUpdates =
      '- Add: "Prefers workshops in the morning, 09:00 to 12:00." (from 3 chats this week)\n- Update: the Meridale application is due 20 October, not "end of October".'
    const usage = {
      provider: 'local',
      models: {
        briefing: 'inkling',
        triage: 'inkling',
        draft: 'inkling',
        agent: 'inkling'
      },
      maxDailyCostUsd: 5,
      today: { costUsd: 0, inputTokens: 184230, outputTokens: 12940, calls: 37 },
      month: { costUsd: 0, inputTokens: 1932400, outputTokens: 141220, calls: 412 },
      todayByModel: [
        { model: 'inkling', costUsd: 0, inputTokens: 184230, outputTokens: 12940, calls: 37 }
      ]
    }
    const mcpServers = L([
      { name: 'mimiq', connected: true, toolCount: 14 },
      { name: 'things', connected: true, toolCount: 9 },
      { name: 'granola', connected: false, toolCount: 0, error: 'Not signed in' }
    ])
    const testLocalLLM = {
      ok: true,
      modelCount: 3,
      models: ['inkling', 'inkling-small', 'embedder'],
      hasTargetModel: true,
      targetModel: 'inkling',
      endpoint: 'http://127.0.0.1:11434/v1'
    }
    const health = {
      outlook: true,
      things3: true,
      apiKey: true,
      lastBriefing: briefing.generatedAt,
      dailyCost: 0
    }
    const calendars = [
      {
        id: 'cal-alex',
        name: 'Calendar',
        owner: ME.name,
        address: ME.address,
        isDefault: true,
        canEdit: true,
        mine: true
      },
      {
        id: "cal-sam",
        name: "Sam",
        owner: "Sam",
        address: P.sam.address,
        isDefault: false,
        canEdit: false,
        mine: false
      },
      {
        id: 'cal-holidays',
        name: 'Holidays in Sweden',
        owner: null,
        address: null,
        isDefault: false,
        canEdit: false,
        mine: true
      }
    ]

    // ---- Behavior, user model, memory ------------------------------------------------------------

    const rhythm = []
    for (let d = 0; d < 7; d++) {
      const row = []
      for (let h = 0; h < 24; h++) {
        const weekday = d >= 1 && d <= 5
        let v = 0
        if (h >= 5 && h <= 8) v = weekday ? 6 + ((d * 3 + h) % 5) : 1
        else if (h >= 9 && h <= 15) v = weekday ? 2 + ((d + h) % 4) : 1
        else if (h >= 18 && h <= 20) v = 1 + ((d + h) % 3)
        row.push(EMPTY ? 0 : v)
      }
      rhythm.push(row)
    }
    const person = (id, label, nodeType, mentions, threads, last) => ({
      id,
      label,
      nodeType,
      mentionCount: mentions,
      threadCount: threads,
      lastSeenAt: last
    })
    const topic = (id, label, mentions, last) => ({
      id,
      label,
      mentionCount: mentions,
      lastSeenAt: last
    })
    // behavior.report: the numbers of the approved Behavior mockup (22 Sep to 5 Oct 2026). A
    // function of the range; 30 days prepends 16 invented earlier days. `?empty=1` zeroes it.
    const behaviorReport = (rangeDays) => {
      const r14 = {
        mailIn: [21, 17, 10, 7, 1, 3, 19, 6, 13, 23, 15, 1, 5, 6],
        mailOut: [4, 8, 6, 2, 1, 0, 6, 3, 4, 3, 8, 0, 0, 1],
        liIn: [5, 3, 0, 1, 1, 1, 3, 4, 5, 1, 2, 0, 3, 0],
        done: [0, 2, 3, 0, 0, 0, 4, 1, 0, 4, 6, 0, 0, 2],
        chats: [12, 4, 0, 0, 2, 1, 7, 2, 8, 1, 3, 1, 3, 6]
      }
      const early = {
        mailIn: [9, 12, 14, 6, 2, 1, 11, 16, 8, 10, 12, 3, 0, 14, 18, 9],
        mailOut: [3, 5, 6, 2, 0, 0, 4, 7, 3, 4, 5, 1, 0, 6, 5, 2],
        liIn: [2, 1, 3, 0, 0, 0, 2, 4, 1, 2, 3, 0, 1, 2, 3, 1],
        done: [1, 0, 2, 3, 0, 0, 1, 2, 4, 0, 1, 0, 0, 3, 2, 1],
        chats: [3, 5, 2, 1, 0, 0, 4, 6, 3, 2, 5, 0, 1, 7, 3, 2]
      }
      const pick = (k) => (rangeDays === 30 ? early[k].concat(r14[k]) : r14[k].slice(14 - rangeDays))
      const dayList = []
      for (let i = rangeDays - 1; i >= 0; i--) {
        const d = at(TODAY, '12:00')
        d.setDate(d.getDate() - i)
        dayList.push(`${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`)
      }
      const z = (arr) => (EMPTY ? arr.map(() => 0) : arr)
      const tile = (series) => {
        const s = z(series)
        let pv = 0
        let pd = null
        s.forEach((v, i) => {
          if (v > pv) {
            pv = v
            pd = dayList[i]
          }
        })
        return {
          total: s.reduce((a, b) => a + b, 0),
          series: s,
          peakDate: pd,
          peakValue: pv,
          activeDays: s.filter((v) => v > 0).length
        }
      }
      const mailIn = tile(pick('mailIn'))
      const mailOut = tile(pick('mailOut'))
      const grid = Array.from({ length: 7 }, () => new Array(24).fill(0))
      // '<weekday Sun=0>|<hour>|<count>' from the mockup, mapped onto Monday-first rows.
      const raw =
        '0|10|1 0|11|1 0|12|1 0|14|1 0|17|3 0|18|3 0|19|4 0|20|9 0|21|2 1|07|1 1|09|5 1|10|6 1|11|9 1|12|2 1|13|2 1|14|5 1|15|6 1|17|1 1|18|2 1|19|2 1|20|3 1|21|2 1|22|1 2|06|3 2|07|5 2|08|1 2|09|2 2|10|6 2|12|3 2|13|3 2|14|9 2|15|5 2|16|1 2|17|1 2|18|2 2|19|1 2|20|16 2|21|1 2|22|3 2|23|1 3|07|3 3|08|2 3|09|4 3|10|9 3|11|7 3|12|4 3|13|1 3|14|5 3|15|3 3|16|4 3|18|3 3|19|3 3|20|7 4|08|3 4|09|4 4|10|1 4|11|4 4|12|1 4|13|10 4|14|10 4|15|2 4|16|5 4|17|1 4|18|5 4|19|6 4|20|2 4|21|3 4|23|1 5|07|1 5|08|3 5|09|4 5|10|7 5|11|7 5|12|1 5|13|2 5|14|1 5|15|1 5|17|5 5|18|2 5|19|5 5|20|1 6|12|1 6|13|1 6|14|1 6|15|3 6|16|1 6|17|1 6|20|3 6|21|1'
      let rTotal = 0
      let rMax = 0
      let rPeak = null
      if (!EMPTY) {
        raw.split(' ').forEach((s) => {
          const [w, h, n] = s.split('|').map(Number)
          const row = (w + 6) % 7
          grid[row][h] = n
          rTotal += n
          if (n > rMax) {
            rMax = n
            rPeak = { weekday: row, hour: h, count: n }
          }
        })
      }
      const hourData = { 7: [1, 120], 9: [4, 962], 10: [11, 490], 11: [62, 2177], 12: [9, 180], 13: [4, 96], 14: [7, 2104], 15: [18, 655], 16: [1, 0], 18: [9, 906], 19: [19, 182], 20: [13, 770], 21: [2, 175], 22: [1, 0], 23: [11, 3023] }
      const hours = Array.from({ length: 24 }, (_, hour) => {
        const d = EMPTY ? null : hourData[hour]
        return { hour, count: d ? d[0] : 0, avgWaitMinutes: d && d[1] ? d[1] : null }
      })
      const tools = EMPTY
        ? []
        : [
            { label: 'Read calendar', approved: 47, rejected: 0 },
            { label: 'Create event', approved: 24, rejected: 4 },
            { label: 'Read mail', approved: 24, rejected: 0 },
            { label: 'Update event', approved: 4, rejected: 3 },
            { label: 'Delete event', approved: 1, rejected: 2 }
          ]
      const people = EMPTY
        ? []
        : [
            { name: 'Michael Yngfors', thisWeek: 10, lastWeek: 1 },
            { name: 'Wenting Hu', thisWeek: 6, lastWeek: 0 },
            { name: 'Unikum', thisWeek: 4, lastWeek: 3 },
            { name: 'Adobe Sign', thisWeek: 3, lastWeek: 0 },
            { name: 'Emelie Heimersson', thisWeek: 3, lastWeek: 0 }
          ]
      const learned = EMPTY
        ? []
        : [
            ['people', 'People', 2], ['rhythm', 'Rhythm', 1], ['style', 'Style', 1], ['topics', 'Topics', 1],
            ['senders', 'Senders', 1], ['commitments', 'Commitments', 1], ['comms', 'Comms', 1],
            ['briefing_stats', 'Briefing', 1], ['linkedin_stats', 'LinkedIn', 1]
          ].map(([kind, label, count]) => ({ kind, label, count }))
      // &mood=1 draws the mood chart (the real data has 2 Freud sessions, which is not enough).
      const moodOn = !EMPTY && /[?&]mood=1/.test(location.search)
      const moodDays = []
      for (let i = 89; i >= 0; i--) {
        const d = at(TODAY, '12:00')
        d.setDate(d.getDate() - i)
        moodDays.push(`${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`)
      }
      const mood = {
        sessions: EMPTY ? 0 : moodOn ? 7 : 2,
        enough: moodOn,
        points: moodOn
          ? [[10, 'frustrated', 2], [24, 'anxious', 2], [41, 'calm', 4], [55, 'focused', 5], [63, 'curious', 4], [77, 'anxious', 2], [86, 'calm', 4]].map(([i, m, s]) => ({
              at: `${moodDays[i]}T18:00:00.000Z`, date: moodDays[i], mood: m, score: s
            }))
          : [],
        workload: moodDays.map((date, i) => ({ date, mails: EMPTY ? 0 : (i * 7 + (i % 5) * 4) % 17 + (i % 7 === 5 || i % 7 === 6 ? 0 : 6) }))
      }
      return {
        rangeDays,
        generatedAt: now.toISOString(),
        timezone: 'Europe/Stockholm',
        days: dayList,
        voice: EMPTY
          ? 'I do not have enough of your weeks yet to say anything true about them.'
          : 'You answered **86%** of the mail you replied to within a day. You write most on **Tuesday evenings around 20:00**. The only time you say no to me is when I touch your calendar.',
        kpis: {
          mailIn,
          mailOut,
          linkedinIn: tile(pick('liIn')),
          briefingDone: tile(pick('done')),
          chats: tile(pick('chats'))
        },
        pulse: dayList.map((date, i) => ({ date, received: mailIn.series[i], sent: mailOut.series[i] })),
        rhythm: { grid, total: rTotal, max: rMax, peak: rPeak },
        replySpeed: EMPTY
          ? { total: 0, withinHour: 0, sameDay: 0, overDay: 0, medianMinutes: null }
          : { total: 49, withinHour: 15, sameDay: 27, overDay: 7, medianMinutes: 160 },
        decisions: {
          tools,
          approved: EMPTY ? 0 : 100,
          rejected: EMPTY ? 0 : 9,
          medianApproveMinutes: EMPTY ? null : 44,
          medianRejectMinutes: EMPTY ? null : 400,
          allRejectionsCalendarWrites: !EMPTY
        },
        hours,
        people,
        learned,
        mood,
        ledes: {
          pulse: EMPTY
            ? 'Mail in above the line, mail you sent below, per day.'
            : 'Mail in above the line, mail you sent below, per day. **Thu 1 Oct** was the heaviest day with 23 received.',
          rhythm: EMPTY
            ? 'Mail you sent in the last 60 days by weekday and hour. Darker means more.'
            : 'Mail you sent in the last 60 days by weekday and hour. Darker means more. Your peak is **Tuesday at 20:00** with 16.',
          speed: EMPTY
            ? 'Outlook threads you answered in the last 30 days, by time from their message to your first reply.'
            : '49 Outlook threads you answered in 30 days, by time from their message to your first reply. The median reply took **2.7 h**.',
          decisions: EMPTY
            ? 'Approvals over 60 days, by tool.'
            : 'Approvals over 60 days, by tool. **Every rejection was a calendar write.** Typically you take 44 min to approve and 6.7 h to reject.',
          hours: EMPTY
            ? 'Approve and reject decisions by hour of day.'
            : 'All 172 approve/reject decisions by hour. **11:00 is your decision hour** (62); 23:00 is the slowest.',
          people: EMPTY
            ? 'Messages from people, this week against last week.'
            : 'Messages from people, this week against last week. Michael Yngfors went from 1 to 10.',
          learned: EMPTY ? 'Nothing in your user model yet.' : 'The 10 facts in your user model, by kind.'
        }
      }
    }

    const userPatterns = {
      ok: true,
      counts: EMPTY
        ? { people: 0, topics: 0, themes: 0, freudSessions: 0, chatsThisWeek: 0, memoriesTotal: 0 }
        : {
            people: 64,
            topics: 38,
            themes: 7,
            freudSessions: 12,
            chatsThisWeek: 9,
            memoriesTotal: 214
          },
      topPeople: L([
        person(1, 'Halden Fund', 'ORG', 41, 12, db(TODAY, '08:37')),
        person(2, P.maria.name, 'PERSON', 22, 6, db(TODAY, '08:39')),
        person(3, P.erik.name, 'PERSON', 19, 7, db(TODAY, '08:21')),
        person(4, 'Meridale application', 'PROJECT', 15, 4, db('2026-10-01', '15:42')),
        person(5, "Sam", 'PERSON', 14, 0, db('2026-10-02', '19:40')),
        person(6, P.nils.name, 'PERSON', 11, 5, db(TODAY, '07:58'))
      ]),
      recentTopics: L([
        topic(20, 'final report', 12, db(TODAY, '08:37')),
        topic(21, 'workshop', 8, db(TODAY, '08:39')),
        topic(22, 'budget table', 6, db(TODAY, '07:05')),
        topic(23, 'cash-flow plan', 5, db('2026-10-01', '15:42')),
        topic(24, 'onboarding flow', 4, db(TODAY, '07:58'))
      ]),
      freud: {
        themes: L([
          { label: 'need for approval', count: 5 },
          { label: 'procrastination on reports', count: 3 },
          { label: 'energy', count: 3 }
        ]),
        barriers: L([
          { label: 'reports feel like exams', count: 3 },
          { label: 'late evenings', count: 2 }
        ]),
        distortions: L([
          { label: 'mind reading', count: 2 },
          { label: 'fortune telling', count: 2 }
        ]),
        moodTimeline: L([
          { mood: 'low', at: db('2026-09-20', '22:10') },
          { mood: 'calm', at: db('2026-09-27', '20:30') },
          { mood: 'calm', at: db('2026-10-01', '21:00') },
          { mood: 'reflective', at: db('2026-10-04', '21:06') }
        ])
      },
      rhythm,
      journal: L([
        {
          id: 301,
          category: 'preferences',
          key: 'workshop_time',
          value: 'Prefers workshops in the morning, 09:00 to 12:00.',
          updatedAt: db(TODAY, '08:39')
        },
        {
          id: 302,
          category: 'projects',
          key: 'halden_final_report',
          value: 'Final report due 9 October 2026; new template with a budget table.',
          updatedAt: db(TODAY, '07:05')
        },
        {
          id: 303,
          category: 'family',
          key: 'maria_shifts',
          value: 'Sam works clinic shifts; they are context, never a conflict.',
          updatedAt: db('2026-10-02', '19:40')
        }
      ])
    }
    const behaviorClusters = L([
      {
        id: 1,
        label: 'Morning triage',
        member_count: 96,
        dominant_tools: ['fetch_emails', 'draft_reply'],
        dominant_topics: ['inbox', 'replies'],
        time_distribution: { morning: 0.8, afternoon: 0.15, evening: 0.05 },
        mood_distribution: { calm: 0.6, focused: 0.4 },
        previous_label: null,
        label_changed_at: null,
        last_relabeled_at: db('2026-10-04', '03:00'),
        created_at: db('2026-08-01', '03:00')
      },
      {
        id: 2,
        label: 'Scheduling',
        member_count: 71,
        dominant_tools: ['fetch_calendar', 'find_free_slots'],
        dominant_topics: ['meetings', 'workshop'],
        time_distribution: { morning: 0.5, afternoon: 0.4, evening: 0.1 },
        mood_distribution: { calm: 0.7, scattered: 0.3 },
        previous_label: 'Calendar checks',
        label_changed_at: db('2026-09-20', '03:00'),
        last_relabeled_at: db('2026-10-04', '03:00'),
        created_at: db('2026-08-01', '03:00')
      },
      {
        id: 3,
        label: 'Reporting',
        member_count: 38,
        dominant_tools: ['search_emails', 'read_document'],
        dominant_topics: ['Halden Fund', 'final report'],
        time_distribution: { morning: 0.3, afternoon: 0.3, evening: 0.4 },
        mood_distribution: { anxious: 0.5, focused: 0.5 },
        previous_label: null,
        label_changed_at: null,
        last_relabeled_at: db('2026-10-04', '03:00'),
        created_at: db('2026-08-15', '03:00')
      },
      {
        id: 4,
        label: 'Evening reflection',
        member_count: 24,
        dominant_tools: ['freud_chat'],
        dominant_topics: ['energy', 'family'],
        time_distribution: { evening: 1 },
        mood_distribution: { calm: 0.7, depleted: 0.3 },
        previous_label: null,
        label_changed_at: null,
        last_relabeled_at: db('2026-10-04', '03:00'),
        created_at: db('2026-08-20', '03:00')
      }
    ])
    const behaviorInsights = {
      ok: true,
      source: 'cache',
      generated_at: iso(TODAY, '03:00'),
      suppressed: { n_floor: 5, span_floor: 14, concentration_floor: 0.4 },
      insights: L([
        {
          id: 'behavior_time:1:morning',
          kind: 'behavior_time',
          cluster_id: 1,
          cluster_label: 'Morning triage',
          axis_value: 'morning',
          sentence: 'Triage happens before 10:00 on most weekdays.',
          citation: '78 of 96 units, 52 days',
          n: 78,
          span_days: 52.4,
          lift: 2.1,
          unit_ids: [1, 2, 3],
          earliest_at: db('2026-08-14', '07:10'),
          latest_at: db(TODAY, '07:05'),
          pinned: true
        },
        {
          id: 'behavior_mood:3:anxious',
          kind: 'behavior_mood',
          cluster_id: 3,
          cluster_label: 'Reporting',
          axis_value: 'anxious',
          sentence: 'Reporting work comes with anxiety twice as often as other work.',
          citation: '19 of 38 units, 41 days',
          n: 19,
          span_days: 40.6,
          lift: 2.0,
          unit_ids: [4, 5],
          earliest_at: db('2026-08-25', '20:00'),
          latest_at: db('2026-10-02', '17:00'),
          pinned: false
        }
      ])
    }
    const userModelFacts = {
      ok: true,
      total: EMPTY ? 0 : 7,
      pinned: EMPTY ? 0 : 1,
      rejected: EMPTY ? 0 : 1,
      rejections: EMPTY ? 0 : 1,
      purposes: [
        'chat',
        'agent',
        'freud',
        'briefing',
        'classify',
        'draft_known',
        'draft_unknown',
        'linkedin_known',
        'linkedin_unknown'
      ],
      generatedAt: iso(TODAY, '07:00'),
      groups: L([
        {
          kind: 'preferences',
          label: 'Preferences',
          rows: [
            {
              kind: 'preferences',
              key: 'workshop_time',
              value: 'Workshops in the morning, 09:00 to 12:00',
              provenance: 'derived',
              confidence: 0.81,
              sensitivity: 'low',
              evidence: '3 chats this week',
              ageDays: 0.1,
              expiresInDays: 90,
              derivedValue: null
            },
            {
              kind: 'preferences',
              key: 'reply_tone',
              value: 'Short and warm, no exclamation marks',
              provenance: 'pinned',
              confidence: 1,
              sensitivity: 'low',
              evidence: null,
              ageDays: 34,
              expiresInDays: null,
              derivedValue: null
            },
            {
              kind: 'preferences',
              key: 'meeting_length',
              value: 'Prefers 45-minute meetings',
              provenance: 'rejected',
              confidence: 0.4,
              sensitivity: 'low',
              evidence: '6 events',
              ageDays: 12,
              expiresInDays: null,
              derivedValue: null
            }
          ]
        },
        {
          kind: 'people',
          label: 'People',
          rows: [
            {
              kind: 'people',
              key: 'maria',
              value: 'Sam is your partner; the clinic shifts are context, never a conflict',
              provenance: 'derived',
              confidence: 0.98,
              sensitivity: 'high',
              evidence: 'calendar and 14 chats',
              ageDays: 3,
              expiresInDays: null,
              derivedValue: null
            },
            {
              kind: 'people',
              key: 'erik_sundberg',
              value: 'Erik Sundberg is the Halden Fund programme officer',
              provenance: 'derived',
              confidence: 0.9,
              sensitivity: 'low',
              evidence: '12 threads',
              ageDays: 1,
              expiresInDays: 60,
              derivedValue: null
            }
          ]
        },
        {
          kind: 'rhythm',
          label: 'Rhythm and habits',
          rows: [
            {
              kind: 'rhythm',
              key: 'focus_hours',
              value: 'Best focus before 11:00',
              provenance: 'derived',
              confidence: 0.77,
              sensitivity: 'low',
              evidence: '52 days of activity',
              ageDays: 2,
              expiresInDays: 30,
              derivedValue: 'Best focus 08:00 to 10:30'
            },
            {
              kind: 'rhythm',
              key: 'weekend',
              value: 'Keeps weekends for the family',
              provenance: 'derived',
              confidence: 0.7,
              sensitivity: 'medium',
              evidence: '9 weekends',
              ageDays: 6,
              expiresInDays: 30,
              derivedValue: null
            }
          ]
        }
      ])
    }
    const memorySummary = EMPTY
      ? {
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
      : {
          ok: true,
          people: 64,
          topics: 38,
          projects: 9,
          tasks: 8,
          memories: 214,
          freudSessions: 12,
          chatsThisWeek: 9,
          emails: 1840
        }

    // ---- Context graph -------------------------------------------------------------------------------

    const node = (id, slug, label, type, mentions, aliases, last) => ({
      id,
      slug,
      label,
      node_type: type,
      aliases: aliases || [],
      source_type: 'email',
      mention_count: mentions,
      first_seen_at: db('2026-06-01', '10:00'),
      last_seen_at: last || db(TODAY, '07:05')
    })
    const gNodes = L([
      node(1, 'alex_berg', ME.name, 'PERSON', 120, ['Alex']),
      node(2, 'halden', 'Halden Fund', 'ORG', 41),
      node(3, 'erik_sundberg', P.erik.name, 'PERSON', 19, ['Erik']),
      node(4, 'lena_ahl', P.lena.name, 'PERSON', 12, ['Lena']),
      node(5, 'halden_final_report', 'Halden Fund final report', 'PROJECT', 18),
      node(6, 'maria_lindqvist', P.maria.name, 'PERSON', 22, ['Maria']),
      node(7, 'wrenfield', 'Wrenfield', 'ORG', 14),
      node(8, 'wrenfield_workshop', 'Wrenfield workshop', 'PROJECT', 9),
      node(9, 'meridale', 'Meridale', 'ORG', 15),
      node(10, 'johan_nyberg', P.johan.name, 'PERSON', 8, ['Johan']),
      node(11, 'budget_table', 'budget table', 'TOPIC', 6),
      node(12, 'cash_flow_plan', 'cash-flow plan', 'TOPIC', 5),
      node(13, 'nils_ekstrom', P.nils.name, 'PERSON', 11, ['Nils']),
      node(14, 'design_review', 'design review', 'TOPIC', 7),
      node(15, 'q3_figures', 'Fill in the Q3 figures', 'TASK', 3),
      node(16, "sam", "Sam", 'PERSON', 14),
      node(17, 'morning_triage', 'Morning triage', 'BEHAVIOR', 96),
      node(18, 'tod_morning', 'morning', 'TIME_OF_DAY', 140)
    ])
    let edgeId = 0
    const edge = (s, pred, o, w) => ({
      id: ++edgeId,
      subject_id: s,
      predicate: pred,
      object_id: o,
      weight: w,
      source_type: 'email',
      last_seen_at: db(TODAY, '07:05')
    })
    const gEdges = EMPTY
      ? []
      : [
          edge(3, 'MEMBER_OF', 2, 5),
          edge(4, 'MEMBER_OF', 2, 4),
          edge(5, 'RELATED_TO', 2, 6),
          edge(1, 'ASSIGNED_TO', 5, 4),
          edge(6, 'MEMBER_OF', 7, 5),
          edge(8, 'RELATED_TO', 7, 4),
          edge(1, 'RELATED_TO', 8, 3),
          edge(10, 'MEMBER_OF', 9, 4),
          edge(12, 'ABOUT', 9, 3),
          edge(11, 'ABOUT', 5, 4),
          edge(15, 'ADVANCES', 5, 3),
          edge(13, 'RELATED_TO', 14, 3),
          edge(1, 'RELATED_TO', 16, 6),
          edge(1, 'MENTIONS', 3, 5),
          edge(1, 'MENTIONS', 6, 4),
          edge(17, 'AT_TIME', 18, 7),
          edge(1, 'TOUCHES', 17, 5)
        ]
    const contextGraph = { nodes: gNodes, edges: gEdges }
    function graphNodeDetails(nodeId) {
      const n = gNodes.find((x) => x.id === Number(nodeId))
      if (!n) return { ok: false, error: 'Node not found' }
      const neighbors = gEdges
        .filter((e) => e.subject_id === n.id || e.object_id === n.id)
        .map((e) => {
          const otherId = e.subject_id === n.id ? e.object_id : e.subject_id
          const o = gNodes.find((x) => x.id === otherId)
          return Object.assign({}, o, {
            weight: e.weight,
            predicate: e.predicate,
            direction: e.subject_id === n.id ? 'out' : 'in'
          })
        })
      return {
        ok: true,
        node: n,
        neighbors,
        recentSources: [
          {
            id: 501,
            category: 'projects',
            key: 'halden_final_report',
            value: 'Final report due 9 October 2026; new template with a budget table.',
            updated_at: db(TODAY, '07:05')
          }
        ],
        // Filled only for PERSON and TOPIC nodes.
        recentThreads:
          n.node_type === 'PERSON' || n.node_type === 'TOPIC'
            ? [
                {
                  id: 601,
                  subject: 'Updated template for final reports',
                  sentAt: gz('2026-10-02', '16:10'),
                  threadId: 'thr-halden-template',
                  fromAddr: P.lena.address
                },
                {
                  id: 602,
                  subject: 'Re: Agenda for Monday',
                  sentAt: gz(TODAY, '08:21'),
                  threadId: 'thr-erik-agenda',
                  fromAddr: P.erik.address
                }
              ]
            : [],
        senderAddresses: n.node_type === 'PERSON' ? [`${n.slug}@example.org`] : []
      }
    }
    function graphEdgeEvidence(subjectId, objectId) {
      const s = gNodes.find((x) => x.id === Number(subjectId))
      const o = gNodes.find((x) => x.id === Number(objectId))
      return {
        ok: true,
        endpoints: { subject: s ? s.label : '', object: o ? o.label : '' },
        evidence: [
          {
            source: 'comms',
            id: 701,
            category: 'email',
            snippet: 'Erik asked on Friday about the September spend.',
            ts: iso('2026-10-02', '16:10')
          },
          {
            source: 'memory',
            id: 702,
            category: 'projects',
            snippet: 'Final report due 9 October 2026.',
            ts: iso(TODAY, '07:05')
          }
        ]
      }
    }

    // ---- Studio --------------------------------------------------------------------------------------

    const THEME = {
      background: '#0f172a',
      accent: '#f59e0b',
      text: '#f8fafc',
      fontFamily: 'Helvetica Neue, Helvetica, Arial, sans-serif'
    }
    const cardsTimeline = (format) => ({
      format: format || '9:16',
      theme: THEME,
      transition: 'crossfade',
      items: [
        {
          kind: 'card',
          scene: {
            title: 'Assistants people trust',
            body: 'Three things we learned building Tony',
            seconds: 3
          }
        },
        {
          kind: 'card',
          scene: {
            title: '1. It stays on your Mac',
            body: 'The model runs on the laptop. Your mail never leaves it.',
            seconds: 4
          }
        },
        {
          kind: 'card',
          scene: {
            title: '2. Nothing goes out without a yes',
            body: 'Drafts wait until you have read them and said so.',
            seconds: 4
          }
        },
        {
          kind: 'card',
          scene: {
            title: '3. It forgets',
            body: 'What it has not needed for a while fades, like it does for you.',
            seconds: 4
          }
        }
      ],
      music: null
    })
    const studioProject = (id, title, timeline, created, updated, pinned) => ({
      id,
      title,
      timeline,
      items: timeline.items.length,
      seconds: timeline.items.reduce((s, it) => s + (it.kind === 'card' ? it.scene.seconds : 0), 0),
      pinned: !!pinned,
      script: '',
      createdAt: created,
      updatedAt: updated
    })
    const mediaRef = (kind, id, name, seconds, w, h, fps) => ({
      kind,
      id,
      url: `/__preview/media/${id}.mp4`,
      name,
      width: w,
      height: h,
      durationSec: seconds,
      fps
    })
    const qualityClips = [
      mediaRef('video', 'q-clip-take17', 'Take 2026-10-26 17.45', 4, 1080, 1920, 30),
      mediaRef('video', 'q-clip-2566', 'IMG_2566', 41, 1080, 1920, 30),
      mediaRef('video', 'q-clip-screen', 'Screen Recording 2026-10-22', 190, 1080, 1920, 30),
      mediaRef('video', 'q-clip-2827', 'IMG_2827', 26, 1080, 1920, 30)
    ]
    const qualityTimeline = {
      format: '9:16',
      theme: THEME,
      transition: 'cut',
      title: { lines: ['QUALITY'] },
      items: [
        {
          kind: 'clip',
          source: qualityClips[0],
          startSec: 0,
          endSec: 4,
          fit: 'cover',
          muted: false,
          overlays: [],
          motion: 'none',
          zooms: [],
          speed: 1,
          captions: false
        },
        {
          kind: 'card',
          scene: {
            title: 'Perceived quality',
            body: 'Quality is what the customer feels first',
            seconds: 3
          }
        },
        {
          kind: 'clip',
          source: qualityClips[1],
          startSec: 0,
          endSec: 12,
          fit: 'cover',
          muted: false,
          overlays: [],
          motion: 'none',
          zooms: [],
          speed: 1,
          captions: false
        },
        {
          kind: 'clip',
          source: qualityClips[2],
          startSec: 0,
          endSec: 18,
          fit: 'cover',
          muted: false,
          overlays: [],
          motion: 'none',
          zooms: [],
          speed: 1,
          captions: false
        },
        {
          kind: 'clip',
          source: qualityClips[3],
          startSec: 0,
          endSec: 8,
          fit: 'cover',
          muted: false,
          overlays: [],
          motion: 'none',
          zooms: [],
          speed: 1,
          captions: false
        }
      ],
      music: {
        source: mediaRef('audio', 'q-music-jazz', 'Jazz bed · 100 bpm', 190, 0, 0, 0),
        volume: 0.6,
        duck: 0.25,
        fadeInSec: 1,
        fadeOutSec: 2,
        startSec: 0
      }
    }
    // A Short with captions from what is said, a card, a line over the second clip, and music.
    const SPOKEN = 'Your mail is not mine to send away. So Tony runs on your Mac. He reads, he drafts, and he asks before anything goes out.'
    let spokenAt = 0.4
    const spokenWords = SPOKEN.split(' ').map((text) => {
      const fromSec = Math.round(spokenAt * 100) / 100
      const toSec = Math.round((spokenAt + 0.16 + text.length * 0.035) * 100) / 100
      spokenAt = toSec + (/[.,]$/.test(text) ? (text.endsWith('.') ? 0.55 : 0.25) : 0.06)
      return { text, fromSec, toSec, p: 0.96 }
    })
    const take09 = mediaRef('video', 'q-clip-take09', 'Take 2026-10-29 09.12', 38, 1080, 1920, 30)
    const clipOf = (source, endSec, more) =>
      Object.assign({ kind: 'clip', source, startSec: 0, endSec, fit: 'cover', muted: false, overlays: [], motion: 'none', zooms: [], speed: 1, captions: false }, more || {})
    const localTimeline = {
      format: '9:16',
      theme: THEME,
      transition: 'crossfade',
      captionLanguage: 'en',
      items: [
        clipOf(take09, 11, { captions: true, motion: 'zoom-in' }),
        { kind: 'card', scene: { title: 'Nothing goes out without a yes', body: 'Drafts wait until you have read them.', seconds: 3 } },
        clipOf(qualityClips[1], 8, { muted: true, overlays: [{ text: 'Ready for Shorts, Reels and TikTok', fromSec: 1, toSec: 7, position: 'bottom' }] })
      ],
      music: {
        source: mediaRef('audio', 'q-music-pop', 'Upbeat acoustic pop', 66, 0, 0, 0),
        volume: 0.5,
        duck: 0.25,
        fadeInSec: 1,
        fadeOutSec: 2,
        startSec: 0
      }
    }
    const studioProjects = L([
      studioProject(
        'proj-quality',
        'Perceived quality, 45 s',
        qualityTimeline,
        db('2026-10-26', '18:02'),
        db('2026-10-27', '09:15')
      ),
      Object.assign(studioProject('proj-local', 'Why Tony runs on your Mac, 22 s', localTimeline, db('2026-10-29', '09:20'), db('2026-10-29', '09:41')), { seconds: 22, script: SPOKEN }),
      studioProject(
        'proj-northern-ai',
        'Northern AI Days teaser',
        cardsTimeline('9:16'),
        db('2026-10-04', '15:20'),
        db('2026-10-05', '08:40')
      ),
      studioProject(
        'proj-persona',
        'Persona factory launch Short',
        cardsTimeline('9:16'),
        db('2026-10-04', '09:00'),
        db('2026-10-04', '16:02')
      ),
      studioProject(
        'proj-demo-wide',
        'Demo for Wrenfield',
        cardsTimeline('16:9'),
        db('2026-09-29', '10:00'),
        db('2026-09-29', '11:30'),
        true
      ),
      studioProject(
        'proj-office-tour',
        'Office tour, square cut',
        cardsTimeline('1:1'),
        db('2026-09-21', '13:00'),
        db('2026-09-22', '09:10')
      ),
      studioProject(
        'proj-earlier',
        'Earlier video',
        Object.assign(cardsTimeline('9:16'), { items: [] }),
        db('2026-09-10', '10:00'),
        db('2026-09-10', '10:30')
      )
    ])
    const studioMessages = {
      'proj-local': [
        { id: 11, role: 'user', content: 'Make a 20-second Short from this morning\'s take about why Tony runs on the Mac. Captions on.', createdAt: db('2026-10-29', '09:21') },
        {
          id: 12,
          role: 'assistant',
          content: 'Here it is: your take with captions from what you say, a card for the promise, and a second clip with a line about where it goes. 9:16, 22 seconds.',
          createdAt: db('2026-10-29', '09:23'),
          hasTimeline: true
        },
        { id: 13, role: 'user', content: 'Put music under it, quieter while I speak.', createdAt: db('2026-10-29', '09:39') },
        {
          id: 14,
          role: 'assistant',
          content: 'The acoustic track plays under it and dips while you speak. It is ready to render for Shorts, Reels and TikTok; say the word and I make a square one for LinkedIn too.',
          createdAt: db('2026-10-29', '09:41'),
          hasTimeline: true
        }
      ],
      'proj-northern-ai': [
        {
          id: 1,
          role: 'user',
          content: 'A 15-second vertical teaser for the Northern AI Days talk, three points.',
          createdAt: db('2026-10-04', '15:21')
        },
        {
          id: 2,
          role: 'assistant',
          content:
            'Here are four cards: a title and three points, 15 seconds with crossfades. Want music under it?',
          createdAt: db('2026-10-04', '15:21'),
          hasTimeline: true
        },
        {
          id: 3,
          role: 'user',
          content: 'Make the last card shorter and add a call to action.',
          createdAt: db('2026-10-05', '08:38')
        },
        {
          id: 4,
          role: 'assistant',
          content: 'Done: the last card is now 2 seconds and a fifth card asks people to sign up.',
          createdAt: db('2026-10-05', '08:40'),
          hasTimeline: true
        }
      ],
      'proj-quality': [
        {
          id: 1,
          role: 'user',
          content: 'Write me 45 seconds about perceived quality',
          createdAt: db('2026-10-26', '18:03')
        },
        {
          id: 2,
          role: 'assistant',
          content: 'Here is a 45-second cut: a title, one point card and your best takes, 9:16.',
          createdAt: db('2026-10-26', '18:04'),
          hasTimeline: true
        },
        {
          id: 3,
          role: 'user',
          content: 'Put a calm jazz bed under it',
          createdAt: db('2026-10-26', '18:06')
        },
        {
          id: 4,
          role: 'assistant',
          content: 'Done: the jazz bed plays under the whole video, ducking while you are speaking.',
          createdAt: db('2026-10-26', '18:07'),
          hasTimeline: true
        },
        {
          id: 5,
          role: 'user',
          content: 'Cut the long pauses',
          createdAt: db('2026-10-27', '09:12')
        },
        {
          id: 6,
          role: 'assistant',
          content: 'Tightened: the long pauses are dropped from every clip and the cut is now 45 seconds.',
          createdAt: db('2026-10-27', '09:14'),
          hasTimeline: true
        }
      ]
    }
    const studioChats = {
      'proj-local': [
        {
          sessionId: 'conv-local',
          firstUserMessage: 'Make a 20-second Short from this morning\'s take about why Tony runs on the Mac. Captions on.',
          title: null,
          pinned: false,
          archived: false,
          lastMessageAt: db('2026-10-29', '09:41'),
          messageCount: 4
        }
      ],
      'proj-quality': [
        {
          sessionId: 'conv-quality',
          firstUserMessage: 'Write me 45 seconds about perceived quality',
          title: null,
          pinned: false,
          archived: false,
          lastMessageAt: db('2026-10-27', '09:14'),
          messageCount: 6
        },
        {
          sessionId: 'conv-q-music',
          firstUserMessage: 'What music would suit this video?',
          title: null,
          pinned: false,
          archived: false,
          lastMessageAt: db('2026-10-26', '17:50'),
          messageCount: 2
        },
        {
          sessionId: 'conv-q-idea',
          firstUserMessage: 'Ideas for a short about perceived quality?',
          title: null,
          pinned: false,
          archived: true,
          lastMessageAt: db('2026-10-26', '16:20'),
          messageCount: 4
        }
      ]
    }
    // messages moved to the archive by "start a fresh conversation"
    const studioArchived = {
      'proj-northern-ai': [
        {
          id: 90,
          role: 'user',
          content: 'First idea: a 30-second teaser with a voice-over.',
          createdAt: db('2026-10-03', '17:02')
        },
        {
          id: 91,
          role: 'assistant',
          content: 'I drafted six cards for 30 seconds. Shall I cut it down?',
          createdAt: db('2026-10-03', '17:03'),
          hasTimeline: true
        }
      ]
    }
    function makeStudioProject(title, format, created) {
      const t = cardsTimeline(format || '9:16')
      t.items = []
      return studioProject(
        `proj-preview-${Math.random().toString(36).slice(2, 8)}`,
        title || 'Untitled video',
        t,
        created,
        created
      )
    }
    const studioMedia = L([
      Object.assign(mediaRef('video', 'q-clip-take17', 'Take 2026-10-26 17.45', 4, 1080, 1920, 30), {
        bytes: 3145728,
        createdAt: db('2026-10-26', '17:46')
      }),
      Object.assign(mediaRef('video', 'q-clip-2566', 'IMG_2566', 41, 1080, 1920, 30), {
        bytes: 41943040,
        createdAt: db('2026-10-20', '11:12')
      }),
      Object.assign(mediaRef('video', 'q-clip-screen', 'Screen Recording 2026-10-22', 190, 1080, 1920, 30), {
        bytes: 199229440,
        createdAt: db('2026-10-22', '14:30')
      }),
      Object.assign(mediaRef('video', 'q-clip-2827', 'IMG_2827', 26, 1080, 1920, 30), {
        bytes: 26214400,
        createdAt: db('2026-10-23', '19:05')
      }),
      Object.assign(mediaRef('video', 'q-clip-take09', 'Take 2026-10-29 09.12', 38, 1080, 1920, 30), {
        bytes: 36700160,
        createdAt: db('2026-10-29', '09:13')
      }),
      Object.assign(mediaRef('audio', 'q-music-jazz', 'Jazz bed · 100 bpm', 190, 0, 0, 0), {
        bytes: 45600000,
        createdAt: db('2026-10-18', '10:00')
      }),
      Object.assign(mediaRef('audio', 'q-music-guns', 'Guns · 125 bpm', 190, 0, 0, 0), {
        bytes: 45600000,
        createdAt: db('2026-10-18', '10:05')
      }),
      Object.assign(mediaRef('audio', 'q-music-pop', 'Upbeat acoustic pop', 66, 0, 0, 0), {
        bytes: 15840000,
        createdAt: db('2026-10-18', '10:10')
      }),
      Object.assign(mediaRef('audio', 'q-music-ambient', 'Electronic ambient', 66, 0, 0, 0), {
        bytes: 15840000,
        createdAt: db('2026-10-18', '10:15')
      })
    ])
    const studioVideos = L([
      {
        id: 'video-quality-v1',
        title: 'Perceived quality, 45 s',
        composition_id: 'Timeline',
        props_json: JSON.stringify(qualityTimeline),
        path: '/Users/alex/Movies/Tony/perceived-quality-20261027-091600.mp4',
        bytes: 11534336,
        width: 1080,
        height: 1920,
        frames: 1350,
        created_at: db('2026-10-27', '09:16')
      }
    ])

    // ---- Outreach: the Seed round (outreach-ux p12 shapes) ------------------------------------

    // Invented firms on example.vc domains, one per route state (three extras on
    // form/email), so every route state shows up in the readiness table.
    const O = '2026-09-30'
    const oc = (i, name, person, email, status, state, fit, notes, seq, stage, over) => {
      const c = {
        id: 'oc-' + i,
        campaignId: 'campaign-seed',
        dedupeKey: 'seed-' + i,
        firm: name,
        person,
        role: 'Partner',
        email,
        emailStatus: status,
        linkedinUrl: '',
        city: 'Stockholm',
        country: 'Sweden',
        timezone: 'Europe/Stockholm',
        fit,
        tags: '',
        source: 'sheet',
        warmStatus: '',
        channel: 'cold_email',
        introVia: '',
        stage: stage || 'researched',
        researchJson:
          i === 1
            ? JSON.stringify({ firmSummary: '', investments: [], personHeadline: '', recentPost: '', sources: [], builtAt: db(O, '09:00'), mandate: { stages: ['pre-seed', 'seed'], ticketMinUsd: 250000, ticketMaxUsd: 2000000, sectors: ['ai', 'deep tech', 'industrial'], geos: ['nordics', 'europe'], source: 'https://harborlight.example.vc/approach' } })
            : '',
        deckShareUrl: i === 1 ? 'https://deck.example.vc/seed' : '',
        firstContactedAt: null,
        lastContactedAt: null,
        nextAction: '',
        nextActionAt: null,
        lastEventAt: null,
        sheetJson: '',
        notes,
        createdAt: db(O, '09:00'),
        updatedAt: db('2026-10-02', '14:30'),
        fitReason: '',
        fitScoredAt: null,
        isPrimary: true,
        seqStatus: seq || 'none',
        seqApprovedAt: null,
        nextSendAt: null,
        verifyJson: '',
        candidatesJson: ''
      }
      const r = Object.assign(c, {
        routeState: state,
        route: state === 'form' ? 'form' : state === 'none' ? 'none' : 'email',
        routeOverride: '',
        sheet: sheetFacts(notes),
        ...(over || {})
      })
      if (r.routeOverride !== '') r.route = r.routeOverride
      if (!('status' in r)) r.status = { kind: 'ready', text: 'Not contacted' }
      if (!('reach' in r)) r.reach = { kind: 'email', text: 'Email · ' + (r.email || ''), address: r.email || '', guessed: false }
      return r
    }
    // p12 shapes on each contact: the parsed sheet, the route and its route state.
    const sheetFacts = (notes) => {
      const line = (re) => {
        const m = notes.match(re)
        return m ? m[1].trim() : ''
      }
      return {
        route: (() => {
          const m = notes.match(/How to pitch:\s*([^·\n]+)(\s*·|$)/)
          const v = (m ? m[1] : '').trim().toLowerCase()
          if (v.includes('linkedin')) return 'linkedin'
          if (v.includes('form')) return 'form'
          if (v.startsWith('email')) return 'email'
          return null
        })(),
        pitchUrl: (() => {
          const m = notes.match(/How to pitch:\s*[^·\n]*·\s*(\S+)/)
          return m && m[1].startsWith('http') ? m[1] : ''
        })(),
        firmEmail: line(/Firm pitch email:\s*(.+)/),
        published: /Email check:\s*Published/.test(notes),
        whyPerson: line(/Why this person:\s*(.+)/),
        also: [],
        focus: line(/Focus:\s*(.+)/),
        free: [],
        website: '',
        warning: ((m) => (m ? m[1].trim() : ''))(notes.match(/(May be early.*)/))
      }
    }
    // Unstarted firms, one per fit/route mix; oc-15 carries a warning line.
    const contacts = [
      oc(1, 'Harborlight Ventures', 'Astrid Holm', 'astrid@harborlight.example.vc', 'verified', 'ready', 'high', 'How to pitch: Email\nWhy this person: Wrote about developer tooling last spring.', null, 'contacted', { firstContactedAt: db('2026-10-05', '09:10'), lastContactedAt: db('2026-10-05', '09:10'), status: { kind: 'contacted', text: 'Contacted today by email · no reply yet · nudge on 12 Oct' } }),
      oc(2, 'Saltbarn Capital', 'Elin Norrby', 'elin@saltbarn.example.vc', 'verified', 'ready', 'medium', 'How to pitch: Email\nFocus: climate hardware.', null, 'contacted', { firstContactedAt: db('2026-10-05', '08:40'), lastContactedAt: db('2026-10-05', '08:40'), status: { kind: 'contacted', text: 'Contacted today by email · no reply yet · nudge on 12 Oct' } }),
      oc(3, 'Kalkbrygga Partners', 'Oskar Lind', 'oskar@kalkbrygga.example.vc', 'verified', 'ready', 'low', 'How to pitch: Email', 'stopped', 'meeting', { firstContactedAt: db('2026-09-27', '11:20'), lastContactedAt: db('2026-09-27', '11:20'), nextAction: 'Meeting on Thursday', nextActionAt: db('2026-10-08', '10:00'), status: { kind: 'meeting', text: 'Meeting' } }),
      oc(4, 'Bryggan Seed', 'Maja Persson', 'maja@bryggan.example.vc', 'verified', 'ready', 'high', 'How to pitch: Email\nWhy this person: Backed two fintech tools.', 'done', 'contacted', { firstContactedAt: db('2026-09-29', '10:15'), lastContactedAt: db('2026-09-29', '10:15'), nextAction: 'Try the associate', nextActionAt: null, status: { kind: 'bounced', text: 'Bounced · find another address' } }),
      oc(5, 'Mölla Foundry', 'Dana Öst', 'dana@mollafoundry.example.vc', 'verified', 'ready', 'medium', 'How to pitch: Email'),
      oc(6, 'Piren Capital', 'Rafael Costa', 'rafael@piren.example.vc', 'verified', 'ready', 'high', 'How to pitch: Email', 'stopped', 'replied', { firstContactedAt: db('2026-09-30', '13:40'), lastContactedAt: db('2026-09-30', '13:40'), nextAction: 'Send the one-pager', nextActionAt: db('2026-10-06', '09:00'), status: { kind: 'replied', text: 'Replied yesterday · wants a call' } }),
      oc(7, 'Garnvik Labs', 'Tove Sørensen', 'tove@garnvik.example.vc', 'verified', 'ready', 'low', 'How to pitch: Email', 'stopped', 'passed', { firstContactedAt: db('2026-09-29', '09:45'), lastContactedAt: db('2026-09-29', '09:45'), nextAction: '', nextActionAt: null, status: { kind: 'passed', text: 'Passed' } }),
      oc(8, 'Norrö Fund', '', '', 'missing', 'no_person', 'medium', 'How to pitch: Email', 'none', null, { status: { kind: 'needs_contact', text: 'No one to write to yet' }, reach: { kind: 'none', text: 'No one to write to yet', address: '', guessed: false }, candidatesJson: JSON.stringify([{ name: 'Nadia Lindqvist', title: 'Partner', profileUrl: 'https://linkedin.example.vc/in/nadia-lindqvist', source: 'linkedin', sourceUrl: 'https://norro.example.vc/team/nadia-lindqvist', rank: 1 }, { name: 'Peter Åkesson', title: 'Principal', profileUrl: 'https://linkedin.example.vc/in/peter-akesson', source: 'team_page', sourceUrl: 'https://norro.example.vc/team/peter-akesson', rank: 2 }]) }),
      oc(9, 'Fjädran Ventures', 'Kaja Berg', 'kaja@fjadran.example.vc', 'verified', 'ready', 'low', 'How to pitch: Email', null, 'contacted', { firstContactedAt: db('2026-09-27', '10:00'), lastContactedAt: db('2026-09-27', '10:00'), status: { kind: 'contacted', text: 'Contacted 27 Sep by email · no reply yet · nudge due today' } }),
      oc(10, 'Lågsvamp Capital', 'Piet van Doorn', '', 'missing', 'firm', 'medium', 'How to pitch: Email\nFirm pitch email: hello@lagsvamp.example.vc', null, null, { status: { kind: 'needs_contact', text: 'No address for Piet van Doorn yet' }, reach: { kind: 'none', text: 'No address for Piet van Doorn yet', address: '', guessed: false } }),
      oc(11, 'Duvor Partners', 'Ines Marchetti', 'ines@duvor.example.vc', 'verified', 'form', 'high', 'How to pitch: Contact form · https://pitch.duvor.example.vc', null, null, { reach: { kind: 'form', text: 'Their pitch form', address: 'https://pitch.duvor.example.vc', guessed: false } }),
      oc(12, 'Vindö Capital', 'Jonas Bergström', 'jonas@vindo.example.vc', 'verified', 'none', 'medium', 'How to pitch: None', null, null, { status: { kind: 'needs_contact', text: 'No way to pitch them yet' }, reach: { kind: 'none', text: 'Nothing', address: '', guessed: false } }),
      oc(13, 'Ekholm Partners', 'Sara Ekholm', 'sara@ekholm.example.vc', 'verified', 'ready', 'high', 'How to pitch: Email\nWhy this person: Led two developer-tool rounds.'),
      oc(14, 'Strömma Fund', 'Noor Haddad', 'noor@stromma.example.vc', 'verified', 'form', 'high', 'How to pitch: Contact form · https://pitch.stromma.example.vc\nWhy this person: Invests in small technical teams.', null, 'contacted', { firstContactedAt: db('2026-10-02', '09:25'), lastContactedAt: db('2026-10-02', '09:25'), status: { kind: 'contacted', text: 'Contacted 2 Oct through their form' }, reach: { kind: 'form', text: 'Their pitch form', address: 'https://pitch.stromma.example.vc', guessed: false } }),
      oc(15, 'Tallnäs Capital', 'Erik Wall', 'erik@tallnas.example.vc', 'guessed', 'guessed', 'high', 'How to pitch: Email\nMay be early for them: no seed deals since 2024.', null, null, { reach: { kind: 'email', text: 'Email · erik@tallnas.example.vc (a guess)', address: 'erik@tallnas.example.vc', guessed: true } }),
      oc(16, 'Hagen Ventures', 'Mira Holt', 'mira@hagen.example.vc', 'verified', 'form', 'medium', 'How to pitch: Form\nFocus: B2B software.', null, null, { reach: { kind: 'form', text: 'Their pitch form', address: '', guessed: false } }),
      oc(19, 'Ravnö Ventures', 'Siri Dahl', '', 'missing', 'linkedin', 'medium', 'How to pitch: Email', null, null, { linkedinUrl: 'https://linkedin.example.vc/in/siri-dahl', routeOverride: 'linkedin', reach: { kind: 'linkedin', text: 'LinkedIn · Siri Dahl', address: 'https://linkedin.example.vc/in/siri-dahl', guessed: false } }),
      oc(17, 'Bergsgård Invest', 'Lou Falk', 'lou@bergsgard.example.vc', 'verified', 'ready', 'medium', 'How to pitch: Email', 'stopped', 'contacted', { firstContactedAt: db('2026-09-10', '09:00'), lastContactedAt: db('2026-09-24', '09:00'), status: { kind: 'no_reply', text: 'Contacted 10 Sep by email · no reply after 2 nudges' } }),
      oc(18, 'Lindö Growth', 'Hanna Ek', 'hanna@lindo.example.vc', 'verified', 'ready', 'medium', 'How to pitch: Email', 'stopped', 'contacted', { firstContactedAt: db('2026-09-17', '09:00'), lastContactedAt: db('2026-10-01', '09:20'), status: { kind: 'contacted', text: 'Contacted 17 Sep by email · no reply yet' }, reach: { kind: 'email', text: 'Email · hanna@lindo.example.vc', address: 'hanna@lindo.example.vc', guessed: false } })
    ]
    const OMSG = (id, contactId, step, channel, subject, body, status, sentAt, lint) => ({
      id,
      contactId,
      step,
      channel,
      subject,
      body,
      status,
      lintJson: lint === null ? '' : JSON.stringify(lint),
      scheduledAt: null,
      approvedAt: sentAt || null,
      sentAt,
      graphMessageId: sentAt ? 'AAM.preview-' + id : null,
      internetMessageId: sentAt ? '<preview-' + id + '@seed.example.vc>' : null,
      error: null,
      createdAt: db('2026-10-01', '10:00')
    })
    const outreachMessages = {
      'oc-1': [
        OMSG('om-1k', 'oc-1', 0, 'email', 'Seed round — a letter from the user', 'Hi Astrid,\n\nWhy this firm: you wrote about developer tooling last spring.\n\nthe user', 'sent', db('2026-10-05', '09:10'), { ok: true, problems: [] })
      ],
      'oc-5': [
        OMSG(
          'om-5',
          'oc-5',
          0,
          'email',
          'Seed round — a letter for Dana',
          'Hi Dana,\n\n{{why_you}}\n\nthe user',
          'draft',
          null,
          { ok: false, problems: ['unfilled slot: why_you'] }
        )
      ],
      'oc-11': [
        OMSG(
          'om-11f',
          'oc-11',
          0,
          'form',
          '',
          'Hi Ines,\n\n{{why_you}}\n\nthe user',
          'draft',
          null,
          { ok: false, problems: ['unfilled slot: why_you'] }
        ),
      ],
      'oc-2': [
        OMSG('om-2e', 'oc-2', 0, 'email', 'Seed round — a letter for Elin', 'Hi Elin,\n\nWhy this firm: you focus on climate hardware.\n\nthe user', 'sent', db('2026-10-05', '08:40'), { ok: true, problems: [] })
      ],
      'oc-15': [
        OMSG('om-15e', 'oc-15', 0, 'email', 'Seed round — a letter for Erik', 'Hi Erik,\n\nWhy this firm: you back small technical teams.\n\nthe user', 'draft', null, { ok: true, problems: [] })
      ],
      'oc-16': [
        OMSG('om-16f', 'oc-16', 0, 'form', '', 'Hi Mira,\n\nWhy this firm: you back B2B software teams like mine.\n\nthe user', 'draft', null, { ok: true, problems: [] })
      ],
      'oc-13': [
        OMSG('om-13e', 'oc-13', 0, 'email', 'Seed round — a letter for Sara', 'Hi Sara,\n\nWhy this firm: you led two developer-tool rounds.\n\nthe user', 'draft', null, { ok: true, problems: [] })
      ],
      'oc-14': [
        OMSG('om-14f', 'oc-14', 0, 'form', '', 'Hi Noor,\n\nWhy this firm: you invest in small technical teams.\n\nthe user', 'sent', db('2026-10-02', '09:25'), { ok: true, problems: [] })
      ],
      'oc-17': [
        OMSG('om-17s', 'oc-17', 0, 'email', 'Seed round — a letter for Lou', 'Hi Lou,\n\nWhy this firm: early-stage software, like my seed round.\n\nthe user', 'sent', db('2026-09-10', '09:00'), { ok: true, problems: [] }),
        OMSG('om-17a', 'oc-17', 2, 'email', 'A nudge, Lou', 'Hi Lou,\n\nA short nudge about the seed round.\n\nthe user', 'sent', db('2026-09-17', '09:00'), { ok: true, problems: [] }),
        OMSG('om-17b', 'oc-17', 3, 'email', 'One more, Lou', 'Hi Lou,\n\nA last nudge about the seed round.\n\nthe user', 'sent', db('2026-09-24', '09:00'), { ok: true, problems: [] })
      ],
      'oc-9': [
        OMSG('om-9a', 'oc-9', 0, 'email', 'Seed round — a letter for Kaja', 'Hi Kaja,\n\nWhy this firm: small technical teams, like mine.\n\nthe user', 'sent', db('2026-09-27', '10:00'), { ok: true, problems: [] }),
        OMSG('om-9', 'oc-9', 2, 'email', 'A nudge, Kaja', 'Hi Kaja,\n\nA short nudge about the seed round.\n\nthe user', 'draft', null, { ok: true, problems: [] })
      ],
      'oc-18': [
        OMSG('om-18f', 'oc-18', 0, 'email', 'Seed round — a letter for Hanna', 'Hi Hanna,\n\nWhy this firm: growth-stage software, like my seed round.\n\nthe user', 'sent', db('2026-09-17', '09:00'), { ok: true, problems: [] }),
        OMSG('om-18a', 'oc-18', 2, 'email', 'A nudge, Hanna', 'Hi Hanna,\n\nA short nudge about the seed round.\n\nthe user', 'sent', db('2026-09-25', '09:00'), { ok: true, problems: [] }),
        OMSG('om-18b', 'oc-18', 3, 'email', 'One more, Hanna', 'Hi Hanna,\n\nA last nudge about the seed round.\n\nthe user', 'sent', db('2026-10-01', '09:20'), { ok: true, problems: [] })
      ],
      'oc-6': [
        OMSG(
          'om-6',
          'oc-6',
          0,
          'email',
          'Following up, Rafael',
          'Hi Rafael,\n\nA short letter about the seed round.\n\nthe user',
          'sent',
          db('2026-09-30', '13:40'),
          { ok: true, problems: [] }
        )
      ],
      'oc-4': [
        OMSG(
          'om-4',
          'oc-4',
          0,
          'email',
          'Seed round — a letter for Maja',
          'Hi Maja,\n\nWhy this firm: you backed two fintech tools.\n\nthe user',
          'sent',
          db('2026-09-29', '10:15'),
          { ok: true, problems: [] }
        )
      ],
      'oc-7': [
        OMSG(
          'om-7',
          'oc-7',
          0,
          'email',
          'Seed round — a letter for Tove',
          'Hi Tove,\n\nWhy this firm: small technical teams.\n\nthe user',
          'sent',
          db('2026-09-29', '09:45'),
          { ok: true, problems: [] }
        )
      ],
      'oc-3': [OMSG('om-3', 'oc-3', 0, 'email', 'Seed round — a letter for Oskar', 'Hi Oskar,\n\nWhy this firm: early teams building for developers.\n\nthe user', 'sent', db('2026-09-27', '11:20'), { ok: true, problems: [] })]
    }
    // p26: the plain day rail (R2), the partner search and the DKIM state.
    const outreachDay = EMPTY
      ? { replies: [], nudges: [], firms: [], sent: 0, cap: 20, paused: '', chosen: true, room: 20 }
      : {
          replies: [
            { contactId: 'oc-6', firm: 'Piren Capital', person: 'Rafael Costa', intent: 'interested', at: db('2026-10-04', '13:40') }
          ],
          nudges: [
            { contactId: 'oc-9', firm: 'Fjädran Ventures', person: 'Kaja Berg', messageId: 'om-9', label: 'Nudge 1', status: { kind: 'contacted', text: 'Contacted 27 Sep by email · no reply yet · nudge due today' }, lastSentAt: db('2026-09-27', '10:00') }
          ],
          firms: [
            { contactId: 'oc-1', firm: 'Harborlight Ventures', person: 'Astrid Holm', role: 'Partner', fit: 'high', reach: { kind: 'email', text: 'Email · astrid@harborlight.example.vc', address: 'astrid@harborlight.example.vc', guessed: false }, status: { kind: 'contacted', text: 'Contacted today by email · no reply yet · nudge on 12 Oct' }, messageId: 'om-1k', sentAt: db('2026-10-05', '09:10') },
            { contactId: 'oc-2', firm: 'Saltbarn Capital', person: 'Elin Norrby', role: 'Partner', fit: 'medium', reach: { kind: 'email', text: 'Email · elin@saltbarn.example.vc', address: 'elin@saltbarn.example.vc', guessed: false }, status: { kind: 'contacted', text: 'Contacted today by email · no reply yet · nudge on 12 Oct' }, messageId: 'om-2e', sentAt: db('2026-10-05', '08:40') },
            { contactId: 'oc-13', firm: 'Ekholm Partners', person: 'Sara Ekholm', role: 'Partner', fit: 'high', reach: { kind: 'email', text: 'Email · sara@ekholm.example.vc', address: 'sara@ekholm.example.vc', guessed: false }, status: { kind: 'ready', text: 'Not contacted' }, messageId: 'om-13e', sentAt: null },
            { contactId: 'oc-15', firm: 'Tallnäs Capital', person: 'Erik Wall', role: 'Partner', fit: 'high', reach: { kind: 'email', text: 'Email · erik@tallnas.example.vc (a guess)', address: 'erik@tallnas.example.vc', guessed: true }, status: { kind: 'ready', text: 'Not contacted' }, messageId: 'om-15e', sentAt: null },
            { contactId: 'oc-11', firm: 'Duvor Partners', person: 'Ines Marchetti', role: 'Partner', fit: 'high', reach: { kind: 'form', text: 'Their pitch form', address: 'https://pitch.duvor.example.vc', guessed: false }, status: { kind: 'ready', text: 'Not contacted' }, messageId: 'om-11f', sentAt: null },
            { contactId: 'oc-16', firm: 'Hagen Ventures', person: 'Mira Holt', role: 'Partner', fit: 'medium', reach: { kind: 'form', text: 'Their pitch form', address: '', guessed: false }, status: { kind: 'ready', text: 'Not contacted' }, messageId: 'om-16f', sentAt: null },
            { contactId: 'oc-19', firm: 'Ravnö Ventures', person: 'Siri Dahl', role: 'Partner', fit: 'medium', reach: { kind: 'linkedin', text: 'LinkedIn · Siri Dahl', address: 'https://linkedin.example.vc/in/siri-dahl', guessed: false }, status: { kind: 'ready', text: 'Not contacted' }, messageId: null, sentAt: null },
            { contactId: 'oc-8', firm: 'Norrö Fund', person: '', role: 'Partner', fit: 'medium', reach: { kind: 'none', text: 'No one to write to yet', address: '', guessed: false }, status: { kind: 'needs_contact', text: 'No one to write to yet' }, messageId: null, sentAt: null }
          ],
          sent: 2,
          cap: 20,
          paused: '',
          chosen: false,
          room: 19
        }
    const outreachPartner = EMPTY ? null : { running: true, done: 0, total: 1 }
    const outreachDkim = 'missing'
    const outreach = {
      campaign: {
        id: 'campaign-seed',
        name: 'Seed round',
        kind: 'vc',
        deckSlug: 'seed-round',
        spineMd: 'The user is raising a seed round for his developer-tool company.',
        rules: {
          dailyFirstCap: 20,
          nudgeAfterDays: 5,
          nudges: 2,
          dailyTotalCap: 20,
          ramp: [3, 5, 10, 15, 15],
          windows: [['08:00', '11:00'], ['14:00', '16:00']],
          firstTouchDays: [1, 3, 4],
          followUpDays: [1, 2, 3, 4, 5],
          gapSeconds: [1800, 5400],
          followUpOffsets: [4, 9],
          sequenceDays: [0, 3, 4, 10, 21],
          linkedinDailyCap: 3,
          quietDays: 14,
          autoApproveFollowUps: true,
          allowGuessed: false,
          deckOnDayZero: true
        },
        sender: 'Alex Berg <alex@seed.example.vc>',
        status: 'active',
        pausedReason: '',
        createdAt: db(O, '09:00')
      },
      contacts: L(contacts),
      messages: outreachMessages,
      events: {
        'oc-1': [
          {
            id: 101,
            contactId: 'oc-1',
            kind: 'drafted',
            at: db('2026-10-01', '10:00'),
            data: { message: 'om-1' }
          }
        ],
        'oc-6': [
          {
            id: 102,
            contactId: 'oc-6',
            kind: 'replied',
            at: db('2026-10-04', '13:40'),
            data: { mailId: 'mail-piren', subject: 'Re: Following up, Rafael', intent: 'interested' }
          }
        ],
        'oc-4': [
          { id: 104, contactId: 'oc-4', kind: 'bounced', at: db('2026-09-29', '10:15'), data: {} }
        ],
        'oc-7': [{ id: 105, contactId: 'oc-7', kind: 'opted_out', at: db('2026-09-30', '09:00'), data: {} }]
      },
      overview: EMPTY
        ? {
          campaignId: 'campaign-seed',
          stages: { new: 0, researched: 0, drafted: 0, queued: 0, contacted: 0, replied: 0, meeting: 0, partner_meeting: 0, term_sheet: 0, passed: 0, closed: 0 },
          sentToday: 0,
          firstToday: 0,
          capToday: 20,
          totalCap: 20,
          windowOpen: false,
          windowUntil: null,
          nextWindow: '2026-10-05T08:00:00',
          replies7d: 0,
          meetings: 0,
          draftsWaiting: 0,
          queued: 0,
          status: 'active',
          pausedReason: ''
        }
        : {
          campaignId: 'campaign-seed',
          stages: { new: 0, researched: 13, drafted: 0, queued: 0, contacted: 3, replied: 1, meeting: 1, partner_meeting: 0, term_sheet: 0, passed: 0, closed: 0 },
          sentToday: 0,
          firstToday: 0,
          capToday: 20,
          totalCap: 20,
          windowOpen: false,
          windowUntil: null,
          nextWindow: '2026-10-05T08:00:00',
          replies7d: 1,
          meetings: 1,
          draftsWaiting: 3,
          queued: 0,
          status: 'active',
          pausedReason: ''
        },
      today: {
        invites: L([
          {
            contactId: 'oc-18',
            firm: 'Lindö Growth',
            person: 'Hanna Ek',
            profileUrl: 'https://linkedin.example.vc/in/hanna-ek',
            messageId: 'om-18i',
            note: 'A short note to send on LinkedIn.',
            dueAt: db('2026-09-30', '09:00')
          }
        ]),
        invitesSentToday: 0,
        invitesCap: 3,
        replies: L([
          { contactId: 'oc-6', firm: 'Piren Capital', person: 'Rafael Costa', intent: 'interested', at: db('2026-10-04', '13:40') }
        ]),
        letters: L([
          { contactId: 'oc-5', firm: 'Mölla Foundry', person: 'Dana Öst', messageId: 'om-5', blocked: 'Needs a sentence' }
        ]),
        forms: L([{ contactId: 'oc-11', firm: 'Duvor Partners', person: 'Ines Marchetti', messageId: 'om-11f', blocked: 'Needs a sentence', pitchUrl: 'https://pitch.duvor.example.vc' }]),
        approvals: 0,
        quiet: L([{ contactId: 'oc-4', firm: 'Bryggan Seed', nextAction: 'Try the associate', at: db('2026-09-29', '10:15') }]),
        startedToday: 0,
        firstCap: 15
      },
      lineup: {
        rows: L([
          { contactId: 'oc-13', firm: 'Ekholm Partners', person: 'Sara Ekholm', role: 'Partner', fit: 'high', route: 'email', why: 'Led two developer-tool rounds.', warn: false },
          { contactId: 'oc-14', firm: 'Strömma Fund', person: 'Noor Haddad', role: 'Partner', fit: 'high', route: 'form', why: 'Invests in small technical teams.', warn: false },
          { contactId: 'oc-15', firm: 'Tallnäs Capital', person: 'Erik Wall', role: 'Partner', fit: 'high', route: 'email', why: 'May be early for them: no seed deals since 2024.', warn: true },
          { contactId: 'oc-16', firm: 'Hagen Ventures', person: 'Mira Holt', role: 'Partner', fit: 'medium', route: 'email', why: 'B2B software.', warn: false },
          { contactId: 'oc-2', firm: 'Saltbarn Capital', person: 'Elin Norrby', role: 'Partner', fit: 'medium', route: 'email', why: 'climate hardware.', warn: false }
        ]),
        available: EMPTY ? 0 : 5,
        remaining: EMPTY ? 0 : 12,
        cap: 15,
        started: EMPTY ? 0 : 0,
        waiting: EMPTY ? 0 : 3,
        writing: null
      },
      readiness: {
        rows: (EMPTY
          ? [
              { state: 'form', high: 0, medium: 0, low: 0, firms: [] },
              { state: 'ready', high: 0, medium: 0, low: 0, firms: [] },
              { state: 'firm', high: 0, medium: 0, low: 0, firms: [] },
              { state: 'guessed', high: 0, medium: 0, low: 0, firms: [] },
              { state: 'no_person', high: 0, medium: 0, low: 0, firms: [] },
              { state: 'no_address', high: 0, medium: 0, low: 0, firms: [] },
              { state: 'none', high: 0, medium: 0, low: 0, firms: [] }
            ]
          : [
          { state: 'form', high: 2, medium: 0, low: 0, firms: [
            { contactId: 'oc-14', firm: 'Strömma Fund', person: 'Noor Haddad', address: 'noor@stromma.example.vc' },
            { contactId: 'oc-11', firm: 'Duvor Partners', person: 'Ines Marchetti', address: 'ines@duvor.example.vc' }
          ] },
          { state: 'ready', high: 4, medium: 4, low: 1, firms: [
            { contactId: 'oc-13', firm: 'Ekholm Partners', person: 'Sara Ekholm', address: 'sara@ekholm.example.vc' },
            { contactId: 'oc-1', firm: 'Harborlight Ventures', person: 'Astrid Holm', address: 'astrid@harborlight.example.vc' },
            { contactId: 'oc-17', firm: 'Bergsgård Invest', person: 'Lou Falk', address: 'lou@bergsgard.example.vc' },
            { contactId: 'oc-16', firm: 'Hagen Ventures', person: 'Mira Holt', address: 'mira@hagen.example.vc' },
            { contactId: 'oc-2', firm: 'Saltbarn Capital', person: 'Elin Norrby', address: 'elin@saltbarn.example.vc' },
            { contactId: 'oc-5', firm: 'Mölla Foundry', person: 'Dana Öst', address: 'dana@mollafoundry.example.vc' },
            { contactId: 'oc-9', firm: 'Fjädran Ventures', person: 'Kaja Berg', address: 'kaja@fjadran.example.vc' }
          ] },
          { state: 'firm', high: 0, medium: 1, low: 0, firms: [{ contactId: 'oc-10', firm: 'Lågsvamp Capital', person: 'Piet van Doorn', address: 'hello@lagsvamp.example.vc' }] },
          { state: 'guessed', high: 0, medium: 0, low: 0, firms: [] },
          { state: 'no_person', high: 0, medium: 1, low: 0, firms: [{ contactId: 'oc-8', firm: 'Norrö Fund', person: '', address: '' }] },
          { state: 'no_address', high: 0, medium: 0, low: 0, firms: [] },
          { state: 'none', high: 0, medium: 1, low: 0, firms: [{ contactId: 'oc-12', firm: 'Vindö Capital', person: 'Jonas Bergström', address: 'jonas@vindo.example.vc' }] }
        ]),
        checks: [
          { id: 'status', ok: true, title: 'Campaign is live', note: 'Mail goes out in the send windows.', action: null },
          { id: 'dkim', ok: false, title: 'Domain signing (DKIM) is missing', note: 'seed.example.vc has no DKIM record, so mail is more likely to land in spam.', action: 'recheck' },
          { id: 'verifier', ok: true, title: 'Verifier key', note: 'Set, for checking guessed addresses.', action: 'settings' }
        ]
      },
      sentLog: L([
        { messageId: 'om-1k', contactId: 'oc-1', firm: 'Harborlight Ventures', person: 'Astrid Holm', step: 0, channel: 'email', sentAt: db('2026-10-05', '09:10'), back: 'none', intent: '', nextAction: '', nextActionAt: null, deck: 'Opened the deck · 6 slides · asked: How much of the round is committed?' },
        { messageId: 'om-2e', contactId: 'oc-2', firm: 'Saltbarn Capital', person: 'Elin Norrby', step: 0, channel: 'email', sentAt: db('2026-10-05', '08:40'), back: 'none', intent: '', nextAction: '', nextActionAt: null },
        { messageId: 'om-14f', contactId: 'oc-14', firm: 'Strömma Fund', person: 'Noor Haddad', step: 0, channel: 'form', sentAt: db('2026-10-02', '09:25'), back: 'none', intent: '', nextAction: '', nextActionAt: null },
        { messageId: 'om-18b', contactId: 'oc-18', firm: 'Lindö Growth', person: 'Hanna Ek', step: 3, channel: 'email', sentAt: db('2026-10-01', '09:20'), back: 'none', intent: '', nextAction: '', nextActionAt: null },
        { messageId: 'om-6', contactId: 'oc-6', firm: 'Piren Capital', person: 'Rafael Costa', step: 0, channel: 'email', sentAt: db('2026-09-30', '13:40'), back: 'replied', intent: 'interested', nextAction: 'Send the one-pager', nextActionAt: db('2026-10-06', '09:00') },
        { messageId: 'om-4', contactId: 'oc-4', firm: 'Bryggan Seed', person: 'Maja Persson', step: 0, channel: 'email', sentAt: db('2026-09-29', '10:15'), back: 'bounced', intent: '', nextAction: 'Try the associate', nextActionAt: null },
        { messageId: 'om-7', contactId: 'oc-7', firm: 'Garnvik Labs', person: 'Tove Sørensen', step: 0, channel: 'email', sentAt: db('2026-09-29', '09:45'), back: 'passed', intent: '', nextAction: '', nextActionAt: null },
        { messageId: 'om-3', contactId: 'oc-3', firm: 'Kalkbrygga Partners', person: 'Oskar Lind', step: 0, channel: 'email', sentAt: db('2026-09-27', '11:20'), back: 'meeting', intent: '', nextAction: 'Meeting on Thursday', nextActionAt: db('2026-10-08', '10:00') },
        { messageId: 'om-9a', contactId: 'oc-9', firm: 'Fjädran Ventures', person: 'Kaja Berg', step: 0, channel: 'email', sentAt: db('2026-09-27', '10:00'), back: 'none', intent: '', nextAction: '', nextActionAt: null, deck: 'Opened the deck' },
        { messageId: 'om-18a', contactId: 'oc-18', firm: 'Lindö Growth', person: 'Hanna Ek', step: 2, channel: 'email', sentAt: db('2026-09-25', '09:00'), back: 'none', intent: '', nextAction: '', nextActionAt: null },
        { messageId: 'om-17b', contactId: 'oc-17', firm: 'Bergsgård Invest', person: 'Lou Falk', step: 3, channel: 'email', sentAt: db('2026-09-24', '09:00'), back: 'none', intent: '', nextAction: '', nextActionAt: null },
        { messageId: 'om-17a', contactId: 'oc-17', firm: 'Bergsgård Invest', person: 'Lou Falk', step: 2, channel: 'email', sentAt: db('2026-09-17', '09:00'), back: 'none', intent: '', nextAction: '', nextActionAt: null },
        { messageId: 'om-18f', contactId: 'oc-18', firm: 'Lindö Growth', person: 'Hanna Ek', step: 0, channel: 'email', sentAt: db('2026-09-17', '09:00'), back: 'none', intent: '', nextAction: '', nextActionAt: null },
        { messageId: 'om-17s', contactId: 'oc-17', firm: 'Bergsgård Invest', person: 'Lou Falk', step: 0, channel: 'email', sentAt: db('2026-09-10', '09:00'), back: 'none', intent: '', nextAction: '', nextActionAt: null }
      ]),
      keys: { verifier: true, hunter: false, decks: false, verifierCredits: 120 },
      stats: {
        stats: { sentAll: 14, delivered: 13, reached: 11, replies: 3, positive: 1, meetings: 1, invites: 0, rates: { reply: 0.273, positive: 0.091, meeting: 0.091 }, byStep: {}, byTier: {}, week: { sent: 2, replies: 1, meetings: 0, invites: 0 } },
        funnel: { found: 18, withEmail: 15, contacted: 11, replied: 3 }
      },
      day: outreachDay,
      templates: EMPTY
        ? []
        : [
            { id: 'tpl-1', name: 'Warm intro', subject: 'A warm hello from the user', body: 'Hi {{first_name}},\n\n{{why_you}}\n\nDeck: {{deck_link}}\n\nAlex Berg' }
          ],
      partner: outreachPartner,
      dkim: outreachDkim,
      empty: EMPTY
    }

    // ---- The mailboxes and the model (accounts:status, ai:status, sky:get) -------------------------

    const accounts = {
      outlook: { configured: true, connected: true, address: ME.address },
      gmail: { configured: true, connected: true, address: 'alex.berg@example.org' },
      main: 'outlook',
      busyInBoth: false,
      gmailByInvitation: false
    }
    // The model on this Mac is downloaded and running; no online key is saved.
    const aiStatus = {
      now: 'mac',
      prefersCloud: false,
      mac: { unsupported: null, bytes: 9792516224, download: { state: 'ready' }, engine: { state: 'ready', free: 41 } },
      hasKey: false,
      savedKeys: [],
      activeKey: null
    }
    // Some cloud over the day, as the hourly forecast gives it (WMO codes).
    const dayStart = at(ymd(now), '00:00').getTime()
    const skySnapshot = {
      fix: null,
      weather: {
        fetchedAt: now.toISOString(),
        lat: 59.33,
        lon: 18.07,
        hours: Array.from({ length: 48 }, (_, h) => ({
          at: dayStart + h * 3600000,
          tempC: 8 + Math.round(5 * Math.sin(((h % 24) - 8) / 24 * Math.PI * 2)),
          cloud: 35,
          precip: 0,
          code: h % 24 >= 15 && h % 24 <= 18 ? 3 : 2
        }))
      }
    }

    // ---- Tasks (tasks:list): Tony's own list, a day for each or Later -------------------------------

    const dayPlus = (n) => ymd(new Date(now.getFullYear(), now.getMonth(), now.getDate() + n))
    const todo = (id, name, day, more) =>
      Object.assign({ id, name, notes: '', project: '', dueDate: '', day, minutes: null, steps: [], tags: [], completed: false }, more || {})
    const taskList = L([
      todo('task-budget-table', 'Fill in the Q3 figures in the Halden Fund budget table', dayPlus(0), {
        project: 'Halden Fund',
        minutes: 45,
        dueDate: dayPlus(4),
        notes: 'Section 4 of the new template. Actual costs per quarter.',
        steps: [
          { title: 'Open the template and find section 4', done: true },
          { title: 'Copy the Q3 costs from the bookkeeping export', done: false },
          { title: 'Check the sum against the bank statement', done: false }
        ]
      }),
      todo('task-cashflow', 'Send Meridale the updated cash-flow plan', dayPlus(0), { project: 'Meridale', minutes: 20, tags: ['Email'] }),
      todo('task-deck', 'Send the seed deck to three warm investors', dayPlus(0), { project: 'Seed round', minutes: 30 }),
      todo('task-standup', 'Write the Monday note to the team', dayPlus(0), { minutes: 10, completed: true }),
      todo('task-domain', 'Renew the company domain', dayPlus(-6), { project: 'Admin', minutes: 5, dueDate: dayPlus(4) }),
      todo('task-room', 'Confirm the workshop room with Maria', dayPlus(1), { project: 'Wrenfield', minutes: 5, tags: ['Email'] }),
      todo('task-report', 'Halden Fund final report', dayPlus(3), {
        project: 'Halden Fund',
        minutes: 120,
        dueDate: dayPlus(4),
        notes: "Due Friday 9 October. Reporting date taken from Lena Ahl's mail.",
        tags: ['Deadline']
      }),
      todo('task-roadmap', "Comment on Sara's Q4 roadmap draft", dayPlus(4), { project: 'Farrowdale Labs', minutes: 25 }),
      todo('task-teaser', 'Record the teaser for Northern AI Days', dayPlus(2), { project: 'Studio', minutes: 40 }),
      todo('task-application', 'Meridale application', '', { project: 'Meridale', dueDate: dayPlus(15), minutes: 90 }),
      todo('task-accountant', 'Ask the accountant about the VAT on the workshop', '', { project: 'Admin' }),
      todo('task-racket', 'Restring the padel racket', '', { project: 'Personal' })
    ])

    // ---- People (people:sky): everybody Alex is in touch with, as stars ---------------------------

    // The same number between 0 and 1 for the same text, and a place as far from the others as it
    // gets: copies of dice() and placeFor() in src/main/services/people/sky.ts.
    const dice = (text) => {
      let h = 2166136261
      for (const letter of text) h = Math.imul(h ^ letter.codePointAt(0), 16777619)
      return () => ((h = Math.imul(h ^ (h >>> 15), 2246822507) ^ Math.imul(h ^ (h >>> 13), 3266489909)), (h >>> 0) / 4294967296)
    }
    function placeFor(id, taken, near) {
      const next = dice(id)
      let best = { x: 0.5, y: 0.5 }
      let most = -1
      for (let i = 0; i < 40; i++) {
        const turn = next() * Math.PI * 2
        const far = 0.1 + next() * 0.12
        const spot = near ? { x: near.x + Math.cos(turn) * far, y: near.y + Math.sin(turn) * far * 1.6 } : { x: next(), y: next() }
        if (spot.x < 0 || spot.x > 1 || spot.y < 0 || spot.y > 1) continue
        const gap = Math.min(9, ...taken.map((t) => Math.hypot((t.x - spot.x) * 2, t.y - spot.y)))
        if (gap > most) [most, best] = [gap, spot]
      }
      return { x: Math.round(best.x * 1000) / 1000, y: Math.round(best.y * 1000) / 1000 }
    }
    const personId = (name) => 'n:' + name.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()
    const WORK = 'farrowdale.example.com'
    // name, address, where Tony knows them from, days with contact (how many, the latest, over how
    // long), what it was about, who they come with.
    const star = (name, address, vias, count, last, span, subjects, withNames) => {
      const next = dice(name)
      const days = [...new Set([last, ...Array.from({ length: count - 1 }, () => last + 1 + Math.floor(next() * next() * (span - last)))])].sort((a, b) => a - b)
      const domain = address.includes('@') ? address.split('@')[1] : ''
      const work = domain && domain !== 'example.org'
      return {
        id: personId(name),
        name,
        who: domain === WORK ? `Works with you at ${WORK}` : work ? `At ${domain}` : address ? '' : `You added ${name.split(' ')[0]} yourself`,
        address,
        x: -1,
        y: -1,
        star: true,
        days,
        talk: subjects.map((text, i) => ({ ago: days[Math.min(days.length - 1, i * 2)], text, via: vias[i % vias.length] })).sort((a, b) => a.ago - b.ago),
        from: vias.map((via, i) => ({ via, days: days.filter((_, n) => n % vias.length === i), thread: via === 'linkedin' ? 'li-' + personId(name).slice(2).replace(/ /g, '-') : '' })).filter((f) => f.days.length > 0).sort((a, b) => a.days[0] - b.days[0]),
        with: (withNames || []).map(personId),
        added: !address,
        open: null
      }
    }
    const skyPeople = [
      star(P.maria.name, P.maria.address, ['outlook', 'outlook-calendar', 'granola'], 14, 0, 160, ['Workshop date', 'Workshop for the Wrenfield team', 'Proposal: half-day workshop'], ['Tove Brandt']),
      star(P.johan.name, P.johan.address, ['outlook', 'outlook-calendar'], 9, 4, 120, ['Meridale innovation loan, next steps', 'Cash-flow plan', 'Introduction'], ['Petra Lund']),
      star('Ingrid Solberg', 'ingrid.solberg@tidewater.example.com', ['linkedin', 'gmail'], 5, 2, 200, ['Coffee after the panel?', 'Panel on assistants people trust']),
      star(P.karin.name, P.karin.address, ['outlook', 'wispr', 'outlook-calendar'], 11, 6, 240, ['Pilot with Northlight', 'Pilot proposal', 'Notes from the kickoff'], ['Oskar Lindén']),
      star(P.erik.name, P.erik.address, ['outlook', 'outlook-calendar', 'granola'], 16, 0, 300, ['Re: Agenda for Monday', 'Halden Fund reporting template, budget table', 'Mid-term check-in'], [P.lena.name]),
      star(P.lena.name, P.lena.address, ['outlook', 'outlook-calendar'], 10, 3, 300, ['Updated template for final reports', 'Final report for project 2025-01873', 'Kickoff'], [P.erik.name]),
      star(P.nils.name, P.nils.address, ['outlook', 'outlook-calendar', 'granola'], 44, 0, 365, ['Design review slides', 'Onboarding flow', 'Sprint planning'], [P.sara.name, P.ahmed.name]),
      star(P.sara.name, P.sara.address, ['outlook', 'outlook-calendar', 'granola'], 41, 1, 365, ['Q4 roadmap draft', 'Design review', 'Sprint planning'], [P.nils.name, P.ahmed.name]),
      star(P.ahmed.name, P.ahmed.address, ['outlook', 'outlook-calendar'], 36, 2, 365, ['Release notes', 'On-call rota', 'Sprint planning'], [P.nils.name, P.sara.name]),
      star(P.sam.name, P.sam.address, ['gmail', 'gmail-calendar', 'hand'], 30, 0, 365, ['Clinic shifts this week', 'Padel on Saturday', 'Summer house in July']),
      star('Tove Brandt', 'tove.brandt@wrenfield.example.com', ['outlook', 'outlook-calendar'], 6, 9, 140, ['Workshop for the Wrenfield team', 'Room booking'], [P.maria.name]),
      star('Petra Lund', 'petra.lund@meridale.example.com', ['outlook'], 4, 18, 110, ['Loan committee dates', 'Documents for the application'], [P.johan.name]),
      star('Oskar Lindén', 'oskar@northlight.example.com', ['outlook', 'wispr'], 7, 6, 230, ['Pilot with Northlight', 'Data for the pilot'], [P.karin.name]),
      star('Rafael Costa', 'rafael@piren.example.com', ['outlook', 'linkedin'], 5, 1, 90, ['Re: Following up, Rafael', 'Seed round'], []),
      star('Astrid Holm', 'astrid@harborlight.example.com', ['outlook', 'outlook-calendar'], 6, 12, 150, ['Seed round, first call', 'Deck and one-pager']),
      star('Anna Ek', 'anna.ek@northernaidays.example.com', ['linkedin', 'outlook'], 5, 0, 100, ['Speaking at Northern AI Days', 'Your slot on the programme']),
      star('Jonas Ek', 'jonas.ek@kvarnbro.example.com', ['outlook', 'outlook-calendar'], 8, 14, 330, ['Bookkeeping for Q3', 'VAT on the workshop', 'Annual accounts']),
      star('Elsa Nyström', 'elsa@lyktan.example.com', ['outlook', 'granola'], 7, 20, 280, ['Customer interview', 'What the assistant should never do']),
      star('Viktor Sand', 'viktor.sand@lyktan.example.com', ['outlook'], 4, 34, 260, ['Customer interview', 'Pricing question'], ['Elsa Nyström']),
      star('Mira Dahl', 'mira@saltbarn.example.com', ['linkedin', 'outlook'], 4, 5, 70, ['Seed round', 'Warm intro from Astrid']),
      star('Leo Fransson', 'leo.fransson@example.org', ['gmail', 'hand'], 12, 3, 365, ['Padel on Saturday', 'Birthday dinner', 'Skiing in February']),
      star('Mum', '', ['hand'], 18, 2, 365, []),
      star('Dad', '', ['hand'], 9, 11, 365, []),
      star('Freja Berg', 'freja.berg@example.org', ['gmail', 'hand'], 10, 7, 365, ['Summer house in July', 'Dad’s 70th']),
      star('Anton Wikström', 'anton@pilgrimsbro.example.com', ['outlook', 'outlook-calendar'], 6, 27, 300, ['Office lease', 'Keys for the new room']),
      star('Sofia Marklund', 'sofia.marklund@tallnas.example.com', ['outlook', 'linkedin'], 5, 22, 200, ['Seed round', 'Follow-up after the pitch']),
      star('Emil Hedlund', 'emil@farrowdale.example.com', ['outlook', 'outlook-calendar'], 19, 4, 220, ['Contract work in October', 'Invoice for September'], [P.ahmed.name]),
      star('Nora Sjöberg', 'nora.sjoberg@brukshallen.example.com', ['outlook'], 3, 48, 180, ['Venue for the launch evening']),
      star('Daniel Åkesson', 'daniel@ekholm.example.com', ['linkedin'], 3, 15, 120, ['Seed round']),
      star('Linnea Falk', 'linnea.falk@stenhuggaren.example.com', ['outlook', 'granola'], 5, 40, 250, ['Customer interview', 'Trial for the support team']),
      star('Gustav Rydén', 'gustav@stenhuggaren.example.com', ['outlook'], 3, 61, 240, ['Trial for the support team'], ['Linnea Falk']),
      star('Amira Haddad', 'amira.haddad@example.org', ['gmail', 'linkedin'], 6, 10, 300, ['Mentor call', 'Reading list']),
      star('Otto Bergström', 'otto@vindo.example.com', ['outlook'], 3, 75, 210, ['Seed round']),
      star('Klara Wester', 'klara.wester@haldenfund.example.com', ['outlook'], 3, 95, 320, ['Payment of the second instalment'], [P.lena.name]),
      star('Hugo Lindahl', 'hugo@farrowdale.example.com', ['outlook', 'outlook-calendar'], 8, 120, 365, ['Summer internship', 'Thank you and goodbye']),
      star('Ida Norén', 'ida.noren@example.org', ['gmail'], 4, 55, 340, ['School reunion']),
      star('Samir Lindgren', 'samir@korsvagen.example.com', ['outlook', 'transcript'], 4, 30, 150, ['Podcast recording', 'Questions for the episode']),
      star('Ebba Strand', 'ebba.strand@korsvagen.example.com', ['outlook'], 2, 31, 60, ['Podcast recording'], ['Samir Lindgren']),
      star('Axel Morin', 'axel.morin@example.org', ['gmail', 'gmail-calendar'], 7, 16, 365, ['Padel on Saturday', 'Sauna on Sunday'], ['Leo Fransson']),
      star('Greta Olander', 'greta@lagsvamp.example.com', ['linkedin'], 2, 44, 130, ['Seed round']),
      star('Felix Arvidsson', 'felix.arvidsson@hamnkontoret.example.com', ['outlook'], 3, 150, 330, ['Insurance for the office']),
      star('Maja Lind', 'maja.lind@example.org', ['gmail', 'hand'], 5, 19, 300, ['Dinner on the 24th'])
    ]
    // What is open: a mail that waits (its id is the mail's), a LinkedIn message, a step from a meeting.
    const openWith = {
      [P.karin.name]: { id: 'step:kickoff:Alex sends Karin the pilot proposal', kind: 'meeting', what: 'Alex sends Karin the pilot proposal', short: 'next step', how: 'A next step from “Pilot kickoff with Northlight” on 29 September', ago: 6, choices: 'other' },
      [P.johan.name]: { id: 'msg-johan-meridale', kind: 'mail', what: 'Johan would like the application and the cash-flow plan by the 20th', short: 'loan application', how: 'Asked by mail on 1 October', ago: 4, choices: 'yesno' },
      'Ingrid Solberg': { id: 'li:li-ingrid-solberg', kind: 'linkedin', what: 'Ingrid asks if you have time for a coffee after the panel', short: 'coffee', how: 'Wrote on LinkedIn on 3 October', ago: 2, choices: 'other' },
      [P.maria.name]: { id: 'msg-maria-workshop', kind: 'mail', what: 'Maria would like to know which of the three dates suits you', short: 'workshop date', how: 'Asked by mail on 5 October', ago: 0, choices: 'time' }
    }
    for (const p of skyPeople) p.open = openWith[p.name] || null
    // Who waits longest first, then the closest; places are handed out in that order (skyOf).
    skyPeople.sort(
      (a, b) =>
        Number(!!b.open) - Number(!!a.open) || ((b.open && b.open.ago) || 0) - ((a.open && a.open.ago) || 0) || Number(b.added) - Number(a.added) || b.days.length - a.days.length || a.days[0] - b.days[0] || a.id.localeCompare(b.id)
    )
    const taken = []
    for (const p of skyPeople) {
      Object.assign(p, placeFor(p.id, taken, taken.find((t) => p.with.includes(t.id))))
      taken.push({ id: p.id, x: p.x, y: p.y })
    }
    const peopleSky = { people: L(skyPeople), reading: null, problem: '', hidden: EMPTY ? 0 : 2, connected: true, me: 'Alex' }
    const freeTimes = ['Tuesday 13 October, 09:00', 'Thursday 15 October, 09:00', 'Friday 16 October, 10:30']

    // ---- LinkedIn (linkedin:list): the conversations, sorted by the model on this Mac ------------

    const li = (id, person, day, hm, waiting, kind, wants, texts) => ({
      id,
      person,
      lastAt: iso(day, hm),
      waiting,
      kind,
      wants,
      messages: texts.map((text, i) => ({ id: `${id}-m${i + 1}`, text, sentAt: iso(day, hm) }))
    })
    const linkedinInbox = L([
      li('li-anna-ek', 'Anna Ek', TODAY, '07:48', true, 'answer', 'Asks you to give a 20-minute talk at Northern AI Days.', [
        'Hi Alex! We are putting together the programme for Northern AI Days and would love a 20-minute talk from you on AI assistants that people trust. Would you be up for it?'
      ]),
      li('li-ingrid-solberg', 'Ingrid Solberg', '2026-10-03', '16:20', true, 'answer', 'Asks if you have time for a coffee after the panel.', [
        'Hi Alex, I liked what you said about assistants that ask before they send. I am in town for the panel on the 14th. Do you have time for a coffee afterwards?'
      ]),
      li('li-mira-dahl', 'Mira Dahl', '2026-09-30', '09:05', true, 'answer', 'Would like the one-pager before she talks to her partners.', [
        'Astrid said I should talk to you. Could you send the one-pager before Thursday? I meet my partners then.'
      ]),
      li('li-daniel-akesson', 'Daniel Åkesson', '2026-09-20', '11:42', true, 'answer', 'Wants to know if the round is still open.', ['Is the seed round still open? We look at two or three assistants a year.']),
      li('li-growthpilot', 'Tilde Hjort', '2026-10-04', '08:11', true, 'selling', 'Sells lead lists for founders.', [
        'Hi Alex! We help founders like you book 20 meetings a month with our lead lists. Do you have 15 minutes this week?'
      ]),
      li('li-devshop', 'Marcus Vale', '2026-10-01', '13:30', true, 'selling', 'Offers a team of developers by the hour.', ['We have senior developers free from November. Shall I send our rates?']),
      li('li-congrats', 'Hugo Lindahl', '2026-09-28', '19:02', true, 'nothing', 'Says thank you for the internship.', ['Thank you again for the summer. I learned more in ten weeks than in a year of lectures.']),
      li('li-greta-olander', 'Greta Olander', '2026-08-22', '14:48', false, 'answer', 'Asked for the deck.', ['Happy to look at the deck when you are ready.']),
      li('li-sofia-marklund', 'Sofia Marklund', '2026-09-13', '10:15', false, 'answer', 'Asked how the pitch went.', ['How did the pitch go? Tell me if I can open a door.'])
    ])

    // ---- Transcripts (transcripts:list / get): meetings from Granola, Wispr Flow and files -------

    const meetingNote = (id, source, title, day, hm, people, steps, summary, transcript) => ({ id, source, title, startedAt: iso(day, hm), people, steps, summary, transcript })
    const transcriptItems = L([
      meetingNote(
        'tr-kickoff',
        'wispr',
        'Pilot kickoff with Northlight',
        '2026-09-29',
        '13:00',
        [P.karin.name, 'Oskar Lindén'],
        [
          { text: 'Alex sends Karin the pilot proposal', added: false },
          { text: 'Oskar shares a month of support tickets, without names', added: false },
          { text: 'Book the first review for the week of 19 October', added: true }
        ],
        'Northlight wants to try the assistant with their support team of six for four weeks. Karin decides; Oskar owns the data.\n\nThey care most about two things: nothing is sent without a yes, and the text of their tickets stays on their own machines. Price was not discussed.',
        'Karin: Thanks for coming over. We have six people in support and they answer the same forty questions.\nAlex: Then the pilot is simple: the assistant drafts, a person says yes.\nOskar: I can give you a month of tickets, with the names taken out.\nKarin: Good. Send me a proposal I can show upstairs, one page.\nAlex: You will have it this week.\nKarin: And let us look at it together after two weeks, around the 19th.'
      ),
      meetingNote(
        'tr-halden-midterm',
        'granola',
        'Halden Fund mid-term check-in',
        '2026-09-09',
        '10:00',
        [P.erik.name, P.lena.name],
        [
          { text: 'Alex fills in the budget table for Q3', added: true },
          { text: 'Lena sends the new report template', added: false }
        ],
        'The project is on plan. Erik was pleased with the pilot numbers and asked for the September spend in the final report.\n\nThe final report is due on 9 October and uses a new template with a budget table.',
        'Erik: Where are we against the plan?\nAlex: Two pilots running, the third starts in October.\nLena: The final report uses the new template from 2 October. I will send it.\nErik: Please put the September spend in the budget table.'
      ),
      meetingNote(
        'tr-workshop-call',
        'granola',
        'Workshop for the Wrenfield team',
        '2026-09-28',
        '15:30',
        [P.maria.name, 'Tove Brandt'],
        [
          { text: 'Alex sends the agenda', added: true },
          { text: 'Maria proposes three dates', added: false },
          { text: 'Tove books the big room', added: false }
        ],
        'Maria wants a half-day workshop in mid-October for eight people: what an assistant may do by itself, and what it must ask about. Mornings suit them best.',
        'Maria: We are eight, and half of us have never used an assistant at work.\nAlex: Then we start with what it must never do without asking.\nTove: I can book the big room at Mill Lane.\nMaria: I will send you three dates.'
      ),
      meetingNote(
        'tr-interview-lyktan',
        'transcript',
        'Customer interview, Lyktan',
        '2026-09-15',
        '09:30',
        ['Elsa Nyström', 'Viktor Sand'],
        [{ text: 'Alex writes up the three things an assistant should never do', added: false }],
        'Elsa and Viktor run a small agency. They would pay for an assistant that keeps promises: who waits for an answer, and since when. They do not want it to write in their name without a look first.',
        'Elsa: The worst thing is the mail I forgot to answer.\nViktor: And I do not want it sending anything as me.\nAlex: It never does. It asks.'
      ),
      meetingNote(
        'tr-podcast',
        'transcript',
        'Podcast recording, Korsvägen',
        '2026-09-05',
        '14:00',
        ['Samir Lindgren', 'Ebba Strand'],
        [],
        '',
        'Samir: Welcome. You build an assistant that runs on the laptop. Why not in the cloud?\nAlex: Because the mail it reads is not mine to send away.\nEbba: And what does it forget?\nAlex: What it has not needed for a while. That is the point.'
      )
    ])
    const transcriptServices = { granola: { connected: !EMPTY }, wispr: { connected: !EMPTY } }

    // ---- Money (finance:view): what was paid and billed, month by month, and the subscriptions ----

    const money = (minor, currency) => {
      const swedish = currency === 'SEK'
      const whole = String(Math.floor(minor / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, swedish ? ' ' : ',')
      return `${whole}${swedish ? ',' : '.'}${String(minor % 100).padStart(2, '0')} ${currency}`
    }
    const sub = (key, name, minor, currency, interval, lastDate, lastSeen, more) =>
      Object.assign(
        {
          key,
          name,
          amountMinor: minor,
          currency,
          amountLabel: minor === null ? '' : money(minor, currency),
          interval,
          nextDate: null,
          when: '',
          trial: false,
          soon: false,
          duplicate: false,
          emailId: null,
          file: null,
          away: null,
          lastDate,
          lastSeen,
          byHand: false
        },
        more || {}
      )
    const subscriptions = [
      sub('brieflane', 'Brieflane', 1200, 'USD', 'monthly', '2026-09-22', 'on 22 September', { nextDate: '2026-10-06', when: 'tomorrow', trial: true, soon: true }),
      sub('namestead', 'Namestead', 18900, 'SEK', 'yearly', '2025-10-09', 'on 9 October 2025', { nextDate: '2026-10-09', when: 'on Friday', soon: true }),
      sub('cloudharbor', 'Cloudharbor', 4100, 'USD', 'monthly', '2026-10-03', 'on 3 October', { emailId: 'msg-cloudharbor' }),
      sub('harbour house', 'Harbour House', 890000, 'SEK', 'monthly', '2026-10-01', 'on 1 October', { byHand: true }),
      sub('inkwell notes', 'Inkwell Notes', 9600, 'USD', 'yearly', '2026-06-14', 'on 14 June'),
      sub('lumen mobile', 'Lumen Mobile', 34900, 'SEK', 'monthly', '2026-09-27', 'on 27 September', { file: { id: 'paper-lumen-sep', name: 'Lumen-invoice-2026-09.pdf' } }),
      sub('pagefold', 'Pagefold', 1500, 'EUR', 'monthly', '2026-09-12', 'on 12 September', { duplicate: true }),
      sub('soundloft', 'Soundloft', 11900, 'SEK', 'monthly', '2026-09-18', 'on 18 September'),
      sub('tallybook', 'Tallybook', 29900, 'SEK', 'monthly', '2026-10-02', 'on Friday')
    ]
    const subscriptionsAway = [
      sub('deskhop', 'Deskhop', 249000, 'SEK', 'monthly', '2026-06-01', 'on 1 June', { away: 'cancelled' }),
      sub('printmoth', 'Printmoth', 900, 'EUR', 'monthly', '2026-05-20', 'on 20 May', { away: 'ended' })
    ]
    const perMonth = {}
    for (const s of subscriptions) {
      if (s.trial || s.amountMinor === null) continue
      perMonth[s.currency] = (perMonth[s.currency] || 0) + (s.interval === 'yearly' ? s.amountMinor / 12 : s.amountMinor)
    }
    let paperId = 0
    const pay = (key, name, day, minor, currency, state, more) =>
      Object.assign({ id: `paper-${++paperId}`, key, name, day, minor, currency, amountLabel: money(minor, currency), state: state || 'paid', emailId: null, file: null }, more || {})
    const monthIds = ['2026-05', '2026-06', '2026-07', '2026-08', '2026-09', '2026-10']
    const paid = monthIds.flatMap((m) => [
      pay('harbour house', 'Harbour House', `${m}-01`, 890000, 'SEK', 'hand'),
      pay('tallybook', 'Tallybook', `${m}-02`, 29900, 'SEK'),
      pay('cloudharbor', 'Cloudharbor', `${m}-03`, m < '2026-08' ? 3600 : 4100, 'USD', 'paid', m === '2026-10' ? { emailId: 'msg-cloudharbor' } : null),
      pay('pagefold', 'Pagefold', `${m}-12`, 1500, 'EUR'),
      pay('soundloft', 'Soundloft', `${m}-18`, 11900, 'SEK'),
      pay('lumen mobile', 'Lumen Mobile', `${m}-27`, 34900, 'SEK', 'paid', { file: { id: `paper-lumen-${m}`, name: `Lumen-invoice-${m}.pdf` } })
    ])
    paid.push(
      pay('deskhop', 'Deskhop', '2026-05-01', 249000, 'SEK'),
      pay('deskhop', 'Deskhop', '2026-06-01', 249000, 'SEK'),
      pay('printmoth', 'Printmoth', '2026-05-20', 900, 'EUR'),
      pay('inkwell notes', 'Inkwell Notes', '2026-06-14', 9600, 'USD'),
      pay('kvarnbro', 'Kvarnbro Bookkeeping', '2026-07-08', 450000, 'SEK', 'bill', { file: { id: 'paper-kvarnbro-q2', name: 'Kvarnbro-Q2.pdf' } }),
      pay('northern ai days', 'Northern AI Days', '2026-08-21', 295000, 'SEK'),
      // The same charge twice, two minutes apart.
      pay('pagefold', 'Pagefold', '2026-09-12', 1500, 'EUR'),
      pay('brieflane', 'Brieflane', '2026-09-22', 0, 'USD'),
      pay('kvarnbro', 'Kvarnbro Bookkeeping', '2026-10-15', 450000, 'SEK', 'bill', { file: { id: 'paper-kvarnbro-q3', name: 'Kvarnbro-Q3.pdf' } }),
      pay('namestead', 'Namestead', '2026-10-09', 18900, 'SEK', 'bill')
    )
    const dueLater = (p) => p.day > TODAY && p.state !== 'bill'
    const financeMonths = monthIds.map((month) => {
      const payments = paid.filter((p) => p.day.startsWith(month) && !dueLater(p)).sort((a, b) => a.day.localeCompare(b.day) || a.name.localeCompare(b.name))
      const sums = {}
      for (const p of payments) sums[p.currency] = (sums[p.currency] || 0) + p.minor
      return {
        month,
        payments: payments.map(({ minor, currency, ...p }) => (minor === 0 ? { ...p, amountLabel: '' } : p)),
        sums: Object.keys(sums).sort().filter((c) => sums[c] > 0).map((c) => money(sums[c], c))
      }
    })
    const financeView = {
      active: L(subscriptions),
      away: L(subscriptionsAway),
      totals: EMPTY ? [] : Object.keys(perMonth).sort().map((currency) => ({ currency, month: money(Math.round(perMonth[currency]), currency) })),
      months: L(financeMonths),
      today: TODAY,
      mailbox: true,
      readingOlderMail: false,
      reader: 'mac',
      monthLook: { on: true, when: 'on 31 October' }
    }

    // ---- Automations: what Tony offers, and what he has come to know -----------------------------

    const suggestions = L([
      { key: 'steps:task-domain', title: 'Make “Renew the company domain” smaller', why: 'It has waited since 29 September. Tony can split it into steps, the first one under two minutes.', yes: 'Split it' },
      { key: 'repeat:write the monday note to the team', title: 'Put “Write the Monday note to the team” on your list every Monday', why: 'You finished it on 6 Mondays in the last eight weeks.', yes: 'Yes, every Monday' },
      { key: 'try:key', title: 'Ask Tony from any app, with one key', why: "You wrote to him 34 times in the last two weeks. With the Tony key you don't have to switch windows.", yes: 'Show me', open: 'settings' }
    ])
    const growth = EMPTY ? { since: null, finished: 0, people: 0, remembered: 0, meetings: 0 } : { since: '2026-03-02', finished: 214, people: skyPeople.length, remembered: 96, meetings: 23 }

    // ---- What Tony remembers (memory:list), with what has faded ----------------------------------

    let memoryId = 0
    const memo = (scope, category, key, value, kind, strength, created, used, times) => ({
      id: ++memoryId,
      scope,
      category,
      key,
      value,
      kind,
      strength,
      createdAt: db(created, '09:00'),
      lastUsedAt: used ? db(used, '08:00') : null,
      timesUsed: times
    })
    const memoryRows = L([
      memo('shared', 'preferences', 'workshop_time', 'Prefers workshops in the morning, 09:00 to 12:00.', 'preference', 0.97, '2026-04-11', '2026-10-05', 31),
      memo('shared', 'preferences', 'writing_style', 'Short, warm, no exclamation marks.', 'pinned', 1, '2026-03-02', '2026-10-05', 212),
      memo('shared', 'people', 'sam', 'Sam works clinic shifts; they are context, never a conflict.', 'pinned', 1, '2026-03-04', '2026-10-05', 88),
      memo('shared', 'people', 'erik_sundberg', 'Programme officer at Halden Fund. Likes one page before a meeting.', 'note', 0.82, '2026-05-19', '2026-10-05', 17),
      memo('shared', 'people', 'maria_lindqvist', 'Runs the team at Wrenfield. Mornings suit them best.', 'note', 0.78, '2026-09-28', '2026-10-05', 6),
      memo('shared', 'projects', 'halden_report', 'Final report for project 2025-01873 is due on 9 October 2026.', 'note', 0.91, '2026-09-14', '2026-10-05', 12),
      memo('shared', 'projects', 'meridale_loan', 'The Meridale application is due on 20 October, with the cash-flow plan.', 'note', 0.74, '2026-10-01', '2026-10-04', 4),
      memo('shared', 'projects', 'seed_round', 'Seed round: the deck goes to three warm investors first.', 'note', 0.69, '2026-09-26', '2026-10-03', 5),
      memo('shared', 'habits', 'deep_work', 'Best work happens before 11:00. Tuesday and Thursday mornings are kept free.', 'preference', 0.93, '2026-04-02', '2026-10-05', 54),
      memo('shared', 'habits', 'padel', 'Padel on Saturdays at 11:00 with Leo and Axel.', 'note', 0.58, '2026-05-30', '2026-09-26', 9),
      memo('freud', 'themes', 'reports_as_exams', 'Reports feel like proving, not building; they slide to the last week.', 'note', 0.86, '2026-09-06', '2026-10-04', 7),
      memo('freud', 'themes', 'flat_calls', 'A flat call is not a no. Write down what was actually said.', 'note', 0.63, '2026-09-20', '2026-09-27', 3),
      memo('shared', 'travel', 'gothenburg_trip', 'Took the 07:10 train to the fair in March.', 'note', 0.21, '2026-03-17', '2026-04-02', 2),
      memo('shared', 'projects', 'old_landing_page', 'The old landing page copy was due in May.', 'note', 0.12, '2026-04-28', '2026-05-12', 1),
      memo('shared', 'people', 'printmoth_support', 'Printmoth support answers within a day.', 'note', 0.08, '2026-04-09', null, 0)
    ])

    // A small placeholder for chat images (attachments.getImage).
    const placeholderImage =
      'data:image/svg+xml;utf8,' +
      encodeURIComponent(
        '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="200"><rect width="320" height="200" fill="#C7DFF5"/><text x="160" y="105" font-family="sans-serif" font-size="14" text-anchor="middle" fill="#0F4A8C">image</text></svg>'
      )

    return {
      timezone: 'Europe/Stockholm',
      selfAddress: ME.address,
      weekEvents: L(weekEvents),
      calendars,
      briefing: EMPTY ? null : briefing,
      completedKeys: EMPTY ? [] : completedKeys,
      // Today's one thing, picked by Tony from what the user said in the chat.
      focus: EMPTY
        ? null
        : {
            day: TODAY,
            title: 'Send the seed deck to three warm investors',
            why: 'You said on Saturday that the deck is the last thing standing between you and outreach, and Freud has seen you put this off since March.',
            source: 'chat',
            itemKey: null,
            sourceId: null,
            chosenBy: 'tony',
            doneAt: null
          },
      briefingHistory: L(briefingHistory),
      briefingCompletedCounts: EMPTY ? {} : briefingCompletedCounts,
      emails: L([...emails, ...gmailEmails]),
      allEmails: [...emails, ...gmailEmails, deadlineMail, pirenMail],
      // What the Schedule panel's Context section shows, by event id (anything else: a bare one).
      eventContexts: {
        'evt-mon-halden': {
          agenda:
            'Walk through the new reporting template and agree who fills in the budget table before Friday 9 October.',
          organizer: P.erik.name,
          people: [
            {
              name: P.erik.name,
              summary: 'Programme officer at Halden Fund; handles the Q3 reporting for the grant.'
            },
            { name: P.lena.name, summary: null }
          ],
          emails: [
            {
              id: 'ctx-mail-1',
              subject: 'Re: Halden Fund reporting template, budget table',
              from: P.erik.address,
              sentAt: iso('2026-10-02', '09:12')
            },
            {
              id: 'ctx-mail-2',
              subject: 'Deadline for the final report',
              from: P.lena.address,
              sentAt: iso('2026-09-24', '15:40')
            }
          ],
          recaps: [
            { id: 'ctx-recap-1', title: 'Halden Fund kickoff', date: '2026-08-18' },
            { id: 'ctx-recap-2', title: 'Halden Fund mid-term check-in', date: '2026-09-09' }
          ],
          prepNote: null
        },
        'evt-mon-design-review': {
          agenda: null,
          organizer: P.nils.name,
          people: [
            { name: P.nils.name, summary: null },
            { name: P.sara.name, summary: 'Designer on the Open Sky refresh.' }
          ],
          emails: [],
          recaps: [],
          prepNote: null
        }
      },
      eventPrepNote:
        'Erik will ask about the September spend: the answer is on page 2 of your draft. The budget table still lacks your Q3 figures. Suggested opening: agree who fills in the table and by when.',
      makeDraft,
      tasks: L(tasks),
      deadlines,
      approvals,
      sessions,
      sessionActions: EMPTY ? {} : sessionActions,
      chats,
      chatMessages: EMPTY ? {} : chatMessages,
      currentChat: EMPTY ? null : CW,
      cannedReply:
        'Thursday 15 October is still free from 09:00 to 12:00, and Sam has no shift that morning. Shall I put that in the reply to Maria?\n\n(This is the demo, with invented data: nothing is read or sent. In the app I answer from your own mail and calendar, on your Mac.)',
      freudReply:
        'You have said something like this before, about work that will be judged. What is the smallest part of it that nobody could mark? Start there, for ten minutes, and tell me how it felt.\n\n(This is the demo. The real Freud remembers what you told him last week, and keeps it on your Mac.)',
      freudChats,
      freudMessages: EMPTY ? {} : freudMessages,
      currentFreud: EMPTY ? null : FR,
      freudSessions,
      freudProfile,
      meetings,
      linkedinThreads,
      linkedinFilters,
      linkedinThreadDetail,
      linkedinStatus,
      linkedinDryRun,
      automations,
      skills,
      goals,
      agents,
      settings,
      agentContext,
      proposedUpdates,
      usage,
      mcpServers,
      testLocalLLM,
      health,
      userPatterns,
      behaviorReport,
      behaviorClusters,
      behaviorInsights,
      behaviorStats: { totalUnits: EMPTY ? 0 : 412, recent: [] },
      behaviorHeatmap: { ok: true, cells: [], max_count: 0 },
      behaviorMoodTable: { ok: true, rows: [] },
      behaviorAnalysis: {
        ok: true,
        source: 'cache',
        analysis: {
          headline: 'Mornings carry the week.',
          observations: ['Triage happens before 10:00.'],
          suggestions: ['Keep Tuesday and Thursday mornings free.'],
          generated_at: iso(TODAY, '03:00'),
          cluster_count_at_gen: 4
        }
      },
      userModelFacts,
      memorySummary,
      graph: contextGraph,
      graphNodeDetails,
      graphEdgeEvidence,
      studioProjects,
      studioMessages,
      studioChats,
      studioArchived,
      makeStudioProject,
      studioMedia,
      studioVideos,
      studioTranscripts: EMPTY ? {} : { 'q-clip-take09:en': spokenWords },
      studioLyrics: 'Morning light on the harbour,\nthe inbox quiet for once.',
      placeholderImage,
      accounts,
      aiStatus,
      skySnapshot,
      taskList,
      peopleSky,
      freeTimes,
      linkedinInbox,
      transcriptItems,
      transcriptServices,
      financeView,
      suggestions,
      growth,
      memoryRows,
      outreach
    }
  }

  // ---- Footage for Studio's player ----------------------------------------------------------------
  // Five tiny clips of moving light (180×320, 10 frames a second, H.264; made with ffmpeg's
  // `gradients` source), so the player has a picture without any file beside these two scripts.
  // stub-api.js turns them into blob URLs and serves them in place of /__preview/media/<id>.mp4.
  // Each is as long as the longest part a timeline here keeps of it, not as long as durationSec says.
  // prettier-ignore
  const PREVIEW_MEDIA = {
    'q-clip-take17': 'data:video/mp4;base64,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',
    'q-clip-2566': 'data:video/mp4;base64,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bnRlcmxhY2VkPTAgYmx1cmF5X2NvbXBhdD0wIGNvbnN0cmFpbmVkX2ludHJhPTAgYmZyYW1lcz0wIHdlaWdodHA9MCBrZXlpbnQ9NTAga2V5aW50X21pbj01IHNjZW5lY3V0PTQwIGludHJhX3JlZnJlc2g9MCByY19sb29rYWhlYWQ9NDAgcmM9Y3JmIG1idHJlZT0xIGNyZj0zNi4wIHFjb21wPTAuNjAgcXBtaW49MCBxcG1heD02OSBxcHN0ZXA9NCBpcF9yYXRpbz0xLjQwIGFxPTE6MS4wMACAAAABdGWIhCcRgV9WDg6fEn+nxIf6fEgf6IiRGHp8vo1R8Q8fHZ8Q+js+IfR2fEPHx2fEPo4zzuRc0cDIbK8upSVKQqlzf//6CNp4k2jtKQiiSVeUlSkzkLeaKBkNkPjspMqqXlJl///4R+iEJF45KQiiSb2SXiSC9RGKDvKhgUWRcuFJl5SZSZceQGlBL4LojHFaUhVKTNC+9raDgd8Jy4yUmUmUhnKTLr//+ERPp5TZ6JJaaoXrrtZYeBk2RSXLykykyky4XKAzEid+qF6667W0GgK9Uiky8qMpSZeUh6huuuuu+0Fg74TIIc0ssQ5eUmVHqHa666667WSHAK/rCzOXcpBNQ3XXXXXXXa2gwHfCSCC48qLUO1111111112s8OApUtVQ7XXXXXXXXXXS1111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111114AAAAFRBmjhPgRgKHCH//8Lf///6F38CjxGojiuo3NgT/zQvlwJfD6qTcIayWK35/xTwKevJEZoG0Cj4n8VCvxP4td/ioj5/xU+vGeM8Z4zxnjPGeM8Z4yAAAABnQZpUE9YIf//4j/3+hPf//q/df5snPV3av3/ebwnNav4Y+Cfd991fT9q9/d998b0/cnycTJBDfP/IIhmr7l+eEauuJ/iY356+JuoCV/iv6J/ivr4r6+K+vivr4r6+K+vivr4r6+K+oAAAAGRBmmCfgXgMH/y/L+j9/39fX/+r74FP/ib+oJ9f/9HyYj1/H99t//rlqj6vq4u7n/krq+76v/ko3vuwgvjuhvf/8tctdfEc98GP8U/An6+KwL4En4v+M+M+M+M+M+M+M+M+M+MgAAAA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GrHgExiv7NzsjwAAAGNBmwA3xGEf///hADREfI/4j5KFAJSI+SriPqvr8IASIj6rxzDXvliDw30vkxf9dYQA2RNdi2EvQxwnF5vwXxnBjFZud9fxWK4p/hOKO8ZhD5PwWxWK1wJ8U/WuDeKO+d/gX8AAAABbQZsgN8Rhf///4aAU0R+d7L/G/Ein6+vetxJyeuuDWKFPGZcXlxn3wbxPx3+JBXF5sUfr4rEf62DeJ++BJifvgT4muhT7/iT/k+I5f/4rJrHgf4r/Jy//xX0d8AAAAWNliIQEPEYoAAiAxxjgAH5OTk5OTk5IaDtMESAdMAkA7HxGB0wEgHY+IwOmAkA4x8REigBjsfUL1111111xLD10rxL3UxYrUK1111113ChuJIK9E/ol9RDGineoTrrrrrrvlJleZhzPIxaqE66666664lhq8rykI6Y0VqE66666666YccpLleQgtVCddddddddQ0Kyu5XqJP1CddddddddEDReV5XkiTdQnXXXXXXXTDTlJcSyaqLdQrXXXXXXXUNBhTCvK8REr+oTrrrrrrrqGHKzOJe80eEyzjVCNdddddddQsXlJlepXUJ11111111CxeV5WIf/l/kUP11111113CgdphXiWI1UWXqE666666666eZhx3iYteqE66666667WJYevK80aK2qE666666664lhzUryxaahOuuuuuuuuVhxyu6i3UJ111111110w85nepItVCtddddddddQ85nd4mLXsAAAAU0GaOBviIR///wEhEH5DvEQc5MDhEfm2/iD9xGK9z4g/GH7kxJ+ojG+NjMQI5IrEH7m8EmKm1B5ivWB/ipNYCHivWB/ipPJzwk4r1YC1iTwnZf/8AAAAVkGaVAb4jCv///xwCgiPvNzwo4j/FbO8QIhWsmjwo4n7O7ifs7uJ/no7uJvvljbiTv5cUeFazYXP+bR+JP+bnf4H2JuoJYo/3F3xNHeJvhHv4GmKuMu4AAAAXkGaYDfECfwr//8UAmInJ82KEcmQBVRO9neJ+8IAKiJ+zvE1+T1+MxP1XFfV8V/iMcd4rEc79QOMXXF0bneKP+binij/k53+Bticdqg1ij9ZOd4k/5tHeJP+bnfPCjwAAAE5QYigEPEYoAAiAxxjgAH5OTk5OTk5OIh4GiEg9EYHTAJAOxuIwOmAkA7vb4f4IharjjHNQrXXXXXXXLyvEsPL1MXUK1111111zQ8/TPlN2pi3UK1111111108SQPepi3UK1111111zQ96Umnpi3UK1111111108rzMKXqFa6666665ocfpXlemJdQrXXXXXXXXT09MKOoVrrrrrrrqHENPT0xNQrXXXXXXXNDnqdyvTEuoVrrrrrrrqHHTyvMxL1UK1111111109Q86YuoVrrrrrrrqHEyvXTEuoVrrrrrrrrph510xbqFa66666666eJh7KmLdQrXXXXXXXUNOnqR0xdQrXXXXXXXXTDzrmYt3qFa66666666eoedMW6hWuuuuuuuoaIpT10z1CtdddddddcSw9vT0xbwAAAAQZliIIDfEYoAAhYx2OAAVk5OTk5OTk4iHAakg6IwaIEg4+IwaIEgHGOYiJFAx3VCtdddddddcSw8vSvTF1CtdddddddQ46eZ70xNQrXXXXXXXEw56np6YmoVrrrrrrrrlenp6666666666enphR1CtddddddddPT09ddddddddQ46enpiahWuuuuuuuunp6euuuuuuuuunp6euuuuuuuuuV5Xp6666666666enp6666666666enp6666666666enp6666666666emHnTFuoVrrrrrrrriWHtU9MXUK1111111109PT11111111109PT11111111109PT111111111DSGnp5mfWAAAABDkGIiDfEYoAAhYx2OAAVk5OTk5OTk5IcE+IwaICQDsfEYNECQDsfERIoBjsfUK1111111yw0VlPT0z1CtddddddddPT09dddddddddPT09dddddddddPT09dddddddddMOKnVMSqhWuuuuuuuuVh5SvTF1CtddddddddPT09dddddddddPT09dddddddddPT09dddddddddPT09dddddddddPTzMKWqFa66666666enmYUvUK1111111109PT111111111zMNZTOrqZ6hWuuuuuuuunp5mFPVCtddddddddPMw1lTPUK1111111xMON9TqnpiVUK11111111CiGnmZrUz1CtddddddddPRNPgAAAAE1BmlQG+IE/A18K9+GMSf4nzYo/GYvGfUNxXxh+oTi8R5Yv87xsNxObdxJ3jMZ83vuJxXyYs/R3ij/k+fFYW1k/AQ0Qfz8ZisZm+b5tQAAAAFVBmmA3xOEf/+NhQU+ifs7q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',
    'q-clip-screen': 'data:video/mp4;base64,AAAAIGZ0eXBpc29tAAACAGlzb21pc28yYXZjMW1wNDEAAAYubW9vdgAAAGxtdmhkAAAAAAAAAAAAAAAAAAAD6AAASjgAAQAAAQAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAgAABVh0cmFrAAAAXHRraGQAAAADAAAAAAAAAAAAAAABAAAAAAAASjgAAAAAAAAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAABAAAAAALQAAAFAAAAAAAAkZWR0cwAAABxlbHN0AAAAAAAAAAEAAEo4AAAAAAABAAAAAATQbWRpYQAAACBtZGhkAAAAAAAAAAAAAAAAAAAoAAAC+ABVxAAAAAAALWhkbHIAAAAAAAAAAHZpZGUAAAAAAAAAAAAAAABWaWRlb0hhbmRsZXIAAAAEe21pbmYAAAAUdm1oZAAAAAEAAAAAAAAAAAAAACRkaW5mAAAAHGRyZWYAAAAAAAAAAQAAAAx1cmwgAAAAAQAABDtzdGJsAAAAu3N0c2QAAAAAAAAAAQAAAKthdmMxAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAAAALQBQABIAAAASAAAAAAAAAABFUxhdmM2My4yNC4xMDAgbGlieDI2NAAAAAAAAAAAAAAAGP//AAAAMWF2Y0MBQsAe/+EAGWdCwB7ZAwKefwEQAAADABAAAAMBQPFi5IABAAVoy4CksgAAABBwYXNwAAAAAQAAAAEAAAAUYnRydAAAAAAAAB6gAAAAAAAAABhzdHRzAAAAAAAAAAEAAAC+AAAEAAAAACRzdHNzAAAAAAAAAAUAAAABAAAAHgAAAEMAAABhAAAAkwAAABxzdHNjAAAAAAAAAAEAAAABAAAAvgAAAAEAAAMMc3RzegAAAAAAAAAAAAAAvgAABAMAAABMAAAAaQAAAG0AAABwAAAAcAAAAGMAAABmAAAAawAAAGUAAABZAAAAbAAAAGQAAABnAAAAbQAAAGwAAABqAAAAbgAAAFwAAAByAAAAWgAAAGwAAABjAAAAXgAAAF4AAABnAAAAYQAAAEgAAABRAAABNAAAAEsAAABNAAAAawAAAFQAAABwAAAAdQAAAGUAAABwAAAAYQAAAGoAAABpAAAAWAAAAFYAAABhAAAAYgAAAEYAAABgAAAAVwAAAGMAAABmAAAAXgAAAGEAAABZAAAAVwAAAFwAAABXAAAAZQAAAFYAAABQAAAATAAAAFwAAABlAAAAXQAAAFEAAABQAAAAUAAAAf4AAABQAAAAUwAAAFEAAABYAAAAVgAAAGAAAABaAAAAWgAAAE4AAABOAAAAUQAAAFUAAABXAAAAXAAAAFMAAABPAAAAUQAAAFMAAABUAAAAUAAAAFoAAABQAAAAUQAAAFgAAABTAAAARAAAAFAAAABUAAAAVQAAAggAAABRAAAAYgAAAFkAAABpAAAAZwAAAE4AAABoAAAAWgAAAF0AAABYAAAAWAAAAGEAAABZAAAAUQAAAEsAAABZAAAAYgAAAFsAAABaAAAAXAAAAFwAAABiAAAAVAAAAFcAAABQAAAAYQAAAE8AAABRAAAAVAAAAFMAAABcAAAAPgAAAE8AAABNAAAAPAAAAEgAAABUAAAATAAAAE4AAABdAAAASgAAAFAAAABTAAAATQAAAFAAAABQAAAAYAAAAEkAAABLAAABiwAAAEQAAABJAAAARgAAAEcAAABQAAAARwAAAE0AAABKAAAATAAAAEcAAABGAAAAUgAAAE8AAABKAAAASwAAAEoAAABSAAAARQAAAE0AAAA9AAAAQAAAAEkAAABGAAAARgAAAEsAAABMAAAASQAAAEMAAABRAAAARwAAAEoAAAA+AAAASQAAAEUAAABPAAAAUAAAAE0AAABHAAAASAAAAEoAAABKAAAAQAAAAEMAAAAUc3RjbwAAAAAAAAABAAAGXgAAAGJ1ZHRhAAAAWm1ldGEAAAAAAAAAIWhkbHIAAAAAAAAAAG1kaXJhcHBsAAAAAAAAAAAAAAAALWlsc3QAAAAlqXRvbwAAAB1kYXRhAAAAAQAAAABMYXZmNjMuMTYuMTAwAAAACGZyZWUAAEjFbWRhdAAAAnAGBf//bNxF6b3m2Ui3lizYINkj7u94MjY0IC0gY29yZSAxNjUgcjMyMjIgYjM1NjA1YSAtIEguMjY0L01QRUctNCBBVkMgY29kZWMgLSBDb3B5bGVmdCAyMDAzLTIwMjUgLSBodHRwOi8vd3d3LnZpZGVvbGFuLm9yZy94MjY0Lmh0bWwgLSBvcHRpb25zOiBjYWJhYz0wIHJlZj0zIGRlYmxvY2s9MTowOjAgYW5hbHlzZT0weDE6MHgxMTEgbWU9aGV4IHN1Ym1lPTcgcHN5PTEgcHN5X3JkPTEuMDA6MC4wMCBtaXhlZF9yZWY9MSBtZV9yYW5nZT0xNiBjaHJvbWFfbWU9MSB0cmVsbGlzPTEgOHg4ZGN0PTAgY3FtPTAgZGVhZHpvbmU9MjEsMTEgZmFzdF9wc2tpcD0xIGNocm9tYV9xcF9vZmZzZXQ9LTIgdGhyZWFkcz0xMCBsb29rYWhlYWRfdGhyZWFkcz0xIHNsaWNlZF90aHJlYWRzPTAgbnI9MCBkZWNpbWF0ZT0xIGludGVybGFjZWQ9MCBibHVyYXlfY29tcGF0PTAgY29uc3RyYWluZWRfaW50cmE9MCBiZnJhbWVzPTAgd2VpZ2h0cD0wIGtleWludD01MCBrZXlpbnRfbWluPTUgc2NlbmVjdXQ9NDAgaW50cmFfcmVmcmVzaD0wIHJjX2xvb2thaGVhZD00MCByYz1jcmYgbWJ0cmVlPTEgY3JmPTM2LjAgcWNvbXA9MC42MCBxcG1pbj0wIHFwbWF4PTY5IHFwc3RlcD00IGlwX3JhdGlvPTEuNDAgYXE9MToxLjAwAIAAAAGLZYiE8RiAAD/HD4iGxX+Tk5OTk5OSWTk5OaHA0FDqYTqeuuuuupa665oeE8amcnUL111111111zQ4J500oaKFUw3XXXXXXXXXNDwnjSsrpi6hGuuuuuuuuocEnC7pydQ7XXXXXXXXEQ4HKzpSXLl6YXqWuuuuuuuoYCQHNF2iu6ZydQnXXXXXXXUOBFOvSxPC9ShooJhuuuuuuuuaCAQDlTMSBVjj9aV5Yh0wjUbXXUtdddQQCBwTKDUSDqxPCvTKENHFCtddS111zQQCAceVnrDpWF6wXyiYXrrqWuuuoeEAOF6lAdo0mXiSb1OTqE66666///4RDVS6lcSesScL04aoKG666665oUFG8sYkVlmnAqzj96UhFL0xtRtS111yYrLBAIHC7plCQWcWJ4V6ZQxTFC9ddddf//8gmHl6XE+pwvoXHFLl6YZrrrrrvlh5IrxEoJrIO6XlemJqFa6666X//+QvEw4FyrViThXrBWkEw/XXXXXcMB2mFikhP6pwmGPC8rM6YRqEa68AAABIQZo4/gqARGJhmL8YvjF/ggi/GSanxURjK1haKrxGLiNZ4r82L/j+KxXlggz/FdRH8R6m2v4QxHi38sRiPURivzZIaz/lyT5YAAAAZUGaVH+C7v//////////+M+M/uLvuLvuLxnvv4OYn6vuJ+8RRXifq+J7iPqJ8V+NiLsV/BHiWF5828Vs/M7Ge+5fl/i+6xHwhr5RPUt5tfKflzfCGb5bo7y/iEXyaybwll+IxmSAAAAAaUGaY/wXdf//////////8Z8Z8Z/X1xVfX1xWK1X8HMT9X9cT94QxP+I3wbxGIyJYN+I+sRxX8HOdhuevr664+j83z/L8/y/WTXP4r4Szf5Pk1UGNnZZf866g3rEfNo7y/iPxWXCWX582WAAAAGxBmoF/Bt1///////////PGYr5MX/kxeTGfWIxX9dcG/8RRfX398TRvf39cTX8bWI9wXxH3k/BrEZvk+bS/zsPz/eb5vwJc9CPXIvFZ/lzPPzVyCun/MfrN8RvEZvnEvL/b+IyCvwVZfmFev5YAAABsQZqhfwXf///////////xnxmIxlfXF19ff4QxPH1fFa1iPhDE/39/QrE4jeI54+Ir7++sIYj7ro8Iz4jVL5NcCnPmyYj4Yz/WT5sTXiuU7z0EPXWTVAwz1xl9Zvwzivw0F/BBmEfUGPX11ic0AAAAX0Gaw/wXf///////////xn1fFfVcV8Z/X1xVfX198TS9ff4QxN/isX9X1isR/f31mxFk4r8RjPxUuKd54uKoRrEZ8R83+tYj/Ll4N56CHyZMVn+8V83zZ68Vy4KM+MxUAAAAYkGa4/wXdfX//////////Gf4jF5MZ9YjFfVP1xP+bF13mxP3XnYbiPoV38+T5NV18/3X4jEf5NcI0fn/Ffm6/xX0Es/xlcx3mEy3k+bivoJZvjPrFcVyHZZfrEcdBJ682vkgAAAAZ0GbAX8G3/f//////////GfGV9cXX19cVX19n/Bvnh2IrxX59/GfPxEvxnxh+JzUFOkPCsRmoKdL8ub/QrxRN/LX14p14zinXQQ18v3itV4lhub7ru4FGb5sIZv8RxXKfl+snFch3lgAAABhQZshfwbf9//////////8Z8Z9VxX1XFf4j3xWvm9/fE5N4rE1+T5sV9Zvm+EMR/kxeI3QjE/dfX1z/5tZcT95sT8x2COb6zZDvN/k3m4qCB+Gs3yYj5vmzf33i/UGfX5MsAAAAFVBm0F/BV/3//////////xnxnxmTGaxn9cXr19fXE19/wr4rE11U/X1xFrWI1isRZMZ8p4Zn+Sp+hGeoIZMRiK4z8VDTrEbOwvNX4SBFLhLN/kxf98XAAAAaEGbYX8Hn/X//////////GfGZPiMXk1R/fE/d8TrV/fE61k98TX4jWM98R8lDMR8Z9UI1kxGt0K9eeHZ/8mTDGf7yYn8Uw0sUyxX1kyHYZmP+T5NCvFP4IM3+I+T5tZM/9fYY9/X19c0AAAAYEGbgX8HH///////////8Z8Z8Z8ZXGZvX5MV/Xivvifq/oR64j/Ju+IomqXzfEYj8U8XSynYfn+8msJZ/vNic3FP5tZviNCOX5jvNfMd5v8nyaxHFP4Ks39fX19eK/CGaAAAAGNBm6F/Akf9f/////////8Zk1XFYj4r1xX1XFfVfXE60K++Jr6+vrib+/v7++IxGSxWIv+Pi/jPsVLr/EsNz/Kd5/rhHzcV+Gs/+Ixfy4rP95Nn5v8m82sEGb+vxfr68U/hDNAAAABpQZvBfwI3///////////+K4v4zEfEYvP6+vvif6+vria+vze+JyfJrNia/J7/Fc8KxH0K6f8R9ZsV98L+bEZt5sT/kyHefJlw1n+M+8nHR1+gULPDM33k1Xneb/FfN8m8GGb+vr6+vrngAAAAaEGb4X8CN////////////GfGfWTFaxmT19cV/k9ffE5N4jE/JYzEV1iMVX0vk+T2TEZNWTFfGZMnP4az/Yqd4p9fz5uKfzV6K+83FfhrP+KfFdDu/gg54dm+hT0K6f839eKYJH4T1XPAAAAAZkGaA/wIn///////////8Z9ZvfE/iuL1uuJ+64nJ6+vvifq/vif8mhUr7JiL7FP0EMRZPfdcR9ZsVk2O76/iMmU7CM/dZOKfyc7z/Wb5OK/DWfNjPvJifxX5NCn1/iY2b+vr66rngAAAAGpBmiP8CF////////////GfGf14riv8nyYrJ83FcV/X198TXV/iOLYdvEV+bd8R9CusRiL6xHFP4zEUvZNCvoJYj5MmIxGXCmf7FPivX8+beTE5MubPm+bWbE/WTWb5ueWavxPr68V4p8/NAAAAWEGaQ/wJH//X/////////GfGaxmtV9cTXGV9/X1xN/iNYri4bsRH1XWEMR919cRr2bF31Yz4z4rEZsZ+K6zYnJ83rvDWf4z4zJxTxeTebE19fX146GL4rngAAABuQZpj/A4f/9/////////mxldVxVfX1xVfX19cTX19ffE3+I1fE61Yr4Q54XiL+1s/EWsmEMR/SxesZ+KehX4axB/zfJrNxM8/ynefJrJQa7ycV+GM+TJkxGbin82snyZ/vJqh2evFO+vrxX0J9c0AAABWQZqBfwNH//X/////////GfdcTwvWT4jE69cXk9fX1xP3f4QxHyYrEV1a98Tf5PfivwliPrNivjMmM+TJiMm83yfDmf4zXxGsmJyayYr4yvFfX5fX588AAABoQZqgn8Dl//1/////////xn9H9cVrVcV9CpeuJr6+/via+/v74m/tfCHsR64jFazaOxcRf5N2EMR8Zk1m+TE/JYQxGsYf83yfJ83OwnP8p3n+TJ8EGf4zJ8nyayYii8dD3sUy9fn9c8AAAABfQZrAn8D1///1////////xmvX4j1xP9cX/X1xVff39cTf2vf3+GMRf2vQr1xOOxn3m+bEfGfimfoRismq/J8mI+M+TNiMm8mqBxn182L+M+8nFfggz434/r/PrFP4YzwAAABaQZrg38Dh///3////////xnxn1XFa3isTX19fXE0vf19ffEX1f39BDEYj4jF5NV+T4jEUbWIxWbGfGfVCsVkyZMR8mbngnnyfJ82z8/yv+f/Ji68U9YnivxmeAAAAWkGbAN6wj///+v///////+MzYz/JrEYn+j+z+uJ+8R8EGI/r64qvr6Xricmq+/vja4z4z4rJr56N6//Nr5/kxGI+zxPQQ54dnybyb+bJ8nyazc/P9ZNv+fJjIAAAAGNBmyDfhH///3///////+sZ9YrFfWb1xP1X1+CrEV9P19cTX39/f3xGIyYQ/xH9dHY2NviL5PibEc718RiNCuviPrJzvEi2I94j4j5MRitZNZMR8omCGf7yaO8+TJk5+f5T88AAAABdQZtA34273////////////jPkviP8mxcEN4j6p4r6O+d+uI+S+Ir7+vO/fEX9L39fiMR9H43/J/iDvJ8+bId4hf3ivjMQfo/FZtH4o/4rIIln+b5vvNv5vvN83EPPAAAAREGbYN+EZb3///iT9ZMUfcZ9ZMV/XF/5MX8ZXeIxNdHngiPyHeJO/m538ZiD8Z8Z+d4v7xXO8Rk5/zaO8R9ZNYUxGTGQAAAATUGbgN+Ef//8T/mxf0dlzkxJ8/Z3iT7sU8SfjMnrxXFf1xf4v9F1wSH4w/n/Ni82hffPxGbJjMR+d/FaPxH+Tb/zwQzn/Ji/oXD3vJiYAAABMGWIgjxGB0YFQD9EYLiAkzoiUGEBoKiMGEDQXiI0UAB0diIVo7JycnJycnXT109PT1111111BI6dyyuV6YumF66666666eXp6enrrrrrrqCR1yy09MTTDNddddddc0ET9XT0xYYpiYZrrrrrrqCR11KpXpnphuuuuuuuuaCQy/VLT0z0w3XXXXXXUEjl1UtPTPTDddddddc0EV5n9L06pnph2uuuuuuoInT109MTTDddddddddMEjmlWpu9Mqph2uuuuuuunrpggVMqaYdrrrrrrqCRzbtUtPT0wQ111111109QQKnp6YIa666666gidO66emWmH66666666eumCBU9MENddddddQSOnqWnrpghrrrrrrrleoIFTze9MENddddddQSOupadVqmCGuuuuuvAAAABHQZo4b40I/////////8/Ge5MSfuTE+MPyRmIm1EYo/GeM8ZNjD/J5Nw5nP3J4QxB/m1JiT7qIxR/itT4k/JE4g/GH4w/cmJgAAABJQZpUG/CJP//FfL////////jNYz6uKvuLP9xeX3Fn6lq4g/33GXwj3GfFRNHYnwlib4mLuKP53VXEn4z4z4z8/iuK/P5/O+fiIAAAAGdBmmDfj4m973////6//////8/GH8V+b2EcSfq+K/v7J74n6te/riPqxHv74j7v74j+/v7++MxGJyav74nNl+fN8nyb+fWX5sRuib+b5vm/P1m+M18x/F/vNk+Y/5vk+Tni6+b5D9fNAAAAUEGagN+Ef/k/+/f///////GZMmIxH3iMSfrEYo/GfGfVdXxX+TXoErxnq8ZfFH/Ed/xOTFYr6xf1kxX1k+TE5MZkyHevm1kP1831k+Tn6+aAAAAAbEGaoJ+N///+////////8taBG8+qBA8taBC8+TId+tXn/Fd19avP8tavP9Ub19fWrxlavGVq8ZWrxj/iMnP+TfzYrN831kyfN9ZNYrXzYjN831k0fr5tfJrJ8Ma+b5BcJXr5snzUK7FPWCrXzQAAAHFBmsP4Rgmve97/////oOv//////i4e1QuJTaKFxC95t1xHq+Keq87xB9slcQfquKPrriz/fGZPf5vivegQvGXq8+TK/582sR8m/nzZfn+8Vr5s2b5v8nxGsVr5snzbP183yYY182bILWnS+b7zc7180AAAAGFBmuF+P////9aDr9f/////k+TF/WT4jEn6zYo8OLy7riPkviPqvv74n+vr74g/19dYrF/GYjGv/xGc+qyfJ8ViMV/82K1jP8ms2JyZLBNQIXiPkFvTRH+b4r5u/4j6yYqAAAAAbEGbAL+EYJr3vfX////f3/////59Vk+K46S8QfUYL168T6LiD6qvr64g+uvv6XviD/X3+T3xX1fGi4fp431aM+bJ83ycU/iNfN/my/N/ky/Nk1iPm5+vm1kwhV6+b5M1Wr5vrNk+bJm+b5vmgAAAAF1BmyH+Ef///////////m46b14j3z/WTFfGf5Pm9cT939cT91xGfV9YjEfd8T/k+bfoEbojEfJsX3iPl+f6yb+bNkxWvm1vJ8Ma+bJrNo6182s3zZM3zfN82T5svzQAAABmQZtAv43///////////v+smQ7Dc3xn1k9PE6yU/Wrz/LWrz/19/X39avPX39/f39avGfGfGVq8+beI+I7/nzayYvFYvEfJQY6L/yYvXsLe/vzw3Xzf2T152HnfzZNn7+b6zfCG/mgAAAAZUGbYL+Ef//k/////////xh9sZggAI/19dZMR9V9d3oNtNr19fX11erTf3+K1fV6tN8l9Xq0/99Yz1xh3icmSufJl+f5fmzbyb+b/JrJv5s2b5vm+bWb5tfGfEegxv5snzevrv5oAAAAVEGbgE/jav///7/q///////8ZrGfJXEfWTVffPkyVxH9dX98Tf39ffG3xnz4jKLhe8b82b5vk+T4a1831m1m182TN83zfN83zZPmy/N9ZsnzfebfzQAAAFJBm6Bf4R/////9f/////8ZX19fT9cR/X19fX1z19fX3+MxGKy1z1xnyVxH3f3xvoKvF5MRm+I+T/E/GfGfWbFf5tZsTm+T5MV94jE/eKxP+bFwAAAAXUGbwG/jf/////f/////44BI0KYxRWL1lo/RX3kxOTGfVfS9ffP/X19cTfV/X3xFfX0T4jXoMvGVq8Vk18Tk38T9/PiP/m38/+I1k18/y/Pmy/P/k+bfz5svz/L88AAAAF5Bm+Aj+Ef////////////XWT5PXPWhDxlctc9fX19fX3z19/f398Rm9/evd/f4ygu8+T5MIerRnq0RmyXz5tZN3z/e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4z4z4z/EfBNisVjPjPjM2MgAAABMQZqAN9ifxf///////+8TkyYj4vF5K4j+vrquI+SuIr66r74y+MvnzZb4jEZH/E5MnzcMTfNhD4zr+T5vm+bJm+b5vmyZvm+b5vm+aAAAAfpliIQEPEYoAAi0xwABAAjjJyckEATghVgjAa5gCrPRGC4gJD1ygZIGgfBhA0F58QA+8RD4o6OMnJ111DQJHg4TECT/ROL+knC+4JxR3iXe8Qxb3phWuuuv8iYNrSwqHq1rlcXK5cWCCjrBLu8S5u8zD8dq6666hgEjwcJihPPRP7Zmx2h9ghPfE4rvEut4hn1TC9dddcsEAE3ajiuol3asICzhXlc3Mw+KP9dddcdCX//uJjA+ZPRP7Zmt2h9h/3E4reJ94hnED71Dddddf8oflghDy6leJZLSSgp0BLiuol9Uw6DifXXXXXNDwTiKvTSvK4I9hywoKiXd5mUEk8OemHa66665oIgaiZdE/0k4fOtE4gcvEsmohhfZTF111111BEDUTIrk1YUFCEu94liwSLQc80MzNXXXXXXNBEDUTL0koX3BOKO8rqIY96qEa666666giC5ZKUICZwS7vEub3ph+uuuuuuvIocCy+CEOdxMgrvE+8RF3pheuuuuuuuoIAgs4V3Tl0zBCKOVdddddddc0PBQWTxLveIZRAPemG666666665oIBA5UruIYfFOq666666665oeEA48zOCSbDnphuuuuuuuuuuaCAQOVEMJijvUfXXXXXXXXXNDQJOMOemG66666666665oUD6mXphWuuuuuuuuuvAAAAExBmjgb7E/G/////Dn/7jcZ5oeyw3kk8metSak1D2aTcR/GfhzPml8TEb8XCWIiNYivPEZfP5fP6hLfniMvn8vn8vn8vn8vnGxF5fPAAAAAT0GaVAb5MI/////E/BF//vE+7uI+smSBFmhPur7ib777ib4R6EInPu434z4z5+EPFZPnyahG/mxWb5vm+bEZvmyZvmyZvmwhm+ZfzfN83zQAAABNQZpgN8mN///+X////eE8Z/my4ayn7ouTGf5MTkrv5fu/viPkv8E2I/zf4jN+aT53/L8+I3iNfPiviP9YSxHxnxnxmI+TF5MZkxnxnxkAAABUQZqAN8mEf////n9f/8nxlfm9fXWEs1fl1X10JZZq+36+vr75qXxWL+64n+uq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',
    'q-clip-2827': 'data:video/mp4;base64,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//1/////////3XV8/3X8/f39z54bk/r65b+/4fv+u7+/v+EaqEevr/65OEe+b7rq+XEfif7rribxH+uJ/6+u+Pq4muJuvr7+uX74nr6+/v7nviZBS9/f39988vP/V8ny8X/N8nF18336DXX83zfN989/N83zfN83zQAAAHZBmoH/C3/z/9f////////zyVz/LxNVE52GZPuv4mq/ibP19Yj13Wg10vE/3XLxNcTX1Wj9VcuI3/cIXXLxN/fP1ycTJ919/z398T/1z/b//7/n75OJvnr+++f4nrv0bvnr7upPXpfn9ernv4jnk+L4n+M+M+MgAAAAWUGao/wt//1xPr1c8V8vNP8n1XNzxn1XPxPxPxP8td8TJ911ff3xP98911/69T//6+uXHb4mue7+uueTia+S6+PXpOe/uuJ+L5P5ePvnk+M+K5a+L43+M+MgAAAAdUGaw/wt/8//////////zxnz352G5PnFfX1389d8N/DP98TV/XJ9fddXy/X1X31fXE39V9fX11fL9V1X3/P1ycTddX3UTJ6CXX9X1XJz16J3xKP31V/XJ6Fd/fP/EcT89/PxMvz88nE/z3ycT/P8i//n+X5/lgAAAHFBmuP8LfP///////////NXNxEtdV54bk+Wvr+EbP18lfXXNJy/yV9/8vE/1XVd89VE/18laCXdfz39/d/feEPxMn1X3yY7JxP/X3y46jdfE1X1y47fPfzfN83zfLjvhDN8t988ny/Lz/P/L8/y/P8vzwAAAIRBmwP8Lf///////////y19833X1/P39+dh2T655eJrhfP1910v+++Jv+tBbqrq+r/ifia4n/qqrXqvriZOJXuvrq+r74muJr+vvrn+JXpOJ8R+J8Jar75eJXpPu/4m8R/Xr4n+r5vRuk6q+Xnvn+f+XiZ/iOe+X+L4R/i+J/iuNr4z4yAAAACAQZsj/C3///X///////8lc/z/P1z/LXVR+dhuT5K+vvvhfP1/Wg10lT1X11hDXyXycTS/+J/kvq++J/r16q6rq+/q4Z/66rrn+Eb+r/+vrk5/Nr64n42bnv0J74mvk565/if/nV7+Xib55PvnXojn/n55Of+M+K5/n/iX/fxnxkAAAACIQZtD/C3///////////989V9c3r0lfX39z52FZPrn6+vr7+/v+F889fVdV96C3d/fL9V9dX9zycTX9V1J19/U83E/1y9ffJiPxP69X1dd1K/69eqqq+bia4lequr5eJl/vkvr/nvif5ueTnr5Of+Tnv5PiPk++e+Nxy+/k+Xib+T4j5PiPk+IgAAAAHRBm2P8Pf/P8T/////////19cV/XOdheTnQW6Iv+Ec8O18lfX198v9d39ffLxPXJX3y8TVct8v1X1/PV8nE/oOddd3yY7JxP83EycTXy8TJz393183P/fE1XXPL8vzc/8tV88vP/L8/y/Jxa9XE/y/Nx/8vzwAAAHBBm4P8Lf///9f//////8tc/3X19ff352E5P+eueq+vufv+F88TXy39/fL8t/wvfE38lcr/8Rr6r65uJqoR/uuevr/6+ubieu6+uetBbpP716auX5/l+biZvm55vm+Tnr5vv1756+b757+b5fXv5vmgAAAAdUGbo/w9//1r3X////////XPVfX3zcTLf39+dhGT6qbr6+/v7/h+jxdfd/f3/C8nF1939c3E//9fX3y8T/f3fJwjL/f1xPE9ffLx839988/E//CtXxHEzc83PLzzc83yc98TL83EzffPXEz/P6C3S/NqvTfEQAAAAHdBm8P8LL3///////////8vPP9c9V9/f3/CMn3X19ff8//x9/XPVfff1wvnYf/lvv/nrif5K+vrl4lBjv+uSubiV7rkvl4n+vq/vm+66rm55P+eXn/vi16vm+/Ru+Pr5vriZPl516f5fn+X5/l+Xifjf5fn+X5uNwAAAIdBm+P8Of//9V19//////9cb11X398v9dV1f39/w/nhu/6eq+vv75D9f1xf9aDXRPE1+KJ66vmX//x9V9fX398nCNdVX199X1xK9/Xo/f3X3/Ho3X98Sj9/V/fJz3xNf3998XJk39VCNcTJjsnxnz8TJxf8/OjdWEvxdfOv6x2/iX/fxOHN/GQAAACFQZoD/D3/z///9f/////8ZzyVNVffL8ldV9/fJ9V1f39fxuKJ+GbxG6+vrm4nx26+/v7/jaX/xK9+j9/Jf8MycTf9ff3zfdff3y4ivV6N1cT198R9/3z898T/P69/89cv8vEr3zr3698SvSfL/xN5q9XoT38vy5tfL83G/y/Jwjfy/P8vzwAAAIRBmiP8Nf///F/9f/////8Z8RfJ910KWr+vrv16q5b8UT4Y/COdhv+Wvr65f6m65L5q+vv66vmqEevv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mTl///lrmL//gAAAAL5Bm4P8Cd/+vf//P4j//////J6E91CU+I0KfyfNiMVxT1k1XLX3X9V1m1Xivr7+vv8Rqvr6+vxFel4Oevr6+/vkFfXXBX0vf39kyV9/f1/B7/0K9fXdm+I2v8v///Rvf5tXzF///6WXNvEdf9QNP8mIo3X6P3iPiNXARP9YrE4JwN/8WX//+TEfJkxHxHL/8X/eIyZNYjWCkD//ECn1/Rf//5MRvGbxHL///Iv6xmUv//8l+Kfr68UxDxT7/+DHAAAAskGbo/wKH///////iP///8taP0/+b5vm+b14r8RrEbzYjEar7r+bFZbv/xGSu67uCHxGq8U/X39fX4j39+T7r//kxGbEfgUf6v74gv///f33XJitcDT/0IyYjVCslQOP8mIz8DL/Eivtdf/1YYyinqvv8KhP+UU/iMmfrngp/kxW83zV74IaL///dgoxBf//5hT4p5C///yY74jWajdin8lF7FE+EQMP8mP4pkfX1r1v+oAAAACqQZvD/Agf///////////y58uI182I4r8Rk+6E+vrQvpM+qr+Sueov/FPin64i43zZa6rq/v7/7r827+/oR6/g56++7+/zehGr62Gf/EcU/ZvZt4qvYp5P1/4jLisnE/z4zJwQ/3Xin8VrNk4Kf5s2sRXvEcU+v/6xHxHodn4Mf58RvEfgQf5MnybzUTvEa4FH+z7nxHoeAkf7wUbxnzZK/5Mb8b68UTJUE+AAAACwQZvj/Atf///////+I///ycM+T8EuKJ65PvN8mSu6/hnxWStCeuvr6+vxHzfEaFPLf39xf919dV9fX19/wIP8l/f19/f338tffivvuv+r+/v6/Hawl8RXq4T/6/EZsmhT9Qj/3xVQj/JiuKfxWhRPiNVE/1isuI2KJ3//FP+vi+N/kzbxGQv//9V+bQp/Ntf4onX/8QKfxXFE/Cv8gonFP4j4jb/r7rxRPhH19d5vwS4AAACjQZoD/Azf//r3//iP/////9Cn83FP4jP+d4qv4JbxHzbo/rqv4Of7z6zbFE99/VfXWb19/fdfiN19ff4Q0/7v/kvnqE//Ebx2eoZ/75q5OC//sV769erN8R8R6CHr1//IKJnwQgUf6zfNoU8xf//4ngnov//8wp64L7w+B//vEayZi///3iPYJM5f//5cmYv//82M9B711wb/As/3X4/WNyl//wAAAKJBmiP8Ct////////////F1/zYjWI9H1wQ/yV1R/X4j1+I9f8lfX3y1/D/X19eKfrm4EP+r+/vlv79f/+beIy4j318Uf+FUP7/v6+vru/sR7/pCur88visuIycE//jsnBX5svDv81CvX14p64Kf7FPin65uDH+sViMR+Dv+L4Lf5M282sRov//947Jm6/rEfgYf7zbzZS///yV4p8UTiiZOBrwAAACsQZpBfwNX///////iP///+KZaFPJiMv1m+bWai9NX5sXV/xNOid19/+KeavvxXiie4X/vFcU9V9/iNX9QV/9ffT/xT9/iPX31UN/9iN5st9V/3iM2EPXl///oU82bfBD/2ENinrhnzZODX+TEcc/rybx4O/6oJZc2hT+EO//5RT3x94RAr/3iNYQ3wS2X//+1/EF///vEbzfNkL///Fl///uvr6+vr6/GaL//gAAAAKpBmmF/A0f///////////zYjN9ZslH1iPX0f8O/dinrN66r67zaxHzbr6/EfEar6+uausR6+vr65MR8V76r7/g3/7+vv67v7871xf/X2K4p5MVq+q/++sRr0XqrrEauDf/zbxXxGbgx/nqCuTgz/lxHzbFfk7//vEZsZxX3AR/9YjLm3n9w7/FZvwJP8gp8U8xf//7xGXFUXvJ8R7gO3+IxG7gp/uvr65rlwAAAALFBmoF/A0f///////////xncXwZ/+bjmX0+I+I/DP9YjWb19fX4jdf/Xin65q6v6+vFEyV9Ld/wKP/Xin8nr7/0Xu+r6qkJ7/vuxHrQQ7xHxGsRq7/8IbyZMV8Rrjf/FfJkoRl4I/6xXxHoV65uDv+KOT1Ak/xbX/6xGvRerFaP/BHRf//6xHxHxGVf0X//+fNpf0X//+JP+I5f//7yfEfEZuB5/qvxfr6/H/E6P+I5f/8AAACzQZqhfwEh//////////8Ff95viNiuhUt/+vSYr4rr/Fcmb153nxHr+CPr67ruu66/vxT+I9fXV911f3y11Xdwn/34p7xnv68V4t/Z36gx/8dqusRmuN/qvxWIa//4rEaBTVQc/+bJQjWKyNf/uh3r1iPZ+y///1XYp5sKgKn+QUTeI+K53xT5f//5MRvNrEcV/Cf8op+gx67x3uARP+TJnv/quJuCv+q+voR6+j+vrxT0efAAAACdQZrD/AQ3///////////8XwQ/0KebEbf/82Io/SVr3X/Wb5vXLX39fX13f31iNX4r7/+jevr76r75Dz/9+KfvzvWb39+d+z9//9CO/7zboRk/O8n1YrL8voZ2KeJrlxG+CmzvWb5viP6E9VBD0f8HMvyV0d5vmFSL4K7zf6xHzZMIfgabxHxGIPE38TjwEXfzZPiNF//v/JmX+d9f4AAAAKtBmuP8BJf///////////1i8V8Z8uI+bVcnyinkrzv1f919fiPX39ffXAo/9/f3yHfrqvX//jsldWI9/ffyYj2b2b4jR/HMvvgx/iL5PrEc79jva538RsW/vgh/8IYjEcU/w7/PiqL3iNYjr/+xT+I0Kf9ek2BP/rJkyaP1iOdl/kFP4jWbIfX94zJiKFdWI53+B1/rGZMRs738h3lFPf1X11X4/WM7/8Rzs+AAAACYQZsAvrDP//////Xv///EfgIb+c/ne3//i395uLZPVmzCYv+M+sRxT3Xnfr8V3/4gCV/4jJiM/xFfS1wVfyUfVdHfp8/X3fd+fl/rrEevO8/53nxHP38+I1iNHezveI/y8CLebWIzneQ70d6zbO+fV2HsmbRyfEaqA2bxHyc7+IzH7+sZn4Chv/GaxHyfJ8nxGj9/OK64DJwAAACkQZsgT+G///////r///icV/s7+IyYjR/O/8uI+Izf19cp+zviZf+uzveI2K+oCs/6/Ebrs70Oitdf/XJX31f33/fLf34p++/zv11X19efrPv+/O/iMT+d4v7O+d6FPPiNCn8RksIaO/wKNY7ne7DHzf6Fv7xG8dxT1k1k2d9/yY7eTE/Z3xRPiOd/FZaCmsmQU/hLLXJk1m3wKd4jeK+TeTnfPPgAAACbQZtAJ/hn//////4j//+gl3noT39C2K9Z3mEsb/5t1z8BLf2d4g//EneuAiv87ynfP+IyfnfO934p5vzvnfv6++UU9f4Qy19cIHeKxHO8mbZ3rEf6xHO7lFPnfO8SKfO/iMx+Q7yYj4jWI5+zvMd8U9C9as7+bWbKd8+rx2zvKcnPq/rEfEaxFCOxT4onFPnnVnfxGQ753zvnfP4AAAGtZYiEBDxGKAAIpccAA9HAAEESIhwGpIBjRGDUEgGDHxGDUEgGA6IwagkAwY+IwahIBgOiMGoJAMGPiMGQ0BqIwZBoBvRGDIaAbojBkNANOiIsUB1UJyk08rDileV1K9cryvTzMatVCNPK8r08r080NWp6eUlzRPKoTphp08xP0rxJP0xPoneqenleaJWVQnT09PRMzDl5XrUr08rzMWtVCdPEkDlpSZXleJfU31RMpNPUaqhGuJYcvT07mfVPXK9PK80bqoRmhr1PRLp5XleunleV6iVUJ1DTlenp6enrUryvT1F1CM0MS1PTyvK9EI64l/UTK9RqqEahgjKZHK8S+qd0836nleZ/UxdQnXMw5qiXTunp5vqnp5XpjVUI109PT09MOOaUfTPSvK8ryMS6hGoWdMzp6eiXT0yyvK9PTPUJ3CwdpiemZyvTzPqmWnVPK80SuVQjXTzMOap6endMqp4l/SvNOsqhO+mHHT0S4l9U9Mp+nlenmYnqoRromnp5Xp6enp5XqEFUI109MOOnp3KTTK2UmV4l/Uz1Cdcr08zDj3p5XmZcpXp6eVneAAABfEGIiDfEYoAAhzxwACkcAAQJoiGhPlojBqEgGDojBqJAMGPiMGokAwdEYNRIBjojBqJAMGPiMGTQbRGDI0A3RGDJoBvRGDI0FREWKMc1QjL08rxJA5aJe0ry8rykxPqmNqEZoa9M9qJomYn1EubtT09dMXUI109PT0QOOnrp6eumNqEZoa9Ek+p6enp5u1OqebWqYmoTrp6emHHT09dPK9dMXUJ109PT09PNDVqenrpi1UIzQw/U9PT09PXT06rpiahGuZhzVPT09O66enrkY2oRmhj1PTI6enp5u1PM/pvVMbUI109PT09PUNKZ/U83qmLqEa6enp6enrp6enmYS9UJ1yvTzMOXmd6mfVPT09dMbUI109PMw5qnp6ZWyvTqbWqYmoRrp6eiBx09PTLK9PXIxLqEa6eZhzVPT09MtPT0TTE1CNdMOOiaenp3TKddPT09MTUI109MOOnp5Xplp1T09M9QnfT09PRNPT09PTyvXXT09PT09PT09PT4AAABSkGIkDfEYoAAhzxwACkcAAQJoiGDfoiQGoSAYOiMLlAMdEYNRIBg6IwaiQDB0Rg1JAMdEZf6IwoCgG9EYMhoBuiMKCgqIjRRjnVCNcrxLDnqeV5Xp6JcpMvTG1CM0Mep6eVkVPT09PTza1TG1CNdPT09PT09PT109c0Mep6enp6enp6eYnVMTUI109PT09PT09PT09c0Mep6enp6eZ+qenp6YmoRrp6enp6enp6enp666enp6enp6enp6euaGPU9PT09PT09PT0xNQjXT09PT09PT09PT1109PK9PT09E09PT1zQx6np6enp5XTK7p6emJqEa6enp6enp6enp6euunp6enp6enp6enrmhj1PT09PT08r09PTE1CNdPT09PT09PT09PXXT09PT09PT09PT1zQx6np6enp6enp6emJqEa6enp6enp6enp6fA==',
    'q-clip-take09': 'data:video/mp4;base64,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aW50cmE9MCBiZnJhbWVzPTAgd2VpZ2h0cD0wIGtleWludD01MCBrZXlpbnRfbWluPTUgc2NlbmVjdXQ9NDAgaW50cmFfcmVmcmVzaD0wIHJjX2xvb2thaGVhZD00MCByYz1jcmYgbWJ0cmVlPTEgY3JmPTM2LjAgcWNvbXA9MC42MCBxcG1pbj0wIHFwbWF4PTY5IHFwc3RlcD00IGlwX3JhdGlvPTEuNDAgYXE9MToxLjAwAIAAAAEpZYiEfEYkADg0AFDAABAET7558V999999980QJDg2hgKa2trazoWwcSpra2tra2s0UJOUYAo6PytbW1nJva2tra2trNMJDg2hgKOhLBxWtra2tra2tra2s0wk5RgKOup15Wtoto5iCVbW1tbW1mhAGQ2V4lFerW1tbRbW1tbW1tZogGQbK98/e+fvfP3vnnva2trUwMg2R4l3vtb7W+1vn733zRAMgbK998/e+eXe++eS88Tq+eIvNKCkDlnvnW9866ue+dGvffa3zQ+Lta2tra2tra2tra2tdddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddeAAAAYUGaOfx3////z//++veLxBPj5cJ+L8X4nX+K1/isUT5vNr8QvjLz4hcQvi5RS+W+i1E+8lYjyeSX3kifeKiRXfiM8mbzVml8niPJ4jyeI8niPJ4jyeI8niPJ4jyeI8niPJAAAABTQZpUP+b//+a7+fi64v4nEE/xP3/zy38T8TJxSK/zK/xXxUnJL1P8vJLzV8v1fcncvz/L8ghfipLv4nq/ifv4n7+J+/ifv4n7+J+/ifv4n7+J+4AAAABYQZph/wh19c1/xP/xPXVc3F2//4j5Pq+Tif5f+eXjqvk+uW+T5euX75v7rl+uSWuTn+aavr675/755eST4j5PiPk+I+T4j5PiPk+I+T4j5PiPk+I+T4j5IAAAAEtBmoD9cR///fE////E/ET9y/P8v/Fq81c3FTXy8IRFd8/8RXfP/JXJ8nyV3zy9ScTfy/P8vz/L8/y/P8vz/L8/y/P8vz/L8/y/P8sAAABbQZqgT9Qx3xPCPUSrdaI5FfGV1zK/zRFd8RXq/6K/6vLdX9ck1/WjP11xXzT39fX8V/Nz/3y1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fkycQ85/yfJis3yfJz/kxB+8mvVpz9ZNnfAAAAEqQYiYEPEYoAAigxwABAajgACBLJycnJyckPAdMEgEYHTASD0RgdMBIGiMDpgEg6IwXECTGiI8UY4xwNQjXXXXXLysPKXUvT0x9QjXXXXXXT1zQ99XMx+qhGuuuuuuV66euZhD1QjXXXXXUPOnrp65mPWqhGuuuuuunl6euZjvVH111111yvXT109dddddddPXT109dddddddPXK8sPKZj71CNddddddPL09dPXXXXXXXL08r109ddddddc0PfV07rpj6hGuuuuuoedPL09dMIqo+uuuuuuXp6eunrrrrrrrmh76unl6Y2oTrrrrrrleoedPXMxuqhOuuuuuuunp65mO9UfXXXXXXND31dO66Y+oRrrrrrrrp6euZjr1H111111zQ87SvXTumPwAAAATpBiKA3xGKAAIb8cAAQCo4AAgIycnJycnJDwNSQCMGoJA0Rg1BIOiMGoJA0Rg1AkHREIivjmo+uuuuuuunrmh61MIuo+uuuuuuaHvU83aumEaj6666665oetXXN+phOo2uuuuuuuuaHvV0x9QjXXXXXXND3q5tWrmY+1QjXXXXXL1zQ9aub9TH1CNdddddc0PWrm/V0x9QjXXXXXXXND3q5u1MfUI111111zQ96ubtXTH1CNddddddc0PWrm/Uwi6j6666665oetXN+rphGo+uuuuuuaHvV109MfUI11111111Dym/q6Y+oRrrrrrrrmh61ddMfUI111111zQ9ab9XN+pj6hGuuuuuuaHvV1zdqY2oTrrrrrrrrmh6036mPqEa666665oetXN+rpj6hGuuuuuuaHvV109MI4AAAAURliIIDfEYoAAhvxwABAKjgACAjJycnJyckOA1SARg0QJB6TBogSARg0QJA0Rg0QJB0RGinx9QjXXXXXL109dMOKmPqPrrrrrrlh5SupdSvTH1CNddddddQ8qebtT0x9QjXXXXXXXK80OerpjahGuuuuuoabN/Vzdq6YuoRrrrrrrrp65oe9Mx7tUI11111110w8q6emNqE6666665oe+rif03aZhH1R9ddddcvUPKuunpj6hGuuuuuuuaHPqVS9Me6j66666666euaHPqY2oRrrrrrrmhz6tV1zMfao+uuuuuuuuaHvTdqY+oRrrrrrqHFNr1dPXTG1CNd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'
  }

  // ---- Live writes (p42): the live check saves edits and changes status here ------------------

  /** Sets a message's subject and body, re-lints it, and unblocks its today row when clean. */
  function outreachEdit(o, id, subject, body) {
    const text = String(body == null ? '' : body)
    for (const list of Object.values(o.messages || {})) {
      const m = (list || []).find((x) => x.id === id)
      if (!m) continue
      m.subject = String(subject == null ? '' : subject)
      m.body = text
      const clean = text.indexOf('{{') === -1
      m.lintJson = JSON.stringify({
        ok: clean,
        problems: clean ? [] : ['unfilled slot: why_you']
      })
      if (clean) {
        for (const rows of [
          (o.today || {}).letters,
          (o.today || {}).forms
        ]) {
          for (const r of rows || []) {
            if (r.messageId === id) r.blocked = ''
          }
        }
      }
      return m
    }
    return null
  }

  /** The status check a readiness list carries for a campaign status, as readiness.ts gives it. */
  function statusCheckFor(status, pausedReason) {
    let check
    switch (status) {
      case 'draft':
        check = { ok: false, title: 'Campaign is a draft', note: 'Rehearsal sends everything to you first.', action: 'rehearsal' }
        break
      case 'rehearsal':
        check = { ok: true, title: 'Campaign is in rehearsal', note: 'Mail comes to you until you go live.', action: 'live' }
        break
      case 'active':
        check = { ok: true, title: 'Campaign is live', note: 'Mail goes out in the send windows.', action: null }
        break
      case 'paused':
        check = { ok: false, title: 'Campaign is paused', note: String(pausedReason || ''), action: 'resume' }
        break
      default:
        check = { ok: false, title: 'Campaign is done', note: 'Nothing more goes out.', action: null }
    }
    return { id: 'status', ...check }
  }

  /** Merges a patch into the campaign and syncs overview and the readiness status check. */
  function outreachPatchCampaign(o, patch) {
    Object.assign(o.campaign, patch || {})
    const c = o.campaign
    if ('status' in (patch || {})) o.overview.status = c.status
    if ('pausedReason' in (patch || {})) o.overview.pausedReason = c.pausedReason
    const checks = (o.readiness || {}).checks
    const at = Array.isArray(checks) ? checks.findIndex((x) => x.id === 'status') : -1
    if (at !== -1) checks[at] = statusCheckFor(c.status, c.pausedReason)
    return c
  }

  window.__previewFixtures = { build, outreachEdit, outreachPatchCampaign, media: PREVIEW_MEDIA }
})()

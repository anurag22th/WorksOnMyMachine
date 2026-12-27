import React, { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import {
  ArrowRight, Award, Bell, CalendarDays, Check, CheckCheck, Download,
  ExternalLink, Plus, Send, Sparkles, Target, Trash2, Paperclip, X, Mic, Square, Volume2,
} from 'lucide-react'
import { WorkspaceShell } from '../components/Layout'
import { FormattedText } from '../components/FormattedText'
import {
  EmptyState, ErrorState, LoadingState, MetricCard, formatDate,
} from '../components/UI'
import { apiRequest, downloadProtectedFile } from '../api/client'
import { useToast } from '../context/ToastContext'
import { Recognition, canSpeak, speak, stopSpeaking } from '../utils/speech'
import { getLocale, t } from '../i18n'

export function NotificationsPage() {
  const { notify } = useToast()
  const [data, setData] = useState({ items: [], unread_count: 0 })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = async () => {
    setLoading(true)
    setError('')
    try {
      setData(await apiRequest('/api/notifications'))
    } catch (e) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { load() }, [])

  const markRead = async (id) => {
    try {
      await apiRequest(`/api/notifications/${id}/read`, { method: 'POST' })
      load()
    } catch (e) {
      notify(e.message, 'error')
    }
  }

  const markAllRead = async () => {
    try {
      await apiRequest('/api/notifications/read-all', { method: 'POST' })
      notify(t('All notifications marked as read.'))
      load()
    } catch (e) {
      notify(e.message, 'error')
    }
  }

  const remove = async (id) => {
    try {
      await apiRequest(`/api/notifications/${id}`, { method: 'DELETE' })
      notify(t('Notification deleted.'))
      load()
    } catch (e) {
      notify(e.message, 'error')
    }
  }

  return (
    <WorkspaceShell
      type="student"
      eyebrow={t('UPDATES & ALERTS')}
      title={t('Notifications')}
      subtitle={t('{n} unread notification(s)', { n: data.unread_count })}
      actions={data.unread_count > 0 && (
        <button className="btn btn-outline btn-small" onClick={markAllRead}>
          <CheckCheck size={15} />{t(' Mark all as read')}
        </button>
      )}
    >
      {loading ? <LoadingState /> : error ? <ErrorState message={error} onRetry={load} /> : data.items.length === 0 ? (
        <div className="panel">
          <EmptyState icon={Bell} title={t('No notifications')} text={t('You’re all caught up on deadlines and platform updates.')} />
        </div>
      ) : (
        <div className="panel">
          {data.items.map((n) => (
            <div className={`notification-row ${n.is_read ? 'is-read' : ''}`} key={n.id}>
              <span className={`notification-dot ${n.is_read ? 'read' : ''}`} />
              <div style={{ flex: 1 }}>
                <b>{n.title}</b>
                <p>{n.message}</p>
                <small>{n.kind} · {n.created_at ? formatDate(n.created_at) : ''}</small>
                {n.action_url && (
                  <div style={{ marginTop: 6 }}>
                    <Link className="text-link" to={n.action_url} onClick={() => !n.is_read && markRead(n.id)}>
                      {t('Open related page ')}<ArrowRight size={13} />
                    </Link>
                  </div>
                )}
              </div>
              <div className="row-actions">
                {!n.is_read && (
                  <button className="btn btn-outline btn-small" onClick={() => markRead(n.id)}>{t('Mark read')}</button>
                )}
                <button className="icon-button danger-icon" onClick={() => remove(n.id)} title={t('Delete notification')}>
                  <Trash2 size={15} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </WorkspaceShell>
  )
}

export function CalendarPage() {
  const { notify } = useToast()
  const [events, setEvents] = useState([])
  const [gcal, setGcal] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [currentDate, setCurrentDate] = useState(() => new Date(2027, 0, 1))

  const load = async () => {
    setLoading(true)
    setError('')
    try {
      const res = await apiRequest('/api/calendar/events')
      setEvents(res.items || [])
      setGcal(res.google_calendar)
    } catch (e) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { load() }, [])

  const deleteReminder = async (reminderId) => {
    try {
      await apiRequest(`/api/calendar/reminders/${reminderId}`, { method: 'DELETE' })
      notify(t('Reminder removed.'))
      load()
    } catch (e) {
      notify(e.message, 'error')
    }
  }

  const [searchParams, setSearchParams] = useSearchParams()
  const [busy, setBusy] = useState(false)
  const googleResult = searchParams.get('google')

  useEffect(() => {
    if (!googleResult) return
    if (googleResult === 'connected') notify(t('Google Calendar connected.'))
    else notify(t('Google Calendar was not connected. Please try again.'), 'error')
    setSearchParams({}, { replace: true })
  }, [googleResult])

  const runGoogle = async (action) => {
    setBusy(true)
    try {
      await action()
    } catch (e) {
      notify(e.message, 'error')
      load()
    } finally {
      setBusy(false)
    }
  }

  const connectGoogle = () => runGoogle(async () => {
    const res = await apiRequest('/api/calendar/google/connect')
    window.location.assign(res.auth_url)
  })

  const syncGoogle = () => runGoogle(async () => {
    const res = await apiRequest('/api/calendar/google/sync', { method: 'POST' })
    notify(t('Synced {n} event(s) to Google Calendar.', { n: res.synced }))
  })

  const disconnectGoogle = () => runGoogle(async () => {
    await apiRequest('/api/calendar/google', { method: 'DELETE' })
    notify(t('Google Calendar disconnected.'))
    await load()
  })

  const year = currentDate.getFullYear()
  const month = currentDate.getMonth()
  const firstDay = (new Date(year, month, 1).getDay() + 6) % 7 // Mon=0
  const daysInMonth = new Date(year, month + 1, 0).getDate()
  const cells = []
  for (let i = 0; i < firstDay; i++) cells.push(null)
  for (let d = 1; d <= daysInMonth; d++) cells.push(d)

  const monthLabel = currentDate.toLocaleDateString(getLocale(), { month: 'long', year: 'numeric' })
  const eventsForDay = (d) => {
    if (!d) return []
    const iso = `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`
    return events.filter((e) => e.event_date === iso)
  }

  return (
    <WorkspaceShell
      type="student"
      eyebrow={t('DEADLINES & MILESTONES')}
      title={t('Deadlines & Calendar')}
      subtitle={t('Real scholarship deadlines from the database combined with your custom reminders.')}
      actions={
        <div className="btn-row">
          <button
            className="btn btn-outline btn-small"
            onClick={() => downloadProtectedFile('/api/calendar/export.ics', 'scholarone-deadlines.ics').catch((e) => notify(e.message, 'error'))}
          >
            <Download size={15} />{t(' Export .ics')}
          </button>
          <Link className="btn btn-primary btn-small" to="/student/reminder"><Plus size={15} />{t(' Add reminder')}</Link>
        </div>
      }
    >
      {loading ? <LoadingState /> : error ? <ErrorState message={error} onRetry={load} /> : (
        <div className="calendar-layout">
          <section className="panel calendar-main">
            <div className="panel-heading">
              <div><h3>{monthLabel}</h3><p>{t('Click arrows to browse months')}</p></div>
              <div className="month-actions">
                <button onClick={() => setCurrentDate(new Date(year, month - 1, 1))} aria-label={t('Previous month')}>‹</button>
                <button onClick={() => setCurrentDate(new Date(year, month + 1, 1))} aria-label={t('Next month')}>›</button>
              </div>
            </div>
            <div className="calendar-grid">
              {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => <b key={d}>{t(d)}</b>)}
              {cells.map((day, idx) => {
                const dayEvents = eventsForDay(day)
                return (
                  <div className={`calendar-date ${dayEvents.length ? 'has-event' : ''} ${!day ? 'empty-cell' : ''}`} key={idx}>
                    <span>{day || ''}</span>
                    {dayEvents.slice(0, 2).map((ev) => (
                      <small key={ev.id} title={ev.title} className={ev.event_type === 'deadline' ? 'ev-deadline' : 'ev-rem'}>
                        {ev.event_type === 'deadline' ? t('Deadline') : ev.event_type === 'institute_deadline' ? t('Institute') : t('Reminder')}
                      </small>
                    ))}
                  </div>
                )
              })}
            </div>
          </section>

          <div className="calendar-side">
            {gcal && (
              <section className="panel">
                <h3>{t('Google Calendar')}</h3>
                <p className="muted" style={{ marginTop: 6 }}>{gcal.message}</p>
                {gcal.configured && (
                  <div className="btn-row" style={{ marginTop: 12 }}>
                    {gcal.connected ? (
                      <>
                        <button className="btn btn-primary btn-small" disabled={busy} onClick={syncGoogle}>{t('Sync now')}</button>
                        <button className="btn btn-outline btn-small" disabled={busy} onClick={disconnectGoogle}>{t('Disconnect')}</button>
                      </>
                    ) : (
                      <button className="btn btn-primary btn-small" disabled={busy} onClick={connectGoogle}>{t('Connect Google Calendar')}</button>
                    )}
                  </div>
                )}
                <button
                  className="btn btn-outline btn-small"
                  style={{ marginTop: 12 }}
                  onClick={() => downloadProtectedFile('/api/calendar/export.ics', 'scholarone-deadlines.ics').catch((e) => notify(e.message, 'error'))}
                >
                  <Download size={14} />{t(' Download .ics for Google/Apple')}
                </button>
              </section>
            )}
            <section className="panel">
              <div className="panel-heading">
                <div><h3>{t('Upcoming events (')}{events.length})</h3><p>{t('Deadlines & personal milestones')}</p></div>
              </div>
              {events.length === 0 ? (
                <p className="muted">{t('No events scheduled yet.')}</p>
              ) : events.slice(0, 10).map((ev) => (
                <div className="deadline-row" key={ev.id}>
                  <div className="date-tile">
                    <b>{ev.event_date.slice(8, 10)}</b>
                    <small>{new Date(`${ev.event_date}T00:00:00`).toLocaleString(getLocale(), { month: 'short' }).toUpperCase()}</small>
                  </div>
                  <div style={{ flex: 1 }}>
                    <b>{ev.title}</b>
                    <small>{t(ev.event_type.replace(/_/g, ' '))} · {formatDate(ev.event_date)}</small>
                  </div>
                  {ev.source === 'custom' ? (
                    <button className="icon-button danger-icon" onClick={() => deleteReminder(ev.reminder_id)} title={t('Delete reminder')}>
                      <Trash2 size={14} />
                    </button>
                  ) : (
                    <Link className="icon-button" to={`/student/scholarships/${ev.scholarship_id}`} title={t('View scholarship')}>
                      <ExternalLink size={14} />
                    </Link>
                  )}
                </div>
              ))}
            </section>
          </div>
        </div>
      )}
    </WorkspaceShell>
  )
}

export function ReminderFormPage() {
  const { notify } = useToast()
  const nav = useNavigate()
  const [scholarships, setScholarships] = useState([])
  const [form, setForm] = useState({
    title: '',
    description: '',
    event_date: '',
    event_type: 'reminder',
    scholarship_id: '',
    preference: 'in_app',
  })
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    apiRequest('/api/scholarships?page_size=50').then((d) => setScholarships(d.items || [])).catch(() => {})
  }, [])

  const submit = async (e) => {
    e.preventDefault()
    setSaving(true)
    try {
      await apiRequest('/api/calendar/reminders', {
        method: 'POST',
        body: {
          ...form,
          scholarship_id: form.scholarship_id ? Number(form.scholarship_id) : null,
        },
      })
      notify(t('Reminder added to your calendar.'))
      nav('/student/calendar')
    } catch (err) {
      notify(err.message, 'error')
    } finally {
      setSaving(false)
    }
  }

  return (
    <WorkspaceShell type="student" eyebrow={t('CALENDAR')} title={t('Add Reminder')} subtitle={t('Create a personal scholarship reminder or preparation milestone.')}>
      <form className="panel form-panel" onSubmit={submit}>
        <label>{t('Title')}<input required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder={t('e.g. Renew income certificate')} /></label>
        <label>{t('Date')}<input type="date" required value={form.event_date} onChange={(e) => setForm({ ...form, event_date: e.target.value })} /></label>
        <label>{t('Type')}
          <select value={form.event_type} onChange={(e) => setForm({ ...form, event_type: e.target.value })}>
            <option value="reminder">{t('Personal Reminder')}</option>
            <option value="milestone">{t('Application Milestone')}</option>
          </select>
        </label>
        <label>{t('Link to scholarship (optional)')}
          <select value={form.scholarship_id} onChange={(e) => setForm({ ...form, scholarship_id: e.target.value })}>
            <option value="">{t('None')}</option>
            {scholarships.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </label>
        <label>{t('Notes (optional)')}<textarea rows={2} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></label>
        <div className="btn-row">
          <Link className="btn btn-outline btn-small" to="/student/calendar">{t('Cancel')}</Link>
          <button className="btn btn-primary btn-small" disabled={saving}><Check size={15} /> {saving ? t('Saving...') : t('Save reminder')}</button>
        </div>
      </form>
    </WorkspaceShell>
  )
}

const ATTACHMENT_TYPES = {
  pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', txt: 'text/plain',
}
const MAX_ATTACHMENTS = 3
const MAX_ATTACHMENT_BYTES = 5 * 1024 * 1024

const readAsBase64 = (file) => new Promise((resolve, reject) => {
  const reader = new FileReader()
  reader.onload = () => resolve(reader.result.split(',')[1])
  reader.onerror = () => reject(reader.error)
  reader.readAsDataURL(file)
})

const attachmentType = (file) => ATTACHMENT_TYPES[file.name.split('.').pop().toLowerCase()]

export function AssistantPage() {
  const { notify } = useToast()
  const [status, setStatus] = useState(null)
  const [messages, setMessages] = useState([])
  const [question, setQuestion] = useState('')
  const [files, setFiles] = useState([])
  const [sending, setSending] = useState(false)

  const [listening, setListening] = useState(false)
  const [speakingId, setSpeakingId] = useState(null)
  const recognitionRef = useRef(null)
  const speakingRef = useRef(null)

  const inputRef = useRef(null)
  const [scholarshipNames, setScholarshipNames] = useState([])
  const [mention, setMention] = useState(null) // { start, end, query } while typing after "@"
  const [highlight, setHighlight] = useState(0)

  useEffect(() => {
    apiRequest('/api/scholarships?page_size=100')
      .then((d) => setScholarshipNames((d.items || []).map((s) => s.name)))
      .catch(() => {})
  }, [])

  const suggestions = mention
    ? scholarshipNames.filter((name) => name.toLowerCase().includes(mention.query.toLowerCase())).slice(0, 6)
    : []

  const trackMention = (value, cursor) => {
    const before = value.slice(0, cursor)
    const start = before.lastIndexOf('@')
    const query = before.slice(start + 1)
    // Ignore e-mail addresses and names that have already been completed
    const open = start >= 0 && (start === 0 || /\s/.test(before[start - 1]))
      && !scholarshipNames.some((name) => query.startsWith(`${name} `))
    setMention(open ? { start, end: cursor, query } : null)
    setHighlight(0)
  }

  const pickMention = (name) => {
    const head = `${question.slice(0, mention.start)}@${name} `
    setQuestion(head + question.slice(mention.end).trimStart())
    setMention(null)
    requestAnimationFrame(() => {
      inputRef.current?.focus()
      inputRef.current?.setSelectionRange(head.length, head.length)
    })
  }

  const handleKeyDown = (e) => {
    if (!suggestions.length || e.nativeEvent.isComposing) return
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      const step = e.key === 'ArrowDown' ? 1 : -1
      setHighlight((highlight + step + suggestions.length) % suggestions.length)
    } else if (e.key === 'Enter' || e.key === 'Tab') {
      e.preventDefault()
      pickMention(suggestions[highlight])
    } else if (e.key === 'Escape') {
      setMention(null)
    }
  }

  // Leaving the page turns the microphone and the voice off
  useEffect(() => () => {
    recognitionRef.current?.abort()
    stopSpeaking()
  }, [])

  const stopReading = () => {
    speakingRef.current = null
    setSpeakingId(null)
    stopSpeaking()
  }

  const toggleRead = (message) => {
    if (speakingRef.current === message.id) {
      stopReading()
      return
    }
    speakingRef.current = message.id
    setSpeakingId(message.id)
    speak(message.content, getLocale(), () => {
      // Ignore callbacks from a reply that was interrupted by another one
      if (speakingRef.current !== message.id) return
      speakingRef.current = null
      setSpeakingId(null)
    })
  }

  const stopListening = () => {
    const recognition = recognitionRef.current
    recognitionRef.current = null
    recognition?.abort()
    setListening(false)
  }

  const toggleListening = () => {
    if (recognitionRef.current) {
      recognitionRef.current.stop() // keeps what was heard so far
      return
    }
    stopReading() // otherwise the microphone hears the reply being read
    setMention(null)
    const recognition = new Recognition()
    recognition.lang = getLocale()
    recognition.interimResults = true
    recognition.continuous = true
    const typed = question.trim()
    recognition.onresult = (e) => {
      const heard = Array.from(e.results, (r) => r[0].transcript).join('').trim()
      setQuestion([typed, heard].filter(Boolean).join(' '))
    }
    recognition.onerror = (e) => {
      if (e.error === 'aborted' || e.error === 'no-speech') return
      notify(e.error === 'not-allowed' || e.error === 'service-not-allowed'
        ? t('Allow microphone access in your browser to speak your question.')
        : t('Voice input is not working right now. Please type your question.'), 'error')
    }
    recognition.onend = () => {
      recognitionRef.current = null
      setListening(false)
    }
    try {
      recognition.start()
      recognitionRef.current = recognition
      setListening(true)
    } catch {
      notify(t('Voice input is not working right now. Please type your question.'), 'error')
    }
  }

  const addFiles = (e) => {
    const picked = Array.from(e.target.files || [])
    e.target.value = '' // so the same file can be picked again after removal
    const usable = picked.filter((f) => attachmentType(f) && f.size > 0 && f.size <= MAX_ATTACHMENT_BYTES)
    if (usable.length < picked.length) notify(t('Only PDF, JPG, PNG, WEBP or TXT files up to 5 MB can be attached.'), 'error')
    if (files.length + usable.length > MAX_ATTACHMENTS) notify(t('You can attach up to 3 files.'), 'error')
    setFiles([...files, ...usable].slice(0, MAX_ATTACHMENTS))
  }

  useEffect(() => {
    Promise.all([
      apiRequest('/api/assistant/status'),
      apiRequest('/api/assistant/history'),
    ])
      .then(([st, hist]) => {
        setStatus(st)
        setMessages(hist.items || [])
      })
      .catch(() => {})
  }, [])

  const ask = async (text) => {
    const sent = files
    const q = (text ?? question).trim() || (sent.length ? t('Please explain the attached file.') : '')
    if (!q) return
    stopListening()
    stopReading()
    setSending(true)
    setQuestion('')
    setFiles([])
    setMention(null)
    const id = `tmp-${Date.now()}`
    const content = [q, ...sent.map((f) => `📎 ${f.name}`)].join('\n')
    setMessages((prev) => [...prev, { id, role: 'user', content, sources: [] }])
    try {
      const attachments = await Promise.all(sent.map(async (f) => ({
        name: f.name, mime_type: attachmentType(f), data: await readAsBase64(f),
      })))
      const reply = await apiRequest('/api/assistant/ask', { method: 'POST', body: { question: q, attachments } })
      setMessages((prev) => [...prev, reply])
    } catch (e) {
      // Give the question and files back so they can be corrected and resent
      setMessages((prev) => prev.filter((m) => m.id !== id))
      setQuestion(q)
      setFiles(sent)
      notify(e.message, 'error')
    } finally {
      setSending(false)
    }
  }

  const clear = async () => {
    stopReading()
    await apiRequest('/api/assistant/history', { method: 'DELETE' }).catch(() => {})
    setMessages([])
    notify(t('Conversation cleared.'))
  }

  return (
    <WorkspaceShell
      type="student"
      eyebrow={t('GROUNDED SCHOLARSHIP ASSISTANT')}
      title={t('AI Assistant')}
      subtitle={t('Ask about eligibility rules, required documents, or application steps. Answers are grounded in ScholarOne’s scholarship records — final decisions always use our rule-based engine and official portals.')}
      actions={messages.length > 0 && <button className="btn btn-outline btn-small" onClick={clear}>{t('Clear history')}</button>}
    >
      <div className="assistant-layout">
        {status && (
          <div className="inline-alert alert-info" style={{ marginBottom: 14 }}>
            <Sparkles size={15} />{t(' Mode: ')}<b>{status.mode === 'gemini_grounded' ? t('Gemini (grounded)') : t('Local grounded retrieval')}</b> — {status.note}
          </div>
        )}
        <section className="panel chat-panel">
          {messages.length === 0 ? (
            <div className="chat-welcome">
              <span className="assistant-orb"><Sparkles /></span>
              <h3>{t('How can I help you understand a scholarship?')}</h3>
              <p>{t('Try asking one of the questions below.')}</p>
              <div className="suggestion-chips">
                {[
                  'What documents do I need for Central Sector Scholarship?',
                  'Explain my eligibility for INSPIRE Scholarship',
                  'How do I apply for PM-YASASVI Scholarship?',
                ].map((q) => (
                  <button type="button" key={q} onClick={() => ask(q)}>{t(q)}</button>
                ))}
              </div>
            </div>
          ) : (
            <div className="chat-thread">
              {messages.map((m) => (
                <div className={`chat-bubble ${m.role === 'user' ? 'bubble-user' : 'bubble-ai'}`} key={m.id}>
                  <div className="bubble-text">{m.role === 'user' ? m.content : <FormattedText text={m.content} />}</div>
                  {m.role !== 'user' && canSpeak && (
                    <button type="button" className="bubble-speak" onClick={() => toggleRead(m)} aria-pressed={speakingId === m.id}>
                      {speakingId === m.id ? <><Square size={12} /> {t('Stop')}</> : <><Volume2 size={13} /> {t('Read aloud')}</>}
                    </button>
                  )}
                  {m.sources && m.sources.length > 0 && (
                    <div className="bubble-sources">
                      <small>{t('Grounded sources:')}</small>
                      {m.sources.map((s) => (
                        <a key={s.scholarship_id} href={s.official_url} target="_blank" rel="noreferrer">
                          {s.name} ({s.source_name}) <ExternalLink size={11} />
                        </a>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {files.length > 0 && (
            <div className="chat-attachments">
              {files.map((f, i) => (
                <span className="attachment-chip" key={`${f.name}-${i}`}>
                  <Paperclip size={12} /> {f.name}
                  <button type="button" onClick={() => setFiles(files.filter((_, n) => n !== i))} aria-label={t('Remove file')} title={t('Remove file')}>
                    <X size={12} />
                  </button>
                </span>
              ))}
              <small>{t('Attached files are sent to Google Gemini to answer your question. They are not saved.')}</small>
            </div>
          )}

          <form className="chat-input" onSubmit={(e) => { e.preventDefault(); ask() }}>
            {suggestions.length > 0 && (
              <ul className="mention-list" role="listbox" id="mention-list">
                {suggestions.map((name, i) => (
                  <li
                    key={name}
                    id={`mention-${i}`}
                    role="option"
                    aria-selected={i === highlight}
                    // mousedown fires before the input loses focus
                    onMouseDown={(e) => { e.preventDefault(); pickMention(name) }}
                    onMouseEnter={() => setHighlight(i)}
                  >
                    {name}
                  </li>
                ))}
              </ul>
            )}
            <label className="chat-attach" title={t('Attach files')}>
              <Paperclip size={16} />
              <input type="file" hidden multiple accept=".pdf,.jpg,.jpeg,.png,.webp,.txt" onChange={addFiles} disabled={sending} aria-label={t('Attach files')} />
            </label>
            {Recognition && (
              <button
                type="button"
                className={`chat-mic${listening ? ' listening' : ''}`}
                onClick={toggleListening}
                disabled={sending}
                aria-pressed={listening}
                aria-label={listening ? t('Stop listening') : t('Speak your question')}
                title={listening ? t('Stop listening') : t('Speak your question')}
              >
                <Mic size={16} />
              </button>
            )}
            <input
              value={question}
              ref={inputRef}
              onChange={(e) => { setQuestion(e.target.value); trackMention(e.target.value, e.target.selectionStart) }}
              onKeyDown={handleKeyDown}
              onBlur={() => setMention(null)}
              aria-controls="mention-list"
              aria-activedescendant={suggestions.length ? `mention-${highlight}` : undefined}
              autoComplete="off"
              placeholder={listening ? t('Listening...') : t('Ask a question, or type @ to pick a scholarship...')}
              readOnly={listening}
              disabled={sending}
            />
            <button className="btn btn-primary btn-small" disabled={sending || (!question.trim() && !files.length)}>
              <Send size={15} /> {sending ? '...' : t('Ask')}
            </button>
          </form>
        </section>
      </div>
    </WorkspaceShell>
  )
}

export function AchievementsPage() {
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    apiRequest('/api/students/me/achievements')
      .then(setData)
      .finally(() => setLoading(false))
  }, [])

  return (
    <WorkspaceShell type="student" eyebrow={t('REAL PROGRESS')} title={t('Achievements')} subtitle={t('Milestones computed directly from your database activity.')}>
      {loading || !data ? <LoadingState /> : (
        <>
          <div className="metric-grid">
            <MetricCard icon={Target} label={t('Profile completion')} value={`${data.stats.profile_percent}%`} progress={data.stats.profile_percent} detail={t('Reusable student profile')} />
            <MetricCard icon={CalendarDays} label={t('Scholarships saved')} value={String(data.stats.saved_scholarships)} detail={t('Bookmarked opportunities')} />
            <MetricCard icon={Award} label={t('Documents uploaded')} value={String(data.stats.documents_uploaded)} detail={t('Stored in vault')} />
            <MetricCard icon={Check} label={t('Milestones completed')} value={`${data.stats.milestones_completed} / ${data.stats.milestones_total}`} detail={t('Live progress')} />
          </div>
          <div className="panel">
            <h3>{t('Your journey milestones')}</h3>
            {data.milestones.map((m) => (
              <div className="criteria-row" key={m.title}>
                <span className={m.completed ? 'criteria-ok' : 'criteria-pending'}>
                  {m.completed ? <Check size={15} /> : <Target size={15} />}
                </span>
                <div><b>{m.title}</b><small>{m.description}</small></div>
              </div>
            ))}
          </div>
        </>
      )}
    </WorkspaceShell>
  )
}

import React, { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  ArrowRight, ArrowUpRight, Bookmark, CalendarCheck, CalendarDays, Check,
  ChevronDown, ChevronRight, Compass, ExternalLink, FileCheck2, GraduationCap,
  Search, ShieldCheck, Sparkles, Target, X,
} from 'lucide-react'
import { Header, Footer } from '../components/Layout'
import { EmptyState, ErrorState, LoadingState, ScholarshipCard, VerificationBadge, formatDate } from '../components/UI'
import { apiRequest } from '../api/client'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'

const STUDENT_POSES = ['walking', 'books', 'studying', 'laptop', 'graduating']
const PATH_D = 'M5 355 C175 405 260 350 390 300 S650 135 900 45'

function WarliStudentFigure({ pose }) {
  return (
    <svg viewBox="0 0 100 120" className={`warli-figure pose-${pose}`}>
      <g
        fill="none"
        stroke="#fffcf5"
        strokeWidth="6.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {pose === 'walking' && (
          <>
            <circle cx="50" cy="24" r="9.5" />
            <path className="warli-torso" d="M50 35 C42 48, 43 62, 50 72 C57 62, 58 48, 50 35" />
            <path className="limb-a" d="M48 71 Q40 89 34 106" />
            <path className="limb-b" d="M52 71 Q61 88 67 105" />
            <path className="arm-a" d="M46 43 Q33 53 28 65" />
            <path className="arm-b" d="M54 43 Q67 52 73 61" />
          </>
        )}

        {pose === 'books' && (
          <>
            <circle cx="50" cy="23" r="9.5" />
            <path className="warli-torso" d="M50 34 C41 47, 42 62, 50 72 C58 62, 59 47, 50 34" />
            <path className="limb-a" d="M47 71 Q42 89 39 106" />
            <path className="limb-b" d="M53 71 Q59 89 62 106" />
            <path className="arm-cradle" d="M45 43 Q34 55 48 60 M55 43 Q65 53 56 60" />
            <path className="arm-cradle" d="M42 46 Q57 44 72 47 M41 53 Q56 51 71 54 M42 60 Q57 58 70 61" strokeWidth="5.2" />
          </>
        )}

        {pose === 'studying' && (
          <>
            <circle cx="53" cy="26" r="9.2" />
            <path className="warli-torso" d="M51 37 C42 49, 43 63, 49 73 C56 64, 58 50, 51 37" />
            <path className="limb-a" d="M47 72 Q42 90 40 106" />
            <path className="limb-b" d="M52 72 Q58 90 60 106" />
            <path className="arm-read" d="M46 44 Q37 56 47 61 M55 44 Q65 54 62 61" />
            <path className="arm-read" d="M45 55 Q54 49 62 56 Q70 49 79 55 Q70 62 62 61 Q54 62 45 55" strokeWidth="4.8" />
          </>
        )}

        {pose === 'laptop' && (
          <>
            <circle cx="48" cy="26" r="9.2" />
            <path className="warli-torso" d="M48 37 C40 49, 41 63, 48 73 C55 63, 56 49, 48 37" />
            <path className="limb-a" d="M46 72 Q41 90 38 106" />
            <path className="limb-b" d="M51 72 Q57 90 60 106" />
            <path className="arm-type" d="M44 44 Q39 58 53 62 M52 44 Q58 56 65 60" />
            <path d="M52 63 L72 63 Q77 63 80 46" strokeWidth="5.5" />
          </>
        )}

        {pose === 'graduating' && (
          <>
            <circle cx="50" cy="25" r="9.5" />
            <path d="M33 14 Q50 9 67 14 M64 14 Q67 22 65 27" strokeWidth="5" />
            <path className="warli-torso" d="M50 36 C39 50, 38 66, 50 75 C62 66, 61 50, 50 36" />
            <path className="limb-a" d="M46 74 Q41 91 38 106" />
            <path className="limb-b" d="M54 74 Q60 91 63 106" />
            <path className="arm-wave" d="M45 44 Q31 35 25 22" />
            <path d="M55 44 Q67 52 72 59" />
            <path d="M67 52 Q75 56 81 64" strokeWidth="5.5" />
          </>
        )}
      </g>
    </svg>
  )
}

function PathwayArt() {
  const pathRef = React.useRef(null)
  const travellerRefs = React.useRef([])

  useEffect(() => {
    const pathEl = pathRef.current
    if (!pathEl) return
    const totalLen = pathEl.getTotalLength()
    const count = STUDENT_POSES.length
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

    const positionAt = (idx, t) => {
      const el = travellerRefs.current[idx]
      if (!el) return
      const dist = t * totalLen
      const pt = pathEl.getPointAtLength(dist)
      const ptAhead = pathEl.getPointAtLength(Math.min(totalLen, dist + 6))
      const ptBehind = pathEl.getPointAtLength(Math.max(0, dist - 6))
      const angle = Math.atan2(ptAhead.y - ptBehind.y, ptAhead.x - ptBehind.x) * (180 / Math.PI)
      const fadeIn = Math.min(1, t / 0.08)
      const fadeOut = Math.min(1, (1 - t) / 0.08)
      const opacity = Math.max(0, Math.min(fadeIn, fadeOut))

      el.style.left = `${(pt.x / 900) * 100}%`
      el.style.top = `${(pt.y / 420) * 100}%`
      el.style.opacity = String(opacity)
      el.style.transform = `translate(-50%, -88%) rotate(${angle * 0.22}deg)`
    }

    if (reduced) {
      STUDENT_POSES.forEach((_, idx) => positionAt(idx, 0.14 + idx * 0.18))
      return
    }

    let rafId = 0
    const start = performance.now()
    const cycleMs = 24000

    const tick = (now) => {
      const elapsed = (now - start) / cycleMs
      for (let i = 0; i < count; i += 1) {
        const t = (elapsed + i / count) % 1
        positionAt(i, t)
      }
      rafId = requestAnimationFrame(tick)
    }

    rafId = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(rafId)
  }, [])

  return (
    <div className="pathway-art" aria-hidden="true">
      <svg className="path-svg" viewBox="0 0 900 420" preserveAspectRatio="none">
        <defs>
          <linearGradient id="trail" x1="0" y1="1" x2="1" y2="0">
            <stop stopColor="#fff" stopOpacity=".25" />
            <stop offset=".48" stopColor="#fff" />
            <stop offset="1" stopColor="#fff" stopOpacity=".35" />
          </linearGradient>
        </defs>
        <path ref={pathRef} d={PATH_D} fill="none" stroke="#fff" strokeOpacity=".15" strokeWidth="24" strokeLinecap="round" />
        <path d={PATH_D} fill="none" stroke="url(#trail)" strokeWidth="4" strokeLinecap="round" />
      </svg>
      {STUDENT_POSES.map((pose, n) => (
        <div
          className="traveller"
          key={pose}
          ref={(el) => { travellerRefs.current[n] = el }}
        >
          <WarliStudentFigure pose={pose} />
        </div>
      ))}
      <span className="sparkle sparkle-a">✦</span>
      <span className="sparkle sparkle-b">✧</span>
      <span className="sparkle sparkle-c">✦</span>
    </div>
  )
}

function Feature({ icon: Icon, number, title, text, arrow = true }) {
  return (
    <article className="feature-card">
      <div className="feature-top">
        <span className="feature-icon"><Icon size={22} /></span>
        <span>{number}</span>
      </div>
      <h3>{title}</h3>
      <p>{text}</p>
      {arrow && <ArrowUpRight className="feature-arrow" size={19} />}
    </article>
  )
}

const faqs = [
  [
    'Does ScholarOne submit my scholarship application to government portals?',
    'No. Unless an authorized government portal integration confirms submission, ScholarOne never claims your application has been submitted. You prepare everything here, then click Continue to Official Portal to submit directly.',
  ],
  [
    'How does ScholarOne decide if I am eligible?',
    'Eligibility uses a transparent, deterministic rule-based engine comparing your saved profile against structured criteria (marks, income, category, state, course). Missing profile details are shown separately and never treated as ineligible.',
  ],
  [
    'Why do I only need one student profile?',
    'Your personal, academic, and eligibility details are stored securely once and reused across every scholarship readiness checklist, reducing repetitive data entry.',
  ],
  [
    'Are my uploaded documents public?',
    'No. Documents are stored securely on the backend outside any public folder and can only be viewed or downloaded by your authenticated account.',
  ],
]

export function LandingPage() {
  const [preview, setPreview] = useState([])
  const [openFaq, setOpenFaq] = useState(0)

  useEffect(() => {
    apiRequest('/api/scholarships?page_size=3&sort=deadline')
      .then((d) => setPreview(d.items || []))
      .catch(() => setPreview([]))
  }, [])

  return (
    <>
      <Header />
      <main className="landing">
        <section className="hero">
          <div className="hero-copy">
            <div className="eyebrow"><Sparkles size={14} /> ONE STUDENT PROFILE. MULTIPLE OPPORTUNITIES.</div>
            <h1>Your dreams deserve<br /><em>clear next steps.</em></h1>
            <p>
              Discover scholarships, run transparent rule-based eligibility checks, organize your documents,
              and track every application deadline from one trustworthy workspace.
            </p>
            <div className="hero-actions">
              <Link className="btn btn-primary" to="/register">Get Started <ArrowRight size={17} /></Link>
              <Link className="btn btn-ghost" to="/scholarships">Explore Scholarships <ChevronRight size={17} /></Link>
            </div>
            <div className="hero-proof">
              <div className="avatar-stack"><i>S</i><i>O</i><i>✓</i></div>
              <span>Built for clarity, privacy, and honest portal guidance</span>
            </div>
          </div>
          <PathwayArt />
          <div className="hero-note">
            <span className="note-icon"><GraduationCap /></span>
            <div><b>One Profile. Clear Next Steps.</b><small>Discover · Check · Prepare · Track</small></div>
          </div>
        </section>

        <section className="trust-strip">
          <div><b>Rule-Based Checks</b><span>No black-box eligibility guesses</span></div>
          <div><b>Private Vault</b><span>Documents restricted to your account</span></div>
          <div><b>Source Transparency</b><span>Official portal links & dates shown</span></div>
          <div><b>Honest Tracking</b><span>Student-reported vs officially verified</span></div>
        </section>

        <section className="section intro-section">
          <div className="section-heading">
            <span className="eyebrow">HOW SCHOLARONE HELPS</span>
            <h2>Everything you need,<br /><em>all in one journey.</em></h2>
            <p>Scholarship applications can feel scattered. ScholarOne breaks discovery, eligibility, document readiness, and tracking into calm, actionable steps.</p>
          </div>
          <div className="feature-grid">
            <Feature icon={Search} number="01" title="Discover opportunities" text="Search and filter scholarships by category, state, education level, and deadline." />
            <Feature icon={Target} number="02" title="Understand eligibility" text="See matched, unmatched, missing, and verification-required rules clearly." />
            <Feature icon={FileCheck2} number="03" title="Prepare with one vault" text="Upload supporting documents once and reuse them across multiple readiness checklists." />
            <Feature icon={CalendarDays} number="04" title="Track every milestone" text="Monitor deadlines, add personal reminders, export .ics calendars, and log portal progress." />
          </div>
        </section>

        <section className="stats-band">
          <div><strong>01</strong><span>Reusable student profile</span></div>
          <div><strong>04</strong><span>Clear eligibility states</span></div>
          <div><strong>10</strong><span>Transparent tracking statuses</span></div>
          <div><strong>0%</strong><span>Fake portal submissions</span></div>
        </section>

        <section className="section scholarships-section">
          <div className="section-top">
            <div>
              <span className="eyebrow">LIVE CATALOG PREVIEW</span>
              <h2>Start with a possibility.</h2>
              <p>Browse real records from ScholarOne&apos;s scholarship database.</p>
            </div>
            <Link className="text-link" to="/scholarships">Explore all scholarships <ArrowUpRight size={17} /></Link>
          </div>
          {preview.length > 0 ? (
            <div className="scholarship-grid">
              {preview.map((s, i) => <ScholarshipCard key={s.id} item={s} index={i} />)}
            </div>
          ) : (
            <EmptyState title="Catalog loading" text="Start the backend server to view live scholarship listings." actionLabel="Explore catalog" actionTo="/scholarships" />
          )}
        </section>

        <section className="section trust-section">
          <div className="section-top">
            <div>
              <span className="eyebrow">TRUST & TRANSPARENCY</span>
              <h2>Honest about what we do — and don&apos;t do.</h2>
            </div>
          </div>
          <div className="comparison-grid">
            <div className="panel">
              <h3 className="text-ok"><Check size={18} /> What ScholarOne does</h3>
              <ul className="check-list">
                <li>Stores one reusable profile for multiple scholarships.</li>
                <li>Runs deterministic rule-based eligibility checks.</li>
                <li>Keeps your supporting documents private and organized.</li>
                <li>Shows verified source dates and links to official portals.</li>
                <li>Tracks your preparation checklist and application history.</li>
              </ul>
            </div>
            <div className="panel">
              <h3 className="text-muted"><X size={18} /> What ScholarOne never does</h3>
              <ul className="check-list muted-list">
                <li>Never submits applications on your behalf without official authorization.</li>
                <li>Never claims approval, rejection, or portal verification without a real source.</li>
                <li>Never treats unknown/missing profile fields as ineligible.</li>
                <li>Never uses AI alone to make final eligibility decisions.</li>
                <li>Never exposes private student documents publicly.</li>
              </ul>
            </div>
          </div>
        </section>

        <section className="section faq-section">
          <div className="section-heading">
            <span className="eyebrow">FREQUENTLY ASKED QUESTIONS</span>
            <h2>Clear answers before you begin.</h2>
          </div>
          <div className="faq-list">
            {faqs.map(([q, a], idx) => (
              <div className={`faq-item ${openFaq === idx ? 'open' : ''}`} key={q}>
                <button onClick={() => setOpenFaq(openFaq === idx ? -1 : idx)}>
                  <span>{q}</span>
                  <ChevronDown size={18} />
                </button>
                {openFaq === idx && <p>{a}</p>}
              </div>
            ))}
          </div>
        </section>

        <section className="section final-cta">
          <span className="eyebrow">READY TO BEGIN?</span>
          <h2>Make room for<br /><em>what&apos;s possible.</em></h2>
          <p>Create your reusable profile and check your scholarship readiness today.</p>
          <div className="hero-actions" style={{ justifyContent: 'center' }}>
            <Link className="btn btn-light" to="/register">Create your free account <ArrowRight size={17} /></Link>
            <Link className="btn btn-ghost-dark" to="/how-it-works">See how it works</Link>
          </div>
        </section>
      </main>
      <Footer />
    </>
  )
}

export function AboutPage() {
  return (
    <>
      <Header />
      <main className="public-page">
        <span className="eyebrow">ABOUT SCHOLARONE</span>
        <h1>A clearer way to find and prepare for scholarships.</h1>
        <p>
          Students often miss financial aid not because they are ineligible, but because scheme guidelines are scattered across portals,
          documents expire silently, and eligibility rules are written in hard-to-read legal PDFs.
        </p>
        <div className="public-tiles">
          <Feature icon={Compass} number="01" arrow={false} title="The Problem" text="Fragmented portals, unclear criteria, and repetitive form entry make students abandon valid scholarships." />
          <Feature icon={ShieldCheck} number="02" arrow={false} title="How We Help" text="One student profile feeds rule-based eligibility checks, document vaults, readiness checklists, and deadline tracking." />
          <Feature icon={CalendarCheck} number="03" arrow={false} title="Built for Trust" text="Clear distinction between verified sources, student-reported updates, and sandbox integration demos." />
        </div>
        <div className="comparison-grid" style={{ marginBottom: 32 }}>
          <div className="panel">
            <h3>What the platform does</h3>
            <p className="muted">Helps you discover scholarships, evaluate structured criteria against your saved profile, manage documents privately, complete readiness steps, and track deadlines and reference numbers.</p>
          </div>
          <div className="panel">
            <h3>What the platform does not do</h3>
            <p className="muted">Does not replace official government portals, guarantee awards, submit applications without authorized portal APIs, or fabricate verification statuses.</p>
          </div>
        </div>
        <Link className="btn btn-primary" to="/register">Start your journey <ArrowRight size={17} /></Link>
      </main>
      <Footer />
    </>
  )
}

export function HowItWorksPage() {
  const steps = [
    ['Create your reusable profile', 'Enter personal, academic, and financial eligibility details once. Save drafts at any step and edit whenever needed.'],
    ['Discover scholarships', 'Search and filter opportunities by category, state, education level, and upcoming deadlines.'],
    ['Run rule-based eligibility checks', 'See exactly which criteria matched, which did not match, what information is missing, and what needs verification.'],
    ['Organize your Document Vault', 'Upload required PDFs or images securely, track expiry dates, and reuse them across multiple scholarships.'],
    ['Prepare & continue to the official portal', 'Finish scholarship-specific fields and checklist items, open the real official portal URL, and track your application.'],
  ]
  return (
    <>
      <Header />
      <main className="public-page">
        <span className="eyebrow">A CLEAR FIVE-STEP JOURNEY</span>
        <h1>From searching to<br /><em>feeling prepared.</em></h1>
        <div className="steps-list">
          {steps.map(([title, desc], i) => (
            <div className="step-row" key={title}>
              <span>{String(i + 1).padStart(2, '0')}</span>
              <div><h3>{title}</h3><p>{desc}</p></div>
              <ChevronRight />
            </div>
          ))}
        </div>
        <Link className="btn btn-primary" to="/register">Create your profile <ArrowRight size={17} /></Link>
      </main>
      <Footer />
    </>
  )
}

export function PublicScholarshipsPage() {
  const { user } = useAuth()
  const { notify } = useToast()
  const nav = useNavigate()
  const [data, setData] = useState({ items: [], total: 0, facets: { categories: [], states: [], education_levels: [] } })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [q, setQ] = useState('')
  const [category, setCategory] = useState('All')
  const [state, setState] = useState('All')
  const [level, setLevel] = useState('All')
  const [deadline, setDeadline] = useState('')
  const [sort, setSort] = useState('deadline')

  const load = async () => {
    setLoading(true)
    setError('')
    try {
      const params = new URLSearchParams()
      if (q.trim()) params.set('q', q.trim())
      if (category !== 'All') params.set('category', category)
      if (state !== 'All') params.set('state', state)
      if (level !== 'All') params.set('education_level', level)
      if (deadline) params.set('deadline_before', deadline)
      params.set('sort', sort)
      const res = await apiRequest(`/api/scholarships?${params.toString()}`)
      setData(res)
    } catch (e) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    const t = setTimeout(load, 200)
    return () => clearTimeout(t)
  }, [q, category, state, level, deadline, sort, user])

  const handleSave = async (item) => {
    if (!user) {
      notify('Please log in or register to save scholarships.', 'info')
      nav('/login')
      return
    }
    try {
      if (item.is_saved) {
        await apiRequest(`/api/scholarships/${item.id}/save`, { method: 'DELETE' })
        notify('Removed from saved scholarships.')
      } else {
        await apiRequest(`/api/scholarships/${item.id}/save`, { method: 'POST' })
        notify('Scholarship saved to your list.')
      }
      load()
    } catch (e) {
      notify(e.message, 'error')
    }
  }

  return (
    <>
      <Header />
      <main className="public-page wide-page">
        <span className="eyebrow">PUBLIC SCHOLARSHIP EXPLORER</span>
        <h1>Explore opportunities.</h1>
        <p>Search published scholarships, inspect eligibility criteria and official sources, and sign in to bookmark or check personalized eligibility.</p>

        <div className="filter-bar panel">
          <div className="searchbar">
            <Search size={17} />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by name, provider, or keyword..." />
          </div>
          <select value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Filter by category">
            <option value="All">All categories</option>
            {(data.facets?.categories || []).map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
          <select value={state} onChange={(e) => setState(e.target.value)} aria-label="Filter by state">
            <option value="All">All states</option>
            {(data.facets?.states || []).map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
          <select value={level} onChange={(e) => setLevel(e.target.value)} aria-label="Filter by education level">
            <option value="All">All levels</option>
            {(data.facets?.education_levels || []).map((l) => <option key={l} value={l}>{l}</option>)}
          </select>
          <input type="date" value={deadline} onChange={(e) => setDeadline(e.target.value)} aria-label="Deadline on or before" title="Deadline on or before" />
          <select value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort scholarships">
            <option value="deadline">Soonest deadline</option>
            <option value="amount">Highest award</option>
            <option value="relevance">Relevance</option>
          </select>
        </div>

        {loading ? (
          <LoadingState message="Loading scholarships..." />
        ) : error ? (
          <ErrorState message={error} onRetry={load} />
        ) : data.items.length === 0 ? (
          <EmptyState
            title="No scholarships match your filters"
            text="Try clearing one of your search filters to see more opportunities."
            actionLabel="Reset filters"
            onAction={() => { setQ(''); setCategory('All'); setState('All'); setLevel('All'); setDeadline('') }}
          />
        ) : (
          <>
            <p className="results-count">Showing {data.items.length} of {data.total} scholarship(s)</p>
            <div className="scholarship-grid">
              {data.items.map((s, i) => (
                <ScholarshipCard key={s.id} item={s} index={i} onToggleSave={handleSave} showEligibility={Boolean(user)} />
              ))}
            </div>
          </>
        )}
      </main>
      <Footer />
    </>
  )
}

export function PublicScholarshipDetailPage() {
  const { id } = useParams()
  const { user } = useAuth()
  const { notify } = useToast()
  const nav = useNavigate()
  const [item, setItem] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = async () => {
    setLoading(true)
    setError('')
    try {
      setItem(await apiRequest(`/api/scholarships/${id}`))
    } catch (e) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { load() }, [id])

  const handleSave = async () => {
    if (!user) {
      notify('Log in to save this scholarship.', 'info')
      nav('/login')
      return
    }
    try {
      if (item.is_saved) {
        await apiRequest(`/api/scholarships/${item.id}/save`, { method: 'DELETE' })
        notify('Removed from saved scholarships.')
      } else {
        await apiRequest(`/api/scholarships/${item.id}/save`, { method: 'POST' })
        notify('Saved to your list.')
      }
      load()
    } catch (e) {
      notify(e.message, 'error')
    }
  }

  return (
    <>
      <Header />
      <main className="public-page wide-page">
        <Link className="text-link" to="/scholarships" style={{ marginBottom: 18 }}>← Back to explorer</Link>
        {loading ? <LoadingState /> : error ? <ErrorState message={error} onRetry={load} /> : item && (
          <div className="detail-layout">
            <section className="panel">
              <div className="card-badges">
                <VerificationBadge status={item.verification_status} lastVerified={item.last_verified_at} />
                <span className="pill-subtle">{item.category}</span>
                <span className="pill-subtle">{item.state}</span>
              </div>
              <h2>{item.name}</h2>
              <p className="muted">{item.provider} · {item.education_level}</p>
              <div className="detail-stats">
                <div><small>Award / Benefits</small><b>{item.award_amount_display}</b></div>
                <div><small>Application window</small><b>{formatDate(item.application_start_date)} – {formatDate(item.application_end_date)}</b></div>
                <div><small>Source verified</small><b>{formatDate(item.last_verified_at)}</b></div>
              </div>
              <h3>About this scholarship</h3>
              <p>{item.description}</p>
              {item.benefits && <><h3>Benefits</h3><p>{item.benefits}</p></>}
              <h3>Structured Eligibility Criteria</h3>
              {(item.eligibility_rules || []).map((r) => (
                <div className="criteria-row" key={r.id}>
                  <span className="criteria-pending"><Target size={15} /></span>
                  <div>
                    <b>{r.label}</b>
                    <small>{r.is_mandatory ? 'Mandatory rule' : 'Preference / informational'}{r.verification_required ? ' · Document verification required' : ''}</small>
                  </div>
                </div>
              ))}
              <h3>Required Documents</h3>
              {(item.required_documents || []).map((d) => (
                <div className="criteria-row" key={d.id}>
                  <span className="criteria-ok"><FileCheck2 size={15} /></span>
                  <div>
                    <b>{d.label}</b>
                    <small>{d.is_mandatory ? 'Mandatory' : 'If applicable'} · {d.accepted_formats} (max {d.max_size_mb} MB)</small>
                  </div>
                </div>
              ))}
              {item.application_instructions && (
                <><h3>Application Instructions</h3><p>{item.application_instructions}</p></>
              )}
            </section>
            <aside className="panel detail-aside">
              <h3>Ready to check fit?</h3>
              <p>Sign in with your student profile to run a rule-based eligibility check and prepare your application.</p>
              <Link className="btn btn-primary btn-full" to={user ? `/student/scholarships/${item.id}` : '/register'}>
                {user ? 'Open in student workspace' : 'Register to apply'} <ArrowRight size={16} />
              </Link>
              <button className="btn btn-outline btn-full" onClick={handleSave}>
                <Bookmark size={16} fill={item.is_saved ? 'currentColor' : 'none'} />
                {item.is_saved ? 'Saved' : 'Save scholarship'}
              </button>
              <a className="btn btn-outline btn-full" href={item.official_url} target="_blank" rel="noreferrer">
                Official portal <ExternalLink size={15} />
              </a>
              <p className="tiny-note">Source: {item.source_name}. Always verify latest deadlines and rules directly on the official portal.</p>
            </aside>
          </div>
        )}
      </main>
      <Footer />
    </>
  )
}

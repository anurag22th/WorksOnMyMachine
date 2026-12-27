import React, { useEffect, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import {
  ArrowRight, Bookmark, Check, CircleAlert, ExternalLink, FileCheck2,
  Search, ShieldCheck, X,
} from 'lucide-react'
import { WorkspaceShell } from '../components/Layout'
import { InstituteDeadlineNotice,
  EligibilityBadge, EmptyState, ErrorState, LoadingState, ScholarshipCard,
  VerificationBadge, formatDate,
} from '../components/UI'
import { apiRequest } from '../api/client'
import { useToast } from '../context/ToastContext'
import { t } from '../i18n'

export function DiscoverScholarshipsPage() {
  const { notify } = useToast()
  const [searchParams] = useSearchParams()
  const [data, setData] = useState({ items: [], total: 0, facets: { categories: [], states: [], education_levels: [] } })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [q, setQ] = useState('')
  const [category, setCategory] = useState('All')
  const [state, setState] = useState('All')
  const [level, setLevel] = useState('All')
  const [sort, setSort] = useState('relevance')
  const [savedOnly, setSavedOnly] = useState(searchParams.get('tab') === 'saved')

  const load = async () => {
    setLoading(true)
    setError('')
    try {
      const p = new URLSearchParams()
      if (q.trim()) p.set('q', q.trim())
      if (category !== 'All') p.set('category', category)
      if (state !== 'All') p.set('state', state)
      if (level !== 'All') p.set('education_level', level)
      if (savedOnly) p.set('saved_only', 'true')
      p.set('sort', sort)
      setData(await apiRequest(`/api/scholarships?${p.toString()}`))
    } catch (e) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    const t = setTimeout(load, 180)
    return () => clearTimeout(t)
  }, [q, category, state, level, sort, savedOnly])

  const toggleSave = async (item) => {
    try {
      if (item.is_saved) {
        await apiRequest(`/api/scholarships/${item.id}/save`, { method: 'DELETE' })
        notify(t('Removed from saved scholarships.'))
      } else {
        await apiRequest(`/api/scholarships/${item.id}/save`, { method: 'POST' })
        notify(t('Scholarship saved!'))
      }
      load()
    } catch (e) {
      notify(e.message, 'error')
    }
  }

  return (
    <WorkspaceShell
      type="student"
      eyebrow={t('DISCOVERY')}
      title={t('Discover Scholarships')}
      subtitle={t('Search, filter, bookmark, and sort scholarships by relevance, deadline, or rule-based eligibility match.')}
    >
      <div className="filter-bar panel">
        <div className="searchbar">
          <Search size={17} />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('Search scholarships or providers...')} />
        </div>
        <select value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value="All">{t('All categories')}</option>
          {(data.facets?.categories || []).map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        <select value={state} onChange={(e) => setState(e.target.value)}>
          <option value="All">{t('All states')}</option>
          {(data.facets?.states || []).map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        <select value={level} onChange={(e) => setLevel(e.target.value)}>
          <option value="All">{t('All levels')}</option>
          {(data.facets?.education_levels || []).map((l) => <option key={l} value={l}>{l}</option>)}
        </select>
        <select value={sort} onChange={(e) => setSort(e.target.value)}>
          <option value="relevance">{t('Sort: Relevance')}</option>
          <option value="eligibility">{t('Sort: Eligibility match')}</option>
          <option value="deadline">{t('Sort: Soonest deadline')}</option>
          <option value="amount">{t('Sort: Highest award')}</option>
        </select>
        <button className={`pill-toggle ${savedOnly ? 'selected' : ''}`} onClick={() => setSavedOnly(!savedOnly)}>
          <Bookmark size={14} fill={savedOnly ? 'currentColor' : 'none'} />{t(' Saved only')}
        </button>
      </div>

      {loading ? <LoadingState /> : error ? <ErrorState message={error} onRetry={load} /> : data.items.length === 0 ? (
        <EmptyState
          title={savedOnly ? t('No saved scholarships yet') : t('No scholarships found')}
          text={savedOnly ? t('Click the bookmark icon on any scholarship to save it for quick access.') : t('Try clearing your search filters.')}
          actionLabel={t('Show all scholarships')}
          onAction={() => { setQ(''); setCategory('All'); setState('All'); setLevel('All'); setSavedOnly(false) }}
        />
      ) : (
        <div className="scholarship-grid workspace-scholarships">
          {data.items.map((s, i) => (
            <ScholarshipCard
              key={s.id}
              item={s}
              index={i}
              detailTo={`/student/scholarships/${s.id}`}
              onToggleSave={toggleSave}
              showEligibility
            />
          ))}
        </div>
      )}
    </WorkspaceShell>
  )
}

export function StudentScholarshipDetailPage() {
  const { id } = useParams()
  const { notify } = useToast()
  const nav = useNavigate()
  const [item, setItem] = useState(null)
  const [elig, setElig] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = async () => {
    setLoading(true)
    setError('')
    try {
      const targetId = id || 1
      const [schData, eligData] = await Promise.all([
        apiRequest(`/api/scholarships/${targetId}`),
        apiRequest(`/api/eligibility/${targetId}`),
      ])
      setItem(schData)
      setElig(eligData)
    } catch (e) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { load() }, [id])

  const handleSave = async () => {
    try {
      if (item.is_saved) {
        await apiRequest(`/api/scholarships/${item.id}/save`, { method: 'DELETE' })
        notify(t('Removed from saved list.'))
      } else {
        await apiRequest(`/api/scholarships/${item.id}/save`, { method: 'POST' })
        notify(t('Scholarship saved to your list.'))
      }
      load()
    } catch (e) {
      notify(e.message, 'error')
    }
  }

  const handlePrepare = async () => {
    try {
      await apiRequest('/api/applications', { method: 'POST', body: { scholarship_id: item.id } })
      nav(`/student/readiness/${item.id}`)
    } catch (e) {
      notify(e.message, 'error')
    }
  }

  return (
    <WorkspaceShell
      type="student"
      eyebrow={t('SCHOLARSHIP DETAILS')}
      title={item?.name || t('Scholarship Details')}
      subtitle={item ? `${item.provider} · ${item.category} · ${item.state}` : t('Loading details...')}
    >
      {loading ? <LoadingState /> : error ? <ErrorState message={error} onRetry={load} /> : item && (
        <div className="detail-layout">
          <section className="panel">
            <div className="card-badges">
              <VerificationBadge status={item.verification_status} lastVerified={item.last_verified_at} />
              {elig && <EligibilityBadge status={elig.status} score={elig.match_score} />}
            </div>
            <InstituteDeadlineNotice deadline={item.institute_deadline} />
            <div className="detail-stats">
              <div><small>{t('Award amount')}</small><b>{item.award_amount_display}</b></div>
              <div><small>{t('Deadline')}</small><b>{formatDate(item.application_end_date)}</b></div>
              <div><small>{t('Source verified')}</small><b>{formatDate(item.last_verified_at)}</b></div>
            </div>
            <h3>{t('About this scholarship')}</h3>
            <p>{item.description}</p>
            {item.benefits && <><h3>{t('Benefits')}</h3><p>{item.benefits}</p></>}
            {elig && (
              <>
                <h3>{t('Eligibility breakdown (Rule-based)')}</h3>
                <p className="muted">{elig.summary}</p>
                {elig.matched.map((r) => (
                  <div className="criteria-row" key={`m-${r.rule_id}`}>
                    <span className="criteria-ok"><Check size={15} /></span>
                    <div><b>{r.label}</b><small>{t('Matched · Your profile: ')}{r.actual}</small></div>
                  </div>
                ))}
                {elig.missing.map((r) => (
                  <div className="criteria-row" key={`mi-${r.rule_id}`}>
                    <span className="criteria-pending"><CircleAlert size={15} /></span>
                    <div><b>{r.label}</b><small>{t('Missing info (')}{r.field_label}{t(') — not treated as ineligible')}</small></div>
                  </div>
                ))}
                {elig.not_matched.map((r) => (
                  <div className="criteria-row" key={`nm-${r.rule_id}`}>
                    <span className="criteria-no"><X size={15} /></span>
                    <div><b>{r.label}</b><small>{t('Expected: ')}{r.expected}{t(' · Your profile: ')}{r.actual}</small></div>
                  </div>
                ))}
              </>
            )}
            <h3>{t('Required Documents')}</h3>
            {(item.required_documents || []).map((d) => (
              <div className="criteria-row" key={d.id}>
                <span className="criteria-ok"><FileCheck2 size={15} /></span>
                <div><b>{d.label}</b><small>{d.is_mandatory ? t('Mandatory') : t('Optional / if applicable')} · {d.accepted_formats}{t(' · max ')}{d.max_size_mb}{t(' MB')}</small></div>
              </div>
            ))}
            {item.application_instructions && (
              <><h3>{t('Official Application Instructions')}</h3><p>{item.application_instructions}</p></>
            )}
          </section>

          <aside className="panel detail-aside">
            <h3>{t('Next steps')}</h3>
            <p>{t('Prepare your documents and scholarship-specific fields before opening the official portal.')}</p>
            <button className="btn btn-primary btn-full" onClick={handlePrepare}>
              {t('Prepare Application ')}<ArrowRight size={16} />
            </button>
            <button className="btn btn-outline btn-full" onClick={handleSave}>
              <Bookmark size={16} fill={item.is_saved ? 'currentColor' : 'none'} />
              {item.is_saved ? t('Saved') : t('Save scholarship')}
            </button>
            <a className="btn btn-outline btn-full" href={item.official_url} target="_blank" rel="noreferrer">
              {t('Official portal ')}<ExternalLink size={15} />
            </a>
            <Link className="btn btn-outline btn-full" to="/student/assistant">
              {t('Ask AI Assistant')}
            </Link>
            <p className="tiny-note">{t('Source: ')}{item.source_name}{t('. Opening the official portal does NOT automatically submit your application.')}</p>
          </aside>
        </div>
      )}
    </WorkspaceShell>
  )
}

export function EligibilityAssessmentPage() {
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [filter, setFilter] = useState('All')

  const load = async () => {
    setLoading(true)
    setError('')
    try {
      const res = await apiRequest('/api/eligibility/assessments')
      setItems(res.items || [])
    } catch (e) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { load() }, [])

  const shown = filter === 'All' ? items : items.filter((i) => i.status === filter)

  return (
    <WorkspaceShell
      type="student"
      eyebrow={t('RULE-BASED ENGINE')}
      title={t('Eligibility Assessment')}
      subtitle={t('Transparent comparison between your saved profile and every published scholarship’s structured rules. Missing info is never treated as ineligible.')}
      actions={<Link className="btn btn-outline btn-small" to="/student/profile-setup">{t('Update profile')}</Link>}
    >
      <div className="filter-pills" style={{ marginBottom: 18 }}>
        {['All', 'Eligible', 'Possibly Eligible', 'Insufficient Information', 'Not Eligible'].map((f) => (
          <button key={f} className={filter === f ? 'selected' : ''} onClick={() => setFilter(f)}>
            {f} ({f === 'All' ? items.length : items.filter((i) => i.status === f).length})
          </button>
        ))}
      </div>

      {loading ? <LoadingState /> : error ? <ErrorState message={error} onRetry={load} /> : shown.length === 0 ? (
        <EmptyState icon={ShieldCheck} title={t('No scholarships in this category')} text={t('Choose another filter or update your student profile.')} />
      ) : (
        <div className="stack-list">
          {shown.map((ev) => (
            <div className="panel" key={ev.scholarship_id}>
              <div className="panel-heading">
                <div>
                  <div className="card-badges" style={{ marginBottom: 6 }}>
                    <EligibilityBadge status={ev.status} score={ev.match_score} />
                    <span className="pill-subtle">{ev.category}</span>
                  </div>
                  <h3>{ev.scholarship_name}</h3>
                  <p>{ev.summary}</p>
                </div>
                <div className="btn-row">
                  <Link className="btn btn-outline btn-small" to={`/student/scholarships/${ev.scholarship_id}`}>{t('Details')}</Link>
                  <Link className="btn btn-primary btn-small" to={`/student/readiness/${ev.scholarship_id}`}>{t('Prepare ')}<ArrowRight size={14} /></Link>
                </div>
              </div>
              <div className="elig-columns">
                <div>
                  <h4>{t('Matched (')}{ev.matched.length})</h4>
                  {ev.matched.length === 0 ? <small className="muted">{t('None yet')}</small> : ev.matched.map((r) => (
                    <div className="mini-crit ok" key={`m-${r.rule_id}`}><Check size={13} /> {r.label}</div>
                  ))}
                </div>
                <div>
                  <h4>{t('Missing Info (')}{ev.missing.length})</h4>
                  {ev.missing.length === 0 ? <small className="muted">{t('None')}</small> : ev.missing.map((r) => (
                    <div className="mini-crit warn" key={`mi-${r.rule_id}`}><CircleAlert size={13} /> {r.field_label}{t(' needed')}</div>
                  ))}
                </div>
                <div>
                  <h4>{t('Not Matched (')}{ev.not_matched.length})</h4>
                  {ev.not_matched.length === 0 ? <small className="muted">{t('None')}</small> : ev.not_matched.map((r) => (
                    <div className="mini-crit bad" key={`nm-${r.rule_id}`}><X size={13} /> {r.label}</div>
                  ))}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </WorkspaceShell>
  )
}

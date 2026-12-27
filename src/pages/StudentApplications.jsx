import React, { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  ArrowRight, Check, CircleAlert, ExternalLink, FileCheck2, Save, ShieldCheck,
  Trash2, Upload,
} from 'lucide-react'
import { WorkspaceShell } from '../components/Layout'
import { InstituteDeadlineNotice,
  ConfirmModal, EligibilityBadge, EmptyState, ErrorState, LoadingState,
  StatusPill, formatDate,
} from '../components/UI'
import { apiRequest } from '../api/client'
import { useToast } from '../context/ToastContext'
import { getLocale, t } from '../i18n'

const REVIEW_LABELS = {
  approved: 'Approved by institute',
  changes_requested: 'Institute requested changes',
  rejected: 'Rejected by institute',
}

export function ApplicationReadinessPage() {
  const { scholarshipId } = useParams()
  const { notify } = useToast()
  const nav = useNavigate()
  const [data, setData] = useState(null)
  const [specificFields, setSpecificFields] = useState({})
  const [checklist, setChecklist] = useState({})
  const [notes, setNotes] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const load = async () => {
    setLoading(true)
    setError('')
    try {
      const targetId = scholarshipId || 1
      const res = await apiRequest(`/api/applications/readiness/${targetId}`)
      setData(res)
      setSpecificFields(res.specific_fields_values || {})
      const ch = {}
      ;(res.checklist || []).forEach((c) => { ch[c.key] = c.done })
      setChecklist(ch)
      setNotes(res.application?.student_notes || '')
    } catch (e) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { load() }, [scholarshipId])

  const saveDraft = async () => {
    if (!data) return
    setSaving(true)
    try {
      let appId = data.application?.id
      if (!appId) {
        const created = await apiRequest('/api/applications', {
          method: 'POST',
          body: {
            scholarship_id: data.scholarship.id,
            specific_fields: specificFields,
            checklist,
            student_notes: notes,
          },
        })
        appId = created.id
      } else {
        await apiRequest(`/api/applications/${appId}`, {
          method: 'PUT',
          body: { specific_fields: specificFields, checklist, student_notes: notes },
        })
      }
      notify(t('Application preparation draft saved.'))
      await load()
    } catch (e) {
      notify(e.message, 'error')
    } finally {
      setSaving(false)
    }
  }

  const handleContinuePortal = async () => {
    if (!data?.can_continue_to_portal) {
      notify(t('Complete all required readiness items before continuing to the official portal.'), 'error')
      return
    }
    try {
      let appId = data.application?.id
      if (!appId) {
        const created = await apiRequest('/api/applications', {
          method: 'POST',
          body: { scholarship_id: data.scholarship.id, specific_fields: specificFields, checklist, student_notes: notes },
        })
        appId = created.id
      }
      const res = await apiRequest(`/api/applications/${appId}/continue-to-portal`, { method: 'POST' })
      window.open(res.official_url, '_blank', 'noopener,noreferrer')
      notify(t('Opened official portal. Remember: submission is NOT marked automatically.'))
      nav(`/student/applications/${appId}`)
    } catch (e) {
      notify(e.message, 'error')
    }
  }

  return (
    <WorkspaceShell
      type="student"
      eyebrow={t('APPLICATION READINESS WORKSPACE')}
      title={data?.scholarship?.name || t('Application Readiness')}
      subtitle={t('Review your eligibility, reuse uploaded documents, complete scholarship-specific fields, and verify readiness before opening the official portal.')}
    >
      {loading ? <LoadingState /> : error ? <ErrorState message={error} onRetry={load} /> : data && (
        <div className="stack-list">
          <InstituteDeadlineNotice deadline={data.scholarship.institute_deadline} />
          <div className="panel">
            <div className="panel-heading">
              <div>
                <h3>{t('1. Eligibility Result')}</h3>
                <p>{data.eligibility.summary}</p>
              </div>
              <EligibilityBadge status={data.eligibility.status} score={data.eligibility.match_score} />
            </div>
            <div className="inline-alert alert-info">
              <ShieldCheck size={16} />{t(' Profile completion: ')}<b>{data.profile_summary.completion_percent}%</b>{t('. Reusable profile fields are already attached — ')}<Link className="text-link" to="/student/profile-setup">{t('edit profile')}</Link>{t(' if anything changed.')}
            </div>
          </div>

          <div className="dashboard-grid lower-grid">
            <section className="panel">
              <h3>{t('2. Available Documents (')}{data.available_documents.length})</h3>
              {data.available_documents.map((d) => (
                <div className="criteria-row" key={d.document_type}>
                  <span className="criteria-ok"><Check size={15} /></span>
                  <div>
                    <b>{d.label}</b>
                    <small>{d.matched_uploads.length ? `Ready: ${d.matched_uploads[0].title}` : t('Optional (not uploaded)')}</small>
                  </div>
                </div>
              ))}
            </section>
            <section className="panel">
              <div className="panel-heading">
                <h3>{t('3. Missing Mandatory Documents (')}{data.missing_documents.length})</h3>
                <Link className="btn btn-outline btn-small" to={`/student/upload?scholarship=${data.scholarship.id}`}><Upload size={14} />{t(' Upload')}</Link>
              </div>
              {data.missing_documents.length === 0 ? (
                <div className="inline-ok"><Check size={16} />{t(' All mandatory documents are available in your vault!')}</div>
              ) : data.missing_documents.map((d) => (
                <div className="criteria-row" key={d.document_type}>
                  <span className="criteria-no"><CircleAlert size={15} /></span>
                  <div><b>{d.label}</b><small>{d.accepted_formats}{t(' · max ')}{d.max_size_mb}{t(' MB')}</small></div>
                </div>
              ))}
            </section>
          </div>

          <div className="panel">
            <h3>{t('4. Scholarship-Specific Information')}</h3>
            {(data.specific_fields_schema || []).length === 0 ? (
              <p className="muted">{t('No extra fields required for this scheme beyond your reusable profile.')}</p>
            ) : (
              <div className="form-grid" style={{ marginTop: 12 }}>
                {data.specific_fields_schema.map((f) => (
                  <label key={f.key}>
                    {f.label} {f.required && <span className="req">*</span>}
                    {f.type === 'select' ? (
                      <select
                        value={specificFields[f.key] || ''}
                        onChange={(e) => setSpecificFields((prev) => ({ ...prev, [f.key]: e.target.value }))}
                      >
                        <option value="">{t('Select...')}</option>
                        {(f.options || []).map((o) => <option key={o} value={o}>{o}</option>)}
                      </select>
                    ) : (
                      <input
                        value={specificFields[f.key] || ''}
                        onChange={(e) => setSpecificFields((prev) => ({ ...prev, [f.key]: e.target.value }))}
                        placeholder={f.label}
                      />
                    )}
                  </label>
                ))}
              </div>
            )}
            <label style={{ display: 'grid', gap: 6, marginTop: 14, fontSize: 12, fontWeight: 700 }}>
              {t('Personal preparation notes')}
              <textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder={t('Notes about certificates, institute verification, or reminders')} />
            </label>
          </div>

          <div className="panel">
            <h3>{t('5. Final Readiness Checklist')}</h3>
            <p className="muted">{t('Instructions: ')}{data.scholarship.application_instructions}</p>
            <div className="checklist-box">
              {data.checklist.map((item) => (
                <label className="check-item" key={item.key}>
                  <input
                    type="checkbox"
                    checked={Boolean(checklist[item.key])}
                    onChange={(e) => setChecklist((prev) => ({ ...prev, [item.key]: e.target.checked }))}
                  />
                  <span>{item.label}</span>
                </label>
              ))}
            </div>

            {data.blockers.length > 0 && (
              <div className="inline-alert alert-warn">
                <b>{t('Before continuing to the official portal:')}</b>
                <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>
                  {data.blockers.map((b) => <li key={b}>{b}</li>)}
                </ul>
              </div>
            )}

            <div className="wizard-actions">
              <button className="btn btn-outline btn-small" disabled={saving} onClick={saveDraft}>
                <Save size={15} /> {saving ? t('Saving...') : t('Save application draft')}
              </button>
              <button
                className="btn btn-primary"
                disabled={!data.can_continue_to_portal}
                onClick={handleContinuePortal}
                title={data.can_continue_to_portal ? t('Opens the official scholarship portal in a new tab') : t('Save your completed checklist & fields first')}
              >
                {t('Continue to Official Portal ')}<ExternalLink size={16} />
              </button>
            </div>
            <p className="tiny-note">
              {t('Honest portal notice: Clicking “Continue to Official Portal” opens ')}<b>{data.scholarship.official_url}</b>{t(' in a new tab. It does ')}<b>{t('not')}</b>{t(' submit your application. Record your submission manually in My Applications after applying.')}
            </p>
          </div>
        </div>
      )}
    </WorkspaceShell>
  )
}

export function MyApplicationsPage() {
  const { notify } = useToast()
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [deleteTarget, setDeleteTarget] = useState(null)

  const load = async () => {
    setLoading(true)
    setError('')
    try {
      const res = await apiRequest('/api/applications')
      setItems(res.items || [])
    } catch (e) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { load() }, [])

  const handleDelete = async () => {
    try {
      await apiRequest(`/api/applications/${deleteTarget.id}`, { method: 'DELETE' })
      notify(t('Application draft removed.'))
      setDeleteTarget(null)
      load()
    } catch (e) {
      notify(e.message, 'error')
    }
  }

  return (
    <WorkspaceShell
      type="student"
      eyebrow={t('APPLICATION TRACKER')}
      title={t('My Applications')}
      subtitle={t('Track drafts, portal redirects, student-reported submissions, reference numbers, and status history.')}
    >
      {loading ? <LoadingState /> : error ? <ErrorState message={error} onRetry={load} /> : items.length === 0 ? (
        <div className="panel">
          <EmptyState
            icon={FileCheck2}
            title={t('No applications started yet')}
            text={t('Browse scholarships and click Prepare Application to begin your readiness workflow.')}
            actionLabel={t('Discover scholarships')}
            actionTo="/student/discover"
          />
        </div>
      ) : (
        <div className="panel">
          {items.map((app) => (
            <div className="application-row" key={app.id}>
              <div>
                <b>{app.scholarship_name}</b>
                <small>
                  {app.provider}{t(' · Deadline: ')}{formatDate(app.deadline)}
                  {app.institute_deadline && <> · <b>{t('Institute deadline: ')}{formatDate(app.institute_deadline.date)}</b></>}
                  {app.reference_number ? ` · Ref: ${app.reference_number}` : ''}
                </small>
                <small className="muted">
                  {t('Source: ')}{app.is_officially_verified ? t('Officially verified integration') : t('Student reported / local tracking')}
                </small>
              </div>
              <StatusPill status={app.status} />
              <div className="row-actions">
                <Link className="btn btn-outline btn-small" to={`/student/applications/${app.id}`}>{t('Open ')}<ArrowRight size={14} /></Link>
                <button className="icon-button danger-icon" onClick={() => setDeleteTarget(app)} title={t('Delete draft')}>
                  <Trash2 size={15} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title={t('Delete application record?')}
        message={t('Remove tracking record for "{name}"? This only removes it from ScholarOne.', { name: deleteTarget?.scholarship_name })}
        confirmLabel={t('Remove')}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </WorkspaceShell>
  )
}

export function ApplicationDetailsPage() {
  const { id } = useParams()
  const { notify } = useToast()
  const [app, setApp] = useState(null)
  const [docs, setDocs] = useState([])
  const [statuses, setStatuses] = useState([])
  const [form, setForm] = useState({ status: '', reference_number: '', student_notes: '', evidence_document_id: '' })
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const load = async () => {
    setLoading(true)
    setError('')
    try {
      const [appData, docsData, stData] = await Promise.all([
        apiRequest(`/api/applications/${id}`),
        apiRequest('/api/documents'),
        apiRequest('/api/applications/statuses'),
      ])
      setApp(appData)
      setDocs(docsData.items || [])
      setStatuses(stData.student_reportable_statuses || [])
      setForm({
        status: appData.status,
        reference_number: appData.reference_number || '',
        student_notes: appData.student_notes || '',
        evidence_document_id: appData.evidence_document_id || '',
      })
    } catch (e) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { load() }, [id])

  const handleSave = async (e) => {
    e.preventDefault()
    setSaving(true)
    try {
      await apiRequest(`/api/applications/${id}`, {
        method: 'PUT',
        body: {
          status: form.status,
          reference_number: form.reference_number || null,
          student_notes: form.student_notes || null,
          evidence_document_id: form.evidence_document_id ? Number(form.evidence_document_id) : null,
        },
      })
      notify(t('Application progress updated.'))
      load()
    } catch (err) {
      notify(err.message, 'error')
    } finally {
      setSaving(false)
    }
  }

  return (
    <WorkspaceShell
      type="student"
      eyebrow={t('APPLICATION DETAILS')}
      title={app?.scholarship_name || t('Application Details')}
      subtitle={app ? `${app.provider} · ${t('Updated {date}', { date: formatDate(app.updated_at) })}` : ''}
      actions={app && (
        <div className="btn-row">
          <Link className="btn btn-outline btn-small" to={`/student/readiness/${app.scholarship_id}`}>{t('Readiness checklist')}</Link>
          {app.official_tracking_url && (
            <a className="btn btn-primary btn-small" href={app.official_tracking_url} target="_blank" rel="noreferrer">
              {t('Official tracking link ')}<ExternalLink size={14} />
            </a>
          )}
        </div>
      )}
    >
      {loading ? <LoadingState /> : error ? <ErrorState message={error} onRetry={load} /> : app && (
        <div className="dashboard-grid lower-grid">
          {app.institute_deadline && <div className="span-all"><InstituteDeadlineNotice deadline={app.institute_deadline} /></div>}
          <form className="panel form-panel" onSubmit={handleSave}>
            <div className="panel-heading">
              <h3>{t('Update tracking status')}</h3>
              <StatusPill status={app.status} />
            </div>
            <div className="inline-alert alert-info">
              {app.is_officially_verified
                ? t('This application status was confirmed by an authorized official portal integration.')
                : t('Student-reported tracking: Only an authorized portal integration can set "Submitted — Officially Confirmed".')}
            </div>
            <label>
              {t('Status')}
              <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
                {statuses.map((s) => <option key={s} value={s}>{t(s)}</option>)}
              </select>
            </label>
            <label>
              {t('Official application / reference number')}
              <input value={form.reference_number} onChange={(e) => setForm({ ...form, reference_number: e.target.value })} placeholder={t('e.g. NSP2026XXXX')} />
            </label>
            <label>
              {t('Attach submission proof from Document Vault (optional)')}
              <select value={form.evidence_document_id} onChange={(e) => setForm({ ...form, evidence_document_id: e.target.value })}>
                <option value="">{t('None selected')}</option>
                {docs.map((d) => <option key={d.id} value={d.id}>{d.title} ({d.original_filename})</option>)}
              </select>
            </label>
            <label>
              {t('Notes / evidence summary')}
              <textarea rows={3} value={form.student_notes} onChange={(e) => setForm({ ...form, student_notes: e.target.value })} placeholder={t('Record when and how you submitted or any follow-up needed')} />
            </label>
            <button className="btn btn-primary btn-small" disabled={saving}>
              <Save size={15} /> {saving ? t('Saving...') : t('Save status update')}
            </button>
          </form>

          <section className="panel">
            {app.institute_reviews.length > 0 && (
              <>
                <h3>{t('Institute review')}</h3>
                {app.institute_reviews.map((r) => (
                  <p key={r.id}>
                    <StatusPill status={REVIEW_LABELS[r.decision]} /> {r.institution} · {formatDate(r.created_at)}
                    {r.comment && <><br />{r.comment}</>}
                    {r.changed_since_review && <><br /><small className="muted">{t('You have changed the application since this review.')}</small></>}
                  </p>
                ))}
              </>
            )}
            <h3>{t('Status History')}</h3>
            {(app.history || []).length === 0 ? (
              <p className="muted">{t('No history entries yet.')}</p>
            ) : (
              <div className="timeline">
                {app.history.map((h) => (
                  <div className="timeline-item" key={h.id}>
                    <span className="timeline-dot" />
                    <div>
                      <b>{h.to_status}</b>
                      <small>{t(h.source.replace(/_/g, ' '))} · {h.created_at ? new Date(h.created_at).toLocaleString(getLocale()) : ''}</small>
                      {h.note && <p>{h.note}</p>}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </WorkspaceShell>
  )
}

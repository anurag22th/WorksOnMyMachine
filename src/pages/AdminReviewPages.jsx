import React, { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Eye, FileCheck2 } from 'lucide-react'
import { WorkspaceShell } from '../components/Layout'
import { EmptyState, ErrorState, LoadingState, StatusPill, formatDate } from '../components/UI'
import { EducationList } from '../components/Education'
import { apiRequest, fetchProtectedBlobUrl } from '../api/client'
import { useToast } from '../context/ToastContext'

const DECISIONS = {
  approved: 'Approved',
  changes_requested: 'Changes requested',
  rejected: 'Rejected',
}

function DecisionPill({ review }) {
  if (!review) return <StatusPill status="Awaiting review" />
  if (review.changed_since_review) return <StatusPill status="Changed since review" />
  return <StatusPill status={DECISIONS[review.decision]} />
}

export function AdminReviewsPage() {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')

  const load = async () => {
    setError('')
    try {
      setData(await apiRequest('/api/admin/reviews'))
    } catch (e) {
      setError(e.message)
    }
  }

  useEffect(() => { load() }, [])

  return (
    <WorkspaceShell
      type="admin"
      eyebrow="INSTITUTE REVIEW"
      title="Application Reviews"
      subtitle="Review applications from students of your institute. Your decision is an institute review; it does not change the official portal status."
    >
      {error ? <ErrorState message={error} onRetry={load} /> : !data ? <LoadingState /> : (
        <>
          {data.institution && (
            <div className="inline-alert alert-info" style={{ marginBottom: 14 }}>Your institute: <b>{data.institution}</b></div>
          )}

          {!data.institution ? (
            <div className="panel"><EmptyState icon={FileCheck2} title="No institute assigned" text="Ask the platform operator to assign your institute before you can review applications." /></div>
          ) : data.items.length === 0 ? (
            <div className="panel"><EmptyState icon={FileCheck2} title="No applications yet" text={`No applications from students of ${data.institution}.`} /></div>
          ) : (
            <div className="panel table-wrap">
              <table className="data-table">
                <thead><tr><th>Student</th><th>Scholarship</th><th>Application status</th><th>Your review</th><th>Action</th></tr></thead>
                <tbody>
                  {data.items.map((a) => (
                    <tr key={a.id}>
                      <td><b>{a.student_name}</b><br /><small className="muted">Updated {formatDate(a.updated_at)}</small></td>
                      <td>{a.scholarship_name}</td>
                      <td><StatusPill status={a.status} /></td>
                      <td><DecisionPill review={a.latest_review} /></td>
                      <td><Link className="btn btn-outline btn-small" to={`/admin/reviews/${a.id}`}>Review</Link></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </WorkspaceShell>
  )
}

export function AdminReviewDetailPage() {
  const { id } = useParams()
  const { notify } = useToast()
  const [data, setData] = useState(null)
  const [comment, setComment] = useState('')
  const [preview, setPreview] = useState(null) // { id, title, url, type, filename }
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const load = async () => {
    setError('')
    try {
      setData(await apiRequest(`/api/admin/reviews/${id}`))
    } catch (e) {
      setError(e.message)
    }
  }

  useEffect(() => { load() }, [id])

  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview.url) }, [preview])

  const view = async (file) => {
    try {
      const blob = await fetchProtectedBlobUrl(`/api/admin/reviews/${id}/documents/${file.id}`)
      setPreview({ ...file, url: blob.url })
    } catch (e) {
      notify(e.message, 'error')
    }
  }

  const fileButtons = (files) => files.map((file) => (
    <button type="button" key={file.id} className="btn btn-outline btn-small review-file" onClick={() => view(file)}>
      <Eye size={14} /> {file.title}
    </button>
  ))

  const decide = async (decision) => {
    if (decision !== 'approved' && !comment.trim()) {
      notify('Please add a comment explaining your decision.', 'error')
      return
    }
    setSaving(true)
    try {
      await apiRequest(`/api/admin/reviews/${id}`, { method: 'POST', body: { decision, comment } })
      notify('Review saved. The student has been notified.')
      setComment('')
      await load()
    } catch (e) {
      notify(e.message, 'error')
    } finally {
      setSaving(false)
    }
  }

  const p = data?.profile
  const rows = p ? [
    ['Email', data.student_email], ['Phone', p.phone], ['State / District', [p.state, p.district].filter(Boolean).join(' / ')],
    ['Institution', p.institution], ['Level', p.education_level], ['Course', p.course], ['Academic year', p.academic_year],
    ['Marks (%)', p.marks_percentage], ['CGPA', p.cgpa], ['Category', p.category], ['Annual family income', p.family_income_annual],
  ] : []

  return (
    <WorkspaceShell
      type="admin"
      eyebrow="INSTITUTE REVIEW"
      title={data?.scholarship_name || 'Application review'}
      subtitle={data ? `${data.student_name} · ${data.status}` : ''}
      actions={<Link className="btn btn-outline btn-small" to="/admin/reviews">← Back to reviews</Link>}
    >
      {error ? <ErrorState message={error} onRetry={load} /> : !data ? <LoadingState /> : (
        <div className="dashboard-grid lower-grid">
          <section className="panel">
            <h3>Application form</h3>
            {rows.map(([label, value]) => <p key={label}><b>{label}:</b> {value ?? '—'}</p>)}
            <h3>Previous education</h3>
            {p.education_history.length ? <EducationList entries={p.education_history} /> : <p className="muted">None added.</p>}
            {data.specific_fields.map((f) => <p key={f.label}><b>{f.label}:</b> {String(f.value || '—')}</p>)}
            <p><b>Student notes:</b> {data.student_notes || '—'}</p>
            <h3>Required documents</h3>
            {data.documents.map((d) => (
              <div className="review-doc" key={d.label}>
                <b>{d.label}{d.is_mandatory ? ' *' : ''}:</b> {d.uploads.length ? fileButtons(d.uploads) : 'Not uploaded'}
              </div>
            ))}
            {data.submission_proof && (
              <div className="review-doc"><b>Submission proof:</b> {fileButtons([data.submission_proof])}</div>
            )}
          </section>

          <section className="panel form-panel" style={{ alignContent: 'start' }}>
            <div className="panel-heading"><h3>Your decision</h3><DecisionPill review={data.latest_review} /></div>
            <label>
              Comments
              <textarea rows={4} maxLength={2000} value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Required when requesting changes or rejecting" />
            </label>
            <div className="btn-row">
              <button type="button" className="btn btn-primary btn-small" disabled={saving} onClick={() => decide('approved')}>Approve</button>
              <button type="button" className="btn btn-outline btn-small" disabled={saving} onClick={() => decide('changes_requested')}>Request changes</button>
              <button type="button" className="btn btn-danger btn-small" disabled={saving} onClick={() => decide('rejected')}>Reject</button>
            </div>
            <h3>Previous reviews</h3>
            {data.reviews.length === 0 ? <p className="muted">None yet.</p> : data.reviews.map((r) => (
              <p key={r.id}><b>{DECISIONS[r.decision]}</b> · {r.reviewer} · {formatDate(r.created_at)}<br />{r.comment}</p>
            ))}
          </section>

          {preview && (
            <section className="panel review-preview">
              <div className="panel-heading">
                <h3>{preview.title}</h3>
                <div className="btn-row">
                  <a className="btn btn-outline btn-small" href={preview.url} download={preview.filename}>Download</a>
                  <button type="button" className="btn btn-outline btn-small" onClick={() => setPreview(null)}>Close</button>
                </div>
              </div>
              {preview.mime_type === 'application/pdf'
                ? <iframe title={preview.title} src={preview.url} className="doc-preview-iframe" />
                : <img src={preview.url} alt={preview.title} className="doc-preview-img" />}
            </section>
          )}
        </div>
      )}
    </WorkspaceShell>
  )
}

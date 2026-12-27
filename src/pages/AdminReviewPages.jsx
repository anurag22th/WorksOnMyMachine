import React, { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Check, FileCheck2 } from 'lucide-react'
import { WorkspaceShell } from '../components/Layout'
import { EmptyState, ErrorState, LoadingState, StatusPill, formatDate } from '../components/UI'
import { EducationList } from '../components/Education'
import { apiRequest } from '../api/client'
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
  const { notify } = useToast()
  const [institution, setInstitution] = useState('')
  const [known, setKnown] = useState([])
  const [data, setData] = useState(null)
  const [error, setError] = useState('')

  const load = async () => {
    setError('')
    try {
      const [mine, list] = await Promise.all([
        apiRequest('/api/admin/institution'),
        apiRequest('/api/admin/reviews'),
      ])
      setInstitution(mine.institution || '')
      setKnown(mine.known_institutions)
      setData(list)
    } catch (e) {
      setError(e.message)
    }
  }

  useEffect(() => { load() }, [])

  const save = async (e) => {
    e.preventDefault()
    try {
      await apiRequest('/api/admin/institution', { method: 'PUT', body: { institution } })
      notify('Institute saved.')
      await load()
    } catch (err) {
      notify(err.message, 'error')
    }
  }

  return (
    <WorkspaceShell
      type="admin"
      eyebrow="INSTITUTE REVIEW"
      title="Application Reviews"
      subtitle="Review applications from students of your institute. Your decision is an institute review; it does not change the official portal status."
    >
      {error ? <ErrorState message={error} onRetry={load} /> : !data ? <LoadingState /> : (
        <>
          <form className="panel form-panel" onSubmit={save} style={{ marginBottom: 18 }}>
            <label>
              Institute you work for
              <input required minLength={2} list="institutes" value={institution} onChange={(e) => setInstitution(e.target.value)} placeholder="Exactly as students enter it" />
              <datalist id="institutes">{known.map((name) => <option key={name} value={name} />)}</datalist>
            </label>
            <button className="btn btn-primary btn-small"><Check size={15} /> Save institute</button>
          </form>

          {!data.institution ? (
            <div className="panel"><EmptyState icon={FileCheck2} title="Choose your institute" text="Save your institute above to see its students' applications." /></div>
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
              <p key={d.label}><b>{d.label}{d.is_mandatory ? ' *' : ''}:</b> {d.uploads.join(', ') || 'Not uploaded'}</p>
            ))}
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
        </div>
      )}
    </WorkspaceShell>
  )
}

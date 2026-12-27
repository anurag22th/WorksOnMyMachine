import React, { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  Archive, Bell, BookOpen, CalendarDays, Check, FileCheck2, PlugZap, Plus,
  Save, Search, Trash2, Users,
} from 'lucide-react'
import { WorkspaceShell } from '../components/Layout'
import {
  EmptyState, ErrorState, LoadingState, MetricCard, StatusPill, formatDate,
} from '../components/UI'
import { apiRequest } from '../api/client'
import { useToast } from '../context/ToastContext'

export function AdminDashboardPage() {
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = async () => {
    setLoading(true)
    setError('')
    try {
      setData(await apiRequest('/api/admin/dashboard'))
    } catch (e) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { load() }, [])

  return (
    <WorkspaceShell
      type="admin"
      eyebrow="PLATFORM ADMINISTRATION"
      title="Admin Dashboard"
      subtitle="Live database-backed overview of students, scholarships, application activity, and external portal integrations."
      actions={<Link className="btn btn-primary btn-small" to="/admin/scholarship-editor"><Plus size={15} /> Add scholarship</Link>}
    >
      {loading ? <LoadingState /> : error ? <ErrorState message={error} onRetry={load} /> : data && (
        <>
          <div className="metric-grid">
            <MetricCard icon={Users} label="Total students" value={String(data.stats.total_students)} detail="Registered student accounts" to="/admin/students" />
            <MetricCard icon={BookOpen} label="Active / Total scholarships" value={`${data.stats.active_scholarships} / ${data.stats.total_scholarships}`} detail={`${data.stats.draft_scholarships} draft(s)`} to="/admin/scholarships" />
            <MetricCard icon={CalendarDays} label="Upcoming deadlines" value={String(data.stats.upcoming_deadlines)} detail="Published future dates" to="/admin/scholarships" />
            <MetricCard icon={FileCheck2} label="Applications tracked" value={String(data.stats.total_applications)} detail="Student preparation records" to="/admin/reports" />
          </div>

          <div className="dashboard-grid lower-grid">
            <section className="panel">
              <h3>Scholarships by category</h3>
              <div className="summary-list">
                {Object.entries(data.scholarships_by_category).map(([cat, count]) => (
                  <div className="summary-row" key={cat}><span>{cat}</span><b>{count}</b></div>
                ))}
              </div>
            </section>
            <section className="panel">
              <h3>Applications by status</h3>
              {Object.keys(data.applications_by_status).length === 0 ? (
                <p className="muted" style={{ marginTop: 10 }}>No student applications started yet.</p>
              ) : (
                <div className="summary-list">
                  {Object.entries(data.applications_by_status).map(([st, count]) => (
                    <div className="summary-row" key={st}><span>{st}</span><b>{count}</b></div>
                  ))}
                </div>
              )}
            </section>
          </div>

          <section className="panel">
            <h3>Recent platform activity (Audit Log)</h3>
            {data.recent_activity.length === 0 ? (
              <p className="muted">No audit events recorded yet.</p>
            ) : (
              <div className="table-wrap">
                <table className="data-table">
                  <thead><tr><th>Action</th><th>Entity</th><th>Actor ID</th><th>Timestamp</th></tr></thead>
                  <tbody>
                    {data.recent_activity.map((a) => (
                      <tr key={a.id}>
                        <td><b>{a.action}</b></td>
                        <td>{a.entity_type} {a.entity_id ? `#${a.entity_id}` : ''}</td>
                        <td>{a.actor_id ?? '—'}</td>
                        <td>{a.created_at ? new Date(a.created_at).toLocaleString('en-IN') : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </WorkspaceShell>
  )
}

export function AdminScholarshipsPage() {
  const { notify } = useToast()
  const [items, setItems] = useState([])
  const [q, setQ] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = async () => {
    setLoading(true)
    setError('')
    try {
      const p = new URLSearchParams()
      if (statusFilter !== 'all') p.set('status', statusFilter)
      if (q.trim()) p.set('q', q.trim())
      const res = await apiRequest(`/api/admin/scholarships?${p.toString()}`)
      setItems(res.items || [])
    } catch (e) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    const t = setTimeout(load, 180)
    return () => clearTimeout(t)
  }, [q, statusFilter])

  const changeStatus = async (id, newStatus) => {
    try {
      await apiRequest(`/api/admin/scholarships/${id}/status?new_status=${newStatus}`, { method: 'PATCH' })
      notify(`Scholarship status set to ${newStatus}.`)
      load()
    } catch (e) {
      notify(e.message, 'error')
    }
  }

  return (
    <WorkspaceShell
      type="admin"
      eyebrow="SCHOLARSHIP MANAGEMENT"
      title="Scholarships"
      subtitle="Add, edit, publish, unpublish, or archive scholarships along with structured eligibility rules and verification dates."
      actions={<Link className="btn btn-primary btn-small" to="/admin/scholarship-editor"><Plus size={15} /> Add scholarship</Link>}
    >
      <div className="filter-bar panel">
        <div className="searchbar">
          <Search size={16} />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by name or provider..." />
        </div>
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
          <option value="all">All statuses</option>
          <option value="published">Published</option>
          <option value="draft">Draft</option>
          <option value="archived">Archived</option>
        </select>
      </div>

      {loading ? <LoadingState /> : error ? <ErrorState message={error} onRetry={load} /> : items.length === 0 ? (
        <EmptyState title="No scholarships found" text="Create a new scholarship listing or adjust filters." />
      ) : (
        <div className="panel table-wrap">
          <table className="data-table">
            <thead>
              <tr><th>Scholarship</th><th>Category</th><th>Deadline</th><th>Verified</th><th>Status</th><th>Actions</th></tr>
            </thead>
            <tbody>
              {items.map((s) => (
                <tr key={s.id}>
                  <td><b>{s.name}</b><br /><small className="muted">{s.provider}</small></td>
                  <td>{s.category}</td>
                  <td>{formatDate(s.application_end_date)}</td>
                  <td><StatusPill status={s.verification_status} /><br /><small className="muted">{s.last_verified_at || '—'}</small></td>
                  <td><StatusPill status={s.status} /></td>
                  <td>
                    <div className="row-actions">
                      <Link className="btn btn-outline btn-small" to={`/admin/scholarship-editor/${s.id}`}>Edit</Link>
                      {s.status !== 'published' ? (
                        <button className="btn btn-outline btn-small" onClick={() => changeStatus(s.id, 'published')}>Publish</button>
                      ) : (
                        <button className="btn btn-outline btn-small" onClick={() => changeStatus(s.id, 'draft')}>Unpublish</button>
                      )}
                      {s.status !== 'archived' && (
                        <button className="icon-button danger-icon" onClick={() => changeStatus(s.id, 'archived')} title="Archive"><Archive size={14} /></button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </WorkspaceShell>
  )
}

export function ScholarshipEditorPage() {
  const { id } = useParams()
  const nav = useNavigate()
  const { notify } = useToast()
  const [loading, setLoading] = useState(Boolean(id))
  const [saving, setSaving] = useState(false)
  const [form, setForm] = useState({
    name: '',
    provider: '',
    category: 'Merit-Based',
    state: 'All India',
    education_level: 'Undergraduate',
    description: '',
    benefits: '',
    award_amount_display: '',
    award_amount_numeric: '',
    application_start_date: '',
    application_end_date: '',
    official_url: 'https://scholarships.gov.in/',
    official_tracking_url: '',
    source_name: 'National Scholarship Portal (NSP)',
    application_instructions: '',
    status: 'draft',
    verification_status: 'needs_review',
    last_verified_at: new Date().toISOString().slice(0, 10),
  })
  const [rules, setRules] = useState([])
  const [docs, setDocs] = useState([])

  useEffect(() => {
    if (!id) return
    apiRequest(`/api/scholarships/${id}`)
      .then((s) => {
        setForm({
          name: s.name || '',
          provider: s.provider || '',
          category: s.category || 'Merit-Based',
          state: s.state || 'All India',
          education_level: s.education_level || 'Undergraduate',
          description: s.description || '',
          benefits: s.benefits || '',
          award_amount_display: s.award_amount_display || '',
          award_amount_numeric: s.award_amount_numeric ?? '',
          application_start_date: s.application_start_date || '',
          application_end_date: s.application_end_date || '',
          official_url: s.official_url || '',
          official_tracking_url: s.official_tracking_url || '',
          source_name: s.source_name || '',
          application_instructions: s.application_instructions || '',
          status: s.status || 'draft',
          verification_status: s.verification_status || 'needs_review',
          last_verified_at: s.last_verified_at || '',
        })
        setRules((s.eligibility_rules || []).map((r) => ({
          ...r,
          valueText: Array.isArray(r.value) ? r.value.join(', ') : String(r.value ?? ''),
        })))
        setDocs(s.required_documents || [])
      })
      .catch((e) => notify(e.message, 'error'))
      .finally(() => setLoading(false))
  }, [id])

  const addRule = () => setRules([...rules, {
    field_name: 'marks_percentage',
    operator: 'gte',
    valueText: '60',
    label: 'Minimum marks percentage',
    is_mandatory: true,
    verification_required: false,
  }])

  const addDoc = () => setDocs([...docs, {
    document_type: 'marksheet',
    label: 'Latest Marksheet',
    description: '',
    is_mandatory: true,
    max_size_mb: 5,
    accepted_formats: 'PDF, JPG, PNG',
  }])

  const handleSave = async (e) => {
    e.preventDefault()
    setSaving(true)
    try {
      const parsedRules = rules.map((r, idx) => {
        let val = r.valueText
        if (r.operator === 'in' || r.operator === 'contains') {
          val = r.valueText.split(',').map((x) => x.trim()).filter(Boolean)
        } else if (r.operator === 'gte' || r.operator === 'lte') {
          val = Number(r.valueText)
        } else if (r.valueText === 'true' || r.valueText === 'false') {
          val = r.valueText === 'true'
        }
        return {
          field_name: r.field_name,
          operator: r.operator,
          value: val,
          label: r.label,
          description: r.description || null,
          is_mandatory: Boolean(r.is_mandatory),
          verification_required: Boolean(r.verification_required),
          sort_order: idx,
        }
      })

      const body = {
        ...form,
        award_amount_numeric: form.award_amount_numeric !== '' ? Number(form.award_amount_numeric) : null,
        eligibility_rules: parsedRules,
        required_documents: docs.map((d) => ({
          document_type: d.document_type,
          label: d.label,
          description: d.description || null,
          is_mandatory: Boolean(d.is_mandatory),
          max_size_mb: Number(d.max_size_mb || 5),
          accepted_formats: d.accepted_formats || 'PDF, JPG, PNG',
        })),
      }
      if (id) {
        await apiRequest(`/api/admin/scholarships/${id}`, { method: 'PUT', body })
        notify('Scholarship updated.')
      } else {
        await apiRequest('/api/admin/scholarships', { method: 'POST', body })
        notify('Scholarship created.')
      }
      nav('/admin/scholarships')
    } catch (err) {
      notify(err.message, 'error')
    } finally {
      setSaving(false)
    }
  }

  return (
    <WorkspaceShell
      type="admin"
      eyebrow="SCHOLARSHIP EDITOR"
      title={id ? 'Edit Scholarship' : 'Add Scholarship'}
      subtitle="Manage listing metadata, official source URL, structured eligibility rules, and required documents."
    >
      {loading ? <LoadingState /> : (
        <form className="stack-list" onSubmit={handleSave}>
          <div className="panel form-grid">
            <label className="span-2">Scholarship name<input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
            <label>Provider / Ministry<input required value={form.provider} onChange={(e) => setForm({ ...form, provider: e.target.value })} /></label>
            <label>Category<input required value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} /></label>
            <label>State / Region<input required value={form.state} onChange={(e) => setForm({ ...form, state: e.target.value })} /></label>
            <label>Education level<input required value={form.education_level} onChange={(e) => setForm({ ...form, education_level: e.target.value })} /></label>
            <label>Award display text<input required value={form.award_amount_display} onChange={(e) => setForm({ ...form, award_amount_display: e.target.value })} /></label>
            <label>Numeric award (for sorting)<input type="number" value={form.award_amount_numeric} onChange={(e) => setForm({ ...form, award_amount_numeric: e.target.value })} /></label>
            <label>Application start date<input type="date" value={form.application_start_date} onChange={(e) => setForm({ ...form, application_start_date: e.target.value })} /></label>
            <label>Application end date<input type="date" value={form.application_end_date} onChange={(e) => setForm({ ...form, application_end_date: e.target.value })} /></label>
            <label className="span-2">Official application URL<input type="url" required value={form.official_url} onChange={(e) => setForm({ ...form, official_url: e.target.value })} /></label>
            <label>Official tracking URL (optional)<input type="url" value={form.official_tracking_url} onChange={(e) => setForm({ ...form, official_tracking_url: e.target.value })} /></label>
            <label>Source name<input value={form.source_name} onChange={(e) => setForm({ ...form, source_name: e.target.value })} /></label>
            <label>Status
              <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
                <option value="draft">Draft</option>
                <option value="published">Published</option>
                <option value="archived">Archived</option>
              </select>
            </label>
            <label>Verification status
              <select value={form.verification_status} onChange={(e) => setForm({ ...form, verification_status: e.target.value })}>
                <option value="verified">Verified</option>
                <option value="needs_review">Needs review</option>
                <option value="unverified">Unverified</option>
              </select>
            </label>
            <label>Last verified date<input type="date" value={form.last_verified_at} onChange={(e) => setForm({ ...form, last_verified_at: e.target.value })} /></label>
            <label className="span-2">Description<textarea rows={3} required value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></label>
            <label className="span-2">Benefits<textarea rows={2} value={form.benefits} onChange={(e) => setForm({ ...form, benefits: e.target.value })} /></label>
            <label className="span-2">Application instructions<textarea rows={2} value={form.application_instructions} onChange={(e) => setForm({ ...form, application_instructions: e.target.value })} /></label>
          </div>

          <div className="panel">
            <div className="panel-heading">
              <div><h3>Eligibility Rules ({rules.length})</h3><p>Structured criteria evaluated by the rule-based engine</p></div>
              <button type="button" className="btn btn-outline btn-small" onClick={addRule}><Plus size={14} /> Add rule</button>
            </div>
            {rules.map((r, i) => (
              <div className="rule-edit-row" key={i}>
                <select value={r.field_name} onChange={(e) => setRules(rules.map((x, idx) => idx === i ? { ...x, field_name: e.target.value } : x))}>
                  {['marks_percentage', 'family_income_annual', 'education_level', 'category', 'state', 'domicile_state', 'gender', 'course', 'disability_status', 'disability_percentage', 'minority_status'].map((f) => <option key={f} value={f}>{f}</option>)}
                </select>
                <select value={r.operator} onChange={(e) => setRules(rules.map((x, idx) => idx === i ? { ...x, operator: e.target.value } : x))}>
                  {['gte', 'lte', 'eq', 'not_eq', 'in', 'contains', 'exists'].map((op) => <option key={op} value={op}>{op}</option>)}
                </select>
                <input value={r.valueText} placeholder="Value (comma-sep for in)" onChange={(e) => setRules(rules.map((x, idx) => idx === i ? { ...x, valueText: e.target.value } : x))} />
                <input value={r.label} placeholder="Human label" onChange={(e) => setRules(rules.map((x, idx) => idx === i ? { ...x, label: e.target.value } : x))} />
                <label className="check-label"><input type="checkbox" checked={r.is_mandatory} onChange={(e) => setRules(rules.map((x, idx) => idx === i ? { ...x, is_mandatory: e.target.checked } : x))} /> Req</label>
                <button type="button" className="icon-button danger-icon" onClick={() => setRules(rules.filter((_, idx) => idx !== i))}><Trash2 size={14} /></button>
              </div>
            ))}
          </div>

          <div className="panel">
            <div className="panel-heading">
              <div><h3>Required Documents ({docs.length})</h3><p>Mapped to Document Vault categories</p></div>
              <button type="button" className="btn btn-outline btn-small" onClick={addDoc}><Plus size={14} /> Add document</button>
            </div>
            {docs.map((d, i) => (
              <div className="rule-edit-row" key={i}>
                <select value={d.document_type} onChange={(e) => setDocs(docs.map((x, idx) => idx === i ? { ...x, document_type: e.target.value } : x))}>
                  {['marksheet', 'income_certificate', 'category_certificate', 'domicile', 'identity', 'bonafide', 'bank_passbook', 'disability_certificate', 'photograph', 'signature'].map((t) => <option key={t} value={t}>{t}</option>)}
                </select>
                <input value={d.label} placeholder="Display label" onChange={(e) => setDocs(docs.map((x, idx) => idx === i ? { ...x, label: e.target.value } : x))} />
                <input value={d.accepted_formats} placeholder="PDF, JPG, PNG" onChange={(e) => setDocs(docs.map((x, idx) => idx === i ? { ...x, accepted_formats: e.target.value } : x))} />
                <label className="check-label"><input type="checkbox" checked={d.is_mandatory} onChange={(e) => setDocs(docs.map((x, idx) => idx === i ? { ...x, is_mandatory: e.target.checked } : x))} /> Mandatory</label>
                <button type="button" className="icon-button danger-icon" onClick={() => setDocs(docs.filter((_, idx) => idx !== i))}><Trash2 size={14} /></button>
              </div>
            ))}
          </div>

          <div className="wizard-actions">
            <Link className="btn btn-outline btn-small" to="/admin/scholarships">Cancel</Link>
            <button className="btn btn-primary btn-small" disabled={saving}><Save size={15} /> {saving ? 'Saving...' : 'Save scholarship'}</button>
          </div>
        </form>
      )}
    </WorkspaceShell>
  )
}

export function AdminStudentsPage() {
  const { notify } = useToast()
  const [items, setItems] = useState([])
  const [q, setQ] = useState('')
  const [loading, setLoading] = useState(true)

  const load = async () => {
    setLoading(true)
    try {
      const res = await apiRequest(`/api/admin/students${q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ''}`)
      setItems(res.items || [])
    } catch (e) {
      notify(e.message, 'error')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    const t = setTimeout(load, 180)
    return () => clearTimeout(t)
  }, [q])

  const toggleActive = async (u) => {
    try {
      await apiRequest(`/api/admin/users/${u.id}`, { method: 'PATCH', body: { is_active: !u.is_active } })
      notify(`${u.full_name} ${u.is_active ? 'deactivated' : 'reactivated'}.`)
      load()
    } catch (e) {
      notify(e.message, 'error')
    }
  }

  return (
    <WorkspaceShell
      type="admin"
      eyebrow="STUDENT RECORDS"
      title="Students"
      subtitle="Search students of your institute and their profile completion summaries. Sensitive bank/disability fields and private vault files are withheld."
    >
      <div className="filter-bar panel">
        <div className="searchbar"><Search size={16} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search student name or email..." /></div>
      </div>
      {loading ? <LoadingState /> : (
        <div className="panel table-wrap">
          <table className="data-table">
            <thead><tr><th>Student</th><th>State / Level</th><th>Profile</th><th>Applications</th><th>Status</th><th>Action</th></tr></thead>
            <tbody>
              {items.map((u) => (
                <tr key={u.id}>
                  <td><b>{u.full_name}</b><br /><small className="muted">{u.email}</small></td>
                  <td>{u.state || '—'} · {u.education_level || '—'}</td>
                  <td>{u.profile_completion}%</td>
                  <td>{u.applications_count}</td>
                  <td><StatusPill status={u.is_active ? 'Active' : 'Inactive'} /></td>
                  <td>
                    <button className="btn btn-outline btn-small" onClick={() => toggleActive(u)}>
                      {u.is_active ? 'Deactivate' : 'Activate'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </WorkspaceShell>
  )
}

export function AdminNotificationsPage() {
  const { notify } = useToast()
  const [items, setItems] = useState([])
  const [form, setForm] = useState({ title: '', message: '', kind: 'platform', action_url: '/student/discover' })
  const [saving, setSaving] = useState(false)

  const load = () => apiRequest('/api/admin/notifications').then((d) => setItems(d.items || [])).catch(() => {})
  useEffect(() => { load() }, [])

  const create = async (e) => {
    e.preventDefault()
    setSaving(true)
    try {
      await apiRequest('/api/admin/notifications', { method: 'POST', body: form })
      setForm({ title: '', message: '', kind: 'platform', action_url: '/student/discover' })
      notify('Platform notification published to students.')
      load()
    } catch (err) {
      notify(err.message, 'error')
    } finally {
      setSaving(false)
    }
  }

  const remove = async (id) => {
    await apiRequest(`/api/admin/notifications/${id}`, { method: 'DELETE' })
    notify('Notification deleted.')
    load()
  }

  return (
    <WorkspaceShell type="admin" eyebrow="ANNOUNCEMENTS" title="Notifications" subtitle="Publish platform-wide announcements visible to all students.">
      <div className="dashboard-grid lower-grid">
        <form className="panel form-panel" onSubmit={create}>
          <h3>Publish new notification</h3>
          <label>Title<input required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="e.g. Verification cycle reminder" /></label>
          <label>Category
            <select value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })}>
              {['platform', 'deadline', 'document', 'profile', 'recommendation'].map((k) => <option key={k} value={k}>{k}</option>)}
            </select>
          </label>
          <label>Message<textarea required rows={3} value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} /></label>
          <label>Target route (optional)<input value={form.action_url} onChange={(e) => setForm({ ...form, action_url: e.target.value })} /></label>
          <button className="btn btn-primary btn-small" disabled={saving}><Bell size={15} /> Publish notification</button>
        </form>
        <section className="panel">
          <h3>Published notifications ({items.length})</h3>
          {items.map((n) => (
            <div className="notification-row" key={n.id}>
              <div style={{ flex: 1 }}>
                <b>{n.title}</b>
                <p>{n.message}</p>
                <small>{n.kind} · {formatDate(n.created_at)}</small>
              </div>
              <button className="icon-button danger-icon" onClick={() => remove(n.id)} title="Delete"><Trash2 size={14} /></button>
            </div>
          ))}
        </section>
      </div>
    </WorkspaceShell>
  )
}

export function AdminIntegrationsPage() {
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    apiRequest('/api/admin/integrations')
      .then((d) => setItems(d.items || []))
      .finally(() => setLoading(false))
  }, [])

  return (
    <WorkspaceShell
      type="admin"
      eyebrow="EXTERNAL ADAPTERS"
      title="Portal Integrations"
      subtitle="Honest status of modular external portal adapters. Live government APIs require official authorization."
    >
      {loading ? <LoadingState /> : (
        <div className="stack-list">
          {items.map((it) => (
            <div className="panel" key={it.key}>
              <div className="panel-heading">
                <div>
                  <div className="card-badges" style={{ marginBottom: 6 }}>
                    <StatusPill status={it.mode} />
                    <StatusPill status={it.status.replace(/_/g, ' ')} />
                  </div>
                  <h3>{it.name}</h3>
                  <p>{it.description}</p>
                </div>
                <PlugZap size={24} className="muted" />
              </div>
              <p className="tiny-note">{it.docs_note}</p>
            </div>
          ))}
        </div>
      )}
    </WorkspaceShell>
  )
}

export function AdminReportsPage() {
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  useEffect(() => {
    apiRequest('/api/admin/dashboard').then(setData).finally(() => setLoading(false))
  }, [])
  return (
    <WorkspaceShell type="admin" eyebrow="ANALYTICS" title="Reports & Analytics" subtitle="Database-backed snapshot of platform usage.">
      {loading || !data ? <LoadingState /> : (
        <div className="dashboard-grid lower-grid">
          <div className="panel">
            <h3>Catalog coverage</h3>
            {Object.entries(data.scholarships_by_category).map(([cat, count]) => (
              <div className="summary-row" key={cat}><span>{cat}</span><b>{count}</b></div>
            ))}
          </div>
          <div className="panel">
            <h3>Summary totals</h3>
            <div className="summary-row"><span>Registered students</span><b>{data.stats.total_students}</b></div>
            <div className="summary-row"><span>Published scholarships</span><b>{data.stats.active_scholarships}</b></div>
            <div className="summary-row"><span>Draft scholarships</span><b>{data.stats.draft_scholarships}</b></div>
            <div className="summary-row"><span>Applications tracked</span><b>{data.stats.total_applications}</b></div>
          </div>
        </div>
      )}
    </WorkspaceShell>
  )
}

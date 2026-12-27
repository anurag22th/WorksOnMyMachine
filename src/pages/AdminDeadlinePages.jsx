import React, { useEffect, useState } from 'react'
import { CalendarDays, Save, Trash2 } from 'lucide-react'
import { WorkspaceShell } from '../components/Layout'
import { EmptyState, ErrorState, LoadingState, formatDate } from '../components/UI'
import { apiRequest } from '../api/client'
import { useToast } from '../context/ToastContext'

const today = () => new Date().toLocaleDateString('en-CA') // YYYY-MM-DD in local time

function DeadlineRow({ item, onChanged }) {
  const { notify } = useToast()
  const [deadline, setDeadline] = useState(item.institute_deadline || '')
  const [note, setNote] = useState(item.note || '')

  const run = async (request, message) => {
    try {
      await request()
      notify(message)
      await onChanged()
    } catch (e) {
      notify(e.message, 'error')
    }
  }

  const url = `/api/admin/deadlines/${item.scholarship_id}`
  const save = () => run(() => apiRequest(url, { method: 'PUT', body: { deadline, note } }), 'Institute deadline saved. Students have been notified.')
  const remove = () => run(async () => {
    await apiRequest(url, { method: 'DELETE' })
    setDeadline('')
    setNote('')
  }, 'Institute deadline removed.')

  return (
    <tr>
      <td><b>{item.name}</b></td>
      <td>{formatDate(item.official_deadline)}</td>
      <td><input type="date" aria-label={`Institute deadline for ${item.name}`} min={today()} max={item.official_deadline || undefined} value={deadline} onChange={(e) => setDeadline(e.target.value)} /></td>
      <td><input aria-label={`Note for ${item.name}`} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Submit documents at the office" /></td>
      <td>
        <div className="btn-row">
          <button type="button" className="btn btn-primary btn-small" disabled={!deadline} onClick={save}><Save size={14} /> Save</button>
          {item.institute_deadline && (
            <button type="button" className="btn btn-outline btn-small" onClick={remove} aria-label="Remove institute deadline"><Trash2 size={14} /></button>
          )}
        </div>
      </td>
    </tr>
  )
}

export function AdminDeadlinesPage() {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')

  const load = async () => {
    setError('')
    try {
      setData(await apiRequest('/api/admin/deadlines'))
    } catch (e) {
      setError(e.message)
    }
  }

  useEffect(() => { load() }, [])

  return (
    <WorkspaceShell
      type="admin"
      eyebrow="INSTITUTE DEADLINES"
      title="Institute Deadlines"
      subtitle="Add an earlier cut-off for students of your institute. They continue to see the official deadline too."
    >
      {error ? <ErrorState message={error} onRetry={load} /> : !data ? <LoadingState /> : !data.institution ? (
        <div className="panel"><EmptyState icon={CalendarDays} title="No institute assigned" text="Ask the platform operator to assign your institute before adding deadlines." /></div>
      ) : (
        <>
          <div className="inline-alert alert-info" style={{ marginBottom: 14 }}>Your institute: <b>{data.institution}</b></div>
          <div className="panel table-wrap">
            <table className="data-table">
              <thead><tr><th>Scholarship</th><th>Official deadline</th><th>Institute deadline</th><th>Note for students</th><th>Action</th></tr></thead>
              <tbody>
                {data.items.map((item) => <DeadlineRow key={item.scholarship_id} item={item} onChanged={load} />)}
              </tbody>
            </table>
          </div>
        </>
      )}
    </WorkspaceShell>
  )
}

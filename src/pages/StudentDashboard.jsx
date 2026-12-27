import React, { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowRight, ArrowUpRight, Bell, Bookmark, CalendarDays, Check,
  ChevronRight, FileCheck2, FileWarning, GraduationCap, ShieldCheck,
  Sparkles, Target,
} from 'lucide-react'
import { WorkspaceShell } from '../components/Layout'
import {
  EligibilityBadge, EmptyState, ErrorState, LoadingState, MetricCard, formatDate,
} from '../components/UI'
import { apiRequest } from '../api/client'

export default function StudentDashboardPage() {
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = async () => {
    setLoading(true)
    setError('')
    try {
      setData(await apiRequest('/api/students/me/dashboard'))
    } catch (e) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { load() }, [])

  return (
    <WorkspaceShell
      type="student"
      eyebrow="YOUR SCHOLARSHIP JOURNEY"
      title="Student Dashboard"
      subtitle="Live overview of your profile progress, eligible opportunities, documents, deadlines, and applications."
    >
      {loading ? <LoadingState /> : error ? <ErrorState message={error} onRetry={load} /> : data && (
        <>
          <div className="welcome-banner">
            <div>
              <span>{new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).toUpperCase()}</span>
              <h2>Welcome, {data.user.full_name} <span>✦</span></h2>
              <p>
                {data.profile_completion.percent >= 100
                  ? 'Your reusable profile is complete. Explore eligible scholarships and prepare applications.'
                  : `Your profile is ${data.profile_completion.percent}% complete. Add ${data.profile_completion.missing_fields.slice(0, 2).join(' and ')} to improve rule-based checks.`}
              </p>
              <div className="quick-actions-row">
                <Link to="/student/profile-setup" className="banner-link">
                  {data.profile_completion.percent >= 100 ? 'Review profile' : 'Complete your profile'} <ArrowRight size={15} />
                </Link>
                <Link to="/student/documents" className="banner-link">Upload documents <ArrowRight size={15} /></Link>
                <Link to="/student/eligibility" className="banner-link">Run eligibility check <ArrowRight size={15} /></Link>
              </div>
            </div>
            <div className="welcome-illustration"><GraduationCap size={66} /><Sparkles size={22} /></div>
          </div>

          <div className="metric-grid">
            <MetricCard
              icon={Target}
              label="Profile completion"
              value={`${data.profile_completion.percent}%`}
              detail={data.profile_completion.missing_fields.length ? `${data.profile_completion.missing_fields.length} core fields left` : 'Ready for rule checks'}
              progress={data.profile_completion.percent}
              to="/student/profile-setup"
            />
            <MetricCard
              icon={ShieldCheck}
              label="Eligible / Possible"
              value={`${data.counts.eligible_count} / ${data.counts.possibly_eligible_count}`}
              detail={`Out of ${data.counts.total_published_scholarships} scholarships`}
              to="/student/eligibility"
            />
            <MetricCard
              icon={Bookmark}
              label="Saved scholarships"
              value={String(data.counts.saved_scholarships)}
              detail="Bookmarked to review"
              to="/student/discover?tab=saved"
            />
            <MetricCard
              icon={FileCheck2}
              label="Documents uploaded"
              value={String(data.counts.documents_uploaded)}
              detail={data.counts.missing_documents ? `${data.counts.missing_documents} missing for saved/active` : 'No gaps flagged'}
              to="/student/documents"
            />
          </div>

          <div className="dashboard-grid">
            <section className="panel panel-large">
              <div className="panel-heading">
                <div><h3>Eligible & recommended for you</h3><p>Ranked by our rule-based eligibility engine</p></div>
                <Link to="/student/discover" className="text-link">View all <ArrowRight size={15} /></Link>
              </div>
              {data.recommended.length === 0 ? (
                <EmptyState title="No scholarships published yet" text="Check back once an administrator publishes schemes." />
              ) : data.recommended.map((s, i) => (
                <div className="recommend-row" key={s.id}>
                  <div className={`mini-scholar mini-${i % 2}`}><GraduationCap size={20} /></div>
                  <div className="recommend-info">
                    <b>{s.name}</b>
                    <small>{s.provider} · {s.award_amount_display}</small>
                    <EligibilityBadge status={s.eligibility_status} score={s.match_score} />
                  </div>
                  <Link to={`/student/scholarships/${s.id}`} className="round-arrow" aria-label={`Open ${s.name}`}>
                    <ArrowUpRight size={16} />
                  </Link>
                </div>
              ))}
            </section>

            <section className="panel">
              <div className="panel-heading">
                <div><h3>Application status summary</h3><p>{data.counts.applications_total} tracked application(s)</p></div>
                <Link to="/student/applications" className="text-link">Manage <ArrowRight size={15} /></Link>
              </div>
              {Object.keys(data.application_status_summary).length === 0 ? (
                <EmptyState
                  icon={FileCheck2}
                  title="No applications started"
                  text="Open a scholarship and click Prepare Application to start tracking."
                  actionLabel="Explore scholarships"
                  actionTo="/student/discover"
                />
              ) : (
                <div className="summary-list">
                  {Object.entries(data.application_status_summary).map(([st, count]) => (
                    <Link to="/student/applications" className="summary-row" key={st}>
                      <span>{st}</span>
                      <b>{count}</b>
                    </Link>
                  ))}
                </div>
              )}
            </section>
          </div>

          <div className="dashboard-grid lower-grid">
            <section className="panel">
              <div className="panel-heading">
                <div><h3>Upcoming deadlines</h3><p>Dates from published scholarships</p></div>
                <Link to="/student/calendar" className="text-link">Open calendar</Link>
              </div>
              {data.upcoming_deadlines.length === 0 ? (
                <p className="muted">No upcoming deadlines found.</p>
              ) : data.upcoming_deadlines.map((d) => (
                <Link to={`/student/scholarships/${d.scholarship_id}`} className="deadline-row" key={d.scholarship_id}>
                  <div className="date-tile">
                    <b>{d.date.slice(8, 10)}</b>
                    <small>{new Date(`${d.date}T00:00:00`).toLocaleString('en-IN', { month: 'short' }).toUpperCase()}</small>
                  </div>
                  <div>
                    <b>{d.name}</b>
                    <small>{d.days_left === 0 ? 'Due today' : `${d.days_left} days left`} · {formatDate(d.date)}</small>
                  </div>
                  <ChevronRight size={17} />
                </Link>
              ))}
            </section>

            <section className="panel">
              <div className="panel-heading">
                <div><h3>Missing documents</h3><p>Needed for your saved or active scholarships</p></div>
                <Link to="/student/documents" className="text-link">Open vault</Link>
              </div>
              {data.missing_documents.length === 0 ? (
                <div className="inline-ok"><Check size={16} /> No missing mandatory documents for your saved or active scholarships.</div>
              ) : data.missing_documents.map((doc) => (
                <div className="criteria-row" key={doc.document_type}>
                  <span className="criteria-pending"><FileWarning size={15} /></span>
                  <div><b>{doc.label}</b><small>Required for {doc.needed_for}</small></div>
                  <Link className="btn btn-outline btn-small" to={`/student/upload?scholarship=${doc.scholarship_id}&type=${doc.document_type}`}>Upload</Link>
                </div>
              ))}
            </section>
          </div>

          <div className="dashboard-grid lower-grid">
            <section className="panel">
              <div className="panel-heading">
                <div><h3>Recent activity</h3><p>Your latest updates</p></div>
              </div>
              {data.recent_activity.length === 0 ? (
                <p className="muted">Activity will appear here as you upload documents or prepare applications.</p>
              ) : data.recent_activity.map((act, idx) => (
                <Link to={act.href} className="activity-row" key={idx}>
                  <span className="notification-dot" />
                  <div>
                    <b>{act.title}</b>
                    <small>{act.timestamp ? new Date(act.timestamp).toLocaleString('en-IN') : ''}</small>
                  </div>
                  <ChevronRight size={15} />
                </Link>
              ))}
            </section>

            <section className="panel">
              <div className="panel-heading">
                <div><h3>Important notifications</h3><p>{data.counts.unread_notifications} unread</p></div>
                <Link to="/student/notifications" className="text-link">View all</Link>
              </div>
              {data.notifications.length === 0 ? (
                <p className="muted">You are all caught up.</p>
              ) : data.notifications.map((n) => (
                <Link to={n.action_url || '/student/notifications'} className="notification-row" key={n.id}>
                  <span className={`notification-dot ${n.is_read ? 'read' : ''}`} />
                  <div>
                    <b>{n.title}</b>
                    <p>{n.message}</p>
                    <small>{n.created_at ? formatDate(n.created_at) : ''}</small>
                  </div>
                </Link>
              ))}
            </section>
          </div>
        </>
      )}
    </WorkspaceShell>
  )
}

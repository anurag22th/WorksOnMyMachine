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
import { getLocale, t } from '../i18n'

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
      eyebrow={t('YOUR SCHOLARSHIP JOURNEY')}
      title={t('Student Dashboard')}
      subtitle={t('Live overview of your profile progress, eligible opportunities, documents, deadlines, and applications.')}
    >
      {loading ? <LoadingState /> : error ? <ErrorState message={error} onRetry={load} /> : data && (
        <>
          <div className="welcome-banner">
            <div>
              <span>{new Date().toLocaleDateString(getLocale(), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).toUpperCase()}</span>
              <h2>{t('Welcome, ')}{data.user.full_name} <span>✦</span></h2>
              <p>
                {data.profile_completion.percent >= 100
                  ? t('Your reusable profile is complete. Explore eligible scholarships and prepare applications.')
                  : t('Your profile is {percent}% complete. Add {fields} to improve rule-based checks.', { percent: data.profile_completion.percent, fields: data.profile_completion.missing_fields.slice(0, 2).map((f) => t(f)).join(t(' and ')) })}
              </p>
              <div className="quick-actions-row">
                <Link to="/student/profile-setup" className="banner-link">
                  {data.profile_completion.percent >= 100 ? t('Review profile') : t('Complete your profile')} <ArrowRight size={15} />
                </Link>
                <Link to="/student/documents" className="banner-link">{t('Upload documents ')}<ArrowRight size={15} /></Link>
                <Link to="/student/eligibility" className="banner-link">{t('Run eligibility check ')}<ArrowRight size={15} /></Link>
              </div>
            </div>
            <div className="welcome-illustration"><GraduationCap size={66} /><Sparkles size={22} /></div>
          </div>

          <div className="metric-grid">
            <MetricCard
              icon={Target}
              label={t('Profile completion')}
              value={`${data.profile_completion.percent}%`}
              detail={data.profile_completion.missing_fields.length ? t('{n} core fields left', { n: data.profile_completion.missing_fields.length }) : t('Ready for rule checks')}
              progress={data.profile_completion.percent}
              to="/student/profile-setup"
            />
            <MetricCard
              icon={ShieldCheck}
              label={t('Eligible / Possible')}
              value={`${data.counts.eligible_count} / ${data.counts.possibly_eligible_count}`}
              detail={t('Out of {n} scholarships', { n: data.counts.total_published_scholarships })}
              to="/student/eligibility"
            />
            <MetricCard
              icon={Bookmark}
              label={t('Saved scholarships')}
              value={String(data.counts.saved_scholarships)}
              detail={t('Bookmarked to review')}
              to="/student/discover?tab=saved"
            />
            <MetricCard
              icon={FileCheck2}
              label={t('Documents uploaded')}
              value={String(data.counts.documents_uploaded)}
              detail={data.counts.missing_documents ? t('{n} missing for saved/active', { n: data.counts.missing_documents }) : t('No gaps flagged')}
              to="/student/documents"
            />
          </div>

          <div className="dashboard-grid">
            <section className="panel panel-large">
              <div className="panel-heading">
                <div><h3>{t('Eligible & recommended for you')}</h3><p>{t('Ranked by our rule-based eligibility engine')}</p></div>
                <Link to="/student/discover" className="text-link">{t('View all ')}<ArrowRight size={15} /></Link>
              </div>
              {data.recommended.length === 0 ? (
                <EmptyState title={t('No scholarships published yet')} text={t('Check back once an administrator publishes schemes.')} />
              ) : data.recommended.map((s, i) => (
                <div className="recommend-row" key={s.id}>
                  <div className={`mini-scholar mini-${i % 2}`}><GraduationCap size={20} /></div>
                  <div className="recommend-info">
                    <b>{s.name}</b>
                    <small>{s.provider} · {s.award_amount_display}</small>
                    <EligibilityBadge status={s.eligibility_status} score={s.match_score} />
                  </div>
                  <Link to={`/student/scholarships/${s.id}`} className="round-arrow" aria-label={t('Open {name}', { name: s.name })}>
                    <ArrowUpRight size={16} />
                  </Link>
                </div>
              ))}
            </section>

            <section className="panel">
              <div className="panel-heading">
                <div><h3>{t('Application status summary')}</h3><p>{data.counts.applications_total}{t(' tracked application(s)')}</p></div>
                <Link to="/student/applications" className="text-link">{t('Manage ')}<ArrowRight size={15} /></Link>
              </div>
              {Object.keys(data.application_status_summary).length === 0 ? (
                <EmptyState
                  icon={FileCheck2}
                  title={t('No applications started')}
                  text={t('Open a scholarship and click Prepare Application to start tracking.')}
                  actionLabel={t('Explore scholarships')}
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
                <div><h3>{t('Upcoming deadlines')}</h3><p>{t('Official and institute dates')}</p></div>
                <Link to="/student/calendar" className="text-link">{t('Open calendar')}</Link>
              </div>
              {data.upcoming_deadlines.length === 0 ? (
                <p className="muted">{t('No upcoming deadlines found.')}</p>
              ) : data.upcoming_deadlines.map((d) => (
                <Link to={`/student/scholarships/${d.scholarship_id}`} className="deadline-row" key={`${d.scholarship_id}-${d.is_institute ? 'institute' : 'official'}`}>
                  <div className="date-tile">
                    <b>{d.date.slice(8, 10)}</b>
                    <small>{new Date(`${d.date}T00:00:00`).toLocaleString(getLocale(), { month: 'short' }).toUpperCase()}</small>
                  </div>
                  <div>
                    <b>{d.is_institute && <span className="institute-deadline">{t('Institute deadline: ')}</span>}{d.name}</b>
                    <small>{d.days_left === 0 ? t('Due today') : t('{n} days left', { n: d.days_left })} · {formatDate(d.date)}</small>
                  </div>
                  <ChevronRight size={17} />
                </Link>
              ))}
            </section>

            <section className="panel">
              <div className="panel-heading">
                <div><h3>{t('Missing documents')}</h3><p>{t('Needed for your saved or active scholarships')}</p></div>
                <Link to="/student/documents" className="text-link">{t('Open vault')}</Link>
              </div>
              {data.missing_documents.length === 0 ? (
                <div className="inline-ok"><Check size={16} />{t(' No missing mandatory documents for your saved or active scholarships.')}</div>
              ) : data.missing_documents.map((doc) => (
                <div className="criteria-row" key={doc.document_type}>
                  <span className="criteria-pending"><FileWarning size={15} /></span>
                  <div><b>{doc.label}</b><small>{t('Required for ')}{doc.needed_for}</small></div>
                  <Link className="btn btn-outline btn-small" to={`/student/upload?scholarship=${doc.scholarship_id}&type=${doc.document_type}`}>{t('Upload')}</Link>
                </div>
              ))}
            </section>
          </div>

          <div className="dashboard-grid lower-grid">
            <section className="panel">
              <div className="panel-heading">
                <div><h3>{t('Recent activity')}</h3><p>{t('Your latest updates')}</p></div>
              </div>
              {data.recent_activity.length === 0 ? (
                <p className="muted">{t('Activity will appear here as you upload documents or prepare applications.')}</p>
              ) : data.recent_activity.map((act, idx) => (
                <Link to={act.href} className="activity-row" key={idx}>
                  <span className="notification-dot" />
                  <div>
                    <b>{act.title}</b>
                    <small>{act.timestamp ? new Date(act.timestamp).toLocaleString(getLocale()) : ''}</small>
                  </div>
                  <ChevronRight size={15} />
                </Link>
              ))}
            </section>

            <section className="panel">
              <div className="panel-heading">
                <div><h3>{t('Important notifications')}</h3><p>{data.counts.unread_notifications}{t(' unread')}</p></div>
                <Link to="/student/notifications" className="text-link">{t('View all')}</Link>
              </div>
              {data.notifications.length === 0 ? (
                <p className="muted">{t('You are all caught up.')}</p>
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

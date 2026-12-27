import React from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowRight, Bookmark, CheckCircle2, CircleAlert, Clock3, GraduationCap,
  Loader2, Search, ShieldCheck, WalletCards, X,
} from 'lucide-react'
import { getLocale, t } from '../i18n'

export function LoadingState({ message = 'Loading data...' }) {
  return (
    <div className="state-box" role="status">
      <Loader2 className="spin" size={26} />
      <p>{t(message)}</p>
    </div>
  )
}

export function ErrorState({ message = 'Something went wrong.', onRetry }) {
  return (
    <div className="state-box state-error" role="alert">
      <CircleAlert size={28} />
      <h3>{t('Unable to load')}</h3>
      <p>{t(message)}</p>
      {onRetry && (
        <button className="btn btn-outline btn-small" onClick={onRetry}>
          {t('Try again')}
        </button>
      )}
    </div>
  )
}

export function EmptyState({ icon: Icon = Search, title, text, actionLabel, actionTo, onAction }) {
  return (
    <div className="empty-state">
      <Icon size={30} />
      <h3>{title}</h3>
      <p>{text}</p>
      {actionLabel && actionTo && (
        <Link className="btn btn-primary btn-small" to={actionTo}>
          {actionLabel} <ArrowRight size={15} />
        </Link>
      )}
      {actionLabel && onAction && (
        <button className="btn btn-primary btn-small" onClick={onAction}>
          {actionLabel}
        </button>
      )}
    </div>
  )
}

export function MetricCard({ icon: Icon, label, value, detail, progress, to }) {
  const inner = (
    <>
      <span className="metric-icon"><Icon size={19} /></span>
      <small>{label}</small>
      <strong>{value}</strong>
      <span className="metric-detail">{detail}</span>
      {progress !== undefined && (
        <div className="progress"><i style={{ width: `${Math.max(0, Math.min(100, progress))}%` }} /></div>
      )}
    </>
  )
  if (to) {
    return <Link to={to} className="metric-card metric-link">{inner}</Link>
  }
  return <div className="metric-card">{inner}</div>
}

export function EligibilityBadge({ status, score }) {
  if (!status) return null
  const cls =
    status === 'Eligible' ? 'badge-ok' :
    status === 'Possibly Eligible' ? 'badge-warn' :
    status === 'Not Eligible' ? 'badge-bad' :
    'badge-neutral'
  return (
    <span className={`badge ${cls}`}>
      {t(status)}{score !== undefined ? ` · ${score}%` : ''}
    </span>
  )
}

export function VerificationBadge({ status, lastVerified }) {
  const isVerified = status === 'verified'
  return (
    <span
      className={`badge ${isVerified ? 'badge-ok' : 'badge-warn'}`}
      title={lastVerified ? t('Last verified: {date}', { date: lastVerified }) : t('Verification date pending')}
    >
      <ShieldCheck size={12} />
      {isVerified ? t('Verified source') : t('Needs verification')}
    </span>
  )
}

export function InstituteDeadlineNotice({ deadline }) {
  if (!deadline) return null
  return (
    <div className="inline-alert alert-info institute-deadline">
      <Clock3 size={16} />
      <span>
        <b>{t('Institute deadline: ')}{formatDate(deadline.date)}</b> · {deadline.institution}
        {deadline.note && <><br />{deadline.note}</>}
      </span>
    </div>
  )
}

export function ScholarshipCard({ item, index = 0, detailTo, onToggleSave, showEligibility = false }) {
  const href = detailTo || `/scholarships/${item.id}`
  return (
    <article className="scholarship-card">
      <div className={`scholarship-art art-${index % 3}`}>
        <span>{(item.category || 'SCHOLARSHIP').toUpperCase()}</span>
        <GraduationCap size={40} />
      </div>
      {onToggleSave && (
        <button
          className={`save-button ${item.is_saved ? 'is-saved' : ''}`}
          onClick={() => onToggleSave(item)}
          aria-label={item.is_saved ? t('Remove bookmark') : t('Save scholarship')}
          title={item.is_saved ? t('Saved') : t('Save scholarship')}
        >
          <Bookmark size={16} fill={item.is_saved ? 'currentColor' : 'none'} />
        </button>
      )}
      <div className="scholarship-card-body">
        <div className="card-badges">
          <VerificationBadge status={item.verification_status} lastVerified={item.last_verified_at} />
          {showEligibility && item.eligibility_preview && (
            <EligibilityBadge status={item.eligibility_preview.status} />
          )}
        </div>
        <small>{item.provider}</small>
        <h3>{item.name}</h3>
        <div className="scholarship-meta">
          <span><WalletCards size={15} />{item.award_amount_display}</span>
          <span><Clock3 size={15} />{t('Deadline: ')}{item.application_end_date || t('Verify on portal')}</span>
          {item.institute_deadline && <span className="institute-deadline"><Clock3 size={15} />{t('Institute deadline: ')}{item.institute_deadline.date}</span>}
        </div>
        <div className="card-footer-row">
          <Link to={href} className="text-link">{t('View details ')}<ArrowRight size={15} /></Link>
          <span className="pill-subtle">{item.state}</span>
        </div>
      </div>
    </article>
  )
}

export function ConfirmModal({ open, title, message, confirmLabel = t('Delete'), danger = true, onConfirm, onCancel }) {
  if (!open) return null
  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="confirm-title">
      <div className="modal-card">
        <div className="modal-header">
          <h3 id="confirm-title">{title}</h3>
          <button className="icon-button" onClick={onCancel} aria-label={t('Close modal')}><X size={16} /></button>
        </div>
        <p>{message}</p>
        <div className="modal-actions">
          <button className="btn btn-outline btn-small" onClick={onCancel}>{t('Cancel')}</button>
          <button className={`btn btn-small ${danger ? 'btn-danger' : 'btn-primary'}`} onClick={onConfirm}>
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  )
}

export function formatBytes(bytes) {
  if (!bytes && bytes !== 0) return ''
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

export function formatDate(iso) {
  if (!iso) return '—'
  try {
    return new Date(iso.length === 10 ? `${iso}T00:00:00` : iso).toLocaleDateString(getLocale(), {
      day: '2-digit', month: 'short', year: 'numeric',
    })
  } catch {
    return iso
  }
}

export function StatusPill({ status }) {
  const s = (status || '').toLowerCase()
  const cls =
    s.includes('approved') || s.includes('officially confirmed') || s.includes('eligible') && !s.includes('not') || s === 'published' || s === 'available' || s === 'live'
      ? 'badge-ok'
      : s.includes('rejected') || s.includes('expired') || s.includes('not eligible') || s === 'archived' || s === 'revoked'
        ? 'badge-bad'
        : s.includes('preparing') || s.includes('redirected') || s.includes('review') || s.includes('expiring') || s.includes('possibly') || s.includes('sandbox') || s.includes('student reported')
          ? 'badge-warn'
          : 'badge-neutral'
  return <span className={`badge ${cls}`}>{t(status)}</span>
}

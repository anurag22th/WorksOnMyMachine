import React, { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowLeft, ArrowRight, Bell, Check, Save, ShieldCheck } from 'lucide-react'
import { WorkspaceShell } from '../components/Layout'
import { ErrorState, LoadingState, StatusPill, formatDate } from '../components/UI'
import { apiRequest } from '../api/client'
import { EducationEditor, EducationList, educationPayload } from '../components/Education'
import { DISTRICTS_BY_STATE, STATES } from '../data/indiaDistricts'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'
import { EMAIL_ERROR, PHONE_ERROR, isValidEmail, isValidPhone } from '../utils/validation'
import { getLocale, t } from '../i18n'

const STEPS = [
  'Personal Information',
  'Academic Information',
  'Financial & Eligibility',
  'Additional (Optional)',
  'Review & Save',
]

export function ProfileSetupPage() {
  const { notify } = useToast()
  const { refreshUser } = useAuth()
  const nav = useNavigate()
  const [step, setStep] = useState(1)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [form, setForm] = useState({})

  useEffect(() => {
    apiRequest('/api/students/me/profile')
      .then((d) => {
        setForm(d || {})
        setStep(d?.draft_step || 1)
      })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false))
  }, [])

  const update = (k, v) => setForm((f) => ({ ...f, [k]: v }))
  const districts = DISTRICTS_BY_STATE[form.state] || []
  const district = districts.includes(form.district) ? form.district : ''

  const buildPayload = (isSubmitted = undefined, targetStep = step) => ({
    full_name: form.full_name || null,
    date_of_birth: form.date_of_birth || null,
    gender: form.gender || null,
    contact_email: form.contact_email || null,
    phone: form.phone || null,
    state: form.state || null,
    district: district || null,
    address: form.address || null,
    education_level: form.education_level || null,
    course: form.course || null,
    institution: form.institution || null,
    academic_year: form.academic_year || null,
    education_history: educationPayload(form.education_history),
    marks_percentage: form.marks_percentage !== '' && form.marks_percentage !== null && form.marks_percentage !== undefined ? Number(form.marks_percentage) : null,
    cgpa: form.cgpa !== '' && form.cgpa !== null && form.cgpa !== undefined ? Number(form.cgpa) : null,
    family_income_annual: form.family_income_annual !== '' && form.family_income_annual !== null && form.family_income_annual !== undefined ? Math.round(Number(form.family_income_annual)) : null,
    family_income_range: form.family_income_range || null,
    category: form.category || null,
    domicile_state: form.domicile_state || null,
    minority_status: form.minority_status || null,
    disability_status: form.disability_status ?? null,
    disability_percentage: form.disability_percentage !== '' && form.disability_percentage !== null && form.disability_percentage !== undefined ? Number(form.disability_percentage) : null,
    bank_account_holder: form.bank_account_holder || null,
    bank_name: form.bank_name || null,
    bank_account_last4: form.bank_account_last4 || null,
    bank_ifsc: form.bank_ifsc || null,
    extra_notes: form.extra_notes || null,
    draft_step: targetStep,
    ...(isSubmitted !== undefined ? { is_submitted: isSubmitted } : {}),
  })

  const contactError = () => {
    if (form.contact_email?.trim() && !isValidEmail(form.contact_email)) return EMAIL_ERROR
    if (form.phone?.trim() && !isValidPhone(form.phone)) return PHONE_ERROR
    if (educationPayload(form.education_history).some((e) => !e.level)) return t('Choose a level for each education entry.')
    return ''
  }

  const saveDraft = async (nextStep = step, msg = 'Profile draft saved.') => {
    const invalid = contactError()
    if (invalid) {
      setError(invalid)
      notify(invalid, 'error')
      return
    }
    setSaving(true)
    setError('')
    try {
      const updated = await apiRequest('/api/students/me/profile', {
        method: 'PUT',
        body: buildPayload(undefined, nextStep),
      })
      setForm(updated)
      setStep(nextStep)
      await refreshUser()
      notify(msg)
    } catch (e) {
      setError(e.message)
      notify(e.message, 'error')
    } finally {
      setSaving(false)
    }
  }

  const handleSubmitProfile = async () => {
    const invalid = contactError()
    if (invalid) {
      setError(invalid)
      notify(invalid, 'error')
      return
    }
    setSaving(true)
    setError('')
    try {
      const updated = await apiRequest('/api/students/me/profile', {
        method: 'PUT',
        body: buildPayload(true, 5),
      })
      setForm(updated)
      await refreshUser()
      notify(t('Reusable student profile saved! Running rule-based checks now uses these details.'))
      nav('/student/profile')
    } catch (e) {
      setError(e.message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <WorkspaceShell
      type="student"
      eyebrow={t('REUSABLE STUDENT PROFILE')}
      title={t('Profile Setup')}
      subtitle={t('Enter your details once. ScholarOne reuses them across eligibility checks and application readiness checklists.')}
    >
      {loading ? <LoadingState /> : error && !form.exists ? <ErrorState message={error} /> : (
        <div className="panel wizard-panel">
          <div className="stepper">
            {STEPS.map((label, idx) => {
              const num = idx + 1
              return (
                <button
                  key={label}
                  type="button"
                  className={`step-tab ${step === num ? 'active' : step > num ? 'done' : ''}`}
                  onClick={() => setStep(num)}
                >
                  <span>{step > num ? <Check size={14} /> : num}</span>
                  <small>{t(label)}</small>
                </button>
              )
            })}
          </div>

          <div className="wizard-progress">
            <div className="progress"><i style={{ width: `${form.completion_percent || 0}%` }} /></div>
            <small>{form.completion_percent || 0}{t('% profile completion')}</small>
          </div>

          {error && <div className="inline-alert alert-error">{error}</div>}

          {step === 1 && (
            <div className="form-grid">
              <label>{t('Full name')}<input value={form.full_name || ''} onChange={(e) => update('full_name', e.target.value)} placeholder={t('As on academic documents')} /></label>
              <label>{t('Date of birth')}<input type="date" value={form.date_of_birth || ''} onChange={(e) => update('date_of_birth', e.target.value)} /></label>
              <label>{t('Gender (optional)')}
                <select value={form.gender || ''} onChange={(e) => update('gender', e.target.value)}>
                  <option value="">{t('Prefer not to specify')}</option>
                  <option value="Female">{t('Female')}</option>
                  <option value="Male">{t('Male')}</option>
                  <option value="Non-binary">{t('Non-binary')}</option>
                  <option value="Other">{t('Other')}</option>
                </select>
              </label>
              <label>{t('Contact email')}<input type="email" value={form.contact_email || ''} onChange={(e) => update('contact_email', e.target.value)} /></label>
              <label>{t('Phone number')}<input type="tel" value={form.phone || ''} onChange={(e) => update('phone', e.target.value)} placeholder="+91-..." /></label>
              <label>{t('State')}
                <select value={form.state || ''} onChange={(e) => setForm((f) => ({ ...f, state: e.target.value, district: '' }))}>
                  <option value="">{t('Select state')}</option>
                  {STATES.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </label>
              <label>{t('District')}
                <select value={district} disabled={!districts.length} onChange={(e) => update('district', e.target.value)}>
                  <option value="">{districts.length ? t('Select district') : t('Select a state first')}</option>
                  {districts.map((d) => <option key={d} value={d}>{d}</option>)}
                </select>
              </label>
              <label className="span-2">{t('Postal address (kept private)')}<textarea rows={2} value={form.address || ''} onChange={(e) => update('address', e.target.value)} placeholder={t('Street, city, PIN code')} /></label>
            </div>
          )}

          {step === 2 && (
            <>
            <h4>{t('Current education')}</h4>
            <div className="form-grid">
              <label>{t('Current education level')}
                <select value={form.education_level || ''} onChange={(e) => update('education_level', e.target.value)}>
                  <option value="">{t('Select level')}</option>
                  <option value="Class 11-12">{t('Class 11-12')}</option>
                  <option value="Diploma">{t('Diploma')}</option>
                  <option value="Undergraduate">{t('Undergraduate')}</option>
                  <option value="Integrated Masters">{t('Integrated Masters')}</option>
                  <option value="Postgraduate">{t('Postgraduate')}</option>
                  <option value="PhD">{t('PhD')}</option>
                </select>
              </label>
              <label>{t('Course / Stream')}<input value={form.course || ''} onChange={(e) => update('course', e.target.value)} placeholder={t('e.g. B.Sc Computer Science, B.Tech')} /></label>
              <label className="span-2">{t('Institution name')}<input value={form.institution || ''} onChange={(e) => update('institution', e.target.value)} placeholder={t('School / College / University')} /></label>
              <label>{t('Academic year')}<input value={form.academic_year || ''} onChange={(e) => update('academic_year', e.target.value)} placeholder={t('e.g. First Year / 2026-27')} /></label>
              <label>{t('Marks / Percentage (0–100)')}<input type="number" step="0.1" min="0" max="100" value={form.marks_percentage ?? ''} onChange={(e) => update('marks_percentage', e.target.value)} placeholder={t('e.g. 86.5')} /></label>
              <label>{t('CGPA (0–10, optional)')}<input type="number" step="0.01" min="0" max="10" value={form.cgpa ?? ''} onChange={(e) => update('cgpa', e.target.value)} placeholder={t('e.g. 8.4')} /></label>
            </div>
            <EducationEditor entries={form.education_history} onChange={(list) => update('education_history', list)} />
            </>
          )}

          {step === 3 && (
            <div className="form-grid">
              <label>{t('Annual family income (INR)')}<input type="number" min="0" value={form.family_income_annual ?? ''} onChange={(e) => update('family_income_annual', e.target.value)} placeholder={t('e.g. 380000')} /></label>
              <label>{t('Family income range')}
                <select value={form.family_income_range || ''} onChange={(e) => update('family_income_range', e.target.value)}>
                  <option value="">{t('Select range')}</option>
                  <option value="Below ₹1,00,000">{t('Below ₹1,00,000')}</option>
                  <option value="₹1,00,000 – ₹2,50,000">₹1,00,000 – ₹2,50,000</option>
                  <option value="₹2,50,000 – ₹4,50,000">₹2,50,000 – ₹4,50,000</option>
                  <option value="₹4,50,000 – ₹8,00,000">₹4,50,000 – ₹8,00,000</option>
                  <option value="Above ₹8,00,000">{t('Above ₹8,00,000')}</option>
                </select>
              </label>
              <label>{t('Category (only where relevant)')}
                <select value={form.category || ''} onChange={(e) => update('category', e.target.value)}>
                  <option value="">{t('Select category')}</option>
                  <option value="General">{t('General')}</option>
                  <option value="OBC">{t('OBC')}</option>
                  <option value="EBC">{t('EBC')}</option>
                  <option value="DNT">{t('DNT')}</option>
                  <option value="SC">{t('SC')}</option>
                  <option value="ST">{t('ST')}</option>
                  <option value="EWS">{t('EWS')}</option>
                </select>
              </label>
              <label>{t('Domicile state')}
                <select value={form.domicile_state || ''} onChange={(e) => update('domicile_state', e.target.value)}>
                  <option value="">{t('Select domicile state')}</option>
                  {STATES.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </label>
              <label>{t('Minority status (optional)')}
                <select value={form.minority_status || ''} onChange={(e) => update('minority_status', e.target.value)}>
                  <option value="">{t('Not specified')}</option>
                  <option value="None">{t('None')}</option>
                  <option value="Muslim">{t('Muslim')}</option>
                  <option value="Christian">{t('Christian')}</option>
                  <option value="Sikh">{t('Sikh')}</option>
                  <option value="Buddhist">{t('Buddhist')}</option>
                  <option value="Jain">{t('Jain')}</option>
                  <option value="Parsi">{t('Parsi')}</option>
                </select>
              </label>
            </div>
          )}

          {step === 4 && (
            <>
              <div className="inline-alert alert-info">
                <ShieldCheck size={16} />{t(' These fields are optional and protected. Only provide disability or bank details when relevant to a scholarship you are preparing. Full account numbers are not required here.')}
              </div>
              <div className="form-grid">
                <label className="check-label">
                  <input type="checkbox" checked={Boolean(form.disability_status)} onChange={(e) => update('disability_status', e.target.checked)} />
                  {t('Voluntarily declare benchmark disability (for accessibility scholarships)')}
                </label>
                <label>{t('Disability percentage (if applicable)')}<input type="number" min="0" max="100" value={form.disability_percentage ?? ''} onChange={(e) => update('disability_percentage', e.target.value)} placeholder={t('e.g. 40')} /></label>
                <label>{t('Bank account holder name')}<input value={form.bank_account_holder || ''} onChange={(e) => update('bank_account_holder', e.target.value)} /></label>
                <label>{t('Bank name')}<input value={form.bank_name || ''} onChange={(e) => update('bank_name', e.target.value)} /></label>
                <label>{t('Account last 4 digits (reference only)')}<input maxLength={4} value={form.bank_account_last4 || ''} onChange={(e) => update('bank_account_last4', e.target.value)} placeholder="1234" /></label>
                <label>{t('Bank IFSC code')}<input value={form.bank_ifsc || ''} onChange={(e) => update('bank_ifsc', e.target.value.toUpperCase())} placeholder={t('SBIN0000001')} /></label>
                <label className="span-2">{t('Additional notes')}<textarea rows={2} value={form.extra_notes || ''} onChange={(e) => update('extra_notes', e.target.value)} placeholder={t('Any other scholarship-specific context')} /></label>
              </div>
            </>
          )}

          {step === 5 && (
            <div className="review-grid">
              <div>
                <h4>{t('Personal')}</h4>
                <p><b>{t('Name:')}</b> {form.full_name || '—'}</p>
                <p><b>{t('State / District:')}</b> {form.state || '—'} / {form.district || '—'}</p>
                <p><b>{t('Phone:')}</b> {form.phone || '—'}</p>
                <p><b>{t('Gender:')}</b> {t(form.gender || 'Not specified')}</p>
              </div>
              <div>
                <h4>{t('Academic')}</h4>
                <p><b>{t('Level:')}</b> {t(form.education_level || '—')}</p>
                <p><b>{t('Course:')}</b> {form.course || '—'}</p>
                <p><b>{t('Institution:')}</b> {form.institution || '—'}</p>
                <p><b>{t('Marks / CGPA:')}</b> {form.marks_percentage ?? '—'}% {form.cgpa ? `/ ${form.cgpa} CGPA` : ''}</p>
                <EducationList entries={form.education_history} />
              </div>
              <div>
                <h4>{t('Financial & Eligibility')}</h4>
                <p><b>{t('Annual income:')}</b> {form.family_income_annual ? `₹${Number(form.family_income_annual).toLocaleString(getLocale())}` : '—'}</p>
                <p><b>{t('Category:')}</b> {t(form.category || '—')}</p>
                <p><b>{t('Domicile:')}</b> {form.domicile_state || '—'}</p>
                <p><b>{t('Minority:')}</b> {t(form.minority_status || 'Not specified')}</p>
              </div>
            </div>
          )}

          <div className="wizard-actions">
            <button type="button" className="btn btn-outline btn-small" disabled={step === 1} onClick={() => setStep(step - 1)}>
              <ArrowLeft size={15} />{t(' Previous')}
            </button>
            <div className="btn-row">
              <button type="button" className="btn btn-outline btn-small" disabled={saving} onClick={() => saveDraft(step)}>
                <Save size={15} /> {saving ? t('Saving...') : t('Save draft')}
              </button>
              {step < 5 ? (
                <button type="button" className="btn btn-primary btn-small" disabled={saving} onClick={() => saveDraft(step + 1, 'Step saved.')}>
                  {t('Save & continue ')}<ArrowRight size={15} />
                </button>
              ) : (
                <button type="button" className="btn btn-primary btn-small" disabled={saving} onClick={handleSubmitProfile}>
                  <Check size={15} /> {saving ? t('Submitting...') : t('Save & complete profile')}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </WorkspaceShell>
  )
}

export function StudentProfilePage() {
  const [profile, setProfile] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    apiRequest('/api/students/me/profile')
      .then(setProfile)
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false))
  }, [])

  return (
    <WorkspaceShell
      type="student"
      eyebrow={t('MY PROFILE')}
      title={t('Student Profile')}
      subtitle={t('Your single reusable profile powers eligibility assessments and application readiness.')}
      actions={<Link className="btn btn-primary btn-small" to="/student/profile-setup">{t('Edit profile')}</Link>}
    >
      {loading ? <LoadingState /> : error ? <ErrorState message={error} /> : profile && (
        <div className="panel">
          <div className="profile-header">
            <div className="profile-avatar">
              {(profile.full_name || 'S').split(/\s+/).map((x) => x[0]).join('').slice(0, 2).toUpperCase()}
            </div>
            <div>
              <h3>{profile.full_name || t('Student')}</h3>
              <p className="muted">{profile.contact_email} · {profile.state || t('State not set')}</p>
              <div style={{ display: 'flex', gap: 8, marginTop: 8, alignItems: 'center' }}>
                <StatusPill status={profile.is_submitted ? 'Submitted' : 'Draft'} />
                <span className="pill-subtle">{profile.completion_percent}{t('% complete')}</span>
                {profile.updated_at && <small className="muted">{t('Updated ')}{formatDate(profile.updated_at)}</small>}
              </div>
            </div>
          </div>

          <div className="progress wide-progress" style={{ margin: '18px 0' }}>
            <i style={{ width: `${profile.completion_percent}%` }} />
          </div>

          {profile.missing_fields?.length > 0 && (
            <div className="inline-alert alert-info">
              {t('Missing core fields (used in eligibility rules): ')}<b>{profile.missing_fields.join(', ')}</b>
            </div>
          )}

          <div className="review-grid" style={{ marginTop: 20 }}>
            <div>
              <h4>{t('Personal Details')}</h4>
              <p><b>{t('DOB:')}</b> {profile.date_of_birth || '—'}</p>
              <p><b>{t('Phone:')}</b> {profile.phone || '—'}</p>
              <p><b>{t('District:')}</b> {profile.district || '—'}</p>
              <p><b>{t('Gender:')}</b> {t(profile.gender || 'Not specified')}</p>
            </div>
            <div>
              <h4>{t('Academic Details')}</h4>
              <p><b>{t('Level:')}</b> {t(profile.education_level || '—')}</p>
              <p><b>{t('Course:')}</b> {profile.course || '—'}</p>
              <p><b>{t('Institution:')}</b> {profile.institution || '—'}</p>
              <p><b>{t('Marks / CGPA:')}</b> {profile.marks_percentage ?? '—'}% {profile.cgpa ? `/ ${profile.cgpa}` : ''}</p>
              <EducationList entries={profile.education_history} />
            </div>
            <div>
              <h4>{t('Eligibility Details')}</h4>
              <p><b>{t('Family income:')}</b> {profile.family_income_annual ? `₹${Number(profile.family_income_annual).toLocaleString(getLocale())}` : '—'}</p>
              <p><b>{t('Category:')}</b> {t(profile.category || '—')}</p>
              <p><b>{t('Domicile:')}</b> {profile.domicile_state || '—'}</p>
              <p><b>{t('Minority:')}</b> {t(profile.minority_status || 'Not specified')}</p>
            </div>
          </div>
        </div>
      )}
    </WorkspaceShell>
  )
}

export function StudentSettingsPage() {
  const { user, refreshUser } = useAuth()
  const { notify } = useToast()
  const [form, setForm] = useState({
    full_name: user?.full_name || '',
    phone: user?.phone || '',
    email_notifications_enabled: user?.email_notifications_enabled ?? true,
    deadline_reminders_enabled: user?.deadline_reminders_enabled ?? true,
  })
  const [pw, setPw] = useState({ current_password: '', new_password: '', confirm: '' })
  const [saving, setSaving] = useState(false)

  const savePrefs = async (e) => {
    e.preventDefault()
    if (form.phone.trim() && !isValidPhone(form.phone)) {
      notify(PHONE_ERROR, 'error')
      return
    }
    setSaving(true)
    try {
      await apiRequest('/api/students/me/settings', { method: 'PUT', body: form })
      await refreshUser()
      notify(t('Settings saved.'))
    } catch (err) {
      notify(err.message, 'error')
    } finally {
      setSaving(false)
    }
  }

  const changePw = async (e) => {
    e.preventDefault()
    if (pw.new_password !== pw.confirm) {
      notify(t('New passwords do not match.'), 'error')
      return
    }
    try {
      await apiRequest('/api/auth/change-password', {
        method: 'POST',
        body: { current_password: pw.current_password, new_password: pw.new_password },
      })
      setPw({ current_password: '', new_password: '', confirm: '' })
      notify(t('Password updated successfully.'))
    } catch (err) {
      notify(err.message, 'error')
    }
  }

  return (
    <WorkspaceShell type="student" eyebrow={t('PREFERENCES')} title={t('Settings')} subtitle={t('Manage your account details, notification preferences, and password.')}>
      <div className="dashboard-grid lower-grid">
        <form className="panel form-panel" onSubmit={savePrefs}>
          <h3>{t('Account & Notifications')}</h3>
          <label>{t('Full name')}<input value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} /></label>
          <label>{t('Phone')}<input type="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></label>
          <label className="check-label">
            <input type="checkbox" checked={form.email_notifications_enabled} onChange={(e) => setForm({ ...form, email_notifications_enabled: e.target.checked })} />
            {t('Receive email notification alerts (when SMTP is enabled)')}
          </label>
          <label className="check-label">
            <input type="checkbox" checked={form.deadline_reminders_enabled} onChange={(e) => setForm({ ...form, deadline_reminders_enabled: e.target.checked })} />
            {t('In-app upcoming deadline reminders')}
          </label>
          <button className="btn btn-primary btn-small" disabled={saving}><Save size={15} />{t(' Save preferences')}</button>
        </form>

        <form className="panel form-panel" onSubmit={changePw}>
          <h3>{t('Change Password')}</h3>
          <label>{t('Current password')}<input type="password" required value={pw.current_password} onChange={(e) => setPw({ ...pw, current_password: e.target.value })} /></label>
          <label>{t('New password (min. 8 chars)')}<input type="password" required value={pw.new_password} onChange={(e) => setPw({ ...pw, new_password: e.target.value })} /></label>
          <label>{t('Confirm new password')}<input type="password" required value={pw.confirm} onChange={(e) => setPw({ ...pw, confirm: e.target.value })} /></label>
          <button className="btn btn-outline btn-small"><Bell size={15} />{t(' Update password')}</button>
        </form>
      </div>
    </WorkspaceShell>
  )
}

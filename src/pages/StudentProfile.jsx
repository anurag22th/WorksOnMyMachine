import React, { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowLeft, ArrowRight, Bell, Check, Save, ShieldCheck } from 'lucide-react'
import { WorkspaceShell } from '../components/Layout'
import { ErrorState, LoadingState, StatusPill, formatDate } from '../components/UI'
import { apiRequest } from '../api/client'
import { DISTRICTS_BY_STATE, STATES } from '../data/indiaDistricts'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'
import { EMAIL_ERROR, PHONE_ERROR, isValidEmail, isValidPhone } from '../utils/validation'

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
    previous_exam: form.previous_exam || null,
    marks_percentage: form.marks_percentage !== '' && form.marks_percentage !== null && form.marks_percentage !== undefined ? Number(form.marks_percentage) : null,
    cgpa: form.cgpa !== '' && form.cgpa !== null && form.cgpa !== undefined ? Number(form.cgpa) : null,
    family_income_annual: form.family_income_annual !== '' && form.family_income_annual !== null && form.family_income_annual !== undefined ? Math.round(Number(form.family_income_annual)) : null,
    family_income_range: form.family_income_range || null,
    category: form.category || null,
    domicile_state: form.domicile_state || null,
    minority_status: form.minority_status || null,
    first_generation_learner: form.first_generation_learner ?? null,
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
      notify('Reusable student profile saved! Running rule-based checks now uses these details.')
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
      eyebrow="REUSABLE STUDENT PROFILE"
      title="Profile Setup"
      subtitle="Enter your details once. ScholarOne reuses them across eligibility checks and application readiness checklists."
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
                  <small>{label}</small>
                </button>
              )
            })}
          </div>

          <div className="wizard-progress">
            <div className="progress"><i style={{ width: `${form.completion_percent || 0}%` }} /></div>
            <small>{form.completion_percent || 0}% profile completion</small>
          </div>

          {error && <div className="inline-alert alert-error">{error}</div>}

          {step === 1 && (
            <div className="form-grid">
              <label>Full name<input value={form.full_name || ''} onChange={(e) => update('full_name', e.target.value)} placeholder="As on academic documents" /></label>
              <label>Date of birth<input type="date" value={form.date_of_birth || ''} onChange={(e) => update('date_of_birth', e.target.value)} /></label>
              <label>Gender (optional)
                <select value={form.gender || ''} onChange={(e) => update('gender', e.target.value)}>
                  <option value="">Prefer not to specify</option>
                  <option value="Female">Female</option>
                  <option value="Male">Male</option>
                  <option value="Non-binary">Non-binary</option>
                  <option value="Other">Other</option>
                </select>
              </label>
              <label>Contact email<input type="email" value={form.contact_email || ''} onChange={(e) => update('contact_email', e.target.value)} /></label>
              <label>Phone number<input type="tel" value={form.phone || ''} onChange={(e) => update('phone', e.target.value)} placeholder="+91-..." /></label>
              <label>State
                <select value={form.state || ''} onChange={(e) => setForm((f) => ({ ...f, state: e.target.value, district: '' }))}>
                  <option value="">Select state</option>
                  {STATES.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </label>
              <label>District
                <select value={district} disabled={!districts.length} onChange={(e) => update('district', e.target.value)}>
                  <option value="">{districts.length ? 'Select district' : 'Select a state first'}</option>
                  {districts.map((d) => <option key={d} value={d}>{d}</option>)}
                </select>
              </label>
              <label className="span-2">Postal address (kept private)<textarea rows={2} value={form.address || ''} onChange={(e) => update('address', e.target.value)} placeholder="Street, city, PIN code" /></label>
            </div>
          )}

          {step === 2 && (
            <div className="form-grid">
              <label>Current education level
                <select value={form.education_level || ''} onChange={(e) => update('education_level', e.target.value)}>
                  <option value="">Select level</option>
                  <option value="Class 11-12">Class 11-12</option>
                  <option value="Diploma">Diploma</option>
                  <option value="Undergraduate">Undergraduate</option>
                  <option value="Integrated Masters">Integrated Masters</option>
                  <option value="Postgraduate">Postgraduate</option>
                  <option value="PhD">PhD</option>
                </select>
              </label>
              <label>Course / Stream<input value={form.course || ''} onChange={(e) => update('course', e.target.value)} placeholder="e.g. B.Sc Computer Science, B.Tech" /></label>
              <label className="span-2">Institution name<input value={form.institution || ''} onChange={(e) => update('institution', e.target.value)} placeholder="School / College / University" /></label>
              <label>Academic year<input value={form.academic_year || ''} onChange={(e) => update('academic_year', e.target.value)} placeholder="e.g. First Year / 2026-27" /></label>
              <label>Previous qualifying examination<input value={form.previous_exam || ''} onChange={(e) => update('previous_exam', e.target.value)} placeholder="e.g. Class 12 CBSE / Semester 2" /></label>
              <label>Marks / Percentage (0–100)<input type="number" step="0.1" min="0" max="100" value={form.marks_percentage ?? ''} onChange={(e) => update('marks_percentage', e.target.value)} placeholder="e.g. 86.5" /></label>
              <label>CGPA (0–10, optional)<input type="number" step="0.01" min="0" max="10" value={form.cgpa ?? ''} onChange={(e) => update('cgpa', e.target.value)} placeholder="e.g. 8.4" /></label>
            </div>
          )}

          {step === 3 && (
            <div className="form-grid">
              <label>Annual family income (INR)<input type="number" min="0" value={form.family_income_annual ?? ''} onChange={(e) => update('family_income_annual', e.target.value)} placeholder="e.g. 380000" /></label>
              <label>Family income range
                <select value={form.family_income_range || ''} onChange={(e) => update('family_income_range', e.target.value)}>
                  <option value="">Select range</option>
                  <option value="Below ₹1,00,000">Below ₹1,00,000</option>
                  <option value="₹1,00,000 – ₹2,50,000">₹1,00,000 – ₹2,50,000</option>
                  <option value="₹2,50,000 – ₹4,50,000">₹2,50,000 – ₹4,50,000</option>
                  <option value="₹4,50,000 – ₹8,00,000">₹4,50,000 – ₹8,00,000</option>
                  <option value="Above ₹8,00,000">Above ₹8,00,000</option>
                </select>
              </label>
              <label>Category (only where relevant)
                <select value={form.category || ''} onChange={(e) => update('category', e.target.value)}>
                  <option value="">Select category</option>
                  <option value="General">General</option>
                  <option value="OBC">OBC</option>
                  <option value="EBC">EBC</option>
                  <option value="DNT">DNT</option>
                  <option value="SC">SC</option>
                  <option value="ST">ST</option>
                  <option value="EWS">EWS</option>
                </select>
              </label>
              <label>Domicile state
                <select value={form.domicile_state || ''} onChange={(e) => update('domicile_state', e.target.value)}>
                  <option value="">Select domicile state</option>
                  {STATES.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </label>
              <label>Minority status (optional)
                <select value={form.minority_status || ''} onChange={(e) => update('minority_status', e.target.value)}>
                  <option value="">Not specified</option>
                  <option value="None">None</option>
                  <option value="Muslim">Muslim</option>
                  <option value="Christian">Christian</option>
                  <option value="Sikh">Sikh</option>
                  <option value="Buddhist">Buddhist</option>
                  <option value="Jain">Jain</option>
                  <option value="Parsi">Parsi</option>
                </select>
              </label>
              <label className="check-label" style={{ alignSelf: 'end', paddingBottom: 10 }}>
                <input type="checkbox" checked={Boolean(form.first_generation_learner)} onChange={(e) => update('first_generation_learner', e.target.checked)} />
                First-generation learner
              </label>
            </div>
          )}

          {step === 4 && (
            <>
              <div className="inline-alert alert-info">
                <ShieldCheck size={16} /> These fields are optional and protected. Only provide disability or bank details when relevant to a scholarship you are preparing. Full account numbers are not required here.
              </div>
              <div className="form-grid">
                <label className="check-label">
                  <input type="checkbox" checked={Boolean(form.disability_status)} onChange={(e) => update('disability_status', e.target.checked)} />
                  Voluntarily declare benchmark disability (for accessibility scholarships)
                </label>
                <label>Disability percentage (if applicable)<input type="number" min="0" max="100" value={form.disability_percentage ?? ''} onChange={(e) => update('disability_percentage', e.target.value)} placeholder="e.g. 40" /></label>
                <label>Bank account holder name<input value={form.bank_account_holder || ''} onChange={(e) => update('bank_account_holder', e.target.value)} /></label>
                <label>Bank name<input value={form.bank_name || ''} onChange={(e) => update('bank_name', e.target.value)} /></label>
                <label>Account last 4 digits (reference only)<input maxLength={4} value={form.bank_account_last4 || ''} onChange={(e) => update('bank_account_last4', e.target.value)} placeholder="1234" /></label>
                <label>Bank IFSC code<input value={form.bank_ifsc || ''} onChange={(e) => update('bank_ifsc', e.target.value.toUpperCase())} placeholder="SBIN0000001" /></label>
                <label className="span-2">Additional notes<textarea rows={2} value={form.extra_notes || ''} onChange={(e) => update('extra_notes', e.target.value)} placeholder="Any other scholarship-specific context" /></label>
              </div>
            </>
          )}

          {step === 5 && (
            <div className="review-grid">
              <div>
                <h4>Personal</h4>
                <p><b>Name:</b> {form.full_name || '—'}</p>
                <p><b>State / District:</b> {form.state || '—'} / {form.district || '—'}</p>
                <p><b>Phone:</b> {form.phone || '—'}</p>
                <p><b>Gender:</b> {form.gender || 'Not specified'}</p>
              </div>
              <div>
                <h4>Academic</h4>
                <p><b>Level:</b> {form.education_level || '—'}</p>
                <p><b>Course:</b> {form.course || '—'}</p>
                <p><b>Institution:</b> {form.institution || '—'}</p>
                <p><b>Marks / CGPA:</b> {form.marks_percentage ?? '—'}% {form.cgpa ? `/ ${form.cgpa} CGPA` : ''}</p>
              </div>
              <div>
                <h4>Financial & Eligibility</h4>
                <p><b>Annual income:</b> {form.family_income_annual ? `₹${Number(form.family_income_annual).toLocaleString('en-IN')}` : '—'}</p>
                <p><b>Category:</b> {form.category || '—'}</p>
                <p><b>Domicile:</b> {form.domicile_state || '—'}</p>
                <p><b>Minority:</b> {form.minority_status || 'Not specified'}</p>
              </div>
            </div>
          )}

          <div className="wizard-actions">
            <button type="button" className="btn btn-outline btn-small" disabled={step === 1} onClick={() => setStep(step - 1)}>
              <ArrowLeft size={15} /> Previous
            </button>
            <div className="btn-row">
              <button type="button" className="btn btn-outline btn-small" disabled={saving} onClick={() => saveDraft(step)}>
                <Save size={15} /> {saving ? 'Saving...' : 'Save draft'}
              </button>
              {step < 5 ? (
                <button type="button" className="btn btn-primary btn-small" disabled={saving} onClick={() => saveDraft(step + 1, 'Step saved.')}>
                  Save & continue <ArrowRight size={15} />
                </button>
              ) : (
                <button type="button" className="btn btn-primary btn-small" disabled={saving} onClick={handleSubmitProfile}>
                  <Check size={15} /> {saving ? 'Submitting...' : 'Save & complete profile'}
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
      eyebrow="MY PROFILE"
      title="Student Profile"
      subtitle="Your single reusable profile powers eligibility assessments and application readiness."
      actions={<Link className="btn btn-primary btn-small" to="/student/profile-setup">Edit profile</Link>}
    >
      {loading ? <LoadingState /> : error ? <ErrorState message={error} /> : profile && (
        <div className="panel">
          <div className="profile-header">
            <div className="profile-avatar">
              {(profile.full_name || 'S').split(/\s+/).map((x) => x[0]).join('').slice(0, 2).toUpperCase()}
            </div>
            <div>
              <h3>{profile.full_name || 'Student'}</h3>
              <p className="muted">{profile.contact_email} · {profile.state || 'State not set'}</p>
              <div style={{ display: 'flex', gap: 8, marginTop: 8, alignItems: 'center' }}>
                <StatusPill status={profile.is_submitted ? 'Submitted' : 'Draft'} />
                <span className="pill-subtle">{profile.completion_percent}% complete</span>
                {profile.updated_at && <small className="muted">Updated {formatDate(profile.updated_at)}</small>}
              </div>
            </div>
          </div>

          <div className="progress wide-progress" style={{ margin: '18px 0' }}>
            <i style={{ width: `${profile.completion_percent}%` }} />
          </div>

          {profile.missing_fields?.length > 0 && (
            <div className="inline-alert alert-info">
              Missing core fields (used in eligibility rules): <b>{profile.missing_fields.join(', ')}</b>
            </div>
          )}

          <div className="review-grid" style={{ marginTop: 20 }}>
            <div>
              <h4>Personal Details</h4>
              <p><b>DOB:</b> {profile.date_of_birth || '—'}</p>
              <p><b>Phone:</b> {profile.phone || '—'}</p>
              <p><b>District:</b> {profile.district || '—'}</p>
              <p><b>Gender:</b> {profile.gender || 'Not specified'}</p>
            </div>
            <div>
              <h4>Academic Details</h4>
              <p><b>Level:</b> {profile.education_level || '—'}</p>
              <p><b>Course:</b> {profile.course || '—'}</p>
              <p><b>Institution:</b> {profile.institution || '—'}</p>
              <p><b>Marks / CGPA:</b> {profile.marks_percentage ?? '—'}% {profile.cgpa ? `/ ${profile.cgpa}` : ''}</p>
            </div>
            <div>
              <h4>Eligibility Details</h4>
              <p><b>Family income:</b> {profile.family_income_annual ? `₹${Number(profile.family_income_annual).toLocaleString('en-IN')}` : '—'}</p>
              <p><b>Category:</b> {profile.category || '—'}</p>
              <p><b>Domicile:</b> {profile.domicile_state || '—'}</p>
              <p><b>Minority:</b> {profile.minority_status || 'Not specified'}</p>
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
      notify('Settings saved.')
    } catch (err) {
      notify(err.message, 'error')
    } finally {
      setSaving(false)
    }
  }

  const changePw = async (e) => {
    e.preventDefault()
    if (pw.new_password !== pw.confirm) {
      notify('New passwords do not match.', 'error')
      return
    }
    try {
      await apiRequest('/api/auth/change-password', {
        method: 'POST',
        body: { current_password: pw.current_password, new_password: pw.new_password },
      })
      setPw({ current_password: '', new_password: '', confirm: '' })
      notify('Password updated successfully.')
    } catch (err) {
      notify(err.message, 'error')
    }
  }

  return (
    <WorkspaceShell type="student" eyebrow="PREFERENCES" title="Settings" subtitle="Manage your account details, notification preferences, and password.">
      <div className="dashboard-grid lower-grid">
        <form className="panel form-panel" onSubmit={savePrefs}>
          <h3>Account & Notifications</h3>
          <label>Full name<input value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} /></label>
          <label>Phone<input type="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></label>
          <label className="check-label">
            <input type="checkbox" checked={form.email_notifications_enabled} onChange={(e) => setForm({ ...form, email_notifications_enabled: e.target.checked })} />
            Receive email notification alerts (when SMTP is enabled)
          </label>
          <label className="check-label">
            <input type="checkbox" checked={form.deadline_reminders_enabled} onChange={(e) => setForm({ ...form, deadline_reminders_enabled: e.target.checked })} />
            In-app upcoming deadline reminders
          </label>
          <button className="btn btn-primary btn-small" disabled={saving}><Save size={15} /> Save preferences</button>
        </form>

        <form className="panel form-panel" onSubmit={changePw}>
          <h3>Change Password</h3>
          <label>Current password<input type="password" required value={pw.current_password} onChange={(e) => setPw({ ...pw, current_password: e.target.value })} /></label>
          <label>New password (min. 8 chars)<input type="password" required value={pw.new_password} onChange={(e) => setPw({ ...pw, new_password: e.target.value })} /></label>
          <label>Confirm new password<input type="password" required value={pw.confirm} onChange={(e) => setPw({ ...pw, confirm: e.target.value })} /></label>
          <button className="btn btn-outline btn-small"><Bell size={15} /> Update password</button>
        </form>
      </div>
    </WorkspaceShell>
  )
}

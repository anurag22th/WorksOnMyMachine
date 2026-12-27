import React, { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { ArrowRight, Eye, EyeOff, GraduationCap, Info } from 'lucide-react'
import { apiRequest } from '../api/client'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'
import { EMAIL_ERROR, PHONE_ERROR, isValidEmail, isValidPhone } from '../utils/validation'
import { t } from '../i18n'
import { LanguageSwitcher } from '../context/LanguageContext'

function AuthShell({ children }) {
  return (
    <div className="auth-shell">
      <div className="auth-art">
        <Link to="/" className="brand brand-white">
          <span className="brand-icon"><GraduationCap /></span>
          <span><b>{t('ScholarOne')}</b><small>{t('Your Scholarship Companion')}</small></span>
        </Link>
        <div>
          <span className="eyebrow">{t('ONE PROFILE. MULTIPLE OPPORTUNITIES.')}</span>
          <h1>{t('Big dreams.')}<br /><em>{t('Clear next steps.')}</em></h1>
          <p>{t('Discover scholarships, verify eligibility transparently, keep documents private, and track every application honestly.')}</p>
        </div>
        <div className="auth-art-footer">{t('Discover · Check Eligibility · Prepare · Track')}</div>
      </div>
      <div className="auth-panel">
        <div className="auth-top">
          <LanguageSwitcher />
          <Link className="back-home" to="/">{t('← Back to home')}</Link>
        </div>
        <div className="auth-form">{children}</div>
      </div>
    </div>
  )
}

export function LoginPage() {
  const { login } = useAuth()
  const { notify } = useToast()
  const nav = useNavigate()
  const location = useLocation()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPw, setShowPw] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')
    setSubmitting(true)
    try {
      const user = await login(email, password)
      notify(t('Welcome back, {name}!', { name: user.full_name }))
      const target = location.state?.from || (user.role === 'admin' ? '/admin/dashboard' : user.role === 'developer' ? '/developer' : '/student/dashboard')
      nav(target, { replace: true })
    } catch (err) {
      setError(err.message)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <AuthShell>
      <span className="eyebrow">{t('WELCOME BACK')}</span>
      <h2>{t('Log in')}</h2>
      <p>{t('Continue your scholarship journey where you left off.')}</p>
      {error && <div className="inline-alert alert-error">{error}</div>}
      <form onSubmit={handleSubmit}>
        <label>
          {t('Email address')}
          <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder={t('you@example.com')} autoComplete="email" />
        </label>
        <label>
          {t('Password')}
          <div className="password-wrap">
            <input type={showPw ? 'text' : 'password'} required value={password} onChange={(e) => setPassword(e.target.value)} placeholder={t('Enter password')} autoComplete="current-password" />
            <button type="button" className="pw-toggle" onClick={() => setShowPw(!showPw)} aria-label={t('Toggle password visibility')}>
              {showPw ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          </div>
        </label>
        <div className="form-row">
          <span />
          <Link to="/forgot-password">{t('Forgot password?')}</Link>
        </div>
        <button className="btn btn-primary btn-full" disabled={submitting}>
          {submitting ? t('Logging in...') : t('Log in')} <ArrowRight size={16} />
        </button>
      </form>

      <div className="demo-box">
        <b><Info size={14} />{t(' Seeded local demo accounts')}</b>
        <div className="demo-btns">
          <button type="button" onClick={() => { setEmail('student@scholarone.demo'); setPassword('Student@123') }}>{t('Student')}</button>
          <button type="button" onClick={() => { setEmail('admin@scholarone.demo'); setPassword('Admin@1234') }}>{t('Admin')}</button>
          <button type="button" onClick={() => { setEmail('developer@scholarone.demo'); setPassword('Dev@12345') }}>{t('Developer')}</button>
        </div>
      </div>

      <div className="auth-switch">{t('New to ScholarOne? ')}<Link to="/register">{t('Create a student account')}</Link></div>
    </AuthShell>
  )
}

export function RegisterPage() {
  const { register } = useAuth()
  const { notify } = useToast()
  const nav = useNavigate()
  const [form, setForm] = useState({ full_name: '', email: '', phone: '', password: '', confirm: '' })
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')
    if (!isValidEmail(form.email)) {
      setError(EMAIL_ERROR)
      return
    }
    if (form.phone.trim() && !isValidPhone(form.phone)) {
      setError(PHONE_ERROR)
      return
    }
    if (form.password.length < 8) {
      setError(t('Password must be at least 8 characters long.'))
      return
    }
    if (form.password !== form.confirm) {
      setError(t('Passwords do not match.'))
      return
    }
    setSubmitting(true)
    try {
      await register({
        full_name: form.full_name,
        email: form.email,
        phone: form.phone || undefined,
        password: form.password,
      })
      notify(t('Account created! Let’s set up your reusable student profile.'))
      nav('/student/profile-setup', { replace: true })
    } catch (err) {
      setError(err.message)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <AuthShell>
      <span className="eyebrow">{t('STUDENT REGISTRATION')}</span>
      <h2>{t('Create your account')}</h2>
      <p>{t('Build one profile and unlock transparent eligibility checks.')}</p>
      {error && <div className="inline-alert alert-error">{error}</div>}
      <form onSubmit={handleSubmit}>
        <label>{t('Full name')}<input required value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} placeholder={t('Your full name')} /></label>
        <label>{t('Email address')}<input type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder={t('you@example.com')} /></label>
        <label>{t('Mobile number (optional)')}<input type="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="+91-..." /></label>
        <label>{t('Password (min. 8 characters)')}<input type="password" required value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} placeholder={t('Create a strong password')} /></label>
        <label>{t('Confirm password')}<input type="password" required value={form.confirm} onChange={(e) => setForm({ ...form, confirm: e.target.value })} placeholder={t('Re-enter password')} /></label>
        <button className="btn btn-primary btn-full" disabled={submitting}>
          {submitting ? t('Creating account...') : t('Create account')} <ArrowRight size={16} />
        </button>
      </form>
      <div className="auth-switch">{t('Already have an account? ')}<Link to="/login">{t('Log in')}</Link></div>
    </AuthShell>
  )
}

export function ForgotPasswordPage() {
  const nav = useNavigate()
  const [email, setEmail] = useState('')
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')
    setSubmitting(true)
    try {
      const data = await apiRequest('/api/auth/forgot-password', { method: 'POST', body: { email } })
      setResult(data)
    } catch (err) {
      setError(err.message)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <AuthShell>
      <span className="eyebrow">{t('ACCOUNT RECOVERY')}</span>
      <h2>{t('Forgot password')}</h2>
      <p>{t('Enter your registered email address to request a 6-digit reset code.')}</p>
      {error && <div className="inline-alert alert-error">{error}</div>}
      {result ? (
        <div className="inline-alert alert-info">
          <p style={{ margin: 0 }}>{result.message}</p>
          {result.dev_otp && (
            <p style={{ marginTop: 10 }}>
              <b>{result.dev_notice}</b><br />
              {t('Reset Code: ')}<code className="otp-code">{result.dev_otp}</code>
            </p>
          )}
          <button
            className="btn btn-primary btn-small"
            style={{ marginTop: 12 }}
            onClick={() => nav('/reset-password', { state: { email, otp: result.dev_otp || '' } })}
          >
            {t('Enter reset code ')}<ArrowRight size={15} />
          </button>
        </div>
      ) : (
        <form onSubmit={handleSubmit}>
          <label>{t('Registered email')}<input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder={t('you@example.com')} /></label>
          <button className="btn btn-primary btn-full" disabled={submitting}>
            {submitting ? t('Generating code...') : t('Send reset code')} <ArrowRight size={16} />
          </button>
        </form>
      )}
      <div className="auth-switch">{t('Remembered your password? ')}<Link to="/login">{t('Log in')}</Link></div>
    </AuthShell>
  )
}

export function ResetPasswordPage() {
  const location = useLocation()
  const nav = useNavigate()
  const { notify } = useToast()
  const [email, setEmail] = useState(location.state?.email || '')
  const [otp, setOtp] = useState(location.state?.otp || '')
  const [newPassword, setNewPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')
    if (newPassword !== confirm) {
      setError(t('Passwords do not match.'))
      return
    }
    setSubmitting(true)
    try {
      await apiRequest('/api/auth/reset-password', {
        method: 'POST',
        body: { email, otp, new_password: newPassword },
      })
      notify(t('Password reset! Please log in with your new password.'))
      nav('/login', { replace: true })
    } catch (err) {
      setError(err.message)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <AuthShell>
      <span className="eyebrow">{t('RESET PASSWORD')}</span>
      <h2>{t('Set a new password')}</h2>
      <p>{t('Enter your 6-digit reset code and choose a new password.')}</p>
      {error && <div className="inline-alert alert-error">{error}</div>}
      <form onSubmit={handleSubmit}>
        <label>{t('Email address')}<input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        <label>{t('6-digit reset code')}<input required maxLength={6} value={otp} onChange={(e) => setOtp(e.target.value)} placeholder="123456" /></label>
        <label>{t('New password (min. 8 chars)')}<input type="password" required value={newPassword} onChange={(e) => setNewPassword(e.target.value)} /></label>
        <label>{t('Confirm new password')}<input type="password" required value={confirm} onChange={(e) => setConfirm(e.target.value)} /></label>
        <button className="btn btn-primary btn-full" disabled={submitting}>
          {submitting ? t('Updating...') : t('Reset password')} <ArrowRight size={16} />
        </button>
      </form>
      <div className="auth-switch"><Link to="/login">{t('Back to login')}</Link></div>
    </AuthShell>
  )
}

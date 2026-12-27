import React, { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { ArrowRight, Eye, EyeOff, GraduationCap, Info } from 'lucide-react'
import { apiRequest } from '../api/client'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'
import { EMAIL_ERROR, PHONE_ERROR, isValidEmail, isValidPhone } from '../utils/validation'

function AuthShell({ children }) {
  return (
    <div className="auth-shell">
      <div className="auth-art">
        <Link to="/" className="brand brand-white">
          <span className="brand-icon"><GraduationCap /></span>
          <span><b>ScholarOne</b><small>Your Scholarship Companion</small></span>
        </Link>
        <div>
          <span className="eyebrow">ONE PROFILE. MULTIPLE OPPORTUNITIES.</span>
          <h1>Big dreams.<br /><em>Clear next steps.</em></h1>
          <p>Discover scholarships, verify eligibility transparently, keep documents private, and track every application honestly.</p>
        </div>
        <div className="auth-art-footer">Discover · Check Eligibility · Prepare · Track</div>
      </div>
      <div className="auth-panel">
        <Link className="back-home" to="/">← Back to home</Link>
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
      notify(`Welcome back, ${user.full_name}!`)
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
      <span className="eyebrow">WELCOME BACK</span>
      <h2>Log in</h2>
      <p>Continue your scholarship journey where you left off.</p>
      {error && <div className="inline-alert alert-error">{error}</div>}
      <form onSubmit={handleSubmit}>
        <label>
          Email address
          <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" autoComplete="email" />
        </label>
        <label>
          Password
          <div className="password-wrap">
            <input type={showPw ? 'text' : 'password'} required value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Enter password" autoComplete="current-password" />
            <button type="button" className="pw-toggle" onClick={() => setShowPw(!showPw)} aria-label="Toggle password visibility">
              {showPw ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          </div>
        </label>
        <div className="form-row">
          <span />
          <Link to="/forgot-password">Forgot password?</Link>
        </div>
        <button className="btn btn-primary btn-full" disabled={submitting}>
          {submitting ? 'Logging in...' : 'Log in'} <ArrowRight size={16} />
        </button>
      </form>

      <div className="demo-box">
        <b><Info size={14} /> Seeded local demo accounts</b>
        <div className="demo-btns">
          <button type="button" onClick={() => { setEmail('student@scholarone.demo'); setPassword('Student@123') }}>Student</button>
          <button type="button" onClick={() => { setEmail('admin@scholarone.demo'); setPassword('Admin@1234') }}>Admin</button>
          <button type="button" onClick={() => { setEmail('developer@scholarone.demo'); setPassword('Dev@12345') }}>Developer</button>
        </div>
      </div>

      <div className="auth-switch">New to ScholarOne? <Link to="/register">Create a student account</Link></div>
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
      setError('Password must be at least 8 characters long.')
      return
    }
    if (form.password !== form.confirm) {
      setError('Passwords do not match.')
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
      notify('Account created! Let’s set up your reusable student profile.')
      nav('/student/profile-setup', { replace: true })
    } catch (err) {
      setError(err.message)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <AuthShell>
      <span className="eyebrow">STUDENT REGISTRATION</span>
      <h2>Create your account</h2>
      <p>Build one profile and unlock transparent eligibility checks.</p>
      {error && <div className="inline-alert alert-error">{error}</div>}
      <form onSubmit={handleSubmit}>
        <label>Full name<input required value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} placeholder="Your full name" /></label>
        <label>Email address<input type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="you@example.com" /></label>
        <label>Mobile number (optional)<input type="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="+91-..." /></label>
        <label>Password (min. 8 characters)<input type="password" required value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} placeholder="Create a strong password" /></label>
        <label>Confirm password<input type="password" required value={form.confirm} onChange={(e) => setForm({ ...form, confirm: e.target.value })} placeholder="Re-enter password" /></label>
        <button className="btn btn-primary btn-full" disabled={submitting}>
          {submitting ? 'Creating account...' : 'Create account'} <ArrowRight size={16} />
        </button>
      </form>
      <div className="auth-switch">Already have an account? <Link to="/login">Log in</Link></div>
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
      <span className="eyebrow">ACCOUNT RECOVERY</span>
      <h2>Forgot password</h2>
      <p>Enter your registered email address to request a 6-digit reset code.</p>
      {error && <div className="inline-alert alert-error">{error}</div>}
      {result ? (
        <div className="inline-alert alert-info">
          <p style={{ margin: 0 }}>{result.message}</p>
          {result.dev_otp && (
            <p style={{ marginTop: 10 }}>
              <b>{result.dev_notice}</b><br />
              Reset Code: <code className="otp-code">{result.dev_otp}</code>
            </p>
          )}
          <button
            className="btn btn-primary btn-small"
            style={{ marginTop: 12 }}
            onClick={() => nav('/reset-password', { state: { email, otp: result.dev_otp || '' } })}
          >
            Enter reset code <ArrowRight size={15} />
          </button>
        </div>
      ) : (
        <form onSubmit={handleSubmit}>
          <label>Registered email<input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" /></label>
          <button className="btn btn-primary btn-full" disabled={submitting}>
            {submitting ? 'Generating code...' : 'Send reset code'} <ArrowRight size={16} />
          </button>
        </form>
      )}
      <div className="auth-switch">Remembered your password? <Link to="/login">Log in</Link></div>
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
      setError('Passwords do not match.')
      return
    }
    setSubmitting(true)
    try {
      await apiRequest('/api/auth/reset-password', {
        method: 'POST',
        body: { email, otp, new_password: newPassword },
      })
      notify('Password reset! Please log in with your new password.')
      nav('/login', { replace: true })
    } catch (err) {
      setError(err.message)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <AuthShell>
      <span className="eyebrow">RESET PASSWORD</span>
      <h2>Set a new password</h2>
      <p>Enter your 6-digit reset code and choose a new password.</p>
      {error && <div className="inline-alert alert-error">{error}</div>}
      <form onSubmit={handleSubmit}>
        <label>Email address<input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        <label>6-digit reset code<input required maxLength={6} value={otp} onChange={(e) => setOtp(e.target.value)} placeholder="123456" /></label>
        <label>New password (min. 8 chars)<input type="password" required value={newPassword} onChange={(e) => setNewPassword(e.target.value)} /></label>
        <label>Confirm new password<input type="password" required value={confirm} onChange={(e) => setConfirm(e.target.value)} /></label>
        <button className="btn btn-primary btn-full" disabled={submitting}>
          {submitting ? 'Updating...' : 'Reset password'} <ArrowRight size={16} />
        </button>
      </form>
      <div className="auth-switch"><Link to="/login">Back to login</Link></div>
    </AuthShell>
  )
}

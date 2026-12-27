// Mirrors the rules in backend/schemas.py
const EMAIL_RE = /^[A-Za-z0-9._%+'-]+@(?:[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?\.)+[A-Za-z]{2,}$/

export const EMAIL_ERROR = 'Please enter a valid email address, such as you@example.com.'

export const isValidEmail = (value) => EMAIL_RE.test(value.trim())

const PHONE_RE = /^(?:\+91|0)?[6-9]\d{9}$/

export const PHONE_ERROR = 'Please enter a valid 10-digit Indian mobile number (+91 is optional).'

export const isValidPhone = (value) => PHONE_RE.test(value.replace(/[\s-]/g, ''))

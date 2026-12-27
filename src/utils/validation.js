// Mirrors the rules in backend/schemas.py
const EMAIL_RE = /^[A-Za-z0-9._%+'-]+@(?:[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?\.)+[A-Za-z]{2,}$/

export const EMAIL_ERROR = 'Please enter a valid email address, such as you@example.com.'

export const isValidEmail = (value) => EMAIL_RE.test(value.trim())

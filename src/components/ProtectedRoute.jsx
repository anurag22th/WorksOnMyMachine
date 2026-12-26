import React from 'react'
import { Link, Navigate, useLocation } from 'react-router-dom'
import { ShieldAlert } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { LoadingState } from './UI'

export default function ProtectedRoute({ children, allowedRoles }) {
  const { user, loading } = useAuth()
  const location = useLocation()

  if (loading) {
    return (
      <div className="full-center">
        <LoadingState message="Checking session..." />
      </div>
    )
  }

  if (!user) {
    return <Navigate to="/login" state={{ from: location.pathname }} replace />
  }

  if (allowedRoles && !allowedRoles.includes(user.role)) {
    const home = user.role === 'admin' ? '/admin/dashboard' : user.role === 'developer' ? '/developer' : '/student/dashboard'
    return (
      <div className="not-found">
        <ShieldAlert size={44} />
        <h1>Access restricted</h1>
        <p>Your account role (<b>{user.role}</b>) does not have permission to open this workspace.</p>
        <Link className="btn btn-primary" to={home}>Go to your workspace</Link>
      </div>
    )
  }

  return children
}

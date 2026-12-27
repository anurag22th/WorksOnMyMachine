import React, { useEffect, useState } from 'react'
import { Link, NavLink, useNavigate } from 'react-router-dom'
import {
  ArrowRight, Award, Bell, BookOpen, CalendarDays, ChartNoAxesCombined,
  ChevronDown, ChevronRight, CircleHelp, Code2, Compass, FileCheck2,
  FileText, GraduationCap, KeyRound, LayoutDashboard, LogOut, Menu,
  PanelLeftClose, PanelLeftOpen, PlugZap, Search, Settings, ShieldCheck,
  Sparkles, UserRound, Users, X,
} from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'
import { apiRequest } from '../api/client'
import { t } from '../i18n'
import { LanguageSwitcher } from '../context/LanguageContext'

const publicLinks = [
  ['About', '/about'],
  ['How It Works', '/how-it-works'],
  ['Explore Scholarships', '/scholarships'],
  ['Developers', '/developer'],
]

const sidebarGroups = {
  student: [
    ['Dashboard', '/student/dashboard', LayoutDashboard],
    ['Discover Scholarships', '/student/discover', Compass],
    ['Eligibility Check', '/student/eligibility', ShieldCheck],
    ['My Documents', '/student/documents', FileText],
    ['My Applications', '/student/applications', FileCheck2],
    ['Deadlines & Calendar', '/student/calendar', CalendarDays],
    ['Notifications', '/student/notifications', Bell],
    ['AI Assistant', '/student/assistant', Sparkles],
    ['Achievements', '/student/achievements', Award],
    ['My Profile', '/student/profile', UserRound],
    ['Settings', '/student/settings', Settings],
  ],
  admin: [
    ['Overview', '/admin/dashboard', LayoutDashboard],
    ['Scholarships', '/admin/scholarships', BookOpen],
    ['Students', '/admin/students', Users],
    ['Application Reviews', '/admin/reviews', FileCheck2],
    ['Institute Deadlines', '/admin/deadlines', CalendarDays],
    ['Notifications', '/admin/notifications', Bell],
    ['Portal Integrations', '/admin/integrations', PlugZap],
    ['Reports & Analytics', '/admin/reports', ChartNoAxesCombined],
  ],
  developer: [
    ['Overview', '/developer', Code2],
    ['API Documentation', '/developer/docs', BookOpen],
    ['API Keys', '/developer/keys', KeyRound],
    ['API Playground', '/developer/playground', Code2],
    ['Sandbox Adapters', '/developer/sandbox', ShieldCheck],
    ['Integration Guide', '/developer/guide', CircleHelp],
  ],
}

export function Header() {
  const [open, setOpen] = useState(false)
  const { user } = useAuth()
  const homeUrl = user?.role === 'admin' ? '/admin/dashboard' : user?.role === 'developer' ? '/developer' : '/student/dashboard'

  return (
    <header className="site-header">
      <Link className="brand" to="/">
        <span className="brand-icon"><GraduationCap size={24} /></span>
        <span><b>{t('ScholarOne')}</b><small>{t('Your Scholarship Companion')}</small></span>
      </Link>
      <nav className="desktop-nav">
        {publicLinks.map(([name, path]) => (
          <NavLink key={path} to={path}>{t(name)}</NavLink>
        ))}
      </nav>
      <div className="header-actions">
        <LanguageSwitcher />
        {user ? (
          <Link className="btn btn-primary btn-small" to={homeUrl}>
            {t('Open workspace ')}<ArrowRight size={15} />
          </Link>
        ) : (
          <>
            <Link className="login-link" to="/login">{t('Log in')}</Link>
            <Link className="btn btn-primary btn-small" to="/register">
              {t('Get started ')}<ArrowRight size={15} />
            </Link>
          </>
        )}
      </div>
      <button className="mobile-menu" onClick={() => setOpen(!open)} aria-label={t('Toggle navigation')}>
        {open ? <X /> : <Menu />}
      </button>
      {open && (
        <div className="mobile-nav">
          <LanguageSwitcher />
          {publicLinks.map(([name, path]) => (
            <Link key={path} to={path} onClick={() => setOpen(false)}>{t(name)}</Link>
          ))}
          {user ? (
            <Link to={homeUrl} onClick={() => setOpen(false)}>{t('Open workspace')}</Link>
          ) : (
            <>
              <Link to="/login" onClick={() => setOpen(false)}>{t('Log in')}</Link>
              <Link to="/register" onClick={() => setOpen(false)}>{t('Get started')}</Link>
            </>
          )}
        </div>
      )}
    </header>
  )
}

export function Footer() {
  return (
    <footer className="footer">
      <div className="footer-grid">
        <div>
          <Link className="brand brand-white" to="/">
            <span className="brand-icon"><GraduationCap size={22} /></span>
            <span><b>{t('ScholarOne')}</b><small>{t('Your Scholarship Companion')}</small></span>
          </Link>
          <p className="footer-note">
            {t('One Student Profile. Multiple Opportunities. Clear Next Steps. Always verify final rules and submit applications directly on official scholarship portals.')}
          </p>
        </div>
        <div>
          <h4>{t('Platform')}</h4>
          <Link to="/scholarships">{t('Explore Scholarships')}</Link>
          <Link to="/how-it-works">{t('How It Works')}</Link>
          <Link to="/about">{t('About & Transparency')}</Link>
        </div>
        <div>
          <h4>{t('Access')}</h4>
          <Link to="/register">{t('Student Registration')}</Link>
          <Link to="/login">{t('Log In')}</Link>
          <Link to="/developer">{t('Developer Portal')}</Link>
        </div>
        <div>
          <h4>{t('Contact & Notice')}</h4>
          <span>{t('Support: support@scholarone.local')}</span>
          <span>{t('Live gov portal APIs require official authorization.')}</span>
          <small>{t('© 2026 ScholarOne')}</small>
        </div>
      </div>
    </footer>
  )
}

export function WorkspaceShell({ type, title, subtitle, eyebrow, actions, children }) {
  const { user, logout } = useAuth()
  const { notify } = useToast()
  const nav = useNavigate()
  const [menuOpen, setMenuOpen] = useState(false)
  const [collapsed, setCollapsed] = useState(false)
  const [unread, setUnread] = useState(0)

  const items = sidebarGroups[type] || sidebarGroups.student

  useEffect(() => {
    if (user && type === 'student') {
      apiRequest('/api/notifications')
        .then((d) => setUnread(d.unread_count || 0))
        .catch(() => {})
    }
  }, [user, type, title])

  const initials = (user?.full_name || 'S')
    .split(/\s+/)
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase()

  const handleLogout = async () => {
    await logout()
    notify(t('You have been logged out.'))
    nav('/login')
  }

  const profileTarget = type === 'student' ? '/student/profile' : type === 'admin' ? '/admin/dashboard' : '/developer'

  return (
    <div className={`workspace ${collapsed ? 'sidebar-collapsed' : ''}`}>
      <aside className={`sidebar ${menuOpen ? 'sidebar-open' : ''}`}>
        <div className="sidebar-brand-row">
          <Link className="brand" to="/">
            <span className="brand-icon"><GraduationCap size={22} /></span>
            {!collapsed && (
              <span>
                <b>{t('ScholarOne')}</b>
                <small>{type === 'student' ? t('Student space') : type === 'admin' ? t('Admin console') : t('Developer portal')}</small>
              </span>
            )}
          </Link>
          <button
            className="collapse-btn"
            onClick={() => setCollapsed(!collapsed)}
            aria-label={collapsed ? t('Expand sidebar') : t('Collapse sidebar')}
            title={collapsed ? t('Expand sidebar') : t('Collapse sidebar')}
          >
            {collapsed ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}
          </button>
        </div>

        {!collapsed && <div className="side-label">{t(`${type.toUpperCase()} MENU`)}</div>}
        <nav className="side-nav">
          {items.map(([label, path, Icon]) => (
            <NavLink
              key={path}
              to={path}
              end={path === '/developer'}
              className={({ isActive }) => `side-link ${isActive ? 'active' : ''}`}
              onClick={() => setMenuOpen(false)}
              title={collapsed ? t(label) : undefined}
            >
              <Icon size={18} />
              {!collapsed && <span>{t(label)}</span>}
              {!collapsed && label === 'Notifications' && unread > 0 && (
                <span className="nav-count">{unread}</span>
              )}
            </NavLink>
          ))}
        </nav>

        <div className="sidebar-bottom">
          <Link className="side-link" to="/" title={t('Back to website')}>
            <ArrowRight size={17} />
            {!collapsed && <span>{t('Back to website')}</span>}
          </Link>
          {user ? (
            <button className="side-link side-link-btn" onClick={handleLogout} title={t('Log out')}>
              <LogOut size={17} />
              {!collapsed && <span>{t('Log out')}</span>}
            </button>
          ) : (
            <Link className="side-link" to="/login" title={t('Log in')}>
              <LogOut size={17} />
              {!collapsed && <span>{t('Log in')}</span>}
            </Link>
          )}
        </div>
      </aside>

      {menuOpen && <div className="sidebar-backdrop" onClick={() => setMenuOpen(false)} />}

      <main className="workspace-main">
        <header className="workspace-header">
          <div className="header-left-group">
            <button className="mobile-menu workspace-menu" onClick={() => setMenuOpen(!menuOpen)} aria-label={t('Toggle menu')}>
              <Menu size={20} />
            </button>
            <div className="breadcrumb">
              <span>{t('ScholarOne')}</span>
              <ChevronRight size={14} />
              <b>{title}</b>
            </div>
          </div>
          <div className="workspace-header-actions">
            <LanguageSwitcher />
            {type === 'student' && (
              <Link className="icon-button notif-btn" to="/student/notifications" aria-label={t('Notifications')}>
                <Bell size={18} />
                {unread > 0 && <span className="notif-dot-badge" />}
              </Link>
            )}
            <Link className="profile-pill" to={profileTarget}>
              <span>{initials}</span>
              <div className="pill-text">
                <b>{user?.full_name || t('Guest')}</b>
                <small>{t(user?.role || 'visitor')}</small>
              </div>
              <ChevronDown size={14} />
            </Link>
          </div>
        </header>

        <div className="workspace-content">
          <div className="page-heading">
            <div>
              {eyebrow && <span className="eyebrow">{eyebrow}</span>}
              <h1>{title}</h1>
              {subtitle && <p>{subtitle}</p>}
            </div>
            <div className="heading-actions">
              {actions || (type === 'student' && (
                <Link className="btn btn-primary btn-small" to="/student/discover">
                  <Search size={15} />{t(' Find scholarships')}
                </Link>
              ))}
            </div>
          </div>
          {children}
        </div>
      </main>
    </div>
  )
}

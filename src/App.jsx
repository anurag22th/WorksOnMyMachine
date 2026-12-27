import React from 'react'
import { Link, Navigate, Route, Routes } from 'react-router-dom'
import { GraduationCap } from 'lucide-react'
import ProtectedRoute from './components/ProtectedRoute'
import {
  AboutPage, HowItWorksPage, LandingPage, PublicScholarshipDetailPage, PublicScholarshipsPage,
} from './pages/PublicPages'
import { ForgotPasswordPage, LoginPage, RegisterPage, ResetPasswordPage } from './pages/AuthPages'
import StudentDashboardPage from './pages/StudentDashboard'
import { ProfileSetupPage, StudentProfilePage, StudentSettingsPage } from './pages/StudentProfile'
import {
  DiscoverScholarshipsPage, EligibilityAssessmentPage, StudentScholarshipDetailPage,
} from './pages/StudentScholarships'
import { DocumentPreviewPage, DocumentsVaultPage, DocumentUploadPage } from './pages/StudentDocuments'
import {
  ApplicationDetailsPage, ApplicationReadinessPage, MyApplicationsPage,
} from './pages/StudentApplications'
import {
  AchievementsPage, AssistantPage, CalendarPage, NotificationsPage, ReminderFormPage,
} from './pages/StudentTools'
import {
  AdminDashboardPage, AdminIntegrationsPage, AdminNotificationsPage, AdminReportsPage,
  AdminScholarshipsPage, AdminStudentsPage, ScholarshipEditorPage,
} from './pages/AdminPages'
import { AdminDeadlinesPage } from './pages/AdminDeadlinePages'
import { AdminReviewDetailPage, AdminReviewsPage } from './pages/AdminReviewPages'
import {
  ApiDocsPage, ApiKeysPage, ApiPlaygroundPage, DeveloperOverviewPage,
  IntegrationGuidePage, SandboxPage,
} from './pages/DeveloperPages'
import { useLanguage } from './context/LanguageContext'
import { t } from './i18n'

function NotFound() {
  return (
    <div className="not-found">
      <GraduationCap size={44} />
      <h1>{t('We couldn’t find that page.')}</h1>
      <p>{t('The link may have moved or no longer exists.')}</p>
      <Link className="btn btn-primary" to="/">{t('Back to home')}</Link>
    </div>
  )
}

export default function App() {
  useLanguage() // re-render every page when the language changes

  return (
    <Routes>
      {/* Public Website */}
      <Route path="/" element={<LandingPage />} />
      <Route path="/about" element={<AboutPage />} />
      <Route path="/how-it-works" element={<HowItWorksPage />} />
      <Route path="/scholarships" element={<PublicScholarshipsPage />} />
      <Route path="/scholarships/:id" element={<PublicScholarshipDetailPage />} />

      {/* Authentication */}
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />
      <Route path="/forgot-password" element={<ForgotPasswordPage />} />
      <Route path="/reset-password" element={<ResetPasswordPage />} />

      {/* Student Workspace (Protected) */}
      <Route path="/student" element={<Navigate to="/student/dashboard" replace />} />
      <Route path="/student/dashboard" element={<ProtectedRoute allowedRoles={['student', 'admin']}><StudentDashboardPage /></ProtectedRoute>} />
      <Route path="/student/profile-setup" element={<ProtectedRoute allowedRoles={['student', 'admin']}><ProfileSetupPage /></ProtectedRoute>} />
      <Route path="/student/profile" element={<ProtectedRoute allowedRoles={['student', 'admin']}><StudentProfilePage /></ProtectedRoute>} />
      <Route path="/student/settings" element={<ProtectedRoute allowedRoles={['student', 'admin']}><StudentSettingsPage /></ProtectedRoute>} />
      <Route path="/student/discover" element={<ProtectedRoute allowedRoles={['student', 'admin']}><DiscoverScholarshipsPage /></ProtectedRoute>} />
      <Route path="/student/scholarships/:id" element={<ProtectedRoute allowedRoles={['student', 'admin']}><StudentScholarshipDetailPage /></ProtectedRoute>} />
      <Route path="/student/scholarship-details" element={<Navigate to="/student/discover" replace />} />
      <Route path="/student/eligibility" element={<ProtectedRoute allowedRoles={['student', 'admin']}><EligibilityAssessmentPage /></ProtectedRoute>} />
      <Route path="/student/documents" element={<ProtectedRoute allowedRoles={['student', 'admin']}><DocumentsVaultPage /></ProtectedRoute>} />
      <Route path="/student/upload" element={<ProtectedRoute allowedRoles={['student', 'admin']}><DocumentUploadPage /></ProtectedRoute>} />
      <Route path="/student/document-preview/:id" element={<ProtectedRoute allowedRoles={['student', 'admin']}><DocumentPreviewPage /></ProtectedRoute>} />
      <Route path="/student/readiness/:scholarshipId" element={<ProtectedRoute allowedRoles={['student', 'admin']}><ApplicationReadinessPage /></ProtectedRoute>} />
      <Route path="/student/readiness" element={<Navigate to="/student/discover" replace />} />
      <Route path="/student/applications" element={<ProtectedRoute allowedRoles={['student', 'admin']}><MyApplicationsPage /></ProtectedRoute>} />
      <Route path="/student/applications/:id" element={<ProtectedRoute allowedRoles={['student', 'admin']}><ApplicationDetailsPage /></ProtectedRoute>} />
      <Route path="/student/notifications" element={<ProtectedRoute allowedRoles={['student', 'admin']}><NotificationsPage /></ProtectedRoute>} />
      <Route path="/student/calendar" element={<ProtectedRoute allowedRoles={['student', 'admin']}><CalendarPage /></ProtectedRoute>} />
      <Route path="/student/reminder" element={<ProtectedRoute allowedRoles={['student', 'admin']}><ReminderFormPage /></ProtectedRoute>} />
      <Route path="/student/assistant" element={<ProtectedRoute allowedRoles={['student', 'admin']}><AssistantPage /></ProtectedRoute>} />
      <Route path="/student/achievements" element={<ProtectedRoute allowedRoles={['student', 'admin']}><AchievementsPage /></ProtectedRoute>} />

      {/* Admin Console (Server & Client RBAC Protected) */}
      <Route path="/admin" element={<Navigate to="/admin/dashboard" replace />} />
      <Route path="/admin/dashboard" element={<ProtectedRoute allowedRoles={['admin']}><AdminDashboardPage /></ProtectedRoute>} />
      <Route path="/admin/scholarships" element={<ProtectedRoute allowedRoles={['admin']}><AdminScholarshipsPage /></ProtectedRoute>} />
      <Route path="/admin/scholarship-editor" element={<ProtectedRoute allowedRoles={['admin']}><ScholarshipEditorPage /></ProtectedRoute>} />
      <Route path="/admin/scholarship-editor/:id" element={<ProtectedRoute allowedRoles={['admin']}><ScholarshipEditorPage /></ProtectedRoute>} />
      <Route path="/admin/reviews" element={<ProtectedRoute allowedRoles={['admin']}><AdminReviewsPage /></ProtectedRoute>} />
      <Route path="/admin/reviews/:id" element={<ProtectedRoute allowedRoles={['admin']}><AdminReviewDetailPage /></ProtectedRoute>} />
      <Route path="/admin/deadlines" element={<ProtectedRoute allowedRoles={['admin']}><AdminDeadlinesPage /></ProtectedRoute>} />
      <Route path="/admin/students" element={<ProtectedRoute allowedRoles={['admin']}><AdminStudentsPage /></ProtectedRoute>} />
      <Route path="/admin/notifications" element={<ProtectedRoute allowedRoles={['admin']}><AdminNotificationsPage /></ProtectedRoute>} />
      <Route path="/admin/integrations" element={<ProtectedRoute allowedRoles={['admin']}><AdminIntegrationsPage /></ProtectedRoute>} />
      <Route path="/admin/reports" element={<ProtectedRoute allowedRoles={['admin']}><AdminReportsPage /></ProtectedRoute>} />

      {/* Developer Portal */}
      <Route path="/developer" element={<DeveloperOverviewPage />} />
      <Route path="/developer/docs" element={<ApiDocsPage />} />
      <Route path="/developer/keys" element={<ApiKeysPage />} />
      <Route path="/developer/playground" element={<ApiPlaygroundPage />} />
      <Route path="/developer/sandbox" element={<SandboxPage />} />
      <Route path="/developer/guide" element={<IntegrationGuidePage />} />

      <Route path="*" element={<NotFound />} />
    </Routes>
  )
}

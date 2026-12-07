import React from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { ToastProvider } from './components/ui'
import { AuthProvider, getRoleHomePath, useAuth } from './context/AuthContext'
import { AppLayout } from './components/layout/AppLayout'
import { ProtectedRoute } from './components/layout/ProtectedRoute'

import LoginPage from './pages/auth/LoginPage'
import StudentsPage from './pages/admin/StudentsPage'
import LecturersPage from './pages/admin/LecturersPage'
import CoursesPage from './pages/admin/CoursesPage'
import SemestersPage from './pages/admin/SemestersPage'
import KrsSettingsPage from './pages/admin/KrsSettingsPage'
import ClassesPage from './pages/admin/ClassesPage'
import TranscriptMonitorPage from './pages/admin/TranscriptMonitorPage'
import AuditLogsPage from './pages/admin/AuditLogsPage'
import FacultiesPage from './pages/admin/FacultiesPage'
import StudyProgramsPage from './pages/admin/StudyProgramsPage'
import BillingSettingsPage from './pages/admin/BillingSettingsPage'

import KrsPage from './pages/student/KrsPage'
import StudyPlanPage from './pages/student/StudyPlanPage'
import AssignmentsPage from './pages/student/AssignmentsPage'
import SchedulePage from './pages/student/SchedulePage'
import AttendancePage from './pages/student/AttendancePage'
import TranscriptPage from './pages/student/TranscriptPage'
import BillingPage from './pages/student/BillingPage'
import SemesterRegistrationPage from './pages/student/SemesterRegistrationPage'
import AccountProfilePage from './pages/AccountProfilePage'
import AccountPasswordPage from './pages/AccountPasswordPage'

import LecturerClassesPage from './pages/lecturer/LecturerClassesPage'
import LecturerAssignmentsPage from './pages/lecturer/LecturerAssignmentsPage'
import LecturerClassDetailPage from './pages/lecturer/LecturerClassDetailPage'

function RootRedirect() {
  const { user, loading } = useAuth()
  if (loading) return null
  if (!user) return <Navigate to="/login" replace />
  return <Navigate to={getRoleHomePath(user.role)} replace />
}

function RoleShell({ role, children }) {
  return (
    <ProtectedRoute role={role}>
      <AppLayout>{children}</AppLayout>
    </ProtectedRoute>
  )
}

export function App() {
  return (
    <BrowserRouter>
      <ToastProvider>
        <AuthProvider>
          <Routes>
            <Route path="/login" element={<LoginPage />} />

            {/* Admin routes */}
            <Route path="/admin/billing" element={<RoleShell role="admin"><BillingSettingsPage /></RoleShell>} />
            <Route path="/admin/krs-settings" element={<RoleShell role="admin"><KrsSettingsPage /></RoleShell>} />
            <Route
              path="/admin/faculties"
              element={
                <RoleShell role="admin">
                  <FacultiesPage />
                </RoleShell>
              }
            />
            <Route
              path="/admin/study-programs"
              element={
                <RoleShell role="admin">
                  <StudyProgramsPage />
                </RoleShell>
              }
            />
            <Route
              path="/admin/students"
              element={
                <RoleShell role="admin">
                  <StudentsPage />
                </RoleShell>
              }
            />
            <Route
              path="/admin/lecturers"
              element={
                <RoleShell role="admin">
                  <LecturersPage />
                </RoleShell>
              }
            />
            <Route
              path="/admin/courses"
              element={
                <RoleShell role="admin">
                  <CoursesPage />
                </RoleShell>
              }
            />
            <Route
              path="/admin/semesters"
              element={
                <RoleShell role="admin">
                  <SemestersPage />
                </RoleShell>
              }
            />
            <Route
              path="/admin/classes"
              element={
                <RoleShell role="admin">
                  <ClassesPage />
                </RoleShell>
              }
            />
            <Route
              path="/admin/transcripts"
              element={
                <RoleShell role="admin">
                  <TranscriptMonitorPage />
                </RoleShell>
              }
            />
            <Route
              path="/admin/audit-logs"
              element={
                <RoleShell role="admin">
                  <AuditLogsPage />
                </RoleShell>
              }
            />

            {/* Student routes */}
            <Route path="/student/semester-registration" element={<RoleShell role="student"><SemesterRegistrationPage /></RoleShell>} />
            <Route path="/student/billing" element={<RoleShell role="student"><BillingPage /></RoleShell>} />
            <Route
              path="/student/krs"
              element={
                <RoleShell role="student">
                  <KrsPage />
                </RoleShell>
              }
            />
            <Route
              path="/student/study-plan"
              element={
                <RoleShell role="student">
                  <StudyPlanPage />
                </RoleShell>
              }
            />
            <Route
              path="/student/assignments"
              element={
                <RoleShell role="student">
                  <AssignmentsPage />
                </RoleShell>
              }
            />
            <Route
              path="/student/schedule"
              element={
                <RoleShell role="student">
                  <SchedulePage />
                </RoleShell>
              }
            />
            <Route
              path="/student/attendance"
              element={
                <RoleShell role="student">
                  <AttendancePage />
                </RoleShell>
              }
            />
            <Route
              path="/student/transcript"
              element={
                <RoleShell role="student">
                  <TranscriptPage />
                </RoleShell>
              }
            />
            <Route
              path="/student/profile"
              element={
                <RoleShell role="student">
                  <AccountProfilePage basePath="/student" />
                </RoleShell>
              }
            />
            <Route
              path="/student/profile/password"
              element={
                <RoleShell role="student">
                  <AccountPasswordPage basePath="/student" />
                </RoleShell>
              }
            />

            <Route
              path="/lecturer/profile"
              element={
                <RoleShell role="lecturer">
                  <AccountProfilePage basePath="/lecturer" />
                </RoleShell>
              }
            />
            <Route
              path="/lecturer/profile/password"
              element={
                <RoleShell role="lecturer">
                  <AccountPasswordPage basePath="/lecturer" />
                </RoleShell>
              }
            />

            {/* Lecturer routes */}
            <Route
              path="/lecturer/classes"
              element={
                <RoleShell role="lecturer">
                  <LecturerClassesPage />
                </RoleShell>
              }
            />
            <Route
              path="/lecturer/attendance"
              element={
                <RoleShell role="lecturer">
                  <LecturerClassesPage view="attendance" />
                </RoleShell>
              }
            />
            <Route
              path="/lecturer/grades"
              element={
                <RoleShell role="lecturer">
                  <LecturerClassesPage view="grades" />
                </RoleShell>
              }
            />
            <Route
              path="/lecturer/assignments"
              element={
                <RoleShell role="lecturer">
                  <LecturerAssignmentsPage />
                </RoleShell>
              }
            />
            <Route
              path="/lecturer/classes/:classId/attendance"
              element={
                <RoleShell role="lecturer">
                  <LecturerClassDetailPage />
                </RoleShell>
              }
            />
            <Route
              path="/lecturer/classes/:classId/grades"
              element={
                <RoleShell role="lecturer">
                  <LecturerClassDetailPage />
                </RoleShell>
              }
            />
            <Route
              path="/lecturer/classes/:classId"
              element={
                <RoleShell role="lecturer">
                  <LecturerClassDetailPage />
                </RoleShell>
              }
            />

            <Route path="/" element={<RootRedirect />} />
            <Route path="*" element={<RootRedirect />} />
          </Routes>
        </AuthProvider>
      </ToastProvider>
    </BrowserRouter>
  )
}

export default App

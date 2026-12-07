import { lazy, Suspense, type ReactNode } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router';
import { Spinner } from './components/ui/States';
import { useAuth } from './context/AuthContext';
import AdminLayout from './layouts/AdminLayout';
import StudentLayout from './layouts/StudentLayout';
import LandingPage from './pages/LandingPage';
import NotFoundPage from './pages/NotFoundPage';

const StudentLoginPage = lazy(() => import('./pages/StudentLoginPage'));
const PrivacyPage = lazy(() => import('./pages/PrivacyPage'));
const ConsentForm = lazy(() => import('./pages/PrivacyPage').then((m) => ({ default: m.ConsentForm })));
const AdminLoginPage = lazy(() => import('./pages/AdminLoginPage'));
const SetupPage = lazy(() => import('./pages/SetupPage'));
const RecoverPage = lazy(() => import('./pages/RecoverPage'));
const CityHome = lazy(() => import('./features/student/CityHome'));
const SubjectPage = lazy(() => import('./features/student/SubjectPage'));
const LessonPage = lazy(() => import('./features/student/LessonPage'));
const PathPage = lazy(() => import('./features/student/PathPage'));
const PassportPage = lazy(() => import('./features/student/PassportPage'));
const MentorPage = lazy(() => import('./features/student/MentorPage'));
const GamesPage = lazy(() => import('./features/student/GamesPage'));
const GamePlayPage = lazy(() => import('./features/student/GamePlayPage'));
const BooksPage = lazy(() => import('./features/student/BooksPage'));
const BookReaderPage = lazy(() => import('./features/student/BookReaderPage'));
const LabsPage = lazy(() => import('./features/student/LabsPage'));
const LabPage = lazy(() => import('./features/student/LabPage'));
const RecitationsList = lazy(() => import('./features/student/RecitePage').then((m) => ({ default: m.RecitationsList })));
const RecitationPage = lazy(() => import('./features/student/RecitePage').then((m) => ({ default: m.RecitationPage })));
const ReturnPage = lazy(() => import('./features/student/support/ReturnPage'));
const SafeCorner = lazy(() => import('./features/student/support/SafeCorner'));
const AdventureMap = lazy(() => import('./features/student/AdventureMap'));
const JournalPage = lazy(() => import('./features/student/support/CarePages').then((m) => ({ default: m.JournalPage })));
const ReadingPage = lazy(() => import('./features/student/support/CarePages').then((m) => ({ default: m.ReadingPage })));
const ClassDashboard = lazy(() => import('./features/admin/ClassDashboard'));
const AdminTools = lazy(() => import('./features/admin/AdminTools'));
const CareGuide = lazy(() => import('./features/admin/CareGuide'));
const TeacherGuide = lazy(() => import('./features/admin/TeacherGuide'));
const ImpactReport = lazy(() => import('./features/admin/ClassReports').then((m) => ({ default: m.ImpactReport })));
const WeeklyPlanReport = lazy(() => import('./features/admin/ClassReports').then((m) => ({ default: m.WeeklyPlanReport })));
const HomeCardsReport = lazy(() => import('./features/admin/ClassReports').then((m) => ({ default: m.HomeCardsReport })));
const LevelCheckPage = lazy(() => import('./features/admin/LevelCheck'));
const ParentMessagesPage = lazy(() => import('./features/admin/ParentMessages'));
const StoriesAdmin = lazy(() => import('./features/admin/StoriesAdmin'));
const ClassDevicesPage = lazy(() => import('./features/admin/ClassDevices'));
const StoriesPage = lazy(() => import('./features/student/StoriesPage'));
const StoryReader = lazy(() => import('./features/student/StoriesPage').then((m) => ({ default: m.StoryReader })));
const AdminDashboard = lazy(() => import('./features/admin/AdminDashboard'));
const AdminStudents = lazy(() => import('./features/admin/AdminStudents'));
const AdminContent = lazy(() => import('./features/admin/AdminContent'));
const AdminLogs = lazy(() => import('./features/admin/AdminLogs'));
const AdminSettings = lazy(() => import('./features/admin/AdminSettings'));

/** Client-side guard for navigation only - the backend enforces every permission again. */
function RequireRole({ role, children }: { role: 'student' | 'admin'; children: ReactNode }) {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <Spinner />;
  if (!user) return <Navigate to={role === 'admin' ? '/admin/login' : '/login'} replace state={{ from: location.pathname }} />;
  if (user.role !== role) return <Navigate to={user.role === 'admin' ? '/admin' : '/app'} replace />;
  return <>{children}</>;
}

export default function App() {
  return (
    <Suspense fallback={<Spinner />}>
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route path="/login" element={<StudentLoginPage />} />
        <Route path="/privacy" element={<PrivacyPage />} />
        <Route path="/privacy/consent" element={<ConsentForm />} />
        <Route path="/admin/login" element={<AdminLoginPage />} />
        <Route path="/setup" element={<SetupPage />} />
        <Route path="/admin/recover" element={<RecoverPage />} />
        <Route
          path="/app"
          element={
            <RequireRole role="student">
              <StudentLayout />
            </RequireRole>
          }
        >
          <Route index element={<CityHome />} />
          <Route path="subjects/:id" element={<SubjectPage />} />
          <Route path="lessons/:id" element={<LessonPage />} />
          <Route path="path" element={<PathPage />} />
          <Route path="passport" element={<PassportPage />} />
          <Route path="mentor" element={<MentorPage />} />
          <Route path="games" element={<GamesPage />} />
          <Route path="games/:id" element={<GamePlayPage />} />
          <Route path="books" element={<BooksPage />} />
          <Route path="books/:id" element={<BookReaderPage />} />
          <Route path="labs" element={<LabsPage />} />
          <Route path="labs/:id" element={<LabPage />} />
          <Route path="recite" element={<RecitationsList />} />
          <Route path="recite/:id" element={<RecitationPage />} />
          <Route path="return" element={<ReturnPage />} />
          <Route path="calm" element={<SafeCorner />} />
          <Route path="journal" element={<JournalPage />} />
          <Route path="adventure" element={<AdventureMap />} />
          <Route path="reading" element={<ReadingPage />} />
          <Route path="stories" element={<StoriesPage />} />
          <Route path="stories/:id" element={<StoryReader />} />
        </Route>
        <Route
          path="/admin"
          element={
            <RequireRole role="admin">
              <AdminLayout />
            </RequireRole>
          }
        >
          <Route index element={<AdminDashboard />} />
          <Route path="students" element={<AdminStudents />} />
          <Route path="class" element={<ClassDashboard />} />
          <Route path="class/impact" element={<ImpactReport />} />
          <Route path="class/plan" element={<WeeklyPlanReport />} />
          <Route path="class/home" element={<HomeCardsReport />} />
          <Route path="class/levels" element={<LevelCheckPage />} />
          <Route path="class/parents" element={<ParentMessagesPage />} />
          <Route path="class/devices" element={<ClassDevicesPage />} />
          <Route path="stories" element={<StoriesAdmin />} />
          <Route path="tools" element={<AdminTools />} />
          <Route path="guide" element={<CareGuide />} />
          <Route path="help" element={<TeacherGuide />} />
          <Route path="content" element={<AdminContent />} />
          <Route path="logs" element={<AdminLogs />} />
          <Route path="settings" element={<AdminSettings />} />
        </Route>
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </Suspense>
  );
}

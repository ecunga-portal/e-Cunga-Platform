import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext.tsx';
import { FlashProvider } from './context/FlashContext.tsx';
import { I18nProvider } from './i18n/I18nContext.tsx';
import ProtectedRoute from './components/ProtectedRoute.tsx';
import RoleHomeRedirect from './components/RoleHomeRedirect.tsx';
import MainLayout from './layouts/MainLayout.tsx';
import AuthSplitLayout from './layouts/AuthSplitLayout.tsx';
import AuthShowcase from './components/auth/AuthShowcase.tsx';
import AppShell from './layouts/AppShell.tsx';
import HomePage from './pages/public/HomePage.tsx';
import PricingPage from './pages/public/PricingPage.tsx';
import AboutPage from './pages/public/AboutPage.tsx';
import ContactPage from './pages/public/ContactPage.tsx';
import LegalNoticePage from './pages/public/LegalNoticePage.tsx';
import LoginPage from './pages/auth/LoginPage.tsx';
import RegisterPage from './pages/auth/RegisterPage.tsx';
import ForgotPasswordPage from './pages/auth/ForgotPasswordPage.tsx';
import ResetPasswordPage from './pages/auth/ResetPasswordPage.tsx';
import ActivateAccountPage from './pages/auth/ActivateAccountPage.tsx';
import OAuthCallbackPage from './pages/auth/OAuthCallbackPage.tsx';
import RoleDashboard from './pages/app/RoleDashboard.tsx';
import EcosystemDetailPage from './pages/public/EcosystemDetailPage.tsx';
import ThemeDocumentSync from './components/ThemeDocumentSync.tsx';

function AppNotFound() {
  return <Navigate to="/" replace />;
}

export default function App() {
  return (
    <AuthProvider>
      <FlashProvider>
      <I18nProvider>
      <BrowserRouter>
        <ThemeDocumentSync />
        <Routes>
          <Route element={<MainLayout />}>
            <Route index element={<HomePage />} />
            <Route path="pricing" element={<PricingPage />} />
            <Route path="about" element={<AboutPage />} />
            <Route path="contact" element={<ContactPage />} />
            <Route path="privacy" element={<LegalNoticePage doc="privacy" />} />
            <Route path="terms" element={<LegalNoticePage doc="terms" />} />
            <Route path="cookies" element={<LegalNoticePage doc="cookies" />} />
            <Route path="security" element={<LegalNoticePage doc="security" />} />
            <Route path="ecosystem/:id" element={<EcosystemDetailPage />} />
          </Route>

          <Route path="auth/callback" element={<OAuthCallbackPage />} />

          <Route path="login" element={<AuthSplitLayout aside={<AuthShowcase />} />}>
            <Route index element={<LoginPage />} />
          </Route>

          <Route path="register/*" element={<RegisterPage />} />

          <Route path="forgot-password" element={<AuthSplitLayout />}>
            <Route index element={<ForgotPasswordPage />} />
          </Route>

          <Route path="reset-password" element={<AuthSplitLayout />}>
            <Route index element={<ResetPasswordPage />} />
          </Route>

          <Route path="activate-account" element={<AuthSplitLayout />}>
            <Route index element={<ActivateAccountPage />} />
          </Route>

          <Route path="app" element={<ProtectedRoute />}>
            <Route index element={<RoleHomeRedirect />} />
            <Route path=":role/:segment" element={<AppShell />}>
              <Route index element={<RoleDashboard />} />
            </Route>
          </Route>

          <Route path="*" element={<AppNotFound />} />
        </Routes>
      </BrowserRouter>
      </I18nProvider>
      </FlashProvider>
    </AuthProvider>
  );
}

import { useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { setSession } from '../../api/client.ts';
import { useI18n } from '../../i18n/I18nContext.tsx';
import AuthSplitLayout from '../../layouts/AuthSplitLayout.tsx';
import form from '../../components/auth/AuthForm.module.css';
import styles from './OAuthCallbackPage.module.css';

/**
 * Google/Microsoft OAuth redirects here with ?token= (see server finishOAuth).
 * Store JWT in session (same as email login) and hard-navigate so Auth bootstraps cleanly.
 * A clerk gets ?department= instead and chooses today's department on sign-in first.
 */
export default function OAuthCallbackPage() {
  const { t } = useI18n();
  const [params] = useSearchParams();
  const navigate = useNavigate();

  useEffect(() => {
    const token = params.get('token');
    const departmentToken = params.get('department');
    const error = params.get('error');
    if (departmentToken) {
      // Passed in history state, so the token doesn't stay in the address bar.
      navigate('/login', { replace: true, state: { departmentToken } });
      return;
    }
    if (token) {
      setSession(token, null);
      // location.replace drops sessionStorage in this flow, so /app loads signed out.
      // assign keeps the session. Clear the token from this history entry first so Back does not reopen it.
      window.history.replaceState({}, document.title, window.location.pathname);
      window.location.assign(`${window.location.origin}/app`);
      return;
    }
    if (error) {
      navigate(`/login?error=${encodeURIComponent(error)}`, { replace: true });
      return;
    }
    navigate('/login', { replace: true });
  }, [params, navigate]);

  return (
    <AuthSplitLayout>
      <div className={styles.status} role="status">
        <span className={`${form.spinner} ${styles.spinner}`} aria-hidden />
        <p className={form.wait}>{t('auth.oauthSigningIn')}</p>
      </div>
    </AuthSplitLayout>
  );
}

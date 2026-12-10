import { Link } from 'react-router-dom';
import { useI18n } from '../../i18n/I18nContext.tsx';
import styles from './InviteHeaderLink.module.css';

/** Header link for invited staff and suppliers who still need to set a password. */
export default function InviteHeaderLink() {
  const { t } = useI18n();
  return (
    <p className={styles.text}>
      <span className={styles.prompt}>{t('auth.inviteHeaderPrompt')} </span>
      <Link to="/activate-account">{t('auth.activateAccountLink')}</Link>
    </p>
  );
}

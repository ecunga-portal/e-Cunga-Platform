import { useI18n } from '../../i18n/I18nContext.tsx';
import { TEAM, type TeamMember } from './teamMembers.ts';
import styles from './AboutPage.module.css';

function initials(name: string) {
  const words = name.trim().split(/\s+/);
  const first = words[0]?.[0] ?? '';
  const last = words.length > 1 ? words[words.length - 1][0] : '';
  return (first + last).toUpperCase();
}

/* The LinkedIn logo mark (filled square with "in"), recognisable at a glance */
function LinkedInLogo() {
  return (
    <svg viewBox="0 0 24 24" width={22} height={22} fill="currentColor" aria-hidden>
      <path d="M20.45 20.45h-3.56v-5.57c0-1.33-.02-3.04-1.85-3.04-1.85 0-2.14 1.45-2.14 2.94v5.67H9.35V9h3.41v1.56h.05c.48-.9 1.64-1.85 3.37-1.85 3.6 0 4.27 2.37 4.27 5.46v6.28ZM5.34 7.43a2.06 2.06 0 1 1 0-4.13 2.06 2.06 0 0 1 0 4.13ZM7.12 20.45H3.56V9h3.56v11.45ZM22.23 0H1.77C.79 0 0 .77 0 1.73v20.54C0 23.23.79 24 1.77 24h20.45c.98 0 1.78-.77 1.78-1.73V1.73C24 .77 23.2 0 22.22 0Z" />
    </svg>
  );
}

function TeamCard({ member }: { member: TeamMember }) {
  const { t } = useI18n();

  return (
    <li className={`${styles.member} ${styles.reveal}`}>
      <div className={styles.memberHead}>
        {member.photo ? (
          <img className={styles.portrait} src={member.photo} alt="" width={72} height={72} loading="lazy" decoding="async" />
        ) : (
          <span className={styles.portrait} aria-hidden>
            {initials(member.name)}
          </span>
        )}
        <div className={styles.memberId}>
          <h3 className={styles.memberName}>{member.name}</h3>
          <p className={styles.memberRole}>{t(`aboutPage.team.${member.id}Role`)}</p>
        </div>
      </div>
      <blockquote className={styles.memberQuote}>
        <p>“{t(`aboutPage.team.${member.id}Quote`)}”</p>
      </blockquote>
      <p className={styles.memberBio}>{t(`aboutPage.team.${member.id}Bio`)}</p>
      {member.linkedin && (
        <a
          className={styles.memberLink}
          href={member.linkedin}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={t('aboutPage.team.linkedinLabel', { name: member.name })}
        >
          <LinkedInLogo />
        </a>
      )}
    </li>
  );
}

/* Meet the team: one card per person, three per row: a small round photo (or initials) beside the name and role, their quote, a short bio and, at the bottom, an optional LinkedIn link */
export default function AboutTeam() {
  const { t } = useI18n();
  if (TEAM.length === 0) return null;

  return (
    <section className={`${styles.section} ${styles.sectionWarm}`} aria-labelledby="about-team">
      <div className={styles.inner}>
        <header className={styles.sectionHead}>
          <h2 id="about-team" className={styles.h2}>
            {t('aboutPage.team.title')}
          </h2>
          <p className={styles.muted}>{t('aboutPage.team.lead')}</p>
        </header>
        <ul className={styles.team}>
          {TEAM.map((m) => (
            <TeamCard key={m.id} member={m} />
          ))}
        </ul>
      </div>
    </section>
  );
}

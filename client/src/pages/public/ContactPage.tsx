import { useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ApiError, apiFetch } from '../../api/client.ts';
import AuthIntro from '../../components/auth/AuthIntro.tsx';
import SelectMenu from '../../components/auth/SelectMenu.tsx';
import { CONTACT } from '../../components/site/contactInfo.ts';
import SiteIcon from '../../components/site/SiteIcon.tsx';
import { useI18n } from '../../i18n/I18nContext.tsx';
import form from '../../components/auth/AuthForm.module.css';
import styles from './ContactPage.module.css';

/*
 * Contact (/contact): no hero band and no single big card. On the warm page,
 * the title and three small contact cards (email, call or WhatsApp, where we
 * are) sit on the left and the form has its own card on the right; phones
 * show the title, the form, then the cards. The form starts with what the visitor wants (book a demo, ask a
 * question, get support); `?topic=demo` preselects it, which is where every
 * "Book a demo" button points. The server takes one message, so the topic is
 * sent as the message's first line for the team's inbox.
 */

const TOPICS = ['demo', 'question', 'support'] as const;
type Topic = (typeof TOPICS)[number];

/** First line of the message the team reads in the admin inbox (not shown to visitors). */
const TOPIC_PREFIX: Record<Topic, string> = {
  demo: '[Demo request]',
  question: '[Question]',
  support: '[Support]',
};

/**
 * The same four industries as sign-up, stored as these English values and
 * shown with the sign-up labels. The server keeps them as free text.
 */
const ORG_TYPES = [
  ['Healthcare', 'healthcare'],
  ['Hotel / hospitality', 'hotel'],
  ['Retail & wholesale', 'retail'],
  ['Government / NGO', 'gov'],
] as const;

type Field = 'firstName' | 'lastName' | 'email' | 'message';
const FIELDS: Field[] = ['firstName', 'lastName', 'email', 'message'];
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const isTopic = (value: string | null): value is Topic => TOPICS.includes(value as Topic);

export default function ContactPage() {
  const { t } = useI18n();
  const [params] = useSearchParams();
  const initialTopic = params.get('topic');

  const [topic, setTopic] = useState<Topic>(isTopic(initialTopic) ? initialTopic : 'question');
  const [values, setValues] = useState<Record<Field, string>>({ firstName: '', lastName: '', email: '', message: '' });
  const [orgType, setOrgType] = useState<string>(ORG_TYPES[0][0]);
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [status, setStatus] = useState<'idle' | 'sending' | 'sent'>('idle');
  const [serverError, setServerError] = useState('');

  const update = (field: Field, value: string) => {
    setValues((v) => ({ ...v, [field]: value }));
    if (errors[field]) setErrors((e) => ({ ...e, [field]: undefined }));
  };

  const validate = () => {
    const next: Partial<Record<Field, string>> = {};
    if (!values.firstName.trim()) next.firstName = t('contact.errFirstName');
    if (!values.lastName.trim()) next.lastName = t('contact.errLastName');
    if (!values.email.trim()) next.email = t('contact.errEmail');
    else if (!EMAIL_RE.test(values.email.trim())) next.email = t('contact.errEmailInvalid');
    if (!values.message.trim()) next.message = t('contact.errMessage');
    return next;
  };

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const next = validate();
    setErrors(next);
    const firstInvalid = FIELDS.find((f) => next[f]);
    if (firstInvalid) {
      document.getElementById(`contact-${firstInvalid}`)?.focus();
      return;
    }

    setStatus('sending');
    setServerError('');
    try {
      await apiFetch('/contact', {
        method: 'POST',
        body: JSON.stringify({
          firstName: values.firstName.trim(),
          lastName: values.lastName.trim(),
          email: values.email.trim(),
          industry: orgType,
          message: `${TOPIC_PREFIX[topic]}\n\n${values.message.trim()}`,
        }),
      });
      setStatus('sent');
    } catch (err) {
      setStatus('idle');
      const msg = err instanceof Error ? err.message : '';
      const offline = msg.includes('Failed to fetch') || msg.includes('NetworkError') || (err instanceof ApiError && err.status === 0);
      setServerError(offline ? t('contact.formNetworkError') : msg || t('contact.formError'));
    }
  }

  const fieldProps = (field: Field) => ({
    id: `contact-${field}`,
    name: field,
    'aria-invalid': errors[field] ? true : undefined,
    'aria-describedby': errors[field] ? `contact-${field}-error` : undefined,
  });

  const fieldError = (field: Field) =>
    errors[field] ? (
      <p id={`contact-${field}-error`} className={form.fieldError}>
        {errors[field]}
      </p>
    ) : null;

  return (
    <div className={styles.page}>
      <div className={styles.layout}>
        <header className={styles.intro}>
          <h1 className={styles.title}>{t('contact.title')}</h1>
          <p className={styles.lead}>{t('contact.lead')}</p>
          <p className={styles.reply}>
            <span className={styles.replyDot} aria-hidden />
            {t('contact.replyTime')}
          </p>
        </header>

        <ul className={styles.cards} aria-label={t('contact.cardsLabel')}>
          <li className={styles.card}>
            <span className={styles.cardIcon}>
              <SiteIcon name="mail" />
            </span>
            <div className={styles.cardBody}>
              <p className={styles.cardLabel}>{t('contact.cardEmail')}</p>
              <a href={`mailto:${CONTACT.email}`} className={styles.cardLink}>
                {CONTACT.email}
              </a>
            </div>
          </li>
          <li className={styles.card}>
            <span className={styles.cardIcon}>
              <SiteIcon name="phone" />
            </span>
            <div className={styles.cardBody}>
              <p className={styles.cardLabel}>{t('contact.cardCall')}</p>
              <a href={CONTACT.phoneHref} className={styles.cardLink}>
                {CONTACT.phone}
              </a>
              <a href={CONTACT.whatsapp} target="_blank" rel="noreferrer" className={styles.cardSub}>
                {t('marketing.footerWhatsapp')} <span aria-hidden>→</span>
              </a>
            </div>
          </li>
          <li className={styles.card}>
            <span className={styles.cardIcon}>
              <SiteIcon name="pin" />
            </span>
            <div className={styles.cardBody}>
              <p className={styles.cardLabel}>{t('contact.cardVisit')}</p>
              <p className={styles.cardValue}>{t('aboutPage.location')}</p>
              <p className={styles.cardMuted}>{t('marketing.footerHours')}</p>
            </div>
          </li>
        </ul>

        <section className={styles.formCard} aria-labelledby="contact-form-title">
          {status === 'sent' ? (
            <div className={styles.sent}>
              <AuthIntro
                icon="check"
                title={t('contact.sentTitle')}
                lead={t('contact.sentLead', { email: values.email.trim() })}
                focusOnMount
              />
              <Link to="/" className={form.outline}>
                {t('contact.sentHome')}
              </Link>
            </div>
          ) : (
            <form className={form.form} onSubmit={handleSubmit} noValidate>
              <div className={form.intro}>
                <h2 id="contact-form-title" className={form.title}>
                  {t('contact.formTitle')}
                </h2>
                <p className={form.lead}>{t('contact.formLead')}</p>
              </div>

              <fieldset className={styles.fieldset}>
                <legend className={form.label}>{t('contact.topicLabel')}</legend>
                <div className={styles.topics}>
                  {TOPICS.map((value) => (
                    <label key={value} className={styles.topic}>
                      <input
                        type="radio"
                        name="topic"
                        value={value}
                        checked={topic === value}
                        onChange={() => setTopic(value)}
                        className={styles.topicInput}
                      />
                      <span className={styles.topicTitle}>{t(`contact.topics.${value}`)}</span>
                      <span className={styles.topicText}>{t(`contact.topics.${value}Text`)}</span>
                    </label>
                  ))}
                </div>
              </fieldset>

              <div className={styles.row}>
                <div className={form.field}>
                  <label htmlFor="contact-firstName" className={form.label}>
                    {t('contact.firstName')}
                  </label>
                  <input
                    {...fieldProps('firstName')}
                    className={form.input}
                    type="text"
                    autoComplete="given-name"
                    value={values.firstName}
                    onChange={(e) => update('firstName', e.target.value)}
                    placeholder={t('auth.phName')}
                  />
                  {fieldError('firstName')}
                </div>
                <div className={form.field}>
                  <label htmlFor="contact-lastName" className={form.label}>
                    {t('contact.lastName')}
                  </label>
                  <input
                    {...fieldProps('lastName')}
                    className={form.input}
                    type="text"
                    autoComplete="family-name"
                    value={values.lastName}
                    onChange={(e) => update('lastName', e.target.value)}
                    placeholder={t('auth.phLast')}
                  />
                  {fieldError('lastName')}
                </div>
              </div>

              <div className={styles.row}>
                <div className={form.field}>
                  <label htmlFor="contact-email" className={form.label}>
                    {t('contact.workEmail')}
                  </label>
                  <input
                    {...fieldProps('email')}
                    className={form.input}
                    type="email"
                    autoComplete="email"
                    value={values.email}
                    onChange={(e) => update('email', e.target.value)}
                    placeholder={t('contact.phEmail')}
                  />
                  {fieldError('email')}
                </div>
                <div className={form.field}>
                  <span id="contact-org-label" className={form.label}>
                    {t('contact.orgType')}
                  </span>
                  <SelectMenu
                    id="contact-org"
                    labelledBy="contact-org-label"
                    value={orgType}
                    onChange={setOrgType}
                    options={ORG_TYPES.map(([value, key]) => ({ value, label: t(`auth.industryLabels.${key}`) }))}
                  />
                </div>
              </div>

              <div className={form.field}>
                <label htmlFor="contact-message" className={form.label}>
                  {t('contact.message')}
                </label>
                <textarea
                  {...fieldProps('message')}
                  className={`${form.input} ${styles.textarea}`}
                  rows={4}
                  value={values.message}
                  onChange={(e) => update('message', e.target.value)}
                  placeholder={t(`contact.topics.${topic}Placeholder`)}
                />
                {fieldError('message')}
              </div>

              {serverError ? (
                <p className={form.alert} role="alert">
                  {serverError}
                </p>
              ) : null}

              <button type="submit" className={form.primary} disabled={status === 'sending'}>
                {status === 'sending' ? t('contact.sending') : t(`contact.topics.${topic}Send`)}
              </button>
            </form>
          )}
        </section>
      </div>
    </div>
  );
}

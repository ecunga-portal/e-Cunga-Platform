import { sendMail } from './transport.js';
import { getPlatformAdminNotifyTargets } from '../platformTenant.service.js';
import User from '../../models/User.js';
import {
  MAIL_PRODUCT_NAME,
  MAIL_FONT_STACK,
  buildEmailDocument,
  clientBaseUrl,
  clientPathUrl,
  emailBulletList,
  emailCredentialBox,
  emailDetailCard,
  emailParagraph,
  escapeHtml,
  mailSubjectPrefix,
  portalOnboardingPaths,
} from './layout.js';

export interface CompanyRegistrationEmailData {
  /** Passed by callers; not shown in the email. */
  companyId?: string | null;
  companyName: string;
  industry?: string | null;
  supervisorName: string;
  supervisorEmail: string;
  registeredAt?: Date | string | null;
}

/** Identifies the company whose supervisors / suppliers are emailed. */
export interface CompanyEmailTarget {
  companyId: string;
  companyName: string;
}

/** A single recipient plus the organization they belong to. */
export interface WorkspaceUserEmailData {
  to: string;
  fullName?: string | null;
  companyName?: string | null;
}

export interface SupervisorDisabledEmailData extends WorkspaceUserEmailData {
  userCountDisabled?: number | null;
}

export interface InviteOtpEmailData {
  to: string;
  fullName?: string | null;
  companyName: string;
  role: string;
  otp: string;
  activateUrl: string;
}

export interface TemporaryPasswordInviteEmailData {
  to: string;
  fullName?: string | null;
  companyName: string;
  role: string;
  temporaryPassword: string;
  /** HTTPS URL of the organization logo (Company.logoUrl). */
  companyLogoUrl?: string | null;
  /** `organization` when a supervisor/facility admin invites into their company; `platform` when ops creates a new tenant on e-Cunga Portal. */
  inviteSource?: 'organization' | 'platform';
}

function humanizeRole(role: string | null | undefined) {
  const r = String(role || '').toLowerCase();
  const labels: Record<string, string> = {
    supervisor: 'Supervisor',
    clerk: 'Inventory clerk',
    accountant: 'Accountant',
    supplier: 'Supplier',
    admin: 'Administrator',
  };
  return labels[r] || (r ? r.charAt(0).toUpperCase() + r.slice(1) : 'Team member');
}

function indefiniteArticle(word: string) {
  const w = String(word || '').trim();
  if (!w) return 'a';
  return /^[aeiou]/i.test(w) ? 'an' : 'a';
}

function roleWelcomeBlurb(role: string | null | undefined) {
  const r = String(role || '').toLowerCase();
  if (r === 'supervisor') {
    return `As a <strong>Supervisor</strong>, you can invite your team, approve requisitions, monitor stock and invoices, and keep procurement on track.`;
  }
  if (r === 'clerk') {
    return `As an <strong>Inventory clerk</strong>, you can record usage, request materials, track expiry, and keep day-to-day stock accurate.`;
  }
  if (r === 'accountant') {
    return `As an <strong>Accountant</strong>, you can work with proforma invoices, payments, and financial monitoring for your organization.`;
  }
  if (r === 'supplier') {
    return `As a <strong>Supplier</strong>, you can respond to buyer requests, share documents, and manage your side of delivery and billing.`;
  }
  return `Your role gives you access to the parts of ${escapeHtml(MAIL_PRODUCT_NAME)} that your organization enabled for you.`;
}

/**
 * Notify Platform Admins about a new company registration
 */
export async function emailNewCompanyRegistrationToAdmins(payload: CompanyRegistrationEmailData) {
  const { companyName, industry, supervisorName, supervisorEmail, registeredAt } = payload;
  
  const targets = await getPlatformAdminNotifyTargets();
  const subject = `${mailSubjectPrefix()} New registration — ${companyName}`;

  const card = emailDetailCard([
    ['Organization', escapeHtml(companyName)],
    ['Industry', escapeHtml(industry || 'Not specified')],
    ['Primary contact', escapeHtml(`${supervisorName} (${supervisorEmail})`)],
    ['Submitted', escapeHtml(registeredAt || new Date().toLocaleString())],
  ]);

  const html = buildEmailDocument({
    preheader: `Review registration: ${companyName}`,
    headline: 'New organization pending review',
    accent: 'neutral',
    bodyHtml: `${emailParagraph(
      `A new organization has submitted details on <strong>${escapeHtml(MAIL_PRODUCT_NAME)}</strong> and is waiting for an administrator to review and activate it.`
    )}${emailParagraph('Open the portal with an administrator account to approve or decline the registration.')}${card}`,
    ctaLabel: `Open ${MAIL_PRODUCT_NAME}`,
    ctaPath: '/login',
    footerLine: `${MAIL_PRODUCT_NAME} · administrator notification`,
    includeForgotPasswordLink: false,
  });

  const base = clientBaseUrl();
  for (const t of targets) {
    await sendMail({ to: t.email, subject, html, text: `New registration: ${companyName}. Review at ${base}/login` });
  }
}

/**
 * Notify Supervisors/Suppliers that their company has been approved
 */
export async function emailUserAccountApproved({ companyId, companyName }: CompanyEmailTarget) {
  const users = await User.find({
    companyId,
    role: { $in: ['supervisor', 'supplier'] },
  })
    .select('email fullName role')
    .lean();

  const subject = `${mailSubjectPrefix()} Account approved — ${companyName}`;
  const cn = escapeHtml(companyName);

  for (const user of users) {
    const isSupplier = user.role === 'supplier';
    const { companySettings, accountSettings } = portalOnboardingPaths(user.role);
    const loginUrl = clientPathUrl('/login');
    const companyUrl = clientPathUrl(companySettings);
    const accountUrl = clientPathUrl(accountSettings);
    const ue = escapeHtml(user.email);

    const html = buildEmailDocument({
      preheader: `Your access for ${companyName} is active`,
      headline: 'Your account is approved',
      accent: 'success',
      bodyHtml: `${emailParagraph(`Hi ${escapeHtml(user.fullName)},`)}
        ${emailParagraph(`Welcome to <strong>${cn}</strong> on <strong>${escapeHtml(MAIL_PRODUCT_NAME)}</strong>.`)}
        ${emailParagraph(
          `Your application has been reviewed and approved. Sign in with <strong>${ue}</strong> and the <strong>password you set when you registered</strong>, or the <strong>temporary password</strong> from your invitation email if your administrator created your account that way. After your first successful sign-in, update your password under <strong>Account settings</strong> if you still use a temporary password.`
        )}
        ${emailParagraph('<strong>Finalize your company profile</strong>')}
        ${emailBulletList([
          `<a href="${escapeHtml(loginUrl)}" style="color:#692751;font-weight:600;">Sign in to ${escapeHtml(MAIL_PRODUCT_NAME)}</a>`,
          `<a href="${escapeHtml(companyUrl)}" style="color:#692751;font-weight:600;">Open company settings</a> — ${
            isSupplier
              ? 'complete your supplier profile, catalog, and contact details for buyers.'
              : 'complete your organization profile, branding, and defaults.'
          }`,
          `<a href="${escapeHtml(accountUrl)}" style="color:#692751;font-weight:600;">Open account settings</a> — change your password and personal preferences.`,
        ])}
        ${emailParagraph(
          isSupplier
            ? `Next: keep your catalog current so buyers can find you and send procurement requests.`
            : `Next: open <strong>Team</strong> to invite clerks and accountants, then review pending approvals and inventory from your dashboard.`
        )}`,
      ctaLabel: `Sign in to ${MAIL_PRODUCT_NAME}`,
      ctaPath: '/login',
      secondaryCtaLabel: 'Forgot password',
      secondaryCtaPath: '/forgot-password',
      footerLine: `${cn} · ${MAIL_PRODUCT_NAME}`,
    });

    const textLines = [
      `Your account for ${companyName} has been approved.`,
      ``,
      `Sign in: ${loginUrl}`,
      `Company settings: ${companyUrl}`,
      `Account settings: ${accountUrl}`,
      `Forgot password: ${clientBaseUrl()}/forgot-password`,
    ];

    await sendMail({
      to: user.email,
      subject,
      html,
      text: textLines.join('\n'),
    });
  }
}

/**
 * Notify the registering supervisor/supplier that their company registration was declined.
 */
/**
 * Notify a user that their portal account was removed by an administrator.
 */
export async function emailWorkspaceUserDeleted({ to, fullName, companyName }: WorkspaceUserEmailData) {
  const name = escapeHtml(String(fullName || 'there').trim() || 'there');
  const org = escapeHtml(String(companyName || 'your organization').trim() || 'your organization');
  const base = clientBaseUrl();
  const subject = `${mailSubjectPrefix()} Your account access has been removed`;

  const html = buildEmailDocument({
    preheader: `Access removed for ${companyName || 'your organization'}`,
    headline: 'Account removed',
    accent: 'danger',
    bodyHtml: `${emailParagraph(`Hi ${name},`)}
      ${emailParagraph(
        `Your sign-in for <strong>${org}</strong> on <strong>${escapeHtml(MAIL_PRODUCT_NAME)}</strong> has been removed by an administrator. You will no longer be able to access this workspace with your previous credentials.`
      )}
      ${emailParagraph(
        'If you think this was a mistake, contact your organization’s administrator or our help desk.'
      )}`,
    ctaLabel: `Visit ${MAIL_PRODUCT_NAME}`,
    ctaPath: '/',
    footerLine: `${MAIL_PRODUCT_NAME} · security notice`,
    includeForgotPasswordLink: false,
  });

  const text = [
    `Hi ${fullName || 'there'},`,
    '',
    `Your access for ${companyName || 'your organization'} on ${MAIL_PRODUCT_NAME} has been removed by an administrator.`,
    '',
    `${base}/`,
  ].join('\n');

  await sendMail({ to, subject, html, text });
}

/**
 * Notify the company supervisor that their account has been disabled,
 * and that all user accounts in their company have also been deactivated.
 * Includes footer contact information for inquiries.
 */
export async function emailSupervisorAccountDisabled({ to, fullName, companyName, userCountDisabled }: SupervisorDisabledEmailData) {
  const name = escapeHtml(String(fullName || 'there').trim() || 'there');
  const org = escapeHtml(String(companyName || 'your organization').trim() || 'your organization');
  const base = clientBaseUrl();
  const subject = `${mailSubjectPrefix()} Notice: Supervisor account and workspace access disabled — ${org}`;

  const impactHtml =
    userCountDisabled && userCountDisabled > 1
      ? emailParagraph(
          `As a result of this action, all <strong>${userCountDisabled}</strong> user accounts associated with <strong>${org}</strong> have also been deactivated. Team members will no longer be able to sign in or perform operations in the workspace.`
        )
      : emailParagraph(
          `As a result of this action, all user accounts associated with <strong>${org}</strong> have also been deactivated. Team members will no longer be able to sign in or perform operations in the workspace.`
        );

  const contactBlockHtml = `
    <div style="margin:24px 0;padding:20px 22px;background:#fef2f2;border:1px solid #fecaca;border-radius:12px;" class="ec-email-tip-bg">
      <p style="margin:0 0 12px;font-family:${MAIL_FONT_STACK};font-size:14px;font-weight:700;color:#991b1b;letter-spacing:0.02em;">
        For more information, contact us:
      </p>
      <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="width:100%;font-family:${MAIL_FONT_STACK};font-size:14px;line-height:1.6;">
        <tr>
          <td style="padding:6px 0;font-weight:600;color:#64748b;width:85px;vertical-align:top;" class="ec-email-header-text">Email:</td>
          <td style="padding:6px 0;vertical-align:top;">
            <a href="mailto:hello.ecunga@gmail.com" style="color:#692751;font-weight:700;text-decoration:none;" class="ec-email-brand-link">hello.ecunga@gmail.com</a>
          </td>
        </tr>
        <tr>
          <td style="padding:6px 0;font-weight:600;color:#64748b;vertical-align:top;" class="ec-email-header-text">Phone:</td>
          <td style="padding:6px 0;vertical-align:top;">
            <a href="tel:+250781975074" style="color:#692751;font-weight:700;text-decoration:none;" class="ec-email-brand-link">+250 781 975 074</a>
          </td>
        </tr>
        <tr>
          <td style="padding:6px 0;font-weight:600;color:#64748b;vertical-align:top;" class="ec-email-header-text">WhatsApp:</td>
          <td style="padding:6px 0;vertical-align:top;">
            <a href="https://wa.me/250781975074" target="_blank" rel="noreferrer" style="color:#692751;font-weight:700;text-decoration:none;" class="ec-email-brand-link">+250 781 975 074</a>
          </td>
        </tr>
        <tr>
          <td style="padding:6px 0;font-weight:600;color:#64748b;vertical-align:top;" class="ec-email-header-text">Office:</td>
          <td style="padding:6px 0;color:#334155;vertical-align:top;" class="ec-email-text">Kigali, Rwanda</td>
        </tr>
        <tr>
          <td style="padding:6px 0;font-weight:600;color:#64748b;vertical-align:top;" class="ec-email-header-text">Hours:</td>
          <td style="padding:6px 0;color:#334155;vertical-align:top;" class="ec-email-text">Monday – Friday: 8:00 AM – 6:00 PM CAT</td>
        </tr>
      </table>
    </div>
  `;

  const html = buildEmailDocument({
    preheader: `Supervisor account and workspace access disabled for ${companyName || 'your organization'}`,
    headline: 'Workspace Access Disabled',
    accent: 'danger',
    bodyHtml: `${emailParagraph(`Hi ${name},`)}
      ${emailParagraph(
        `Your supervisor account for <strong>${org}</strong> on <strong>${escapeHtml(MAIL_PRODUCT_NAME)}</strong> has been disabled by an administrator.`
      )}
      ${impactHtml}
      ${contactBlockHtml}
      ${emailParagraph(
        'If you believe this action was taken in error or if you wish to reactivate your workspace, please get in touch with our support team using the contact information above.'
      )}`,
    ctaLabel: `Visit ${MAIL_PRODUCT_NAME}`,
    ctaPath: '/',
    footerLine: `${org} · ${MAIL_PRODUCT_NAME} security notification`,
    includeForgotPasswordLink: false,
  });

  const text = [
    `Hi ${fullName || 'there'},`,
    '',
    `Your supervisor account for ${companyName || 'your organization'} on ${MAIL_PRODUCT_NAME} has been disabled by an administrator.`,
    '',
    `Consequently, access for all user accounts associated with ${companyName || 'your organization'} has also been deactivated. Users will no longer be able to log in to the workspace.`,
    '',
    `For more information, contact us:`,
    `• Email: hello.ecunga@gmail.com`,
    `• Phone: +250 781 975 074`,
    `• WhatsApp: +250 781 975 074`,
    `• Location: Kigali, Rwanda`,
    `• Hours: Monday – Friday, 8:00 AM – 6:00 PM CAT`,
    '',
    `If you believe this action was taken in error, please reach out to us at hello.ecunga@gmail.com or +250 781 975 074.`,
    '',
    `${base}/`,
  ].join('\n');

  return sendMail({ to, subject, html, text });
}

export async function emailCompanyRegistrationRejected({ companyId, companyName }: CompanyEmailTarget) {
  const users = await User.find({
    companyId,
    role: { $in: ['supervisor', 'supplier'] },
  })
    .select('email fullName')
    .lean();

  if (!users.length) return;

  const subject = `${mailSubjectPrefix()} Registration not approved — ${companyName}`;
  const cn = escapeHtml(companyName);
  const base = clientBaseUrl();

  for (const user of users) {
    const html = buildEmailDocument({
      preheader: `Update about ${companyName} on ${MAIL_PRODUCT_NAME}`,
      headline: 'Registration not approved',
      accent: 'danger',
      bodyHtml: `${emailParagraph(`Hi ${escapeHtml(user.fullName)},`)}
        ${emailParagraph(
          `After review, we are unable to approve the registration for <strong>${cn}</strong> on <strong>${escapeHtml(MAIL_PRODUCT_NAME)}</strong> at this time.`
        )}
        ${emailParagraph(
          'If you think this is a mistake, or you can provide corrected details, please reach out through our help desk. You may also submit a new application later with updated information where appropriate.'
        )}`,
      ctaLabel: `Open ${MAIL_PRODUCT_NAME}`,
      ctaPath: '/',
      secondaryCtaLabel: 'Sign in',
      secondaryCtaPath: '/login',
      footerLine: `${cn} · ${MAIL_PRODUCT_NAME}`,
    });

    const text = [
      `Hi ${user.fullName},`,
      ``,
      `We are unable to approve the registration for ${companyName} on ${MAIL_PRODUCT_NAME} at this time.`,
      ``,
      `Home: ${base}/`,
      `Sign in: ${base}/login`,
    ].join('\n');

    await sendMail({ to: user.email, subject, html, text });
  }
}

function ctaPathFromActivateUrl(activateUrl: string) {
  try {
    const u = new URL(activateUrl);
    return `${u.pathname}${u.search}`;
  } catch {
    const s = String(activateUrl || '').trim();
    return s.startsWith('/') ? s : '/login';
  }
}

/**
 * Invitation: OTP activation (supplier flow)
 */
export async function emailInviteOtp({ to, fullName, companyName, role, otp, activateUrl }: InviteOtpEmailData) {
  const subject = `${mailSubjectPrefix()} Complete your invitation — ${companyName}`;
  const cn = escapeHtml(companyName);
  const rl = escapeHtml(humanizeRole(role));
  const innerOtp = `<span style="font-size:34px;font-weight:800;color:#692751;letter-spacing:6px;font-family:Consolas,monospace;">${escapeHtml(otp)}</span>
    <p style="margin:12px 0 0;font-size:12px;color:#94a3b8;">This code expires in 30 minutes.</p>`;

  const html = buildEmailDocument({
    preheader: `Your verification code for ${companyName}`,
    headline: 'Welcome — one step left',
    accent: 'brand',
    bodyHtml: `${emailParagraph(`Hi ${escapeHtml(fullName || 'there')},`)}
      ${emailParagraph(`Welcome to <strong>${cn}</strong>.`)}
      ${emailParagraph(
        `The <strong>${escapeHtml(MAIL_PRODUCT_NAME)} Team</strong> has invited you to join <strong>${cn}</strong> as a <strong>${rl}</strong>.`
      )}
      ${emailParagraph(roleWelcomeBlurb(role))}
      ${emailCredentialBox('Verification code', innerOtp)}
      ${emailParagraph('Use the button below to confirm your email, activate your account, and choose a secure password.')}`,
    ctaLabel: 'Activate account',
    ctaPath: ctaPathFromActivateUrl(activateUrl),
    footerLine: `Invitation · ${cn}`,
    includeForgotPasswordLink: false,
  });

  return sendMail({
    to,
    subject,
    html,
    text: `Hi ${fullName || 'there'},\n\nThe ${MAIL_PRODUCT_NAME} Team invited you to ${companyName} as a ${humanizeRole(role)}.\nCode: ${otp}\nActivate: ${activateUrl}`,
  });
}

/** Clerk / accountant / supervisor: temporary password; must change after first login. */
export async function emailWorkspaceInviteTemporaryPassword({
  to,
  fullName,
  companyName,
  role,
  temporaryPassword,
  companyLogoUrl = '',
  inviteSource = 'platform',
}: TemporaryPasswordInviteEmailData) {
  const base = clientBaseUrl();
  const fn = escapeHtml(fullName || 'there');
  const cn = escapeHtml(companyName);
  const rolePlain = humanizeRole(role);
  const roleA = indefiniteArticle(rolePlain);
  const rl = escapeHtml(rolePlain);
  const tp = escapeHtml(temporaryPassword);
  const subject = `${mailSubjectPrefix()} Welcome — your sign-in details · ${companyName}`;

  const orgNameRaw = String(companyName || '').trim();
  const orgNamedLikeProduct = orgNameRaw.toLowerCase() === MAIL_PRODUCT_NAME.toLowerCase();
  /** Header / mark always use the registered company name (supervisor’s org), never a generic placeholder. */
  const headerOrgDisplayName = orgNameRaw || MAIL_PRODUCT_NAME;

  const logoTrim = String(companyLogoUrl || '').trim();
  const orgHeaderLogoHttps =
    inviteSource === 'organization' && logoTrim && /^https?:\/\//i.test(logoTrim) ? logoTrim : undefined;

  const welcomeLine =
    inviteSource === 'organization'
      ? orgNamedLikeProduct
        ? `Welcome — you are joining your organization on <strong>${escapeHtml(MAIL_PRODUCT_NAME)}</strong>.`
        : `Welcome — you are joining <strong>${cn}</strong> on <strong>${escapeHtml(MAIL_PRODUCT_NAME)}</strong>.`
      : `Welcome to <strong>${cn}</strong>.`;

  const inviteIntro =
    inviteSource === 'organization'
      ? orgNamedLikeProduct
        ? `Your organization’s administrators have invited you to use <strong>${escapeHtml(MAIL_PRODUCT_NAME)}</strong> ${roleA} <strong>${rl}</strong>. You will use the same system as your colleagues for inventory, procurement, and approvals.`
        : `<strong>${cn}</strong> has invited you to use <strong>${escapeHtml(MAIL_PRODUCT_NAME)}</strong> ${roleA} <strong>${rl}</strong>. You will use the same system as your colleagues for inventory, procurement, and approvals.`
      : `The <strong>${escapeHtml(MAIL_PRODUCT_NAME)} Team</strong> has added you to <strong>${cn}</strong> as ${roleA} <strong>${rl}</strong>.`;

  const innerPwd = `<code style="font-size:17px;font-weight:800;color:#0f172a;letter-spacing:0.04em;word-break:break-all;font-family:Consolas,monospace;">${tp}</code>
    <p style="margin:14px 0 0;font-size:13px;color:#64748b;line-height:1.5;">Use this password <strong>once</strong> to sign in, then set your own password under <strong>Profile</strong> or <strong>Account settings</strong>.</p>`;

  const html = buildEmailDocument({
    preheader: `Sign-in details for ${companyName} on ${MAIL_PRODUCT_NAME}`,
    headline: inviteSource === 'organization' ? "You're invited" : 'Welcome to the portal',
    accent: 'brand',
    headerInviteContext: inviteSource === 'organization' ? 'organization' : 'portal',
    headerLogoUrl: orgHeaderLogoHttps,
    headerOrganizationName: inviteSource === 'organization' ? headerOrgDisplayName : undefined,
    headerBrandLine: inviteSource === 'organization' ? headerOrgDisplayName : MAIL_PRODUCT_NAME,
    headerSubline: 'Inventory · procurement · approvals',
    bodyHtml: `${emailParagraph(`Hi ${fn},`)}
      ${emailParagraph(welcomeLine)}
      ${emailParagraph(inviteIntro)}
      ${emailParagraph(
        `${escapeHtml(MAIL_PRODUCT_NAME)} brings inventory, procurement, and approvals together so your organization can work with a clear audit trail and fewer manual handoffs.`
      )}
      ${emailParagraph(roleWelcomeBlurb(role))}
      ${emailCredentialBox('Temporary password', innerPwd)}
      ${emailParagraph(
        `<strong>Security tip:</strong> Do not share this password. If you did not expect this invitation, contact your administrator or use the help links at the bottom of this email.`
      )}
      ${emailParagraph('<strong>What to do next</strong>')}
      ${emailBulletList([
        `Open <strong>${escapeHtml(MAIL_PRODUCT_NAME)}</strong> with the button below.`,
        `Sign in using your email address and the temporary password above.`,
        `Change your password immediately after your first successful sign-in.`,
      ])}`,
    ctaLabel: `Sign in to ${MAIL_PRODUCT_NAME}`,
    ctaPath: '/login',
    secondaryCtaLabel: 'Forgot password?',
    secondaryCtaPath: '/forgot-password',
    footerLine: `${cn} · ${MAIL_PRODUCT_NAME}`,
  });

  const textOrg =
    inviteSource === 'organization'
      ? orgNamedLikeProduct
        ? `Your organization's administrators invited you to use ${MAIL_PRODUCT_NAME} as ${roleA} ${rolePlain}.`
        : `${companyName} invited you to use ${MAIL_PRODUCT_NAME} as ${roleA} ${rolePlain}.`
      : `The ${MAIL_PRODUCT_NAME} Team has added you to ${companyName} as ${roleA} ${rolePlain}.`;

  const text = [
    `Hi ${fullName || 'there'},`,
    ``,
    `Welcome to ${companyName}.`,
    ``,
    textOrg,
    ``,
    `${MAIL_PRODUCT_NAME} helps teams manage inventory, procurement, and approvals in one place.`,
    ``,
    `Temporary password: ${temporaryPassword}`,
    ``,
    `Sign in: ${base}/login`,
    `Forgot / reset password: ${base}/forgot-password`,
    ``,
    `Please change your password after signing in.`,
  ].join('\n');

  return sendMail({ to, subject, html, text });
}

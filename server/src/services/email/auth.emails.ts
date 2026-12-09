import { sendMail } from './transport.js';
import {
  MAIL_PRODUCT_NAME,
  buildEmailDocument,
  emailCredentialBox,
  emailParagraph,
  escapeHtml,
  mailSubjectPrefix,
} from './layout.js';

/** Account-security emails: password change / reset flows. Each returns the sendMail promise. */

/** The user fields these emails read. */
interface SecurityEmailUser {
  email: string;
  fullName?: string | null;
  companyName?: string | null;
}

function kigaliNow() {
  return new Date().toLocaleString('en-US', { timeZone: 'Africa/Kigali' });
}

/** Security alert after a signed-in user changed their password. */
export function sendPasswordChangedEmail(user: SecurityEmailUser) {
  const html = buildEmailDocument({
    headline: 'Password changed',
    preheader: 'Your e-Cunga Portal password was just updated.',
    bodyHtml: [
      emailParagraph(`Hi ${escapeHtml(user.fullName || user.email)},`),
      emailParagraph(`Your password was successfully changed on <strong>${kigaliNow()}</strong> (Kigali time).`),
      emailParagraph(`If you did not make this change, please reset your password immediately using the link below and contact your administrator.`),
    ].join(''),
    ctaPath: '/forgot-password',
    ctaLabel: 'Reset password now',
    footerLine: `${MAIL_PRODUCT_NAME} — security alert`,
  });
  return sendMail({
    to: user.email,
    subject: `${mailSubjectPrefix()} Your password was changed`,
    html,
    text: `Your e-Cunga Portal password was changed. If this wasn't you, go to ${process.env.CLIENT_URL}/forgot-password`,
  });
}

/** 6-digit code a signed-in user must enter to confirm a password change (valid 15 minutes). */
export function sendPasswordChangeOtpEmail(user: SecurityEmailUser, otp: string) {
  const innerOtp = `<span style="font-size:34px;font-weight:800;color:#692751;letter-spacing:6px;font-family:Consolas,monospace;">${escapeHtml(otp)}</span>
      <p style="margin:12px 0 0;font-size:12px;color:#94a3b8;">This code expires in 15 minutes.</p>`;

  const html = buildEmailDocument({
    headline: 'Your password change code',
    preheader: 'Use this code to confirm your password change.',
    bodyHtml: [
      emailParagraph(`Hi ${escapeHtml(user.fullName || user.email)},`),
      emailParagraph(`You requested to change your password on <strong>${escapeHtml(user.companyName || 'e-Cunga Portal')}</strong>. Use the 6-digit code below to confirm. This code expires in <strong>15 minutes</strong>.`),
      emailCredentialBox('Verification code', innerOtp),
      emailParagraph(`If you did not request a password change, you can safely ignore this email. Your password will not be changed.`),
    ].join(''),
    footerLine: `${MAIL_PRODUCT_NAME} — security verification`,
  });

  return sendMail({
    to: user.email,
    subject: `${mailSubjectPrefix()} Password change verification code`,
    html,
    text: `Your e-Cunga Portal password change verification code is: ${otp}\n\nExpires in 15 minutes. If you did not request this, ignore this email.`,
  });
}

/** "Forgot password" link (token valid one hour). */
export function sendPasswordResetLinkEmail(email: string, rawToken: string) {
  const resetUrl = `${process.env.CLIENT_URL || 'http://localhost:5173'}/reset-password?token=${encodeURIComponent(rawToken)}`;
  const html = buildEmailDocument({
    preheader: `Reset your ${MAIL_PRODUCT_NAME} password`,
    headline: 'Password reset',
    accent: 'brand',
    bodyHtml:
      `${emailParagraph('We received a request to reset your password. Use the secure link below — it expires in one hour.')}
           ${emailParagraph(`If you did not request this, you may ignore this email. Your password will remain unchanged.`)}`,
    ctaLabel: 'Choose a new password',
    ctaPath: `/reset-password?token=${encodeURIComponent(rawToken)}`,
    footerLine: `${MAIL_PRODUCT_NAME} · security`,
  });
  return sendMail({
    to: email,
    subject: `${mailSubjectPrefix()} Password reset`,
    text: `Reset your password: ${resetUrl}`,
    html,
  });
}

/** Security alert after a password was reset through the emailed link. */
export function sendPasswordResetCompleteEmail(user: SecurityEmailUser) {
  const html = buildEmailDocument({
    headline: 'Password reset complete',
    preheader: 'Your e-Cunga Portal password was reset.',
    bodyHtml: [
      emailParagraph(`Hi ${escapeHtml(user.fullName || user.email)},`),
      emailParagraph(`Your password was successfully reset on <strong>${kigaliNow()}</strong> (Kigali time).`),
      emailParagraph(`If you did not reset your password, contact support immediately.`),
    ].join(''),
    ctaPath: '/forgot-password',
    ctaLabel: 'Request another reset',
    footerLine: `${MAIL_PRODUCT_NAME} — security alert`,
  });
  return sendMail({
    to: user.email,
    subject: `${mailSubjectPrefix()} Your password was reset`,
    html,
    text: `Your e-Cunga Portal password was reset. If this wasn't you, go to ${process.env.CLIENT_URL || 'http://localhost:5173'}/forgot-password`,
  });
}

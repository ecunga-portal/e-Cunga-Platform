import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import InviteCredentialSetup from '../models/InviteCredentialSetup.js';
import { emailInviteOtp } from './email/registration.emails.js';
import { isSmtpConfigured } from './email/transport.js';

function clientBaseUrl() {
  return String(process.env.CLIENT_URL || 'http://localhost:5173').replace(/\/+$/, '');
}

export function generateInviteOtp6() {
  return String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
}

/**
 * Creates OTP setup for invited supplier users (no manual password, mail configured).
 * When mail is not configured, the workspace route does not use this path for suppliers.
 */
export async function createAndEmailInviteOtp({
  userId,
  email,
  fullName,
  companyName,
  role,
}: {
  userId: string;
  email: string;
  fullName: string;
  companyName: string;
  role: string;
}) {
  const otp = generateInviteOtp6();
  const otpHash = await bcrypt.hash(otp, 10);
  const expiresAt = new Date(Date.now() + 30 * 60 * 1000);

  await InviteCredentialSetup.deleteMany({ userId, used: false });
  await InviteCredentialSetup.create({
    userId,
    email: String(email).toLowerCase().trim(),
    otpHash,
    expiresAt,
    used: false,
    attempts: 0,
  });

  const activateUrl = `${clientBaseUrl()}/activate-account`;
  const result = await emailInviteOtp({
    to: email,
    fullName,
    companyName,
    role,
    otp,
    activateUrl,
  });

  if (!isSmtpConfigured()) {
    console.log(`[invite] OTP for ${email} (not emailed — configure SMTP): ${otp}`);
  }

  return { otpDevLog: !isSmtpConfigured() ? otp : undefined, mailOk: result.ok };
}

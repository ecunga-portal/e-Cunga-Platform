import type { Request, Response } from 'express';
import crypto from 'node:crypto';
import { signAuthToken, verifyDepartmentChoiceToken, verifyGoogleSignupToken } from '../utils/authToken.js';
import { errorMessage } from '../utils/errors.js';
import { isDatabaseReady } from '../config/database.js';
import bcrypt from 'bcryptjs';
import {
  authenticateMongoUser,
  checkCanSignIn,
  type AuthenticateResult,
  createMongoWorkspaceUser,
  createMongoSupplierUser,
  toAuthUser,
  normalizeEmailAuth,
  passwordMatchesExisting,
  publicUserProfile,
} from '../services/auth.service.js';
import User from '../models/User.js';
import PasswordReset from '../models/PasswordReset.js';
import InviteCredentialSetup from '../models/InviteCredentialSetup.js';
import { createAndEmailInviteOtp, generateInviteOtp6 } from '../services/inviteCredentials.service.js';
import { logActivity } from '../services/activityLog.service.js';
import { findCompanyDepartment, listSignInDepartments } from '../services/department.service.js';
import { handleGoogleCallback, handleMicrosoftCallback, OAuthUserError, type OAuthResult } from '../services/oauth.service.js';
import { getOAuthConfig, generateOAuthState, isOAuthConfigured } from '../config/oauth.js';
import { configureCloudinary, isCloudinaryConfigured, uploadBufferToCloudinary } from '../config/cloudinary.js';
import { sendWelcomeEmail } from '../services/email/system.emails.js';
import { emailNewCompanyRegistrationToAdmins } from '../services/email/registration.emails.js';
import {
  sendPasswordChangeOtpEmail,
  sendPasswordChangedEmail,
  sendPasswordResetCompleteEmail,
  sendPasswordResetLinkEmail,
} from '../services/email/auth.emails.js';

export function getDemoCredentials(_req: Request, res: Response) {
  res.json({
    password: '',
    accounts: [],
    message: 'Use your organization account. Demo credential hints are disabled.',
  });
}

export async function login(req: Request, res: Response) {
  const { email, password, departmentId, departmentToken } = req.body || {};
  if (!isDatabaseReady()) {
    return res.status(503).json({
      error: 'Sign-in requires a configured database (MONGODB_URI).',
      code: 'DATABASE_UNAVAILABLE',
    });
  }
  /* A clerk who signed in with Google sends the department token (see finishOAuth) instead of
     email and password; the sign-in checks are run again, then the department steps are the same. */
  let result: AuthenticateResult;
  if (departmentToken) {
    let userId: string;
    try {
      userId = verifyDepartmentChoiceToken(String(departmentToken));
    } catch {
      return res.status(401).json({
        error: 'Your Google sign-in expired. Choose "Continue with Google" again.',
        code: 'GOOGLE_SIGNIN_EXPIRED',
      });
    }
    const row = await User.findById(userId);
    result = row ? await checkCanSignIn(row) : { ok: false };
  } else {
    result = await authenticateMongoUser(email, password);
  }
  if (!result.ok && result.rejectedCompany) {
    return res.status(403).json({
      error: result.message,
      code: 'REGISTRATION_REJECTED',
    });
  }
  if (!result.ok && result.pendingCompany) {
    return res.status(403).json({
      error: result.message,
      code: 'PENDING_COMPANY_APPROVAL',
    });
  }
  if (!result.ok && result.invitePending) {
    return res.status(403).json({
      error: result.message,
      code: 'INVITE_ACTIVATION_REQUIRED',
    });
  }
  if (!result.ok && result.inactive) {
    return res.status(403).json({
      error: result.message || 'This account is not active.',
      code: 'ACCOUNT_INACTIVE',
    });
  }
  if (!result.ok || !result.user) {
    return res.status(401).json({ error: 'Invalid email or password.' });
  }
  const profile = await publicUserProfile(result.user);

  /* Clerks choose the department they work in at sign-in, from their own company's departments.
     Step 1 (no departmentId): return that company's list without a token.
     Step 2 (departmentId): check it belongs to the clerk's company, then issue a session for it.
     Companies without departments, and every other role, sign in as before. */
  if (result.user.role === 'clerk') {
    const companyId = String(result.user.companyId || '');
    const chosenId = String(departmentId ?? '').trim();
    if (!chosenId) {
      const departments = await listSignInDepartments(companyId);
      if (departments.length) {
        return res.json({
          requiresDepartment: true,
          code: 'CLERK_DEPARTMENT_REQUIRED',
          companyName: result.user.companyName || '',
          assignedDepartment: result.user.department || result.user.team || '',
          departments,
        });
      }
    } else {
      const chosen = await findCompanyDepartment(companyId, chosenId);
      if (!chosen) {
        return res.status(400).json({
          error: 'Choose a department that belongs to your company.',
          code: 'INVALID_DEPARTMENT',
        });
      }
      const departmentLocation = String(chosen.location || '').trim();
      return res.json({
        token: signAuthToken({
          id: result.user.id,
          role: result.user.role,
          companyId: result.user.companyId,
          email: result.user.email,
          departmentId: String(chosen._id),
        }),
        user: {
          ...profile,
          department: chosen.name,
          location: departmentLocation || profile.location,
        },
      });
    }
  }

  return res.json({
    token: signAuthToken({
      id: result.user.id,
      role: result.user.role,
      companyId: result.user.companyId,
      email: result.user.email,
    }),
    user: profile,
  });
}

export async function register(req: Request, res: Response) {
  try {
    const { companyName, fullName, industry, role, phone, location, position, googleToken } = req.body || {};
    let { email, password, logoUrl } = req.body || {};

    // Signing up with Google: the email is the one Google verified, and there is no password to choose.
    // The account gets a random one (a password can be set later through "Forgot password").
    if (googleToken) {
      try {
        email = verifyGoogleSignupToken(String(googleToken));
      } catch {
        return res.status(400).json({
          error: 'Your Google sign-up expired. Choose "Sign up with Google" again, or use a password.',
          code: 'GOOGLE_SIGNUP_EXPIRED',
        });
      }
      password = crypto.randomBytes(32).toString('hex');
    }

    if (!companyName || !fullName || !email || !password || !role) {
      return res.status(400).json({ error: 'Missing required registration fields.' });
    }

    // Handle file upload if present
    if (req.file && isCloudinaryConfigured()) {
      try {
        configureCloudinary();
        const folder = `ecunga/registrations/${email.replace(/[^a-zA-Z0-9]/g, '_')}`;
        const result = await uploadBufferToCloudinary(req.file.buffer, { folder });
        if (!result) throw new Error('Cloudinary returned no upload result.'); // same 400 path as before
        logoUrl = result.secure_url;
      } catch (uploadErr) {
        console.error('[auth] logo upload failed:', uploadErr);
        // We continue registration without logo if upload fails, or we could error out.
        // For premium feel, let's error if they intentionally tried to upload one.
        return res.status(400).json({ error: 'Logo upload failed. Please try again without a logo or with a smaller image.' });
      }
    }

    if (!isDatabaseReady()) {
      return res.status(503).json({ error: 'Registration requires a configured database.' });
    }
    let created;
    if (role === 'supplier') {
      created = await createMongoSupplierUser({ companyName, fullName, email, password, industry, phone, location, logoUrl });
    } else {
      created = await createMongoWorkspaceUser({
        companyName,
        fullName,
        email,
        password,
        industry,
        logoUrl,
        phone,
        jobTitle: position,
      });
    }
    sendWelcomeEmail({ fullName, email, role }).catch((err) => console.error('[auth] welcome email failed:', err));

    emailNewCompanyRegistrationToAdmins({
      companyId: created.companyId,
      companyName: created.companyName,
      industry,
      supervisorName: fullName,
      supervisorEmail: email,
      registeredAt: new Date().toISOString(),
    }).catch((err) => console.error('[auth] admin notification failed:', err));

    return res.status(201).json({
      pendingApproval: true,
      message: created.message,
      companyName: created.companyName,
      email: created.email,
      role: role,
    });
  } catch (error) {
    return res.status(400).json({ error: errorMessage(error, 'Unable to create account.') });
  }
}

export async function getMe(req: Request, res: Response) {
  try {
    const profile = await publicUserProfile(req.user);
    res.json({ user: profile });
  } catch (e) {
    console.error('[auth] /me:', e);
    res.status(500).json({ error: 'Unable to load profile.' });
  }
}

export async function updateMe(req: Request, res: Response) {
  try {
    const b = req.body || {};
    if (!isDatabaseReady()) {
      return res.status(503).json({ error: 'Profile updates require a configured database.' });
    }

    const user = await User.findById(req.user.id);
    if (!user) return res.status(404).json({ error: 'User not found.' });

    if (b.fullName !== undefined) {
      const v = String(b.fullName).trim();
      if (v) user.fullName = v;
    }
    if (b.team !== undefined) user.team = String(b.team).trim();
    if (b.department !== undefined) user.department = String(b.department).trim();
    if (b.location !== undefined) user.location = String(b.location).trim();
    if (b.phone !== undefined) user.phone = String(b.phone).trim().slice(0, 40);
    if (b.jobTitle !== undefined) user.jobTitle = String(b.jobTitle).trim().slice(0, 120);
    if (b.timeZone !== undefined) {
      user.timeZone = String(b.timeZone).trim().slice(0, 80) || 'Africa/Kigali';
    }
    if (b.logoUrl !== undefined) user.logoUrl = String(b.logoUrl).trim();
    if (b.notifyEmailDigest !== undefined) user.notifyEmailDigest = Boolean(b.notifyEmailDigest);
    if (b.notifySecurityAlerts !== undefined) user.notifySecurityAlerts = Boolean(b.notifySecurityAlerts);
    if (b.notifyProductUpdates !== undefined) user.notifyProductUpdates = Boolean(b.notifyProductUpdates);
    if (b.notifyWorkflowEmails !== undefined) user.notifyWorkflowEmails = Boolean(b.notifyWorkflowEmails);

    await user.save();
    await logActivity(user.companyId, user._id, 'user.profile.updated', {
      meta: { keys: Object.keys(b).filter((k) => b[k] !== undefined) },
    });

    const lean = await User.findById(user._id).lean();
    const authUser = toAuthUser(lean);
    if (!authUser) throw new Error('User not found after profile update.'); // previously threw inside publicUserProfile; same 500
    const profile = await publicUserProfile(authUser);
    /* Keep the department the clerk chose at sign-in for this session. */
    if (req.user.sessionDepartmentId) {
      profile.department = req.user.department || profile.department;
      profile.location = req.user.location || profile.location;
    }
    res.json({ user: profile });
  } catch (e) {
    console.error('[auth] PATCH /me:', e);
    res.status(500).json({ error: 'Unable to update profile.' });
  }
}

export async function changePassword(req: Request, res: Response) {
  try {
    const { currentPassword, newPassword, otp } = req.body || {};
    if (!currentPassword || !newPassword) {
      return res.status(400).json({ error: 'Current and new password are required.' });
    }
    if (String(newPassword).length < 8) {
      return res.status(400).json({ error: 'Password must be at least 8 characters.' });
    }
    if (!otp || String(otp).trim().length !== 6) {
      return res.status(400).json({ error: 'A 6-digit verification code is required.' });
    }

    if (!isDatabaseReady()) {
      return res.status(503).json({ error: 'Password changes require a configured database.' });
    }

    const user = await User.findById(req.user.id).select('+passwordHash');
    if (!user) return res.status(404).json({ error: 'User not found.' });

    // Verify current password
    const pwOk = await bcrypt.compare(String(currentPassword), user.passwordHash);
    if (!pwOk) return res.status(400).json({ error: 'Current password is incorrect.' });

    if (await passwordMatchesExisting(user, newPassword)) {
      return res.status(400).json({ error: 'New password must be different from your current password.' });
    }

    // Verify OTP
    const otpRecord = await InviteCredentialSetup.findOne({
      userId: String(req.user.id),
      email: user.email,
      used: false,
      expiresAt: { $gt: new Date() },
    }).sort({ createdAt: -1 });

    if (!otpRecord) {
      return res.status(400).json({ error: 'Verification code expired or not found. Please request a new code.' });
    }
    if (otpRecord.attempts >= 5) {
      return res.status(400).json({ error: 'Too many incorrect attempts. Please request a new code.' });
    }

    const otpMatch = await bcrypt.compare(String(otp).trim(), otpRecord.otpHash);
    if (!otpMatch) {
      otpRecord.attempts += 1;
      await otpRecord.save();
      const remaining = 5 - otpRecord.attempts;
      return res.status(400).json({
        error: `Incorrect verification code.${remaining > 0 ? ` ${remaining} attempt${remaining !== 1 ? 's' : ''} remaining.` : ' Please request a new code.'}`,
      });
    }

    // Mark OTP used
    otpRecord.used = true;
    await otpRecord.save();

    // Update password
    user.passwordHash = await bcrypt.hash(String(newPassword), 10);
    await user.save();

    await logActivity(user.companyId, user._id, 'user.password.changed', { meta: {} });

    // Send security notification email
    if (user.notifySecurityAlerts !== false) {
      sendPasswordChangedEmail(user).catch(() => {});
    }

    res.json({ message: 'Password updated.' });
  } catch (e) {
    console.error('[auth] PATCH /me/password:', e);
    res.status(500).json({ error: 'Unable to change password.' });
  }
}

/** Request a 6-digit OTP to the user's email before changing their password. */
export async function requestPasswordOtp(req: Request, res: Response) {
  try {
    if (!isDatabaseReady()) {
      return res.status(503).json({ error: 'Database not available.' });
    }

    const { currentPassword, newPassword } = req.body || {};
    if (!currentPassword) {
      return res.status(400).json({ error: 'Current password is required.' });
    }
    if (!newPassword || String(newPassword).length < 8) {
      return res.status(400).json({ error: 'Enter a valid new password (at least 8 characters) before requesting a code.' });
    }

    const user = await User.findById(req.user.id).select('+passwordHash email fullName companyName notifySecurityAlerts');
    if (!user) return res.status(404).json({ error: 'User not found.' });

    const pwOk = await bcrypt.compare(String(currentPassword), user.passwordHash);
    if (!pwOk) {
      return res.status(400).json({ error: 'Current password is incorrect.' });
    }
    if (await passwordMatchesExisting(user, newPassword)) {
      return res.status(400).json({ error: 'New password must be different from your current password.' });
    }

    const otp = generateInviteOtp6();
    const otpHash = await bcrypt.hash(otp, 10);
    const expiresAt = new Date(Date.now() + 15 * 60 * 1000); // 15 minutes

    // Replace any existing unused OTPs for this user
    await InviteCredentialSetup.deleteMany({ userId: String(req.user.id), used: false });
    await InviteCredentialSetup.create({
      userId: String(req.user.id),
      email: user.email,
      otpHash,
      expiresAt,
      used: false,
      attempts: 0,
    });

    const mailResult = await sendPasswordChangeOtpEmail(user, otp);

    // Always return success — don't reveal if email delivery failed
    if (!mailResult?.ok) {
      console.warn(`[auth] OTP email not delivered to ${user.email} — code logged for dev:`, otp);
    }

    console.log(`[auth] Password OTP sent to ${user.email}${!mailResult?.ok ? ` (mail not configured — dev OTP: ${otp})` : ''}`);

    res.json({ message: `A 6-digit verification code has been sent to ${user.email.replace(/(.{2}).*@/, '$1***@')}.`, sent: true });
  } catch (e) {
    console.error('[auth] POST /me/password-otp:', e);
    res.status(500).json({ error: 'Unable to send verification code.' });
  }
}

export async function forgotPassword(req: Request, res: Response) {
  const rawEmail = req.body?.email;
  const email = normalizeEmailAuth(rawEmail);

  if (!isDatabaseReady()) {
    return res.status(503).json({ error: 'Password reset requires a configured database.' });
  }

  if (!email) {
    return res.status(400).json({ error: 'Enter a valid email address.' });
  }

  const user = await User.findOne({ email }).lean();
  if (!user) {
    return res.json({ sent: false });
  }

  const raw = crypto.randomBytes(32).toString('hex');
  const tokenHash = crypto.createHash('sha256').update(raw).digest('hex');
  await PasswordReset.updateMany({ userId: user._id, used: false }, { $set: { used: true } });
  await PasswordReset.create({
    userId: user._id,
    tokenHash,
    expiresAt: new Date(Date.now() + 60 * 60 * 1000),
  });
  await sendPasswordResetLinkEmail(user.email, raw).catch((err) => console.error('[auth] forgot-password email failed:', err));

  return res.json({ sent: true });
}

/** Invited clerk / accountant / supplier: set password with email + OTP from invite mail. */
export async function completeInvite(req: Request, res: Response) {
  try {
    if (!isDatabaseReady()) {
      return res.status(503).json({ error: 'Database mode required.' });
    }
    const { email, otp, password } = req.body || {};
    const normalized = normalizeEmailAuth(email);
    if (!normalized || !otp || !password) {
      return res.status(400).json({ error: 'Enter email, code, and password.' });
    }
    if (String(password).length < 8) {
      return res.status(400).json({ error: 'Password must be at least 8 characters.' });
    }

    const user = await User.findOne({ email: normalized }).select('+passwordHash');
    if (!user || !user.invitePending) {
      return res.status(400).json({ error: 'No open invitation for this email.' });
    }
    if (await passwordMatchesExisting(user, password)) {
      return res.status(400).json({ error: 'Choose a password that is different from your temporary password.' });
    }

    const row = await InviteCredentialSetup.findOne({ userId: user._id, used: false }).sort({ createdAt: -1 });
    if (!row || row.expiresAt < new Date()) {
      return res.status(400).json({ error: 'This code has expired. Ask for a new code on the activation page.' });
    }
    if (row.attempts >= 5) {
      return res.status(400).json({ error: 'Too many wrong codes. Ask your admin to invite you again.' });
    }

    const otpOk = await bcrypt.compare(String(otp).trim(), row.otpHash);
    if (!otpOk) {
      row.attempts += 1;
      await row.save();
      return res.status(400).json({ error: 'Invalid verification code.' });
    }

    row.used = true;
    await row.save();

    user.passwordHash = await bcrypt.hash(String(password), 10);
    user.invitePending = false;
    user.isActive = true;
    await user.save();

    return res.json({ message: 'Your password is saved. You can sign in.' });
  } catch (e) {
    console.error('[auth] complete-invite:', e);
    return res.status(500).json({ error: 'Unable to complete activation.' });
  }
}

export async function resendInviteOtp(req: Request, res: Response) {
  try {
    if (!isDatabaseReady()) {
      return res.status(503).json({ error: 'Database mode required.' });
    }
    const normalized = normalizeEmailAuth(req.body?.email);
    if (!normalized) {
      return res.status(400).json({ error: 'Email is required.' });
    }

    const user = await User.findOne({ email: normalized });
    if (!user || !user.invitePending) {
      return res.json({
        message: 'If we found an open invitation, we sent a new code.',
      });
    }

    const recent = await InviteCredentialSetup.findOne({ userId: user._id, used: false }).sort({ createdAt: -1 });
    if (recent && recent.createdAt && Date.now() - new Date(recent.createdAt).getTime() < 60_000) {
      return res.status(429).json({ error: 'Wait one minute before you ask for another code.' });
    }

    await createAndEmailInviteOtp({
      userId: user._id,
      email: user.email,
      fullName: user.fullName,
      companyName: user.companyName,
      role: user.role,
    });

    return res.json({ message: 'If we found an open invitation, we sent a new code.' });
  } catch (e) {
    console.error('[auth] resend-invite-otp:', e);
    return res.status(500).json({ error: 'Unable to resend code.' });
  }
}

export async function resetPassword(req: Request, res: Response) {
  const { token, password } = req.body || {};
  if (!token || !password) {
    return res.status(400).json({ error: 'Token and password are required.' });
  }
  if (String(password).length < 8) {
    return res.status(400).json({ error: 'Password must be at least 8 characters.' });
  }

  if (!isDatabaseReady()) {
    return res.status(503).json({ error: 'Password reset requires a configured database.' });
  }

  const tokenHash = crypto.createHash('sha256').update(String(token).trim()).digest('hex');
  const row = await PasswordReset.findOne({
    tokenHash,
    used: false,
    expiresAt: { $gt: new Date() },
  });
  if (!row) {
    return res.status(400).json({ error: 'Reset token is invalid or expired.' });
  }

  const user = await User.findById(row.userId).select('+passwordHash email fullName notifySecurityAlerts');
  if (!user) {
    return res.status(400).json({ error: 'User no longer exists.' });
  }

  if (await passwordMatchesExisting(user, password)) {
    return res.status(400).json({ error: 'New password must be different from your previous password.' });
  }

  row.used = true;
  await row.save();
  user.passwordHash = await bcrypt.hash(String(password), 10);
  await user.save();

  await logActivity(user.companyId, user._id, 'user.password.reset', { meta: {} });

  if (user.notifySecurityAlerts !== false) {
    sendPasswordResetCompleteEmail(user).catch(() => {});
  }

  return res.json({
    message: `Password updated for ${user.email}.`,
  });
}

/** Public site origin, without a trailing slash. */
function clientUrl() {
  return String(process.env.CLIENT_URL || 'http://localhost:5173').replace(/\/+$/, '');
}

/** One cookie from the request (the server has no cookie parser). */
function readCookie(req: Request, name: string) {
  const pair = req.headers.cookie
    ?.split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${name}=`));
  return pair ? decodeURIComponent(pair.slice(name.length + 1)) : undefined;
}

/** Shows the reason when the person can act on it; anything else (network, Google, bugs) gets a generic message. */
function oauthErrorMessage(error: unknown, provider: string) {
  return error instanceof OAuthUserError ? error.message : `${provider} sign-in didn't work. Please try again, or use your email and password.`;
}

function redirectToLoginError(res: Response, message: string) {
  res.redirect(`${clientUrl()}/login?error=${encodeURIComponent(message)}`);
}

/** Guards the OAuth round trip against forged callbacks. Secure whenever the API is served over https. */
function setOAuthStateCookie(res: Response, state: string) {
  res.cookie('oauth_state', state, {
    httpOnly: true,
    secure: String(process.env.API_URL || '').startsWith('https://'),
    sameSite: 'lax',
    maxAge: 10 * 60 * 1000,
  });
}

/**
 * Signed in → the app. A clerk → sign-in, to choose today's department.
 * No account yet → sign-up, with the name and Google-verified email filled in.
 */
function finishOAuth(res: Response, result: OAuthResult) {
  if (result.kind === 'signedIn') {
    return res.redirect(`${clientUrl()}/auth/callback?token=${result.token}`);
  }
  if (result.kind === 'chooseDepartment') {
    return res.redirect(`${clientUrl()}/auth/callback?department=${result.departmentToken}`);
  }
  const params = new URLSearchParams({ google: result.signupToken, name: result.fullName, email: result.email });
  return res.redirect(`${clientUrl()}/register?${params.toString()}`);
}

export function startGoogleOAuth(_req: Request, res: Response) {
  const config = getOAuthConfig();
  const clientId = config.google.clientID;
  if (!isOAuthConfigured('google') || !clientId) {
    return redirectToLoginError(res, 'Google sign-in is not configured. Use email and password, or ask your administrator.');
  }

  const state = generateOAuthState();
  setOAuthStateCookie(res, state);

  const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  authUrl.searchParams.set('client_id', clientId);
  authUrl.searchParams.set('redirect_uri', config.google.callbackURL);
  authUrl.searchParams.set('response_type', 'code');
  authUrl.searchParams.set('scope', config.google.scope.join(' '));
  authUrl.searchParams.set('state', state);
  authUrl.searchParams.set('prompt', 'select_account');

  res.redirect(authUrl.toString());
}

export async function googleOAuthCallback(req: Request, res: Response) {
  try {
    const { code, state, error } = req.query;
    // Cancelled on Google's screen: back to sign in, no error message needed.
    if (error === 'access_denied') return res.redirect(`${clientUrl()}/login`);

    const storedState = readCookie(req, 'oauth_state');
    res.clearCookie('oauth_state');
    if (!state || state !== storedState) {
      return redirectToLoginError(res, 'Google sign-in took too long or was interrupted. Please try again.');
    }
    if (typeof code !== 'string') throw new Error('Missing authorization code.');

    finishOAuth(res, await handleGoogleCallback(code, String(state)));
  } catch (error) {
    console.error('[auth] Google OAuth error:', error);
    redirectToLoginError(res, oauthErrorMessage(error, 'Google'));
  }
}

// Microsoft OAuth routes
export function startMicrosoftOAuth(_req: Request, res: Response) {
  const config = getOAuthConfig();
  const clientId = config.microsoft.clientID;
  if (!isOAuthConfigured('microsoft') || !clientId) {
    return redirectToLoginError(res, 'Microsoft sign-in is not configured. Use email and password, or ask your administrator.');
  }

  const state = generateOAuthState();
  setOAuthStateCookie(res, state);
  
  const authUrl = new URL(config.microsoft.authorizationURL);
  authUrl.searchParams.set('client_id', clientId);
  authUrl.searchParams.set('redirect_uri', config.microsoft.callbackURL);
  authUrl.searchParams.set('response_type', 'code');
  authUrl.searchParams.set('scope', config.microsoft.scope.join(' '));
  authUrl.searchParams.set('state', state);
  
  res.redirect(authUrl.toString());
}

export async function microsoftOAuthCallback(req: Request, res: Response) {
  try {
    const { code, state } = req.query;
    const storedState = readCookie(req, 'oauth_state');
    
    if (!state || state !== storedState) {
      return res.status(400).json({ error: 'Invalid state parameter' });
    }
    
    res.clearCookie('oauth_state');
    
    if (typeof code !== 'string') throw new Error('Missing authorization code.');
    finishOAuth(res, await handleMicrosoftCallback(code, String(state)));
  } catch (error) {
    console.error('[auth] Microsoft OAuth error:', error);
    redirectToLoginError(res, oauthErrorMessage(error, 'Microsoft'));
  }
}

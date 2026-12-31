import axios from 'axios';
import User from '../models/User.js';
import { signAuthToken, signDepartmentChoiceToken, signGoogleSignupToken } from '../utils/authToken.js';
import { isDatabaseReady } from '../config/database.js';
import { checkCanSignIn } from './auth.service.js';
import { listSignInDepartments } from './department.service.js';
import { getOAuthConfig, type OAuthProvider } from '../config/oauth.js';

interface OAuthTokenResponse {
  access_token: string;
}

/** Profile fields read from the provider's user-info endpoint. */
interface OAuthProfile {
  email?: string;
  name?: string;
  given_name?: string;
  family_name?: string;
  /** Google only: whether Google has checked that the person owns this address. */
  verified_email?: boolean;
}

export async function handleGoogleCallback(code: string, _state?: string) {
  const config = getOAuthConfig();
  
  // Exchange code for tokens
  const tokenResponse = await axios.post<OAuthTokenResponse>('https://oauth2.googleapis.com/token', {
    code,
    client_id: config.google.clientID,
    client_secret: config.google.clientSecret,
    redirect_uri: config.google.callbackURL,
    grant_type: 'authorization_code',
  });

  const { access_token } = tokenResponse.data;

  // Get user profile
  const userResponse = await axios.get<OAuthProfile>('https://www.googleapis.com/oauth2/v2/userinfo', {
    headers: { Authorization: `Bearer ${access_token}` },
  });

  const profile = userResponse.data;
  return await processOAuthProfile('google', profile);
}

export async function handleMicrosoftCallback(code: string, _state?: string) {
  const config = getOAuthConfig();
  
  // Exchange code for tokens
  const tokenResponse = await axios.post<OAuthTokenResponse>(config.microsoft.tokenURL, {
    code,
    client_id: config.microsoft.clientID,
    client_secret: config.microsoft.clientSecret,
    redirect_uri: config.microsoft.callbackURL,
    grant_type: 'authorization_code',
  });

  const { access_token } = tokenResponse.data;

  // Get user profile
  const userResponse = await axios.get<OAuthProfile>(config.microsoft.userInfoURL, {
    headers: { Authorization: `Bearer ${access_token}` },
  });

  const profile = userResponse.data;
  return await processOAuthProfile('microsoft', profile);
}

/** A reason the person can act on (shown on the sign-in page). Any other error shows a generic message. */
export class OAuthUserError extends Error {}

/**
 * Where an OAuth sign-in ends: signed in (an approved account with this email); a clerk
 * choosing today's department first, like a password sign-in; or sign-up with a token
 * that proves the email, for someone who has no account yet.
 */
export type OAuthResult =
  | { kind: 'signedIn'; token: string }
  | { kind: 'chooseDepartment'; departmentToken: string }
  | { kind: 'signUp'; signupToken: string; email: string; fullName: string };

async function processOAuthProfile(provider: OAuthProvider, profile: OAuthProfile): Promise<OAuthResult> {
  const email = profile.email?.trim().toLowerCase();
  const fullName = profile.name || `${profile.given_name || ''} ${profile.family_name || ''}`.trim();

  if (!email) {
    throw new Error('Email is required from OAuth provider');
  }
  // Google says whether it checked the address; never match an account on an unchecked one.
  if (provider === 'google' && profile.verified_email === false) {
    throw new OAuthUserError('Your Google email address is not verified. Verify it with Google, or sign in with your password.');
  }
  if (!isDatabaseReady()) {
    throw new Error('OAuth sign-in requires a configured database.');
  }

  const user = await User.findOne({ email });
  if (!user) {
    // Only Google sign-up exists so far.
    if (provider !== 'google') throw new OAuthUserError('No account found with this email. Please sign up first.');
    return { kind: 'signUp', signupToken: signGoogleSignupToken(email, fullName), email, fullName };
  }

  // The same checks as a password sign-in: activated, company approved, account enabled.
  const result = await checkCanSignIn(user);
  if (!result.ok) {
    throw new OAuthUserError(result.message || 'This account cannot sign in yet.');
  }
  // Clerks may work in another department today, so they choose one before the session starts.
  if (result.user.role === 'clerk') {
    const departments = await listSignInDepartments(String(result.user.companyId || ''));
    if (departments.length) {
      return { kind: 'chooseDepartment', departmentToken: signDepartmentChoiceToken(String(user._id)) };
    }
  }
  return { kind: 'signedIn', token: signAuthToken(result.user) };
}

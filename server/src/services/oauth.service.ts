import axios from 'axios';
import { signAuthToken } from '../utils/authToken.js';
import { isDatabaseReady } from '../config/database.js';
import { toAuthUser } from './auth.service.js';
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

async function processOAuthProfile(provider: OAuthProvider, profile: OAuthProfile) {
  // Normalize profile data
  const email = profile.email;
  const fullName = profile.name || `${profile.given_name || ''} ${profile.family_name || ''}`.trim();
  
  if (!email) {
    throw new Error('Email is required from OAuth provider');
  }

  if (!isDatabaseReady()) {
    throw new Error('OAuth sign-in requires a configured database.');
  }
  return await handleMongoOAuth(email, fullName, provider);
}

async function handleMongoOAuth(email: string, _fullName: string, provider: OAuthProvider) {
  // Check if user exists
  const User = (await import('../models/User.js')).default;
  let user = await User.findOne({ email: email.toLowerCase().trim() });

  if (user) {
    // Existing user - check if active
    if (!user.isActive) {
      throw new Error('Your account is not active. Please contact support.');
    }
    
    // Update OAuth info if needed. `oauthProviders` is not a User schema path, so Mongoose
    // does not persist it; the cast only describes the ad-hoc property this code sets.
    const oauthUser = user as typeof user & { oauthProviders?: string[] };
    if (!oauthUser.oauthProviders) oauthUser.oauthProviders = [];
    if (!oauthUser.oauthProviders.includes(provider)) {
      oauthUser.oauthProviders.push(provider);
      await user.save();
    }
  } else {
    // New user - create account (this could be enhanced to show a registration form)
    throw new Error('No account found with this email. Please register first using email and password.');
  }

  const authUser = toAuthUser(user);
  if (!authUser) {
    throw new Error('No account found with this email. Please register first using email and password.');
  }
  const token = signAuthToken({
    id: authUser.id,
    role: authUser.role,
    companyId: authUser.companyId,
    email: authUser.email,
  });

  return { user: authUser, token };
}

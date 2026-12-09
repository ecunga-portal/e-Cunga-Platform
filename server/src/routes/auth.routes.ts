import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { registrationLogoUpload } from '../middleware/upload.js';
import * as authController from '../controllers/auth.controller.js';

/** /api/auth — sign-in, registration, profile, password and OAuth flows. */
const router = Router();

// Session
router.get('/demo-credentials', authController.getDemoCredentials);
router.post('/login', authController.login);
router.post('/register', registrationLogoUpload.single('logo'), authController.register);

// Current user
router.get('/me', requireAuth, authController.getMe);
router.patch('/me', requireAuth, authController.updateMe);
router.patch('/me/password', requireAuth, authController.changePassword);
router.post('/me/password-otp', requireAuth, authController.requestPasswordOtp);

// Password recovery & invites
router.post('/forgot-password', authController.forgotPassword);
router.post('/complete-invite', authController.completeInvite);
router.post('/resend-invite-otp', authController.resendInviteOtp);
router.post('/reset-password', authController.resetPassword);

// OAuth
router.get('/google', authController.startGoogleOAuth);
router.get('/google/callback', authController.googleOAuthCallback);
router.get('/microsoft', authController.startMicrosoftOAuth);
router.get('/microsoft/callback', authController.microsoftOAuthCallback);

export default router;

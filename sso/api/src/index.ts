import express from 'express';
import type { Request, Response } from 'express';
import cookieParser from 'cookie-parser';
import dotenv from 'dotenv';
import { corsMiddleware } from './middlewares/cors.js';
import { requireAuth } from './middlewares/auth.js';
import { turnstileGuard } from './middlewares/turnstileGuard.js';
import {
  validate,
  ssoLoginSchema,
  ssoRegisterSchema,
  ssoVerifyDeviceSchema,
  ssoForgotPasswordSchema,
  ssoResendVerificationSchema,
  ssoVerifyOtpSchema,
  ssoResetPasswordSchema,
  ssoChangePasswordSchema,
} from './middlewares/validate.js';
import {
  login,
  register,
  logout,
  getMe,
  verifyDevice,
  listDevices,
  revokeAllSessions,
  revokeSingleSession,
  forgotPassword,
  resendVerification,
  verifyOtp,
  verifyToken,
  resetPassword,
  changePassword,
} from './controllers/authController.js';
import { getPolicyLinks } from './controllers/policyController.js';
import { getFooterConfig } from './controllers/footerController.js';

dotenv.config();

const app = express();
const PORT = Number(process.env.PORT);

app.use(corsMiddleware);
app.use(cookieParser());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// 1. Health check cho Render Web Service & UptimeRobot
app.get('/health', (_req: Request, res: Response) => {
  res.json({
    status: 'ok',
    service: 'Huy Tutor Centralized SSO API Server',
    version: '2.0.1',
    tokenTtl: '3 days (259,200s)',
    timestamp: new Date().toISOString()
  });
});

// 2. Authentication routes
const authRouter = express.Router();

authRouter.post('/login', turnstileGuard, validate({ body: ssoLoginSchema }), login);
authRouter.post('/register', turnstileGuard, validate({ body: ssoRegisterSchema }), register);
authRouter.get('/policy-links', getPolicyLinks);
authRouter.post('/logout', logout);
authRouter.get('/logout', logout);
authRouter.post('/forgot-password', turnstileGuard, validate({ body: ssoForgotPasswordSchema }), forgotPassword);
authRouter.post('/resend-verification', turnstileGuard, validate({ body: ssoResendVerificationSchema }), resendVerification);
authRouter.get('/verify-token', verifyToken);
authRouter.post('/verify-token', verifyToken);
authRouter.get('/verify-otp', verifyOtp);
authRouter.post('/verify-otp', validate({ body: ssoVerifyOtpSchema }), verifyOtp);
authRouter.post('/reset-password', turnstileGuard, validate({ body: ssoResetPasswordSchema }), resetPassword);
authRouter.post('/change-password', requireAuth, validate({ body: ssoChangePasswordSchema }), changePassword);
authRouter.post('/update-password', requireAuth, validate({ body: ssoChangePasswordSchema }), changePassword);
authRouter.get('/me', requireAuth, getMe);
authRouter.post('/verify-device', requireAuth, validate({ body: ssoVerifyDeviceSchema }), verifyDevice);
authRouter.get('/devices', requireAuth, listDevices);
authRouter.post('/devices/revoke-all', requireAuth, revokeAllSessions);
authRouter.get('/sessions', requireAuth, listDevices);
authRouter.delete('/sessions/:id', requireAuth, revokeSingleSession);
authRouter.delete('/sessions', requireAuth, revokeAllSessions);

app.get('/api/site-configs/footer', getFooterConfig);
app.use('/api/auth', authRouter);

app.listen(PORT, () => {
  console.log(`[Huy Tutor SSO API] Listening on port ${PORT}`);
  console.log(`[Huy Tutor SSO API] Token & Session TTL: 3 Days (259,200 seconds)`);
});

export default app;

import express from 'express';
import type { Request, Response } from 'express';
import cookieParser from 'cookie-parser';
import dotenv from 'dotenv';
import { corsMiddleware } from './middlewares/cors.js';
import { registerAuthRoutes } from './controllers/authController.js';
import { getPolicyLinks } from './controllers/policyController.js';
import { getFooterConfig } from './controllers/footerController.js';

dotenv.config();

function validateRequiredEnv(): number {
  const requiredKeys = [
    'PORT',
    'JWT_SECRET',
    'SUPABASE_URL',
    'SUPABASE_SERVICE_ROLE_KEY',
    'SSO_URL',
    'SHOP_URL',
  ] as const;

  const missing = requiredKeys.filter((key) => !process.env[key]?.trim());
  if (missing.length > 0) {
    throw new Error(`[SSO_ENV_ERROR] Missing required environment variables: ${missing.join(', ')}`);
  }

  const port = Number(process.env.PORT);
  if (!Number.isInteger(port) || port <= 0 || port > 65535) {
    throw new Error(`[SSO_ENV_ERROR] Invalid PORT: "${process.env.PORT}". Must be a valid integer between 1 and 65535.`);
  }

  return port;
}

const app = express();
const PORT = validateRequiredEnv();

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

registerAuthRoutes(authRouter);
authRouter.get('/policy-links', getPolicyLinks);

app.get('/api/site-configs/footer', getFooterConfig);
app.use('/api/auth', authRouter);

app.listen(PORT, () => {
  console.log(`[Huy Tutor SSO API] Listening on port ${PORT}`);
  console.log(`[Huy Tutor SSO API] Token & Session TTL: 3 Days (259,200 seconds)`);
});

export default app;

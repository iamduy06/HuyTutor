import express from 'express';
import type { Request, Response } from 'express';
import cookieParser from 'cookie-parser';
import dotenv from 'dotenv';
import { corsMiddleware } from './middlewares/cors.js';
import { registerAuthRoutes } from './controllers/authController.js';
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

registerAuthRoutes(authRouter);
authRouter.get('/policy-links', getPolicyLinks);

app.get('/api/site-configs/footer', getFooterConfig);
app.use('/api/auth', authRouter);

app.listen(PORT, () => {
  console.log(`[Huy Tutor SSO API] Listening on port ${PORT}`);
  console.log(`[Huy Tutor SSO API] Token & Session TTL: 3 Days (259,200 seconds)`);
});

export default app;

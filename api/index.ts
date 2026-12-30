import { app } from '../src/server/app.ts';

/**
 * Vercel Serverless Function entrypoint for all /api/* routes.
 * Vercel routes /api/(.*) here via vercel.json.
 */
export default app;

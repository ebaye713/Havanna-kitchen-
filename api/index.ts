import { app } from '../src/server/app.ts';

/**
 * Disable Vercel's automatic body parser so Express captures the exact raw
 * request bytes needed to verify Paystack's HMAC-SHA512 webhook signature.
 */
export const config = {
  api: {
    bodyParser: false,
  },
};

/**
 * Vercel Serverless Function entrypoint for all /api/* routes.
 * Vercel routes /api/(.*) here via vercel.json.
 */
export default app;

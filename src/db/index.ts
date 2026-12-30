import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool, type PoolConfig } from 'pg';
import * as schema from './schema.ts';

declare global {
  var _postgresPool: Pool | undefined;
}

function buildPoolConfig(): PoolConfig {
  const isServerless = Boolean(process.env['VERCEL']);
  const connectionString = process.env['DATABASE_URL']?.trim();
  const baseLimits = {
    max: isServerless ? 3 : 10,
    idleTimeoutMillis: 10000,
    connectionTimeoutMillis: 10000,
  };

  if (connectionString) {
    const disableSsl = connectionString.includes('sslmode=disable');
    return {
      connectionString,
      ...baseLimits,
      ...(disableSsl ? {} : { ssl: { rejectUnauthorized: false } }),
    };
  }

  const host = process.env['SQL_HOST'];
  const isUnixSocket = Boolean(host && host.startsWith('/'));
  const useSsl = process.env['SQL_SSL'] === 'true' && !isUnixSocket;

  return {
    host,
    user: process.env['SQL_USER'],
    password: process.env['SQL_PASSWORD'],
    database: process.env['SQL_DB_NAME'],
    ...baseLimits,
    ...(useSsl ? { ssl: { rejectUnauthorized: false } } : {}),
  };
}

export const createPool = () => {
  if (!global._postgresPool) {
    global._postgresPool = new Pool(buildPoolConfig());

    global._postgresPool.on('error', (err) => {
      console.error('Unexpected error on idle SQL pool client:', err);
    });
  }
  return global._postgresPool;
};

const pool = createPool();
export const db = drizzle(pool, { schema });

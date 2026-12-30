import { Pool } from 'pg';
import { attachDatabasePool } from '@vercel/functions';
let pool;
export function database() {
  if (!pool) {
    if (!process.env.DATABASE_URL) throw new Error('Database not configured');
    pool = new Pool({connectionString:process.env.DATABASE_URL,max:3,idleTimeoutMillis:5000,connectionTimeoutMillis:12000});
    attachDatabasePool(pool);
  }
  return pool;
}
export async function transaction(fn) {
  const c=await database().connect();
  try {await c.query('BEGIN'); const result=await fn(c); await c.query('COMMIT'); return result;}
  catch(e){await c.query('ROLLBACK'); throw e;} finally{c.release();}
}

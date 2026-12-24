import pg from 'pg';
import { readFile } from 'node:fs/promises';
import { randomUUID, createHash } from 'node:crypto';
export const digest = value => createHash('sha256').update(value).digest('hex');
export async function store(databaseUrl) {
  const pool=new pg.Pool({connectionString:databaseUrl,max:5});
  await pool.query(await readFile(new URL('./schema.sql',import.meta.url),'utf8'));
  return {
    async getSession(token) { const r=await pool.query('SELECT payload FROM yesbid_sessions WHERE token_hash=$1 AND expires_at>$2',[digest(token),Date.now()]);return r.rows[0]?.payload; },
    async saveSession(token,payload,expiresAt) { await pool.query('INSERT INTO yesbid_sessions VALUES($1,$2,$3) ON CONFLICT(token_hash) DO UPDATE SET payload=$2,expires_at=$3',[digest(token),payload,expiresAt]); },
    async deleteSession(token) { await pool.query('DELETE FROM yesbid_sessions WHERE token_hash=$1',[digest(token)]); },
    async purge() { await pool.query('DELETE FROM yesbid_sessions WHERE expires_at<$1',[Date.now()]); },
    async notices() { return (await pool.query('SELECT id,payload FROM yesbid_notices')).rows.map(r=>({...r.payload,id:r.id})); },
    async notice(id) { if(!/^[0-9a-f-]{36}$/.test(id)) return null; const r=await pool.query('SELECT id,payload FROM yesbid_notices WHERE id=$1',[id]);return r.rows[0]?{...r.rows[0].payload,id:r.rows[0].id}:null; },
    async replaceFeed(feed,notices) {
      const c=await pool.connect();
      try { await c.query('BEGIN');
        for(const n of notices) await c.query('INSERT INTO yesbid_notices(id,source_key,feed,payload) VALUES($1,$2,$3,$4) ON CONFLICT(source_key) DO UPDATE SET payload=$4',[randomUUID(),feed+':'+n.id,feed,n]);
        await c.query('DELETE FROM yesbid_notices WHERE feed=$1 AND NOT(source_key=ANY($2::text[]))',[feed,notices.map(n=>feed+':'+n.id)]);
        await c.query('COMMIT');
      } catch(e) { await c.query('ROLLBACK');throw e; } finally { c.release(); }
    }
  };
}

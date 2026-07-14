import pg from 'pg';
const { Pool } = pg;

const connectionString = process.env.DATABASE_URL || `postgresql://${process.env.PGUSER || 'admin'}:${process.env.PGPASSWORD || 'admin'}@${process.env.PGHOST || 'localhost'}:${process.env.PGPORT || '5433'}/${process.env.PGDATABASE || 'projeto_db'}`;

export const db = new Pool({ connectionString });
// https://node-postgres.com/
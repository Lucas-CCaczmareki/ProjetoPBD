import pg from 'pg';
const { Pool } = pg; // pool de conexões (~10 simultaneas) para suportar requisições concorrentes e melhroar througput
export const db = new Pool({ user: 'admin', password: 'admin', host: 'localhost', port: 5432, database: 'projeto_db' });
// https://node-postgres.com/
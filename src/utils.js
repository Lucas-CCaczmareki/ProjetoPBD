import { scrypt, randomBytes, timingSafeEqual } from 'crypto';
import { promisify } from 'util';
import { db } from './db.js';

const scryptAsync = promisify(scrypt);

export const hashSenha = async (senha) => {
  const salt = randomBytes(16).toString('hex');
  const hash = await scryptAsync(senha, salt, 64);
  return `${salt}:${hash.toString('hex')}`;
};

export const verificarSenha = async (senha, armazenada) => {
  const [salt, hashHex] = armazenada.split(':');
  const hash = await scryptAsync(senha, salt, 64);
  return timingSafeEqual(hash, Buffer.from(hashHex, 'hex'));
};

export const limparCPF = (cpf = '') => cpf.replace(/\D/g, '');

// aqui acho q ta com problema na hora de cadastrar
export const validarCPF = (cpf) => {
  cpf = limparCPF(cpf);
  if (cpf.length !== 11 || /^(\d)\1{10}$/.test(cpf)) return false;
  let s = 0, r;
  for (let i = 0; i < 9; i++) s += +cpf[i] * (10 - i);
  r = (s * 10) % 11; if (r >= 10) r = 0;
  if (r !== +cpf[9]) return false;
  s = 0;
  for (let i = 0; i < 10; i++) s += +cpf[i] * (11 - i);
  r = (s * 10) % 11; if (r >= 10) r = 0;
  return r === +cpf[10];
};

export const fmt = (d) => d ? new Date(d).toLocaleDateString('pt-BR') : '';

export const fmtData = (dia, mes, ano) =>
  `${String(dia).padStart(2, '0')}/${String(mes).padStart(2, '0')}/${ano}`;

export const auth = async (req, res, next) => {
  const { rows } = await db.query('SELECT * FROM pessoa WHERE cpf=$1', [req.cookies.cpf || '']);
  if (!rows[0]) return res.redirect('/login');
  req.user = rows[0];
  next();
};

export const adminOnly = (req, res, next) =>
  req.user?.is_admin ? next() : res.status(403).send('Acesso negado');

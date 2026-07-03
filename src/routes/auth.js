import { Router } from 'express';
import { db } from '../db.js';
import { limparCPF, validarCPF, hashSenha, verificarSenha } from '../utils.js';

const router = Router();

router.get('/login', (req, res) =>
  res.render('login', { error: req.query.error })
);

router.post('/login/check', async (req, res) => {
  const cpf = limparCPF(req.body.cpf);
  const senha = req.body.senha?.trim();

  if (!validarCPF(cpf)) return res.redirect('/login?error=CPF+inválido');

  if (!senha) return res.redirect('/login?error=Senha+obrigatória');

  const { rows } = await db.query('SELECT * FROM pessoa WHERE cpf=$1', [cpf]);

  if (!rows[0]) return res.redirect('/login?error=CPF+não+cadastrado.+Crie+sua+conta');

  const ok = await verificarSenha(senha, rows[0].senha);

  if (!ok) return res.redirect('/login?error=Senha+incorreta');
  
  res.cookie('cpf', cpf, { httpOnly: true, sameSite: 'lax' });
  res.redirect('/atividades');
});

router.get('/register', (req, res) =>
  res.render('register', { error: req.query.error })
);

router.post('/register', async (req, res) => {
  const cpf = limparCPF(req.body.cpf);
  const nome = req.body.nome?.trim();
  const email = req.body.email?.trim();
  const senha = req.body.senha?.trim();
  if (!validarCPF(cpf)) return res.redirect('/register?error=CPF+inválido');
  if (!nome || nome.length < 3) return res.redirect('/register?error=Nome+muito+curto');
  if (!senha || senha.length < 6) return res.redirect('/register?error=Senha+mínimo+6+caracteres');
  try {
    const hash = await hashSenha(senha);
    await db.query('INSERT INTO pessoa (cpf, nome, email, senha) VALUES ($1,$2,$3,$4)', [cpf, nome, email, hash]);
    res.cookie('cpf', cpf, { httpOnly: true, sameSite: 'lax' });
    res.redirect('/atividades');
  } catch {
    res.redirect('/register?error=CPF+ou+e-mail+já+cadastrado');
  }
});

router.get('/logout', (req, res) => { res.clearCookie('cpf'); res.redirect('/login'); });

export default router;

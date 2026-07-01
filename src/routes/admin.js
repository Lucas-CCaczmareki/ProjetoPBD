import { Router } from 'express';
import { db } from '../db.js';
import { auth, adminOnly, fmtData, fmt } from '../utils.js';

const router = Router();

router.get('/admin', auth, adminOnly, async (req, res) => {
  const { rows: locais }         = await db.query('SELECT * FROM local ORDER BY cidade, rua');
  const { rows: locaisUsados }   = await db.query('SELECT DISTINCT id_local FROM evento_local');
  const { rows: eventosComAtiv } = await db.query('SELECT DISTINCT id_evento FROM atividade');
  const locaisUsadosIds   = new Set(locaisUsados.map(r => r.id_local));
  const eventosComAtivIds = new Set(eventosComAtiv.map(r => r.id_evento));
  const { rows: eventos } = await db.query(`
    SELECT e.id, e.nome, e.data_inicio, e.data_fim,
           STRING_AGG(l.cidade || ' — ' || l.rua || ', ' || l.numero, ' / ' ORDER BY l.cidade) AS locais_str
    FROM evento e
    LEFT JOIN evento_local el ON el.id_evento = e.id
    LEFT JOIN local l ON l.id = el.id_local
    GROUP BY e.id, e.nome, e.data_inicio, e.data_fim
    ORDER BY e.data_inicio
  `);
  const { rows: atividades } = await db.query(`
    SELECT a.id, a.nome, a.sala, a.hora_inicio, a.hora_fim, a.data_inicio, a.concluida, a.id_evento,
           p.nome AS responsavel_nome
    FROM atividade a JOIN pessoa p ON p.cpf = a.cpf_responsavel ORDER BY a.nome
  `);
  res.render('admin', { user: req.user, locais, eventos, atividades, locaisUsadosIds, eventosComAtivIds, fmtData, fmt, error: req.query.error });
});

// Somente admin cria locais
router.post('/admin/local/criar', auth, adminOnly, async (req, res) => {
  const { rua, numero, cidade } = req.body;
  await db.query('INSERT INTO local (rua, numero, cidade) VALUES ($1,$2,$3)', [rua, numero, cidade]);
  res.redirect('/admin');
});

router.post('/admin/local/:id/deletar', auth, adminOnly, async (req, res) => {
  const { rows } = await db.query('SELECT 1 FROM evento_local WHERE id_local=$1 LIMIT 1', [req.params.id]);
  if (rows[0]) return res.redirect('/admin?error=Local+está+vinculado+a+um+evento+e+não+pode+ser+excluído');
  await db.query('DELETE FROM local WHERE id=$1', [req.params.id]);
  res.redirect('/admin');
});

// Somente admin cria eventos; seleciona N locais existentes
router.post('/admin/evento/criar', auth, adminOnly, async (req, res) => {
  const { nome, data_inicio, data_fim, local_ids } = req.body;
  const ids = [].concat(local_ids || []);
  if (!ids.length) return res.redirect('/admin?error=Selecione+pelo+menos+um+local');
  const hoje = new Date().toISOString().slice(0, 10);
  if (data_inicio < hoje) return res.redirect('/admin?error=Data+de+início+não+pode+ser+no+passado');
  if (data_fim < data_inicio) return res.redirect('/admin?error=Data+fim+deve+ser+posterior+ao+início');
  const { rows: [ev] } = await db.query(
    'INSERT INTO evento (nome, data_inicio, data_fim) VALUES ($1,$2,$3) RETURNING id',
    [nome, data_inicio, data_fim]
  );
  for (const id_local of ids)
    await db.query('INSERT INTO evento_local (id_evento, id_local) VALUES ($1,$2)', [ev.id, Number(id_local)]);
  res.redirect('/admin');
});

router.post('/admin/evento/:id/deletar', auth, adminOnly, async (req, res) => {
  const { rows } = await db.query('SELECT 1 FROM atividade WHERE id_evento=$1 LIMIT 1', [req.params.id]);
  if (rows[0]) return res.redirect('/admin?error=Evento+possui+atividades+e+não+pode+ser+excluído');
  await db.query('DELETE FROM evento WHERE id=$1', [req.params.id]);
  res.redirect('/admin');
});

router.post('/admin/atividade/:id/deletar', auth, adminOnly, async (req, res) => {
  await db.query('DELETE FROM atividade WHERE id=$1', [req.params.id]);
  res.redirect('/admin');
});

export default router;

import { Router } from 'express';
import { db } from '../db.js';
import { auth, limparCPF, validarCPF, fmt, fmtData } from '../utils.js';

const router = Router();

const validarDatas = (data_inicio, hora_inicio, data_fim, hora_fim) =>
  new Date(`${data_fim}T${hora_fim}`) > new Date(`${data_inicio}T${hora_inicio}`);

router.get('/atividades', auth, async (req, res) => {
  const { rows: todas } = await db.query(`
    SELECT a.*, e.nome AS evento_nome, e.data_inicio AS evento_inicio, e.data_fim AS evento_fim
    FROM atividade a JOIN evento e ON e.id = a.id_evento
    ORDER BY e.data_inicio, a.nome
  `);
  const { rows: apresentando } = await db.query(`
    SELECT DISTINCT a.id FROM atividade a
    LEFT JOIN ministra m ON m.id_atividade = a.id AND m.cpf_pessoa=$1
    WHERE a.cpf_responsavel=$1 OR m.cpf_pessoa=$1
  `, [req.user.cpf]);
  const { rows: assistindo } = await db.query(`
    SELECT DISTINCT id_atividade AS id FROM presenca WHERE cpf_pessoa=$1
  `, [req.user.cpf]);
  const apresentandoIds = new Set(apresentando.map(r => r.id));
  const assistindoIds   = new Set(assistindo.map(r => r.id));
  res.render('atividades', { user: req.user, todas, apresentandoIds, assistindoIds, fmt });
});

router.get('/atividades/criar', auth, async (req, res) => {
  const { rows: pares } = await db.query(`
    SELECT e.id AS id_evento, e.nome AS evento_nome,
           e.data_inicio AS evento_inicio, e.data_fim AS evento_fim,
           l.id AS id_local, l.rua, l.numero, l.cidade
    FROM evento e
    JOIN evento_local el ON el.id_evento = e.id
    JOIN local l ON l.id = el.id_local
    ORDER BY e.data_inicio, e.nome, l.cidade
  `);
  res.render('criar-atividade', { user: req.user, pares, fmtData, error: req.query.error });
});

router.post('/atividades/criar', auth, async (req, res) => {
  const { nome, sala, data_inicio, hora_inicio, data_fim, hora_fim, evento_local: evLoc } = req.body;
  if (!evLoc) return res.redirect('/atividades/criar?error=Selecione+o+evento+e+local');
  if (!validarDatas(data_inicio, hora_inicio, data_fim, hora_fim))
    return res.redirect('/atividades/criar?error=Data%2Fhora+fim+deve+ser+posterior+ao+início');
  const [id_evento, id_local] = evLoc.split(':').map(Number);
  const { rows: [ev] } = await db.query('SELECT data_inicio, data_fim FROM evento WHERE id=$1', [id_evento]);
  const evInicio = ev.data_inicio.toISOString().slice(0, 10);
  const evFim    = ev.data_fim.toISOString().slice(0, 10);
  if (data_inicio < evInicio || data_fim > evFim)
    return res.redirect(`/atividades/criar?error=Datas+da+atividade+devem+estar+dentro+do+período+do+evento+(${evInicio}+a+${evFim})`);
  await db.query('INSERT INTO apresentador (cpf_pessoa) VALUES ($1) ON CONFLICT DO NOTHING', [req.user.cpf]);
  const { rows: [at] } = await db.query(
    `INSERT INTO atividade (nome, sala, data_inicio, hora_inicio, data_fim, hora_fim, id_evento, id_local, cpf_responsavel)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`,
    [nome, sala, data_inicio, hora_inicio, data_fim, hora_fim, id_evento, id_local, req.user.cpf]
  );
  // trigger tg_responsavel_automatico insere em ministra
  res.redirect(`/atividades/${at.id}`);
});

router.get('/atividades/:id', auth, async (req, res) => {
  const { rows: [atividade] } = await db.query(`
    SELECT a.*, e.nome AS evento_nome FROM atividade a
    JOIN evento e ON e.id = a.id_evento WHERE a.id=$1
  `, [req.params.id]);
  if (!atividade) return res.status(404).send('Não encontrado');
  const { rows: ministrantes } = await db.query(`
    SELECT p.* FROM ministra m JOIN pessoa p ON p.cpf = m.cpf_pessoa WHERE m.id_atividade=$1
  `, [req.params.id]);
  const { rows: espectadores } = await db.query(`
    SELECT pr.cpf_pessoa, pr.presenca_confirmada, p.nome
    FROM presenca pr JOIN pessoa p ON p.cpf = pr.cpf_pessoa
    WHERE pr.id_atividade=$1 ORDER BY p.nome
  `, [req.params.id]);
  const role = atividade.cpf_responsavel === req.user.cpf ? 'responsavel'
    : ministrantes.some(m => m.cpf === req.user.cpf) ? 'ministrante' : 'espectador';
  const jaRegistrado = espectadores.some(e => e.cpf_pessoa === req.user.cpf);
  res.render('atividade', { user: req.user, atividade, ministrantes, espectadores, role, jaRegistrado, fmt, error: req.query.error });
});

router.post('/atividades/:id/editar', auth, async (req, res) => {
  const { rows: [at] } = await db.query('SELECT cpf_responsavel, id_evento FROM atividade WHERE id=$1', [req.params.id]);
  if (at?.cpf_responsavel !== req.user.cpf) return res.status(403).send('Acesso negado');
  const { nome, sala, data_inicio, hora_inicio, data_fim, hora_fim } = req.body;
  if (!validarDatas(data_inicio, hora_inicio, data_fim, hora_fim))
    return res.redirect(`/atividades/${req.params.id}?error=Data%2Fhora+fim+deve+ser+posterior+ao+início`);
  const { rows: [ev] } = await db.query('SELECT data_inicio, data_fim FROM evento WHERE id=$1', [at.id_evento]);
  const evInicio = ev.data_inicio.toISOString().slice(0, 10);
  const evFim    = ev.data_fim.toISOString().slice(0, 10);
  if (data_inicio < evInicio || data_fim > evFim)
    return res.redirect(`/atividades/${req.params.id}?error=Datas+fora+do+período+do+evento+(${evInicio}+a+${evFim})`);
  await db.query(
    'UPDATE atividade SET nome=$1, sala=$2, data_inicio=$3, hora_inicio=$4, data_fim=$5, hora_fim=$6 WHERE id=$7',
    [nome, sala, data_inicio, hora_inicio, data_fim, hora_fim, req.params.id]
  );
  res.redirect(`/atividades/${req.params.id}`);
});

router.post('/atividades/:id/deletar', auth, async (req, res) => {
  const { rows: [at] } = await db.query('SELECT cpf_responsavel FROM atividade WHERE id=$1', [req.params.id]);
  if (at?.cpf_responsavel !== req.user.cpf) return res.status(403).send('Acesso negado');
  await db.query('DELETE FROM atividade WHERE id=$1', [req.params.id]);
  res.redirect('/atividades');
});

router.post('/atividades/:id/add-ministrante', auth, async (req, res) => {
  const id = req.params.id;
  const { rows: [at] } = await db.query('SELECT cpf_responsavel FROM atividade WHERE id=$1', [id]);
  if (at?.cpf_responsavel !== req.user.cpf) return res.status(403).send('Acesso negado');
  const cpf = limparCPF(req.body.cpf);
  if (!validarCPF(cpf)) return res.redirect(`/atividades/${id}?error=CPF+inválido`);
  const { rows } = await db.query('SELECT cpf FROM pessoa WHERE cpf=$1', [cpf]);
  if (!rows[0]) return res.redirect(`/atividades/${id}?error=CPF+não+encontrado`);
  await db.query('INSERT INTO apresentador (cpf_pessoa) VALUES ($1) ON CONFLICT DO NOTHING', [cpf]);
  await db.query('INSERT INTO ministra (id_atividade, cpf_pessoa) VALUES ($1,$2) ON CONFLICT DO NOTHING', [id, cpf]);
  res.redirect(`/atividades/${id}`);
});

router.post('/atividades/:id/remove-ministrante', auth, async (req, res) => {
  const { rows: [at] } = await db.query('SELECT cpf_responsavel FROM atividade WHERE id=$1', [req.params.id]);
  if (at?.cpf_responsavel !== req.user.cpf) return res.status(403).send('Acesso negado');
  await db.query('DELETE FROM ministra WHERE id_atividade=$1 AND cpf_pessoa=$2', [req.params.id, req.body.cpf]);
  res.redirect(`/atividades/${req.params.id}`);
});

router.post('/atividades/:id/transferir', auth, async (req, res) => {
  const id = req.params.id;
  const { rows: [at] } = await db.query('SELECT cpf_responsavel FROM atividade WHERE id=$1', [id]);
  if (at?.cpf_responsavel !== req.user.cpf) return res.status(403).send('Acesso negado');
  const { rows: mins } = await db.query('SELECT cpf_pessoa FROM ministra WHERE id_atividade=$1', [id]);
  if (!mins.find(m => m.cpf_pessoa === req.body.cpf))
    return res.redirect(`/atividades/${id}?error=Pessoa+deve+ser+ministrante+primeiro`);
  await db.query('UPDATE atividade SET cpf_responsavel=$1 WHERE id=$2', [req.body.cpf, id]);
  res.redirect(`/atividades/${id}`);
});

router.post('/atividades/:id/sair', auth, async (req, res) => {
  const { rows: mins } = await db.query('SELECT cpf_pessoa FROM ministra WHERE id_atividade=$1', [req.params.id]);
  if (mins.length <= 1) return res.redirect(`/atividades/${req.params.id}?error=Você+é+o+único+ministrante`);
  await db.query('DELETE FROM ministra WHERE id_atividade=$1 AND cpf_pessoa=$2', [req.params.id, req.user.cpf]);
  res.redirect('/atividades');
});

// Espectador se auto-registra
router.post('/atividades/:id/participar', auth, async (req, res) => {
  const id = req.params.id;
  const { rows: [at] } = await db.query('SELECT concluida FROM atividade WHERE id=$1', [id]);
  if (at?.concluida) return res.redirect(`/atividades/${id}?error=Atividade+já+concluída`);
  const { rows: jaMinistrante } = await db.query(
    'SELECT 1 FROM ministra WHERE id_atividade=$1 AND cpf_pessoa=$2', [id, req.user.cpf]
  );
  if (jaMinistrante[0]) return res.redirect(`/atividades/${id}?error=Você+já+é+ministrante`);
  await db.query('INSERT INTO espectador (cpf_pessoa) VALUES ($1) ON CONFLICT DO NOTHING', [req.user.cpf]);
  try {
    await db.query('INSERT INTO presenca (id_atividade, cpf_pessoa) VALUES ($1,$2)', [id, req.user.cpf]);
  } catch { /* já registrado */ }
  res.redirect(`/atividades/${id}`);
});

// Responsável finaliza: marca presença dos confirmados, seta concluida=TRUE
router.post('/atividades/:id/concluir', auth, async (req, res) => {
  const id = req.params.id;
  const { rows: [at] } = await db.query('SELECT cpf_responsavel, data_fim, hora_fim FROM atividade WHERE id=$1', [id]);
  if (at?.cpf_responsavel !== req.user.cpf) return res.status(403).send('Acesso negado');

  const presentes = [].concat(req.body.cpfs_presentes || []);
  for (const cpf of presentes) {
    // trigger tg_gerar_certificado_espectador dispara no UPDATE se mudar de FALSE → TRUE
    await db.query(
      'UPDATE presenca SET presenca_confirmada=TRUE WHERE id_atividade=$1 AND cpf_pessoa=$2 AND presenca_confirmada=FALSE',
      [id, cpf]
    );
  }

  // trigger tg_gerar_certs_apresentador dispara aqui
  await db.query('UPDATE atividade SET concluida=TRUE WHERE id=$1', [id]);
  res.redirect(`/atividades/${id}`);
});

export default router;

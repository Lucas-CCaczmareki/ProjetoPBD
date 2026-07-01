import { Router } from 'express';
import { db } from '../db.js';
import { auth } from '../utils.js';

const router = Router();

router.get('/certificados', auth, async (req, res) => {
  const { rows: apresentador } = await db.query(`
    SELECT
      p.nome AS pessoa_nome,
      e.nome AS evento_nome,
      a.nome AS atividade_nome,
      EXTRACT(EPOCH FROM ((a.data_fim + a.hora_fim) - (a.data_inicio + a.hora_inicio)))::INT / 3600 AS horas,
      (EXTRACT(EPOCH FROM ((a.data_fim + a.hora_fim) - (a.data_inicio + a.hora_inicio)))::INT % 3600) / 60 AS minutos,
      EXTRACT(DAY   FROM a.data_inicio)::INT AS atividade_dia,
      EXTRACT(MONTH FROM a.data_inicio)::INT AS atividade_mes,
      EXTRACT(YEAR  FROM a.data_inicio)::INT AS atividade_ano,
      c.dia_emissao, c.mes_emissao, c.ano_emissao,
      'apresentador' AS tipo
    FROM ministra m
    JOIN certificado_apresentador c ON c.id = m.id_certificado
    JOIN atividade a ON a.id = m.id_atividade
    JOIN evento e ON e.id = a.id_evento
    JOIN pessoa p ON p.cpf = m.cpf_pessoa
    WHERE m.cpf_pessoa=$1 ORDER BY c.ano_emissao DESC, c.mes_emissao DESC, c.dia_emissao DESC
  `, [req.user.cpf]);

  const { rows: espectador } = await db.query(`
    SELECT
      p.nome AS pessoa_nome,
      e.nome AS evento_nome,
      a.nome AS atividade_nome,
      EXTRACT(EPOCH FROM ((a.data_fim + a.hora_fim) - (a.data_inicio + a.hora_inicio)))::INT / 3600 AS horas,
      (EXTRACT(EPOCH FROM ((a.data_fim + a.hora_fim) - (a.data_inicio + a.hora_inicio)))::INT % 3600) / 60 AS minutos,
      EXTRACT(DAY   FROM a.data_inicio)::INT AS atividade_dia,
      EXTRACT(MONTH FROM a.data_inicio)::INT AS atividade_mes,
      EXTRACT(YEAR  FROM a.data_inicio)::INT AS atividade_ano,
      c.dia_emissao, c.mes_emissao, c.ano_emissao,
      'espectador' AS tipo
    FROM presenca pr
    JOIN certificado_espectador c ON c.id = pr.id_certificado
    JOIN atividade a ON a.id = pr.id_atividade
    JOIN evento e ON e.id = a.id_evento
    JOIN pessoa p ON p.cpf = pr.cpf_pessoa
    WHERE pr.cpf_pessoa=$1 ORDER BY c.ano_emissao DESC, c.mes_emissao DESC, c.dia_emissao DESC
  `, [req.user.cpf]);

  res.render('certificados', { user: req.user, certificados: [...apresentador, ...espectador] });
});

export default router;

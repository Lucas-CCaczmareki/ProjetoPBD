-- ============================================================
-- QUERIES POR TELA / ROTA
-- ============================================================


-- # Login (/login/check)
SELECT * FROM pessoa WHERE cpf=$1;


-- # Registro (/register)
INSERT INTO pessoa (cpf, nome, email, senha) VALUES ($1,$2,$3,$4);


-- # Middleware de autenticação (usado em todas as rotas protegidas)
SELECT * FROM pessoa WHERE cpf=$1;


-- # Admin (/admin)
SELECT * FROM local ORDER BY cidade, rua;

SELECT DISTINCT id_local FROM evento_local;

SELECT DISTINCT id_evento FROM atividade;

SELECT e.id, e.nome, e.data_inicio, e.data_fim,
       STRING_AGG(l.cidade || ' — ' || l.rua || ', ' || l.numero, ' / ' ORDER BY l.cidade) AS locais_str
FROM evento e
LEFT JOIN evento_local el ON el.id_evento = e.id
LEFT JOIN local l ON l.id = el.id_local
GROUP BY e.id, e.nome, e.data_inicio, e.data_fim
ORDER BY e.data_inicio;

SELECT a.id, a.nome, a.sala, a.hora_inicio, a.hora_fim, a.data_inicio, a.concluida, a.id_evento,
       p.nome AS responsavel_nome
FROM atividade a JOIN pessoa p ON p.cpf = a.cpf_responsavel ORDER BY a.nome;


-- # Admin - Criar Local (/admin/local/criar)
INSERT INTO local (rua, numero, cidade) VALUES ($1,$2,$3);


-- # Admin - Deletar Local (/admin/local/:id/deletar)
-- guarda: bloqueia se local está em uso
SELECT 1 FROM evento_local WHERE id_local=$1 LIMIT 1;

DELETE FROM local WHERE id=$1;


-- # Admin - Criar Evento (/admin/evento/criar)
INSERT INTO evento (nome, data_inicio, data_fim) VALUES ($1,$2,$3) RETURNING id;

INSERT INTO evento_local (id_evento, id_local) VALUES ($1,$2);


-- # Admin - Deletar Evento (/admin/evento/:id/deletar)
-- guarda: bloqueia se evento tem atividades
SELECT 1 FROM atividade WHERE id_evento=$1 LIMIT 1;

DELETE FROM evento WHERE id=$1;


-- # Admin - Deletar Atividade (/admin/atividade/:id/deletar)
DELETE FROM atividade WHERE id=$1;


-- # Lista de Atividades (/atividades)
SELECT a.*, e.nome AS evento_nome, e.data_inicio AS evento_inicio, e.data_fim AS evento_fim
FROM atividade a JOIN evento e ON e.id = a.id_evento
ORDER BY e.data_inicio, a.nome;

-- atividades que o usuário ministra (como responsável ou ministrante)
SELECT DISTINCT a.id FROM atividade a
LEFT JOIN ministra m ON m.id_atividade = a.id AND m.cpf_pessoa=$1
WHERE a.cpf_responsavel=$1 OR m.cpf_pessoa=$1;

-- atividades em que o usuário está inscrito como espectador
SELECT DISTINCT id_atividade AS id FROM presenca WHERE cpf_pessoa=$1;


-- # Criar Atividade - Formulário (/atividades/criar GET)
SELECT e.id AS id_evento, e.nome AS evento_nome,
       e.data_inicio AS evento_inicio, e.data_fim AS evento_fim,
       l.id AS id_local, l.rua, l.numero, l.cidade
FROM evento e
JOIN evento_local el ON el.id_evento = e.id
JOIN local l ON l.id = el.id_local
ORDER BY e.data_inicio, e.nome, l.cidade;


-- # Criar Atividade - Salvar (/atividades/criar POST)
-- valida que datas da atividade estão dentro do período do evento
SELECT data_inicio, data_fim FROM evento WHERE id=$1;

INSERT INTO apresentador (cpf_pessoa) VALUES ($1) ON CONFLICT DO NOTHING;

INSERT INTO atividade (nome, sala, data_inicio, hora_inicio, data_fim, hora_fim, id_evento, id_local, cpf_responsavel)
VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id;
-- trigger tg_responsavel_automatico insere o criador em ministra automaticamente


-- # Detalhe da Atividade (/atividades/:id GET)
SELECT a.*, e.nome AS evento_nome FROM atividade a
JOIN evento e ON e.id = a.id_evento WHERE a.id=$1;

SELECT p.* FROM ministra m JOIN pessoa p ON p.cpf = m.cpf_pessoa WHERE m.id_atividade=$1;

SELECT pr.cpf_pessoa, pr.presenca_confirmada, p.nome
FROM presenca pr JOIN pessoa p ON p.cpf = pr.cpf_pessoa
WHERE pr.id_atividade=$1 ORDER BY p.nome;


-- # Editar Atividade (/atividades/:id/editar POST)
SELECT cpf_responsavel, id_evento FROM atividade WHERE id=$1;

SELECT data_inicio, data_fim FROM evento WHERE id=$1;

UPDATE atividade SET nome=$1, sala=$2, data_inicio=$3, hora_inicio=$4, data_fim=$5, hora_fim=$6 WHERE id=$7;


-- # Deletar Atividade (/atividades/:id/deletar POST)
SELECT cpf_responsavel FROM atividade WHERE id=$1;

DELETE FROM atividade WHERE id=$1;


-- # Adicionar Ministrante (/atividades/:id/add-ministrante POST)
SELECT cpf_responsavel FROM atividade WHERE id=$1;

SELECT cpf FROM pessoa WHERE cpf=$1;

INSERT INTO apresentador (cpf_pessoa) VALUES ($1) ON CONFLICT DO NOTHING;

INSERT INTO ministra (id_atividade, cpf_pessoa) VALUES ($1,$2) ON CONFLICT DO NOTHING;


-- # Remover Ministrante (/atividades/:id/remove-ministrante POST)
SELECT cpf_responsavel FROM atividade WHERE id=$1;

DELETE FROM ministra WHERE id_atividade=$1 AND cpf_pessoa=$2;


-- # Transferir Responsabilidade (/atividades/:id/transferir POST)
SELECT cpf_responsavel FROM atividade WHERE id=$1;

SELECT cpf_pessoa FROM ministra WHERE id_atividade=$1;

UPDATE atividade SET cpf_responsavel=$1 WHERE id=$2;


-- # Sair como Ministrante (/atividades/:id/sair POST)
SELECT cpf_pessoa FROM ministra WHERE id_atividade=$1;

DELETE FROM ministra WHERE id_atividade=$1 AND cpf_pessoa=$2;


-- # Participar como Espectador (/atividades/:id/participar POST)
SELECT concluida FROM atividade WHERE id=$1;

SELECT 1 FROM ministra WHERE id_atividade=$1 AND cpf_pessoa=$2;

INSERT INTO espectador (cpf_pessoa) VALUES ($1) ON CONFLICT DO NOTHING;

INSERT INTO presenca (id_atividade, cpf_pessoa) VALUES ($1,$2);


-- # Concluir Atividade (/atividades/:id/concluir POST)
SELECT cpf_responsavel, data_fim, hora_fim FROM atividade WHERE id=$1;

-- executado para cada CPF marcado presente
UPDATE presenca SET presenca_confirmada=TRUE
WHERE id_atividade=$1 AND cpf_pessoa=$2 AND presenca_confirmada=FALSE;
-- trigger tg_gerar_certificado_espectador dispara no UPDATE FALSE→TRUE

UPDATE atividade SET concluida=TRUE WHERE id=$1;
-- trigger tg_gerar_certs_apresentador dispara aqui


-- # Certificados (/certificados)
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
WHERE m.cpf_pessoa=$1 ORDER BY c.ano_emissao DESC, c.mes_emissao DESC, c.dia_emissao DESC;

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
WHERE pr.cpf_pessoa=$1 ORDER BY c.ano_emissao DESC, c.mes_emissao DESC, c.dia_emissao DESC;

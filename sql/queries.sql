-- ============================================================
-- QUERIES.SQL
-- Consultas de demonstração exigidas pelo enunciado
-- Mínimo de 6 consultas, sendo ao menos 4 com JOIN entre tabelas
-- Valores fixos compatíveis com os dados do inserts.sql
-- ============================================================


-- ------------------------------------------------------------
-- 1) [SEM JOIN] Lista todos os locais cadastrados, ordenados
--    por cidade e rua
-- ------------------------------------------------------------
SELECT *
FROM local
ORDER BY cidade, rua;


-- ------------------------------------------------------------
-- 2) [SEM JOIN] Lista as atividades em que uma pessoa está
--    inscrita como espectadora
-- ------------------------------------------------------------
SELECT id_atividade AS id
FROM presenca
WHERE cpf_pessoa = '98765432100';


-- ------------------------------------------------------------
-- 3) [COM JOIN] Lista os eventos com seus dados e uma string
--    concatenada com todos os locais vinculados a cada um
-- ------------------------------------------------------------
SELECT
    e.id,
    e.nome,
    e.data_inicio,
    e.data_fim,
    STRING_AGG(l.cidade || ' — ' || l.rua || ', ' || l.numero, ' / ' ORDER BY l.cidade) AS locais_str
FROM evento e
LEFT JOIN evento_local el ON el.id_evento = e.id
LEFT JOIN local l ON l.id = el.id_local
GROUP BY e.id, e.nome, e.data_inicio, e.data_fim
ORDER BY e.data_inicio;


-- ------------------------------------------------------------
-- 4) [COM JOIN] Lista todas as atividades com o nome do
--    responsável e o nome do evento a que pertencem
-- ------------------------------------------------------------
SELECT
    a.id,
    a.nome,
    a.sala,
    a.data_inicio,
    a.hora_inicio,
    a.concluida,
    p.nome AS responsavel_nome,
    e.nome AS evento_nome
FROM atividade a
JOIN pessoa p ON p.cpf = a.cpf_responsavel
JOIN evento e ON e.id = a.id_evento
ORDER BY e.data_inicio, a.nome;


-- ------------------------------------------------------------
-- 5) [COM JOIN] Lista os certificados de apresentador (ministrante)
--    de uma pessoa, com o cálculo da carga horária de cada atividade
-- ------------------------------------------------------------
SELECT
    p.nome AS pessoa_nome,
    e.nome AS evento_nome,
    a.nome AS atividade_nome,
    EXTRACT(EPOCH FROM ((a.data_fim + a.hora_fim) - (a.data_inicio + a.hora_inicio)))::INT / 3600 AS horas,
    c.dia_emissao, c.mes_emissao, c.ano_emissao
FROM ministra m
JOIN certificado_apresentador c ON c.id = m.id_certificado
JOIN atividade a ON a.id = m.id_atividade
JOIN evento e ON e.id = a.id_evento
JOIN pessoa p ON p.cpf = m.cpf_pessoa
WHERE m.cpf_pessoa = '11144477735'
ORDER BY c.ano_emissao DESC, c.mes_emissao DESC, c.dia_emissao DESC;


-- ------------------------------------------------------------
-- 6) [COM JOIN] Lista os certificados de espectador de uma pessoa,
--    com o mesmo cálculo de carga horária
-- ------------------------------------------------------------
SELECT
    p.nome AS pessoa_nome,
    e.nome AS evento_nome,
    a.nome AS atividade_nome,
    EXTRACT(EPOCH FROM ((a.data_fim + a.hora_fim) - (a.data_inicio + a.hora_inicio)))::INT / 3600 AS horas,
    c.dia_emissao, c.mes_emissao, c.ano_emissao
FROM presenca pr
JOIN certificado_espectador c ON c.id = pr.id_certificado
JOIN atividade a ON a.id = pr.id_atividade
JOIN evento e ON e.id = a.id_evento
JOIN pessoa p ON p.cpf = pr.cpf_pessoa
WHERE pr.cpf_pessoa = '98765432100'
ORDER BY c.ano_emissao DESC, c.mes_emissao DESC, c.dia_emissao DESC;
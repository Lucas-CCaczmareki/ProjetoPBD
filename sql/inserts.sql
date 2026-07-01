-- ============================================================
-- INSERTS.SQL
-- Instanciação de dados de exemplo
-- ============================================================

-- OBS: no seed.js a senha é gerada com hash scrypt (salt:hash) via crypto do
-- Node. Aqui usamos um placeholder no formato salt:hash equivalente, só para
-- fins de exemplo/demonstração do schema (não é uma senha real "admin123").

INSERT INTO pessoa (cpf, nome, email, senha, is_admin) VALUES
    ('52998224725', 'Admin', 'admin@test.com', 'a1b2c3d4e5f60718293a4b5c6d7e8f9:senha_hash_exemplo_admin', TRUE),
    ('11144477735', 'João',  'joao@test.com',  'b2c3d4e5f60718293a4b5c6d7e8f9a1:senha_hash_exemplo_joao',  FALSE),
    ('98765432100', 'Maria', 'maria@test.com', 'c3d4e5f60718293a4b5c6d7e8f9a1b2:senha_hash_exemplo_maria', FALSE);

INSERT INTO apresentador (cpf_pessoa) VALUES ('11144477735');

INSERT INTO local (rua, numero, cidade) VALUES
    ('Av. Paulista', '1000', 'São Paulo'),
    ('Rua XV de Novembro', '200', 'Curitiba');
-- id 1 = Av. Paulista (São Paulo) / id 2 = Rua XV de Novembro (Curitiba)

INSERT INTO evento (nome, data_inicio, data_fim) VALUES
    ('TechConf 2026', '2026-08-10', '2026-08-12');
-- id 1 = TechConf 2026

INSERT INTO evento_local (id_evento, id_local) VALUES
    (1, 1),
    (1, 2);

INSERT INTO atividade (nome, sala, data_inicio, hora_inicio, data_fim, hora_fim, id_evento, id_local, cpf_responsavel)
VALUES
    ('Intro ao SvelteKit', 'Sala 1', '2026-08-10', '10:00', '2026-08-10', '12:00', 1, 1, '11144477735'),
    ('Oficina de Postgres', 'Sala 2', '2026-08-11', '14:00', '2026-08-11', '17:00', 1, 2, '11144477735');
-- trigger tg_responsavel_automatico já insere João como ministrante das duas atividades

-- ------------------------------------------------------------
-- Dados extras para demonstrar espectadores, presença e certificados
-- ------------------------------------------------------------

INSERT INTO espectador (cpf_pessoa) VALUES ('98765432100');
-- Maria se inscreve como espectadora na atividade 1 (Intro ao SvelteKit)
INSERT INTO presenca (id_atividade, cpf_pessoa) VALUES (1, '98765432100');

-- Confirma presença de Maria -> trigger tg_gerar_certificado_espectador
-- gera automaticamente o certificado dela
UPDATE presenca SET presenca_confirmada = TRUE
WHERE id_atividade = 1 AND cpf_pessoa = '98765432100';

-- Conclui a atividade 1 -> trigger tg_gerar_certs_apresentador gera
-- automaticamente o certificado do(s) ministrante(s)
UPDATE atividade SET concluida = TRUE WHERE id = 1;
-- ============================================================
-- SCHEMA.SQL
-- Criação do banco: tabelas, chaves, restrições e triggers
-- Extraído e organizado a partir do seed.js do projeto
-- ============================================================

-- Limpa objetos existentes (útil para reexecutar o script)
DROP TABLE IF EXISTS
    presenca, ministra,
    certificado_espectador, certificado_apresentador,
    atividade, evento_local, apresentador, espectador, pessoa, evento, local
CASCADE;

DROP FUNCTION IF EXISTS inserir_responsavel_como_ministrante CASCADE;
DROP FUNCTION IF EXISTS gerar_certificados_apresentador CASCADE;
DROP FUNCTION IF EXISTS gerar_certificado_espectador CASCADE;
DROP FUNCTION IF EXISTS verificar_nao_ministrante CASCADE;

-- ------------------------------------------------------------
-- TABELAS
-- ------------------------------------------------------------

CREATE TABLE local (
    id SERIAL PRIMARY KEY,
    rua VARCHAR(255) NOT NULL,
    numero VARCHAR(10) NOT NULL,
    cidade VARCHAR(255) NOT NULL
);

CREATE TABLE evento (
    id SERIAL PRIMARY KEY,
    nome VARCHAR(150) NOT NULL,
    data_inicio DATE NOT NULL,
    data_fim DATE NOT NULL,
    CONSTRAINT chk_evento_datas CHECK (data_fim >= data_inicio)
);

CREATE TABLE evento_local (
    id_evento INT NOT NULL,
    id_local INT NOT NULL,
    PRIMARY KEY (id_evento, id_local),
    FOREIGN KEY (id_evento) REFERENCES evento(id) ON DELETE CASCADE,
    FOREIGN KEY (id_local) REFERENCES local(id) ON DELETE CASCADE
);

CREATE TABLE pessoa (
    cpf VARCHAR(11) PRIMARY KEY,
    nome VARCHAR(200) NOT NULL,
    email VARCHAR(200) UNIQUE NOT NULL,
    senha TEXT NOT NULL,
    is_admin BOOLEAN DEFAULT FALSE
);

CREATE TABLE apresentador (
    cpf_pessoa VARCHAR(11) PRIMARY KEY,
    FOREIGN KEY (cpf_pessoa) REFERENCES pessoa(cpf) ON DELETE CASCADE
);

CREATE TABLE espectador (
    cpf_pessoa VARCHAR(11) PRIMARY KEY,
    FOREIGN KEY (cpf_pessoa) REFERENCES pessoa(cpf) ON DELETE CASCADE
);

CREATE TABLE certificado_apresentador (
    id SERIAL PRIMARY KEY,
    dia_emissao INT NOT NULL,
    mes_emissao INT NOT NULL,
    ano_emissao INT NOT NULL
);

CREATE TABLE certificado_espectador (
    id SERIAL PRIMARY KEY,
    dia_emissao INT NOT NULL,
    mes_emissao INT NOT NULL,
    ano_emissao INT NOT NULL
);

CREATE TABLE atividade (
    id SERIAL PRIMARY KEY,
    nome VARCHAR(200) NOT NULL,
    sala VARCHAR(20) NOT NULL,
    data_inicio DATE NOT NULL,
    hora_inicio TIME NOT NULL,
    data_fim DATE NOT NULL,
    hora_fim TIME NOT NULL,
    concluida BOOLEAN DEFAULT FALSE,
    id_evento INT NOT NULL,
    id_local INT NOT NULL,
    cpf_responsavel VARCHAR(11) NOT NULL,
    CONSTRAINT chk_datas CHECK ((data_fim + hora_fim) > (data_inicio + hora_inicio)),
    FOREIGN KEY (id_evento, id_local) REFERENCES evento_local(id_evento, id_local) ON DELETE CASCADE,
    FOREIGN KEY (cpf_responsavel) REFERENCES apresentador(cpf_pessoa) ON DELETE RESTRICT
);

CREATE TABLE ministra (
    id_atividade INT NOT NULL,
    cpf_pessoa VARCHAR(11) NOT NULL,
    id_certificado INT UNIQUE,
    PRIMARY KEY (id_atividade, cpf_pessoa),
    FOREIGN KEY (id_atividade) REFERENCES atividade(id) ON DELETE CASCADE,
    FOREIGN KEY (cpf_pessoa) REFERENCES apresentador(cpf_pessoa) ON DELETE CASCADE,
    FOREIGN KEY (id_certificado) REFERENCES certificado_apresentador(id) ON DELETE SET NULL
);

CREATE TABLE presenca (
    id_atividade INT NOT NULL,
    cpf_pessoa VARCHAR(11) NOT NULL,
    id_certificado INT UNIQUE,
    presenca_confirmada BOOLEAN NOT NULL DEFAULT FALSE,
    PRIMARY KEY (id_atividade, cpf_pessoa),
    FOREIGN KEY (id_atividade) REFERENCES atividade(id) ON DELETE CASCADE,
    FOREIGN KEY (cpf_pessoa) REFERENCES espectador(cpf_pessoa) ON DELETE CASCADE,
    FOREIGN KEY (id_certificado) REFERENCES certificado_espectador(id) ON DELETE SET NULL
);

-- ------------------------------------------------------------
-- TRIGGERS (processamento de BD ativo)
-- ------------------------------------------------------------

-- Trigger 1: ao criar uma atividade, insere automaticamente
-- o responsável como ministrante dela.
CREATE OR REPLACE FUNCTION inserir_responsavel_como_ministrante()
RETURNS TRIGGER AS $$
BEGIN
    INSERT INTO ministra (id_atividade, cpf_pessoa) VALUES (NEW.id, NEW.cpf_responsavel);
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER tg_responsavel_automatico
AFTER INSERT ON atividade
FOR EACH ROW EXECUTE FUNCTION inserir_responsavel_como_ministrante();

-- Trigger 2: quando uma atividade é marcada como concluída,
-- gera certificado para cada ministrante que ainda não tem um.
CREATE OR REPLACE FUNCTION gerar_certificados_apresentador()
RETURNS TRIGGER AS $$
DECLARE m RECORD; v_id INT;
BEGIN
    IF NEW.concluida = TRUE AND OLD.concluida = FALSE THEN
        FOR m IN SELECT cpf_pessoa FROM ministra WHERE id_atividade = NEW.id AND id_certificado IS NULL LOOP
            INSERT INTO certificado_apresentador (dia_emissao, mes_emissao, ano_emissao)
            VALUES (
                EXTRACT(DAY FROM CURRENT_DATE)::INT,
                EXTRACT(MONTH FROM CURRENT_DATE)::INT,
                EXTRACT(YEAR FROM CURRENT_DATE)::INT
            ) RETURNING id INTO v_id;
            UPDATE ministra SET id_certificado = v_id WHERE id_atividade = NEW.id AND cpf_pessoa = m.cpf_pessoa;
        END LOOP;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER tg_gerar_certs_apresentador
AFTER UPDATE ON atividade
FOR EACH ROW EXECUTE FUNCTION gerar_certificados_apresentador();

-- Trigger 3: ao confirmar a presença de um espectador,
-- gera o certificado dele para aquela atividade.
CREATE OR REPLACE FUNCTION gerar_certificado_espectador()
RETURNS TRIGGER AS $$
DECLARE v_id INT;
BEGIN
    IF NEW.presenca_confirmada = TRUE AND OLD.presenca_confirmada = FALSE THEN
        INSERT INTO certificado_espectador (dia_emissao, mes_emissao, ano_emissao)
        VALUES (
            EXTRACT(DAY FROM CURRENT_DATE)::INT,
            EXTRACT(MONTH FROM CURRENT_DATE)::INT,
            EXTRACT(YEAR FROM CURRENT_DATE)::INT
        ) RETURNING id INTO v_id;
        NEW.id_certificado := v_id;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER tg_gerar_certificado_espectador
BEFORE UPDATE ON presenca
FOR EACH ROW EXECUTE FUNCTION gerar_certificado_espectador();

-- Trigger 4: impede que alguém que já é ministrante de uma
-- atividade se inscreva também como espectador dela.
CREATE OR REPLACE FUNCTION verificar_nao_ministrante()
RETURNS TRIGGER AS $$
BEGIN
    IF EXISTS (SELECT 1 FROM ministra WHERE id_atividade = NEW.id_atividade AND cpf_pessoa = NEW.cpf_pessoa) THEN
        RAISE EXCEPTION 'CPF % já é ministrante desta atividade', NEW.cpf_pessoa;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER tg_validar_presenca_espectador
BEFORE INSERT ON presenca
FOR EACH ROW EXECUTE FUNCTION verificar_nao_ministrante();
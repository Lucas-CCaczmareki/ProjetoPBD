import pg from 'pg';
import { scryptSync, randomBytes } from 'crypto';
const { Pool } = pg;

const connectionString = process.env.DATABASE_URL || `postgresql://${process.env.PGUSER || 'admin'}:${process.env.PGPASSWORD || 'admin'}@${process.env.PGHOST || 'localhost'}:${process.env.PGPORT || '5433'}/${process.env.PGDATABASE || 'projeto_db'}`;
const db = new Pool({ connectionString });

const hashSenha = (senha) => {
  const salt = randomBytes(16).toString('hex');
  const hash = scryptSync(senha, salt, 64);
  return `${salt}:${hash.toString('hex')}`;
};

await db.query(`
  DROP TABLE IF EXISTS
    presenca, ministra,
    certificado_espectador, certificado_apresentador,
    atividade, evento_local, apresentador, espectador, pessoa, evento, local
  CASCADE
`);
await db.query(`DROP FUNCTION IF EXISTS inserir_responsavel_como_ministrante CASCADE`);
await db.query(`DROP FUNCTION IF EXISTS gerar_certificados_apresentador CASCADE`);
await db.query(`DROP FUNCTION IF EXISTS gerar_certificado_espectador CASCADE`);
await db.query(`DROP FUNCTION IF EXISTS verificar_nao_ministrante CASCADE`);

await db.query(`
  CREATE TABLE local (
    id SERIAL PRIMARY KEY,
    rua VARCHAR(255) NOT NULL,
    numero VARCHAR(10) NOT NULL,
    cidade VARCHAR(255) NOT NULL
  )
`);

await db.query(`
  CREATE TABLE evento (
    id SERIAL PRIMARY KEY,
    nome VARCHAR(150) NOT NULL,
    data_inicio DATE NOT NULL,
    data_fim DATE NOT NULL,
    CONSTRAINT chk_evento_datas CHECK (data_fim >= data_inicio)
  )
`);

await db.query(`
  CREATE TABLE evento_local (
    id_evento INT NOT NULL,
    id_local INT NOT NULL,
    PRIMARY KEY (id_evento, id_local),
    FOREIGN KEY (id_evento) REFERENCES evento(id) ON DELETE CASCADE,
    FOREIGN KEY (id_local) REFERENCES local(id) ON DELETE CASCADE
  )
`);

await db.query(`
  CREATE TABLE pessoa (
    cpf VARCHAR(11) PRIMARY KEY,
    nome VARCHAR(200) NOT NULL,
    email VARCHAR(200) UNIQUE NOT NULL,
    senha TEXT NOT NULL,
    is_admin BOOLEAN DEFAULT FALSE
  )
`);

await db.query(`
  CREATE TABLE apresentador (
    cpf_pessoa VARCHAR(11) PRIMARY KEY,
    FOREIGN KEY (cpf_pessoa) REFERENCES pessoa(cpf) ON DELETE CASCADE
  )
`);

await db.query(`
  CREATE TABLE espectador (
    cpf_pessoa VARCHAR(11) PRIMARY KEY,
    FOREIGN KEY (cpf_pessoa) REFERENCES pessoa(cpf) ON DELETE CASCADE
  )
`);

await db.query(`
  CREATE TABLE certificado_apresentador (
    id SERIAL PRIMARY KEY,
    dia_emissao INT NOT NULL,
    mes_emissao INT NOT NULL,
    ano_emissao INT NOT NULL
  )
`);

await db.query(`
  CREATE TABLE certificado_espectador (
    id SERIAL PRIMARY KEY,
    dia_emissao INT NOT NULL,
    mes_emissao INT NOT NULL,
    ano_emissao INT NOT NULL
  )
`);

await db.query(`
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
  )
`);

await db.query(`
  CREATE TABLE ministra (
    id_atividade INT NOT NULL,
    cpf_pessoa VARCHAR(11) NOT NULL,
    id_certificado INT UNIQUE,
    PRIMARY KEY (id_atividade, cpf_pessoa),
    FOREIGN KEY (id_atividade) REFERENCES atividade(id) ON DELETE CASCADE,
    FOREIGN KEY (cpf_pessoa) REFERENCES apresentador(cpf_pessoa) ON DELETE CASCADE,
    FOREIGN KEY (id_certificado) REFERENCES certificado_apresentador(id) ON DELETE SET NULL
  )
`);

await db.query(`
  CREATE TABLE presenca (
    id_atividade INT NOT NULL,
    cpf_pessoa VARCHAR(11) NOT NULL,
    id_certificado INT UNIQUE,
    presenca_confirmada BOOLEAN NOT NULL DEFAULT FALSE,
    PRIMARY KEY (id_atividade, cpf_pessoa),
    FOREIGN KEY (id_atividade) REFERENCES atividade(id) ON DELETE CASCADE,
    FOREIGN KEY (cpf_pessoa) REFERENCES espectador(cpf_pessoa) ON DELETE CASCADE,
    FOREIGN KEY (id_certificado) REFERENCES certificado_espectador(id) ON DELETE SET NULL
  )
`);

// Trigger 1: insere responsavel em ministra ao criar atividade (sem cert)
await db.query(`
  CREATE OR REPLACE FUNCTION inserir_responsavel_como_ministrante()
  RETURNS TRIGGER AS $$
  BEGIN
    INSERT INTO ministra (id_atividade, cpf_pessoa) VALUES (NEW.id, NEW.cpf_responsavel);
    RETURN NEW;
  END;
  $$ LANGUAGE plpgsql
`);
await db.query(`
  CREATE TRIGGER tg_responsavel_automatico
  AFTER INSERT ON atividade
  FOR EACH ROW EXECUTE FUNCTION inserir_responsavel_como_ministrante()
`);

// Trigger 2: ao setar concluida=TRUE, gera certs para todos os ministrantes sem cert
await db.query(`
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
  $$ LANGUAGE plpgsql
`);
await db.query(`
  CREATE TRIGGER tg_gerar_certs_apresentador
  AFTER UPDATE ON atividade
  FOR EACH ROW EXECUTE FUNCTION gerar_certificados_apresentador()
`);

// Trigger 3: ao confirmar presença, gera cert do espectador
await db.query(`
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
  $$ LANGUAGE plpgsql
`);
await db.query(`
  CREATE TRIGGER tg_gerar_certificado_espectador
  BEFORE UPDATE ON presenca
  FOR EACH ROW EXECUTE FUNCTION gerar_certificado_espectador()
`);

// Trigger 4: impede ministrante de assinar como espectador
await db.query(`
  CREATE OR REPLACE FUNCTION verificar_nao_ministrante()
  RETURNS TRIGGER AS $$
  BEGIN
    IF EXISTS (SELECT 1 FROM ministra WHERE id_atividade = NEW.id_atividade AND cpf_pessoa = NEW.cpf_pessoa) THEN
      RAISE EXCEPTION 'CPF % já é ministrante desta atividade', NEW.cpf_pessoa;
    END IF;
    RETURN NEW;
  END;
  $$ LANGUAGE plpgsql
`);
await db.query(`
  CREATE TRIGGER tg_validar_presenca_espectador
  BEFORE INSERT ON presenca
  FOR EACH ROW EXECUTE FUNCTION verificar_nao_ministrante()
`);

// Dados de exemplo
await db.query(`
  INSERT INTO pessoa (cpf, nome, email, senha, is_admin) VALUES
    ('52998224725', 'Admin', 'admin@test.com', $1, true),
    ('11144477735', 'João',  'joao@test.com',  $2, false),
    ('98765432100', 'Maria', 'maria@test.com', $3, false)
`, [hashSenha('admin123'), hashSenha('joao123'), hashSenha('maria123')]);

await db.query(`INSERT INTO apresentador (cpf_pessoa) VALUES ('11144477735')`);

const { rows: [loc1] } = await db.query(
  `INSERT INTO local (rua, numero, cidade) VALUES ('Av. Paulista', '1000', 'São Paulo') RETURNING id`
);
const { rows: [loc2] } = await db.query(
  `INSERT INTO local (rua, numero, cidade) VALUES ('Rua XV de Novembro', '200', 'Curitiba') RETURNING id`
);
const { rows: [ev] } = await db.query(
  `INSERT INTO evento (nome, data_inicio, data_fim) VALUES ('TechConf 2026', '2026-08-10', '2026-08-12') RETURNING id`
);
await db.query(`INSERT INTO evento_local (id_evento, id_local) VALUES ($1,$2),($1,$3)`, [ev.id, loc1.id, loc2.id]);

await db.query(
  `INSERT INTO atividade (nome, sala, data_inicio, hora_inicio, data_fim, hora_fim, id_evento, id_local, cpf_responsavel)
   VALUES ('Intro ao SvelteKit', 'Sala 1', '2026-08-10', '10:00', '2026-08-10', '12:00', $1, $2, '11144477735')`,
  [ev.id, loc1.id]
);

console.log('Seed concluído.');
console.log('  Admin : 529.982.247-25 / admin123');
console.log('  João  : 111.444.777-35 / joao123');
console.log('  Maria : 987.654.321-00 / maria123');
await db.end();

import { Router } from 'express';
import { db } from '../db.js';
import { auth, limparCPF, validarCPF, fmt, fmtData } from '../utils.js';

const router = Router();

// Função auxiliar: valida se a data/hora de fim é depois da data/hora de início.
// Monta strings tipo "2026-08-10T10:00" e compara como objetos Date.
const validarDatas = (data_inicio, hora_inicio, data_fim, hora_fim) =>
    new Date(`${data_fim}T${hora_fim}`) > new Date(`${data_inicio}T${hora_inicio}`);


// ============================================================
// GET /atividades — lista todas as atividades
// ============================================================
router.get('/atividades', auth, async (req, res) => {

    // Busca TODAS as atividades cadastradas, junto com o nome/período
    // do evento a que cada uma pertence.
    const { rows: todas } = await db.query(`
        SELECT a.*, e.nome AS evento_nome, e.data_inicio AS evento_inicio, e.data_fim AS evento_fim
        FROM atividade a JOIN evento e ON e.id = a.id_evento
        ORDER BY e.data_inicio, a.nome
    `);

    // Busca os ids das atividades em que o usuário logado é
    // responsável OU ministrante (usado pra destacar na tela).
    const { rows: apresentando } = await db.query(`
        SELECT DISTINCT a.id FROM atividade a
        LEFT JOIN ministra m ON m.id_atividade = a.id AND m.cpf_pessoa=$1
        WHERE a.cpf_responsavel=$1 OR m.cpf_pessoa=$1
    `, [req.user.cpf]);

    // Busca os ids das atividades em que o usuário logado está
    // inscrito como espectador (ouvinte).
    const { rows: assistindo } = await db.query(`
        SELECT DISTINCT id_atividade AS id FROM presenca WHERE cpf_pessoa=$1
    `, [req.user.cpf]);

    // Transforma os arrays de ids em Set, pra consulta rápida (O(1))
    // dentro do template EJS (ex: apresentandoIds.has(atividade.id)).
    const apresentandoIds = new Set(apresentando.map(r => r.id));
    const assistindoIds = new Set(assistindo.map(r => r.id));

    // Renderiza a view "atividades.ejs" passando tudo que ela precisa.
    res.render('atividades', { user: req.user, todas, apresentandoIds, assistindoIds, fmt });
});


// ============================================================
// GET /atividades/criar — mostra o formulário de criação
// ============================================================
router.get('/atividades/criar', auth, async (req, res) => {

    // Busca cada combinação evento+local válida (JOIN com evento_local),
    // pra popular o <select> de "evento/local" do formulário.
    const { rows: pares } = await db.query(`
        SELECT e.id AS id_evento, e.nome AS evento_nome,
               e.data_inicio AS evento_inicio, e.data_fim AS evento_fim,
               l.id AS id_local, l.rua, l.numero, l.cidade
        FROM evento e
        JOIN evento_local el ON el.id_evento = e.id
        JOIN local l ON l.id = el.id_local
        ORDER BY e.data_inicio, e.nome, l.cidade
    `);

    // req.query.error é usado para mostrar mensagens de erro vindas
    // de um redirect anterior (ex: "?error=Datas+inválidas").
    res.render('criar-atividade', { user: req.user, pares, fmtData, error: req.query.error });
});


// ============================================================
// POST /atividades/criar — salva a nova atividade (INSERT)
// ============================================================
router.post('/atividades/criar', auth, async (req, res) => {

    // Desestrutura os campos enviados pelo formulário.
    const { nome, sala, data_inicio, hora_inicio, data_fim, hora_fim, evento_local: evLoc } = req.body;

    // Validação 1: o usuário precisa ter escolhido um evento+local.
    if (!evLoc) {
        return res.redirect('/atividades/criar?error=Selecione+o+evento+e+local');
    }

    // Validação 2: fim da atividade precisa ser depois do início.
    if (!validarDatas(data_inicio, hora_inicio, data_fim, hora_fim)) {
        return res.redirect('/atividades/criar?error=Data%2Fhora+fim+deve+ser+posterior+ao+início');
    }

    // O <select> envia o valor no formato "idEvento:idLocal" (ex: "1:2"),
    // aqui a gente separa e converte pra número.
    const [id_evento, id_local] = evLoc.split(':').map(Number);

    // Busca o período do evento escolhido, para validar se a atividade
    // cabe dentro dele.
    const { rows: [ev] } = await db.query('SELECT data_inicio, data_fim FROM evento WHERE id=$1', [id_evento]);
    const evInicio = ev.data_inicio.toISOString().slice(0, 10);
    const evFim = ev.data_fim.toISOString().slice(0, 10);

    // Validação 3: a atividade precisa estar dentro do período do evento.
    if (data_inicio < evInicio || data_fim > evFim) {
        return res.redirect(
            `/atividades/criar?error=Datas+da+atividade+devem+estar+dentro+do+período+do+evento+(${evInicio}+a+${evFim})`
        );
    }

    // Garante que quem está criando a atividade também é um "apresentador".
    // ON CONFLICT DO NOTHING evita erro se ele já for.
    await db.query('INSERT INTO apresentador (cpf_pessoa) VALUES ($1) ON CONFLICT DO NOTHING', [req.user.cpf]);

    // Insere a atividade de fato e pega o id gerado de volta (RETURNING id).
    // OBS: a trigger tg_responsavel_automatico já cuida de inserir
    // automaticamente o criador na tabela "ministra".
    const { rows: [at] } = await db.query(
        `INSERT INTO atividade (nome, sala, data_inicio, hora_inicio, data_fim, hora_fim, id_evento, id_local, cpf_responsavel)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`,
        [nome, sala, data_inicio, hora_inicio, data_fim, hora_fim, id_evento, id_local, req.user.cpf]
    );

    // Redireciona para a página de detalhe da atividade recém-criada.
    res.redirect(`/atividades/${at.id}`);
});


// ============================================================
// GET /atividades/:id — detalhe de uma atividade
// ============================================================
router.get('/atividades/:id', auth, async (req, res) => {

    // Busca a atividade e o nome do evento a que ela pertence.
    const { rows: [atividade] } = await db.query(`
        SELECT a.*, e.nome AS evento_nome FROM atividade a
        JOIN evento e ON e.id = a.id_evento WHERE a.id=$1
    `, [req.params.id]);

    if (!atividade) {
        return res.status(404).send('Não encontrado');
    }

    // Busca todos os ministrantes (apresentadores) desta atividade.
    const { rows: ministrantes } = await db.query(`
        SELECT p.* FROM ministra m JOIN pessoa p ON p.cpf = m.cpf_pessoa WHERE m.id_atividade=$1
    `, [req.params.id]);

    // Busca todos os espectadores inscritos e se a presença já foi confirmada.
    const { rows: espectadores } = await db.query(`
        SELECT pr.cpf_pessoa, pr.presenca_confirmada, p.nome
        FROM presenca pr JOIN pessoa p ON p.cpf = pr.cpf_pessoa
        WHERE pr.id_atividade=$1 ORDER BY p.nome
    `, [req.params.id]);

    // Define o "papel" do usuário logado nesta atividade, pra controlar
    // o que a tela mostra (botões de editar, sair, participar, etc.).
    const role = atividade.cpf_responsavel === req.user.cpf
        ? 'responsavel'
        : ministrantes.some(m => m.cpf === req.user.cpf)
            ? 'ministrante'
            : 'espectador';

    // Verifica se o usuário logado já está na lista de espectadores.
    const jaRegistrado = espectadores.some(e => e.cpf_pessoa === req.user.cpf);

    res.render('atividade', {
        user: req.user,
        atividade,
        ministrantes,
        espectadores,
        role,
        jaRegistrado,
        fmt,
        error: req.query.error
    });
});


// ============================================================
// POST /atividades/:id/editar — atualiza dados da atividade (UPDATE)
// ============================================================
router.post('/atividades/:id/editar', auth, async (req, res) => {

    // Busca o responsável atual e o evento da atividade.
    const { rows: [at] } = await db.query('SELECT cpf_responsavel, id_evento FROM atividade WHERE id=$1', [req.params.id]);

    // Guarda de permissão: só o responsável pode editar.
    if (at?.cpf_responsavel !== req.user.cpf) {
        return res.status(403).send('Acesso negado');
    }

    const { nome, sala, data_inicio, hora_inicio, data_fim, hora_fim } = req.body;

    // Mesma validação de datas usada na criação.
    if (!validarDatas(data_inicio, hora_inicio, data_fim, hora_fim)) {
        return res.redirect(`/atividades/${req.params.id}?error=Data%2Fhora+fim+deve+ser+posterior+ao+início`);
    }

    // Confere se as novas datas ainda cabem dentro do período do evento.
    const { rows: [ev] } = await db.query('SELECT data_inicio, data_fim FROM evento WHERE id=$1', [at.id_evento]);
    const evInicio = ev.data_inicio.toISOString().slice(0, 10);
    const evFim = ev.data_fim.toISOString().slice(0, 10);

    if (data_inicio < evInicio || data_fim > evFim) {
        return res.redirect(`/atividades/${req.params.id}?error=Datas+fora+do+período+do+evento+(${evInicio}+a+${evFim})`);
    }

    // Atualiza a atividade com os novos dados.
    await db.query(
        'UPDATE atividade SET nome=$1, sala=$2, data_inicio=$3, hora_inicio=$4, data_fim=$5, hora_fim=$6 WHERE id=$7',
        [nome, sala, data_inicio, hora_inicio, data_fim, hora_fim, req.params.id]
    );

    res.redirect(`/atividades/${req.params.id}`);
});


// ============================================================
// POST /atividades/:id/deletar — remove a atividade (DELETE)
// ============================================================
router.post('/atividades/:id/deletar', auth, async (req, res) => {

    const { rows: [at] } = await db.query('SELECT cpf_responsavel FROM atividade WHERE id=$1', [req.params.id]);

    // Guarda de permissão: só o responsável pode deletar.
    if (at?.cpf_responsavel !== req.user.cpf) {
        return res.status(403).send('Acesso negado');
    }

    await db.query('DELETE FROM atividade WHERE id=$1', [req.params.id]);
    res.redirect('/atividades');
});


// ============================================================
// POST /atividades/:id/add-ministrante — adiciona um ministrante
// ============================================================
router.post('/atividades/:id/add-ministrante', auth, async (req, res) => {
    const id = req.params.id;

    const { rows: [at] } = await db.query('SELECT cpf_responsavel FROM atividade WHERE id=$1', [id]);

    // Só o responsável pode adicionar ministrantes.
    if (at?.cpf_responsavel !== req.user.cpf) {
        return res.status(403).send('Acesso negado');
    }

    // Limpa o CPF digitado (remove pontos/traços) e valida o formato.
    const cpf = limparCPF(req.body.cpf);
    if (!validarCPF(cpf)) {
        return res.redirect(`/atividades/${id}?error=CPF+inválido`);
    }

    // Confere se existe uma pessoa cadastrada com esse CPF.
    const { rows } = await db.query('SELECT cpf FROM pessoa WHERE cpf=$1', [cpf]);
    if (!rows[0]) {
        return res.redirect(`/atividades/${id}?error=CPF+não+encontrado`);
    }

    // Garante que a pessoa é um "apresentador" antes de vinculá-la.
    await db.query('INSERT INTO apresentador (cpf_pessoa) VALUES ($1) ON CONFLICT DO NOTHING', [cpf]);

    // Vincula a pessoa como ministrante da atividade.
    await db.query('INSERT INTO ministra (id_atividade, cpf_pessoa) VALUES ($1,$2) ON CONFLICT DO NOTHING', [id, cpf]);

    res.redirect(`/atividades/${id}`);
});


// ============================================================
// POST /atividades/:id/remove-ministrante — remove um ministrante
// ============================================================
router.post('/atividades/:id/remove-ministrante', auth, async (req, res) => {

    const { rows: [at] } = await db.query('SELECT cpf_responsavel FROM atividade WHERE id=$1', [req.params.id]);

    // Só o responsável pode remover ministrantes.
    if (at?.cpf_responsavel !== req.user.cpf) {
        return res.status(403).send('Acesso negado');
    }

    await db.query('DELETE FROM ministra WHERE id_atividade=$1 AND cpf_pessoa=$2', [req.params.id, req.body.cpf]);
    res.redirect(`/atividades/${req.params.id}`);
});


// ============================================================
// POST /atividades/:id/transferir — transfere a responsabilidade
// ============================================================
router.post('/atividades/:id/transferir', auth, async (req, res) => {
    const id = req.params.id;

    const { rows: [at] } = await db.query('SELECT cpf_responsavel FROM atividade WHERE id=$1', [id]);

    // Só o responsável atual pode transferir a responsabilidade.
    if (at?.cpf_responsavel !== req.user.cpf) {
        return res.status(403).send('Acesso negado');
    }

    // A nova pessoa responsável precisa já ser ministrante da atividade.
    const { rows: mins } = await db.query('SELECT cpf_pessoa FROM ministra WHERE id_atividade=$1', [id]);
    if (!mins.find(m => m.cpf_pessoa === req.body.cpf)) {
        return res.redirect(`/atividades/${id}?error=Pessoa+deve+ser+ministrante+primeiro`);
    }

    // Atualiza o responsável da atividade.
    await db.query('UPDATE atividade SET cpf_responsavel=$1 WHERE id=$2', [req.body.cpf, id]);
    res.redirect(`/atividades/${id}`);
});


// ============================================================
// POST /atividades/:id/sair — ministrante sai da atividade
// ============================================================
router.post('/atividades/:id/sair', auth, async (req, res) => {

    const { rows: mins } = await db.query('SELECT cpf_pessoa FROM ministra WHERE id_atividade=$1', [req.params.id]);

    // Não deixa a atividade ficar sem nenhum ministrante.
    if (mins.length <= 1) {
        return res.redirect(`/atividades/${req.params.id}?error=Você+é+o+único+ministrante`);
    }

    // Remove o usuário logado da lista de ministrantes.
    await db.query('DELETE FROM ministra WHERE id_atividade=$1 AND cpf_pessoa=$2', [req.params.id, req.user.cpf]);
    res.redirect('/atividades');
});


// ============================================================
// POST /atividades/:id/participar — espectador se auto-inscreve
// ============================================================
router.post('/atividades/:id/participar', auth, async (req, res) => {
    const id = req.params.id;

    const { rows: [at] } = await db.query('SELECT concluida FROM atividade WHERE id=$1', [id]);

    // Não deixa se inscrever numa atividade que já terminou.
    if (at?.concluida) {
        return res.redirect(`/atividades/${id}?error=Atividade+já+concluída`);
    }

    // Verificação extra no lado da aplicação: quem já é ministrante
    // não pode virar espectador da mesma atividade.
    // (a trigger tg_validar_presenca_espectador também garante isso no banco,
    // essa checagem aqui só evita mandar um INSERT que vai dar erro)
    const { rows: jaMinistrante } = await db.query(
        'SELECT 1 FROM ministra WHERE id_atividade=$1 AND cpf_pessoa=$2', [id, req.user.cpf]
    );
    if (jaMinistrante[0]) {
        return res.redirect(`/atividades/${id}?error=Você+já+é+ministrante`);
    }

    // Garante que o usuário é um "espectador" cadastrado.
    await db.query('INSERT INTO espectador (cpf_pessoa) VALUES ($1) ON CONFLICT DO NOTHING', [req.user.cpf]);

    // Tenta inserir a presença; se já existir (PRIMARY KEY duplicada),
    // o catch simplesmente ignora o erro.
    try {
        await db.query('INSERT INTO presenca (id_atividade, cpf_pessoa) VALUES ($1,$2)', [id, req.user.cpf]);
    } catch {
        /* já registrado */
    }

    res.redirect(`/atividades/${id}`);
});


// ============================================================
// POST /atividades/:id/concluir — responsável finaliza a atividade
// ============================================================
router.post('/atividades/:id/concluir', auth, async (req, res) => {
    const id = req.params.id;

    const { rows: [at] } = await db.query('SELECT cpf_responsavel, data_fim, hora_fim FROM atividade WHERE id=$1', [id]);

    // Só o responsável pode concluir a atividade.
    if (at?.cpf_responsavel !== req.user.cpf) {
        return res.status(403).send('Acesso negado');
    }

    // req.body.cpfs_presentes pode vir como string única (1 checkbox marcado)
    // ou array (vários). O [].concat(...) normaliza os dois casos num array.
    const presentes = [].concat(req.body.cpfs_presentes || []);

    // Para cada CPF marcado como presente, confirma a presença.
    // Ao mudar presenca_confirmada de FALSE para TRUE, a trigger
    // tg_gerar_certificado_espectador dispara e gera o certificado.
    for (const cpf of presentes) {
        await db.query(
            'UPDATE presenca SET presenca_confirmada=TRUE WHERE id_atividade=$1 AND cpf_pessoa=$2 AND presenca_confirmada=FALSE',
            [id, cpf]
        );
    }

    // Marca a atividade como concluída.
    // Ao mudar concluida para TRUE, a trigger tg_gerar_certs_apresentador
    // dispara e gera o certificado de cada ministrante.
    await db.query('UPDATE atividade SET concluida=TRUE WHERE id=$1', [id]);

    res.redirect(`/atividades/${id}`);
});

export default router;
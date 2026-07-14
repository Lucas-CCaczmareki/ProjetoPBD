# projeto_db

## Requisitos
- Docker Desktop instalado e rodando
- Node.js 18+ e npm

## Rodar do zero (Windows e Linux)

### 1) Instale as dependências
```bash
npm install
```

### 2) Suba o banco e inicialize tudo do zero
```bash
npm run reset
```

Esse comando faz, em uma única execução:
- para os containers
- remove volumes antigos
- remove a imagem local do banco
- reconstrói tudo do zero
- aguarda o PostgreSQL ficar pronto
- executa o seed

### 3) Inicie a aplicação
```bash
npm run dev
```

## Comandos úteis

### Parar tudo e limpar do zero em uma linha
Windows PowerShell / CMD:
```powershell
docker compose down --volumes --remove-orphans; docker rmi projeto_db-db --force 2>$null; docker compose build --no-cache; docker compose up -d; node seed.js
```

Linux / macOS / Git Bash:
```bash
docker compose down --volumes --remove-orphans && docker rmi projeto_db-db --force 2>/dev/null || true && docker compose build --no-cache && docker compose up -d && node seed.js
```

### Conectar ao banco
URL de conexão:
```text
postgresql://admin:admin@localhost:5433/projeto_db
```

Abrir o psql dentro do container:
```bash
docker compose exec db psql -U admin -d projeto_db
```

### Parar os containers sem remover dados
```bash
docker compose down
```

## Observações
- A aplicação usa a porta 5433 no host para evitar conflitos com outros PostgreSQL instalados na máquina.
- O seed cria usuários de exemplo:
  - Admin: 529.982.247-25 / admin123
  - João: 111.444.777-35 / joao123
  - Maria: 987.654.321-00 / maria123

## o que mudar:
- routes/ (arquivo por arquivo botar as queries/updates/delete/insert corretos la)
- seed.js
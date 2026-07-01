# projeto_db

## 1st run docker with psql
Start: `docker compose up -d`

Connect URL: `postgresql://admin:admin@localhost:5432/projeto_db`

Open psql: `docker compose exec db psql -U admin -d projeto_db`

Stop: `docker compose down` (add `-v` to delete data)

## 2nd run nodejs
- install nodejs
- `npm i`
- `npm run seed`
- `npm run dev`

## o que mudar:
- routes/ (arquivo por arquivo botar as queries/updates/delete/insert corretos la)
- seed.js
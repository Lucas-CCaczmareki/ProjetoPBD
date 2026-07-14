#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';

const run = (command, args, options = {}) => {
  const result = spawnSync(command, args, {
    stdio: 'inherit',
    shell: false,
    ...options,
  });

  if (result.error) {
    console.error(result.error.message);
    process.exit(1);
  }

  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
};

const runIgnoreFailure = (command, args) => {
  const result = spawnSync(command, args, {
    stdio: 'inherit',
    shell: false,
  });

  if (result.error) {
    console.error(result.error.message);
  }
};

console.log('Parando containers e removendo volumes antigos...');
run('docker', ['compose', 'down', '--volumes', '--remove-orphans']);

console.log('Removendo imagem local do banco se existir...');
runIgnoreFailure('docker', ['rmi', 'projeto_db-db', '--force']);

console.log('Recriando o ambiente do zero...');
run('docker', ['compose', 'build', '--no-cache']);
run('docker', ['compose', 'up', '-d']);

console.log('Aguardando o PostgreSQL ficar pronto...');
for (let attempt = 1; attempt <= 60; attempt += 1) {
  const result = spawnSync('docker', ['compose', 'exec', '-T', 'db', 'psql', '-U', 'admin', '-d', 'postgres', '-c', 'SELECT 1;'], {
    stdio: 'pipe',
    shell: false,
    encoding: 'utf8',
  });

  if (result.status === 0) {
    break;
  }

  if (attempt === 60) {
    console.error('O PostgreSQL não ficou pronto a tempo.');
    process.exit(1);
  }

  await delay(1000);
}

console.log('Populando o banco com o seed...');
run(process.execPath, ['seed.js']);

console.log('Ambiente pronto.');
console.log('Use: npm run dev');

import { existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

const [workspace, command] = process.argv.slice(2);
if (!workspace || !command) throw new Error('Usage: phase-check <api|mobile> <test|openapi>');
const packagePath = `apps/${workspace}/package.json`;
if (!existsSync(packagePath)) {
  console.log(`${workspace} checks are deferred until the corresponding implementation phase.`);
  process.exit(0);
}
const args =
  command === 'test'
    ? ['run', 'test', `--workspace=@subtrackers/${workspace}`]
    : ['run', 'openapi:check', '--workspace=@subtrackers/api'];
const result = spawnSync('npm', args, { stdio: 'inherit', shell: process.platform === 'win32' });
process.exit(result.status ?? 1);

// Every check there is, side by side. The browser tests build the app first, which also checks the types.
import { spawn } from 'node:child_process';

const run = (name) => new Promise((done) => {
  let output = '';
  const work = spawn('npm', ['run', '--silent', name], { stdio: ['ignore', 'pipe', 'pipe'] });
  for (const from of [work.stdout, work.stderr]) from.on('data', (text) => { output += text; });
  work.on('close', (code) => {
    console.log(`${output}\n${code ? '✘ Failed' : '✓ Passed'}: ${name}\n`);
    done(code);
  });
});

const codes = await Promise.all(['test', 'e2e'].map(run));
process.exitCode = codes.some(Boolean) ? 1 : 0;

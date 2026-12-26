import { execSync } from 'node:child_process';

/** Every worker runs the same build. It checks the types of everything too, the tests included. */
export default () => {
  execSync('npm run build', { stdio: ['ignore', 'ignore', 'inherit'] });
};

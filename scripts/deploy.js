// Publishes dist/ to the gh-pages branch, which GitHub Pages serves.
// Run it with `npm run deploy`, which builds first. Your working files and current branch are not touched.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const BRANCH = 'gh-pages';
if (!existsSync('dist/index.html')) throw new Error('dist/ is missing. Run `npm run build` first.');

const tmp = mkdtempSync(join(tmpdir(), 'deploy-'));
const env = { ...process.env, GIT_INDEX_FILE: join(tmp, 'index') };
const git = (...args) => execFileSync('git', args, { env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] }).trim();

try {
  const parent = git('ls-remote', 'origin', `refs/heads/${BRANCH}`).split(/\s/)[0];
  if (parent) git('fetch', '--quiet', 'origin', BRANCH);
  git('--work-tree=dist', 'add', '--all', '.');
  const tree = git('write-tree');
  if (parent && git('rev-parse', `${parent}^{tree}`) === tree) {
    console.log('The site is already up to date.');
  } else {
    const source = git('rev-parse', '--short', 'HEAD');
    const commit = git('commit-tree', tree, ...(parent ? ['-p', parent] : []), '-m', `Deploy ${source}`);
    git('push', '--quiet', 'origin', `${commit}:refs/heads/${BRANCH}`);
    console.log(`Deployed ${source} to ${BRANCH}. GitHub Pages updates in a minute or two.`);
  }
} finally {
  rmSync(tmp, { recursive: true, force: true });
}

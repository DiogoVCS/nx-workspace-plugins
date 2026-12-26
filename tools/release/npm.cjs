const { spawnSync } = require('node:child_process');

// npm 11 reports several different OIDC failures as ENEEDAUTH. Match only
// known diagnostics. Never pass through request URLs, response text or errors.
function failure(log) {
  if (log.includes('Successfully retrieved and set token'))
    return 'npm publish failed after OIDC exchange';
  const github = log.match(
    /^npm http fetch GET https:\/\/\S+audience=npm%3Aregistry\.npmjs\.org (400|401|403|404|429|500|502|503|504) \d+ms$/m
  );
  if (github) return 'GitHub OIDC request HTTP ' + github[1];
  const status = log.match(
    /^npm http fetch POST (400|401|403|404|409|422|429|500|502|503|504) https:\/\/registry\.npmjs\.org\/-\/npm\/v1\/oidc\/token\/exchange\/package\//m
  );
  if (status) return 'npm OIDC exchange HTTP ' + status[1];
  if (log.includes('Failed to fetch id_token from GitHub'))
    return 'GitHub OIDC token request failed';
  if (log.includes('Failed token exchange request'))
    return 'npm OIDC exchange failed';
  if (log.includes('token exchange was missing the token'))
    return 'npm OIDC exchange missing token';
  if (log.includes('oidc Failure with message:')) return 'OIDC client failure';
  if (log.includes('error code ENEEDAUTH'))
    return 'npm authentication failed at unknown stage';
  return 'npm publish failed';
}

function publishArchive(file, run = spawnSync, env = process.env) {
  if (!env.ACTIONS_ID_TOKEN_REQUEST_URL || !env.ACTIONS_ID_TOKEN_REQUEST_TOKEN)
    throw new Error('GitHub OIDC request inputs missing');
  let result;
  try {
    result = run(
      'npm',
      [
        'publish',
        file,
        '--access=public',
        '--provenance',
        '--ignore-scripts',
        '--registry=https://registry.npmjs.org/',
        '--loglevel=verbose',
        '--logs-max=0',
        '--color=false',
      ],
      { stdio: ['ignore', 'ignore', 'pipe'], encoding: 'utf8' }
    );
  } catch {
    throw new Error('npm process failed');
  }
  if (result.error || result.status === null)
    throw new Error('npm process failed');
  if (result.status !== 0) throw new Error(failure(result.stderr || ''));
}

module.exports = publishArchive;

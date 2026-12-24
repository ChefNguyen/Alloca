import { setTimeout as sleep } from 'node:timers/promises';

const origin = 'https://alloca.hcmut.workers.dev';
const checks = [
  {
    path: '/',
    status: 200,
    valid: async response => response.headers.get('content-type')?.includes('text/html')
      && /<div\s+id="root"/.test(await response.text()),
  },
  {
    path: '/api/v1/resources?page=0&size=1',
    status: 401,
    valid: async response => {
      const body = await response.json();
      return body.code === 'AUTH_TOKEN_INVALID' && body.path === '/api/v1/resources';
    },
  },
];

export async function checkAvailability(request = fetch, delay = sleep, timeout = 10000) {
  const results = await Promise.allSettled(checks.map(async check => {
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        const response = await request(origin + check.path, {
          redirect: 'error', signal: AbortSignal.timeout(timeout), cache: 'no-store',
        });
        if (response.status !== check.status || !await check.valid(response)) {
          throw Error('unexpected HTTP response (' + response.status + ')');
        }
        return check.path + ' OK (' + response.status + ')';
      } catch (error) {
        if (attempt === 3) throw Error(check.path + ' failed after 3 attempts, ' + error.message);
        await delay(5000);
      }
    }
  }));
  const failures = results.filter(result => result.status === 'rejected');
  if (failures.length) throw Error(failures.map(result => result.reason.message).join('\n'));
  return results.map(result => result.value);
}

if (import.meta.main) console.log((await checkAvailability()).join('\n'));

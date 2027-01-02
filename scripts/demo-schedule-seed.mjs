import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { setTimeout as wait } from 'node:timers/promises';
import { parseArgs } from 'node:util';

const origin = 'https://alloca.hcmut.workers.dev';
const dayMs = 86_400_000;
const campus = 'Alloca Demo Campus';
const prefix = '[Demo Schedule 30d] ';
const admin = 'alloca_demo_admin';
const engineering = 'alloca_demo_eng_employee';
const operations = 'alloca_demo_ops_employee';
const manager = 'alloca_demo_ops_manager';
const roles = { [admin]: 'ADMIN', [engineering]: 'EMPLOYEE', [operations]: 'EMPLOYEE', [manager]: 'MANAGER' };
const weekdayNames = ['SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'];
const fixtures = {
  lotusB: { name: 'Lotus B · Project Room', zone: 'Khu làm việc Lotus' },
  lotusC: { name: 'Lotus C · Boardroom', zone: 'Khu làm việc Lotus' },
  bambooA: { name: 'Bamboo A · Workshop', zone: 'Khu cộng tác Bamboo' },
};

const dateAt = (start, offset) => new Date(Date.parse(`${start}T00:00:00Z`) + offset * dayMs).toISOString().slice(0, 10);
const instant = (date, time) => new Date(`${date}T${time}:00+07:00`).toISOString();

function buildPlan(start, days, rooms) {
  const rows = [];
  for (let offset = 0; offset < days; offset++) {
    const date = dateAt(start, offset);
    const day = new Date(`${date}T00:00:00Z`);
    const weekday = day.getUTCDay();
    const number = day.getUTCDate();
    const add = (room, block, from, to, owner, purpose) => rows.push({
      room, date, owner, key: `schedule-demo-30d-v1-${date}-${room}-${block}`,
      body: { resourceId: rooms[room].id, startTime: instant(date, from), endTime: instant(date, to), purpose: prefix + purpose },
    });

    const [lotusStart, lotusEnd] = [['10:00', '11:00'], ['10:30', '11:30'], ['13:30', '15:00']][number % 3];
    add('lotusB', 'main', lotusStart, lotusEnd, engineering,
      ['Lập kế hoạch sprint', 'Rà soát API', 'Chuẩn bị bản phát hành'][number % 3]);
    if (weekday === 5) add('lotusB', 'retro', '15:30', '16:30', engineering, 'Tổng kết công việc trong tuần');
    if (weekday === 0 && Math.floor((number - 1) / 7) % 2 === 0) {
      add('lotusC', 'am', '09:00', '13:00', manager, 'Rà soát quy trình vận hành');
      add('lotusC', 'pm', '13:00', '17:00', operations, 'Diễn tập bàn giao và trình bày');
    } else {
      const [boardStart, boardEnd] = weekday < 3 ? ['13:00', '15:00'] : ['09:30', '11:00'];
      add('lotusC', 'main', boardStart, boardEnd, manager, weekday < 3 ? 'Điều phối vận hành' : 'Cập nhật tiến độ liên phòng ban');
    }
    if (weekday !== 0) {
      const [shopStart, shopEnd] = number % 2 ? ['14:00', '15:30'] : ['10:30', '12:00'];
      add('bambooA', 'workshop', shopStart, shopEnd, operations, number % 2 ? 'Workshop cải tiến quy trình' : 'Chuẩn bị tài liệu đào tạo');
    }
  }
  return rows;
}

function describeRun(plan, bookings, userIds) {
  const found = new Map();
  for (const row of plan) {
    const matches = bookings.filter(booking => booking.resource.id === row.body.resourceId
      && Date.parse(booking.startTime) === Date.parse(row.body.startTime)
      && Date.parse(booking.endTime) === Date.parse(row.body.endTime)
      && booking.purpose === row.body.purpose && booking.user.id === userIds[row.owner]);
    const match = matches.find(booking => booking.status !== 'CANCELLED') ?? matches[0];
    if (match) found.set(row.key, match);
  }
  const pending = plan.filter(row => !found.has(row.key));
  const active = plan.filter(row => found.has(row.key) && found.get(row.key).status !== 'CANCELLED');
  return { pending, summary: { planned: plan.length, missing: pending.length,
    confirmed: active.filter(row => found.get(row.key).status === 'CONFIRMED').length,
    completed: active.filter(row => found.get(row.key).status === 'COMPLETED').length,
    cancelled: found.size - active.length, coveredDays: new Set(active.map(row => row.date)).size,
  } };
}

async function readPages(get, path, filters) {
  const rows = [];
  for (let page = 0; ; page++) {
    const query = new URLSearchParams({ ...filters, size: '100', page: String(page) });
    const result = await get(`${path}?${query}`);
    rows.push(...result.items);
    if (result.page.last) return rows;
  }
}

export async function seedSchedule({ mode, start, days = 30, get, create, userIds, now = Date.now() }) {
  const parsedStart = Date.parse(`${start}T00:00:00Z`);
  assert.ok(/^\d{4}-\d{2}-\d{2}$/.test(start ?? '') && Number.isFinite(parsedStart) && dateAt(start, 0) === start,
    'Provide a valid --start YYYY-MM-DD date.');
  assert.ok(Number.isInteger(days) && days >= 1 && days <= 30, '--days must be an integer from 1 to 30.');
  assert.ok(['plan', 'apply', 'verify'].includes(mode), 'Unknown seed mode.');

  const rooms = Object.fromEntries(await Promise.all(Object.entries(fixtures).map(async ([key, fixture]) => {
    const items = await readPages(get, '/resources', { q: fixture.name, type: 'ROOM', status: 'AVAILABLE' });
    const matching = items.filter(r => r.name === fixture.name && r.zone?.name === fixture.zone
      && r.zone.building === campus && r.type === 'ROOM' && r.status === 'AVAILABLE');
    assert.equal(matching.length, 1, `Expected one available demo room named ${fixture.name}.`);
    return [key, await get(`/resources/${matching[0].id}`)];
  })));
  const plan = buildPlan(start, days, rooms);
  const end = dateAt(start, days - 1);
  const readBookings = async () => (await Promise.all(Object.values(rooms).map(room => readPages(get, '/bookings', {
    resourceId: room.id, from: instant(start, '00:00'), to: instant(dateAt(start, days), '00:00'),
  })))).flat();

  const existing = await readBookings();
  const { pending, summary } = describeRun(plan, existing, userIds);
  if (mode !== 'verify') {
    for (const row of pending) {
      const first = Date.parse(row.body.startTime);
      const last = Date.parse(row.body.endTime);
      const weekday = weekdayNames[new Date(`${row.date}T00:00:00Z`).getUTCDay()];
      assert.ok(first > now && first <= now + 30 * dayMs, `${row.key} is outside the booking horizon. Try fewer days or a different start date.`);
      assert.ok(rooms[row.room].schedules.some(window => window.dayOfWeek === weekday
        && Date.parse(instant(row.date, window.startTime.slice(0, 5))) <= first
        && Date.parse(instant(row.date, window.endTime.slice(0, 5))) >= last), `${row.key} is outside the room's operating hours.`);
      assert.ok(!existing.some(b => b.status !== 'CANCELLED' && b.resource.id === row.body.resourceId
        && Date.parse(b.startTime) < last && Date.parse(b.endTime) > first), `${row.key} overlaps an existing reservation.`);
    }
  }
  if (mode !== 'apply') return { mode, start, end, days, created: 0, ...summary };

  for (const row of pending) await create(row);
  const verified = describeRun(plan, pending.length ? await readBookings() : existing, userIds).summary;
  assert.equal(verified.missing, 0, 'Some reservations are missing. Run the same command again to check and resume.');
  return { mode, start, end, days, created: pending.length, ...verified };
}

async function request(path, { token, body, key } = {}) {
  for (let attempt = 0; ; attempt++) {
    const response = await fetch(`${origin}/api/v1${path}`, {
      method: body ? 'POST' : 'GET', redirect: 'error', signal: AbortSignal.timeout(15_000),
      headers: { Origin: origin, 'X-Requested-With': 'Alloca',
        ...(body && { 'Content-Type': 'application/json' }),
        ...(token && { Authorization: `Bearer ${token}` }), ...(key && { 'Idempotency-Key': key }),
      },
      body: body && JSON.stringify(body),
    }).catch(error => {
      if (attempt === 2 || (body && !key)) throw error;
      return null;
    });
    const retryable = !response || response.status === 429 || response.status >= 500;
    if (retryable && attempt < 2 && (!body || key)) {
      const delay = Number(response?.headers.get('Retry-After'));
      await response?.body?.cancel();
      await wait(Math.max(2, Number.isFinite(delay) ? delay : 0) * 1000);
      continue;
    }
    return { status: response.status, data: await response.json().catch(() => null) };
  }
}

async function main() {
  const { values } = parseArgs({ options: { start: { type: 'string' }, days: { type: 'string', default: '30' },
    apply: { type: 'boolean' }, verify: { type: 'boolean' }, help: { type: 'boolean' },
  } });
  if (values.help || process.argv.length === 2) {
    console.log('Usage: node scripts/demo-schedule-seed.mjs --start YYYY-MM-DD [--days 30] [--apply | --verify]');
    return;
  }
  assert.ok(values.start && !(values.apply && values.verify), 'Provide --start and choose at most one of --apply and --verify.');
  assert.ok(process.env.ALLOCA_DEMO_ACCOUNTS, 'Set ALLOCA_DEMO_ACCOUNTS to the demo accounts JSON file.');
  const accounts = JSON.parse((await readFile(process.env.ALLOCA_DEMO_ACCOUNTS, 'utf8')).replace(/^\uFEFF/, ''));
  const actors = Object.fromEntries(await Promise.all(Object.entries(roles).map(async ([username, role]) => {
    assert.equal(typeof accounts[username], 'string', `Missing credentials for ${username}.`);
    const { status, data } = await request('/auth/login', { body: { username, password: accounts[username] } });
    assert.equal(status, 200, `Demo login failed for ${username}.`);
    assert.ok(data.user.username === username && data.user.role === role && data.user.email.endsWith('@alloca.invalid'),
      `Expected the dedicated ${role} account for ${username}.`);
    return [username, { token: data.accessToken, id: data.user.id }];
  })));
  const result = await seedSchedule({
    mode: values.apply ? 'apply' : values.verify ? 'verify' : 'plan', start: values.start, days: Number(values.days),
    userIds: Object.fromEntries(Object.entries(actors).map(([name, actor]) => [name, actor.id])),
    get: async path => {
      const { status, data } = await request(path, { token: actors[admin].token });
      assert.equal(status, 200, `Read failed for ${path.split('?')[0]}.`);
      return data;
    },
    create: async row => {
      const { status, data } = await request('/bookings', { token: actors[row.owner].token, body: row.body, key: row.key });
      assert.equal(status, 201, `Booking failed for ${row.key} (${data?.code ?? 'no error code'}).`);
    },
  });
  console.log(JSON.stringify(result, null, 2));
  if (values.verify && result.missing > 0) process.exitCode = 1;
}

if (import.meta.main) main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});

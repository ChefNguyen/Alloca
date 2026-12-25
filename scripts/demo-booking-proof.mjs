import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const origin = 'https://alloca.hcmut.workers.dev';
const roomName = 'Lotus B · Project Room';
const tomorrow = () => new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit',
}).format(Date.now() + 86400000);

async function call(path, token, body, key) {
  const response = await fetch(origin + '/api/v1' + path, {
    method: body ? 'POST' : 'GET', redirect: 'error', signal: AbortSignal.timeout(15000),
    headers: {
      Origin: origin, 'X-Requested-With': 'Alloca', 'Content-Type': 'application/json',
      ...(token && { Authorization: 'Bearer ' + token }),
      ...(key && { 'Idempotency-Key': key }),
    },
    body: body && JSON.stringify(body),
  });
  const data = response.status === 204 ? null : await response.json();
  return { status: response.status, data, replay: response.headers.get('Idempotency-Replayed') === 'true' };
}

async function read(path, token) {
  const r = await call(path, token);
  assert.equal(r.status, 200, 'Không đọc được ' + path.split('?')[0] + ' (HTTP ' + r.status + ')');
  return r.data;
}

export async function demonstrate(actors, body, send = call, log = console.log) {
  const requests = actors.map(token => ({ token, key: randomUUID(), cancelKey: randomUUID() }));
  const create = (r, data = body) => send('/bookings', r.token, data, r.key);
  const results = await Promise.allSettled(requests.map(r => create(r)));
  const winners = [];
  const uncertain = [];
  results.forEach((r, i) => {
    if (r.status === 'rejected' || r.value.status >= 500) uncertain.push(requests[i]);
    else if (r.value.status === 201) winners.push({ ...requests[i], id: r.value.data.id });
  });
  try {
    log('1. Hai tài khoản, hai khóa độc lập → ' + results.map(r => r.status === 'fulfilled' ? r.value.status : 'mất kết nối').join(' / '));
    assert.equal(uncertain.length, 0, 'Chưa nhận được phản hồi đầy đủ');
    assert.equal(winners.length, 1, 'Số yêu cầu thành công khác 1');
    assert.ok(results.some(r => r.value.status === 409 && r.value.data.code === 'BOOKING_TIME_CONFLICT'), 'Thiếu xung đột giờ đặt');
    const winner = winners[0];
    const replayed = await create(winner);
    assert.ok(replayed.status === 201 && replayed.replay && replayed.data.id === winner.id, 'Không phát lại đúng lượt đặt');
    log('2. Cùng khóa, cùng dữ liệu → 201 · cùng ID · Idempotency-Replayed = true');
    const changed = await create(winner, { ...body, purpose: body.purpose + ' B' });
    assert.ok(changed.status === 422 && changed.data.code === 'IDEMPOTENCY_KEY_REUSED', 'Cần kiểm tra lỗi dùng lại khóa');
    log('3. Cùng khóa, đổi nội dung → 422 · IDEMPOTENCY_KEY_REUSED');
  } finally {
    // If the POST timed out, recover only records bearing this run's unique title.
    const errors = [];
    for (const r of uncertain) {
      try {
        const res = await send('/bookings?resourceId=' + body.resourceId + '&status=CONFIRMED&size=100', r.token);
        assert.equal(res.status, 200);
        for (const b of res.data.items) {
          if (b.resource.id === body.resourceId && b.purpose === body.purpose && Date.parse(b.startTime) === Date.parse(body.startTime)) {
            winners.push({ ...r, id: b.id });
          }
        }
      } catch { errors.push('Không xác định được lượt đặt sau lỗi kết nối'); }
    }
    for (const w of winners) {
      try {
        const path = '/bookings/' + w.id;
        const cancel = () => send(path + '/cancel', w.token, { reason: 'Kết thúc demo' }, w.cancelKey);
        const first = await cancel().catch(cancel);
        assert.equal(first.status, 204);
        const again = await cancel();
        assert.ok(again.status === 204 && again.replay);
        const history = await send(path + '/history', w.token);
        assert.deepEqual(history.data.map(x => x.newStatus), ['CONFIRMED', 'CANCELLED']);
        log('4. Hủy và gửi lại → 204 / 204 · lịch sử CONFIRMED → CANCELLED');
      } catch { errors.push('Kiểm tra trạng thái và lịch sử trong My bookings'); }
    }
    if (errors.length) throw new Error(errors.join('. ') + ' · ' + body.purpose);
  }
}

async function live() {
  const filename = process.env.ALLOCA_DEMO_ACCOUNTS || join(tmpdir(), 'Alloca-RDS-tools', 'seed-20261212-085109', 'accounts.json');
  const accounts = JSON.parse((await readFile(filename, 'utf8')).replace(/^\uFEFF/, ''));
  const actors = [];
  for (const username of ['alloca_demo_eng_employee', 'alloca_demo_ops_employee']) {
    assert.ok(accounts[username], 'Thiếu tài khoản demo');
    const r = await call('/auth/login', null, { username, password: accounts[username] });
    assert.ok(r.status === 200 && r.data.user.role === 'EMPLOYEE' && r.data.user.username === username, 'Kiểm tra đăng nhập demo');
    actors.push(r.data.accessToken);
  }
  const { items } = await read('/resources?status=AVAILABLE&size=100&q=Lotus%20B', actors[0]);
  const matches = items.filter(r => r.name === roomName && r.type === 'ROOM');
  assert.equal(matches.length, 1, 'Không tìm thấy duy nhất phòng Lotus B');
  const date = tomorrow();
  const resourceId = matches[0].id;
  const { availableSlots } = await read('/resources/' + resourceId + '/availability?date=' + date + '&slotMinutes=30', actors[0]);
  const slot = availableSlots.at(-1);
  assert.ok(slot, 'Ngày mai không có ô trống ở Lotus B');
  const purpose = '[Demo] CO4029 ' + randomUUID().slice(0, 8);
  console.log(purpose, roomName, date, new Date(slot.startTime).toLocaleTimeString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }));
  await demonstrate(actors, { resourceId, startTime: slot.startTime, endTime: slot.endTime, purpose });
}

if (import.meta.main) {
  if (process.argv.length === 3 && process.argv[2] === '--live') {
    live().catch(err => {
      console.error('Demo dừng. Kiểm tra My bookings theo tiêu đề vừa in.', err.message);
      process.exitCode = 1;
    });
  } else {
    console.log('Tập nói ngoại tuyến · không gửi yêu cầu. Hai nhân viên chọn cùng giờ. Một lượt thành công, lượt kia xung đột. Thử lại cùng khóa sẽ nhận phản hồi gốc.');
    console.log('Chạy thật bằng node scripts/demo-booking-proof.mjs --live. Một lượt thử sẽ được tạo và hủy. Lịch sử và thông báo được giữ lại.');
  }
}

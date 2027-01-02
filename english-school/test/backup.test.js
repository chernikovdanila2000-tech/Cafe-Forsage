const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { startSite, makeBrowser } = require('./helpers');

let site;
test.before(async () => { site = startSite({ ADMIN_EMAIL: 'boss@test.ua', ADMIN_PASSWORD: 'test-admin-pass' }); await site.ready; });
test.after(() => site.stop());

test('адмін створює й завантажує резервну копію бази', async () => {
  const admin = makeBrowser(site.base);
  await admin.request('/login', { method: 'POST', form: { email: 'boss@test.ua', password: 'test-admin-pass' } });
  const r = await admin.request('/admin/backups', { method: 'POST', form: {} });
  assert.match(r.location, /admin\.backupMade/);
  const files = fs.readdirSync(path.join(site.dir, 'backups')).filter((f) => f.endsWith('.db'));
  assert.ok(files.length >= 1);
  const page = await admin.request('/admin/settings');
  assert.match(page.text, new RegExp(files[0]));
  const dl = await admin.request(`/admin/backups/${files[0]}`);
  assert.equal(dl.status, 200);
  assert.equal((await admin.request('/admin/backups/..%2Fschool.db')).status, 404);
  const guest = makeBrowser(site.base);
  assert.notEqual((await guest.request(`/admin/backups/${files[0]}`)).status, 200);
});

import assert from 'node:assert/strict';
import { chromium } from '@playwright/test';

const preview = 'http://127.0.0.1:5179';
const api = 'http://127.0.0.1:3339';
const email = process.env.PONDERO_PREVIEW_EMAIL;
const password = process.env.PONDERO_PREVIEW_PASSWORD;
assert(email?.endsWith('@example.test') && password, 'Use disposable preview credentials');

const browser = await chromium.launch({ channel: 'chrome' });
try {
  const page = await browser.newPage();
  await page.route('**/*', route => {
    const origin = new URL(route.request().url()).origin;
    return [preview, api].includes(origin) ? route.continue() : route.abort();
  });
  await page.goto(preview + '/?utm_source=qa&utm_medium=preview&utm_campaign=b3');
  await page.getByTestId('landing-cta-hero').click();
  await page.waitForURL('**/registrar');
  await page.reload();
  await page.locator('input[type=email]').fill(email);
  await page.locator('input[type=password]').nth(0).fill(password);
  await page.locator('input[type=password]').nth(1).fill(password);
  await page.getByRole('checkbox').check();
  const registered = page.waitForResponse(r => r.url() === api + '/api/auth/registrar' && r.request().method() === 'POST');
  await page.getByRole('button', { name: 'Criar conta' }).click();
  const response = await registered;
  assert.equal(response.status(), 201, await response.text());
  assert.deepEqual(response.request().postDataJSON().attribution, {source:'qa', medium:'preview', campaign:'b3'});
  await page.waitForURL('**/login');
  await page.locator('input[name=email]').fill(email);
  await page.locator('input[name=senha]').fill(password);
  const logged = page.waitForResponse(r => r.url() === api + '/api/auth/login' && r.request().method() === 'POST');
  await page.getByRole('button', { name: /Entrar/ }).click();
  assert.equal((await logged).status(), 200);
  await page.goto(preview + '/plano');
  await page.getByText('Contratação indisponível').waitFor();
  assert.equal(await page.getByRole('button', { name: /Começar Premium/ }).count(), 0);
  assert.equal(await page.getByText('R$ 19,90', {exact:true}).count(), 0);
  console.log('Preview: signup 201, UTM survived navigation and reload, login 200, plan verified.');
} finally {
  await browser.close();
}






import { test, expect } from '@playwright/test';
import { ADMIN, ANNA, BRUNO, STRANGER, axe, bigTargets, dockOnScreen, noSideScroll, reset, shot, signIn } from './helpers.js';

test.beforeEach(async ({ request }) => { await reset(request); });

test('sign-in page: one button, nothing else to fill in @shots', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1, name: 'Quiz' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Entra con Google' })).toHaveAttribute('href', /with=google/);
  await expect(page.getByRole('link', { name: 'Altri modi di accesso' })).not.toHaveAttribute('href', /with=google/);
  await noSideScroll(page);
  await bigTargets(page);
  await axe(page, 'login');
  await shot(page, '01-login');
});

test('someone who was not invited is told so, in Italian', async ({ page }) => {
  await page.request.get(`/_e2e/user?${new URLSearchParams(STRANGER)}`);
  await page.goto('/');
  await page.getByRole('link', { name: 'Entra con Google' }).click();
  await expect(page.getByText('Account non abilitato.')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Entra con Google' })).toBeVisible();
});

test('training by topic: answer, see right away if it is right and why, save, report @shots', async ({ page }) => {
  await signIn(page, ANNA);
  await noSideScroll(page);
  await bigTargets(page);
  await axe(page, 'home');
  await shot(page, '02-home');

  await page.getByRole('link', { name: /Informatica/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Informatica' })).toBeVisible();
  await noSideScroll(page);
  await bigTargets(page);
  await axe(page, 'subject');
  await shot(page, '03-subject');

  await page.getByRole('link', { name: /Per argomento/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Per argomento' })).toBeVisible();
  await noSideScroll(page);
  await shot(page, '04-topics');
  await page.getByRole('button', { name: /Tabelle di verità/ }).click();

  // one question at a time; "Conferma" is reachable at the bottom and only works after a choice
  await expect(page.locator('.qbar__count', { hasText: 'Domanda 1 di 10' })).toBeVisible();
  const confirm = page.getByRole('button', { name: 'Conferma' });
  await expect(confirm).toBeDisabled();
  await dockOnScreen(page);
  await noSideScroll(page);
  await bigTargets(page);
  await axe(page, 'question');
  await shot(page, '05-question');
  await page.locator('.choice').first().click();
  await expect(page.locator('.choice').first()).toHaveAttribute('aria-pressed', 'true');
  await confirm.click();

  await expect(page.getByText(/^(Giusta!|Sbagliata\.)/).first()).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Spiegazione' })).toBeVisible();
  await expect(page.locator('.choice[data-result="right"]')).toHaveCount(1);
  await noSideScroll(page);
  await axe(page, 'feedback');
  await shot(page, '06-feedback');

  await page.getByRole('button', { name: 'Salva' }).click();
  await expect(page.getByRole('button', { name: 'Salvata' })).toHaveAttribute('aria-pressed', 'true');

  await page.getByRole('button', { name: 'Segnala errore' }).click();
  const dialog = page.getByRole('dialog', { name: 'Segnala un errore' });
  await expect(dialog).toBeVisible();
  await shot(page, '07-report');
  await dialog.getByRole('textbox').fill('La spiegazione non mi è chiara');
  await dialog.getByRole('button', { name: 'Invia' }).click();
  await expect(page.getByText(/Segnalazione inviata/).first()).toBeVisible();

  await page.getByRole('button', { name: /Avanti/ }).click();
  await expect(page.locator('.qbar__count', { hasText: 'Domanda 2 di 10' })).toBeVisible();

  // leaving keeps the answers; the subject page offers to finish it and shows one saved question
  await page.getByRole('button', { name: 'Esci dal quiz' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Esci' }).click();
  await expect(page.getByRole('heading', { level: 2, name: 'Da finire' })).toBeVisible();
  await expect(page.getByRole('button', { name: /Domande salvate 1 domanda$/ })).toBeVisible();
});

test('a whole training round ends with a result and the mistakes go to review', async ({ page }) => {
  await signIn(page, ANNA);
  await page.getByRole('link', { name: /Informatica/ }).click();
  await page.getByRole('link', { name: /Per argomento/ }).click();
  await page.getByRole('button', { name: /Da decimale a binario|Conversioni/ }).first().click();
  for (let i = 1; i <= 10; i += 1) {
    await expect(page.locator('.qbar__count')).toHaveText(`Domanda ${i} di 10`); await expect(page.locator('.choice').first()).toBeVisible();
    await page.locator('.choice').nth(i % 2).click();
    await page.getByRole('button', { name: 'Conferma' }).click();
    await expect(page.getByRole('heading', { name: 'Spiegazione' })).toBeVisible();
    await page.getByRole('button', { name: i === 10 ? 'Vedi il risultato' : /Avanti/ }).click();
  }
  await expect(page.getByRole('heading', { level: 1, name: 'Risultato' })).toBeVisible();
  await expect(page.locator('.review-item')).toHaveCount(10);
  await noSideScroll(page);
  await axe(page, 'result');
});

test('TOLC-PSI simulation: sections with their own time, no way back, score only at the end @shots', async ({ page }) => {
  test.setTimeout(120_000);
  await signIn(page, ANNA);
  await page.getByRole('link', { name: /TOLC-PSI/ }).click();
  await page.getByRole('link', { name: /Simulazione TOLC-PSI/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Simulazione TOLC-PSI' })).toBeVisible();
  await expect(page.getByText('50 domande in 100 minuti.', { exact: false })).toBeVisible();
  await noSideScroll(page);
  await axe(page, 'exam intro');
  await shot(page, '08-exam-intro');
  await page.getByRole('button', { name: 'Inizia la simulazione' }).click();

  await expect(page.locator('.qbar__section')).toHaveText('Sezione 1 di 5 · Comprensione del testo'); await expect(page.locator('.choice').first()).toBeVisible();
  await expect(page.getByRole('timer')).toContainText(/^(20:00|19:5\d)$/);
  await dockOnScreen(page);
  await noSideScroll(page);
  await bigTargets(page);
  await axe(page, 'exam question');
  await shot(page, '09-exam-question');

  // an answer is saved at once, a second tap takes it back
  const first = page.locator('.choice').first();
  await first.click();
  await expect(first).toHaveAttribute('aria-pressed', 'true');
  await first.click();
  await expect(first).toHaveAttribute('aria-pressed', 'false');
  await first.click();
  await expect(page.locator('.feedback')).toHaveCount(0); // no solution during the exam

  await page.getByRole('button', { name: 'Indice' }).click();
  await expect(page.getByRole('dialog').getByText('1 risposta su 10.', { exact: false })).toBeVisible();
  await shot(page, '10-exam-index');
  await page.getByRole('dialog').getByRole('button', { name: 'Chiudi sezione' }).click();
  await expect(page.getByRole('dialog', { name: 'Chiudere la sezione?' })).toContainText('Non potrai tornare a questa sezione');
  await page.getByRole('dialog').getByRole('button', { name: 'Chiudi sezione' }).click();

  const next = ['Matematica di base', 'Ragionamento verbale', 'Ragionamento numerico', 'Biologia'];
  for (let i = 0; i < next.length; i += 1) {
    await expect(page.locator('.qbar__section')).toHaveText(`Sezione ${i + 2} di 5 · ${next[i]}`); await expect(page.locator('.choice').first()).toBeVisible();
    await page.getByRole('button', { name: 'Indice' }).click();
    const last = i === next.length - 1;
    await page.getByRole('dialog').getByRole('button', { name: last ? 'Consegna' : 'Chiudi sezione' }).click();
    await page.getByRole('dialog').getByRole('button', { name: last ? 'Consegna' : 'Chiudi sezione' }).click();
  }

  await expect(page.getByRole('heading', { level: 1, name: 'Risultato della simulazione' })).toBeVisible();
  await expect(page.getByRole('table')).toContainText('Comprensione del testo');
  await expect(page.locator('.review-item')).toHaveCount(50);
  await page.locator('.review-item button').first().click();
  await expect(page.getByRole('heading', { name: 'Spiegazione' }).first()).toBeVisible();
  await noSideScroll(page);
  await axe(page, 'exam result');
  await shot(page, '11-exam-result');

  await page.getByRole('button', { name: 'Indietro' }).click();
  await page.getByRole('link', { name: /Progressi/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Progressi' })).toBeVisible();
  await noSideScroll(page);
  await axe(page, 'progress');
  await shot(page, '12-progress');
});

test('two people never see each other: answers, saved questions, simulations', async ({ browser }) => {
  const a = await browser.newContext();
  const pa = await a.newPage();
  await signIn(pa, ANNA);
  await pa.getByRole('link', { name: /Informatica/ }).click();
  await pa.getByRole('button', { name: /Allenamento mirato/ }).click();
  await pa.locator('.choice').first().click();
  await pa.getByRole('button', { name: 'Conferma' }).click();
  await pa.getByRole('button', { name: 'Salva' }).click();
  await expect(pa.getByRole('button', { name: 'Salvata' })).toBeVisible();
  const quizUrl = pa.url();

  const b = await browser.newContext();
  const pb = await b.newPage();
  await signIn(pb, BRUNO);
  await expect(pb.getByText('Da iniziare')).toHaveCount(2);
  await pb.getByRole('link', { name: /Informatica/ }).click();
  await expect(pb.getByText('Salva una domanda con la stella per ritrovarla qui')).toBeVisible();
  await expect(pb.getByRole('heading', { name: 'Da finire' })).toHaveCount(0);
  await pb.goto(quizUrl); // Anna's quiz, opened by Bruno
  await expect(pb.getByText('Quiz non trovato.')).toBeVisible();
  await a.close();
  await b.close();
});

test('admin sees the error reports', async ({ browser }) => {
  const a = await browser.newContext();
  const pa = await a.newPage();
  await signIn(pa, ANNA);
  await pa.getByRole('link', { name: /Informatica/ }).click();
  await pa.getByRole('button', { name: /Allenamento mirato/ }).click();
  await pa.locator('.choice').first().click();
  await pa.getByRole('button', { name: 'Conferma' }).click();
  await pa.getByRole('button', { name: 'Segnala errore' }).click();
  await pa.getByRole('dialog').getByRole('textbox').fill('Secondo me la risposta giusta è un\'altra');
  await pa.getByRole('dialog').getByRole('button', { name: 'Invia' }).click();
  await expect(pa.getByText(/Segnalazione inviata/).first()).toBeVisible();
  await a.close();

  const b = await browser.newContext();
  const pb = await b.newPage();
  await signIn(pb, ADMIN);
  await pb.getByRole('link', { name: 'Segnalazioni' }).click();
  await expect(pb.getByText('Secondo me la risposta giusta è un\'altra')).toBeVisible();
  await pb.getByRole('button', { name: 'Risolta' }).click();
  await expect(pb.getByText('Nessuna segnalazione aperta')).toBeVisible();
  await b.close();
});

test('the session survives a new visit and logout ends it', async ({ page }) => {
  await signIn(page, ANNA);
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1, name: 'Ciao Anna!' })).toBeVisible();
  await page.getByRole('button', { name: 'Esci' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Esci' }).click();
  await expect(page.getByRole('link', { name: 'Entra con Google' })).toBeVisible();
});

test('can be added to the home screen: manifest and icons', async ({ request }) => {
  const m = await (await request.get('/manifest.webmanifest')).json();
  expect(m.display).toBe('standalone');
  expect(m.start_url).toBe('/');
  for (const i of m.icons) expect((await request.get(i.src)).ok()).toBeTruthy();
  expect((await request.get('/icons/apple-touch-icon.png')).ok()).toBeTruthy();
});

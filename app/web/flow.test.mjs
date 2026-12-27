// Run against a fresh disposable Compose project only. Contexts never share cookies.
import assert from "node:assert/strict";
import { chromium } from "playwright";

const url = process.env.LAB_UI_TEST_URL;
assert.match(url ?? "", /^http:\/\/127\.0\.0\.1:\d+$/);
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
const errors = [];
const click = (page, name) => page.getByRole("button", { name, exact: true }).click();
const see = (page, text) => page.getByText(text, { exact: true }).first().waitFor();
const fits = async page => assert.ok(await page.evaluate(() =>
  document.documentElement.scrollWidth <= innerWidth), "horizontal overflow");
async function device(width) {
  const context = await browser.newContext({ viewport: { width, height: 790 }, locale: "ja-JP" });
  const page = await context.newPage();
  page.setDefaultTimeout(8500);
  page.on("pageerror", () => errors.push("page error"));
  await page.goto(url);
  await see(page, "対戦ルーム");
  await fits(page);
  return page;
}

async function start() {
  const [a,b] = await Promise.all([device(360), device(390)]);
  await click(a, "遊び方・試合の流れ");
  await click(a, "試合全体の流れ");
  await see(a, "チームを決める");
  await fits(a);
  await click(a, "閉じる ×");
  await click(a, "＋　ルームを作成");
  await b.getByLabel("招待コードで参加").fill(await a.locator(".ticket strong").innerText());
  await click(b, "参加する");
  await click(a, "準備完了");
  await click(b, "準備完了");
  await see(a, "模擬対戦を開始 →");
  assert.equal(await b.getByText("模擬対戦を開始 →").count(), 0);
  await click(b, "準備を取り消す");
  await see(a, "相手の準備を待っています");
  await click(b, "準備完了");
  await click(a, "模擬対戦を開始 →");
  for (const page of [a,b]) {
    await see(page, "時刻 0 / 6");
    await fits(page);
    const send = await page.locator(".primary").boundingBox();
    const stop = await page.locator(".safety").boundingBox();
    assert.ok(send.y + send.height <= stop.y, "send obscured by stop");
  }
  const seats = (await a.locator("h2").innerText()).includes("逃走者") ? [a,b] : [b,a];
  await see(seats[0], "逃走者　S0駅");
  await see(seats[1], "鬼　S2駅");
  return seats;
}
async function move(page, station) {
  const button = page.locator(".choices button").filter({ hasText: station });
  await button.click();
  await page.locator(".primary").click();
}

try {
  const [runner,hunter] = await start();
  for (let tick = 1; tick <= 6; tick++) {
    await move(runner, tick === 1 ? "S1へ" : "待機");
    await see(runner, "送信済み。次の時刻を待っています。");
    assert.doesNotMatch(await hunter.locator(".panel").innerText(), /送信済み|達成状況|あなたの進捗/);
    await move(hunter, "待機");
    for (const page of [runner,hunter]) await see(page, "時刻 " + tick + " / 6");
    if (tick === 1) await see(runner, "達成");
    if (tick === 2) await see(hunter, "北（時刻2）");
    if (tick < 4) assert.equal(await hunter.getByText("達成", { exact: true }).count(), 0);
    if (tick === 4) {
      await see(hunter, "達成");
      await hunter.reload();
      await see(hunter, "通知を確認できません");
    }
  }
  for (const page of [runner,hunter]) {
    await see(page, "模擬対戦が終了しました");
    assert.equal(await page.locator(".choices").count(), 0);
    await fits(page);
  }
  await click(runner, "ルームを終了");
  await click(runner, "終了する");
  for (const page of [runner,hunter]) {
    await see(page, "対戦ルーム");
    await page.context().close();
  }

  const [left,right] = await start();
  await right.context().setOffline(true);
  await see(right, "通信断");
  await click(right, "安全停止");
  await see(right, "この端末では停止中");
  assert.equal(await right.locator(".choices").count(), 0);
  await move(left, "S3へ");
  await see(left, "送信済み。次の時刻を待っています。");
  // Reopen in the same context. A fresh page has to use the persisted stop.
  const context = right.context();
  await right.close();
  await context.setOffline(false);
  const restored = await context.newPage();
  restored.setDefaultTimeout(8500);
  await restored.goto(url);
  for (const page of [left,restored]) {
    await see(page, "安全停止中");
    await page.reload();
    await see(page, "安全停止中");
    assert.equal(await page.locator(".choices").count(), 0);
  }
  await click(restored, "ルームを終了");
  await click(restored, "終了する");
  await see(left, "対戦ルーム");
  // Revocation while a stop is pending must not trigger an unauthorized retry.
  const [host, guest] = await Promise.all([device(360), device(390)]);
  await click(host, "＋　ルームを作成");
  await guest.getByLabel("招待コードで参加").fill(await host.locator(".ticket strong").innerText());
  await click(guest, "参加する");
  await see(guest, "準備完了");
  let attempts = 0;
  guest.on("request", req => { if (req.url().endsWith("/stop")) attempts++; });
  await guest.context().setOffline(true);
  await see(guest, "通信断");
  await click(guest, "安全停止");
  await click(host, "ルームを終了");
  await click(host, "終了する");
  await see(host, "対戦ルーム");
  await guest.context().setOffline(false);
  await see(guest, "未確認の停止記録を破棄");
  assert.equal(attempts, 0);
  await click(guest, "未確認の停止記録を破棄");
  await see(guest, "対戦ルーム");
  assert.deepEqual(errors, []);
  console.log("Browser flow OK: invite, revoke readiness, 6 turns, live/missed notice, exit, offline stop and reload");
} finally {
  await browser.close();
}

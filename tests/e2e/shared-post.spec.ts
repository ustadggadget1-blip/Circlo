import { test, expect, type Page } from "@playwright/test";

const baseURL = process.env.CIRCLO_E2E_BASE_URL;
const email = process.env.CIRCLO_E2E_EMAIL;
const password = process.env.CIRCLO_E2E_PASSWORD;
const enabled = Boolean(baseURL && email && password);

async function assertNoHorizontalOverflow(page: Page) {
  await page.addScriptTag({ path: "scripts/check-horizontal-overflow.js" });
  const offenders = await page.evaluate(() => (window as any).__CIRCLO_OVERFLOW_OFFENDERS__ || []);
  const widths = await page.evaluate(() => ({
    viewport: window.innerWidth,
    document: document.documentElement.scrollWidth,
    body: document.body.scrollWidth,
  }));
  console.log("CIRCLO_OVERFLOW_AUDIT", JSON.stringify({ offenders, widths }));
  expect(offenders).toHaveLength(0);
  expect(widths.document).toBe(widths.viewport);
  expect(widths.body).toBe(widths.viewport);
}

async function signIn(page: Page) {
  await page.goto("/");
  await page.locator("#circlo-email").fill(email!);
  await page.locator("#circlo-password").fill(password!);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.locator(".app-shell")).toBeVisible({ timeout: 30_000 });
}

test.describe("deployed shared-post flow (360x800)", () => {
  test.skip(!enabled, "Set CIRCLO_E2E_BASE_URL, CIRCLO_E2E_EMAIL and CIRCLO_E2E_PASSWORD in CI secrets.");

  test("shared caption opens the shared post; embed opens the original; counts and layout agree", async ({ page }) => {
    await signIn(page);

    const suffix = Date.now().toString();
    const originalBody = "Circlo E2E original " + suffix;
    const caption = "Circlo E2E shared caption " + suffix;
    let originalId = "";
    let sharedId = "";

    try {
      const created = await page.request.post("/api/posts", { data: { text: originalBody, visibility: "public" } });
      if (!created.ok()) throw new Error("Create post failed: " + await created.text());
      const createdData = await created.json();
      originalId = createdData.post.id;

      const shared = await page.request.post("/api/posts/" + encodeURIComponent(originalId) + "/shares", {
        data: { type: "feed", caption, audience: "public", idempotencyKey: "circlo-e2e-" + suffix },
      });
      if (!shared.ok()) throw new Error("Create share failed: " + await shared.text());
      const sharedData = await shared.json();
      sharedId = sharedData.share.sharedPostId;

      const rootComment = await page.request.post("/api/posts/" + encodeURIComponent(sharedId) + "/comments", {
        data: { text: "Circlo E2E root comment " + suffix },
      });
      if (!rootComment.ok()) throw new Error("Create root comment failed: " + await rootComment.text());
      const rootData = await rootComment.json();
      const reply = await page.request.post("/api/posts/" + encodeURIComponent(sharedId) + "/comments", {
        data: { text: "Circlo E2E reply " + suffix, parentCommentId: rootData.comment.id },
      });
      if (!reply.ok()) throw new Error("Create reply failed: " + await reply.text());

      const [feedResponse, detailResponse, commentsResponse] = await Promise.all([
        page.request.get("/api/feed?limit=30"),
        page.request.get("/api/posts/" + encodeURIComponent(sharedId)),
        page.request.get("/api/posts/" + encodeURIComponent(sharedId) + "/comments"),
      ]);
      expect(feedResponse.ok()).toBeTruthy();
      expect(detailResponse.ok()).toBeTruthy();
      expect(commentsResponse.ok()).toBeTruthy();
      const feedData = await feedResponse.json();
      const detailData = await detailResponse.json();
      const commentsData = await commentsResponse.json();
      const feedPost = feedData.posts.find((post: { id: string }) => post.id === sharedId);
      expect(feedPost, "shared copy must appear in the signed-in feed").toBeTruthy();
      expect(feedPost.comment_count).toBe(detailData.post.comment_count);
      expect(detailData.post.comment_count).toBe(commentsData.comments.length);

      await page.goto("/");
      const sharedCaption = page.locator(".shared-post-caption").filter({ hasText: caption }).first();
      await expect(sharedCaption).toBeVisible({ timeout: 20_000 });
      await page.screenshot({ path: "test-results/circlo-feed-360x800.png", fullPage: true });
      const likeButton = page.locator(".post-card").filter({ hasText: caption }).first().locator(".post-actions .reaction-like-button");
      await likeButton.click();
      await expect.poll(async () => (await (await page.request.get("/api/posts/" + encodeURIComponent(sharedId))).json()).post.my_reaction).toBe("like");
      await expect.poll(async () => (await (await page.request.get("/api/posts/" + encodeURIComponent(originalId))).json()).post.my_reaction).toBeNull();
      await likeButton.click();
      await expect.poll(async () => (await (await page.request.get("/api/posts/" + encodeURIComponent(sharedId))).json()).post.my_reaction).toBeNull();

      await page.locator(".post-card").filter({ hasText: caption }).first().locator(".post-actions button").filter({ hasText: "Share" }).click();
      await expect(page.getByRole("dialog", { name: "Share post" })).toBeVisible();
      await page.getByRole("button", { name: "Close share sheet" }).click();

      const sharedFeedCard = page.locator(".post-card").filter({ hasText: caption }).first();
      await sharedFeedCard.locator(".post-actions button").filter({ hasText: "Comment" }).click();
      await expect(page).toHaveURL(new RegExp("/post/" + sharedId + "$"));
      await page.goBack();
      await expect(sharedCaption).toBeVisible();
      await sharedFeedCard.locator(".comment-stat").click();
      await expect(page).toHaveURL(new RegExp("/post/" + sharedId + "$"));
      await page.goBack();
      await expect(sharedCaption).toBeVisible();
      const blankPoint = await sharedFeedCard.evaluate(element => {
        const rect = element.getBoundingClientRect();
        for (let y = 8; y < rect.height - 8; y += 8) {
          for (let x = 8; x < rect.width - 8; x += 8) {
            const target = document.elementFromPoint(rect.left + x, rect.top + y);
            if (target && element.contains(target) && !target.closest(".post-head,.post-body-open,.post-media,.shared-post-embed,.post-stats,.post-actions,button,a,video")) return { x, y };
          }
        }
        return null;
      });
      expect(blankPoint, "a blank clickable area should exist on the shared post card").toBeTruthy();
      await sharedFeedCard.click({ position: blankPoint! });
      await expect(page).toHaveURL(new RegExp("/post/" + sharedId + "$"));
      await page.goBack();
      await expect(sharedCaption).toBeVisible();
      await sharedCaption.click();
      await expect(page).toHaveURL(new RegExp("/post/" + sharedId + "$"));
      await expect(page.locator(".post-detail-page")).toBeVisible();
      await page.screenshot({ path: "test-results/circlo-shared-detail-360x800.png", fullPage: true });
      await assertNoHorizontalOverflow(page);

      await page.locator(".post-detail-page-card .post-author-link").click();
      await expect(page).toHaveURL(new RegExp("/u/"));
      await page.goBack();
      await expect(page).toHaveURL(new RegExp("/post/" + sharedId + "$"));

      const likeButtons = await page.locator(".reaction-like-button").evaluateAll(buttons =>
        buttons.map(button => button.textContent || "")
      );
      expect(likeButtons.every(label => !Array.from(label).some(char => { const code = char.codePointAt(0) || 0; return code >= 0x1F300 && code <= 0x1FAFF; }))).toBeTruthy();

      await page.locator(".shared-post-embed").click();
      await expect(page).toHaveURL(new RegExp("/post/" + originalId + "$"));
      await expect(page.locator(".post-detail-page")).toBeVisible();
      await page.screenshot({ path: "test-results/circlo-original-detail-360x800.png", fullPage: true });

      await assertNoHorizontalOverflow(page);
    } finally {
      if (sharedId) await page.request.delete("/api/posts/" + encodeURIComponent(sharedId)).catch(() => undefined);
      if (originalId) await page.request.delete("/api/posts/" + encodeURIComponent(originalId)).catch(() => undefined);
    }
  });
});

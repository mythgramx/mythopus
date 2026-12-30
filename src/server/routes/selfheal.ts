import { Router } from "express";
import { selfHealManager } from "../../selfheal/index.ts";

export const selfHealRouter = Router();

/** Last report plus scheduler state, so Settings → Health can render without running a scan. */
selfHealRouter.get("/", (_req, res) => {
  res.json(selfHealManager.status());
});

/** Run every check now: the "Run check now" button. */
selfHealRouter.post("/run", async (_req, res, next) => {
  try {
    await selfHealManager.run("manual");
    res.json(selfHealManager.status());
  } catch (err) {
    next(err);
  }
});

import { Router } from "express";
import { loadActivity } from "../../activity/index.ts";

export const activityRouter = Router();

activityRouter.get("/", async (_req, res, next) => {
  try {
    res.json(await loadActivity());
  } catch (err) {
    next(err);
  }
});

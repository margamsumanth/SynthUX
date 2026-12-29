import { Router } from "express";
import {
  createDefectGithubIssue,
  listDefects,
  triggerSelfHealingPr,
} from "../controllers/defect.controller.js";

const router = Router();

router.get("/", listDefects);
router.post("/:id/github-issue", createDefectGithubIssue);
router.post("/:id/self-heal", triggerSelfHealingPr);

export default router;

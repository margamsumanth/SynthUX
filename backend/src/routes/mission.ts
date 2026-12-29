import { Router } from "express";
import {
  createMission,
  getMissionById,
  getMissionResults,
  listMissions,
  startMission,
  stopMission,
} from "../controllers/mission.controller.js";

const router = Router();

router.post("/", createMission);
router.get("/", listMissions);
router.get("/:id", getMissionById);
router.post("/:id/start", startMission);
router.post("/:id/stop", stopMission);
router.get("/:id/results", getMissionResults);

export default router;

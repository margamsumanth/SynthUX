import { Router } from "express";
import { getAgentById } from "../controllers/agent.controller.js";

const router = Router();

router.get("/:id", getAgentById);

export default router;

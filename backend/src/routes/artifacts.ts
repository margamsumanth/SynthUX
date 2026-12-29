import { Router } from "express";
import {
  presignArtifact,
  serveLocalArtifact,
  testUploadArtifact,
} from "../controllers/artifact.controller.js";

const router = Router();

router.post("/test-upload", testUploadArtifact);
router.get("/presign", presignArtifact);
router.get("/file", serveLocalArtifact);

export default router;

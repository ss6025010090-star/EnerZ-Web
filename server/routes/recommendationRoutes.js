import express from "express";

import {
  getRecommendations,
  getDailyAnalysis,
  getActionPlanData
} from "../controllers/recommendationController.js";



const router = express.Router();

// Energy recommendations
router.get("/", getRecommendations);

// Daily energy analysis
router.get("/daily-analysis", getDailyAnalysis);

// Combined Action Plans data
router.get("/combined", getActionPlanData);

export default router;


import { execFile } from "node:child_process";
import { promisify } from "node:util";
import path from "node:path";
import { fileURLToPath } from "node:url";

const execFileAsync = promisify(execFile);

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const serverDir = path.resolve(__dirname, "..");

const pythonPath = path.join(
  serverDir,
  "services",
  "forecasting",
  "venv",
  "bin",
  "python"
);

// Only allow the two supported data sources.
const getDataSource = (req) =>
  req.query.source === "hardware" ? "hardware" : "simulation";

export const getRecommendations = async (req, res) => {
  try {
    const dataSource = getDataSource(req);

    const { stdout } = await execFileAsync(
      pythonPath,
      [
        "-m",
        "services.analysis.action_plan_analysis",
        "--json",
        "--source",
        dataSource
      ],
      {
        cwd: serverDir,
        timeout: 60000,
        maxBuffer: 10 * 1024 * 1024
      }
    );

    const actionPlanData = JSON.parse(stdout);

    res.status(200).json(actionPlanData.recommendations);

  } catch (error) {
    console.error(
      "Recommendation API error:",
      error.stderr || error
    );

    res.status(500).json({
      message: "Failed to generate energy recommendations."
    });
  }
};

export const getDailyAnalysis = async (req, res) => {
  try {
    const dataSource = getDataSource(req);

    const { stdout } = await execFileAsync(
      pythonPath,
      [
        "-m",
        "services.analysis.energy_analysis",
        "--source",
        dataSource
      ],
      {
        cwd: serverDir,
        timeout: 60000,
        maxBuffer: 10 * 1024 * 1024
      }
    );

    const analysisData = JSON.parse(stdout);

    res.status(200).json(analysisData);

  } catch (error) {
    console.error(
      "Daily Analysis API error:",
      error.stderr || error
    );

    res.status(500).json({
      message: "Failed to generate daily energy analysis."
    });
  }
};


export const getActionPlanData = async (req, res) => {
  try {
    const dataSource = getDataSource(req);

    const { stdout } = await execFileAsync(
      pythonPath,
      [
        "-m",
        "services.analysis.action_plan_analysis",
        "--source",
        dataSource
      ],
      {
        cwd: serverDir,
        timeout: 60000,
        maxBuffer: 10 * 1024 * 1024
      }
    );

    const actionPlanData = JSON.parse(stdout);

    res.status(200).json(actionPlanData);

  } catch (error) {
    console.error(
      "Combined Action Plans API error:",
      error.stderr || error
    );

    res.status(500).json({
      message: "Failed to generate Action Plans data."
    });
  }
};


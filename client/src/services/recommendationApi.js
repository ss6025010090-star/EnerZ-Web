
import axios from "axios";

const API_URL =
  "https://drawing-committed-stanford-acknowledged.trycloudflare.com/api/recommendations";

export const getRecommendations = async (dataSource = "simulation") => {
  try {
    const response = await axios.get(API_URL, {
      params: {
        source: dataSource
      }
    });

    return response.data;
  } catch (error) {
    console.error("Failed to fetch energy recommendations:", error);
    throw error;
  }
};

export const getActionPlanData = async (dataSource = "simulation") => {
  try {
    const response = await axios.get(`${API_URL}/combined`, {
      params: {
        source: dataSource
      }
    });

    return response.data;
  } catch (error) {
    console.error("Failed to fetch Action Plans data:", error);
    throw error;
  }
};

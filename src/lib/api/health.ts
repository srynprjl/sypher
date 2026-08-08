import type { HealthInfo } from "../types";
import { request } from "./client";

export const getHealth = () => request<HealthInfo>("/health");

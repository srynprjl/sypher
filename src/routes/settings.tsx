// /settings — theme + font preferences.
import { createFileRoute } from "@tanstack/react-router";
import SettingsPage from "../pages/SettingsPage";

export const Route = createFileRoute("/settings")({
  component: SettingsPage,
});

// /admin — admin console (role-gated server-side; page re-checks client-side).
import { createFileRoute } from "@tanstack/react-router";
import AdminPage from "../pages/AdminPage";

export const Route = createFileRoute("/admin")({
  component: AdminPage,
});

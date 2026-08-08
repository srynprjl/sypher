// /c/:slug — custom invite link (server.slug, e.g. /c/alice-hideout).
import { createFileRoute } from "@tanstack/react-router";
import ChatPage from "../pages/ChatPage";

export const Route = createFileRoute("/c/$slug")({
  component: ChatPage,
});

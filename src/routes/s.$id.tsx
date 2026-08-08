// /s/:id — server invite link (shows the join info screen for new visitors).
import { createFileRoute } from "@tanstack/react-router";
import ChatPage from "../pages/ChatPage";

export const Route = createFileRoute("/s/$id")({
  component: ChatPage,
});

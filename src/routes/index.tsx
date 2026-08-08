// / — the chat home (sidebar + last active server/channel).
import { createFileRoute } from "@tanstack/react-router";
import ChatPage from "../pages/ChatPage";

export const Route = createFileRoute("/")({
  component: ChatPage,
});

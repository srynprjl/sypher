// * — catch-all: any unknown path falls back to the chat home.
import { createFileRoute } from "@tanstack/react-router";
import ChatPage from "../pages/ChatPage";

export const Route = createFileRoute("/$")({
  component: ChatPage,
});

// /docs — developer documentation site (static, fully server-rendered for SEO).
import { createFileRoute } from "@tanstack/react-router";
import DocsPage from "../pages/DocsPage";

export const Route = createFileRoute("/docs")({
  component: DocsPage,
});

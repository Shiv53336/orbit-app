// Entry for the single-file preview bundle (scripts/build-preview.mjs). Not used by Next.js.
import "@/components/paper/paper.css";
import { createRoot } from "react-dom/client";
import { OrbitApp } from "@/components/OrbitApp";

createRoot(document.getElementById("root")!).render(<OrbitApp />);

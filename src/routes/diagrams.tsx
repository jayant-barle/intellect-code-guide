import { createFileRoute } from "@tanstack/react-router";
import { DiagramStudio } from "@/components/DiagramStudio";

export const Route = createFileRoute("/diagrams")({
  head: () => ({
    meta: [
      { title: "Diagram Studio — PyLens 54-Type Diagram Design Engine" },
      {
        name: "description",
        content:
          "Generate, import, validate, animate, and export 54 technical and conceptual diagram types with PyLens Diagram Studio.",
      },
    ],
  }),
  component: DiagramStudio,
});

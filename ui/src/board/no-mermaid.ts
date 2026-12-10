/**
 * Stands in for @excalidraw/mermaid-to-excalidraw (see vite.config.ts). Mermaid, its parsers and
 * layout engines were 4 MB and about 60 files of the plugin, more than the plugin directory's
 * checks could read in time, for a feature interviews don't need: importing Mermaid text.
 * Excalidraw shows this error in its Mermaid dialog, and pastes the text as text.
 */
export async function parseMermaidToExcalidraw(): Promise<never> {
  throw new Error("Mermaid import is not available in Kobayashi: draw the diagram instead.");
}

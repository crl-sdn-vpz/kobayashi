/**
 * The Excalidraw canvas, loaded on demand by the whiteboard round. Fonts come from the local
 * server (see vite.config.ts); AI, embeds, images, export and themes are off: nothing here
 * talks to a remote service, and the page's CSP blocks it anyway.
 */
import { Excalidraw, exportToBlob, getSceneVersion, MainMenu } from "@excalidraw/excalidraw";
import "@excalidraw/excalidraw/index.css";
import type { ComponentProps } from "react";
import { useRef } from "react";

declare global {
  interface Window {
    EXCALIDRAW_ASSET_PATH?: string | string[];
  }
}
window.EXCALIDRAW_ASSET_PATH = "/excalidraw/";

type Props = ComponentProps<typeof Excalidraw>;
type OnChange = NonNullable<Props["onChange"]>;
type Elements = Parameters<OnChange>[0];
type Api = Parameters<NonNullable<Props["excalidrawAPI"]>>[0];

export interface BoardSnapshot {
  scene: Elements;
  /** Ids of the selected elements. */
  selected: string[];
  /** Grows whenever the drawing changes (not on selection or scrolling). */
  version: number;
}

/** Renders the given elements (all of them, or the selected ones) to a PNG, base64. */
export type ExportImage = (selected: string[] | null) => Promise<string | null>;

interface WhiteboardProps {
  /** Only read on mount: afterwards the canvas owns its elements. */
  initialScene: unknown[];
  readOnly: boolean;
  onChange: (snapshot: BoardSnapshot) => void;
  onReady: (exportImage: ExportImage) => void;
}

export default function Whiteboard({ initialScene, readOnly, onChange, onReady }: WhiteboardProps) {
  const api = useRef<Api | null>(null);
  const initial = useRef(initialScene);

  const exportImage: ExportImage = async (selected) => {
    const excalidraw = api.current;
    if (!excalidraw) return null;
    const ids = selected ? new Set(selected) : null;
    const elements = excalidraw
      .getSceneElements()
      .filter((e) => !ids || ids.has(e.id) || (e.type === "text" && ids.has(e.containerId ?? "")));
    if (elements.length === 0) return null;
    const blob = await exportToBlob({
      elements,
      appState: {
        ...excalidraw.getAppState(),
        exportBackground: true,
        viewBackgroundColor: "#EDEADC",
      },
      files: excalidraw.getFiles(),
      mimeType: "image/png",
      maxWidthOrHeight: 1400,
    });
    return base64(blob);
  };

  return (
    <Excalidraw
      excalidrawAPI={(instance) => {
        api.current = instance;
        onReady(exportImage);
      }}
      initialData={{
        elements: initial.current as Elements,
        appState: { viewBackgroundColor: "#EDEADC" },
        scrollToContent: true,
      }}
      viewModeEnabled={readOnly}
      theme="light"
      aiEnabled={false}
      validateEmbeddable={false}
      UIOptions={{
        canvasActions: {
          changeViewBackgroundColor: false,
          export: false,
          loadScene: false,
          saveAsImage: false,
          saveToActiveFile: false,
          toggleTheme: null,
          clearCanvas: true,
        },
        tools: { image: false },
      }}
      renderTopRightUI={() => null}
      onChange={(elements, appState) =>
        onChange({
          scene: elements,
          selected: Object.keys(appState.selectedElementIds).filter(
            (id) => appState.selectedElementIds[id],
          ),
          version: getSceneVersion(elements),
        })
      }
    >
      <MainMenu>
        <MainMenu.DefaultItems.ClearCanvas />
      </MainMenu>
    </Excalidraw>
  );
}

async function base64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

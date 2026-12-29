import { ImageResponse } from "next/og";
import { getToolById } from "@/lib/constants/tools";
import { getSectionForTool } from "@/lib/constants/sections";
import { SECTION_ART } from "@/lib/ink/drawings/sections";
import { SECTION_TONE } from "@/lib/ink/drawings/section-tone";
import { TOOL_ART } from "@/lib/ink/drawings/tools";
import { COMIC_PAGE, COMIC_PALETTE, PIGMENT_PALETTE } from "@/lib/ink/palette";
import { drawingDataUri } from "@/lib/ink/svg-string";
import { TOOL_SHARE_SIZE } from "@/lib/seo/tool-share";

/**
 * Each tool's link-preview card (1200 × 630): its ink drawing on a card taped
 * to the comic's paper, with its name lettered in Shantell Sans and its
 * section's own drawing and colour. An unknown id is a 404.
 *
 * Edge, not Node: the Node build of next/og joins its own file URLs with
 * path.join, which breaks them on Windows, so prerendering these failed every
 * local build there. On the edge a card is drawn on its first request and then
 * served from the CDN: ImageResponse marks it immutable for a year.
 */
export const runtime = "edge";

const font = fetch(
  new URL("../../../../lib/og/fonts/ShantellSans-SemiBold.ttf", import.meta.url)
).then((res) => res.arrayBuffer());

/**
 * The title's size: one line for a short name, at most two for the longest
 * (33 characters), so the card never overflows. A long title leaves less room
 * for the description.
 */
function titleSize(name: string): number {
  if (name.length <= 11) return 80;
  if (name.length <= 22) return 66;
  return 54;
}

function descriptionLength(name: string): number {
  return name.length > 22 ? 96 : 128;
}

function clip(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  return `${cut.slice(0, cut.lastIndexOf(" "))}…`;
}

/** A strip of tape with torn ends, in a section's paint. */
function tape(colour: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 190 46"><path d="M4 7L186 3L181 11L187 19L182 28L188 37L184 42L6 45L10 36L3 28L9 19L3 12Z" fill="${colour}" fill-opacity="0.62"/></svg>`;
  return `data:image/svg+xml;base64,${btoa(svg)}`;
}

export async function GET(_request: Request, { params }: { params: { id: string } }) {
  const tool = getToolById(params.id);
  const art = tool && TOOL_ART[tool.id];
  if (!tool || !art) return new Response("Not found", { status: 404 });
  const section = getSectionForTool(tool.id);
  const sectionArt = section && SECTION_ART[section.id];
  const paint = PIGMENT_PALETTE[SECTION_TONE[section?.id ?? ""] ?? "accent"];
  const ink = COMIC_PALETTE.ink;

  return new ImageResponse(
    <div
      style={{
        position: "relative",
        width: "100%",
        height: "100%",
        display: "flex",
        background: COMIC_PAGE.bg,
        padding: 44,
        fontFamily: "Shantell Sans",
      }}
    >
      {/* Shadow and outline are plain sheets behind the paper: a border and a
          box-shadow left a white hairline at the corner. */}
      <div
        style={{
          position: "absolute",
          left: 56,
          top: 56,
          width: TOOL_SHARE_SIZE.width - 88,
          height: TOOL_SHARE_SIZE.height - 88,
          background: COMIC_PAGE.border,
          borderRadius: "26px 20px 30px 18px",
        }}
      />
      <div
        style={{
          flex: 1,
          display: "flex",
          padding: 6,
          background: COMIC_PAGE.border,
          borderRadius: "26px 20px 30px 18px",
        }}
      >
        <div
          style={{
            flex: 1,
            display: "flex",
            alignItems: "center",
            gap: 40,
            padding: "48px 56px",
            background: COMIC_PALETTE.paper,
            borderRadius: "20px 14px 24px 12px",
          }}
        >
          <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 18 }}>
            {section && (
              // The drawing reaches past its row, which stays as tall as the words.
              <div style={{ display: "flex", alignItems: "center", gap: 12, height: 40 }}>
                {sectionArt && (
                  // eslint-disable-next-line @next/next/no-img-element -- as below
                  <img
                    src={drawingDataUri(sectionArt, COMIC_PALETTE, 72)}
                    width={72}
                    height={72}
                    alt=""
                    style={{ margin: "-16px 0 -16px -6px" }}
                  />
                )}
                <div style={{ fontSize: 30, color: COMIC_PALETTE.accent }}>{section.label}</div>
              </div>
            )}
            <div style={{ fontSize: titleSize(tool.name), lineHeight: 1.05, color: ink }}>
              {tool.name}
            </div>
            <div style={{ fontSize: 27, lineHeight: 1.35, color: COMIC_PALETTE.sub }}>
              {clip(tool.description, descriptionLength(tool.name))}
            </div>
            <div style={{ fontSize: 26, color: COMIC_PALETTE.sub, marginTop: 10 }}>
              Agile Toolkit · free, no sign-up
            </div>
          </div>
          {/* eslint-disable-next-line @next/next/no-img-element -- rendered by the image renderer, not a page */}
          <img src={drawingDataUri(art, COMIC_PALETTE, 400)} width={400} height={400} alt="" />
        </div>
      </div>
      {/* eslint-disable-next-line @next/next/no-img-element -- as above */}
      <img
        src={tape(paint)}
        width={190}
        height={46}
        alt=""
        style={{ position: "absolute", left: 505, top: 22, transform: "rotate(-2deg)" }}
      />
    </div>,
    {
      ...TOOL_SHARE_SIZE,
      fonts: [{ name: "Shantell Sans", data: await font, weight: 600, style: "normal" }],
    }
  );
}

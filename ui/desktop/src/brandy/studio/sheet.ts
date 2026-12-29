/**
 * One small picture of everything a job drew, for the model that asked for it. It comes back with
 * the answer of the tool, so the model sees its work without opening each file in a round of its own.
 */
export interface Shot {
  /** The name under which the stage serves it, at /shots/<name>. */
  name: string;
  width: number;
  height: number;
}

const WIDE = 1500;
const TALL = 1100;
const GAP = 16;

/** A long page is cut into columns that stand next to each other. */
const columns = ({ height }: Shot, scale: number) =>
  Math.max(1, Math.ceil((height * scale) / TALL));
const widthAt = (shots: Shot[], scale: number) =>
  shots.reduce((sum, shot) => sum + columns(shot, scale) * (shot.width * scale + GAP), GAP);

export function sheetOf(shots: Shot[]): { html: string; width: number; height: number } {
  let scale = 0.6;
  while (scale > 0.12 && widthAt(shots, scale) > WIDE) scale -= 0.01;
  const tiles = shots.flatMap((shot) =>
    Array.from({ length: columns(shot, scale) }, (_, i) => {
      const [width, height] = [shot.width * scale, shot.height * scale];
      const part = Math.min(TALL, height - i * TALL);
      return `<i style="width:${width}px;height:${part}px;background:url(/shots/${shot.name}) 0 ${-i * TALL}px/${width}px ${height}px"></i>`;
    })
  );
  const height = Math.ceil(Math.min(TALL, Math.max(...shots.map((shot) => shot.height * scale))));
  return {
    html: `<!doctype html><meta charset="utf-8"><style>body{margin:0;padding:${GAP}px;box-sizing:border-box;display:flex;gap:${GAP}px;align-items:flex-start;background:#8a8a90}i{flex:none}</style>${tiles.join('')}`,
    width: Math.ceil(widthAt(shots, scale)),
    height: height + 2 * GAP,
  };
}

export type MascotName =
  | "planner"
  | "researcher"
  | "writer"
  | "developer"
  | "inbox"
  | "travel"
  | "designer"
  | "sun"
  | "saucer"
  | "asteroid";

/** A bot's mascot, drawn by the app's own body and face geometry (see public/mascots). */
export function Mascot({ name, size, className }: { name: MascotName; size: number; className?: string }) {
  return (
    <img
      className={className}
      src={`/mascots/${name}.svg`}
      alt=""
      width={size}
      height={size}
      style={{ objectFit: "contain" }}
    />
  );
}

export function newestThatFit(lines: readonly string[], limit: number): string[] {
  const kept: string[] = [];
  let used = 0;
  for (let index = lines.length - 1; index >= 0; index--) {
    const line = lines[index]!;
    if (used + line.length + 1 > limit) break;
    kept.unshift(line);
    used += line.length + 1;
  }
  return kept;
}

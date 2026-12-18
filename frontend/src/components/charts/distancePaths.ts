export function distancePaths(points: { x: number; y: number | null }[], baseline: number) {
  let line = '';
  let area = '';
  let startX: number | null = null;
  let lastX = 0;

  const closeArea = () => {
    if (startX !== null) area += ` L ${lastX} ${baseline} L ${startX} ${baseline} Z`;
    startX = null;
  };

  for (const { x, y } of points) {
    if (y === null) {
      closeArea();
      continue;
    }
    const command = `${startX === null ? ' M' : ' L'} ${x} ${y}`;
    line += command;
    area += command;
    startX ??= x;
    lastX = x;
  }
  closeArea();
  return { linePath: line.trim(), areaPath: area.trim() };
}

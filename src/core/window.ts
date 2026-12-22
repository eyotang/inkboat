// Match the original desktop's logical work area. The host owns saved geometry.
export function windowGeometry(work: { width: number; height: number }) {
  const fit = (limit: number, min: number, max: number) =>
    Math.floor(Math.max(Math.min(min, limit), Math.min(max, limit * 0.85)));
  return {
    defaultSize: {
      width: fit(work.width, 1100, 1440),
      height: fit(work.height, 720, 960),
    },
    minSize: {
      width: Math.min(1100, work.width),
      height: Math.min(720, work.height),
    },
  };
}

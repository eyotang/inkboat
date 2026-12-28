// Match the original desktop's logical work area. The host owns saved geometry.
export function windowGeometry(
  work: { width: number; height: number },
  linux = false,
) {
  const fit = (limit: number, min: number, max: number) =>
    Math.floor(Math.max(Math.min(min, limit), Math.min(max, limit * 0.85)));
  // Wayland may report the whole monitor, including Waybar and tile gaps.
  // Leave the compositor room to resize the content below its opening size.
  const minWidth = linux ? 480 : 1100;
  const minHeight = linux ? 360 : 720;
  return {
    defaultSize: {
      width: fit(work.width, minWidth, 1440),
      height: fit(work.height, minHeight, 960),
    },
    minSize: {
      // Permit narrow Wayland tiles without changing the initial window size.
      width: Math.min(linux ? 430 : minWidth, work.width),
      height: Math.min(minHeight, work.height),
    },
  };
}

// Reading positions use the scrollable sheet's coordinates, including the
// heading and both page margins. The heading never enters the manuscript.
export function chapterScroll(top: number, content: number, viewport: number) {
  const limit = Math.max(0, content - viewport);
  const position = Math.min(limit, Math.max(0, top));
  const thumb = Math.min(
    viewport,
    Math.max(40, Math.round((viewport * viewport) / Math.max(content, 1))),
  );
  const travel = viewport - thumb;
  return {
    limit,
    position,
    thumb,
    travel,
    start: limit ? Math.round((position / limit) * travel) : 0,
    away: limit > 8 && position > Math.min(120, viewport / 4),
    bottom: limit > 8 && position > 4 && limit - position <= 4,
  };
}

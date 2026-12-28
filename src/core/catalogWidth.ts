// The compositor can give the client less space than the requested surface.
// The flex parent may be narrower still; this is a ceiling, never a width.
export function catalogWidth(surface: number, content?: number) {
  return content && content > 0 ? Math.min(surface, content) : surface;
}

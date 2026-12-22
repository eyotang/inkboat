import type { FeedbackContext } from "../core/feedback";
import { updatedAt } from "../core/catalog";
import { chapterCounts } from "../core/wordCount";
import { computed, signal } from "nsh";
import { movePaletteCursor, paletteResults } from "../core/palette";
import type { Session } from "./session";
export function createPalette(
  session: Session,
  layout: "desktop" | "portable",
) {
  const visible = signal(false),
    stacked = signal(false),
    fromHome = signal(false),
    studyWorkbench = signal(false),
    text = signal(""),
    cursor = signal(0),
    feedbackContext = signal<FeedbackContext>([]),
    detail = signal("");
  const desktop = layout === "desktop";
  const books = computed(() => {
    const all = session.untouched() ? [] : session.data().books;
    if (!desktop) return all;
    return all
      .map((book) => ({ book, time: updatedAt(book) }))
      .sort((a, b) => b.time - a.time)
      .map((entry) => entry.book);
  });
  const results = computed(() =>
    paletteResults(
      books(),
      text(),
      !desktop || session.data().preferences.desktopExtras,
    ),
  );
  const counts = computed(() => {
    const byId = new Map(books().map((book) => [book.localBookId, book]));
    const totals = new Map<number, number>();
    for (const row of results()) {
      const book = byId.get(row.id);
      if (book)
        totals.set(
          row.id,
          book.chapters.reduce((n, c) => n + chapterCounts(c).wordCount, 0),
        );
    }
    return totals;
  });
  function search(q: string) {
    const changed = q.trim().toLowerCase() !== text().trim().toLowerCase();
    if (changed) cursor.set(0);
    text.set(q);
    return changed;
  }
  function move(step: number) {
    cursor.set(movePaletteCursor(cursor(), step, results().length));
  }
  function toggle() {
    if (!session.ready()) return;
    cursor.set(0);
    search("");
    stacked.set(false);
    fromHome.set(false);
    feedbackContext.set([]);
    detail.set("");
    visible.set(!visible());
  }
  // Keep the home page mounted until the user commits to a destination.
  function toggleSearch() {
    if (fromHome() && detail()) {
      cursor.set(0);
      search("");
      stacked.set(!stacked());
    } else toggle();
  }
  function commitSearch() {
    stacked.set(false);
    fromHome.set(false);
    feedbackContext.set([]);
    detail.set("");
  }
  return {
    visible,
    stacked,
    toggleSearch,
    commitSearch,
    fromHome,
    studyWorkbench,
    text,
    cursor,
    detail,
    feedbackContext,
    results,
    counts,
    search,
    move,
    toggle,
  };
}

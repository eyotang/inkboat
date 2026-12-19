import {
  book,
  chapter,
  write,
  replace,
  snapshot,
  restore,
  volumeOrder,
  move,
  splitTitle,
} from "../core/library";
import type { Session } from "./session";
import type { Navigation } from "./navigation";

export function createManuscript(
  { data, b, c, edit, ledger }: Session,
  nav: Navigation,
  play: () => void,
) {
  function selectBook(index: number) {
    edit(() => {
      data().index = index;
    });
    nav.enter();
  }
  function newBook() {
    edit(() => {
      data().index = data().books.push(book(data().books.length + 1)) - 1;
    });
    nav.enter();
    nav.section.set("设定");
  }
  function selectChapter(index: number) {
    edit(() => {
      b().index = index;
    });
    nav.drawer.set(false);
    nav.section.set("");
    nav.panel.set(false);
  }
  function newChapter(volume?: string) {
    edit(() => {
      const owner = b(),
        next = chapter(owner.chapters.length + 1);
      next.volume = volume ?? c().volume;
      if (volume !== undefined) {
        owner.chapters.push(next);
        const order = volumeOrder(owner);
        owner.chapters.sort(
          (a, b) => order.indexOf(a.volume) - order.indexOf(b.volume),
        );
        owner.index = owner.chapters.indexOf(next);
        nav.panel.set(false);
      } else {
        if (owner.chapters.length) owner.index++;
        owner.chapters.splice(owner.index, 0, next);
        nav.query.set("");
        nav.drawer.set(false);
      }
    });
  }
  function writeManual(
    target: ReturnType<typeof c>,
    value: string,
    source?: "key" | "paste",
  ) {
    write(target, value, new Date(), false, source, (day, delta) =>
      ledger.record(b(), target, day, delta),
    );
  }
  return {
    writeManual,
    selectBook,
    newBook,
    selectChapter,
    newChapter,
    setBook: (key: "name" | "notes", value: string) =>
      edit(() => {
        b()[key] = value;
      }),
    setChapter: (key: "title" | "volume", value: string) =>
      edit(() => {
        c()[key] = value;
      }),
    rename: (value: string) =>
      edit(() => {
        const prefix = splitTitle(c().title).number;
        c().title = prefix ? prefix + "　" + value : value;
      }),
    input: (value: string, source?: "key" | "paste") =>
      edit(() => {
        writeManual(c(), value, source);
        play();
      }),
    reorder: (direction: 1 | -1, volume = false) =>
      edit(() => move(b(), direction, volume)),
    replaceChapter: () =>
      edit(() => replace(c(), nav.query(), nav.replacement())),
    keep: () => edit(() => snapshot(c())),
    recover: (index: number) => edit(() => restore(c(), index)),
  };
}

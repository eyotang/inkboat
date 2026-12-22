import { editingBook } from "./editingBook.ts";
export function annotationBook() {
  const data = editingBook(),
    b = data.books[0];
  const c = b.chapters[0];
  b.cards[0].character = {
    role: 0,
    aliases: ["潮生", "阿川"],
    appearance: "穿一件靛蓝的旧外套，左手腕有一道白痕。",
    personality: "话不多，认准的事会做到底。",
  };
  b.cards.push({
    kind: "设定",
    title: "潮生",
    content: "<p>旧港人在潮水初涨时系上红绳，等远航的人平安回家。</p>",
    removed: false,
    world: { type: 5 },
  });
  c.body = [
    "雾散开了。旧港灯塔在天际露出一截灰白的塔尖。",
    "沈川靠在船头，听见有人喊他的小名。",
    "“阿川，你还记得我吗？”",
    "船身一晃，水里映出一道细细的光。那道光沿着船舷爬上来，像是有人把一条烧红的线从海底抽到了他眼前。",
    "他伸手去捞，水里却只剩下一缕月色。",
    "在这座海边的小城里，年长的人叫他潮生。每逢月圆，他们就会想起那个漫长的夜晚。",
    "远处的雾又合拢了。",
    "“你该回来看看。”林知夏说。",
    "沈川没有回答。他沿着石阶走到岸上，终于看清那间小屋的门还开着。",
    "屋里只点了一盏灯。墙边靠着渔网和两根旧船桨，窗台上摆着一只盛满雨水的白瓷碗。",
    "窗外有人摇响了铜铃，一下，又一下。",
    "隔着门，他听见了母亲的声音。",
  ].join("\n");
  return data;
}

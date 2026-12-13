/**
 * JLPT N5 vocabulary.
 *
 * - jp: the usual written form (kanji where common, otherwise kana)
 * - kana: accepted readings; the first is the one shown
 * - en: English prompt
 * - pic: an emoji, only where it points clearly at this one word
 */
export interface Word {
  jp: string;
  kana: readonly string[];
  en: string;
  pic?: string;
}

const w = (jp: string, kana: string | string[], en: string, pic?: string): Word => ({
  jp,
  // Katakana words are read (and shown) in katakana; matching treats both alike.
  kana: /^[\u30a0-\u30ff]+$/.test(jp) ? [jp] : typeof kana === "string" ? [kana] : kana,
  en,
  pic,
});

export const N5: readonly Word[] = [
  // Nature and weather
  w("水", "みず", "water", "💧"),
  w("火", "ひ", "fire", "🔥"),
  w("山", "やま", "mountain", "⛰️"),
  w("川", "かわ", "river"),
  w("海", "うみ", "sea", "🌊"),
  w("木", "き", "tree", "🌳"),
  w("花", "はな", "flower", "🌸"),
  w("空", "そら", "sky"),
  w("雨", "あめ", "rain", "🌧️"),
  w("雪", "ゆき", "snow", "❄️"),
  w("風", "かぜ", "wind", "🌬️"),
  w("晴れ", "はれ", "sunny weather", "☀️"),
  w("曇り", "くもり", "cloudy weather", "☁️"),
  w("天気", "てんき", "weather"),
  w("春", "はる", "spring"),
  w("夏", "なつ", "summer"),
  w("秋", "あき", "autumn"),
  w("冬", "ふゆ", "winter"),
  w("池", "いけ", "pond"),

  // Animals
  w("犬", "いぬ", "dog", "🐕"),
  w("猫", "ねこ", "cat", "🐈"),
  w("鳥", "とり", "bird", "🐦"),
  w("魚", "さかな", "fish", "🐟"),
  w("動物", "どうぶつ", "animal"),

  // Food and drink
  w("卵", "たまご", "egg", "🥚"),
  w("パン", "ぱん", "bread", "🍞"),
  w("牛乳", "ぎゅうにゅう", "milk", "🥛"),
  w("コーヒー", "こーひー", "coffee", "☕"),
  w("お茶", "おちゃ", "green tea", "🍵"),
  w("ご飯", "ごはん", "cooked rice", "🍚"),
  w("肉", "にく", "meat", "🍖"),
  w("お菓子", "おかし", "sweets", "🍬"),
  w("カレー", "かれー", "curry", "🍛"),
  w("塩", "しお", "salt", "🧂"),
  w("砂糖", "さとう", "sugar"),
  w("バター", "ばたー", "butter", "🧈"),
  w("お酒", "おさけ", "sake", "🍶"),
  w("お弁当", "おべんとう", "boxed lunch", "🍱"),
  w("野菜", "やさい", "vegetables"),
  w("果物", "くだもの", "fruit"),

  // Getting around
  w("車", "くるま", "car", "🚗"),
  w("電車", "でんしゃ", "train", "🚃"),
  w("飛行機", "ひこうき", "airplane", "✈️"),
  w("バス", "ばす", "bus", "🚌"),
  w("自転車", "じてんしゃ", "bicycle", "🚲"),
  w("タクシー", "たくしー", "taxi", "🚕"),
  w("地下鉄", "ちかてつ", "subway", "🚇"),
  w("道", "みち", "road"),

  // Places
  w("家", "いえ", "house", "🏠"),
  w("学校", "がっこう", "school", "🏫"),
  w("病院", "びょういん", "hospital", "🏥"),
  w("銀行", "ぎんこう", "bank", "🏦"),
  w("駅", "えき", "station", "🚉"),
  w("ホテル", "ほてる", "hotel", "🏨"),
  w("デパート", "でぱーと", "department store", "🏬"),
  w("郵便局", "ゆうびんきょく", "post office", "🏣"),
  w("図書館", "としょかん", "library"),
  w("公園", "こうえん", "park"),
  w("部屋", "へや", "room"),
  w("会社", "かいしゃ", "company"),
  w("店", "みせ", "shop"),
  w("国", "くに", "country"),
  w("トイレ", "といれ", "toilet", "🚻"),

  // Things
  w("本", "ほん", "book", "📕"),
  w("新聞", "しんぶん", "newspaper", "📰"),
  w("手紙", "てがみ", "letter", "✉️"),
  w("傘", "かさ", "umbrella", "☂️"),
  w("鍵", "かぎ", "key", "🔑"),
  w("時計", "とけい", "clock", "⏰"),
  w("めがね", "めがね", "glasses", "👓"),
  w("帽子", "ぼうし", "hat", "🧢"),
  w("靴", "くつ", "shoes", "👞"),
  w("靴下", "くつした", "socks", "🧦"),
  w("かばん", "かばん", "bag", "👜"),
  w("財布", "さいふ", "wallet", "👛"),
  w("電話", "でんわ", "telephone", "☎️"),
  w("テレビ", "てれび", "television", "📺"),
  w("ラジオ", "らじお", "radio", "📻"),
  w("カメラ", "かめら", "camera", "📷"),
  w("鉛筆", "えんぴつ", "pencil", "✏️"),
  w("いす", "いす", "chair", "🪑"),
  w("ベッド", "べっど", "bed", "🛏️"),
  w("ドア", "どあ", "door", "🚪"),
  w("窓", "まど", "window", "🪟"),
  w("ギター", "ぎたー", "guitar", "🎸"),
  w("薬", "くすり", "medicine", "💊"),
  w("ナイフ", "ないふ", "knife", "🔪"),
  w("スプーン", "すぷーん", "spoon", "🥄"),
  w("箸", "はし", "chopsticks", "🥢"),
  w("シャツ", "しゃつ", "shirt", "👕"),
  w("ズボン", "ずぼん", "trousers", "👖"),
  w("ネクタイ", "ねくたい", "necktie", "👔"),
  w("コート", "こーと", "coat", "🧥"),
  w("箱", "はこ", "box", "📦"),
  w("お金", "おかね", "money", "💴"),
  w("絵", "え", "painting", "🖼️"),
  w("映画", "えいが", "movie", "🎬"),
  w("音楽", "おんがく", "music", "🎵"),
  w("切手", "きって", "postage stamp"),
  w("机", "つくえ", "desk"),
  w("紙", "かみ", "paper"),
  w("ノート", "のーと", "notebook", "📓"),

  // Body
  w("頭", "あたま", "head"),
  w("目", "め", "eye", "👁️"),
  w("耳", "みみ", "ear", "👂"),
  w("口", "くち", "mouth", "👄"),
  w("手", "て", "hand", "✋"),
  w("足", "あし", "foot", "🦶"),
  w("歯", "は", "tooth", "🦷"),
  w("鼻", "はな", "nose", "👃"),
  w("顔", "かお", "face"),
  w("体", "からだ", "body"),

  // People
  w("人", "ひと", "person", "🧍"),
  w("男", "おとこ", "man", "👨"),
  w("女", "おんな", "woman", "👩"),
  w("子供", "こども", "child", "🧒"),
  w("先生", "せんせい", "teacher", "🧑‍🏫"),
  w("医者", "いしゃ", "doctor", "🧑‍⚕️"),
  w("学生", "がくせい", "student", "🧑‍🎓"),
  w("友達", "ともだち", "friend"),
  w("家族", "かぞく", "family"),
  w("おまわりさん", "おまわりさん", "police officer", "👮"),

  // Time
  w("朝", "あさ", "morning", "🌅"),
  w("昼", "ひる", "noon"),
  w("夜", "よる", "night", "🌃"),
  w("今日", "きょう", "today"),
  w("明日", "あした", "tomorrow"),
  w("昨日", "きのう", "yesterday"),
  w("今", "いま", "now"),
  w("時間", "じかん", "time", "⏳"),
  w("毎日", "まいにち", "every day"),
  w("誕生日", "たんじょうび", "birthday", "🎂"),
  w("休み", "やすみ", "holiday"),

  // Numbers
  w("一", "いち", "one", "1️⃣"),
  w("二", "に", "two", "2️⃣"),
  w("三", "さん", "three", "3️⃣"),
  w("四", ["よん", "し"], "four", "4️⃣"),
  w("五", "ご", "five", "5️⃣"),
  w("六", "ろく", "six", "6️⃣"),
  w("七", ["なな", "しち"], "seven", "7️⃣"),
  w("八", "はち", "eight", "8️⃣"),
  w("九", ["きゅう", "く"], "nine", "9️⃣"),
  w("十", "じゅう", "ten", "🔟"),
  w("百", "ひゃく", "hundred", "💯"),

  // Adjectives
  w("赤い", "あかい", "red", "🟥"),
  w("青い", "あおい", "blue", "🟦"),
  w("白い", "しろい", "white", "⬜"),
  w("黒い", "くろい", "black", "⬛"),
  w("黄色い", "きいろい", "yellow", "🟨"),
  w("大きい", "おおきい", "big"),
  w("小さい", "ちいさい", "small"),
  w("暑い", "あつい", "hot (weather)", "🥵"),
  w("寒い", "さむい", "cold (weather)", "🥶"),
  w("新しい", "あたらしい", "new", "🆕"),
  w("古い", "ふるい", "old (things)"),
  w("高い", "たかい", "expensive"),
  w("安い", "やすい", "cheap"),
  w("おいしい", "おいしい", "delicious", "😋"),
  w("楽しい", "たのしい", "fun"),
  w("難しい", "むずかしい", "difficult"),
  w("長い", "ながい", "long"),
  w("静か", "しずか", "quiet"),
  w("元気", "げんき", "healthy, lively"),

  // Verbs
  w("食べる", "たべる", "to eat"),
  w("飲む", "のむ", "to drink"),
  w("見る", "みる", "to see", "👀"),
  w("聞く", "きく", "to listen"),
  w("読む", "よむ", "to read"),
  w("書く", "かく", "to write", "✍️"),
  w("話す", "はなす", "to speak", "🗣️"),
  w("行く", "いく", "to go"),
  w("来る", "くる", "to come"),
  w("帰る", "かえる", "to go home"),
  w("寝る", "ねる", "to sleep", "😴"),
  w("起きる", "おきる", "to wake up"),
  w("歩く", "あるく", "to walk", "🚶"),
  w("走る", "はしる", "to run", "🏃"),
  w("泳ぐ", "およぐ", "to swim", "🏊"),
  w("買う", "かう", "to buy", "🛒"),
  w("歌う", "うたう", "to sing", "🎤"),
  w("分かる", "わかる", "to understand"),
  w("待つ", "まつ", "to wait"),
  w("遊ぶ", "あそぶ", "to play"),
  w("休む", "やすむ", "to rest"),
  w("作る", "つくる", "to make"),
  w("会う", "あう", "to meet"),
];

/** Words written with kanji (for the kanji prompt mode). */
export const hasKanji = (word: Word) => /[一-龯]/.test(word.jp);

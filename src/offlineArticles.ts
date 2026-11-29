// Built-in offline Traditional Chinese (Taiwan) short passages for 文章練習.

import { drawFromBag, type DrawBag } from "./drawLogic";

export type OfflineArticleCategory = "生活" | "散文" | "科技";

export type OfflineArticle = {
  id: string;
  title: string;
  category: OfflineArticleCategory;
  text: string;
};

export const OFFLINE_ARTICLES: OfflineArticle[] = [
  {
    id: "life-breakfast",
    title: "巷口早餐店",
    category: "生活",
    text: "清晨七點半，巷口早餐店的鐵板已經熱了起來。老闆娘熟練地翻動蛋餅皮，空氣裡飄著蔥花與醬油膏的香氣。排隊的上班族滑著手機，學生拎著書包等豆漿，大家點餐的節奏又快又默契。接過溫熱的紙袋走進陽光裡，整座城市才算真正醒來。",
  },
  {
    id: "life-market",
    title: "菜市場的人情味",
    category: "生活",
    text: "假日早上走進傳統市場，攤販的招呼聲此起彼落。賣青菜的阿姨總會多塞一把九層塔，提醒今天的天氣適合煮蛤蜊湯。挑水果時不必看標籤，老闆切一小塊請你試吃，甜不甜一口就知道。這些看似微小的互動，讓採買變成每週最踏實的風景。",
  },
  {
    id: "life-mrt",
    title: "下班後的捷運車廂",
    category: "生活",
    text: "傍晚六點多的捷運車廂總是特別安靜。有人閉目養神，有人戴著耳機看窗外飛逝的高樓燈火，也有人低頭回覆最後幾則訊息。每當廣播報出下一站名，門口便湧起一陣輕微的移動。大家雖然互不相識，卻在同一條軌道上各自奔向回家的路。",
  },
  {
    id: "life-rain",
    title: "午後雷陣雨",
    category: "生活",
    text: "夏天的午後，天空往往在十分鐘內就暗了下來。豆大的雨點敲打在騎樓遮雨棚上，路人紛紛收起腳步躲進騎樓，看著街面升起一層薄薄的水氣。等不到半小時，雲層又裂開一道金光，柏油路被洗得發亮，晚風吹來帶著青草味，暑氣也消散大半。",
  },
  {
    id: "essay-desk",
    title: "整理書桌的夜晚",
    category: "散文",
    text: "夜深了，我把桌上散落的筆記本與原子筆一一歸位。抽屜裡翻出幾張去年的車票和便條紙，字跡有些淡了，當時的心情卻還清楚記得。原來整理桌面不只是把東西收好，更像是替忙碌的日子畫下一個逗點，讓心有餘裕迎接明天的新頁。",
  },
  {
    id: "essay-tea",
    title: "一杯熱茶的時間",
    category: "散文",
    text: "熱水沖進瓷杯時，乾燥的茶葉在水中慢慢舒展，清香也隨之散開。平時總覺得時間不夠用，連喝水都趕著解決，難得有這五分鐘什麼都不做，只專心等茶湯轉成琥珀色。原來放慢呼吸並不需要遠行，只要願意給自己留下一杯茶的空檔就夠了。",
  },
  {
    id: "essay-walk",
    title: "沒有目的的散步",
    category: "散文",
    text: "偶爾出門不帶地圖，也不看步數統計，只是順著風向轉進陌生的巷弄。你會發現轉角老宅的紅磚牆爬滿了九重葛，或是雜貨店門口趴著一隻打盹的橘貓。當我們不再急著抵達終點，沿途原本被忽略的小細節，反而一一亮了起來。",
  },
  {
    id: "essay-letter",
    title: "手寫字的溫度",
    category: "散文",
    text: "在螢幕訊息秒回的年代，收到一張親手寫的卡片依然讓人驚喜。筆尖劃過紙面的力道、偶爾塗改的小痕跡，都藏著敲擊鍵盤無法複製的專注。每一筆一劃都在告訴收信的人：我真的為你停下腳步，認真地把想說的話落在了紙上。",
  },
  {
    id: "tech-keyboard",
    title: "盲打的肌肉記憶",
    category: "科技",
    text: "剛學中文輸入法時，眼睛總得不斷在鍵盤與螢幕之間來回確認，打一句話要花上好幾分鐘。只要每天固定練習十五分鐘，把常用字根拆解成直覺反應，手指便會逐漸記住位置。有一天你會發現自己專注在思考文句時，畫面上的字已經行雲流水地冒出來。",
  },
  {
    id: "tech-standup",
    title: "清晨的開發站會",
    category: "科技",
    text: "上午十點的同步會議向來簡短卻關鍵。工程師輪流說明昨天解決了哪個臭蟲、今天準備推進哪項功能，以及是否需要同伴協助排除障礙。把問題攤在陽光下討論，往往十分鐘就能找到更乾淨的解法，也讓整個團隊維持一致的節奏前進。",
  },
  {
    id: "tech-notes",
    title: "寫給未來的筆記",
    category: "科技",
    text: "工作中踩過的坑，當下以為這輩子都不會忘記，過了三個月回頭看卻常一頭霧水。養成隨手寫下排查步驟與關鍵指令的習慣，其實是在替未來的自己省下寶貴的夜晚。一份條理分明的筆記，就像黑暗裡的路標，讓下次出發不再重蹈覆轍。",
  },
  {
    id: "tech-offline",
    title: "離線也能安心練習",
    category: "科技",
    text: "把常用字碼表和短文直接快取在瀏覽器裡，就算搭高鐵經過長隧道、或人在訊號微弱的山區，打開網頁依然能夠流暢練習。好的工具不該總是催促人們連上雲端，而是安靜地在手邊待命，讓你隨時都能專心把眼前的每一個字打好。",
  },
];

/** Pick another offline article different from `currentId` when possible. */
export function pickNextOfflineArticle(
  currentId: string | null,
  rand: () => number = Math.random,
): OfflineArticle {
  if (OFFLINE_ARTICLES.length === 0) {
    throw new Error("OFFLINE_ARTICLES is empty");
  }
  if (OFFLINE_ARTICLES.length === 1) return OFFLINE_ARTICLES[0];
  const candidates = currentId
    ? OFFLINE_ARTICLES.filter((a) => a.id !== currentId)
    : OFFLINE_ARTICLES;
  const pool = candidates.length ? candidates : OFFLINE_ARTICLES;
  const idx = Math.min(pool.length - 1, Math.max(0, Math.floor(rand() * pool.length)));
  return pool[idx];
}

/** Draw an offline article from a shuffle-bag (cycles through all articles before repeating). */
export function drawOfflineArticle(
  bag: DrawBag,
  rand: () => number = Math.random,
): OfflineArticle {
  if (OFFLINE_ARTICLES.length === 0) {
    throw new Error("OFFLINE_ARTICLES is empty");
  }
  const picked = drawFromBag(bag, OFFLINE_ARTICLES, (a) => a.id, { rand });
  return picked ?? OFFLINE_ARTICLES[0];
}

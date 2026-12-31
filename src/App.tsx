import {
  Fragment,
  lazy,
  startTransition,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type JSX,
} from "react";
import { isColorMode, isGlyphFont, isGlyphSize, isThemeId, useGrokTheme, useThemeControl } from "./theme";
import { useIsMobile, useIsTouch } from "./useIsMobile";
import { OnScreenKeyboard } from "./OnScreenKeyboard";
import { BottomSheet, IconGearButton, IconSoundButton, MobileModeStrip, MobileShell, MobileTodayBar, ToggleRow } from "./MobileChrome";
import { BrandMark, DesktopThemeBar, MobileThemeSection, ModeIcon, type NavMode } from "./ThemePicker";
import {
  type BackupFile,
  type DailyRunRecord,
  type DrillMode,
  type HistoryStore,
  type ImportMode,
  type PersonalBests,
  type TimedRecord,
  BESTS_KEY,
  DAILY_GOAL_KEY,
  DAILY_GOAL_OPTIONS,
  DEFAULT_DAILY_GOAL,
  HISTORY_KEY,
  SOUND_KEY,
  applyBackup,
  clipMs,
  emptyBests,
  emptyHistory,
  getOrCreateDeviceId,
  loadBestsFromStorage,
  loadHistoryFromStorage,
  localDate,
  practiceStreakDays,
  recordArticleRun,
  recordArenaProgress,
  recordAttempt,
  recordDailyRun,
  recordRainRun,
  recordTimedRun,
  sanitizeDailyGoal,
  sanitizeStats,
  saveBestsToStorage,
  saveHistoryToStorage,
  todaySummary,
} from "./historyLogic";
import { playBadSound, playFanfareSound, playKeySound, playOkSound, setAudioEnabled, unlockAudio } from "./sound";
import { loadHapticOn, setHapticEnabled } from "./haptics";
import {
  BEST_COMBO_KEY,
  type ComboState,
  applyComboHit,
  createComboState,
  loadBestCombo,
  loadComboFx,
  resetCurrentCombo,
  saveBestCombo,
  saveComboFx,
} from "./comboLogic";
import { playComboBreakSound, playComboHitSound, playFeverTriggerSound } from "./comboAudio";
import { ComboHud } from "./ComboHud";
import {
  SHORT_MEMORY_GROUPS,
  SHORT_TIERS,
  type ShortGradeResult,
  type ShortMemoryGroup,
  type ShortTier,
  filterShortByTierAndGroup,
  filterShortPool,
  fullCodesOf,
  gradeShortAnswer,
  isShortCodeChar,
  shortCodesOf,
  shortHintText,
  shortMemoryRuleHint,
  shortTierTitle,
} from "./shortLogic";
import { getSimplifiedHints } from "./simplifiedLogic";
import { SimpHintBar } from "./SimpHintBar";
import { KeycapBreakdown } from "./KeycapBreakdown";
import {
  DRAW_BAGS_KEY,
  DRAW_ORDER_KEY,
  type DrawBag,
  type DrawOrder,
  createBag,
  drawFromBag,
  loadBagFromStorage,
  saveBagToStorage,
} from "./drawLogic";
import {
  ROOT_FILTER_CATS,
  type RootFilterCat,
  confusableTipForRoot,
  filterRootsByCategory,
  pickReverseChoices,
  rootFilterCatLabel,
} from "./rootFilterLogic";
import { decayMissMap, selectCharPool, selectShortPool } from "./weaknessLogic";
import {
  addWordbookChars,
  loadWordbookFromStorage,
  removeWordbookChar,
  saveWordbookToStorage,
  toggleWordbookChar,
} from "./wordbookLogic";
import {
  type BossBattleResult,
  type ChestTier,
  type EquipSlot,
  type RpgState,
  type TrainingStat,
  applyTypingHit,
  clearSessionDelta,
  createInitialRpgState,
  enhanceEquipped,
  equipItem,
  grantDailyRewardChest,
  loadRpgCapsuleVisible,
  loadRpgState,
  openChest,
  reforgeEquipped,
  salvageBulk,
  salvageItem,
  saveRpgCapsuleVisible,
  saveRpgState,
  simulateBossBattle,
  toggleEquipSkill,
  trainStat,
  upgradeForge,
  upgradeSkill,
} from "./rpgLogic";
import { RpgCapsule } from "./RpgCapsule";
import { playRpgLevelUpSound } from "./rpgAudio";

// 文章練習 is split into its own chunk; its code table (liu-table.json) loads only when the mode opens.
const ArticleMode = lazy(() => import("./ArticleMode"));
// 詞彙連打 shares the same code table; also its own chunk, loaded on first open.
const PhraseMode = lazy(() => import("./PhraseMode"));
// 查碼 shares the same code table; also its own chunk, loaded on first open.
const LookupMode = lazy(() => import("./LookupMode"));
// 紀錄（每日歷程、圖表、匯出匯入）is its own chunk, loaded on first open.
const HistoryMode = lazy(() => import("./HistoryMode"));
// 趣味館（看碼猜字等互動趣味模式統一入口）is its own chunk, loaded on first open.
const FunHub = lazy(() => import("./FunHub"));
// 冒險者遠征（輕量奇幻放置 RPG 面板）is its own chunk, loaded on first open.
const RpgModal = lazy(() => import("./RpgModal"));
// 蝦米無雙 3D（Game-First Three.js 戰鬥實驗舞台）is its own chunk so main stays fast.
const BattleArena3D = lazy(() => import("./BattleArena3D"));

const STORAGE_KEY = "boshiamy-practice-stats-v1";
const AUTO_NEXT_KEY = "boshiamy-auto-next-v2";

function loadAutoNext(fallback: boolean): boolean {
  try {
    const raw = localStorage.getItem(AUTO_NEXT_KEY);
    if (raw === "1") return true;
    if (raw === "0") return false;
  } catch {
    /* ignore quota / private mode */
  }
  return fallback;
}

function loadDailyGoal(): number {
  try {
    const raw = localStorage.getItem(DAILY_GOAL_KEY);
    if (!raw) return DEFAULT_DAILY_GOAL;
    return sanitizeDailyGoal(Number(raw)) ?? DEFAULT_DAILY_GOAL;
  } catch {
    return DEFAULT_DAILY_GOAL;
  }
}

function safeGetItem(k: string): string | null {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
}

function safeSetItem(k: string, v: string): void {
  try {
    localStorage.setItem(k, v);
  } catch {
    /* ignore quota / private mode */
  }
}

function loadDrawOrder(): DrawOrder {
  return safeGetItem(DRAW_ORDER_KEY) === "weighted" ? "weighted" : "random";
}

function loadSoundOn(): boolean {
  try {
    return localStorage.getItem(SOUND_KEY) === "1";
  } catch {
    return false;
  }
}

function isComboMilestone(n: number): boolean {
  return n === 10 || n === 25 || (n >= 50 && n % 50 === 0);
}


type SavedStats = {
  ok: number;
  tried: number;
  streak: number;
  missChars: Record<string, number>;
  missRoots: Record<string, number>;
};

function emptyStats(): SavedStats {
  return { ok: 0, tried: 0, streak: 0, missChars: {}, missRoots: {} };
}

function loadStats(): SavedStats {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return emptyStats();
    return sanitizeStats(JSON.parse(raw) as unknown);
  } catch {
    return emptyStats();
  }
}

type CharItem = {
  c: string;
  r: number;
  /** 教育部字頻總表 BIAU1 出現頻次（樣本總頻次 1,982,882） */
  f: number;
  k: string[];
  a?: string[];
};

type RootItem = {
  key: string;
  glyph: string;
  cat: string;
  memo: string;
};

type Mode = "arena" | "roots" | "chars" | "short" | "phrases" | "timed" | "article" | "fun" | "lookup" | "history";
type RootDir = "forward" | "reverse";
type Diff = 100 | 300 | 600 | 1000;
const DIFFS: { v: Diff; key: string; code: string }[] = [
  { v: 100, key: "Q", code: "KeyQ" },
  { v: 300, key: "W", code: "KeyW" },
  { v: 600, key: "E", code: "KeyE" },
  { v: 1000, key: "T", code: "KeyT" },
];
type TimedPhase = "idle" | "run" | "over";
type Verdict = "idle" | "ok" | "bad";

const CHARS: CharItem[] = [{"c":"的","r":1,"f":32739,"k":["d","pdna"]},{"c":"不","r":2,"f":24362,"k":["ba"]},{"c":"一","r":3,"f":22524,"k":["e"]},{"c":"我","r":4,"f":19414,"k":["ix"]},{"c":"是","r":5,"f":17698,"k":["jn","dez"]},{"c":"人","r":6,"f":17638,"k":["bn"]},{"c":"有","r":7,"f":14346,"k":["x","xue"]},{"c":"了","r":8,"f":12721,"k":["wi"]},{"c":"大","r":9,"f":12416,"k":["dn"]},{"c":"國","r":10,"f":10660,"k":["ohe","oka","oaqe"]},{"c":"來","r":11,"f":10620,"k":["ln"]},{"c":"生","r":12,"f":10256,"k":["se"]},{"c":"在","r":13,"f":9988,"k":["xy","xiy"]},{"c":"子","r":14,"f":9708,"k":["zj"]},{"c":"們","r":15,"f":9454,"k":["qm","pmi","pmy"]},{"c":"中","r":16,"f":8751,"k":["ci"],"a":["cj"]},{"c":"上","r":17,"f":8668,"k":["fe"]},{"c":"他","r":18,"f":8554,"k":["pal"]},{"c":"時","r":19,"f":8311,"k":["h","dya"],"a":["daa"]},{"c":"小","r":20,"f":8061,"k":["sa"]},{"c":"地","r":21,"f":7580,"k":["yal"]},{"c":"出","r":22,"f":7437,"k":["eei","eui","rei"]},{"c":"以","r":23,"f":7423,"k":["u","uba","ubn"]},{"c":"學","r":24,"f":7306,"k":["snz"]},{"c":"可","r":25,"f":7202,"k":["to","too"]},{"c":"自","r":26,"f":7199,"k":["pm","pmo"]},{"c":"這","r":27,"f":7175,"k":["iwn"],"a":["wwn"]},{"c":"會","r":28,"f":7044,"k":["ad","aqd","bta"],"a":["ada"]},{"c":"成","r":29,"f":6996,"k":["ay","aqn","aqpy"]},{"c":"家","r":30,"f":6979,"k":["neq"]},{"c":"到","r":31,"f":6857,"k":["pri"]},{"c":"為","r":32,"f":6838,"k":["bf","bwf","ewf","uwf"],"a":["wa"]},{"c":"天","r":33,"f":6799,"k":["gnn","edn"]},{"c":"心","r":34,"f":6762,"k":["ha"]},{"c":"年","r":35,"f":6350,"k":["vsj"]},{"c":"然","r":36,"f":6264,"k":["jfa","eadf","nbaf","nraf","uadf"]},{"c":"要","r":37,"f":6225,"k":["v","cgx"]},{"c":"得","r":38,"f":6193,"k":["dd","mida"]},{"c":"說","r":39,"f":6151,"k":["ir","ibor"]},{"c":"過","r":40,"f":6028,"k":["qow"],"a":["awn"]},{"c":"個","r":41,"f":5895,"k":["po","vii","pojo"],"a":["bii"]},{"c":"著","r":42,"f":5869,"k":["rd","bhm","rho","bkpm","rypd"]},{"c":"能","r":43,"f":5743,"k":["ul","uuff"]},{"c":"下","r":44,"f":5683,"k":["fa"]},{"c":"動","r":45,"f":5567,"k":["gd","gqd"],"a":["tdx","tdy"]},{"c":"發","r":46,"f":5489,"k":["fx","axu","jkj","jkl","jqru"]},{"c":"臺","r":47,"f":5448,"k":["te","yonp"]},{"c":"麼","r":48,"f":5296,"k":["lw","pua","lttu","lttw"],"a":["lpu"]},{"c":"車","r":49,"f":5268,"k":["cj"]},{"c":"那","r":50,"f":5234,"k":["ebi"]},{"c":"行","r":51,"f":5228,"k":["mv","miri"]},{"c":"經","r":52,"f":5221,"k":["ssi","sui","suy","sesi"]},{"c":"去","r":53,"f":5197,"k":["yua"]},{"c":"好","r":54,"f":5173,"k":["gz","gzj"]},{"c":"開","r":55,"f":5169,"k":["kj","mkj"]},{"c":"現","r":56,"f":5129,"k":["kmr"]},{"c":"就","r":57,"f":5082,"k":["gl","lhsk","losk","lsak"]},{"c":"作","r":58,"f":5026,"k":["pvf"]},{"c":"後","r":59,"f":4942,"k":["i","miwp"],"a":["foo"]},{"c":"多","r":60,"f":4907,"k":["cca"]},{"c":"方","r":61,"f":4896,"k":["fy"]},{"c":"如","r":62,"f":4889,"k":["goo"]},{"c":"事","r":63,"f":4861,"k":["jce","vej","jcie"]},{"c":"公","r":64,"f":4796,"k":["bua"]},{"c":"看","r":65,"f":4757,"k":["hmo"]},{"c":"也","r":66,"f":4747,"k":["al"]},{"c":"長","r":67,"f":4694,"k":["kn","ekn"]},{"c":"面","r":68,"f":4622,"k":["tj","toh"]},{"c":"力","r":69,"f":4618,"k":["dx","dy"]},{"c":"起","r":70,"f":4560,"k":["yl","yzfl","yzol"]},{"c":"裡","r":71,"f":4523,"k":["vq","vqe"]},{"c":"高","r":72,"f":4363,"k":["q","lno","lhno","lono"]},{"c":"用","r":73,"f":4294,"k":["nqj"]},{"c":"業","r":74,"f":4266,"k":["fr","fsn","febl","febt","ferl","fert"],"a":["fee"]},{"c":"你","r":75,"f":4224,"k":["pns"]},{"c":"因","r":76,"f":4133,"k":["od","odn"]},{"c":"而","r":77,"f":4125,"k":["ri","tnr"]},{"c":"分","r":78,"f":4076,"k":["bdp"]},{"c":"市","r":79,"f":4030,"k":["ni","lni","lnj"]},{"c":"於","r":80,"f":4030,"k":["fbb","ubb"],"a":["uj"]},{"c":"道","r":81,"f":4007,"k":["hwn","btmw"]},{"c":"外","r":82,"f":3982,"k":["cpa"]},{"c":"沒","r":83,"f":3971,"k":["wnu","wru"]},{"c":"無","r":84,"f":3968,"k":["vf","ekl","gll","vff"]},{"c":"同","r":85,"f":3967,"k":["neo"]},{"c":"法","r":86,"f":3962,"k":["wu","wyu"]},{"c":"前","r":87,"f":3943,"k":["bi","beur"]},{"c":"水","r":88,"f":3851,"k":["wn"]},{"c":"電","r":89,"f":3830,"k":["iql","uql","uiql"]},{"c":"民","r":90,"f":3825,"k":["oxx"]},{"c":"對","r":91,"f":3775,"k":["a","faa","waa","feba"],"a":["uaa"]},{"c":"兒","r":92,"f":3745,"k":["grl","idr"]},{"c":"日","r":93,"f":3743,"k":["do"]},{"c":"之","r":94,"f":3703,"k":["az","azn"]},{"c":"文","r":95,"f":3701,"k":["wx"]},{"c":"當","r":96,"f":3658,"k":["so","snoq"],"a":["nee","see"]},{"c":"教","r":97,"f":3640,"k":["gp","xxzp","ypzp"]},{"c":"新","r":98,"f":3638,"k":["li","ltk"]},{"c":"意","r":99,"f":3618,"k":["ldh"]},{"c":"情","r":100,"f":3610,"k":["hhu"]},{"c":"所","r":101,"f":3600,"k":["fki"]},{"c":"實","r":102,"f":3588,"k":["nbd","noa","nomb","noxb"],"a":["nfn"]},{"c":"工","r":103,"f":3586,"k":["ie"]},{"c":"全","r":104,"f":3574,"k":["bk","bke"]},{"c":"定","r":105,"f":3573,"k":["nz","nez"]},{"c":"美","r":106,"f":3559,"k":["bkd"]},{"c":"理","r":107,"f":3513,"k":["kq","kqe"]},{"c":"頭","r":108,"f":3499,"k":["bda","bdn","dta","dtmb"]},{"c":"本","r":109,"f":3493,"k":["tej"]},{"c":"明","r":110,"f":3492,"k":["due"]},{"c":"氣","r":111,"f":3492,"k":["km","kmn","kxx"]},{"c":"進","r":112,"f":3423,"k":["jwn","vwn"]},{"c":"樣","r":113,"f":3416,"k":["tu","tbh","tbku","tbkw"]},{"c":"都","r":114,"f":3414,"k":["yb","hbi","ypab","ypdb"]},{"c":"主","r":115,"f":3407,"k":["ake"]},{"c":"間","r":116,"f":3393,"k":["mdo"]},{"c":"老","r":117,"f":3362,"k":["ypf"]},{"c":"想","r":118,"f":3359,"k":["th","tmh"]},{"c":"重","r":119,"f":3342,"k":["gq","gqe"]},{"c":"體","r":120,"f":3333,"k":["qd","qufd","qurd"],"a":["pte"]},{"c":"山","r":121,"f":3245,"k":["ei"]},{"c":"物","r":122,"f":3238,"k":["snm"]},{"c":"知","r":123,"f":3217,"k":["vdo"]},{"c":"手","r":124,"f":3211,"k":["hj"]},{"c":"相","r":125,"f":3199,"k":["tm","tmo"]},{"c":"回","r":126,"f":3161,"k":["oov"],"a":["ooo"]},{"c":"性","r":127,"f":3135,"k":["hse"]},{"c":"果","r":128,"f":3102,"k":["qtn","rqt"]},{"c":"政","r":129,"f":3090,"k":["ezp"]},{"c":"只","r":130,"f":3054,"k":["oba"]},{"c":"此","r":131,"f":3042,"k":["zfl"]},{"c":"代","r":132,"f":3017,"k":["pax"]},{"c":"和","r":133,"f":2988,"k":["hoo"]},{"c":"活","r":134,"f":2986,"k":["wgo"]},{"c":"媽","r":135,"f":2986,"k":["gm","gmf"]},{"c":"親","r":136,"f":2984,"k":["ll","ltmr"],"a":["ltn"]},{"c":"化","r":137,"f":2975,"k":["pfl"]},{"c":"加","r":138,"f":2975,"k":["doo"]},{"c":"影","r":139,"f":2925,"k":["dm","dlom","dlsm"]},{"c":"什","r":140,"f":2903,"k":["pjj"]},{"c":"身","r":141,"f":2902,"k":["sx"]},{"c":"己","r":142,"f":2860,"k":["gg"],"a":["fll"]},{"c":"灣","r":143,"f":2859,"k":["wq","wsk","wisq","wlfq","wsiq"]},{"c":"機","r":144,"f":2851,"k":["g","twb","twwb"],"a":["trl"]},{"c":"部","r":145,"f":2839,"k":["lob"]},{"c":"常","r":146,"f":2818,"k":["sn","snon"]},{"c":"見","r":147,"f":2813,"k":["mrl"]},{"c":"其","r":148,"f":2787,"k":["kba"]},{"c":"正","r":149,"f":2786,"k":["ez","eze"]},{"c":"世","r":150,"f":2785,"k":["sl","jre"]},{"c":"北","r":151,"f":2775,"k":["ffl"]},{"c":"女","r":152,"f":2763,"k":["gx"]},{"c":"花","r":153,"f":2763,"k":["rpf"]},{"c":"合","r":154,"f":2754,"k":["aoo"]},{"c":"場","r":155,"f":2754,"k":["yep","ydem","ydvm"]},{"c":"海","r":156,"f":2743,"k":["wm","wvom"]},{"c":"者","r":157,"f":2722,"k":["ypd","ypad"],"a":["ho"]},{"c":"表","r":158,"f":2668,"k":["vk","hkn"]},{"c":"問","r":159,"f":2659,"k":["moo"]},{"c":"立","r":160,"f":2626,"k":["le"]},{"c":"西","r":161,"f":2620,"k":["co"]},{"c":"還","r":162,"f":2583,"k":["own","feow"],"a":["bwn"]},{"c":"最","r":163,"f":2560,"k":["dru","deru"]},{"c":"感","r":164,"f":2509,"k":["ah","kha","aqph","aqvh"]},{"c":"告","r":165,"f":2506,"k":["soo"]},{"c":"度","r":166,"f":2494,"k":["lru"]},{"c":"光","r":167,"f":2490,"k":["ser"]},{"c":"點","r":168,"f":2489,"k":["ao","zod","zof","qfzo","qzof"]},{"c":"色","r":169,"f":2465,"k":["dcl","ncl"]},{"c":"種","r":170,"f":2457,"k":["hgq"],"a":["hci","hcj"]},{"c":"少","r":171,"f":2455,"k":["sp"]},{"c":"風","r":172,"f":2443,"k":["rca"],"a":["rxx"]},{"c":"資","r":173,"f":2411,"k":["bb","bimb","rimb"]},{"c":"她","r":174,"f":2408,"k":["gal"]},{"c":"期","r":175,"f":2374,"k":["kbu"]},{"c":"利","r":176,"f":2372,"k":["hri"]},{"c":"保","r":177,"f":2367,"k":["pot"]},{"c":"友","r":178,"f":2366,"k":["xux"]},{"c":"樂","r":179,"f":2360,"k":["rn","fsa","pdwt","wpdt"]},{"c":"關","r":180,"f":2352,"k":["mf","mgn","mbed","mbgn","mwwf"],"a":["bed","bgn"]},{"c":"品","r":181,"f":2339,"k":["ov","ooo"]},{"c":"書","r":182,"f":2336,"k":["asj","edo"]},{"c":"金","r":183,"f":2318,"k":["ae"]},{"c":"師","r":184,"f":2312,"k":["ren","yen","yni","ytn","pben","pbtn"],"a":["rtn"]},{"c":"產","r":185,"f":2306,"k":["lpp","lps","wls"]},{"c":"但","r":186,"f":2283,"k":["pde"]},{"c":"觀","r":187,"f":2250,"k":["rmr","umr","vmr","roor"]},{"c":"平","r":188,"f":2248,"k":["pj"]},{"c":"太","r":189,"f":2240,"k":["daa"]},{"c":"名","r":190,"f":2219,"k":["coo"]},{"c":"空","r":191,"f":2216,"k":["nbi","nri"]},{"c":"變","r":192,"f":2210,"k":["lfp","lfu","issp","sisp"]},{"c":"安","r":193,"f":2204,"k":["ng","ngx"]},{"c":"聲","r":194,"f":2199,"k":["yc","ycp","yrj","ycrr"]},{"c":"路","r":195,"f":2195,"k":["lo","ozpo"]},{"c":"從","r":196,"f":2193,"k":["mz","bbn","mibz"]},{"c":"爸","r":197,"f":2184,"k":["bxc","bxcl"]},{"c":"口","r":198,"f":2168,"k":["oo"]},{"c":"很","r":199,"f":2155,"k":["hn","midk"]},{"c":"真","r":200,"f":2139,"k":["jba","fmlb","jmeb","jmlb"]},{"c":"許","r":201,"f":2134,"k":["iwj"]},{"c":"些","r":202,"f":2127,"k":["zfr"]},{"c":"又","r":203,"f":2119,"k":["ux"]},{"c":"母","r":204,"f":2119,"k":["oma"]},{"c":"門","r":205,"f":2119,"k":["mi","my"]},{"c":"孩","r":206,"f":2110,"k":["zlh"]},{"c":"展","r":207,"f":2109,"k":["crk"]},{"c":"像","r":208,"f":2104,"k":["pnn","pncq"]},{"c":"目","r":209,"f":2100,"k":["mo"]},{"c":"信","r":210,"f":2099,"k":["pio"]},{"c":"今","r":211,"f":2092,"k":["ayy"]},{"c":"應","r":212,"f":2089,"k":["ia","lse","lpvh"],"a":["lha"]},{"c":"特","r":213,"f":2088,"k":["sya"]},{"c":"十","r":214,"f":2086,"k":["j"]},{"c":"東","r":215,"f":2073,"k":["csa","csn","jqs"]},{"c":"入","r":216,"f":2064,"k":["bp"]},{"c":"話","r":217,"f":2061,"k":["igo"]},{"c":"原","r":218,"f":2055,"k":["ya","lpds"]},{"c":"內","r":219,"f":2053,"k":["nbn","nbp"]},{"c":"把","r":220,"f":2053,"k":["jcl"]},{"c":"病","r":221,"f":2042,"k":["lb","lbeb","lbtb"],"a":["lbe"]},{"c":"白","r":222,"f":2037,"k":["pdo"]},{"c":"星","r":223,"f":2034,"k":["dse"]},{"c":"員","r":224,"f":2024,"k":["omb"]},{"c":"提","r":225,"f":2023,"k":["jjn","jdez"]},{"c":"總","r":226,"f":2020,"k":["sh","boh","spa","sboh","sbuh","spoh"]},{"c":"愛","r":227,"f":2019,"k":["hx","enhp","enxu"]},{"c":"畫","r":228,"f":2018,"k":["eqe","tqu"],"a":["equ"]},{"c":"走","r":229,"f":1997,"k":["yzn"]},{"c":"片","r":230,"f":1987,"k":["py"],"a":["pi"]},{"c":"眼","r":231,"f":1972,"k":["mdk"]},{"c":"比","r":232,"f":1965,"k":["bl"]},{"c":"統","r":233,"f":1961,"k":["stl","str"]},{"c":"由","r":234,"f":1959,"k":["iqo"]},{"c":"界","r":235,"f":1957,"k":["qr","qbr"]},{"c":"受","r":236,"f":1956,"k":["enu"]},{"c":"使","r":237,"f":1944,"k":["pc","pjc","pvx","pjcx"]},{"c":"朋","r":238,"f":1939,"k":["uue"]},{"c":"通","r":239,"f":1933,"k":["t","tnqw"],"a":["twn"]},{"c":"球","r":240,"f":1928,"k":["kna","kajw"]},{"c":"別","r":241,"f":1921,"k":["odr","onr"]},{"c":"已","r":242,"f":1909,"k":["fll"]},{"c":"覺","r":243,"f":1897,"k":["sr","snmr"]},{"c":"廣","r":244,"f":1892,"k":["lka","lua","lreb"],"a":["lp"]},{"c":"計","r":245,"f":1891,"k":["ijj"]},{"c":"結","r":246,"f":1887,"k":["syo"]},{"c":"接","r":247,"f":1884,"k":["jlg"]},{"c":"選","r":248,"f":1880,"k":["ow","srw","flfw","olow"]},{"c":"打","r":249,"f":1872,"k":["jti"]},{"c":"先","r":250,"f":1855,"k":["srl"]},{"c":"才","r":251,"f":1853,"k":["up"]},{"c":"認","r":252,"f":1848,"k":["ibn","idah"]},{"c":"候","r":253,"f":1843,"k":["pd","pifd"]},{"c":"望","r":254,"f":1830,"k":["fek","fuk"]},{"c":"神","r":255,"f":1816,"k":["rsi","rsii"]},{"c":"何","r":256,"f":1814,"k":["pto"]},{"c":"處","r":257,"f":1812,"k":["zv","zpr"],"a":["ppa","prz"]},{"c":"放","r":258,"f":1806,"k":["fpx"]},{"c":"做","r":259,"f":1800,"k":["pjx","pjop"]},{"c":"題","r":260,"f":1800,"k":["dt","jta","dezb","dezt","jtmb"]},{"c":"向","r":261,"f":1793,"k":["pno"]},{"c":"位","r":262,"f":1788,"k":["ple"]},{"c":"收","r":263,"f":1785,"k":["gpx"]},{"c":"運","r":264,"f":1783,"k":["ncw","twn"]},{"c":"三","r":265,"f":1771,"k":["s"]},{"c":"建","r":266,"f":1771,"k":["ewn"]},{"c":"數","r":267,"f":1771,"k":["mgp"]},{"c":"解","r":268,"f":1762,"k":["nbh","nds"]},{"c":"流","r":269,"f":1751,"k":["wl","wts"]},{"c":"形","r":270,"f":1749,"k":["kmp"]},{"c":"量","r":271,"f":1723,"k":["deq"]},{"c":"再","r":272,"f":1705,"k":["ey","eny","tny"]},{"c":"兩","r":273,"f":1699,"k":["eb","eba","ebn","ebp","enbb","tnbb"]},{"c":"清","r":274,"f":1699,"k":["whu"]},{"c":"馬","r":275,"f":1698,"k":["mfa"]},{"c":"童","r":276,"f":1692,"k":["lqe"]},{"c":"式","r":277,"f":1683,"k":["axi"]},{"c":"直","r":278,"f":1670,"k":["je","jme","jml"]},{"c":"傳","r":279,"f":1670,"k":["pqa","pxa","pcua","pjqa"]},{"c":"難","r":280,"f":1661,"k":["rcv","uve"]},{"c":"管","r":281,"f":1654,"k":["znb"],"a":["enb"]},{"c":"院","r":282,"f":1653,"k":["br","bnrr"]},{"c":"快","r":283,"f":1650,"k":["hjn"]},{"c":"造","r":284,"f":1648,"k":["sow"]},{"c":"記","r":285,"f":1638,"k":["ifl"]},{"c":"必","r":286,"f":1633,"k":["hp","hpx"]},{"c":"視","r":287,"f":1624,"k":["rr","rsmr"]},{"c":"設","r":288,"f":1603,"k":["iru"]},{"c":"次","r":289,"f":1597,"k":["bin"],"a":["rin"]},{"c":"引","r":290,"f":1588,"k":["qii"]},{"c":"音","r":291,"f":1584,"k":["ldo"]},{"c":"報","r":292,"f":1577,"k":["yu","jpu","ypu","ybgu"]},{"c":"滿","r":293,"f":1576,"k":["m","wrnb"]},{"c":"術","r":294,"f":1568,"k":["at","atl","miai","miat"],"a":["atn"]},{"c":"命","r":295,"f":1553,"k":["aop"]},{"c":"社","r":296,"f":1550,"k":["rsy"]},{"c":"月","r":297,"f":1549,"k":["ue"]},{"c":"演","r":298,"f":1548,"k":["wna","wneb"]},{"c":"交","r":299,"f":1547,"k":["lxx"]},{"c":"司","r":300,"f":1544,"k":["eo","yeo"]},{"c":"住","r":301,"f":1544,"k":["pak"]},{"c":"育","r":302,"f":1544,"k":["tue"]},{"c":"聽","r":303,"f":1537,"k":["rh","rkj","rjfh","rkjh"],"a":["oki"]},{"c":"商","r":304,"f":1531,"k":["xo","lnbo","lnro"]},{"c":"反","r":305,"f":1523,"k":["lux"]},{"c":"幾","r":306,"f":1523,"k":["gb","wba","wwab"]},{"c":"邊","r":307,"f":1508,"k":["mw","daw","pmnw"],"a":["dwn"]},{"c":"父","r":308,"f":1496,"k":["bxx"]},{"c":"至","r":309,"f":1495,"k":["pe"]},{"c":"舉","r":310,"f":1494,"k":["eq","ehj","eqj","sebq"]},{"c":"醫","r":311,"f":1494,"k":["fvd","fvde"]},{"c":"系","r":312,"f":1492,"k":["esa","psa"]},{"c":"治","r":313,"f":1483,"k":["wuo"]},{"c":"給","r":314,"f":1483,"k":["sao"]},{"c":"任","r":315,"f":1473,"k":["pke"]},{"c":"轉","r":316,"f":1469,"k":["cqa","cxa","ccua","cjqa"]},{"c":"導","r":317,"f":1468,"k":["dh","hwa","btma"],"a":["ola"]},{"c":"辦","r":318,"f":1467,"k":["dba","ldl"]},{"c":"喜","r":319,"f":1463,"k":["ydo","yoro"],"a":["yobo"]},{"c":"園","r":320,"f":1460,"k":["ok","orr","oyok"]},{"c":"土","r":321,"f":1458,"k":["yv","yev"],"a":["ye"]},{"c":"遠","r":322,"f":1452,"k":["yw","rrw","yokw"]},{"c":"價","r":323,"f":1452,"k":["pbr","pco","pcmb"]},{"c":"科","r":324,"f":1443,"k":["hdj"]},{"c":"怎","r":325,"f":1441,"k":["vh","vfh"]},{"c":"四","r":326,"f":1439,"k":["f"]},{"c":"非","r":327,"f":1436,"k":["rs","rss"]},{"c":"區","r":328,"f":1435,"k":["fv","fxx","fooo"]},{"c":"歡","r":329,"f":1434,"k":["rin","uin","vin","rooi"]},{"c":"完","r":330,"f":1430,"k":["nrr"]},{"c":"往","r":331,"f":1427,"k":["mk","miak"]},{"c":"二","r":332,"f":1425,"k":["r"]},{"c":"南","r":333,"f":1415,"k":["n","jnbg"]},{"c":"容","r":334,"f":1415,"k":["nwo","nbbo"]},{"c":"服","r":335,"f":1413,"k":["uu","upu"]},{"c":"近","r":336,"f":1409,"k":["kwn"]},{"c":"調","r":337,"f":1407,"k":["ino","inyo"]},{"c":"字","r":338,"f":1399,"k":["nzj"]},{"c":"指","r":339,"f":1398,"k":["jfd"]},{"c":"象","r":340,"f":1390,"k":["nn","ncq"]},{"c":"校","r":341,"f":1386,"k":["tlx"]},{"c":"林","r":342,"f":1385,"k":["ttn"]},{"c":"未","r":343,"f":1383,"k":["qbn","ysn"]},{"c":"程","r":344,"f":1382,"k":["hc","hok"]},{"c":"改","r":345,"f":1381,"k":["flp"]},{"c":"求","r":346,"f":1381,"k":["na","ajw"]},{"c":"始","r":347,"f":1380,"k":["guo"]},{"c":"帶","r":348,"f":1380,"k":["fnn"],"a":["snn"]},{"c":"失","r":349,"f":1376,"k":["snn"]},{"c":"制","r":350,"f":1370,"k":["snr"]},{"c":"精","r":351,"f":1370,"k":["mhu"]},{"c":"務","r":352,"f":1368,"k":["mpd","pdx","pdy"]},{"c":"更","r":353,"f":1366,"k":["tx","tqx"]},{"c":"每","r":354,"f":1352,"k":["vm","vom"]},{"c":"紅","r":355,"f":1351,"k":["sie"]},{"c":"陸","r":356,"f":1351,"k":["bqu","bye","byby","byry"]},{"c":"笑","r":357,"f":1343,"k":["zed","zgn"],"a":["zpd"]},{"c":"輕","r":358,"f":1333,"k":["csi","cui","cuy","cesi"]},{"c":"吃","r":359,"f":1329,"k":["ovz"]},{"c":"節","r":360,"f":1324,"k":["rpi","zap","zgi","zpi","zadp","zdup"]},{"c":"強","r":361,"f":1323,"k":["qoc","quc"]},{"c":"單","r":362,"f":1318,"k":["oj","bqj","ooqj"]},{"c":"石","r":363,"f":1312,"k":["loo"]},{"c":"古","r":364,"f":1306,"k":["joo"]},{"c":"深","r":365,"f":1304,"k":["wnn","wnbt","wnrt"]},{"c":"房","r":366,"f":1300,"k":["ffy"]},{"c":"整","r":367,"f":1299,"k":["z","jcsz","vspz"]},{"c":"專","r":368,"f":1289,"k":["xa","cua","qaa","jqua"]},{"c":"論","r":369,"f":1288,"k":["iam","ibf"]},{"c":"等","r":370,"f":1287,"k":["zya"]},{"c":"投","r":371,"f":1286,"k":["jru"]},{"c":"考","r":372,"f":1284,"k":["rk","ypk"]},{"c":"斯","r":373,"f":1281,"k":["kbk"]},{"c":"陽","r":374,"f":1277,"k":["bm","bep","bdem","bdvm"],"a":["bdo"]},{"c":"功","r":375,"f":1272,"k":["idx","idy"]},{"c":"遊","r":376,"f":1272,"k":["fwn","fvzw"]},{"c":"推","r":377,"f":1271,"k":["jve"]},{"c":"語","r":378,"f":1271,"k":["iwo"]},{"c":"念","r":379,"f":1269,"k":["ayh"]},{"c":"英","r":380,"f":1263,"k":["rcn"]},{"c":"研","r":381,"f":1258,"k":["lok"]},{"c":"樹","r":382,"f":1258,"k":["tua","tyda","tyoa"]},{"c":"張","r":383,"f":1255,"k":["qek"]},{"c":"創","r":384,"f":1251,"k":["ar","bpr","ador"]},{"c":"環","r":385,"f":1251,"k":["kk","kon","kfek"],"a":["kba"]},{"c":"型","r":386,"f":1250,"k":["kry"]},{"c":"便","r":387,"f":1244,"k":["ptx","ptqx"]},{"c":"興","r":388,"f":1243,"k":["seb","pobb"]},{"c":"速","r":389,"f":1242,"k":["vw","vsw","jcsw"]},{"c":"義","r":390,"f":1238,"k":["bx","bki"],"a":["axx"]},{"c":"落","r":391,"f":1236,"k":["ro","rwpo"]},{"c":"達","r":392,"f":1235,"k":["ywn","ybgw","ybhw"],"a":["dwn"]},{"c":"戰","r":393,"f":1234,"k":["oq","oaq","bqjq","ooqq","zoaq"]},{"c":"質","r":394,"f":1231,"k":["kb","kmb","xmb","kkmb"]},{"c":"示","r":395,"f":1230,"k":["rsa"]},{"c":"思","r":396,"f":1230,"k":["qha"]},{"c":"濟","r":397,"f":1222,"k":["wwh","wwr"]},{"c":"營","r":398,"f":1218,"k":["ff","fov","ffno","rnoo","snoo"]},{"c":"讀","r":399,"f":1214,"k":["ib","ijm","iym","ijyb","ijyd","ixbd","iyfb","iynr"]},{"c":"縣","r":400,"f":1212,"k":["ms","mes","mls","msa","mua","mbes","mbps","mess","mlss","msps"],"a":["mba"]},{"c":"費","r":401,"f":1211,"k":["vmb"]},{"c":"客","r":402,"f":1202,"k":["npo"]},{"c":"賽","r":403,"f":1200,"k":["nb","njmb"]},{"c":"持","r":404,"f":1197,"k":["jya"]},{"c":"華","r":405,"f":1192,"k":["aj","pfj","rrq","rjjq"],"a":["rrj"]},{"c":"火","r":406,"f":1191,"k":["fn"]},{"c":"青","r":407,"f":1186,"k":["hue"]},{"c":"線","r":408,"f":1183,"k":["sv","saf","skx","swv","saqq","spdw"]},{"c":"格","r":409,"f":1174,"k":["tpo"]},{"c":"河","r":410,"f":1167,"k":["wto"]},{"c":"熱","r":411,"f":1167,"k":["yf","jzf","yzf","ybyf","yryf"]},{"c":"識","r":412,"f":1167,"k":["iob","ilad"]},{"c":"共","r":413,"f":1166,"k":["rb","rba"]},{"c":"故","r":414,"f":1164,"k":["jx","jop"]},{"c":"離","r":415,"f":1164,"k":["lve","lxuv","wunv"],"a":["la"]},{"c":"決","r":416,"f":1163,"k":["wjn"],"a":["bjn"]},{"c":"王","r":417,"f":1161,"k":["ke"]},{"c":"呢","r":418,"f":1151,"k":["ocf"]},{"c":"腦","r":419,"f":1150,"k":["uso","usx","uwu","ulxu","uspo","uspx","uswu","usxu"]},{"c":"連","r":420,"f":1148,"k":["cwn"]},{"c":"團","r":421,"f":1148,"k":["oup","oxa","ocua","ojqa"],"a":["oaa"]},{"c":"步","r":422,"f":1145,"k":["zsp"]},{"c":"卻","r":423,"f":1145,"k":["wpi","yup","bbop"]},{"c":"取","r":424,"f":1144,"k":["rux"]},{"c":"布","r":425,"f":1135,"k":["xni","xnj"]},{"c":"消","r":426,"f":1129,"k":["wsu"]},{"c":"男","r":427,"f":1124,"k":["qdx","qdy"]},{"c":"黃","r":428,"f":1123,"k":["ka","reqb","riqb","rtqb"],"a":["rqb"]},{"c":"言","r":429,"f":1120,"k":["io"]},{"c":"類","r":430,"f":1119,"k":["mb","mad","mdn","madb","madt"]},{"c":"死","r":431,"f":1117,"k":["dfl","ecf"]},{"c":"包","r":432,"f":1115,"k":["nl","nol"]},{"c":"亞","r":433,"f":1104,"k":["oe","efe"]},{"c":"際","r":434,"f":1101,"k":["bja","brs","bjrs"]},{"c":"士","r":435,"f":1100,"k":["ye"]},{"c":"眾","r":436,"f":1100,"k":["bbb","fmk","fqn","pfq","fnbb","fpbb","pfmk","pfpb"]},{"c":"黨","r":437,"f":1097,"k":["sf","snof"]},{"c":"照","r":438,"f":1096,"k":["df","ddof"]},{"c":"且","r":439,"f":1095,"k":["me"]},{"c":"早","r":440,"f":1092,"k":["djj"]},{"c":"飛","r":441,"f":1091,"k":["fj","zba"],"a":["lba"]},{"c":"及","r":442,"f":1089,"k":["pux","rnn","rnx"]},{"c":"參","r":443,"f":1088,"k":["um","udm","ump","uuum"],"a":["uds"]},{"c":"究","r":444,"f":1086,"k":["nk","nbk","nrk"]},{"c":"寫","r":445,"f":1084,"k":["nf","nke","ngnf"]},{"c":"易","r":446,"f":1083,"k":["ep","dnm"]},{"c":"備","r":447,"f":1080,"k":["p","ppq","prlq","prpq"],"a":["pqo"]},{"c":"基","r":448,"f":1078,"k":["ky","kby"]},{"c":"景","r":449,"f":1076,"k":["ds","dls","dlos"]},{"c":"算","r":450,"f":1075,"k":["zmr"]},{"c":"半","r":451,"f":1069,"k":["bj"]},{"c":"各","r":452,"f":1068,"k":["poo"]},{"c":"角","r":453,"f":1068,"k":["ne"]},{"c":"件","r":454,"f":1066,"k":["psj"]},{"c":"府","r":455,"f":1066,"k":["lpa"]},{"c":"雖","r":456,"f":1061,"k":["oca","ocv","uca","ucv"]},{"c":"夫","r":457,"f":1056,"k":["qnn"]},{"c":"響","r":458,"f":1056,"k":["wd","xld","opno","wabd","wadd"]},{"c":"爭","r":459,"f":1053,"k":["eej","nej"]},{"c":"細","r":460,"f":1053,"k":["sqo"]},{"c":"或","r":461,"f":1052,"k":["he","aqoe"]},{"c":"軍","r":462,"f":1052,"k":["ncj"]},{"c":"叫","r":463,"f":1051,"k":["ogi"]},{"c":"足","r":464,"f":1046,"k":["ozn"]},{"c":"議","r":465,"f":1045,"k":["iax","ibx","ibki"]},{"c":"苦","r":466,"f":1043,"k":["rjo"]},{"c":"食","r":467,"f":1040,"k":["xn"]},{"c":"第","r":468,"f":1039,"k":["zp","zqp","ztp","zqip"]},{"c":"香","r":469,"f":1034,"k":["hdo"]},{"c":"德","r":470,"f":1033,"k":["mh","mij","mijh"]},{"c":"技","r":471,"f":1026,"k":["jju"]},{"c":"元","r":472,"f":1024,"k":["rrl"]},{"c":"史","r":473,"f":1024,"k":["cx"]},{"c":"城","r":474,"f":1024,"k":["yay","yaqn","yaqy"]},{"c":"紀","r":475,"f":1022,"k":["sfl"]},{"c":"它","r":476,"f":1020,"k":["nfl"]},{"c":"條","r":477,"f":1019,"k":["pn","pipt"],"a":["ptn"]},{"c":"境","r":478,"f":1018,"k":["yr","yldr"]},{"c":"排","r":479,"f":1017,"k":["js","jrss"]},{"c":"與","r":480,"f":1017,"k":["ea"]},{"c":"藝","r":481,"f":1016,"k":["rt","rzl","rzz","rjzt","rybt","rykt","ryrt","ryzt"]},{"c":"標","r":482,"f":1015,"k":["ts","trs","tcrs"]},{"c":"該","r":483,"f":1014,"k":["il","ilh"]},{"c":"斷","r":484,"f":1013,"k":["fk","lmk","mlk","fwwk","lwwk","wwek","wwfk"]},{"c":"集","r":485,"f":1010,"k":["vt","vtn"]},{"c":"器","r":486,"f":1005,"k":["om","ooao"]},{"c":"養","r":487,"f":1003,"k":["kx","bkx","bhna","bhnk","bhnr","bkbr"]},{"c":"企","r":488,"f":996,"k":["bze"]},{"c":"態","r":489,"f":992,"k":["uh","uha","uufh"],"a":["dah"]},{"c":"切","r":490,"f":989,"k":["cdp"]},{"c":"助","r":491,"f":976,"k":["mdx","mdy"]},{"c":"夜","r":492,"f":973,"k":["lx","lpu","lpde"]},{"c":"準","r":493,"f":973,"k":["wvj"],"a":["bve"]},{"c":"雨","r":494,"f":968,"k":["ua"]},{"c":"根","r":495,"f":968,"k":["tdk"]},{"c":"聯","r":496,"f":968,"k":["rf","rgn","rbed","rbgn","rwwf"]},{"c":"終","r":497,"f":967,"k":["spb"]},{"c":"除","r":498,"f":963,"k":["bbh"],"a":["bat"]},{"c":"權","r":499,"f":963,"k":["tre","tux","trov"],"a":["tve"]},{"c":"乎","r":500,"f":958,"k":["hjv"],"a":["hj"]},{"c":"領","r":501,"f":957,"k":["apt","att","aptb","attb"]},{"c":"錢","r":502,"f":953,"k":["aq","aaf","akx","aaqq"]},{"c":"案","r":503,"f":951,"k":["ngt"]},{"c":"驗","r":504,"f":951,"k":["mfo","mfab","mfac","mfae","mfar"],"a":["mfa"]},{"c":"勢","r":505,"f":949,"k":["yd","jzd","yzd","ybyd","ykad","yryd"]},{"c":"奇","r":506,"f":948,"k":["dto"],"a":["vo"]},{"c":"黑","r":507,"f":948,"k":["qfa"]},{"c":"並","r":508,"f":947,"k":["be","boe","befe"],"a":["bkj"]},{"c":"百","r":509,"f":945,"k":["tdo"]},{"c":"規","r":510,"f":945,"k":["ql","qamr","qnmr"]},{"c":"顯","r":511,"f":944,"k":["db","dfe","dfeb","dfet","dwwb","dwwt"]},{"c":"具","r":512,"f":939,"k":["meb"]},{"c":"萬","r":513,"f":934,"k":["ru","rqnu"],"a":["vy"]},{"c":"存","r":514,"f":932,"k":["xz","xiz"]},{"c":"底","r":515,"f":932,"k":["lxe"]},{"c":"將","r":516,"f":932,"k":["gea","gua"],"a":["gca"]},{"c":"圖","r":517,"f":931,"k":["ot","obx","opb","oojo","oolo"]},{"c":"晚","r":518,"f":925,"k":["dr","del","ddcr","dncr"]},{"c":"歷","r":519,"f":925,"k":["ldx","ldy","lhhz"]},{"c":"詩","r":520,"f":924,"k":["iya"]},{"c":"低","r":521,"f":921,"k":["pxe"]},{"c":"拉","r":522,"f":916,"k":["jle"]},{"c":"座","r":523,"f":916,"k":["lyv","lbby"]},{"c":"春","r":524,"f":913,"k":["fnd"]},{"c":"約","r":525,"f":913,"k":["sna"]},{"c":"希","r":526,"f":905,"k":["xxn"]},{"c":"假","r":527,"f":903,"k":["pox","pofu"]},{"c":"預","r":528,"f":903,"k":["ub","utmb"],"a":["uta"]},{"c":"官","r":529,"f":900,"k":["nbo"]},{"c":"似","r":530,"f":899,"k":["pub"],"a":["pua"]},{"c":"獨","r":531,"f":899,"k":["qc","qca","qfnc"]},{"c":"增","r":532,"f":897,"k":["ybo","ybqd"]},{"c":"即","r":533,"f":896,"k":["gi","dup"]},{"c":"坐","r":534,"f":894,"k":["bby"]},{"c":"木","r":535,"f":887,"k":["tn"]},{"c":"鄉","r":536,"f":884,"k":["xi","wab","wadb"]},{"c":"首","r":537,"f":883,"k":["ho","btm"]},{"c":"找","r":538,"f":881,"k":["jaq"]},{"c":"刻","r":539,"f":881,"k":["lhr"]},{"c":"爾","r":540,"f":880,"k":["rx","nsa"]},{"c":"需","r":541,"f":879,"k":["uri","utnr"]},{"c":"草","r":542,"f":878,"k":["rdj"]},{"c":"久","r":543,"f":877,"k":["nv","nnn"]},{"c":"五","r":544,"f":875,"k":["w"]},{"c":"戲","r":545,"f":873,"k":["zq","uaq","zdaq","zfeq"]},{"c":"室","r":546,"f":872,"k":["npe"]},{"c":"局","r":547,"f":869,"k":["cyo"],"a":["ono"]},{"c":"絕","r":548,"f":866,"k":["sdc","snc","sdcl","sncl"]},{"c":"確","r":549,"f":864,"k":["lv","lonv"],"a":["lon"]},{"c":"續","r":550,"f":859,"k":["sb","sjm","sym","sjyd","sxbd","syfb","synr"]},{"c":"率","r":551,"f":855,"k":["ljj","lbwj","lwbj"]},{"c":"效","r":552,"f":853,"k":["lxd","lxp"]},{"c":"油","r":553,"f":852,"k":["wiq"]},{"c":"留","r":554,"f":852,"k":["ddq"],"a":["oqo"]},{"c":"克","r":555,"f":850,"k":["jor"]},{"c":"例","r":556,"f":848,"k":["pdr"]},{"c":"溫","r":557,"f":847,"k":["wdf","wobf"]},{"c":"衣","r":558,"f":846,"k":["lkn"]},{"c":"里","r":559,"f":842,"k":["qe"]},{"c":"班","r":560,"f":841,"k":["krk","kxk","kyk"]},{"c":"洲","r":561,"f":839,"k":["wy","wyyy"]},{"c":"證","r":562,"f":837,"k":["ijd"]},{"c":"嚴","r":563,"f":835,"k":["ox","opp","oolp"],"a":["efl"]},{"c":"組","r":564,"f":834,"k":["sme"]},{"c":"況","r":565,"f":832,"k":["wor"]},{"c":"裝","r":566,"f":831,"k":["gk","gylk"]},{"c":"值","r":567,"f":830,"k":["pje","pjl","pjme","pjml"]},{"c":"極","r":568,"f":830,"k":["tk","tpu","trn","tkoe","twoe"]},{"c":"亮","r":569,"f":829,"k":["lnr","lrv","lhnr","lonr"]},{"c":"味","r":570,"f":825,"k":["oqb","oys"]},{"c":"令","r":571,"f":824,"k":["api","ata"]},{"c":"須","r":572,"f":824,"k":["mta","mtmb"]},{"c":"廠","r":573,"f":824,"k":["lp","lsnp"]},{"c":"弟","r":574,"f":820,"k":["tp","bqp","bqip"]},{"c":"港","r":575,"f":820,"k":["whl","wrbl","wrbp"]},{"c":"護","r":576,"f":816,"k":["iu","irvu","rivu"],"a":["jfp"]},{"c":"願","r":577,"f":814,"k":["yt","yta","lpdb","lpdt","ytmb"]},{"c":"哥","r":578,"f":812,"k":["tt","toto"]},{"c":"腳","r":579,"f":809,"k":["uz","upv","uwp","ubbp","uyup"],"a":["up"]},{"c":"料","r":580,"f":808,"k":["mdj"]},{"c":"則","r":581,"f":805,"k":["mbr"]},{"c":"銀","r":582,"f":805,"k":["adk"]},{"c":"查","r":583,"f":804,"k":["tde","tme"]},{"c":"習","r":584,"f":799,"k":["ed","eepd"],"a":["ee"]},{"c":"製","r":585,"f":799,"k":["sk","snrk"]},{"c":"雄","r":586,"f":797,"k":["xuv"]},{"c":"健","r":587,"f":796,"k":["pew"]},{"c":"訴","r":588,"f":795,"k":["ika"]},{"c":"注","r":589,"f":792,"k":["wak"]},{"c":"痛","r":590,"f":792,"k":["lq","lbt","lbtq"]},{"c":"血","r":591,"f":791,"k":["pfe"]},{"c":"狀","r":592,"f":791,"k":["gad"]},{"c":"登","r":593,"f":791,"k":["jde"]},{"c":"越","r":594,"f":787,"k":["uv","yzaf","yzai","yzap"]},{"c":"族","r":595,"f":783,"k":["av","fvvd"]},{"c":"龍","r":596,"f":783,"k":["akp","lul"],"a":["al"]},{"c":"省","r":597,"f":779,"k":["sm","smo"]},{"c":"級","r":598,"f":779,"k":["spu","srn"]},{"c":"葉","r":599,"f":778,"k":["rst"],"a":["ojj"]},{"c":"跟","r":600,"f":778,"k":["qz","ozdk"]},{"c":"劇","r":601,"f":778,"k":["zr","zri","cjor","zeqr"]},{"c":"蘭","r":602,"f":778,"k":["bse","rmn","rmcs","rmjs"]},{"c":"異","r":603,"f":776,"k":["qrb"],"a":["olr"]},{"c":"趣","r":604,"f":774,"k":["ku","yzru"]},{"c":"魚","r":605,"f":772,"k":["ufa"]},{"c":"職","r":606,"f":772,"k":["rob","rlad"]},{"c":"請","r":607,"f":771,"k":["ihu"]},{"c":"居","r":608,"f":767,"k":["cjo"]},{"c":"源","r":609,"f":767,"k":["wya","wlps"]},{"c":"隨","r":610,"f":766,"k":["xw","bxn","bxiw","bxuw"]},{"c":"優","r":611,"f":766,"k":["pyx","ptdp","ptmp"],"a":["pak"]},{"c":"李","r":612,"f":765,"k":["tzj"]},{"c":"配","r":613,"f":762,"k":["efl"]},{"c":"舞","r":614,"f":762,"k":["vs","vfc","vfcs"]},{"c":"險","r":615,"f":762,"k":["bac","bae","boa","baob","base"]},{"c":"破","r":616,"f":760,"k":["lop"]},{"c":"壓","r":617,"f":759,"k":["ly","lya","yye","lduy"]},{"c":"防","r":618,"f":758,"k":["bfy"]},{"c":"股","r":619,"f":758,"k":["uru"]},{"c":"歌","r":620,"f":757,"k":["tiv","toti"]},{"c":"列","r":621,"f":756,"k":["dri"]},{"c":"農","r":622,"f":754,"k":["ffk","nkn","rork","ttfk"]},{"c":"般","r":623,"f":751,"k":["zu","zru"]},{"c":"福","r":624,"f":750,"k":["rq","rseq"]},{"c":"密","r":625,"f":748,"k":["xe","nhpe"]},{"c":"嗎","r":626,"f":747,"k":["omf"]},{"c":"緊","r":627,"f":747,"k":["rus"]},{"c":"謝","r":628,"f":747,"k":["isa"]},{"c":"充","r":629,"f":746,"k":["tl","trl"]},{"c":"皮","r":630,"f":745,"k":["px"]},{"c":"玩","r":631,"f":745,"k":["krr"]},{"c":"策","r":632,"f":745,"k":["zjn","zjns"]},{"c":"維","r":633,"f":745,"k":["sve"]},{"c":"麗","r":634,"f":742,"k":["la","llb"]},{"c":"旅","r":635,"f":741,"k":["fvk"]},{"c":"傷","r":636,"f":737,"k":["pvd","pve","pvdm"]},{"c":"吸","r":637,"f":735,"k":["opu","orn"]},{"c":"禮","r":638,"f":735,"k":["rsl","rsfd","rsrd"]},{"c":"印","r":639,"f":733,"k":["epi"]},{"c":"超","r":640,"f":733,"k":["yo","yzdo"]},{"c":"被","r":641,"f":731,"k":["vpx"]},{"c":"試","r":642,"f":731,"k":["iv","iiv","iaxi"]},{"c":"談","r":643,"f":731,"k":["iff"]},{"c":"背","r":644,"f":728,"k":["ffu"]},{"c":"支","r":645,"f":727,"k":["jux"]},{"c":"甚","r":646,"f":727,"k":["kl","kbl","klb","klr","krl"]},{"c":"銷","r":647,"f":725,"k":["asu"]},{"c":"館","r":648,"f":721,"k":["bnb","xnb","bgob"]},{"c":"息","r":649,"f":720,"k":["pmh"]},{"c":"千","r":650,"f":719,"k":["gj"]},{"c":"財","r":651,"f":719,"k":["mbu"]},{"c":"雙","r":652,"f":718,"k":["uux","vvu"]},{"c":"靜","r":653,"f":717,"k":["hz","huee","hune"]},{"c":"曾","r":654,"f":714,"k":["bo","bqd"]},{"c":"漸","r":655,"f":713,"k":["wck"]},{"c":"買","r":656,"f":711,"k":["ma","fmb","ybd"]},{"c":"否","r":657,"f":710,"k":["boo"]},{"c":"送","r":658,"f":709,"k":["gwn","bedw","bgnw"]},{"c":"升","r":659,"f":706,"k":["xj"]},{"c":"站","r":660,"f":706,"k":["lzo"]},{"c":"係","r":661,"f":703,"k":["ps","pes","pps"]},{"c":"微","r":662,"f":703,"k":["rz","miep","mirp"]},{"c":"修","r":663,"f":697,"k":["pp","pipm"]},{"c":"巴","r":664,"f":696,"k":["cl"],"a":["cll"]},{"c":"寶","r":665,"f":696,"k":["nka","nknb","nkvb","nkwb"]},{"c":"致","r":666,"f":693,"k":["ppx"]},{"c":"汽","r":667,"f":686,"k":["wz","wkz"],"a":["wkl"]},{"c":"急","r":668,"f":686,"k":["neh"]},{"c":"素","r":669,"f":685,"k":["hsa"]},{"c":"驚","r":670,"f":685,"k":["hls","nmf","hlos","rnof"]},{"c":"野","r":671,"f":682,"k":["qui"]},{"c":"供","r":672,"f":681,"k":["prb"]},{"c":"良","r":673,"f":680,"k":["an"],"a":["adk"]},{"c":"適","r":674,"f":680,"k":["gow","xwn","lnjw"]},{"c":"積","r":675,"f":680,"k":["hb","hob","hhmb"]},{"c":"牛","r":676,"f":679,"k":["sj"]},{"c":"招","r":677,"f":679,"k":["jdo"]},{"c":"八","r":678,"f":678,"k":["b"]},{"c":"阿","r":679,"f":678,"k":["bto"]},{"c":"懷","r":680,"f":678,"k":["hk","hba","hlfk"]},{"c":"洋","r":681,"f":676,"k":["wbh"]},{"c":"課","r":682,"f":676,"k":["iqt"]},{"c":"答","r":683,"f":668,"k":["zao"]},{"c":"獎","r":684,"f":667,"k":["gc","gcd","gead","guad"]},{"c":"屋","r":685,"f":666,"k":["cpe"]},{"c":"唱","r":686,"f":666,"k":["odd"]},{"c":"模","r":687,"f":666,"k":["tv","tdv","trdd"]},{"c":"羅","r":688,"f":666,"k":["fsv"],"a":["fca"]},{"c":"藥","r":689,"f":666,"k":["rrn","rpdt","rwpt"]},{"c":"跑","r":690,"f":665,"k":["on","oznl"],"a":["ozn"]},{"c":"綠","r":691,"f":664,"k":["xs","sew","scew"]},{"c":"盡","r":692,"f":663,"k":["cnb","eff"]},{"c":"怕","r":693,"f":662,"k":["hpd"]},{"c":"待","r":694,"f":662,"k":["dc","miya"]},{"c":"夠","r":695,"f":661,"k":["ck","ccno","nocc"]},{"c":"突","r":696,"f":660,"k":["nd","nbad","nrad"]},{"c":"初","r":697,"f":657,"k":["vdp"]},{"c":"康","r":698,"f":657,"k":["lew"]},{"c":"差","r":699,"f":656,"k":["vi","bhi","bkpi"]},{"c":"減","r":700,"f":655,"k":["bko","wko","baqo","waqo"]},{"c":"燈","r":701,"f":654,"k":["fjd","fti"]},{"c":"票","r":702,"f":653,"k":["crs"]},{"c":"復","r":703,"f":652,"k":["miv","mivp"],"a":["vx","vdp"]},{"c":"臉","r":704,"f":652,"k":["uae","uoa","uaob","uase"],"a":["uac"]},{"c":"施","r":705,"f":650,"k":["fva"]},{"c":"較","r":706,"f":650,"k":["clx"]},{"c":"益","r":707,"f":643,"k":["y","bebf"]},{"c":"獲","r":708,"f":641,"k":["qu","qrvu","rqad"]},{"c":"講","r":709,"f":638,"k":["iy","ije","ijny"],"a":["ijj"]},{"c":"讓","r":710,"f":638,"k":["ik","ife","iln","ilok"]},{"c":"冷","r":711,"f":636,"k":["bap","bat"]},{"c":"負","r":712,"f":634,"k":["dmb","nmb"]},{"c":"善","r":713,"f":633,"k":["bv","bhbo","bhro","bkbo","bkro"]},{"c":"簡","r":714,"f":633,"k":["zmd"]},{"c":"止","r":715,"f":632,"k":["ze"]},{"c":"害","r":716,"f":632,"k":["nfo","nho"]},{"c":"構","r":717,"f":631,"k":["ty","tnu","tjny"],"a":["tje"]},{"c":"錯","r":718,"f":630,"k":["ard"]},{"c":"酒","r":719,"f":629,"k":["weo"]},{"c":"另","r":720,"f":628,"k":["odx","ody"]},{"c":"慢","r":721,"f":628,"k":["hmx","hdfu"]},{"c":"輪","r":722,"f":627,"k":["cam","cbf"]},{"c":"拿","r":723,"f":626,"k":["aoh"]},{"c":"操","r":724,"f":626,"k":["xt","jlt","joot"]},{"c":"岸","r":725,"f":625,"k":["elg"]},{"c":"稱","r":726,"f":625,"k":["hy","hns","heny"],"a":["hvs"]},{"c":"層","r":727,"f":625,"k":["cbo","cta","cbqd"]},{"c":"靈","r":728,"f":625,"k":["ef","uwv","uoow"],"a":["efn"]},{"c":"筆","r":729,"f":624,"k":["zej","zml"]},{"c":"隊","r":730,"f":624,"k":["bq","bbeq"],"a":["bbn"]},{"c":"雲","r":731,"f":624,"k":["uta"]},{"c":"富","r":732,"f":623,"k":["fq","neoq"]},{"c":"據","r":733,"f":623,"k":["jzn","jcjo","jzeq"]},{"c":"倒","r":734,"f":622,"k":["ppr"]},{"c":"智","r":735,"f":622,"k":["vd","vdod"]},{"c":"飯","r":736,"f":622,"k":["xlu"]},{"c":"樓","r":737,"f":621,"k":["tg","tmg"]},{"c":"竟","r":738,"f":620,"k":["ldr"]},{"c":"依","r":739,"f":619,"k":["pk","plk"]},{"c":"雜","r":740,"f":619,"k":["jtv","ktn","ktv"]},{"c":"仍","r":741,"f":618,"k":["prp"]},{"c":"委","r":742,"f":617,"k":["hgx"]},{"c":"散","r":743,"f":610,"k":["rup","rxv"],"a":["rx"]},{"c":"紙","r":744,"f":609,"k":["sxx"],"a":["xnj"]},{"c":"庭","r":745,"f":607,"k":["lkw"]},{"c":"坡","r":746,"f":606,"k":["ypx"]},{"c":"毒","r":747,"f":605,"k":["hom","hox"]},{"c":"顧","r":748,"f":605,"k":["fb","fvt","lpt","fvtb","lptb"]},{"c":"停","r":749,"f":603,"k":["pt","plht","plnt","plot"]},{"c":"評","r":750,"f":602,"k":["ip","ipj"]},{"c":"聞","r":751,"f":602,"k":["mrj"]},{"c":"賣","r":752,"f":602,"k":["jma","xbd","yma","jybd","yfmb"],"a":["ynr"]},{"c":"檢","r":753,"f":602,"k":["tb","tac","tae","toa","taob","tase"]},{"c":"毛","r":754,"f":598,"k":["ml"]},{"c":"款","r":755,"f":598,"k":["yi","fvdi","yrsi"]},{"c":"責","r":756,"f":597,"k":["hmb"]},{"c":"店","r":757,"f":596,"k":["zo"],"a":["lzo"]},{"c":"擔","r":758,"f":596,"k":["jvo","jnli"],"a":["jde"]},{"c":"幫","r":759,"f":596,"k":["hi","fbn","yyan","yyap"]},{"c":"船","r":760,"f":595,"k":["zbo","zro"]},{"c":"歐","r":761,"f":595,"k":["fi","fxi","fooi"]},{"c":"牙","r":762,"f":594,"k":["xp","yp"]},{"c":"限","r":763,"f":594,"k":["bdk"]},{"c":"臨","r":764,"f":594,"k":["rv","rvac","rvec","rvoc","rvoo"]},{"c":"婦","r":765,"f":592,"k":["gej","geev","genn"],"a":["gee"]},{"c":"擎","r":766,"f":591,"k":["nhj","rnoh"]},{"c":"迷","r":767,"f":589,"k":["mwn"]},{"c":"板","r":768,"f":588,"k":["tlu"]},{"c":"換","r":769,"f":588,"k":["jd","jnfb","jnnd"],"a":["jnc"]},{"c":"沙","r":770,"f":587,"k":["wsp"]},{"c":"歲","r":771,"f":587,"k":["zs","zaqs"],"a":["eca"]},{"c":"典","r":772,"f":586,"k":["fba","rorb"]},{"c":"群","r":773,"f":586,"k":["eh","eobh"]},{"c":"午","r":774,"f":584,"k":["wj"]},{"c":"彩","r":775,"f":584,"k":["em","etm","mmp"]},{"c":"採","r":776,"f":579,"k":["jet"],"a":["etn","jmn"]},{"c":"段","r":777,"f":578,"k":["eu","eru"]},{"c":"免","r":778,"f":577,"k":["dcr","elv","ncr"],"a":["el"]},{"c":"競","r":779,"f":576,"k":["lr","lorr"],"a":["lor"]},{"c":"吧","r":780,"f":575,"k":["ocl"]},{"c":"六","r":781,"f":573,"k":["l"]},{"c":"田","r":782,"f":573,"k":["qo"]},{"c":"錄","r":783,"f":573,"k":["aw","ewa","acew"],"a":["aew","ewn"]},{"c":"察","r":784,"f":572,"k":["nja","njrs"]},{"c":"衛","r":785,"f":570,"k":["pee","miwi","miwt"]},{"c":"永","r":786,"f":569,"k":["un"]},{"c":"周","r":787,"f":569,"k":["no","nyo"]},{"c":"隻","r":788,"f":568,"k":["vux"]},{"c":"舊","r":789,"f":566,"k":["rg","rvg"],"a":["ido"]},{"c":"句","r":790,"f":564,"k":["noo"]},{"c":"乾","r":791,"f":560,"k":["jvz","jdjz"]},{"c":"追","r":792,"f":556,"k":["pbw"]},{"c":"戶","r":793,"f":555,"k":["fp"]},{"c":"夏","r":794,"f":555,"k":["tmp"]},{"c":"執","r":795,"f":553,"k":["yz","jzx","yza","yzx","ybgz"],"a":["jka","yka"]},{"c":"波","r":796,"f":552,"k":["wpx"]},{"c":"穿","r":797,"f":552,"k":["nbx","nby","nrx","nry"]},{"c":"堂","r":798,"f":552,"k":["sy","snoy"]},{"c":"礙","r":799,"f":551,"k":["vz","loda","lofz"]},{"c":"忙","r":800,"f":550,"k":["hfl"]},{"c":"幼","r":801,"f":547,"k":["wdx","wdy"]},{"c":"織","r":802,"f":546,"k":["sob","slad"]},{"c":"威","r":803,"f":545,"k":["ag","aqpg","aqvg"]},{"c":"缺","r":804,"f":544,"k":["wuj"]},{"c":"革","r":805,"f":543,"k":["rcj"]},{"c":"恐","r":806,"f":540,"k":["ih","izh","irah"]},{"c":"盤","r":807,"f":540,"k":["zf","zruf"],"a":["zfe"]},{"c":"卡","r":808,"f":539,"k":["fpa"]},{"c":"沉","r":809,"f":538,"k":["wnr"]},{"c":"忽","r":810,"f":537,"k":["nmh"]},{"c":"妹","r":811,"f":536,"k":["gqb","gys"]},{"c":"劃","r":812,"f":536,"k":["er","eqer","tqur"],"a":["aqr"]},{"c":"討","r":813,"f":535,"k":["iaa"]},{"c":"繼","r":814,"f":533,"k":["sw","slm","sml","sfww","slww","swwf","swwl"]},{"c":"休","r":815,"f":530,"k":["ptn"]},{"c":"染","r":816,"f":530,"k":["wkt"]},{"c":"逐","r":817,"f":530,"k":["eqw"]},{"c":"鐵","r":818,"f":530,"k":["asn","ajak","ayoq"],"a":["ak"]},{"c":"怪","r":819,"f":529,"k":["hui","huy"]},{"c":"貨","r":820,"f":528,"k":["pb","pfmb"]},{"c":"悲","r":821,"f":528,"k":["qt","rssh"]},{"c":"號","r":822,"f":528,"k":["ol","okk","okzr"]},{"c":"牠","r":823,"f":527,"k":["sal"]},{"c":"婚","r":824,"f":527,"k":["gxd"]},{"c":"寒","r":825,"f":527,"k":["njb"]},{"c":"志","r":826,"f":526,"k":["yha"]},{"c":"江","r":827,"f":525,"k":["wie"]},{"c":"激","r":828,"f":525,"k":["wp","wpdp"]},{"c":"擊","r":829,"f":524,"k":["ch","yei","cruh","curh"],"a":["qui"]},{"c":"竹","r":830,"f":522,"k":["zi"]},{"c":"勞","r":831,"f":521,"k":["rnd","ffnd"],"a":["snd"]},{"c":"遺","r":832,"f":520,"k":["qwn","cemw"]},{"c":"夢","r":833,"f":519,"k":["tc","ttc","rfnc"]},{"c":"圍","r":834,"f":518,"k":["os","ojj","owj","owos"]},{"c":"窗","r":835,"f":518,"k":["nbpc","nbpo","nbpq","nbuh","nrpc","nrpo","nrpq","nruh"]},{"c":"降","r":836,"f":516,"k":["bps"]},{"c":"街","r":837,"f":516,"k":["st","miyi","miyt"]},{"c":"幕","r":838,"f":516,"k":["rnv","rddn"]},{"c":"呼","r":839,"f":512,"k":["ohj"]},{"c":"熟","r":840,"f":511,"k":["lf","lhzf","lozf","lzzf"]},{"c":"鏡","r":841,"f":511,"k":["ac","aldr"]},{"c":"睡","r":842,"f":510,"k":["mge","mgjy"]},{"c":"忘","r":843,"f":509,"k":["fha"]},{"c":"村","r":844,"f":509,"k":["taa"],"a":["ebi"]},{"c":"九","r":845,"f":508,"k":["k"]},{"c":"派","r":846,"f":508,"k":["wlk"]},{"c":"殺","r":847,"f":508,"k":["xu","xta","xtn","xatu","xtru"]},{"c":"尋","r":848,"f":508,"k":["eaa","eioa"]},{"c":"菜","r":849,"f":507,"k":["ret"],"a":["rmn"]},{"c":"拍","r":850,"f":506,"k":["jpd"]},{"c":"附","r":851,"f":506,"k":["bpa"]},{"c":"鳥","r":852,"f":506,"k":["nfa"]},{"c":"稅","r":853,"f":505,"k":["hr","hbor"]},{"c":"置","r":854,"f":504,"k":["fje","fjl","fjme","fjml"]},{"c":"島","r":855,"f":503,"k":["nei"]},{"c":"烈","r":856,"f":502,"k":["drf"]},{"c":"退","r":857,"f":501,"k":["dkw"]},{"c":"移","r":858,"f":501,"k":["hcc"]},{"c":"療","r":859,"f":501,"k":["lbl","lbw","lbds"]},{"c":"徵","r":860,"f":500,"k":["kp","mikp"],"a":["miep"]},{"c":"跳","r":861,"f":498,"k":["ozr","ozrb"]},{"c":"宋","r":862,"f":497,"k":["ntn"]},{"c":"勝","r":863,"f":497,"k":["ud","use","ubnd"]},{"c":"曲","r":864,"f":495,"k":["fo","ror"]},{"c":"探","r":865,"f":495,"k":["jnn","jnbt","jnrt"]},{"c":"訪","r":866,"f":495,"k":["ify"]},{"c":"植","r":867,"f":495,"k":["tje","tjl","tjme","tjml"]},{"c":"伯","r":868,"f":489,"k":["ppd"]},{"c":"朝","r":869,"f":489,"k":["jue","jdju"]},{"c":"協","r":870,"f":488,"k":["jq","jddd"],"a":["jdb"]},{"c":"訊","r":871,"f":487,"k":["ira","izj","izx"]},{"c":"畢","r":872,"f":487,"k":["qj","qjjq"],"a":["bjj","qrj"]},{"c":"浪","r":873,"f":486,"k":["wan","wadk"]},{"c":"普","r":874,"f":486,"k":["bdo","bod","befd"]},{"c":"餐","r":875,"f":486,"k":["zn","zcx","zcux"],"a":["zca"]},{"c":"剛","r":876,"f":485,"k":["nr","nxr","nber"]},{"c":"洗","r":877,"f":483,"k":["wsr"]},{"c":"短","r":878,"f":481,"k":["vdd"]},{"c":"補","r":879,"f":481,"k":["vij","vpa","vajq"]},{"c":"啊","r":880,"f":480,"k":["oh","obto"],"a":["oto"]},{"c":"控","r":881,"f":479,"k":["ji","jnbi","jnri"]},{"c":"迎","r":882,"f":478,"k":["fpw"],"a":["enw"]},{"c":"耳","r":883,"f":477,"k":["rj"]},{"c":"左","r":884,"f":476,"k":["xie"]},{"c":"牌","r":885,"f":476,"k":["pg","ppg","ppqg"]},{"c":"警","r":886,"f":476,"k":["nio","rnoi"]},{"c":"尼","r":887,"f":475,"k":["cfl"]},{"c":"略","r":888,"f":475,"k":["qpo"]},{"c":"塊","r":889,"f":475,"k":["yva","ypqu","ypru"],"a":["yjn"]},{"c":"掉","r":890,"f":474,"k":["jqj","jzdj"]},{"c":"圓","r":891,"f":474,"k":["ob","oomb"]},{"c":"材","r":892,"f":473,"k":["tup"]},{"c":"掌","r":893,"f":473,"k":["shv","snoh"]},{"c":"右","r":894,"f":472,"k":["xoo"]},{"c":"帝","r":895,"f":472,"k":["lnn"]},{"c":"搖","r":896,"f":472,"k":["juu","jewu","juwu"]},{"c":"京","r":897,"f":471,"k":["los","lsa"]},{"c":"陳","r":898,"f":471,"k":["bcs","bjqs"]},{"c":"測","r":899,"f":471,"k":["wr","wmbr"]},{"c":"肉","r":900,"f":470,"k":["nbb"]},{"c":"售","r":901,"f":470,"k":["voo"]},{"c":"雪","r":902,"f":470,"k":["uee"]},{"c":"秋","r":903,"f":469,"k":["hfn"]},{"c":"救","r":904,"f":468,"k":["ap","npx","ajwp"]},{"c":"賞","r":905,"f":468,"k":["kt","snob"]},{"c":"亂","r":906,"f":466,"k":["gol","etnl"]},{"c":"潮","r":907,"f":461,"k":["wju","wjdu"]},{"c":"皇","r":908,"f":460,"k":["pdk"]},{"c":"湖","r":909,"f":460,"k":["wfu","wjou"]},{"c":"守","r":910,"f":459,"k":["naa"]},{"c":"射","r":911,"f":458,"k":["saa"]},{"c":"雞","r":912,"f":458,"k":["evv","unf","eqaf","eqnf","ewdf","ewdv"]},{"c":"貴","r":913,"f":455,"k":["qa","cemb"]},{"c":"煙","r":914,"f":454,"k":["fcy","fod"]},{"c":"露","r":915,"f":454,"k":["ulo","uozo"]},{"c":"避","r":916,"f":453,"k":["pwn","colw"]},{"c":"藏","r":917,"f":453,"k":["rrv","raqr"]},{"c":"宜","r":918,"f":452,"k":["nme"]},{"c":"額","r":919,"f":450,"k":["nt","npob","npot"]},{"c":"七","r":920,"f":449,"k":["c"]},{"c":"抗","r":921,"f":449,"k":["jlr"]},{"c":"享","r":922,"f":448,"k":["lhz","loz","lzj"]},{"c":"鼓","r":923,"f":447,"k":["yuv","ydju","ydzu","yobu"]},{"c":"屬","r":924,"f":447,"k":["cc","cpcu","cwfc"]},{"c":"購","r":925,"f":446,"k":["mbj","mbjy","mbnu"]},{"c":"頂","r":926,"f":445,"k":["tta","ttmb"]},{"c":"疑","r":927,"f":445,"k":["fz","fvdz"]},{"c":"宮","r":928,"f":444,"k":["nov","nopo"],"a":["noo"]},{"c":"睛","r":929,"f":444,"k":["mu"],"a":["mhu"]},{"c":"冰","r":930,"f":443,"k":["bwn"],"a":["awn"]},{"c":"透","r":931,"f":441,"k":["hrw"]},{"c":"障","r":932,"f":439,"k":["bg","bjv","bldj"]},{"c":"困","r":933,"f":438,"k":["otn"]},{"c":"慶","r":934,"f":438,"k":["ldn","lyhp"]},{"c":"宣","r":935,"f":436,"k":["cf","nee","nede"]},{"c":"旁","r":936,"f":435,"k":["gy","lnf"]},{"c":"洞","r":937,"f":433,"k":["wneo"]},{"c":"巨","r":938,"f":432,"k":["ffe","ffo"]},{"c":"趕","r":939,"f":432,"k":["yg","yzdg"],"a":["yzg"]},{"c":"姐","r":940,"f":431,"k":["gme"]},{"c":"若","r":941,"f":430,"k":["roo","rxo"]},{"c":"律","r":942,"f":429,"k":["mie"]},{"c":"症","r":943,"f":429,"k":["lzv","lbez"]},{"c":"陰","r":944,"f":429,"k":["bue","bafu","bayt","bayu","bbeu"]},{"c":"順","r":945,"f":429,"k":["sta","stmb"]},{"c":"階","r":946,"f":427,"k":["bd","bbr","bbpd"]},{"c":"擇","r":947,"f":426,"k":["jcn","jfy","jfyg"],"a":["juq"]},{"c":"承","r":948,"f":425,"k":["wsj","wsbb"]},{"c":"幸","r":949,"f":423,"k":["yj","ybg"]},{"c":"歸","r":950,"f":423,"k":["pq","pbze","pbzn","reev","rzen"],"a":["ree","yee"]},{"c":"豐","r":951,"f":423,"k":["fd","fde","ffed","fifd","iffd"]},{"c":"鐘","r":952,"f":423,"k":["aci","acj","alq"]},{"c":"遇","r":953,"f":420,"k":["qw","qnuw"]},{"c":"端","r":954,"f":420,"k":["ldi","ler","letr"]},{"c":"擁","r":955,"f":420,"k":["jv","jnq","jlwv"]},{"c":"默","r":956,"f":419,"k":["qf","qadf","qfad"]},{"c":"橋","r":957,"f":418,"k":["tgi","tgo","tedo","tgno","tgnr","tpdo"]},{"c":"盛","r":958,"f":416,"k":["afe","aqnf","aqpf"]},{"c":"編","r":959,"f":416,"k":["sfm"]},{"c":"廳","r":960,"f":415,"k":["lh","lrj","lti","lrkh","lrkj"]},{"c":"託","r":961,"f":413,"k":["igl"],"a":["jgl"]},{"c":"州","r":962,"f":412,"k":["yy","yyy"]},{"c":"訓","r":963,"f":412,"k":["isi"]},{"c":"敗","r":964,"f":411,"k":["mbp"]},{"c":"翻","r":965,"f":410,"k":["mev","mqee"]},{"c":"危","r":966,"f":409,"k":["np","nlp","npl"]},{"c":"婆","r":967,"f":409,"k":["wpg"]},{"c":"抱","r":968,"f":408,"k":["jnl","jnol"]},{"c":"骨","r":969,"f":407,"k":["que"]},{"c":"僅","r":970,"f":406,"k":["prc","puv"],"a":["pux"]},{"c":"範","r":971,"f":406,"k":["zcp"]},{"c":"壞","r":972,"f":406,"k":["yk","yba","ylfk"]},{"c":"茶","r":973,"f":405,"k":["rbt"]},{"c":"麻","r":974,"f":405,"k":["ltt"]},{"c":"紛","r":975,"f":404,"k":["sbd"]},{"c":"棒","r":976,"f":404,"k":["tq","tfnq"]},{"c":"奶","r":977,"f":402,"k":["grp"]},{"c":"誰","r":978,"f":402,"k":["ive"]},{"c":"私","r":979,"f":400,"k":["hua"]},{"c":"鬆","r":980,"f":400,"k":["vu","vtbu"]},{"c":"娘","r":981,"f":399,"k":["gan","gadk"]},{"c":"堅","r":982,"f":399,"k":["ruy"]},{"c":"博","r":983,"f":399,"k":["jia","jaja"]},{"c":"淡","r":984,"f":398,"k":["wff"]},{"c":"嘴","r":985,"f":397,"k":["ozfn"]},{"c":"季","r":986,"f":396,"k":["hzj"]},{"c":"納","r":987,"f":395,"k":["snb"]},{"c":"尤","r":988,"f":394,"k":["akl"]},{"c":"肯","r":989,"f":394,"k":["zue"]},{"c":"隆","r":990,"f":393,"k":["bs","bpes"],"a":["bps"]},{"c":"介","r":991,"f":392,"k":["vr","brv"],"a":["bri"]},{"c":"玉","r":992,"f":392,"k":["kaa"]},{"c":"倫","r":993,"f":391,"k":["pam","pbf"]},{"c":"惡","r":994,"f":391,"k":["oha","efeh"]},{"c":"游","r":995,"f":390,"k":["wfj","wfvz"]},{"c":"彈","r":996,"f":389,"k":["qoj","qbqj","qooj"]},{"c":"練","r":997,"f":389,"k":["scs","sjqs"]},{"c":"蟲","r":998,"f":389,"k":["ccc"]},{"c":"陣","r":999,"f":388,"k":["bcj"]},{"c":"揮","r":1000,"f":387,"k":["jnc"]}];

const CHAR_SET = new Set(CHARS.map((x) => x.c));

const ROOTS: RootItem[] = [
  { key: "a", glyph: "亼", cat: "形", memo: "外形像 A，就是「人」字頭" },
  { key: "a", glyph: "金", cat: "形", memo: "外形像 A" },
  { key: "a", glyph: "寸", cat: "形", memo: "外形像 A" },
  { key: "a", glyph: "也", cat: "音", memo: "讀音接近 A" },
  { key: "a", glyph: "丶", cat: "義", memo: "一點" },
  { key: "b", glyph: "阝", cat: "形", memo: "外形像 B" },
  { key: "b", glyph: "半", cat: "音", memo: "聲母 B" },
  { key: "b", glyph: "不", cat: "音", memo: "聲母 B" },
  { key: "b", glyph: "比", cat: "音", memo: "聲母 B" },
  { key: "b", glyph: "八", cat: "數字", memo: "八的聲母是 B" },
  { key: "b", glyph: "人", cat: "搖擺", memo: "「八」的搖頭擺尾，別和「亻」混淆" },
  { key: "b", glyph: "入", cat: "搖擺", memo: "「八」的搖頭擺尾" },
  { key: "c", glyph: "西", cat: "音", memo: "諧音 C" },
  { key: "c", glyph: "夕", cat: "音", memo: "諧音 C" },
  { key: "c", glyph: "七", cat: "數字", memo: "七的聲母是 C" },
  { key: "c", glyph: "車", cat: "義", memo: "英文 Car" },
  { key: "c", glyph: "中", cat: "義", memo: "英文 Center" },
  { key: "c", glyph: "央", cat: "義", memo: "英文 Center" },
  { key: "c", glyph: "虫", cat: "搖擺", memo: "形狀接近「中」系字根" },
  { key: "c", glyph: "史", cat: "搖擺", memo: "形狀接近「中」系字根" },
  { key: "c", glyph: "巴", cat: "搖擺", memo: "形狀接近 C 系字根" },
  { key: "c", glyph: "尸", cat: "搖擺", memo: "形狀接近 C 系字根" },
  { key: "d", glyph: "力", cat: "形", memo: "外形像刀類字根" },
  { key: "d", glyph: "大", cat: "音", memo: "聲母 D" },
  { key: "d", glyph: "刀", cat: "音", memo: "聲母 D" },
  { key: "d", glyph: "鬥", cat: "音", memo: "聲母 D" },
  { key: "d", glyph: "歹", cat: "音", memo: "聲母 D" },
  { key: "d", glyph: "豆", cat: "音", memo: "聲母 D" },
  { key: "d", glyph: "斗", cat: "音", memo: "聲母 D" },
  { key: "d", glyph: "日", cat: "義", memo: "英文 Day" },
  { key: "d", glyph: "的", cat: "一碼字", memo: "一碼簡碼字；全碼是 PDNA" },
  { key: "e", glyph: "山", cat: "形", memo: "外形像 E" },
  { key: "e", glyph: "爪", cat: "形", memo: "外形像 E" },
  { key: "e", glyph: "尹", cat: "音", memo: "讀音接近 E" },
  { key: "e", glyph: "酉", cat: "音", memo: "讀音接近 E" },
  { key: "e", glyph: "與", cat: "音", memo: "讀音接近 E" },
  { key: "e", glyph: "一", cat: "數字", memo: "一的讀音是 E" },
  { key: "e", glyph: "屯", cat: "搖擺", memo: "山形系字根" },
  { key: "e", glyph: "丑", cat: "搖擺", memo: "彐形系字根" },
  { key: "e", glyph: "聿", cat: "搖擺", memo: "彐形系字根" },
  { key: "f", glyph: "戶", cat: "形／音", memo: "讀音接近 F，也取形" },
  { key: "f", glyph: "上", cat: "形", memo: "外形像 F" },
  { key: "f", glyph: "下", cat: "形", memo: "外形像 F" },
  { key: "f", glyph: "方", cat: "音", memo: "聲母 F" },
  { key: "f", glyph: "飛", cat: "音", memo: "聲母 F" },
  { key: "f", glyph: "丰", cat: "音", memo: "聲母 F" },
  { key: "f", glyph: "匚", cat: "音", memo: "讀音接近 F" },
  { key: "f", glyph: "四", cat: "數字", memo: "英文 Four" },
  { key: "f", glyph: "火", cat: "義", memo: "火、四點一類" },
  { key: "f", glyph: "亡", cat: "搖擺", memo: "匚形系字根" },
  { key: "g", glyph: "干", cat: "音", memo: "聲母 G；千、乇也是它的搖頭擺尾" },
  { key: "g", glyph: "甘", cat: "音", memo: "聲母 G" },
  { key: "g", glyph: "瓜", cat: "音", memo: "聲母 G" },
  { key: "g", glyph: "夾", cat: "音", memo: "聲母 G" },
  { key: "g", glyph: "臼", cat: "音", memo: "讀音接近 G" },
  { key: "g", glyph: "女", cat: "義", memo: "英文 Girl" },
  { key: "g", glyph: "千", cat: "搖擺", memo: "「干」的搖頭擺尾" },
  { key: "h", glyph: "乎", cat: "音", memo: "聲母 H" },
  { key: "h", glyph: "禾", cat: "音", memo: "聲母 H" },
  { key: "h", glyph: "手", cat: "義", memo: "英文 Hand" },
  { key: "h", glyph: "心", cat: "義", memo: "英文 Heart" },
  { key: "i", glyph: "工", cat: "形", memo: "外形像 I" },
  { key: "i", glyph: "言", cat: "形", memo: "偏旁草書像小寫 i" },
  { key: "i", glyph: "我", cat: "義", memo: "英文 I" },
  { key: "i", glyph: "欠", cat: "硬背", memo: "沒有形音義可聯想，要另外記" },
  { key: "j", glyph: "扌", cat: "形", memo: "提手旁外形像 J" },
  { key: "j", glyph: "井", cat: "音", memo: "聲母 J" },
  { key: "j", glyph: "十", cat: "數字", memo: "閩南語發音接近 J" },
  { key: "k", glyph: "开", cat: "音", memo: "讀音接近 K" },
  { key: "k", glyph: "气", cat: "音", memo: "聲母接近 K" },
  { key: "k", glyph: "九", cat: "數字", memo: "閩南語發音接近 K" },
  { key: "k", glyph: "王", cat: "義", memo: "英文 King" },
  { key: "k", glyph: "斤", cat: "義", memo: "英文 Kilo（kg）" },
  { key: "k", glyph: "黃", cat: "硬背", memo: "要另外記；也可聯想 King" },
  { key: "l", glyph: "乚", cat: "形", memo: "外形像 L" },
  { key: "l", glyph: "厂", cat: "形", memo: "外形像 L" },
  { key: "l", glyph: "立", cat: "音", memo: "聲母 L" },
  { key: "l", glyph: "來", cat: "音", memo: "聲母 L" },
  { key: "l", glyph: "六", cat: "數字", memo: "六的聲母是 L" },
  { key: "m", glyph: "冊", cat: "形", memo: "外形像 M" },
  { key: "m", glyph: "米", cat: "音", memo: "聲母 M" },
  { key: "m", glyph: "目", cat: "音", memo: "聲母 M" },
  { key: "m", glyph: "毛", cat: "音", memo: "聲母 M" },
  { key: "m", glyph: "矛", cat: "音", memo: "聲母 M" },
  { key: "m", glyph: "門", cat: "音", memo: "聲母 M" },
  { key: "n", glyph: "勹", cat: "形", memo: "外形像 N" },
  { key: "n", glyph: "冂", cat: "形", memo: "外形像 N" },
  { key: "n", glyph: "冖", cat: "形", memo: "外形像 N" },
  { key: "n", glyph: "寅", cat: "音", memo: "讀音接近 N" },
  { key: "n", glyph: "巾", cat: "搖擺", memo: "帽形系字根" },
  { key: "n", glyph: "角", cat: "搖擺", memo: "包圍形系字根" },
  { key: "n", glyph: "捺", cat: "音", memo: "筆順名「捺」，聲母是 N（筆畫是 ㇏）" },
  { key: "o", glyph: "口", cat: "形", memo: "外形像 O" },
  { key: "o", glyph: "囗", cat: "形", memo: "外框，外形像 O" },
  { key: "o", glyph: "亞", cat: "形", memo: "外形像 O" },
  { key: "o", glyph: "〇", cat: "數字", memo: "外形像 O；直接出字多是空心圓" },
  { key: "p", glyph: "卩", cat: "形", memo: "外形像 P" },
  { key: "p", glyph: "皮", cat: "音", memo: "聲母 P" },
  { key: "p", glyph: "平", cat: "音", memo: "聲母 P" },
  { key: "p", glyph: "卜", cat: "音", memo: "聲母 P" },
  { key: "p", glyph: "片", cat: "音", memo: "聲母 P" },
  { key: "p", glyph: "亻", cat: "義", memo: "英文 People，別和「人」混淆" },
  { key: "p", glyph: "至", cat: "硬背", memo: "沒有形音義可聯想，要另外記" },
  { key: "p", glyph: "撇", cat: "音", memo: "筆順名「撇」，聲母是 P（筆畫是 丿）" },
  { key: "q", glyph: "田", cat: "形", memo: "外形像 Q" },
  { key: "q", glyph: "里", cat: "形", memo: "外形像 Q" },
  { key: "q", glyph: "弓", cat: "音", memo: "喉音特徵接近 Q" },
  { key: "q", glyph: "兼", cat: "硬背", memo: "沒有形音義可聯想，要另外記" },
  { key: "r", glyph: "乃", cat: "形", memo: "外形像 R" },
  { key: "r", glyph: "几", cat: "形", memo: "外形像 R" },
  { key: "r", glyph: "耳", cat: "音", memo: "聲母 R" },
  { key: "r", glyph: "儿", cat: "音", memo: "音近 R" },
  { key: "r", glyph: "爾", cat: "音", memo: "音近 R" },
  { key: "r", glyph: "二", cat: "數字", memo: "二的讀音是 R；二點、二橫也是" },
  { key: "r", glyph: "臣", cat: "簡體聯想", memo: "簡體字像「〢」，歸入 R" },
  { key: "s", glyph: "小", cat: "音／義", memo: "聲母 S，也可記 Small" },
  { key: "s", glyph: "少", cat: "音", memo: "聲母 S" },
  { key: "s", glyph: "糸", cat: "音", memo: "視為「絲」旁，諧音 S" },
  { key: "s", glyph: "身", cat: "音", memo: "聲母 S" },
  { key: "s", glyph: "世", cat: "音", memo: "聲母 S" },
  { key: "s", glyph: "生", cat: "音", memo: "聲母 S" },
  { key: "s", glyph: "三", cat: "數字", memo: "三的聲母是 S；三橫、三豎也是" },
  { key: "s", glyph: "川", cat: "數字", memo: "三豎，歸入三" },
  { key: "s", glyph: "牛", cat: "搖擺", memo: "形狀接近 S 系字根" },
  { key: "t", glyph: "丁", cat: "形", memo: "外形像 T" },
  { key: "t", glyph: "木", cat: "義", memo: "英文 Tree" },
  { key: "u", glyph: "凵", cat: "形", memo: "外形像 U" },
  { key: "u", glyph: "厶", cat: "形", memo: "外形像 U" },
  { key: "u", glyph: "永", cat: "音", memo: "音近 U" },
  { key: "u", glyph: "月", cat: "音", memo: "音近 U" },
  { key: "u", glyph: "雨", cat: "音", memo: "音近 U" },
  { key: "u", glyph: "予", cat: "音", memo: "音近 U" },
  { key: "u", glyph: "于", cat: "音", memo: "音近 U" },
  { key: "u", glyph: "又", cat: "音", memo: "音近 U" },
  { key: "u", glyph: "才", cat: "硬背", memo: "沒有形音義可聯想，要另外記" },
  { key: "v", glyph: "弗", cat: "音", memo: "聲母接近 V" },
  { key: "v", glyph: "佳", cat: "義", memo: "英文 Very good；隹也用這個鍵" },
  { key: "v", glyph: "鬼", cat: "硬背", memo: "可聯想 Vampire；要另外記" },
  { key: "v", glyph: "衤", cat: "硬背", memo: "衣字旁，要另外記" },
  { key: "w", glyph: "幺", cat: "形", memo: "外形像 W" },
  { key: "w", glyph: "了", cat: "形", memo: "外形像 W" },
  { key: "w", glyph: "文", cat: "音", memo: "聲母 W" },
  { key: "w", glyph: "午", cat: "音", memo: "讀音接近 W" },
  { key: "w", glyph: "巫", cat: "音", memo: "聲母 W" },
  { key: "w", glyph: "瓦", cat: "音", memo: "聲母 W" },
  { key: "w", glyph: "五", cat: "數字", memo: "五的讀音是 W" },
  { key: "w", glyph: "水", cat: "義", memo: "英文 Water；辶、廴也是這組" },
  { key: "x", glyph: "乂", cat: "形", memo: "斜交，外形像 X" },
  { key: "x", glyph: "食", cat: "音", memo: "諧音 X" },
  { key: "x", glyph: "氏", cat: "音", memo: "聲母「ㄕ」歸入 X" },
  { key: "x", glyph: "升", cat: "音", memo: "聲母「ㄕ」歸入 X" },
  { key: "x", glyph: "牙", cat: "硬背", memo: "可想成上下兩顆尖牙；要另外記" },
  { key: "y", glyph: "士", cat: "硬背", memo: "沒有形音義可聯想，要另外記" },
  { key: "y", glyph: "土", cat: "硬背", memo: "沒有形音義可聯想，要另外記" },
  { key: "z", glyph: "乙", cat: "形", memo: "外形像 Z" },
  { key: "z", glyph: "子", cat: "音", memo: "聲母 Z" },
  { key: "z", glyph: "竹", cat: "音", memo: "聲母 Z" },
  { key: "z", glyph: "舟", cat: "音", memo: "聲母 Z" },
  { key: "z", glyph: "止", cat: "音", memo: "聲母 Z" },
  { key: "z", glyph: "虍", cat: "音", memo: "諧音「據」，歸入 Z" },
  { key: "a", glyph: "俞", cat: "簡速", memo: "簡速字根：輸(CAI)、愉(HAI)、愈(AHA)" },
  { key: "a", glyph: "僉", cat: "簡速", memo: "簡速字根：險(BAC)、檢(TAC)、臉(UAE)" },
  { key: "b", glyph: "舍", cat: "簡速", memo: "簡速字根：捨(JBO)、舒(BUI)" },
  { key: "b", glyph: "曾", cat: "簡速", memo: "簡速字根：增(YBO)、層(CBO)、僧(PBO)" },
  { key: "b", glyph: "並", cat: "簡速", memo: "簡速字根：並(BE)、普(BDO)、碰(LOBE)" },
  { key: "e", glyph: "易", cat: "簡速", memo: "簡速字根：場(YEP)、陽(BEP)、湯(WEP)、楊(TEP)" },
  { key: "f", glyph: "區", cat: "簡速", memo: "簡速字根：區(FV)、歐(FI)、樞(TFX)、軀(SFX)" },
  { key: "g", glyph: "喬", cat: "簡速", memo: "簡速字根：橋(TGI)、嬌(GGO)、驕(MFG)、僑(PGI)" },
  { key: "h", glyph: "者", cat: "簡速", memo: "簡速字根：都(HBI)、著(RHO)、暑(DHO)、署(FHO)" },
  { key: "j", glyph: "祭", cat: "簡速", memo: "簡速字根：祭(JA)、際(BJA)、察(NJA)、蔡(RJA)" },
  { key: "k", glyph: "咸", cat: "簡速", memo: "簡速字根：咸(KO)、感(KHA)、憾(HKH)、減(WKO)" },
  { key: "n", glyph: "農", cat: "簡速", memo: "簡速字根：濃(WNK)、膿(UNK)、儂(PNK)" },
  { key: "o", glyph: "單", cat: "簡速", memo: "簡速字根：單(OJ)、彈(QOJ)、戰(OAQ)、蟬(COJ)" },
  { key: "p", glyph: "辟", cat: "簡速", memo: "簡速字根：避(PWN)、壁(PYE)、臂(PUE)、闢(MPJ)" },
  { key: "r", glyph: "樂", cat: "簡速", memo: "簡速字根：樂(RN)、藥(RRN)、爍(FRN)" },
  { key: "t", glyph: "頁", cat: "簡速", memo: "簡速字根：頁(TA)、頭(DTA)、題(JTA)、願(YTA)" },
  { key: "v", glyph: "束", cat: "簡速", memo: "簡速字根：束(VSN)、速(VSW)、賴(VB)、辣(LVS)" },
  { key: "v", glyph: "隹", cat: "簡速", memo: "簡速字根：推(JVE)、維(SVE)、誰(IVE)、進(VWN)" },
  { key: "v", glyph: "無", cat: "簡速", memo: "簡速字根：無(VF)、舞(VS)、撫(JVFF)" },
  { key: "w", glyph: "韋", cat: "簡速", memo: "簡速字根：圍(OWJ)、偉(PWJ)、違(WWN)、緯(SWJ)" },
  { key: "w", glyph: "齊", cat: "簡速", memo: "簡速字根：濟(WWH)、劑(WHR)、擠(JWH)" },
  { key: "x", glyph: "專", cat: "簡速", memo: "簡速字根：專(XA)、傳(PXA)、轉(CXA)、團(OXA)" },
  { key: "y", glyph: "堯", cat: "簡速", memo: "簡速字根：曉(DYR)、燒(FYR)、繞(SYR)、澆(WYR)" },
  { key: "z", glyph: "執", cat: "簡速", memo: "簡速字根：熱(YZF)、勢(YZD)、墊(YZY)、摯(YZH)" },
];

const KEY_REPS: Record<string, string> = {
  a: "亼 金 寸 丶",
  b: "八 阝 人 不",
  c: "七 西 車 中",
  d: "日 大 刀 的",
  e: "一 山 尹 聿",
  f: "四 火 戶 方",
  g: "女 干 甘",
  h: "手 心 禾",
  i: "我 工 言 欠",
  j: "十 扌",
  k: "九 王 斤 黃",
  l: "六 立 來",
  m: "米 目 門",
  n: "捺 勹 巾",
  o: "口 囗 〇",
  p: "亻 皮 至 撇",
  q: "田 弓 兼",
  r: "二 耳 儿",
  s: "三 小 生 糸",
  t: "木 丁",
  u: "月 雨 才",
  v: "佳 鬼 衤",
  w: "五 水 文 了",
  x: "食 牙 氏",
  y: "士 土",
  z: "乙 子 竹 止",
};

const KB_ROWS: string[][] = [
  ["q", "w", "e", "r", "t", "y", "u", "i", "o", "p"],
  ["a", "s", "d", "f", "g", "h", "j", "k", "l"],
  ["z", "x", "c", "v", "b", "n", "m"],
];

const PUNCT = [
  { key: ",", label: "，", note: "逗號；也可當特殊符號引導" },
  { key: ".", label: "。", note: "句號" },
  { key: "'", label: "’", note: "符號鍵" },
  { key: "[", label: "「〔", note: "上引號" },
  { key: "]", label: "」〕", note: "下引號" },
];

function unique(list: string[]): string[] {
  const out: string[] = [];
  for (const x of list) {
    if (out.indexOf(x) < 0) out.push(x);
  }
  return out;
}

function up(code: string): string {
  return code.toUpperCase();
}

function fmtCodes(codes: string[]): string {
  return codes.map(up).join("／");
}


function hintOf(item: CharItem): string {
  const minL = Math.min(...item.k.map((x) => x.length));
  return unique(item.k.filter((x) => x.length === minL).map((x) => up(x[0]))).join(" 或 ");
}

function breakdown(code: string): string {
  return code
    .split("")
    .map((ch) => up(ch) + "　" + (KEY_REPS[ch] ?? "這個鍵"))
    .join("；");
}

// Frequency-weighted draw for the character modes.
// weight = sqrt(教育部字頻次): common chars tend to come earlier in each round, rare ones still appear once per round.
function charWeight(x: CharItem): number {
  return Math.sqrt(x.f);
}

function rootId(r: RootItem): string {
  return r.key + ":" + r.glyph;
}

function pct(ok: number, total: number): string {
  if (total <= 0) return "—";
  return Math.round((ok / total) * 100) + "%";
}

function topMissed(map: Record<string, number>, limit: number): { id: string; n: number }[] {
  return Object.keys(map)
    .map((id) => ({ id, n: map[id] }))
    .filter((x) => x.n > 0)
    .sort((a, b) => b.n - a.n || a.id.localeCompare(b.id, "zh-Hant"))
    .slice(0, limit);
}

function SegmentedControl(props: {
  value: NavMode;
  onChange: (v: NavMode) => void;
  options: { value: NavMode; label: string; kbd: string; group: "practice" | "fun" | "tools" }[];
}): JSX.Element {
  return (
    <div role="tablist" className="mode-tabs">
      {props.options.map((opt, idx) => {
        const on = opt.value === props.value;
        const prev = idx > 0 ? props.options[idx - 1] : null;
        const showDivider = prev != null && prev.group !== opt.group;
        return (
          <Fragment key={opt.value}>
            {showDivider ? <span className="mode-tabs-divider" role="separator" aria-orientation="vertical" /> : null}
            <button
              type="button"
              role="tab"
              data-testid={"mode-tab-" + opt.value}
              aria-selected={on}
              title={opt.label + "（" + opt.kbd + "）"}
              onClick={() => props.onChange(opt.value)}
              className={"mode-tab" + (on ? " is-on" : "")}
            >
              <ModeIcon mode={opt.value} />
              <span>{opt.label}</span>
            </button>
          </Fragment>
        );
      })}
    </div>
  );
}

function Pill(props: {
  label: string;
  kbd?: string;
  title?: string;
  on: boolean;
  onClick: () => void;
  disabled?: boolean;
  testId?: string;
}): JSX.Element {
  const hintTitle = props.title ?? (props.kbd ? props.label + "（" + props.kbd + "）" : undefined);
  return (
    <button
      type="button"
      data-testid={props.testId}
      aria-pressed={props.on}
      title={hintTitle}
      onClick={props.onClick}
      disabled={props.disabled}
      className={"ui-pill" + (props.on ? " is-on" : "")}
    >
      <span>{props.label}</span>
    </button>
  );
}

function ShortcutsDialog(props: { onClose: () => void }): JSX.Element {
  const theme = useGrokTheme();
  const groups: { title: string; items: { keys: string[]; label: string }[] }[] = [
    {
      title: "練習操作",
      items: [
        { keys: ["Enter", "Space"], label: "送出與下一題" },
        { keys: ["/"], label: "提示字根／首碼" },
        { keys: ["Esc"], label: "跳過此題／關閉視窗" },
        { keys: ["1–4"], label: "看按鍵認字根／看碼猜字選答" },
        { keys: ["⌥N"], label: "文章練習換一篇" },
      ],
    },
    {
      title: "切換模式",
      items: [
        { keys: ["⌥1"], label: "字根練習" },
        { keys: ["⌥7"], label: "簡碼練習" },
        { keys: ["⌥2"], label: "常用字" },
        { keys: ["⌥8"], label: "詞彙連打" },
        { keys: ["⌥4"], label: "文章練習" },
        { keys: ["⌥3"], label: "限時挑戰" },
        { keys: ["⌥9"], label: "趣味館" },
        { keys: ["⌥5"], label: "查碼" },
        { keys: ["⌥6"], label: "紀錄" },
      ],
    },
    {
      title: "工具與外觀",
      items: [
        { keys: ["⌥Q", "⌥W", "⌥E", "⌥T"], label: "切換題庫範圍／方向" },
        { keys: ["⌥R"], label: "切換複習錯字" },
        { keys: ["⌥K"], label: "開啟／收起字根表" },
        { keys: ["⌥J"], label: "開啟／收起簡碼表" },
        { keys: ["⌥Z"], label: "切換專注模式" },
        { keys: ["⌥M"], label: "開啟／關閉音效（靜音聽音樂）" },
        { keys: ["⌥A"], label: "開啟／關閉冒險者遠征" },
        { keys: ["⌥P"], label: "切換外觀主題" },
        { keys: ["?"], label: "開啟／關閉快捷鍵總表" },
      ],
    },
  ];
  return (
    <div
      className="shortcuts-overlay"
      data-testid="shortcuts-dialog"
      role="dialog"
      aria-modal="true"
      aria-label="快捷鍵總表"
      onClick={(e) => {
        if (e.target === e.currentTarget) props.onClose();
      }}
    >
      <div className="shortcuts-dialog">
        <div className="shortcuts-dialog-head">
          <h2 style={{ ...theme.font.heading3, margin: 0, fontWeight: theme.weight.semibold }}>快捷鍵總表</h2>
          <button type="button" className="ui-pill" onClick={props.onClose} aria-label="關閉快捷鍵總表">
            關閉 <kbd className="kbd">Esc</kbd>
          </button>
        </div>
        <div className="shortcuts-grid">
          {groups.map((g) => (
            <div key={g.title} className="shortcuts-group">
              <div className="shortcuts-group-title">{g.title}</div>
              <ul className="shortcuts-list">
                {g.items.map((it) => (
                  <li key={it.label} className="shortcuts-item">
                    <span className="shortcuts-item-label">{it.label}</span>
                    <span className="shortcuts-item-keys">
                      {it.keys.map((k) => (
                        <kbd key={k} className="kbd">
                          {k}
                        </kbd>
                      ))}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function Action(props: {
  label: string;
  kbd?: string;
  onClick: () => void;
  primary?: boolean;
  disabled?: boolean;
}): JSX.Element {
  return (
    <button
      type="button"
      onClick={props.onClick}
      disabled={props.disabled}
      className={"ui-btn" + (props.primary ? " ui-btn-primary" : "")}
    >
      <span>{props.label}</span>
      {props.kbd ? (
        <kbd className={"kbd" + (props.primary ? " kbd-on-primary" : "")}>{props.kbd}</kbd>
      ) : null}
    </button>
  );
}

function KeyboardChart(props: {
  activeKeys?: Set<string>;
  stepMap?: Map<string, number[]>;
  stepKind?: "hint" | "ok" | "bad";
  compact?: boolean;
}): JSX.Element {
  const theme = useGrokTheme();
  return (
    <div className={"kb-chart-wrap" + (props.compact ? " is-compact" : "")} data-testid="keyboard-chart">
      {KB_ROWS.map((row, i) => (
        <div
          key={i}
          className="kb-chart-row"
          style={{
            paddingLeft: i === 1 ? 10 : i === 2 ? 22 : 0,
            paddingRight: i === 1 ? 10 : i === 2 ? 22 : 0,
          }}
        >
          {row.map((k) => {
            const steps = props.stepMap?.get(k);
            const hasStep = steps != null && steps.length > 0;
            const isActive = props.activeKeys?.has(k) ?? false;
            const cls =
              "kb-chart-key" +
              (isActive ? " is-active" : "") +
              (hasStep ? " is-step is-step-" + (props.stepKind ?? "hint") : "");
            return (
              <div key={k} className={cls} data-key={k}>
                {hasStep ? (
                  <span className="kb-step-badge" data-testid={"kb-step-" + k}>
                    {steps.join("·")}
                  </span>
                ) : null}
                <div className="kb-chart-letter">{up(k)}</div>
                <div className="kb-chart-roots">{KEY_REPS[k]}</div>
              </div>
            );
          })}
        </div>
      ))}
      {props.compact ? null : (
        <div className="kb-chart-row">
          {PUNCT.map((p) => (
            <div key={p.key} className="kb-chart-key">
              <div className="kb-chart-letter">
                {p.key} {p.label}
              </div>
              <div className="kb-chart-roots">{p.note}</div>
            </div>
          ))}
        </div>
      )}
      <p style={{ ...theme.font.caption, color: theme.text.tertiary, margin: 0 }}>
        {props.compact
          ? "打字時會同步標亮按鍵；按「提示」或答完題會標出 ①②③ 拆碼順序。"
          : "字根總表來自行易官網；每鍵只列常用代表字根。逗號、句點、引號鍵主要用來打標點符號，不在字根練習裡出題。"}
      </p>
    </div>
  );
}

function ShortCodeChart(props: { items: CharItem[]; tier: ShortTier }): JSX.Element {
  const theme = useGrokTheme();
  const sorted = useMemo(() => {
    const list = props.items.slice();
    if (props.tier === "one") {
      list.sort((a, b) => (shortCodesOf(a)[0] ?? "").localeCompare(shortCodesOf(b)[0] ?? "") || a.r - b.r);
    }
    return list;
  }, [props.items, props.tier]);
  return (
    <div data-testid="short-table" style={{ display: "flex", flexDirection: "column", gap: 10, width: "100%", minWidth: 0 }}>
      <p style={{ ...theme.font.caption, color: theme.text.secondary, margin: 0 }}>
        {shortTierTitle(props.tier, sorted.length)} · 粗體為簡碼，下方為全碼
      </p>
      <div className="short-table-scroll">
        <div className="short-table-grid">
          {sorted.map((item) => {
            const sc = shortCodesOf(item).map(up).join("／");
            const fc = fullCodesOf(item).map(up).join("／");
            const ruleTag = props.tier !== "one" ? shortMemoryRuleHint(item)?.split(" · ")[0] : null;
            return (
              <div key={item.c} className="short-table-card">
                <div className="short-table-char">{item.c}</div>
                <div className="short-table-code" style={{ color: theme.text.accent }}>{sc}</div>
                {fc ? (
                  <div className="short-table-full" style={{ color: theme.text.secondary }}>{fc}</div>
                ) : null}
                {ruleTag ? (
                  <div className="short-table-rule" style={{ color: theme.text.tertiary }}>{ruleTag}</div>
                ) : null}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export default function App(): JSX.Element {
  const {
    theme,
    themeId,
    colorMode,
    glyphFont,
    glyphSize,
    setThemeId,
    setColorMode,
    setGlyphFont,
    setGlyphSize,
    clearPreview,
  } = useThemeControl();
  const [themeOpen, setThemeOpen] = useState<boolean>(false);
  const [zenMode, setZenMode] = useState<boolean>(false);
  const [animTick, setAnimTick] = useState<number>(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const timerRef = useRef<number | null>(null);

  const [mode, setMode] = useState<Mode>("arena");
  const [rootDir, setRootDir] = useState<RootDir>("forward");
  const [rootCat, setRootCat] = useState<RootFilterCat>("all");
  const [diff, setDiff] = useState<Diff>(100);
  const [shortTier, setShortTier] = useState<ShortTier>("one");
  const [shortGroup, setShortGroup] = useState<ShortMemoryGroup>("all");
  const [review, setReview] = useState<boolean>(false);
  const [showKb, setShowKb] = useState<boolean>(false);
  const [showShortTable, setShowShortTable] = useState<boolean>(false);
  const [showMissed, setShowMissed] = useState<boolean>(false);
  const isMobile = useIsMobile();
  const isTouch = useIsTouch();
  const [showSettings, setShowSettings] = useState<boolean>(false);
  const [autoNext, setAutoNext] = useState<boolean>(() =>
    loadAutoNext(false),
  );
  const [dailyGoal, setDailyGoal] = useState<number>(() => loadDailyGoal());
  const [soundOn, setSoundOn] = useState<boolean>(() => loadSoundOn());
  const [hapticOn, setHapticOn] = useState<boolean>(() => loadHapticOn());
  const [comboFx, setComboFx] = useState<boolean>(() => loadComboFx());
  const [comboState, setComboState] = useState<ComboState>(() => createComboState(loadBestCombo()));
  const comboStateRef = useRef<ComboState>(comboState);
  const [comboMeta, setComboMeta] = useState<{ broken: boolean; prevCombo: number; isNewBest: boolean }>({
    broken: false,
    prevCombo: 0,
    isNewBest: false,
  });
  const comboBreakTimerRef = useRef<number | null>(null);
  const [drawOrder, setDrawOrder] = useState<DrawOrder>(() => loadDrawOrder());
  const [shortcutsOpen, setShortcutsOpen] = useState<boolean>(false);
  const [rpgState, setRpgState] = useState<RpgState>(() => loadRpgState(safeGetItem));
  const rpgRef = useRef<RpgState>(rpgState);
  const [rpgCapsuleOn, setRpgCapsuleOn] = useState<boolean>(() => loadRpgCapsuleVisible(safeGetItem));
  const [showRpg, setShowRpg] = useState<boolean>(false);
  const [rpgPulse, setRpgPulse] = useState<boolean>(false);
  const rpgPulseTimerRef = useRef<number | null>(null);
  const [comboBurst, setComboBurst] = useState<{ value: number; tick: number } | null>(null);
  const comboTimerRef = useRef<number | null>(null);
  const [pickedId, setPickedId] = useState<string | null>(null);
  const autoNextRef = useRef<number | null>(null);
  const charBag = useRef<DrawBag>(loadBagFromStorage(safeGetItem, "chars"));
  const shortBag = useRef<DrawBag>(loadBagFromStorage(safeGetItem, "short"));
  const rootBag = useRef<DrawBag>(loadBagFromStorage(safeGetItem, "roots"));
  const deviceIdRef = useRef<string>("");
  if (!deviceIdRef.current) {
    deviceIdRef.current = getOrCreateDeviceId(safeGetItem, safeSetItem);
  }
  const prevFilterRef = useRef({ rootCat, diff, shortTier, shortGroup, review, drawOrder });

  const [rootQ, setRootQ] = useState<RootItem | null>(null);
  const [choices, setChoices] = useState<RootItem[]>([]);
  const [charQ, setCharQ] = useState<CharItem | null>(null);
  const [typed, setTyped] = useState<string>("");
  const [hintOn, setHintOn] = useState<boolean>(false);
  const [verdict, setVerdict] = useState<Verdict>("idle");
  const [usedSelect, setUsedSelect] = useState<boolean>(false);
  const [shortGrade, setShortGrade] = useState<ShortGradeResult | null>(null);
  const [articleActive, setArticleActive] = useState<{ code: string; hintOn: boolean; bad: boolean; typed: string }>({
    code: "",
    hintOn: false,
    bad: false,
    typed: "",
  });
  const latestActiveRef = useRef<{ code: string; hintOn: boolean; bad: boolean; typed: string }>({
    code: "",
    hintOn: false,
    bad: false,
    typed: "",
  });
  const showKbRef = useRef<boolean>(showKb);
  showKbRef.current = showKb;
  const handleActiveChange = useCallback(
    (next: { code: string; hintOn: boolean; bad: boolean; typed: string }): void => {
      const prev = latestActiveRef.current;
      if (
        prev.code === next.code &&
        prev.hintOn === next.hintOn &&
        prev.bad === next.bad &&
        prev.typed === next.typed
      ) {
        return;
      }
      latestActiveRef.current = next;
      if (!showKbRef.current) return;
      startTransition(() => {
        setArticleActive(next);
      });
    },
    [],
  );
  useEffect(() => {
    if (showKb) {
      setArticleActive(latestActiveRef.current);
    }
  }, [showKb]);

  const saved = useMemo(() => loadStats(), []);
  const [ok, setOk] = useState<number>(saved.ok);
  const [tried, setTried] = useState<number>(saved.tried);
  const [streak, setStreak] = useState<number>(saved.streak);
  const [missChars, setMissChars] = useState<Record<string, number>>(saved.missChars);
  const [missRoots, setMissRoots] = useState<Record<string, number>>(saved.missRoots);
  const [history, setHistory] = useState<HistoryStore>(() =>
    loadHistoryFromStorage((k) => {
      try {
        return localStorage.getItem(k);
      } catch {
        return null;
      }
    }),
  );
  const [bests, setBests] = useState<PersonalBests>(() =>
    loadBestsFromStorage((k) => {
      try {
        return localStorage.getItem(k);
      } catch {
        return null;
      }
    }),
  );
  const bestsRef = useRef<PersonalBests>(bests);
  bestsRef.current = bests;
  const [wordbook, setWordbook] = useState<string[]>(() =>
    loadWordbookFromStorage((k) => {
      try {
        return localStorage.getItem(k);
      } catch {
        return null;
      }
    }),
  );
  const [wordbookPracticeTick, setWordbookPracticeTick] = useState<number>(0);
  const [graduatedBanner, setGraduatedBanner] = useState<string | null>(null);
  const [lookupPrefill, setLookupPrefill] = useState<{ text: string; tick: number }>({ text: "", tick: 0 });
  const [timedRunSummary, setTimedRunSummary] = useState<{ isNewBest: boolean; prevBest: TimedRecord | null } | null>(
    null,
  );
  const timedRecordedRef = useRef<boolean>(false);
  const qStartedAt = useRef<number>(Date.now());

  const [phase, setPhase] = useState<TimedPhase>("idle");
  const [left, setLeft] = useState<number>(60);
  const [tOk, setTOk] = useState<number>(0);
  const [tTried, setTTried] = useState<number>(0);

  const wordbookSet = useMemo(() => new Set(wordbook), [wordbook]);
  const charPrimaryCode = useMemo(() => {
    const map: Record<string, string> = Object.create(null);
    for (const item of CHARS) {
      if (!item.k.length) continue;
      let best = item.k[0];
      for (const code of item.k) {
        if (code.length < best.length) best = code;
      }
      map[item.c] = best;
    }
    return map;
  }, []);

  const pool = useMemo(
    () => selectCharPool(CHARS, diff, review, missChars),
    [diff, review, missChars],
  );

  const allShortPool = useMemo(() => filterShortPool(CHARS, "all"), []);
  const baseShortPool = useMemo(
    () => filterShortByTierAndGroup(CHARS, shortTier, shortGroup),
    [shortTier, shortGroup],
  );
  const shortGroupCounts = useMemo(() => {
    const counts = {} as Record<ShortMemoryGroup, number>;
    for (const g of SHORT_MEMORY_GROUPS) {
      counts[g.v] = shortTier === "one" ? 0 : filterShortByTierAndGroup(CHARS, shortTier, g.v).length;
    }
    return counts;
  }, [shortTier]);
  const shortPool = useMemo(
    () => selectShortPool(allShortPool, baseShortPool, review, missChars),
    [allShortPool, baseShortPool, review, missChars],
  );
  const handleArenaRecord = useCallback(
    (update: Parameters<typeof recordArenaProgress>[1]) => {
      setBests((prev) => {
        const next = recordArenaProgress(prev, update);
        bestsRef.current = next;
        return next;
      });
    },
    [],
  );
  const hasWeakShort = useMemo(
    () => allShortPool.some((x) => (missChars[x.c] ?? 0) > 0),
    [allShortPool, missChars],
  );
  const hasWeakTopChars = useMemo(
    () => CHARS.some((c) => (missChars[c.c] ?? 0) > 0),
    [missChars],
  );
  const allShortSet = useMemo(() => new Set(allShortPool.map((x) => x.c)), [allShortPool]);

  const rootCatCounts = useMemo(() => {
    const counts = {} as Record<RootFilterCat, number>;
    for (const c of ROOT_FILTER_CATS) {
      counts[c] = filterRootsByCategory(ROOTS, c).length;
    }
    return counts;
  }, []);

  const baseRootPool = useMemo(() => filterRootsByCategory(ROOTS, rootCat), [rootCat]);
  const rootPool = useMemo(() => {
    if (!review) return baseRootPool;
    return baseRootPool.filter((x) => (missRoots[rootId(x)] ?? 0) > 0);
  }, [baseRootPool, review, missRoots]);

  const poolRef = useRef(pool);
  poolRef.current = pool;
  const shortPoolRef = useRef(shortPool);
  shortPoolRef.current = shortPool;
  const rootPoolRef = useRef(rootPool);
  rootPoolRef.current = rootPool;

  const missedCharList = useMemo(() => topMissed(missChars, 8), [missChars]);
  const missedShortList = useMemo(
    () => topMissed(missChars, 200).filter((x) => allShortSet.has(x.id)).slice(0, 8),
    [missChars, allShortSet],
  );
  const missedRootList = useMemo(() => topMissed(missRoots, 8), [missRoots]);

  function focusInput(): void {
    const el = inputRef.current;
    if (!el) return;
    el.focus();
    el.select();
  }

  function clearAutoNext(): void {
    if (autoNextRef.current != null) {
      window.clearTimeout(autoNextRef.current);
      autoNextRef.current = null;
    }
  }

  function scheduleAutoNext(go: () => void): void {
    clearAutoNext();
    autoNextRef.current = window.setTimeout(() => {
      autoNextRef.current = null;
      go();
    }, 600);
  }

  function nextRoot(): void {
    clearAutoNext();
    setGraduatedBanner(null);
    setPickedId(null);
    const item = drawFromBag(rootBag.current, rootPoolRef.current, rootId);
    saveBagToStorage(safeSetItem, safeGetItem, "roots", rootBag.current);
    setRootQ(item);
    setTyped("");
    setHintOn(false);
    setVerdict("idle");
    qStartedAt.current = Date.now();
    if (item && rootDir === "reverse") {
      setChoices(pickReverseChoices(item, ROOTS, 4, Math.random, { preferConfusable: rootCat === "易混" }));
    } else {
      setChoices([]);
    }
  }

  function nextChar(): void {
    clearAutoNext();
    setGraduatedBanner(null);
    // Review mode and default random mode use plain shuffle-bag; weighted mode prioritizes frequent chars.
    const item = drawFromBag(
      charBag.current,
      poolRef.current,
      (x) => x.c,
      review || drawOrder === "random" ? undefined : { weightOf: charWeight },
    );
    saveBagToStorage(safeSetItem, safeGetItem, "chars", charBag.current);
    setCharQ(item);
    setTyped("");
    setHintOn(false);
    setVerdict("idle");
    setUsedSelect(false);
    qStartedAt.current = Date.now();
  }

  function nextShort(): void {
    clearAutoNext();
    setGraduatedBanner(null);
    // 1-key short codes, review mode, and random mode use plain shuffle-bag; higher tiers in weighted mode use charWeight.
    const item = drawFromBag(
      shortBag.current,
      shortPoolRef.current,
      (x) => x.c,
      review || shortTier === "one" || drawOrder === "random" ? undefined : { weightOf: charWeight },
    );
    saveBagToStorage(safeSetItem, safeGetItem, "short", shortBag.current);
    setCharQ(item);
    setTyped("");
    setHintOn(false);
    setVerdict("idle");
    setUsedSelect(false);
    setShortGrade(null);
    qStartedAt.current = Date.now();
  }

  useEffect(() => {
    const prev = prevFilterRef.current;
    if (prev.rootCat !== rootCat || prev.review !== review) {
      rootBag.current.ids = [];
    }
    if (prev.diff !== diff || prev.review !== review || prev.drawOrder !== drawOrder) {
      charBag.current.ids = [];
    }
    if (
      prev.shortTier !== shortTier ||
      prev.shortGroup !== shortGroup ||
      prev.review !== review ||
      prev.drawOrder !== drawOrder
    ) {
      shortBag.current.ids = [];
    }
    prevFilterRef.current = { rootCat, diff, shortTier, shortGroup, review, drawOrder };
    if (mode === "roots") nextRoot();
    else if (mode === "chars") nextChar();
    else if (mode === "short") nextShort();
    else if (phase !== "run") {
      setCharQ(null);
      setVerdict("idle");
      setTyped("");
      setShortGrade(null);
    }
    setHintOn(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, rootDir, rootCat, diff, shortTier, shortGroup, review, drawOrder]);

  useEffect(() => {
    if (isMobile || themeOpen || shortcutsOpen) return;
    if (mode === "arena" || mode === "article" || mode === "phrases" || mode === "fun" || mode === "lookup" || mode === "history") return;
    if (mode === "timed" && phase !== "run") return;
    const t = window.setTimeout(() => focusInput(), 40);
    return () => window.clearTimeout(t);
  }, [mode, rootQ, charQ, phase, rootDir, shortTier, shortGroup, verdict, isMobile, themeOpen, shortcutsOpen]);

  useEffect(() => {
    return () => {
      if (timerRef.current != null) window.clearInterval(timerRef.current);
      if (autoNextRef.current != null) window.clearTimeout(autoNextRef.current);
    };
  }, []);

  useEffect(() => {
    localStorage.setItem(AUTO_NEXT_KEY, autoNext ? "1" : "0");
  }, [autoNext]);

  useEffect(() => {
    if (isMobile || mode === "lookup" || mode === "history") {
      setZenMode(false);
    }
  }, [isMobile, mode]);

  useEffect(() => {
    try {
      localStorage.setItem(DAILY_GOAL_KEY, String(dailyGoal));
    } catch {
      /* ignore quota / private mode */
    }
  }, [dailyGoal]);

  useEffect(() => {
    setAudioEnabled(soundOn);
    try {
      localStorage.setItem(SOUND_KEY, soundOn ? "1" : "0");
    } catch {
      /* ignore quota / private mode */
    }
  }, [soundOn]);

  useEffect(() => {
    setHapticEnabled(hapticOn);
  }, [hapticOn]);

  useEffect(() => {
    if (!soundOn) return;
    const onGesture = () => unlockAudio();
    const onVisibility = () => {
      if (document.visibilityState === "visible") unlockAudio();
    };
    window.addEventListener("pointerdown", onGesture, { capture: true, passive: true });
    window.addEventListener("touchstart", onGesture, { capture: true, passive: true });
    window.addEventListener("keydown", onGesture, { capture: true, passive: true });
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("pointerdown", onGesture, { capture: true });
      window.removeEventListener("touchstart", onGesture, { capture: true });
      window.removeEventListener("keydown", onGesture, { capture: true });
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [soundOn]);

  useEffect(() => {
    saveComboFx(comboFx);
  }, [comboFx]);

  useEffect(() => {
    saveBestCombo(comboState.bestCombo);
  }, [comboState.bestCombo]);

  useEffect(() => {
    rpgRef.current = rpgState;
    saveRpgState(safeSetItem, rpgState);
  }, [rpgState]);

  useEffect(() => {
    saveRpgCapsuleVisible(safeSetItem, rpgCapsuleOn);
  }, [rpgCapsuleOn]);

  useEffect(() => {
    return () => {
      if (comboBreakTimerRef.current != null) window.clearTimeout(comboBreakTimerRef.current);
      if (rpgPulseTimerRef.current != null) window.clearTimeout(rpgPulseTimerRef.current);
    };
  }, []);

  useEffect(() => {
    safeSetItem(DRAW_ORDER_KEY, drawOrder);
  }, [drawOrder]);

  useEffect(() => {
    try {
      saveBestsToStorage((k, v) => localStorage.setItem(k, v), bests);
    } catch {
      /* ignore quota / private mode */
    }
  }, [bests]);

  useEffect(() => {
    try {
      saveWordbookToStorage((k, v) => localStorage.setItem(k, v), wordbook);
    } catch {
      /* ignore quota / private mode */
    }
  }, [wordbook]);

  useEffect(() => {
    return () => {
      if (comboTimerRef.current != null) window.clearTimeout(comboTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (mode === "timed" && phase === "over" && !timedRecordedRef.current) {
      timedRecordedRef.current = true;
      const res = recordTimedRun(bests, { score: tOk, tried: tTried, diff, date: localDate() });
      setBests(res.bests);
      setTimedRunSummary({ isNewBest: res.isNewBest, prevBest: res.prevBest });
      if (res.isNewBest && soundOn) playFanfareSound();
    }
  }, [mode, phase, tOk, tTried, diff, bests, soundOn]);

  useEffect(() => {
    const root = document.documentElement;
    if (isMobile) root.classList.add("mobile-practice");
    else root.classList.remove("mobile-practice");
    return () => root.classList.remove("mobile-practice");
  }, [isMobile]);

  useEffect(() => {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ ok, tried, streak, missChars, missRoots }),
    );
  }, [ok, tried, streak, missChars, missRoots]);

  useEffect(() => {
    try {
      saveHistoryToStorage((k, v) => localStorage.setItem(k, v), history);
    } catch {
      /* ignore quota / private mode */
    }
  }, [history]);

  function clearRecords(): void {
    if (!window.confirm("會清除累計成績、錯字紀錄，以及每天的練習歷程。確定嗎？")) return;
    setOk(0);
    setTried(0);
    setStreak(0);
    setMissChars({});
    setMissRoots({});
    setGraduatedBanner(null);
    setHistory(emptyHistory());
    setBests(emptyBests());
    setTimedRunSummary(null);
    setReview(false);
    const clearedCombo = resetCurrentCombo(comboStateRef.current, true);
    comboStateRef.current = clearedCombo;
    setComboState(clearedCombo);
    setComboMeta({ broken: false, prevCombo: 0, isNewBest: false });
    if (comboBreakTimerRef.current != null) {
      window.clearTimeout(comboBreakTimerRef.current);
      comboBreakTimerRef.current = null;
    }
    charBag.current = createBag();
    shortBag.current = createBag();
    rootBag.current = createBag();
    try {
      localStorage.removeItem(STORAGE_KEY);
      localStorage.removeItem(HISTORY_KEY);
      localStorage.removeItem(BESTS_KEY);
      localStorage.removeItem(DRAW_BAGS_KEY);
      localStorage.removeItem(BEST_COMBO_KEY);
    } catch {
      /* ignore */
    }
  }

  function noteAttempt(kind: DrillMode, correct: boolean): void {
    const now = Date.now();
    const ms = clipMs(now - (qStartedAt.current || now));
    setHistory((h) => recordAttempt(h, kind, { tried: 1, ok: correct ? 1 : 0, ms }, localDate(), deviceIdRef.current));
    qStartedAt.current = now;
  }

  function importBackup(data: BackupFile, how: ImportMode): void {
    const next = applyBackup(
      {
        stats: { ok, tried, streak, missChars, missRoots },
        history,
        settings: {
          autoNext,
          theme: themeId,
          colorMode,
          dailyGoal,
          sound: soundOn,
          comboFx,
          drawOrder,
          glyphFont,
          glyphSize,
        },
        bests,
        wordbook,
        bestCombo: comboStateRef.current.bestCombo,
        rpg: rpgRef.current,
      },
      data,
      how,
    );
    setOk(next.stats.ok);
    setTried(next.stats.tried);
    setStreak(next.stats.streak);
    setMissChars(next.stats.missChars);
    setMissRoots(next.stats.missRoots);
    setHistory(next.history);
    setBests(next.bests);
    setWordbook(next.wordbook);
    if (next.rpg !== undefined) {
      rpgRef.current = next.rpg;
      setRpgState(next.rpg);
    }
    const updatedCombo: ComboState = { ...comboStateRef.current, bestCombo: next.bestCombo };
    comboStateRef.current = updatedCombo;
    setComboState(updatedCombo);
    if (how === "replace") {
      setAutoNext(next.settings.autoNext);
      if (isThemeId(next.settings.theme)) setThemeId(next.settings.theme);
      if (isColorMode(next.settings.colorMode)) setColorMode(next.settings.colorMode);
      const g = sanitizeDailyGoal(next.settings.dailyGoal);
      if (g != null) setDailyGoal(g);
      if (typeof next.settings.sound === "boolean") setSoundOn(next.settings.sound);
      if (typeof next.settings.comboFx === "boolean") setComboFx(next.settings.comboFx);
      if (next.settings.drawOrder === "random" || next.settings.drawOrder === "weighted") {
        setDrawOrder(next.settings.drawOrder);
      }
      if (isGlyphFont(next.settings.glyphFont)) setGlyphFont(next.settings.glyphFont);
      if (isGlyphSize(next.settings.glyphSize)) setGlyphSize(next.settings.glyphSize);
      if (typeof next.settings.rpgCapsule === "boolean") setRpgCapsuleOn(next.settings.rpgCapsule);
    }
  }

  function commitRpg(next: RpgState): void {
    rpgRef.current = next;
    setRpgState(next);
  }

  function pulseRpgCapsule(): void {
    setRpgPulse(true);
    if (rpgPulseTimerRef.current != null) window.clearTimeout(rpgPulseTimerRef.current);
    rpgPulseTimerRef.current = window.setTimeout(() => {
      setRpgPulse(false);
      rpgPulseTimerRef.current = null;
    }, 520);
  }

  function triggerRpgHit(drillMode: DrillMode, opts?: { weakGraduated?: boolean }): void {
    const res = applyTypingHit(rpgRef.current, {
      mode: drillMode,
      comboTier: comboStateRef.current.tier,
      weakGraduated: opts?.weakGraduated,
    });
    commitRpg(res.state);
    if (res.event.killed || res.event.levelUps > 0 || res.event.weakChest || res.event.enteredBossDoor) {
      pulseRpgCapsule();
    }
    if (soundOn && res.event.levelUps > 0) {
      playRpgLevelUpSound();
    }
  }

  function resetComboOnly(): void {
    const next = resetCurrentCombo(comboStateRef.current);
    comboStateRef.current = next;
    setComboState(next);
    setComboMeta({ broken: false, prevCombo: 0, isNewBest: false });
    if (comboBreakTimerRef.current != null) {
      window.clearTimeout(comboBreakTimerRef.current);
      comboBreakTimerRef.current = null;
    }
  }

  function recordComboHit(correct: boolean): void {
    const res = applyComboHit(comboStateRef.current, correct);
    comboStateRef.current = res.state;
    setComboState(res.state);
    if (comboBreakTimerRef.current != null) {
      window.clearTimeout(comboBreakTimerRef.current);
      comboBreakTimerRef.current = null;
    }
    if (res.broken) {
      setComboMeta({ broken: true, prevCombo: res.prevCombo, isNewBest: false });
      comboBreakTimerRef.current = window.setTimeout(() => {
        setComboMeta((m) => ({ ...m, broken: false }));
        comboBreakTimerRef.current = null;
      }, 600);
    } else {
      setComboMeta({ broken: false, prevCombo: res.prevCombo, isNewBest: res.isNewBest });
    }
    if (!soundOn) return;
    if (comboFx) {
      if (correct) {
        if (res.enteredFever || res.milestone != null) {
          playFeverTriggerSound();
        } else {
          playComboHitSound(res.state.combo, res.state.tier);
        }
      } else if (res.broken) {
        playComboBreakSound();
      } else {
        playBadSound();
      }
    } else {
      if (correct) playOkSound();
      else playBadSound();
    }
  }

  function handleRainFinish(run: { score: number; wave: number; hits: number }): boolean {
    const res = recordRainRun(bestsRef.current, { ...run, date: localDate() });
    if (res.isNewBest) {
      bestsRef.current = res.bests;
      setBests(res.bests);
      if (soundOn) playFanfareSound();
    }
    return res.isNewBest;
  }

  function handleDailyFinish(run: DailyRunRecord): {
    recorded: boolean;
    alreadyDone: boolean;
    streak: number;
    bestStreak: number;
    isNewBestStreak: boolean;
  } {
    const res = recordDailyRun(bestsRef.current, run);
    if (res.recorded) {
      bestsRef.current = res.bests;
      setBests(res.bests);
      const chestRes = grantDailyRewardChest(rpgRef.current, run.date);
      if (chestRes.granted) {
        commitRpg(chestRes.state);
        pulseRpgCapsule();
      }
      if (soundOn) playFanfareSound();
    }
    return {
      recorded: res.recorded,
      alreadyDone: res.alreadyDone,
      streak: res.streak,
      bestStreak: res.bestStreak,
      isNewBestStreak: res.isNewBestStreak,
    };
  }

  function toggleSound(): void {
    const next = !soundOn;
    setAudioEnabled(next);
    setSoundOn(next);
    if (next) {
      unlockAudio();
      playOkSound();
    }
  }

  function cycleDailyGoal(): void {
    const idx = DAILY_GOAL_OPTIONS.indexOf(dailyGoal as (typeof DAILY_GOAL_OPTIONS)[number]);
    const next = DAILY_GOAL_OPTIONS[(idx + 1) % DAILY_GOAL_OPTIONS.length];
    setDailyGoal(next);
  }

  function startWeakReview(): void {
    const hasCurrentWeak =
      mode === "roots"
        ? Object.keys(missRoots).length > 0
        : mode === "short"
          ? hasWeakShort
          : mode === "chars"
            ? hasWeakTopChars
            : false;
    if (hasCurrentWeak) {
      if (
        mode === "roots" &&
        rootCat !== "all" &&
        !baseRootPool.some((x) => (missRoots[rootId(x)] ?? 0) > 0)
      ) {
        setRootCat("all");
      }
      setReview(true);
      return;
    }
    if (hasWeakTopChars) {
      if (mode !== "chars") resetComboOnly();
      setMode("chars");
      setShortGrade(null);
      setShowShortTable(false);
      setPhase("idle");
      setReview(true);
    } else if (Object.keys(missRoots).length > 0) {
      if (mode !== "roots") resetComboOnly();
      setMode("roots");
      if (rootCat !== "all" && !baseRootPool.some((x) => (missRoots[rootId(x)] ?? 0) > 0)) {
        setRootCat("all");
      }
      setShortGrade(null);
      setShowShortTable(false);
      setPhase("idle");
      setReview(true);
    } else if (Object.keys(missChars).length > 0) {
      try {
        localStorage.setItem("boshiamy-arena-track-v1", "weak");
      } catch {
        /* ignore storage errors */
      }
      switchMode("arena");
    }
  }

  function toggleWordbook(ch: string): void {
    setWordbook((w) => toggleWordbookChar(w, ch).next);
  }
  function addWordbookMany(chars: string[]): void {
    setWordbook((w) => addWordbookChars(w, chars).next);
  }
  function openLookupFor(text: string): void {
    const trimmed = text.trim();
    setShowSettings(false);
    setShowKb(false);
    setShowShortTable(false);
    setReview(false);
    setShortGrade(null);
    setGraduatedBanner(null);
    setPhase("idle");
    if (mode !== "lookup") resetComboOnly();
    setMode("lookup");
    if (trimmed) {
      setLookupPrefill((p) => ({ text: trimmed, tick: p.tick + 1 }));
    }
  }

  function markMissChar(ch: string): void {
    setMissChars((m) => ({ ...m, [ch]: (m[ch] ?? 0) + 1 }));
  }
  function markMissRoot(r: RootItem): void {
    const id = rootId(r);
    setMissRoots((m) => ({ ...m, [id]: (m[id] ?? 0) + 1 }));
  }
  function decayMissChar(ch: string, showGraduated = false): boolean {
    const preview = decayMissMap(missChars, ch);
    if (showGraduated && preview.graduated) {
      setGraduatedBanner("✓ 已移出弱點");
    }
    if (preview.decayed) {
      setMissChars((m) => decayMissMap(m, ch).next);
    }
    return preview.graduated;
  }
  function decayMissRoot(r: RootItem, showGraduated = false): boolean {
    const id = rootId(r);
    const preview = decayMissMap(missRoots, id);
    if (showGraduated && preview.graduated) {
      setGraduatedBanner("✓ 已移出弱點");
    }
    if (preview.decayed) {
      setMissRoots((m) => decayMissMap(m, id).next);
    }
    return preview.graduated;
  }

  function grade(correct: boolean): void {
    setAnimTick((n) => n + 1);
    setTried((n) => n + 1);
    if (correct) {
      const nextStreak = streak + 1;
      setOk((n) => n + 1);
      setStreak(nextStreak);
      setVerdict("ok");
      if (comboFx && isComboMilestone(nextStreak)) {
        setComboBurst({ value: nextStreak, tick: Date.now() });
        if (comboTimerRef.current != null) window.clearTimeout(comboTimerRef.current);
        comboTimerRef.current = window.setTimeout(() => setComboBurst(null), 1400);
      }
    } else {
      setStreak(0);
      setVerdict("bad");
    }
    recordComboHit(correct);
  }

  function submitRoot(raw: string): void {
    if (!rootQ || verdict !== "idle") return;
    const key = raw.trim().toLowerCase();
    if (!key) return;
    setGraduatedBanner(null);
    const good = key === rootQ.key;
    grade(good);
    noteAttempt("roots", good);
    if (good) {
      const graduated = decayMissRoot(rootQ, true);
      triggerRpgHit("roots", { weakGraduated: graduated });
    } else markMissRoot(rootQ);
    if (good && autoNext) scheduleAutoNext(() => nextRoot());
  }

  function submitChar(raw: string, timed: boolean): void {
    if (!charQ || verdict !== "idle") return;
    const code = raw.trim().toLowerCase();
    if (!code) return;
    setGraduatedBanner(null);
    const firsts = charQ.k;
    const extras = charQ.a ?? [];
    const goodFirst = firsts.indexOf(code) >= 0;
    const goodExtra = extras.indexOf(code) >= 0;
    const good = goodFirst || goodExtra;
    if (timed) {
      setTTried((n) => n + 1);
      if (good) setTOk((n) => n + 1);
    }
    grade(good);
    noteAttempt(timed ? "timed" : "chars", good);
    setUsedSelect(goodExtra && !goodFirst);
    if (good) {
      const graduated = decayMissChar(charQ.c, !timed);
      triggerRpgHit(timed ? "timed" : "chars", { weakGraduated: graduated });
    } else markMissChar(charQ.c);
    if (timed) {
      window.setTimeout(() => {
        setVerdict("idle");
        nextChar();
      }, good ? 450 : 900);
    } else if (good && autoNext) {
      scheduleAutoNext(() => nextChar());
    }
  }

  function submitShort(raw: string): void {
    if (!charQ || verdict !== "idle") return;
    if (!raw.trim()) return;
    setGraduatedBanner(null);
    const res = gradeShortAnswer(charQ, raw);
    grade(res.ok);
    noteAttempt("short", res.ok);
    setShortGrade(res);
    setUsedSelect(res.kind === "select");
    if (res.ok) {
      const graduated = decayMissChar(charQ.c, true);
      triggerRpgHit("short", { weakGraduated: graduated });
    } else markMissChar(charQ.c);
    if (res.ok && autoNext) {
      scheduleAutoNext(() => nextShort());
    }
  }

  function startTimed(): void {
    if (timerRef.current != null) window.clearInterval(timerRef.current);
    timedRecordedRef.current = false;
    setTimedRunSummary(null);
    setPhase("run");
    setLeft(60);
    setTOk(0);
    setTTried(0);
    setVerdict("idle");
    setTyped("");
    nextChar();
    timerRef.current = window.setInterval(() => {
      setLeft((s) => {
        if (s <= 1) {
          if (timerRef.current != null) window.clearInterval(timerRef.current);
          timerRef.current = null;
          setPhase("over");
          return 0;
        }
        return s - 1;
      });
    }, 1000);
  }

  function switchMode(v: Mode): void {
    clearAutoNext();
    if (v !== mode) resetComboOnly();
    setMode(v);
    if (v === "lookup" || v === "history") setZenMode(false);
    setReview(false);
    setShortGrade(null);
    setGraduatedBanner(null);
    if (v === "lookup") {
      setLookupPrefill((p) => (p.text ? { ...p, text: "" } : p));
    }
    if (v !== "short") setShowShortTable(false);
    setShowMissed(false);
    if (v !== "timed") setPhase("idle");
  }

  function pickChoice(ch: RootItem): void {
    if (verdict !== "idle" || !rootQ) return;
    setGraduatedBanner(null);
    setPickedId(rootId(ch));
    const good = ch.key === rootQ.key;
    grade(good);
    noteAttempt("roots", good);
    if (good) {
      const graduated = decayMissRoot(rootQ, true);
      triggerRpgHit("roots", { weakGraduated: graduated });
    } else markMissRoot(rootQ);
    if (good && autoNext) scheduleAutoNext(() => nextRoot());
  }

  function typeLetter(letter: string): void {
    if (verdict !== "idle") return;
    if (soundOn) playKeySound();
    const maxLen = mode === "roots" ? 2 : 6;
    setTyped((t) => (t + letter.toLowerCase()).slice(0, maxLen));
  }

  function deleteLetter(): void {
    if (verdict !== "idle") return;
    setTyped((t) => t.slice(0, -1));
  }

  function onEnterLike(): void {
    if (mode === "timed") {
      if (phase !== "run") startTimed();
      else submitChar(typed, true);
      return;
    }
    if (verdict !== "idle") {
      if (mode === "roots") nextRoot();
      else if (mode === "short") nextShort();
      else nextChar();
    } else if (mode === "roots" && rootDir === "forward") submitRoot(typed);
    else if (mode === "short") submitShort(typed);
    else if (mode === "chars") submitChar(typed, false);
  }

  function onSkipLike(): void {
    if (mode === "timed") {
      if (phase === "run") nextChar();
      return;
    }
    if (mode === "roots") nextRoot();
    else if (mode === "short") nextShort();
    else nextChar();
  }

  useEffect(() => {
    const h = (ev: globalThis.KeyboardEvent): void => {
      if (ev.isComposing) return;
      if (showRpg) {
        if (ev.key === "Escape" || (ev.altKey && ev.code === "KeyA")) {
          ev.preventDefault();
          setShowRpg(false);
        }
        return;
      }
      const runTimed = mode === "timed" && phase === "run";
      if (!isMobile && shortcutsOpen && ev.key === "Escape") {
        ev.preventDefault();
        setShortcutsOpen(false);
        return;
      }
      if (!isMobile && themeOpen && ev.key === "Escape") {
        ev.preventDefault();
        clearPreview();
        setThemeOpen(false);
        return;
      }
      if (isMobile && (showSettings || showKb || showShortTable) && ev.key === "Escape") {
        ev.preventDefault();
        setShowSettings(false);
        setShowKb(false);
        setShowShortTable(false);
        return;
      }
      if (ev.altKey) {
        const c = ev.code;
        if (c === "KeyA") {
          ev.preventDefault();
          setShowRpg((o) => !o);
          return;
        }
        if (c === "KeyP" && !isMobile) {
          ev.preventDefault();
          setThemeOpen((o) => {
            if (o) clearPreview();
            return !o;
          });
          return;
        }
        if (c === "KeyZ" && !isMobile) {
          if (mode !== "arena" && mode !== "lookup" && mode !== "history") {
            ev.preventDefault();
            setZenMode((z) => !z);
          }
          return;
        }
        if (c === "KeyM" && !isMobile) {
          ev.preventDefault();
          toggleSound();
          return;
        }
        let hit = true;
        if (c === "Digit0") switchMode("arena");
        else if (c === "Digit1") switchMode("roots");
        else if (c === "Digit2") switchMode("chars");
        else if (c === "Digit3") switchMode("timed");
        else if (c === "Digit4") switchMode("article");
        else if (c === "Digit5") switchMode("lookup");
        else if (c === "Digit6") switchMode("history");
        else if (c === "Digit7") switchMode("short");
        else if (c === "Digit8") switchMode("phrases");
        else if (c === "Digit9") switchMode("fun");
        else if ((mode === "arena" || mode === "article" || mode === "phrases" || mode === "fun" || mode === "lookup" || mode === "history") && c !== "KeyK") hit = false;
        else if (c === "KeyQ") {
          if (mode === "roots") setRootDir("forward");
          else if (mode === "short") {
            if (!review) setShortTier("one");
          } else if (!runTimed && !review) setDiff(100);
        } else if (c === "KeyW") {
          if (mode === "roots") setRootDir("reverse");
          else if (mode === "short") {
            if (!review) setShortTier("two100");
          } else if (!runTimed && !review) setDiff(300);
        } else if (c === "KeyE" || c === "KeyT") {
          if (mode === "roots") hit = false;
          else if (mode === "short") {
            if (!review) setShortTier(c === "KeyE" ? "two300" : "all");
          } else if (!runTimed && !review) setDiff(c === "KeyE" ? 600 : 1000);
        } else if (c === "KeyJ") {
          if (mode === "short") setShowShortTable((s) => !s);
          else hit = false;
        } else if (c === "KeyR") {
          const can =
            mode === "roots"
              ? Object.keys(missRoots).length > 0
              : mode === "short"
                ? hasWeakShort
                : hasWeakTopChars;
          if (review || can) setReview(!review);
        } else if (c === "KeyK") setShowKb((s) => !s);
        else hit = false;
        if (hit) ev.preventDefault();
        return;
      }
      if (ev.metaKey || ev.ctrlKey) return;
      if (!isMobile && ev.key === "?" && mode !== "lookup" && mode !== "arena" && !(ev.target instanceof HTMLTextAreaElement)) {
        ev.preventDefault();
        setShortcutsOpen((o) => !o);
        return;
      }
      if (!isMobile && shortcutsOpen) return;
      // 文章練習、詞彙連打、趣味館與 3D 無雙 handle their own keys; 查碼 is plain text entry (LookupMode).
      if (mode === "arena" || mode === "article" || mode === "phrases" || mode === "fun" || mode === "lookup" || mode === "history") return;
      const k = ev.key;
      if (isMobile) {
        const typing =
          (mode === "roots" && rootDir === "forward") ||
          mode === "chars" ||
          mode === "short" ||
          runTimed;
        const maxLen = mode === "roots" ? 2 : 6;
        if (typing && verdict === "idle" && /^[a-zA-Z]$/.test(k)) {
          ev.preventDefault();
          setTyped((t) => (t + k.toLowerCase()).slice(0, maxLen));
          return;
        }
        if (typing && k === "Backspace") {
          ev.preventDefault();
          setTyped((t) => t.slice(0, -1));
          return;
        }
      }
      const go = k === "Enter" || k === " ";
      if (mode === "timed") {
        if (!runTimed) {
          if (go) {
            ev.preventDefault();
            startTimed();
          }
          return;
        }
        if (go) {
          ev.preventDefault();
          submitChar(typed, true);
        } else if (k === "/") {
          ev.preventDefault();
          if (verdict === "idle") setHintOn(true);
        }
        return;
      }
      if (go) {
        ev.preventDefault();
        if (verdict !== "idle") {
          if (mode === "roots") nextRoot();
          else if (mode === "short") nextShort();
          else nextChar();
        } else if (mode === "roots" && rootDir === "forward") submitRoot(typed);
        else if (mode === "short") submitShort(typed);
        else if (mode === "chars") submitChar(typed, false);
        return;
      }
      if (k === "/") {
        ev.preventDefault();
        if (verdict === "idle") setHintOn(true);
        return;
      }
      if (k === "Escape") {
        ev.preventDefault();
        if (mode === "roots") nextRoot();
        else if (mode === "short") nextShort();
        else nextChar();
        return;
      }
      if (mode === "roots" && rootDir === "reverse" && /^[1-4]$/.test(k)) {
        const ch = choices[Number(k) - 1];
        if (ch) {
          ev.preventDefault();
          pickChoice(ch);
        }
      }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  });

  const busyTimed = mode === "timed" && phase === "run";
  const todayStr = localDate();
  const todayInfo = useMemo(() => todaySummary(history, todayStr, dailyGoal), [history, todayStr, dailyGoal]);
  const streakDays = useMemo(() => practiceStreakDays(history, todayStr), [history, todayStr]);
  const weakCharsCount = useMemo(() => Object.keys(missChars).length, [missChars]);
  const weakRootsCount = useMemo(() => Object.keys(missRoots).length, [missRoots]);
  const totalWeakCount = weakCharsCount + weakRootsCount;
  const canReview =
    mode === "roots"
      ? missedRootList.length > 0
      : mode === "short"
        ? hasWeakShort
        : hasWeakTopChars;

  const activeKeys = useMemo(() => {
    const s = new Set<string>();
    const rawTyped = mode === "article" || mode === "phrases" || mode === "fun" ? articleActive.typed : typed;
    for (const ch of rawTyped.toLowerCase()) {
      if (ch >= "a" && ch <= "z") s.add(ch);
    }
    if (mode === "article" || mode === "phrases" || mode === "fun") {
      if (articleActive.bad) {
        for (const ch of articleActive.code) s.add(ch);
      } else if (articleActive.hintOn && articleActive.code[0]) {
        s.add(articleActive.code[0]);
      }
      return s;
    }
    if (verdict !== "idle") {
      if (mode === "roots" && rootQ) s.add(rootQ.key);
      else if (mode === "short" && charQ) {
        const sc = shortCodesOf(charQ)[0] ?? charQ.k[0];
        for (const ch of sc) s.add(ch);
      } else if (charQ) {
        for (const ch of charQ.k[0]) s.add(ch);
      }
    } else if (hintOn) {
      if (mode === "roots" && rootQ) s.add(rootQ.key);
      else if (mode === "short" && charQ) {
        const sc = shortCodesOf(charQ)[0] ?? charQ.k[0];
        if (sc.length >= 2 && sc[0]) s.add(sc[0]);
      } else if (charQ && charQ.k[0]?.[0]) {
        s.add(charQ.k[0][0]);
      }
    }
    return s;
  }, [typed, verdict, hintOn, mode, rootQ, charQ, articleActive]);

  const kbStepInfo = useMemo(() => {
    const map = new Map<string, number[]>();
    let kind: "hint" | "ok" | "bad" = "hint";
    let seq = "";
    if (mode === "article" || mode === "phrases" || mode === "fun") {
      if (articleActive.bad) {
        seq = articleActive.code;
        kind = "bad";
      } else if (articleActive.hintOn && articleActive.code[0]) {
        seq = articleActive.code[0];
        kind = "hint";
      }
    } else if (verdict !== "idle") {
      kind = verdict === "ok" ? "ok" : "bad";
      if (mode === "roots" && rootQ) seq = rootQ.key;
      else if (mode === "short" && charQ) seq = shortCodesOf(charQ)[0] ?? charQ.k[0];
      else if (charQ) seq = charQ.k[0];
    } else if (hintOn) {
      kind = "hint";
      if (mode === "roots" && rootQ) seq = rootQ.key;
      else if (mode === "short" && charQ) {
        const sc = shortCodesOf(charQ)[0] ?? charQ.k[0];
        if (sc.length >= 2) seq = sc[0];
      } else if (charQ && charQ.k[0]) {
        seq = charQ.k[0][0];
      }
    }
    for (let i = 0; i < seq.length; i++) {
      const ch = seq[i].toLowerCase();
      const prev = map.get(ch);
      if (prev) prev.push(i + 1);
      else map.set(ch, [i + 1]);
    }
    return { map, kind };
  }, [mode, verdict, hintOn, rootQ, charQ, articleActive]);

  const charSimpHints = useMemo(() => (charQ ? getSimplifiedHints(charQ.c) : []), [charQ]);

  let charExplain = "";
  if (charQ) {
    const shorts = charQ.k.filter((x) => x.length <= 2);
    const longs = charQ.k.filter((x) => x.length >= 3);
    if (isShortCodeChar(charQ) && longs.length > 0) {
      charExplain = "簡碼 " + fmtCodes(shorts.length ? shorts : [charQ.k[0]]) + "，全碼 " + fmtCodes(longs) + "。";
    } else if (charQ.k.length > 1) {
      charExplain = "可直接出字的碼：" + fmtCodes(charQ.k) + "。";
    } else {
      charExplain = "字碼 " + fmtCodes(charQ.k) + "。";
    }
    if (charQ.c === "天") {
      charExplain += "GNN 是常見的大根拆法，EDN（一、大、捺）在教學資料裡常被稱為容錯碼，兩者都可直接出字。";
    }
    if (usedSelect) {
      charExplain += "這個碼在碼表裡可能要選字；建議記 " + fmtCodes(charQ.k) + "，空白鍵就能直接出字。";
    }
  }

  let shortFeedbackMsg = "";
  if (shortGrade) {
    const sc = fmtCodes(shortGrade.shortCodes);
    const fc = shortGrade.fullCodes.length > 0 ? fmtCodes(shortGrade.fullCodes) : "";
    if (shortGrade.kind === "short") {
      shortFeedbackMsg = "答對了！簡碼 " + sc + (fc ? "（全碼 " + fc + "）。" : "。");
    } else if (shortGrade.kind === "full") {
      shortFeedbackMsg = "這是全碼！這題練簡碼，請記簡碼 " + sc + (fc ? "（全碼 " + fc + "）。" : "。");
    } else if (shortGrade.kind === "select") {
      shortFeedbackMsg =
        "這個碼要選字；簡碼請打 " + sc + (fc ? "（全碼 " + fc + "）" : "") + "，空白鍵就能直接出字。";
    } else {
      shortFeedbackMsg = "不對。簡碼 " + sc + (fc ? "，全碼 " + fc + "。" : "。");
    }
  }

  const curTimedBest = bests.timedBestByDiff[String(diff)] ?? null;
  const isRootCatEmpty =
    mode === "roots" && review && rootCat !== "all" && !rootQ && rootPool.length === 0;
  const isReviewCleared =
    review &&
    !isRootCatEmpty &&
    ((mode === "roots" && !rootQ && rootPool.length === 0) ||
      (mode === "short" && !charQ && shortPool.length === 0) ||
      (mode === "chars" && !charQ && pool.length === 0));
  const graduatedBadgeEl =
    verdict === "ok" && graduatedBanner ? (
      <span className="weak-graduated-badge" data-testid="weak-graduated-badge">
        {graduatedBanner}
      </span>
    ) : null;
  const renderDrillActions = (ch: string): JSX.Element => {
    const starred = wordbookSet.has(ch);
    return (
      <div className="drill-feedback-actions">
        <button
          type="button"
          className={"lookup-star-btn" + (starred ? " is-starred" : "")}
          data-testid="drill-star-btn"
          data-char={ch}
          aria-pressed={starred}
          onClick={() => toggleWordbook(ch)}
        >
          {starred ? "★ 已收藏" : "☆ 生字本"}
        </button>
        <button
          type="button"
          className="lookup-copy-btn"
          data-testid="drill-lookup-btn"
          data-char={ch}
          onClick={() => openLookupFor(ch)}
        >
          查碼
        </button>
      </div>
    );
  };
  const rootCatEmptyEl = (
    <div className="review-cleared-state" data-testid="root-cat-empty">
      <p style={{ ...theme.font.body1, color: theme.text.secondary, fontWeight: theme.weight.semibold, margin: 0 }}>
        「{rootCat}」分類目前沒有待複習的弱點字根。
      </p>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, justifyContent: "center" }}>
        <button
          type="button"
          className="ui-btn ui-btn-primary"
          data-testid="root-cat-reset-all"
          onClick={() => setRootCat("all")}
        >
          切換回全部
        </button>
        <button
          type="button"
          className="ui-btn"
          data-testid="root-cat-exit-review"
          onClick={() => setReview(false)}
        >
          退出複習錯字
        </button>
      </div>
    </div>
  );
  const reviewClearedEl = (
    <div className="review-cleared-state" data-testid="review-cleared-state">
      <p style={{ ...theme.font.body1, color: theme.text.success, fontWeight: theme.weight.semibold, margin: 0 }}>
        弱點已全部複習完成！
      </p>
      <button
        type="button"
        className="ui-btn ui-btn-primary"
        data-testid="review-back-normal-btn"
        onClick={() => setReview(false)}
      >
        回到一般練習
      </button>
    </div>
  );
  const comboToastEl = comboBurst ? (
    <div key={comboBurst.tick} className="combo-toast" data-testid="combo-toast" role="status" aria-live="polite">
      🔥 {comboBurst.value} 連對！
    </div>
  ) : null;
  const isFever = comboFx && comboState.tier === "fever";
  const desktopComboHudEl =
    mode === "history" ? null : (
      <ComboHud
        combo={comboState.combo}
        tier={comboState.tier}
        feverProgress={comboState.feverProgress}
        isNewBest={comboMeta.isNewBest}
        broken={comboMeta.broken}
        prevCombo={comboMeta.prevCombo}
        visible={comboFx}
      />
    );
  const mobileComboHudEl =
    mode === "history" ? null : (
      <ComboHud
        combo={comboState.combo}
        tier={comboState.tier}
        feverProgress={comboState.feverProgress}
        isNewBest={comboMeta.isNewBest}
        broken={comboMeta.broken}
        prevCombo={comboMeta.prevCombo}
        compact
        visible={comboFx}
      />
    );

  if (isMobile) {
    const qaAnswer =
      mode === "roots" && rootQ
        ? rootDir === "reverse"
          ? rootQ.glyph
          : rootQ.key
        : mode === "short" && charQ
          ? shortCodesOf(charQ)[0] ?? charQ.k[0]
          : charQ
            ? charQ.k[0]
            : "";
    const showRootsOnKeys = hintOn || verdict !== "idle";
    const typingMode =
      (mode === "roots" && rootDir === "forward") ||
      mode === "chars" ||
      mode === "short" ||
      (mode === "timed" && phase === "run");
    const submitLabel = verdict !== "idle" || (mode === "timed" && phase !== "run") ? "下一題" : "送出";
    const timedStartLabel = phase === "over" ? "再來一次" : "開始挑戰";
    const submitDisabled =
      verdict === "idle" && typingMode && typed.trim() === "" && !(mode === "timed" && phase !== "run");

    const mobileRpgCapsuleEl = (
      <>
        {rpgCapsuleOn ? (
          <RpgCapsule state={rpgState} compact pulse={rpgPulse} onClick={() => setShowRpg(true)} />
        ) : null}
        <IconSoundButton theme={theme} on={soundOn} onClick={toggleSound} />
      </>
    );

    const rpgModalEl = showRpg ? (
      <Suspense fallback={null}>
        <RpgModal
          state={rpgState}
          soundOn={soundOn}
          onToggleSound={toggleSound}
          onClose={() => setShowRpg(false)}
          onDismissSession={() => commitRpg(clearSessionDelta(rpgRef.current))}
          onOpenChest={(tier: ChestTier) => {
            const res = openChest(rpgRef.current, tier);
            if (res.ok) commitRpg(res.state);
            return { ok: res.ok, error: res.error, item: res.item, gold: res.gold, dust: res.dust };
          }}
          onEquipItem={(id: string) => commitRpg(equipItem(rpgRef.current, id))}
          onEnhanceSlot={(slot: EquipSlot) => {
            const res = enhanceEquipped(rpgRef.current, slot);
            if (res.ok) commitRpg(res.state);
            return { ok: res.ok, error: res.error };
          }}
          onReforgeSlot={(slot: EquipSlot) => {
            const res = reforgeEquipped(rpgRef.current, slot);
            if (res.ok) commitRpg(res.state);
            return { ok: res.ok, error: res.error };
          }}
          onUpgradeForge={() => {
            const res = upgradeForge(rpgRef.current);
            if (res.ok) commitRpg(res.state);
            return { ok: res.ok, error: res.error };
          }}
          onTrainStat={(stat: TrainingStat) => {
            const res = trainStat(rpgRef.current, stat);
            if (res.ok) commitRpg(res.state);
            return { ok: res.ok, error: res.error };
          }}
          onSalvageItem={(id: string) => {
            const res = salvageItem(rpgRef.current, id);
            if (res.ok) commitRpg(res.state);
            return { ok: res.ok, dust: res.dust, gold: res.gold };
          }}
          onSalvageBulk={(maxRarity: "common" | "uncommon" | "rare") => {
            const res = salvageBulk(rpgRef.current, maxRarity);
            if (res.count > 0) commitRpg(res.state);
            return { count: res.count, dust: res.dust, gold: res.gold };
          }}
          onUpgradeSkill={(skillId) => {
            const res = upgradeSkill(rpgRef.current, skillId);
            if (res.ok) commitRpg(res.state);
            return { ok: res.ok, error: res.error };
          }}
          onToggleSkill={(skillId) => {
            const res = toggleEquipSkill(rpgRef.current, skillId);
            if (res.ok) commitRpg(res.state);
            return { ok: res.ok, error: res.error };
          }}
          onChallengeBoss={(): BossBattleResult => {
            const res = simulateBossBattle(rpgRef.current, "auto");
            commitRpg(res.state);
            pulseRpgCapsule();
            return res.result;
          }}
          onResetRpg={() => commitRpg(createInitialRpgState())}
        />
      </Suspense>
    ) : null;

    const header = (
      <header className="mobile-header">
        <div className="mobile-header-text">
          <div className="mobile-brand-row">
            <BrandMark size={26} />
            <h1 style={{ fontWeight: theme.weight.semibold }}>無蝦米練功房</h1>
          </div>
          <div className="mobile-header-stats">
            {mode === "timed" && phase === "run"
              ? "剩餘 " + left + " 秒 · 已答對 " + tOk
              : (streak >= 3 ? "🔥 " : "") + "連對 " + streak + " · 正確率 " + pct(ok, tried) + " · " + ok + " / " + tried}
          </div>
        </div>
        {mobileRpgCapsuleEl}
        <IconGearButton theme={theme} onClick={() => setShowSettings(true)} />
      </header>
    );

    const typedBox = (
      <div
        className={"mobile-typed" + (typed ? "" : " is-empty")}
        style={{
          borderColor: verdict === "ok" ? theme.text.success : verdict === "bad" ? theme.text.danger : undefined,
          background: verdict === "ok" ? theme.fill.successSoft : verdict === "bad" ? theme.fill.dangerSoft : undefined,
        }}
        aria-label={mode === "roots" ? "字根對應按鍵" : "嘸蝦米字碼"}
        data-testid="typed-display"
      >
        {typed ? up(typed) : isTouch ? "點下面鍵盤輸入" : "直接打字輸入"}
      </div>
    );

    const glyphAnimCls = (extra?: string): string =>
      "mobile-glyph" + (verdict === "ok" ? " flash-ok" : verdict === "bad" ? " flash-bad" : "") + (extra ? " " + extra : "");

    let stageInner: JSX.Element;
    if (isRootCatEmpty) {
      stageInner = <div className="mobile-q">{rootCatEmptyEl}</div>;
    } else if (isReviewCleared) {
      stageInner = <div className="mobile-q">{reviewClearedEl}</div>;
    } else if (mode === "roots" && rootQ && rootDir === "forward") {
      stageInner = (
        <div className="mobile-q">
          <p className={"mobile-caption" + (review ? " is-review" : "")} data-review={review ? "true" : undefined}>
            {review ? `複習弱點（剩 ${rootPool.length} 個字根）· ${rootQ.cat}` : rootQ.cat}
          </p>
          <div key={verdict === "idle" ? "idle" : "v-" + animTick} className={glyphAnimCls()}>
            {rootQ.glyph}
          </div>
          {typedBox}
          {hintOn || verdict !== "idle" ? (
            <>
              <p className="mobile-msg" style={{ color: theme.text.secondary }}>
                {rootQ.memo}
              </p>
              {confusableTipForRoot(rootQ.key, rootQ.glyph) ? (
                <p
                  className="mobile-msg"
                  data-testid="root-confusable-tip"
                  style={{ color: theme.text.accent, fontSize: 12 }}
                >
                  ⚠️ {confusableTipForRoot(rootQ.key, rootQ.glyph)}
                </p>
              ) : null}
            </>
          ) : (
            <p className="mobile-caption">打出對應的英文鍵，按送出才會判斷。</p>
          )}
          {verdict === "ok" ? (
            <div style={{ textAlign: "center" }}>
              <p className="mobile-msg" style={{ color: theme.text.success, fontWeight: theme.weight.semibold }}>
                答對了，{rootQ.glyph} 就是 {up(rootQ.key)} 鍵。
              </p>
              {graduatedBadgeEl}
            </div>
          ) : null}
          {verdict === "bad" ? (
            <p className="mobile-msg" style={{ color: theme.text.danger, fontWeight: theme.weight.semibold }}>
              不對。正確答案是 {up(rootQ.key)} 鍵（{KEY_REPS[rootQ.key]}）。
            </p>
          ) : null}
        </div>
      );
    } else if (mode === "roots" && rootQ && rootDir === "reverse") {
      stageInner = (
        <div className="mobile-q">
          <p className={"mobile-caption" + (review ? " is-review" : "")} data-review={review ? "true" : undefined}>
            {review ? `複習弱點（剩 ${rootPool.length} 個字根）· 看按鍵認字根` : "這個鍵的字根是哪一個？"}
          </p>
          <div
            key={verdict === "idle" ? "idle" : "v-" + animTick}
            className={glyphAnimCls("is-reverse")}
            style={{ color: theme.text.accent }}
          >
            {up(rootQ.key)}
          </div>
          <div className="choice-grid">
            {choices.map((ch, i) => {
              const id = rootId(ch);
              const correct = verdict !== "idle" && ch.key === rootQ.key;
              const wrong = verdict === "bad" && pickedId === id && !correct;
              return (
                <button
                  key={id + ch.cat}
                  type="button"
                  className={"choice-btn" + (correct ? " is-correct" : "") + (wrong ? " is-wrong" : "")}
                  disabled={verdict !== "idle"}
                  onClick={() => pickChoice(ch)}
                >
                  <span className="choice-num">{i + 1}</span>
                  {ch.glyph}
                </button>
              );
            })}
          </div>
          {hintOn && verdict === "idle" ? (
            <p className="mobile-msg" style={{ color: theme.text.secondary }}>
              這個鍵的代表字根：{KEY_REPS[rootQ.key]}
            </p>
          ) : null}
          {verdict === "ok" ? (
            <div style={{ textAlign: "center" }}>
              <p className="mobile-msg" style={{ color: theme.text.success, fontWeight: theme.weight.semibold }}>
                答對了。
              </p>
              {confusableTipForRoot(rootQ.key, rootQ.glyph) ? (
                <p
                  className="mobile-msg"
                  data-testid="root-confusable-tip"
                  style={{ color: theme.text.accent, fontSize: 12 }}
                >
                  ⚠️ {confusableTipForRoot(rootQ.key, rootQ.glyph)}
                </p>
              ) : null}
              {graduatedBadgeEl}
            </div>
          ) : null}
          {verdict === "bad" ? (
            <div style={{ textAlign: "center" }}>
              <p className="mobile-msg" style={{ color: theme.text.danger, fontWeight: theme.weight.semibold }}>
                不對。{up(rootQ.key)} 鍵的字根是 {KEY_REPS[rootQ.key]} （此題正解 {rootQ.glyph}）。
              </p>
              {confusableTipForRoot(rootQ.key, rootQ.glyph) ? (
                <p
                  className="mobile-msg"
                  data-testid="root-confusable-tip"
                  style={{ color: theme.text.accent, fontSize: 12 }}
                >
                  ⚠️ {confusableTipForRoot(rootQ.key, rootQ.glyph)}
                </p>
              ) : null}
            </div>
          ) : null}
        </div>
      );
    } else if (mode === "chars" && charQ) {
      stageInner = (
        <div className="mobile-q">
          <p className={"mobile-caption" + (review ? " is-review" : "")} data-review={review ? "true" : undefined}>
            {review
              ? `複習弱點（全部範圍・剩 ${pool.length} 字）· 教育部字頻第 ${charQ.r} 字`
              : `教育部字頻第 ${charQ.r} 字`}
          </p>
          <div key={verdict === "idle" ? "idle" : "v-" + animTick} className={glyphAnimCls()}>
            {charQ.c}
          </div>
          {typedBox}
          {hintOn && verdict === "idle" ? (
            <p className="mobile-msg" style={{ color: theme.text.accent, fontWeight: theme.weight.semibold }}>
              第一碼是 {hintOf(charQ)}
            </p>
          ) : verdict === "idle" ? (
            <p className="mobile-caption">輸入字碼後按送出。有簡碼先記簡碼，全碼也算對。</p>
          ) : null}
          {verdict === "ok" ? (
            <div style={{ textAlign: "center" }}>
              <p className="mobile-msg" style={{ color: theme.text.success, fontWeight: theme.weight.semibold }}>
                答對了。{charExplain}
                <br />
                <span style={{ color: theme.text.secondary, fontWeight: theme.weight.regular, fontSize: 12 }}>
                  字根：{breakdown(charQ.k[0])}
                </span>
              </p>
              {graduatedBadgeEl}
              <KeycapBreakdown
                code={charQ.k[0]}
                verdict="ok"
                reps={KEY_REPS}
                compact
              />
              <SimpHintBar hints={charSimpHints} reps={KEY_REPS} shownCodes={[charQ.k[0]]} compact />
              {renderDrillActions(charQ.c)}
            </div>
          ) : null}
          {verdict === "bad" ? (
            <div style={{ textAlign: "center" }}>
              <p className="mobile-msg" style={{ color: theme.text.danger, fontWeight: theme.weight.semibold }}>
                不對。{charExplain}
                <br />
                <span style={{ color: theme.text.secondary, fontWeight: theme.weight.regular, fontSize: 12 }}>
                  字根：{breakdown(charQ.k[0])}
                  {charQ.k[1] ? " 　另一碼：" + breakdown(charQ.k.find((x) => x.length >= 3) ?? charQ.k[1]) : ""}
                </span>
              </p>
              <KeycapBreakdown
                code={charQ.k[0]}
                altCode={charQ.k[1] ? (charQ.k.find((x) => x.length >= 3) ?? charQ.k[1]) : undefined}
                altLabel="另一碼"
                typedCode={typed}
                verdict="bad"
                reps={KEY_REPS}
                compact
              />
              <SimpHintBar
                hints={charSimpHints}
                reps={KEY_REPS}
                shownCodes={[
                  charQ.k[0],
                  ...(charQ.k[1] ? [charQ.k.find((x) => x.length >= 3) ?? charQ.k[1]] : []),
                ]}
                compact
              />
              {renderDrillActions(charQ.c)}
            </div>
          ) : null}
        </div>
      );
    } else if (mode === "short" && charQ) {
      const sc0 = shortCodesOf(charQ)[0] ?? charQ.k[0];
      const fc0 = fullCodesOf(charQ)[0];
      stageInner = (
        <div className="mobile-q" data-testid="short-stage">
          <p className={"mobile-caption" + (review ? " is-review" : "")} data-review={review ? "true" : undefined}>
            {review
              ? `複習弱點（全部簡碼・剩 ${shortPool.length} 字）· 教育部字頻第 ${charQ.r} 字`
              : `${shortTierTitle(shortTier, shortPool.length)} · 教育部字頻第 ${charQ.r} 字`}
          </p>
          <div
            key={verdict === "idle" ? "idle" : "v-" + animTick}
            className={glyphAnimCls()}
            data-testid="short-glyph"
          >
            {charQ.c}
          </div>
          {typedBox}
          {hintOn && verdict === "idle" ? (
            <p
              className="mobile-msg"
              data-testid="short-hint"
              style={{ color: theme.text.accent, fontWeight: theme.weight.semibold }}
            >
              {shortHintText(charQ, KEY_REPS)}
            </p>
          ) : verdict === "idle" ? (
            <p className="mobile-caption">這題只收簡碼（1～2 鍵）；如果不小心打出全碼，系統會提醒你簡碼。</p>
          ) : null}
          {verdict !== "idle" && shortGrade ? (
            <div data-testid="short-feedback" style={{ textAlign: "center" }}>
              <p
                className="mobile-msg"
                style={{
                  color: verdict === "ok" ? theme.text.success : theme.text.danger,
                  fontWeight: theme.weight.semibold,
                }}
              >
                {shortFeedbackMsg}
                <br />
                <span style={{ color: theme.text.secondary, fontWeight: theme.weight.regular, fontSize: 12 }}>
                  簡碼字根：{breakdown(sc0)}
                  {!shortGrade.ok && fc0 ? " 　全碼字根：" + breakdown(fc0) : ""}
                </span>
                {shortMemoryRuleHint(charQ) ? (
                  <>
                    <br />
                    <span
                      data-testid="short-rule-hint"
                      style={{ color: theme.text.accent, fontWeight: theme.weight.medium, fontSize: 12 }}
                    >
                      記憶法：{shortMemoryRuleHint(charQ)}
                    </span>
                  </>
                ) : null}
              </p>
              {graduatedBadgeEl}
              <KeycapBreakdown
                code={sc0}
                altCode={!shortGrade.ok && fc0 ? fc0 : undefined}
                altLabel="全碼"
                typedCode={typed}
                verdict={verdict === "ok" ? "ok" : "bad"}
                reps={KEY_REPS}
                label={verdict === "ok" ? "簡碼" : "簡碼正解"}
                compact
              />
              <SimpHintBar
                hints={charSimpHints}
                reps={KEY_REPS}
                shownCodes={!shortGrade.ok && fc0 ? [sc0, fc0] : [sc0]}
                compact
              />
              {renderDrillActions(charQ.c)}
            </div>
          ) : null}
        </div>
      );
    } else if (mode === "timed") {
      if (phase === "idle") {
        stageInner = (
          <div className="mobile-q">
            <p className="mobile-msg" style={{ color: theme.text.secondary }}>
              60 秒限時，練教育部字頻前 {diff} 字。結束會看得分、正確率和每分鐘字數。
            </p>
            {curTimedBest ? (
              <div className="timed-best-badge" data-testid="timed-best-badge">
                🏆 個人最佳（前 {diff} 字）：{curTimedBest.score} 字／分（正確率 {pct(curTimedBest.score, curTimedBest.tried)}）
              </div>
            ) : null}
          </div>
        );
      } else if (phase === "run" && charQ) {
        stageInner = (
          <div className="mobile-q">
            <div className="timed-bar-track" style={{ maxWidth: 240 }} aria-hidden="true">
              <div
                className={"timed-bar-fill" + (left <= 10 ? " is-urgent" : "")}
                style={{ width: Math.max(0, Math.min(100, (left / 60) * 100)) + "%" }}
              />
            </div>
            <div key={verdict === "idle" ? "idle" : "v-" + animTick} className={glyphAnimCls()}>
              {charQ.c}
            </div>
            {typedBox}
            {hintOn && verdict === "idle" ? (
              <p className="mobile-msg" style={{ color: theme.text.accent }}>第一碼是 {hintOf(charQ)}</p>
            ) : null}
            {verdict === "ok" ? (
              <p className="mobile-msg" style={{ color: theme.text.success }}>{charExplain}</p>
            ) : null}
            {verdict === "bad" ? (
              <p className="mobile-msg" style={{ color: theme.text.danger }}>
                {charExplain}字根：{breakdown(charQ.k[0])}
              </p>
            ) : null}
          </div>
        );
      } else {
        stageInner = (
          <div className="mobile-q timed-result-card" data-testid="timed-result">
            <div className="timed-result-head">
              {timedRunSummary?.isNewBest ? (
                <span className="timed-new-best-badge" data-testid="timed-new-best">
                  🏆 破個人紀錄！
                </span>
              ) : null}
              <h2 style={{ ...theme.font.heading2, margin: 0, fontWeight: theme.weight.semibold }}>時間到！</h2>
            </div>
            <p className="mobile-msg">
              得分 {tOk} ，正確率 {pct(tOk, tTried)} ，{tOk} 字／分。
            </p>
            <div className="timed-result-grid">
              <div className="timed-result-stat">
                <span className="timed-result-label">得分</span>
                <span className="timed-result-val">{tOk} 字/分</span>
              </div>
              <div className="timed-result-stat">
                <span className="timed-result-label">正確率</span>
                <span className="timed-result-val">{pct(tOk, tTried)}</span>
              </div>
              <div className="timed-result-stat">
                <span className="timed-result-label">個人最佳</span>
                <span className="timed-result-val">
                  {curTimedBest ? curTimedBest.score + " 字/分" : "—"}
                </span>
              </div>
            </div>
            {bests.timedRecent.length > 0 ? (
              <div className="timed-recent-list">
                {bests.timedRecent.slice(0, 5).map((r, i) => (
                  <span key={r.date + "-" + i} className="timed-recent-chip">
                    {r.date.slice(5)} · 前{r.diff} · {r.score} 字/分
                  </span>
                ))}
              </div>
            ) : null}
          </div>
        );
      }
    } else {
      stageInner = (
        <div className="mobile-q">
          <p className="mobile-msg" style={{ color: theme.text.secondary }}>
            {mode === "roots" ? "目前沒有可練的字根。" : "目前沒有可練的字。"}
          </p>
        </div>
      );
    }

    const settingsSheet = showSettings ? (
      <BottomSheet
        theme={theme}
        title="設定"
        onClose={() => setShowSettings(false)}
        testId="settings-sheet"
      >
        <div className="settings-block">
          <p className="settings-label">練習模式</p>
          <div className="settings-seg settings-seg-9">
            {([
              ["roots", "字根練習"],
              ["short", "簡碼練習"],
              ["chars", "常用字"],
              ["phrases", "詞彙連打"],
              ["article", "文章練習"],
              ["timed", "限時挑戰"],
              ["fun", "趣味館"],
              ["lookup", "查碼"],
              ["history", "紀錄"],
            ] as [Mode, string][]).map(([v, label]) => (
              <button
                key={v}
                type="button"
                className={"settings-chip" + (mode === v ? " is-on" : "")}
                onClick={() => switchMode(v)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <div className="settings-block">
          <p className="settings-label">每日目標</p>
          <div className="settings-seg settings-seg-4">
            {DAILY_GOAL_OPTIONS.map((g) => (
              <button
                key={g}
                type="button"
                data-testid={"mobile-goal-" + g}
                className={"settings-chip" + (dailyGoal === g ? " is-on" : "")}
                onClick={() => setDailyGoal(g)}
              >
                {g} 題
              </button>
            ))}
          </div>
        </div>
        <MobileThemeSection />
        {mode === "article" || mode === "phrases" || mode === "fun" || mode === "lookup" || mode === "history" ? null : (
        <div className="settings-block">
          <p className="settings-label">
            {mode === "roots" ? "練習方向" : mode === "short" ? "簡碼範圍" : "常用字範圍"}
          </p>
          {review && mode !== "roots" ? (
            <p
              data-testid="review-scope-note"
              style={{ ...theme.font.caption, color: theme.text.tertiary, margin: "-2px 0 6px" }}
            >
              複習錯字涵蓋全部範圍，關閉複習後可調整。
            </p>
          ) : null}
          <div className={"settings-seg" + (mode === "roots" ? "" : " settings-seg-4")}>
            {mode === "roots" ? (
              <>
                <button
                  type="button"
                  className={"settings-chip" + (rootDir === "forward" ? " is-on" : "")}
                  onClick={() => setRootDir("forward")}
                >
                  看字根打按鍵
                </button>
                <button
                  type="button"
                  className={"settings-chip" + (rootDir === "reverse" ? " is-on" : "")}
                  onClick={() => setRootDir("reverse")}
                >
                  看按鍵認字根
                </button>
              </>
            ) : mode === "short" ? (
              <>
                {SHORT_TIERS.map((t) => (
                  <button
                    key={t.v}
                    type="button"
                    data-testid={"short-tier-" + t.v}
                    className={"settings-chip" + (shortTier === t.v ? " is-on" : "")}
                    disabled={review}
                    onClick={() => {
                      setShortTier(t.v);
                      if (t.v === "one") setShortGroup("all");
                    }}
                  >
                    {t.label}
                  </button>
                ))}
              </>
            ) : (
              <>
                {DIFFS.map((d) => (
                  <button
                    key={d.v}
                    type="button"
                    data-testid={"char-diff-" + d.v}
                    className={"settings-chip" + (diff === d.v ? " is-on" : "")}
                    disabled={busyTimed || review}
                    onClick={() => setDiff(d.v)}
                  >
                    前{d.v}字
                  </button>
                ))}
              </>
            )}
          </div>
        </div>
        )}
        {mode === "roots" ? (
        <div className="settings-block">
          <p className="settings-label">字根分類</p>
          <div className="settings-seg root-cat-mobile-seg" data-testid="root-cat-bar">
            {ROOT_FILTER_CATS.map((cat) => (
              <button
                key={cat}
                type="button"
                data-testid={"root-cat-" + cat}
                aria-pressed={rootCat === cat}
                className={"settings-chip" + (rootCat === cat ? " is-on" : "")}
                onClick={() => setRootCat(cat)}
              >
                {rootFilterCatLabel(cat)} ({rootCatCounts[cat]})
              </button>
            ))}
          </div>
        </div>
        ) : null}
        {mode === "short" && shortTier !== "one" ? (
        <div className="settings-block">
          <p className="settings-label">二碼記憶分群</p>
          <div className="settings-seg root-cat-mobile-seg" data-testid="short-group-bar">
            {SHORT_MEMORY_GROUPS.map((g) => (
              <button
                key={g.v}
                type="button"
                data-testid={"short-group-" + g.v}
                aria-pressed={shortGroup === g.v}
                className={"settings-chip" + (shortGroup === g.v ? " is-on" : "")}
                disabled={review}
                title={g.desc}
                onClick={() => setShortGroup(g.v)}
              >
                {g.label} ({shortGroupCounts[g.v]})
              </button>
            ))}
          </div>
        </div>
        ) : null}
        <div className="settings-block">
          {mode === "article" || mode === "phrases" || mode === "fun" || mode === "lookup" || mode === "history" ? null : (
          <button
            type="button"
            className={"settings-chip" + (review ? " is-on" : "")}
            style={{ width: "100%" }}
            disabled={!canReview && !review}
            onClick={() => setReview(!review)}
          >
            複習錯字
          </button>
          )}
          {mode === "short" ? (
          <button
            type="button"
            data-testid="short-table-toggle"
            className={"settings-chip" + (showShortTable ? " is-on" : "")}
            style={{ width: "100%" }}
            onClick={() => {
              setShowSettings(false);
              setShowShortTable(true);
            }}
          >
            開啟簡碼表
          </button>
          ) : null}
          <button
            type="button"
            className="settings-chip"
            style={{ width: "100%" }}
            onClick={() => {
              setShowSettings(false);
              setShowKb(true);
            }}
          >
            開啟字根表
          </button>
          <ToggleRow
            theme={theme}
            label="答對自動下一題"
            on={autoNext}
            onToggle={() => setAutoNext(!autoNext)}
          />
          <button
            type="button"
            className={"settings-chip" + (soundOn ? " is-on" : "")}
            data-testid="mobile-sound-toggle"
            aria-pressed={soundOn}
            style={{ width: "100%" }}
            onClick={toggleSound}
          >
            {soundOn ? "🔊 練習與 RPG 音效：開啟" : "🔇 練習與 RPG 音效：關閉（可安心聽音樂）"}
          </button>
          {soundOn ? (
            <p style={{ ...theme.font.caption, color: theme.text.tertiary, margin: "4px 2px 0" }}>
              若 iPhone 仍無聲，請確認側邊靜音開關已關閉並調高媒體音量。
            </p>
          ) : null}
          <button
            type="button"
            className={"settings-chip" + (hapticOn ? " is-on" : "")}
            data-testid="mobile-haptic-toggle"
            aria-pressed={hapticOn}
            style={{ width: "100%" }}
            onClick={() => setHapticOn((v) => !v)}
          >
            {hapticOn ? "📳 觸覺震動回饋：開啟" : "📴 觸覺震動回饋：關閉"}
          </button>
          {hapticOn ? (
            <p style={{ ...theme.font.caption, color: theme.text.tertiary, margin: "4px 2px 0" }}>
              Android 支援按鍵與無雙打擊震動；iOS 瀏覽器將自動靜默略過。
            </p>
          ) : null}
          <button
            type="button"
            className={"settings-chip" + (comboFx ? " is-on" : "")}
            data-testid="mobile-combo-fx-toggle"
            aria-pressed={comboFx}
            style={{ width: "100%" }}
            onClick={() => setComboFx((v) => !v)}
          >
            {comboFx ? "🔥 連擊狂熱特效：開啟" : "🔥 連擊狂熱特效：關閉"}
          </button>
          <button
            type="button"
            className={"settings-chip" + (rpgCapsuleOn ? " is-on" : "")}
            data-testid="mobile-rpg-capsule-toggle"
            aria-pressed={rpgCapsuleOn}
            style={{ width: "100%" }}
            onClick={() => setRpgCapsuleOn((v) => !v)}
          >
            {rpgCapsuleOn ? "⚔ 冒險者膠囊：顯示" : "⚔ 冒險者膠囊：隱藏"}
          </button>
          <button
            type="button"
            className={"settings-chip" + (drawOrder === "weighted" ? " is-on" : "")}
            data-testid="mobile-draw-order-toggle"
            aria-pressed={drawOrder === "weighted"}
            disabled={busyTimed}
            style={{ width: "100%" }}
            onClick={() => setDrawOrder((d) => (d === "random" ? "weighted" : "random"))}
          >
            {drawOrder === "random" ? "🎲 出題順序：完全隨機" : "📊 出題順序：字頻優先"}
          </button>
          <button
            type="button"
            className="settings-chip"
            style={{ width: "100%", color: theme.text.danger }}
            onClick={clearRecords}
          >
            清除紀錄
          </button>
        </div>
        {mode === "lookup" || mode === "history" || mode === "article" || mode === "fun" ? null : (
        <div className="settings-block">
          <p className="settings-label">這輪最常錯的</p>
          {mode === "roots" ? (
            missedRootList.length === 0 ? (
              <p style={{ ...theme.font.body1, color: theme.text.secondary, margin: 0 }}>還沒有錯的字根。</p>
            ) : (
              <ul style={{ margin: 0, paddingLeft: 20 }}>
                {missedRootList.map((x) => (
                  <li key={x.id} style={{ ...theme.font.body1, marginBottom: 4 }}>
                    {x.id.split(":")[1]} （{up(x.id.split(":")[0])} 鍵） · 錯 {x.n} 次
                  </li>
                ))}
              </ul>
            )
          ) : mode === "short" ? (
            missedShortList.length === 0 ? (
              <p style={{ ...theme.font.body1, color: theme.text.secondary, margin: 0 }}>
                還沒有簡碼錯字。可用「複習錯字」專攻常錯的題。
              </p>
            ) : (
              <ul style={{ margin: 0, paddingLeft: 20 }}>
                {missedShortList.map((x) => {
                  const item = CHARS.find((c) => c.c === x.id);
                  const sc = item ? fmtCodes(shortCodesOf(item)) : "";
                  const fc = item && fullCodesOf(item).length > 0 ? "（全碼 " + fmtCodes(fullCodesOf(item)) + "）" : "";
                  return (
                    <li key={x.id} style={{ ...theme.font.body1, marginBottom: 4 }}>
                      {x.id} 簡碼 {sc}
                      {fc} · 錯 {x.n} 次
                    </li>
                  );
                })}
              </ul>
            )
          ) : missedCharList.length === 0 ? (
            <p style={{ ...theme.font.body1, color: theme.text.secondary, margin: 0 }}>
              還沒有錯字。可用「複習錯字」專攻常錯的題。
            </p>
          ) : (
            <ul style={{ margin: 0, paddingLeft: 20 }}>
              {missedCharList.map((x) => {
                const item = CHARS.find((c) => c.c === x.id);
                return (
                  <li key={x.id} style={{ ...theme.font.body1, marginBottom: 4 }}>
                    {x.id} {item ? fmtCodes(item.k) : ""} · 錯 {x.n} 次
                  </li>
                );
              })}
            </ul>
          )}
        </div>
        )}
        <div className="settings-block">
          <details className="sources-details">
            <summary>資料來源與授權說明</summary>
            <p className="sources-body">
              字根對照行易官網字根總表 boshiamy.com/image/root_all.jpg（並參考 boshiamy.then.tw/radical）。
              字碼取自 OpenVanilla 社群碼表 liu7.cin（github.com/rwu823/liu），並以 chinese-opendesktop/cin-tables 的 boshiamy.cin（liu57a）與維基百科「嘸蝦米輸入法」範例交叉核對。
              常用字依教育部《常用語詞調查報告書》「字頻總表」BIAU1（language.moe.gov.tw/001/Upload/files/SITE_CONTENT/M0001/PIN/biau1.htm）前 1000 字；預設完全隨機出題，並支援切換字頻加權模式（洗牌袋機制確保短時間內不重複，重開頁面可延續進度）。這不是行易官方商業碼表，少數字可能和官蝦版本不同；簡碼以空白鍵可直接出字的最短碼為準。查碼的繁簡對照取自 OpenCC（github.com/BYVoid/OpenCC）的 TSCharacters／STCharacters 字表，Apache-2.0 授權。
            </p>
          </details>
        </div>
      </BottomSheet>
    ) : null;

    const chartSheet = showKb ? (
      <BottomSheet theme={theme} title="鍵盤字根表" onClose={() => setShowKb(false)} testId="root-chart-sheet">
        <KeyboardChart activeKeys={activeKeys} stepMap={kbStepInfo.map} stepKind={kbStepInfo.kind} />
      </BottomSheet>
    ) : null;

    const shortTableSheet =
      mode === "short" && showShortTable ? (
        <BottomSheet
          theme={theme}
          title="簡碼速查表"
          onClose={() => setShowShortTable(false)}
          testId="short-table-sheet"
        >
          <ShortCodeChart items={baseShortPool} tier={shortTier} />
        </BottomSheet>
      ) : null;

    const mobileModeStrip = <MobileModeStrip mode={mode} onChange={(v) => switchMode(v)} />;
    const mobileTodayBar = (
      <MobileTodayBar
        tried={todayInfo.tried}
        goal={todayInfo.goal}
        pct={todayInfo.pct}
        done={todayInfo.done}
        streakDays={streakDays}
        weakCount={totalWeakCount}
        reviewOn={review}
        onWeakReview={startWeakReview}
        onExitWeakReview={() => setReview(false)}
      />
    );

    if (mode === "arena") {
      return (
        <Suspense fallback={<div className="arena3d-loading">載入 3D 戰場中…</div>}>
          <BattleArena3D
            theme={theme}
            isMobile
            roots={ROOTS}
            chars={CHARS}
            reps={KEY_REPS}
            missChars={missChars}
            missRoots={missRoots}
            wordbook={wordbook}
            history={history}
            stats={{ ok, tried, streak, missChars, missRoots }}
            settings={{ autoNext, theme: themeId, colorMode, dailyGoal, sound: soundOn, comboFx, drawOrder, glyphFont, glyphSize, rpgCapsule: rpgCapsuleOn }}
            bests={bests}
            bestCombo={comboState.bestCombo}
            dailyGoal={dailyGoal}
            rpg={rpgState}
            charPrimaryCode={charPrimaryCode}
            soundOn={soundOn}
            hapticOn={hapticOn}
            sheetOpen={showSettings || showKb || showShortTable || showRpg}
            onToggleSound={toggleSound}
            onToggleHaptic={() => setHapticOn((v) => !v)}
            onOpenSettings={() => setShowSettings(true)}
            onExitToClassic={(m) => switchMode(m ?? "chars")}
            onOpenClassicHistory={() => switchMode("history")}
            onImportBackup={importBackup}
            onArenaRecord={handleArenaRecord}
            onToggleWordbook={toggleWordbook}
            onAddWordbookMany={addWordbookMany}
            onLookupChar={openLookupFor}
            onAttempt={({ mode: dm, ch, rootKey, correct, ms }) => {
              let graduated = false;
              if (correct && ch) {
                graduated = decayMissChar(ch);
              } else if (correct && rootKey) {
                const preview = decayMissMap(missRoots, rootKey);
                if (preview.decayed) setMissRoots((m) => decayMissMap(m, rootKey).next);
                if (preview.graduated) graduated = true;
              }
              setHistory((h) => recordAttempt(h, dm, { tried: 1, ok: correct ? 1 : 0, ms: clipMs(ms) }, localDate(), deviceIdRef.current));
              if (correct) {
                setOk((v) => v + 1);
                setTried((v) => v + 1);
                triggerRpgHit(dm, { weakGraduated: graduated });
              } else {
                setTried((v) => v + 1);
              }
            }}
            onMiss={({ ch, rootKey }) => {
              if (ch && /^[\u3400-\u9fff\uf900-\ufaff]$/.test(ch)) markMissChar(ch);
              else if (rootKey && /^[a-z]:/.test(rootKey) && rootKey.length <= 12) {
                setMissRoots((m) => ({ ...m, [rootKey]: (m[rootKey] ?? 0) + 1 }));
              }
            }}
            mobileModeStrip={mobileModeStrip}
            mobileRpgCapsule={mobileRpgCapsuleEl}
            mobileSheets={
              <>
                {settingsSheet}
                {chartSheet}
                {shortTableSheet}
                {rpgModalEl}
              </>
            }
          />
        </Suspense>
      );
    }

    if (mode === "history") {
      return (
        <Suspense fallback={<div className="mobile-shell" style={{ background: theme.bg.base }} />}>
          <HistoryMode
            theme={theme}
            isMobile
            history={history}
            stats={{ ok, tried, streak, missChars, missRoots }}
            settings={{ autoNext, theme: themeId, colorMode, dailyGoal, sound: soundOn, comboFx, drawOrder, glyphFont, glyphSize, rpgCapsule: rpgCapsuleOn }}
            bests={bests}
            bestCombo={comboState.bestCombo}
            wordbook={wordbook}
            rpg={rpgState}
            reps={KEY_REPS}
            charPrimaryCode={charPrimaryCode}
            onStartWeakReview={startWeakReview}
            onLookupChar={openLookupFor}
            onToggleWordbook={toggleWordbook}
            onAddWordbookMany={addWordbookMany}
            onOpenSettings={() => setShowSettings(true)}
            onImport={importBackup}
            mobileModeStrip={mobileModeStrip}
            mobileTodayBar={mobileTodayBar}
            mobileRpgCapsule={mobileRpgCapsuleEl}
            mobileSheets={
              <>
                {settingsSheet}
                {chartSheet}
                {shortTableSheet}
                {rpgModalEl}
              </>
            }
          />
        </Suspense>
      );
    }

    if (mode === "lookup") {
      return (
        <Suspense fallback={<div className="mobile-shell" style={{ background: theme.bg.base }} />}>
          <LookupMode
            theme={theme}
            isMobile
            reps={KEY_REPS}
            wordbook={wordbook}
            autoNext={autoNext}
            soundOn={soundOn}
            sheetOpen={showSettings || showKb || showRpg}
            startPracticeTick={wordbookPracticeTick}
            prefillQuery={lookupPrefill.text}
            prefillTick={lookupPrefill.tick}
            onToggleWordbook={toggleWordbook}
            onAddWordbookMany={addWordbookMany}
            onRemoveWordbook={(ch) => setWordbook((w) => removeWordbookChar(w, ch))}
            onClearWordbook={() => setWordbook([])}
            onWordbookAttempt={({ ch, correct, ms }) => {
              let graduated = false;
              if (correct && ch) graduated = decayMissChar(ch);
              setHistory((h) => recordAttempt(h, "chars", { tried: 1, ok: correct ? 1 : 0, ms: clipMs(ms) }, localDate(), deviceIdRef.current));
              recordComboHit(correct);
              if (correct) triggerRpgHit("chars", { weakGraduated: graduated });
            }}
            onOpenSettings={() => setShowSettings(true)}
            mobileModeStrip={mobileModeStrip}
            mobileTodayBar={mobileTodayBar}
            mobileRpgCapsule={mobileRpgCapsuleEl}
            mobileComboHud={mobileComboHudEl}
            isFever={isFever}
            mobileSheets={
              <>
                {settingsSheet}
                {chartSheet}
                {shortTableSheet}
                {rpgModalEl}
              </>
            }
          />
        </Suspense>
      );
    }

    if (mode === "fun") {
      return (
        <Suspense fallback={<div className="mobile-shell" style={{ background: theme.bg.base }} />}>
          <FunHub
            theme={theme}
            isMobile
            chars={CHARS}
            reps={KEY_REPS}
            sheetOpen={showSettings || showKb || showRpg}
            autoNext={autoNext}
            soundOn={soundOn}
            wordbook={wordbook}
            missChars={missChars}
            rainBest={bests.rainBest}
            dailyStore={bests.dailyChallenge}
            onToggleWordbook={toggleWordbook}
            onAddWordbookMany={addWordbookMany}
            onLookupChar={openLookupFor}
            onMiss={(ch) => {
              if (CHAR_SET.has(ch)) markMissChar(ch);
            }}
            onAttempt={({ game, ch, correct, ms }) => {
              let graduated = false;
              if (correct && ch) graduated = decayMissChar(ch);
              const drillMode: DrillMode = game === "daily" ? "daily" : game === "rain" ? "rain" : "puzzle";
              setHistory((h) => recordAttempt(h, drillMode, { tried: 1, ok: correct ? 1 : 0, ms: clipMs(ms) }, localDate(), deviceIdRef.current));
              recordComboHit(correct);
              if (correct) triggerRpgHit(drillMode, { weakGraduated: graduated });
            }}
            onRainFinish={handleRainFinish}
            onDailyFinish={handleDailyFinish}
            onActiveChange={handleActiveChange}
            onOpenSettings={() => setShowSettings(true)}
            mobileModeStrip={mobileModeStrip}
            mobileTodayBar={mobileTodayBar}
            mobileRpgCapsule={mobileRpgCapsuleEl}
            mobileComboHud={mobileComboHudEl}
            isFever={isFever}
            mobileSheets={
              <>
                {comboToastEl}
                {settingsSheet}
                {chartSheet}
                {shortTableSheet}
                {rpgModalEl}
              </>
            }
          />
        </Suspense>
      );
    }

    if (mode === "phrases") {
      return (
        <Suspense fallback={<div className="mobile-shell" style={{ background: theme.bg.base }} />}>
          <PhraseMode
            theme={theme}
            isMobile
            reps={KEY_REPS}
            sheetOpen={showSettings || showKb || showRpg}
            soundOn={soundOn}
            wordbook={wordbook}
            onToggleWordbook={toggleWordbook}
            onLookupChar={openLookupFor}
            onMiss={(ch) => {
              if (CHAR_SET.has(ch)) markMissChar(ch);
            }}
            onAttempt={({ ch, correct, ms }) => {
              let graduated = false;
              if (correct && ch) graduated = decayMissChar(ch);
              setHistory((h) => recordAttempt(h, "phrases", { tried: 1, ok: correct ? 1 : 0, ms: clipMs(ms) }, localDate(), deviceIdRef.current));
              recordComboHit(correct);
              if (correct) triggerRpgHit("phrases", { weakGraduated: graduated });
            }}
            onActiveChange={handleActiveChange}
            onOpenSettings={() => setShowSettings(true)}
            mobileModeStrip={mobileModeStrip}
            mobileTodayBar={mobileTodayBar}
            mobileRpgCapsule={mobileRpgCapsuleEl}
            mobileComboHud={mobileComboHudEl}
            isFever={isFever}
            mobileSheets={
              <>
                {settingsSheet}
                {chartSheet}
                {shortTableSheet}
                {rpgModalEl}
              </>
            }
          />
        </Suspense>
      );
    }

    if (mode === "article") {
      return (
        <Suspense fallback={<div className="mobile-shell" style={{ background: theme.bg.base }} />}>
          <ArticleMode
            theme={theme}
            isMobile
            reps={KEY_REPS}
            sheetOpen={showSettings || showKb || showRpg}
            bestCpm={bests.articleBestCpm?.cpm}
            wordbook={wordbook}
            onToggleWordbook={toggleWordbook}
            onAddWordbookMany={addWordbookMany}
            onLookupChar={openLookupFor}
            onMiss={(ch) => {
              if (CHAR_SET.has(ch)) markMissChar(ch);
            }}
            onComboHit={(correct) => {
              recordComboHit(correct);
            }}
            onAttempt={({ ch, correct, ms }) => {
              let graduated = false;
              if (correct && ch) graduated = decayMissChar(ch);
              setHistory((h) => recordAttempt(h, "article", { tried: 1, ok: correct ? 1 : 0, ms: clipMs(ms) }, localDate(), deviceIdRef.current));
              if (correct) triggerRpgHit("article", { weakGraduated: graduated });
            }}
            onFinish={({ cpm, accuracy }) => {
              const res = recordArticleRun(bests, { cpm, accuracy, date: localDate() });
              if (res.isNewBest) {
                setBests(res.bests);
                if (soundOn) playFanfareSound();
              }
            }}
            onActiveChange={handleActiveChange}
            onOpenSettings={() => setShowSettings(true)}
            mobileModeStrip={mobileModeStrip}
            mobileTodayBar={mobileTodayBar}
            mobileRpgCapsule={mobileRpgCapsuleEl}
            mobileComboHud={mobileComboHudEl}
            isFever={isFever}
            mobileSheets={
              <>
                {settingsSheet}
                {chartSheet}
                {shortTableSheet}
                {rpgModalEl}
              </>
            }
          />
        </Suspense>
      );
    }

    let footer: JSX.Element;
    if (isReviewCleared) {
      footer = (
        <div className="os-actions">
          <button type="button" className="os-action" onClick={() => switchMode("history")} style={{ minHeight: 52 }}>
            查看紀錄
          </button>
        </div>
      );
    } else if (mode === "timed" && phase !== "run") {
      footer = (
        <div className="os-actions">
          <button type="button" className="os-action is-primary" onClick={startTimed} style={{ minHeight: 52 }}>
            {timedStartLabel}
          </button>
        </div>
      );
    } else if (mode === "roots" && rootDir === "reverse") {
      footer = (
        <div className="os-actions">
          <button
            type="button"
            className="os-action"
            disabled={verdict !== "idle"}
            onClick={() => setHintOn(true)}
          >
            提示
          </button>
          <button type="button" className="os-action" onClick={onSkipLike}>
            跳過
          </button>
          <button
            type="button"
            className="os-action is-primary"
            disabled={verdict === "idle"}
            onClick={() => nextRoot()}
          >
            下一題
          </button>
        </div>
      );
    } else {
      footer = (
        <OnScreenKeyboard
          theme={theme}
          reps={KEY_REPS}
          showRoots={showRootsOnKeys}
          collapsible={!isTouch}
          disabled={verdict !== "idle"}
          submitLabel={mode === "timed" && phase === "run" && verdict !== "idle" ? "送出" : submitLabel}
          submitDisabled={mode === "timed" && phase === "run" ? verdict !== "idle" || typed.trim() === "" : submitDisabled}
          hintDisabled={verdict !== "idle"}
          onLetter={typeLetter}
          onDelete={deleteLetter}
          onHint={() => setHintOn(true)}
          onSkip={onSkipLike}
          onSubmit={onEnterLike}
        />
      );
    }

    // Timed already auto-advances after submit, so 送出 stays disabled until the next question.
    return (
      <MobileShell
        theme={theme}
        answer={qaAnswer}
        header={header}
        modeStrip={mobileModeStrip}
        todayBar={mobileTodayBar}
        comboHud={mobileComboHudEl}
        isFever={isFever}
        stage={stageInner}
        footer={footer}
        sheets={
          <>
            {comboToastEl}
            {settingsSheet}
            {chartSheet}
            {shortTableSheet}
            {rpgModalEl}
          </>
        }
      />
    );
  }

  if (!isMobile && mode === "arena") {
    return (
      <Suspense fallback={<div className="arena3d-loading">載入 3D 戰場中…</div>}>
        <BattleArena3D
          theme={theme}
          isMobile={false}
          roots={ROOTS}
          chars={CHARS}
          reps={KEY_REPS}
          missChars={missChars}
          missRoots={missRoots}
          wordbook={wordbook}
          history={history}
          stats={{ ok, tried, streak, missChars, missRoots }}
          settings={{ autoNext, theme: themeId, colorMode, dailyGoal, sound: soundOn, comboFx, drawOrder, glyphFont, glyphSize, rpgCapsule: rpgCapsuleOn }}
          bests={bests}
          bestCombo={comboState.bestCombo}
          dailyGoal={dailyGoal}
          rpg={rpgState}
          charPrimaryCode={charPrimaryCode}
          soundOn={soundOn}
          hapticOn={hapticOn}
          sheetOpen={showRpg || themeOpen || shortcutsOpen}
          onToggleSound={toggleSound}
          onToggleHaptic={() => setHapticOn((v) => !v)}
          onExitToClassic={(m) => switchMode(m ?? "chars")}
          onOpenClassicHistory={() => switchMode("history")}
          onImportBackup={importBackup}
          onArenaRecord={handleArenaRecord}
          onToggleWordbook={toggleWordbook}
          onAddWordbookMany={addWordbookMany}
          onLookupChar={openLookupFor}
          onAttempt={({ mode: dm, ch, rootKey, correct, ms }) => {
            let graduated = false;
            if (correct && ch) {
              graduated = decayMissChar(ch);
            } else if (correct && rootKey) {
              const preview = decayMissMap(missRoots, rootKey);
              if (preview.decayed) setMissRoots((m) => decayMissMap(m, rootKey).next);
              if (preview.graduated) graduated = true;
            }
            setHistory((h) => recordAttempt(h, dm, { tried: 1, ok: correct ? 1 : 0, ms: clipMs(ms) }, localDate(), deviceIdRef.current));
            if (correct) {
              setOk((v) => v + 1);
              setTried((v) => v + 1);
              triggerRpgHit(dm, { weakGraduated: graduated });
            } else {
              setTried((v) => v + 1);
            }
          }}
          onMiss={({ ch, rootKey }) => {
            if (ch && /^[\u3400-\u9fff\uf900-\ufaff]$/.test(ch)) markMissChar(ch);
            else if (rootKey && /^[a-z]:/.test(rootKey) && rootKey.length <= 12) {
              setMissRoots((m) => ({ ...m, [rootKey]: (m[rootKey] ?? 0) + 1 }));
            }
          }}
        />
      </Suspense>
    );
  }

  const isZenEligible = mode !== "lookup" && mode !== "history";
  const zenActive = !isMobile && zenMode && isZenEligible;
  const showDesktopTodayBar = mode !== "lookup" && mode !== "history" && mode !== "article";
  const currentMissedCount =
    mode === "roots"
      ? missedRootList.length
      : mode === "short"
        ? missedShortList.length
        : missedCharList.length;

  return (
    <div
      className={"app-page" + (zenActive ? " is-zen" : "")}
      data-zen={zenActive ? "true" : undefined}
      data-mode={mode}
    >
      {zenActive ? (
        <div className="zen-floating-bar">
          <button
            type="button"
            className={"ui-pill zen-sound-btn" + (soundOn ? " is-on" : "")}
            data-testid="zen-sound-toggle"
            aria-pressed={soundOn}
            title={soundOn ? "關閉音效（⌥M）" : "開啟音效（⌥M）"}
            onClick={toggleSound}
          >
            <span aria-hidden="true">{soundOn ? "🔊" : "🔇"}</span>
            <span>{soundOn ? "音效" : "靜音"}</span>
          </button>
          <button
            type="button"
            className="ui-pill zen-exit-btn"
            data-testid="zen-exit-btn"
            title="退出專注模式（⌥Z）"
            onClick={() => setZenMode(false)}
          >
            <span>退出專注</span>
            <kbd className="kbd">⌥Z</kbd>
          </button>
        </div>
      ) : null}
      <div className="app-wrap">
        <header className="app-topbar">
          <div className="app-brand">
            <BrandMark size={38} />
            <div className="app-brand-copy">
              <h1 className="app-brand-title">無蝦米練功房</h1>
              <p className="app-brand-sub">字根・常用字・簡碼・文章・查碼，英文模式直接練</p>
            </div>
          </div>
          <div className="app-topbar-right">
            <div className="app-stats-strip">
              <div
                className={
                  "stat-pill" +
                  (streak >= 10 ? " is-streak-hot" : streak >= 3 ? " is-streak-warm" : "") +
                  (comboBurst ? " is-combo-pop" : "")
                }
              >
                <span className="stat-pill-label">{streak >= 3 ? "🔥 連對" : "連對"}</span>
                <span className="stat-pill-val">{streak}</span>
              </div>
              <div className="stat-pill">
                <span className="stat-pill-label">正確率</span>
                <span className="stat-pill-val">{pct(ok, tried)}</span>
              </div>
              <div className="stat-pill">
                <span className="stat-pill-label">答對 / 總題</span>
                <span className="stat-pill-val">{ok} / {tried}</span>
              </div>
            </div>
            <button
              type="button"
              className="ui-pill arena3d-top-launch-btn"
              data-testid="launch-arena3d"
              title="回到 3D 無雙戰場（⌥0）"
              onClick={() => switchMode("arena")}
            >
              <span aria-hidden="true">🎮</span>
              <span>3D 無雙</span>
            </button>
            <button
              type="button"
              className={"ui-pill sound-toggle-btn" + (soundOn ? " is-on" : "")}
              data-testid="sound-toggle"
              aria-pressed={soundOn}
              title={soundOn ? "關閉全站與 RPG 音效（⌥M）" : "開啟全站與 RPG 音效（⌥M）"}
              onClick={toggleSound}
            >
              <span aria-hidden="true">{soundOn ? "🔊" : "🔇"}</span>
              <span>{soundOn ? "音效" : "靜音"}</span>
            </button>
            <button
              type="button"
              className={"ui-pill combo-fx-toggle-btn" + (comboFx ? " is-on" : "")}
              data-testid="combo-fx-toggle"
              aria-pressed={comboFx}
              title={comboFx ? "關閉連擊狂熱特效" : "開啟連擊狂熱特效"}
              onClick={() => setComboFx((v) => !v)}
            >
              <span aria-hidden="true">🔥</span>
              <span>{comboFx ? "特效" : "無特效"}</span>
            </button>
            {rpgCapsuleOn ? (
              <RpgCapsule state={rpgState} pulse={rpgPulse} onClick={() => setShowRpg(true)} />
            ) : null}
            <DesktopThemeBar
              open={themeOpen}
              onOpenChange={setThemeOpen}
              rpgCapsuleOn={rpgCapsuleOn}
              onToggleRpgCapsule={() => setRpgCapsuleOn((v) => !v)}
            />
          </div>
        </header>

        <SegmentedControl
          value={mode}
          onChange={(v) => switchMode(v)}
          options={[
            { value: "roots", label: "字根練習", kbd: "⌥1", group: "practice" },
            { value: "short", label: "簡碼練習", kbd: "⌥7", group: "practice" },
            { value: "chars", label: "常用字", kbd: "⌥2", group: "practice" },
            { value: "phrases", label: "詞彙連打", kbd: "⌥8", group: "practice" },
            { value: "article", label: "文章練習", kbd: "⌥4", group: "practice" },
            { value: "timed", label: "限時挑戰", kbd: "⌥3", group: "practice" },
            { value: "fun", label: "趣味館", kbd: "⌥9", group: "fun" },
            { value: "lookup", label: "查碼", kbd: "⌥5", group: "tools" },
            { value: "history", label: "紀錄", kbd: "⌥6", group: "tools" },
          ]}
        />

        <div className="sub-toolbar">
          <div className="sub-toolbar-group">
            {mode === "article" || mode === "phrases" || mode === "fun" || mode === "lookup" || mode === "history" ? null : mode === "short" ? (
              <>
                {SHORT_TIERS.map((t) => (
                  <Pill
                    key={t.v}
                    testId={"short-tier-" + t.v}
                    label={t.label}
                    kbd={"⌥" + t.key}
                    title={review ? "複習錯字涵蓋全部簡碼，關閉複習後可切換分級" : undefined}
                    on={shortTier === t.v}
                    onClick={() => {
                      setShortTier(t.v);
                      if (t.v === "one") setShortGroup("all");
                    }}
                    disabled={review}
                  />
                ))}
              </>
            ) : mode !== "roots" ? (
              <>
                {DIFFS.map((d) => (
                  <Pill
                    key={d.v}
                    testId={"char-diff-" + d.v}
                    label={"前" + d.v + "字"}
                    kbd={"⌥" + d.key}
                    title={review ? "複習錯字涵蓋全部 1,000 字，關閉複習後可切換字數範圍" : undefined}
                    on={diff === d.v}
                    onClick={() => setDiff(d.v)}
                    disabled={busyTimed || review}
                  />
                ))}
              </>
            ) : (
              <>
                <Pill label="看字根打按鍵" kbd="⌥Q" on={rootDir === "forward"} onClick={() => setRootDir("forward")} />
                <Pill label="看按鍵認字根" kbd="⌥W" on={rootDir === "reverse"} onClick={() => setRootDir("reverse")} />
              </>
            )}
            {mode === "article" || mode === "phrases" || mode === "fun" || mode === "lookup" || mode === "history" ? null : (
              <Pill
                label="複習錯字"
                kbd="⌥R"
                title={!canReview && !review ? "目前還沒有錯字紀錄，先練幾題再複習" : "複習錯字（⌥R）"}
                on={review}
                disabled={!canReview && !review}
                onClick={() => setReview(!review)}
              />
            )}
            {mode === "chars" || mode === "short" || mode === "timed" ? (
              <Pill
                testId="draw-order-toggle"
                label={drawOrder === "random" ? "完全隨機" : "字頻優先"}
                title={
                  drawOrder === "random"
                    ? "目前：完全隨機（均勻洗牌不重複，點擊改為字頻優先）"
                    : "目前：字頻優先（常用字較早出現，點擊改為完全隨機）"
                }
                on={drawOrder === "weighted"}
                disabled={busyTimed}
                onClick={() => setDrawOrder((d) => (d === "random" ? "weighted" : "random"))}
              />
            ) : null}
            {mode === "roots" || mode === "chars" || mode === "short" ? (
              <Pill
                testId="auto-next-toggle"
                label="自動下一題"
                title="答對後 0.6 秒自動切換下一題"
                on={autoNext}
                onClick={() => setAutoNext((v) => !v)}
              />
            ) : null}
            {mode === "short" ? (
              <Pill
                testId="short-table-toggle"
                label={showShortTable ? "收起簡碼表" : "開啟簡碼表"}
                kbd="⌥J"
                on={showShortTable}
                onClick={() => setShowShortTable(!showShortTable)}
              />
            ) : null}
            <Pill
              label={showKb ? "收起字根表" : "開啟字根表"}
              kbd="⌥K"
              on={showKb}
              onClick={() => setShowKb(!showKb)}
            />
          </div>
          <div className="sub-toolbar-right">
            {isZenEligible ? (
              <button
                type="button"
                className={"ui-pill zen-mode-toggle" + (zenMode ? " is-on" : "")}
                data-testid="zen-mode-toggle"
                aria-pressed={zenMode}
                title="切換專注模式（⌥Z）"
                onClick={() => setZenMode((z) => !z)}
              >
                <span>專注模式</span>
                <kbd className="kbd">⌥Z</kbd>
              </button>
            ) : null}
            <button
              type="button"
              className={"ui-pill shortcuts-trigger" + (shortcutsOpen ? " is-on" : "")}
              data-testid="shortcuts-btn"
              aria-expanded={shortcutsOpen}
              aria-haspopup="dialog"
              title="開啟快捷鍵總表（?）"
              onClick={() => setShortcutsOpen((o) => !o)}
            >
              <span className="shortcuts-q-mark" aria-hidden="true">?</span>
              <span>快捷鍵</span>
            </button>
          </div>
        </div>

        {mode === "roots" ? (
          <div className="root-cat-bar" data-testid="root-cat-bar" role="group" aria-label="字根分類篩選">
            {ROOT_FILTER_CATS.map((cat) => (
              <button
                key={cat}
                type="button"
                data-testid={"root-cat-" + cat}
                aria-pressed={rootCat === cat}
                className={"ui-pill root-cat-pill" + (rootCat === cat ? " is-on" : "")}
                onClick={() => setRootCat(cat)}
              >
                {rootFilterCatLabel(cat)} ({rootCatCounts[cat]})
              </button>
            ))}
          </div>
        ) : null}

        {mode === "short" && shortTier !== "one" ? (
          <div className="short-group-bar" data-testid="short-group-bar" role="group" aria-label="二碼記憶分群篩選">
            {SHORT_MEMORY_GROUPS.map((g) => (
              <button
                key={g.v}
                type="button"
                data-testid={"short-group-" + g.v}
                aria-pressed={shortGroup === g.v}
                className={"ui-pill root-cat-pill" + (shortGroup === g.v ? " is-on" : "")}
                disabled={review}
                title={g.desc}
                onClick={() => setShortGroup(g.v)}
              >
                {g.label} ({shortGroupCounts[g.v]})
              </button>
            ))}
          </div>
        ) : null}

        {mode === "short" && showShortTable ? (
          <section className="stage-card aux-chart-card">
            <h2 style={{ ...theme.font.heading3, margin: "0 0 12px", fontWeight: theme.weight.semibold }}>簡碼速查表</h2>
            <ShortCodeChart items={baseShortPool} tier={shortTier} />
          </section>
        ) : null}

        {showKb ? (
          <section className="stage-card aux-chart-card">
            <h2 style={{ ...theme.font.heading3, margin: "0 0 12px", fontWeight: theme.weight.semibold }}>鍵盤字根表</h2>
            <KeyboardChart activeKeys={activeKeys} stepMap={kbStepInfo.map} stepKind={kbStepInfo.kind} />
          </section>
        ) : null}

        {showDesktopTodayBar ? (
          <div
            className={"desktop-today-bar" + (todayInfo.done ? " is-done" : "")}
            data-testid="today-card"
          >
            <div className="desktop-today-left">
              <span className="desktop-today-text">
                {todayInfo.done ? "✓ " : ""}今日 <strong>{todayInfo.tried}</strong> / {dailyGoal} 題
              </span>
              <span className="desktop-today-track" aria-hidden="true">
                <span
                  className={"desktop-today-fill" + (todayInfo.done ? " is-done" : "")}
                  style={{ width: todayInfo.pct + "%" }}
                />
              </span>
              <button
                type="button"
                className="today-goal-btn"
                data-testid="daily-goal-btn"
                title="點擊切換每日目標（30／50／100／200 題）"
                onClick={cycleDailyGoal}
              >
                目標 {dailyGoal}
              </button>
              <span className="today-dot" aria-hidden="true">·</span>
              <span className={streakDays > 0 ? "today-streak-on" : "today-streak-off"}>
                {streakDays > 0 ? "🔥 連續 " + streakDays + " 天" : "今天開始累積天數"}
              </span>
            </div>
            <div className="desktop-today-actions">
              {totalWeakCount > 0 ? (
                <button
                  type="button"
                  className={"desktop-today-cta" + (review ? " is-active" : "")}
                  data-testid="today-review-cta"
                  disabled={review}
                  onClick={startWeakReview}
                >
                  {review ? "弱點複習中" : `弱點複習 (${totalWeakCount}) →`}
                </button>
              ) : null}
              {wordbook.length > 0 ? (
                <button
                  type="button"
                  className="desktop-today-cta"
                  data-testid="today-wordbook-cta"
                  onClick={() => {
                    switchMode("lookup");
                    setWordbookPracticeTick((t) => t + 1);
                  }}
                >
                  ★ 生字本 ({wordbook.length})
                </button>
              ) : null}
              {currentMissedCount > 0 ? (
                <button
                  type="button"
                  className={"desktop-today-cta is-subtle" + (showMissed ? " is-on" : "")}
                  data-testid="desktop-missed-toggle"
                  aria-expanded={showMissed}
                  onClick={() => setShowMissed((v) => !v)}
                >
                  {showMissed ? "收起常錯" : `常錯 (${currentMissedCount})`}
                </button>
              ) : null}
            </div>
          </div>
        ) : null}

        <div className="desktop-workspace">
          <div
            className={"desktop-main-col" + (isFever ? " is-fever-stage" : "")}
            data-fever={isFever ? "true" : undefined}
          >
            {desktopComboHudEl}
        {mode === "roots" ? (
          <section className="stage-card">
            {rootQ ? (
              rootDir === "forward" ? (
                <div className="stage-center">
                  <div className={"stage-meta" + (review ? " is-review" : "")} data-review={review ? "true" : undefined}>
                    {review ? `複習弱點（剩 ${rootPool.length} 個字根）· ${rootQ.cat}` : rootQ.cat}
                  </div>
                  <div
                    key={verdict === "idle" ? "idle" : "v-" + animTick}
                    className={"glyph-stage" + (verdict === "ok" ? " is-ok" : verdict === "bad" ? " is-bad" : "")}
                  >
                    {rootQ.glyph}
                  </div>
                  <p style={{ ...theme.font.caption, color: theme.text.tertiary, margin: 0 }}>
                    打出對應的英文鍵，按送出才會判斷。
                  </p>
                  <input
                    ref={inputRef}
                    value={typed}
                    onChange={(e) => {
                      const next = e.target.value;
                      if (soundOn && next.length > typed.length) playKeySound();
                      setTyped(next);
                    }}
                    aria-label="字根對應按鍵"
                    autoCapitalize="none"
                    autoCorrect="off"
                    autoComplete="off"
                    spellCheck={false}
                    lang="en"
                    inputMode="text"
                    maxLength={2}
                    className={"code-input" + (verdict === "ok" ? " is-ok" : verdict === "bad" ? " is-bad" : "")}
                  />
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 8, justifyContent: "center" }}>
                    <Action label="送出" kbd="Enter" primary onClick={() => submitRoot(typed)} disabled={verdict !== "idle"} />
                    <Action
                      label="提示"
                      kbd="/"
                      onClick={() => setHintOn(true)}
                      disabled={verdict !== "idle"}
                    />
                    <Action label="下一題" kbd="Esc" onClick={() => nextRoot()} />
                  </div>
                  {hintOn || verdict !== "idle" ? (
                    <>
                      <p style={{ ...theme.font.body1, color: theme.text.secondary, margin: 0, textAlign: "center" }}>
                        {rootQ.memo}
                      </p>
                      {confusableTipForRoot(rootQ.key, rootQ.glyph) ? (
                        <p
                          data-testid="root-confusable-tip"
                          style={{ ...theme.font.caption, color: theme.text.accent, margin: 0, textAlign: "center" }}
                        >
                          ⚠️ {confusableTipForRoot(rootQ.key, rootQ.glyph)}
                        </p>
                      ) : null}
                    </>
                  ) : null}
                  {verdict === "ok" ? (
                    <div style={{ textAlign: "center" }}>
                      <p style={{ ...theme.font.body1, color: theme.text.success, margin: "0 0 6px", fontWeight: theme.weight.semibold }}>
                        答對了，{rootQ.glyph} 就是 {up(rootQ.key)} 鍵。
                      </p>
                      {graduatedBadgeEl}
                      <KeycapBreakdown code={rootQ.key} verdict="ok" reps={KEY_REPS} />
                    </div>
                  ) : null}
                  {verdict === "bad" ? (
                    <div style={{ textAlign: "center" }}>
                      <p style={{ ...theme.font.body1, color: theme.text.danger, margin: "0 0 6px", fontWeight: theme.weight.semibold }}>
                        不對。正確答案是 {up(rootQ.key)} 鍵（{KEY_REPS[rootQ.key]}）。
                      </p>
                      <KeycapBreakdown code={rootQ.key} typedCode={typed} verdict="bad" reps={KEY_REPS} />
                    </div>
                  ) : null}
                </div>
              ) : (
                <div className="stage-center">
                  <div className={"stage-meta" + (review ? " is-review" : "")} data-review={review ? "true" : undefined}>
                    {review ? `複習弱點（剩 ${rootPool.length} 個字根）· 看按鍵認字根` : "看按鍵認字根"}
                  </div>
                  <div
                    key={verdict === "idle" ? "idle" : "v-" + animTick}
                    className={"glyph-stage is-reverse" + (verdict === "ok" ? " is-ok" : verdict === "bad" ? " is-bad" : "")}
                  >
                    {rootQ ? up(rootQ.key) : ""}
                  </div>
                  <p style={{ ...theme.font.caption, color: theme.text.tertiary, margin: 0 }}>按 1–4 選對應字根。</p>
                  <div className="desktop-choice-grid">
                    {choices.map((ch, i) => {
                      const id = rootId(ch);
                      const correct = verdict !== "idle" && ch.key === rootQ.key;
                      const wrong = verdict === "bad" && pickedId === id && !correct;
                      return (
                        <button
                          key={id + ch.cat}
                          type="button"
                          className={"desktop-choice-btn" + (correct ? " is-correct" : "") + (wrong ? " is-wrong" : "")}
                          disabled={verdict !== "idle"}
                          onClick={() => pickChoice(ch)}
                        >
                          <div style={{ fontSize: 11, color: theme.text.tertiary, lineHeight: 1 }}>{i + 1}</div>
                          {ch.glyph}
                        </button>
                      );
                    })}
                  </div>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 8, justifyContent: "center" }}>
                    <Action label="提示" kbd="/" onClick={() => setHintOn(true)} disabled={verdict !== "idle"} />
                    <Action label="下一題" kbd="Esc" onClick={() => nextRoot()} />
                  </div>
                  {hintOn && verdict === "idle" ? (
                    <p style={{ ...theme.font.body1, color: theme.text.secondary, margin: 0, textAlign: "center" }}>
                      這個鍵的代表字根：{KEY_REPS[rootQ.key]}
                    </p>
                  ) : null}
                  {verdict === "ok" ? (
                    <div style={{ textAlign: "center" }}>
                      <p style={{ ...theme.font.body1, color: theme.text.success, margin: 0, fontWeight: theme.weight.semibold }}>
                        答對了。
                      </p>
                      {confusableTipForRoot(rootQ.key, rootQ.glyph) ? (
                        <p
                          data-testid="root-confusable-tip"
                          style={{ ...theme.font.caption, color: theme.text.accent, margin: "4px 0 0", textAlign: "center" }}
                        >
                          ⚠️ {confusableTipForRoot(rootQ.key, rootQ.glyph)}
                        </p>
                      ) : null}
                      {graduatedBadgeEl}
                    </div>
                  ) : null}
                  {verdict === "bad" ? (
                    <div style={{ textAlign: "center" }}>
                      <p style={{ ...theme.font.body1, color: theme.text.danger, margin: 0, fontWeight: theme.weight.semibold, textAlign: "center" }}>
                        不對。{up(rootQ.key)} 鍵的字根是 {KEY_REPS[rootQ.key]} （此題正解 {rootQ.glyph}）。
                      </p>
                      {confusableTipForRoot(rootQ.key, rootQ.glyph) ? (
                        <p
                          data-testid="root-confusable-tip"
                          style={{ ...theme.font.caption, color: theme.text.accent, margin: "4px 0 0", textAlign: "center" }}
                        >
                          ⚠️ {confusableTipForRoot(rootQ.key, rootQ.glyph)}
                        </p>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              )
            ) : isRootCatEmpty ? (
              rootCatEmptyEl
            ) : review && rootPool.length === 0 ? (
              reviewClearedEl
            ) : (
              <p style={{ ...theme.font.body1, color: theme.text.secondary, margin: 0 }}>目前沒有可練的字根。</p>
            )}
          </section>
        ) : null}

        {mode === "chars" ? (
          <section className="stage-card">
            {charQ ? (
              <div className="stage-center">
                <div className={"stage-meta" + (review ? " is-review" : "")} data-review={review ? "true" : undefined}>
                  {review
                    ? `複習弱點（全部範圍・剩 ${pool.length} 字）· 教育部字頻第 ${charQ.r} 字`
                    : `教育部字頻第 ${charQ.r} 字`}
                </div>
                <div
                  key={verdict === "idle" ? "idle" : "v-" + animTick}
                  className={"glyph-stage" + (verdict === "ok" ? " is-ok" : verdict === "bad" ? " is-bad" : "")}
                >
                  {charQ.c}
                </div>
                <p style={{ ...theme.font.caption, color: theme.text.tertiary, margin: 0, textAlign: "center" }}>
                  輸入字碼後按送出。有簡碼先記簡碼，全碼也算對。
                </p>
                <input
                  ref={inputRef}
                  value={typed}
                  onChange={(e) => {
                    const next = e.target.value;
                    if (soundOn && next.length > typed.length) playKeySound();
                    setTyped(next);
                  }}
                  aria-label="嘸蝦米字碼"
                  autoCapitalize="none"
                  autoCorrect="off"
                  autoComplete="off"
                  spellCheck={false}
                  lang="en"
                  inputMode="text"
                  maxLength={6}
                  className={"code-input" + (verdict === "ok" ? " is-ok" : verdict === "bad" ? " is-bad" : "")}
                />
                <div style={{ display: "flex", flexWrap: "wrap", gap: 8, justifyContent: "center" }}>
                  <Action label="送出" kbd="Enter" primary onClick={() => submitChar(typed, false)} disabled={verdict !== "idle"} />
                  <Action label="提示" kbd="/" onClick={() => setHintOn(true)} disabled={verdict !== "idle"} />
                  <Action label="下一題" kbd="Esc" onClick={() => nextChar()} />
                </div>
                {hintOn && verdict === "idle" ? (
                  <p style={{ ...theme.font.body1, color: theme.text.accent, margin: 0 }}>第一碼是 {hintOf(charQ)}</p>
                ) : null}
                {verdict === "ok" ? (
                  <div style={{ textAlign: "center", maxWidth: 520 }}>
                    <p style={{ ...theme.font.body1, color: theme.text.success, margin: "0 0 6px", fontWeight: theme.weight.semibold }}>
                      答對了。{charExplain}
                    </p>
                    <p style={{ ...theme.font.caption, color: theme.text.secondary, margin: 0, overflowWrap: "anywhere" }}>
                      字根：{breakdown(charQ.k[0])}
                    </p>
                    {graduatedBadgeEl}
                    <KeycapBreakdown code={charQ.k[0]} verdict="ok" reps={KEY_REPS} />
                    <SimpHintBar hints={charSimpHints} reps={KEY_REPS} shownCodes={[charQ.k[0]]} />
                    {renderDrillActions(charQ.c)}
                  </div>
                ) : null}
                {verdict === "bad" ? (
                  <div style={{ textAlign: "center", maxWidth: 520 }}>
                    <p style={{ ...theme.font.body1, color: theme.text.danger, margin: "0 0 6px", fontWeight: theme.weight.semibold }}>
                      不對。{charExplain}
                    </p>
                    <p style={{ ...theme.font.caption, color: theme.text.secondary, margin: 0, overflowWrap: "anywhere" }}>
                      字根：{breakdown(charQ.k[0])}
                      {charQ.k[1] ? " 　另一碼：" + breakdown(charQ.k.find((x) => x.length >= 3) ?? charQ.k[1]) : ""}
                    </p>
                    <KeycapBreakdown
                      code={charQ.k[0]}
                      altCode={charQ.k[1] ? (charQ.k.find((x) => x.length >= 3) ?? charQ.k[1]) : undefined}
                      altLabel="另一碼"
                      typedCode={typed}
                      verdict="bad"
                      reps={KEY_REPS}
                    />
                    <SimpHintBar
                      hints={charSimpHints}
                      reps={KEY_REPS}
                      shownCodes={[
                        charQ.k[0],
                        ...(charQ.k[1] ? [charQ.k.find((x) => x.length >= 3) ?? charQ.k[1]] : []),
                      ]}
                    />
                    {renderDrillActions(charQ.c)}
                  </div>
                ) : null}
              </div>
            ) : review && pool.length === 0 ? (
              reviewClearedEl
            ) : (
              <p style={{ ...theme.font.body1, color: theme.text.secondary, margin: 0 }}>目前沒有可練的字。</p>
            )}
          </section>
        ) : null}

        {mode === "short" ? (
          <section className="stage-card" data-testid="short-stage">
            {charQ ? (() => {
              const sc0 = shortCodesOf(charQ)[0] ?? charQ.k[0];
              const fc0 = fullCodesOf(charQ)[0];
              return (
                <div className="stage-center">
                  <div className={"stage-meta" + (review ? " is-review" : "")} data-review={review ? "true" : undefined}>
                    {review
                      ? `複習弱點（全部簡碼・剩 ${shortPool.length} 字）· 教育部字頻第 ${charQ.r} 字`
                      : `${shortTierTitle(shortTier, shortPool.length)} · 教育部字頻第 ${charQ.r} 字`}
                  </div>
                  <div
                    key={verdict === "idle" ? "idle" : "v-" + animTick}
                    className={"glyph-stage" + (verdict === "ok" ? " is-ok" : verdict === "bad" ? " is-bad" : "")}
                    data-testid="short-glyph"
                  >
                    {charQ.c}
                  </div>
                  <p style={{ ...theme.font.caption, color: theme.text.tertiary, margin: 0, textAlign: "center" }}>
                    這題只收簡碼（1～2 鍵）；如果不小心打出全碼，系統會提醒你簡碼。
                  </p>
                  <input
                    ref={inputRef}
                    value={typed}
                    onChange={(e) => {
                      const next = e.target.value;
                      if (soundOn && next.length > typed.length) playKeySound();
                      setTyped(next);
                    }}
                    aria-label="嘸蝦米簡碼"
                    autoCapitalize="none"
                    autoCorrect="off"
                    autoComplete="off"
                    spellCheck={false}
                    lang="en"
                    inputMode="text"
                    maxLength={6}
                    className={"code-input" + (verdict === "ok" ? " is-ok" : verdict === "bad" ? " is-bad" : "")}
                  />
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 8, justifyContent: "center" }}>
                    <Action label="送出" kbd="Enter" primary onClick={() => submitShort(typed)} disabled={verdict !== "idle"} />
                    <Action label="提示" kbd="/" onClick={() => setHintOn(true)} disabled={verdict !== "idle"} />
                    <Action label="下一題" kbd="Esc" onClick={() => nextShort()} />
                  </div>
                  {hintOn && verdict === "idle" ? (
                    <p style={{ ...theme.font.body1, color: theme.text.accent, margin: 0 }} data-testid="short-hint">
                      {shortHintText(charQ, KEY_REPS)}
                    </p>
                  ) : null}
                  {verdict !== "idle" && shortGrade ? (
                    <div style={{ textAlign: "center", maxWidth: 520 }} data-testid="short-feedback">
                      <p
                        style={{
                          ...theme.font.body1,
                          color: verdict === "ok" ? theme.text.success : theme.text.danger,
                          margin: "0 0 6px",
                          fontWeight: theme.weight.semibold,
                        }}
                      >
                        {shortFeedbackMsg}
                      </p>
                      <p style={{ ...theme.font.caption, color: theme.text.secondary, margin: 0, overflowWrap: "anywhere" }}>
                        簡碼字根：{breakdown(sc0)}
                        {!shortGrade.ok && fc0 ? " 　全碼字根：" + breakdown(fc0) : ""}
                      </p>
                      {shortMemoryRuleHint(charQ) ? (
                        <p
                          data-testid="short-rule-hint"
                          style={{ ...theme.font.caption, color: theme.text.accent, margin: "4px 0 0", fontWeight: theme.weight.semibold }}
                        >
                          記憶法：{shortMemoryRuleHint(charQ)}
                        </p>
                      ) : null}
                      {graduatedBadgeEl}
                      <KeycapBreakdown
                        code={sc0}
                        altCode={!shortGrade.ok && fc0 ? fc0 : undefined}
                        altLabel="全碼"
                        typedCode={typed}
                        verdict={verdict === "ok" ? "ok" : "bad"}
                        reps={KEY_REPS}
                        label={verdict === "ok" ? "簡碼" : "簡碼正解"}
                      />
                      <SimpHintBar
                        hints={charSimpHints}
                        reps={KEY_REPS}
                        shownCodes={!shortGrade.ok && fc0 ? [sc0, fc0] : [sc0]}
                      />
                      {renderDrillActions(charQ.c)}
                    </div>
                  ) : null}
                </div>
              );
            })() : review && shortPool.length === 0 ? (
              reviewClearedEl
            ) : (
              <p style={{ ...theme.font.body1, color: theme.text.secondary, margin: 0 }}>目前沒有可練的簡碼字。</p>
            )}
          </section>
        ) : null}

        {mode === "lookup" ? (
          <Suspense fallback={<section className="stage-card">載入中…</section>}>
            <LookupMode
              theme={theme}
              isMobile={false}
              reps={KEY_REPS}
              wordbook={wordbook}
              autoNext={autoNext}
              soundOn={soundOn}
              sheetOpen={themeOpen || shortcutsOpen || showRpg}
              startPracticeTick={wordbookPracticeTick}
              prefillQuery={lookupPrefill.text}
              prefillTick={lookupPrefill.tick}
              onToggleWordbook={toggleWordbook}
              onAddWordbookMany={addWordbookMany}
              onRemoveWordbook={(ch) => setWordbook((w) => removeWordbookChar(w, ch))}
              onClearWordbook={() => setWordbook([])}
              onWordbookAttempt={({ ch, correct, ms }) => {
                let graduated = false;
                if (correct && ch) graduated = decayMissChar(ch);
                setHistory((h) => recordAttempt(h, "chars", { tried: 1, ok: correct ? 1 : 0, ms: clipMs(ms) }, localDate(), deviceIdRef.current));
                recordComboHit(correct);
                if (correct) triggerRpgHit("chars", { weakGraduated: graduated });
              }}
              onOpenSettings={() => undefined}
            />
          </Suspense>
        ) : null}

        {mode === "fun" ? (
          <Suspense fallback={<section className="stage-card">載入中…</section>}>
            <FunHub
              theme={theme}
              isMobile={false}
              chars={CHARS}
              reps={KEY_REPS}
              sheetOpen={themeOpen || shortcutsOpen || showRpg}
              autoNext={autoNext}
              soundOn={soundOn}
              wordbook={wordbook}
              missChars={missChars}
              rainBest={bests.rainBest}
              dailyStore={bests.dailyChallenge}
              onToggleWordbook={toggleWordbook}
              onAddWordbookMany={addWordbookMany}
              onLookupChar={openLookupFor}
              onMiss={(ch) => {
                if (CHAR_SET.has(ch)) markMissChar(ch);
              }}
              onAttempt={({ game, ch, correct, ms }) => {
                let graduated = false;
                if (correct && ch) graduated = decayMissChar(ch);
                const drillMode: DrillMode = game === "daily" ? "daily" : game === "rain" ? "rain" : "puzzle";
                setHistory((h) => recordAttempt(h, drillMode, { tried: 1, ok: correct ? 1 : 0, ms: clipMs(ms) }, localDate(), deviceIdRef.current));
                recordComboHit(correct);
                if (correct) triggerRpgHit(drillMode, { weakGraduated: graduated });
              }}
              onRainFinish={handleRainFinish}
              onDailyFinish={handleDailyFinish}
              onActiveChange={handleActiveChange}
              onOpenSettings={() => undefined}
            />
          </Suspense>
        ) : null}

        {mode === "phrases" ? (
          <Suspense fallback={<section className="stage-card">載入中…</section>}>
            <PhraseMode
              theme={theme}
              isMobile={false}
              reps={KEY_REPS}
              sheetOpen={themeOpen || shortcutsOpen || showRpg}
              soundOn={soundOn}
              wordbook={wordbook}
              onToggleWordbook={toggleWordbook}
              onLookupChar={openLookupFor}
              onMiss={(ch) => {
                if (CHAR_SET.has(ch)) markMissChar(ch);
              }}
              onAttempt={({ ch, correct, ms }) => {
                let graduated = false;
                if (correct && ch) graduated = decayMissChar(ch);
                setHistory((h) => recordAttempt(h, "phrases", { tried: 1, ok: correct ? 1 : 0, ms: clipMs(ms) }, localDate(), deviceIdRef.current));
                recordComboHit(correct);
                if (correct) triggerRpgHit("phrases", { weakGraduated: graduated });
              }}
              onActiveChange={handleActiveChange}
              onOpenSettings={() => undefined}
            />
          </Suspense>
        ) : null}

        {mode === "history" ? (
          <Suspense fallback={<section className="stage-card">載入中…</section>}>
            <HistoryMode
              theme={theme}
              isMobile={false}
              history={history}
              stats={{ ok, tried, streak, missChars, missRoots }}
              settings={{ autoNext, theme: themeId, colorMode, dailyGoal, sound: soundOn, comboFx, drawOrder, glyphFont, glyphSize, rpgCapsule: rpgCapsuleOn }}
              bests={bests}
              bestCombo={comboState.bestCombo}
              wordbook={wordbook}
              rpg={rpgState}
              reps={KEY_REPS}
              charPrimaryCode={charPrimaryCode}
              onStartWeakReview={startWeakReview}
              onLookupChar={openLookupFor}
              onToggleWordbook={toggleWordbook}
              onAddWordbookMany={addWordbookMany}
              onOpenSettings={() => undefined}
              onImport={importBackup}
            />
          </Suspense>
        ) : null}

        {mode === "article" ? (
          <Suspense fallback={<section className="stage-card">載入中…</section>}>
            <ArticleMode
              theme={theme}
              isMobile={false}
              reps={KEY_REPS}
              sheetOpen={showRpg}
              bestCpm={bests.articleBestCpm?.cpm}
              wordbook={wordbook}
              onToggleWordbook={toggleWordbook}
              onAddWordbookMany={addWordbookMany}
              onLookupChar={openLookupFor}
              onMiss={(ch) => {
                if (CHAR_SET.has(ch)) markMissChar(ch);
              }}
              onComboHit={(correct) => {
                recordComboHit(correct);
              }}
              onAttempt={({ ch, correct, ms }) => {
                let graduated = false;
                if (correct && ch) graduated = decayMissChar(ch);
                setHistory((h) => recordAttempt(h, "article", { tried: 1, ok: correct ? 1 : 0, ms: clipMs(ms) }, localDate(), deviceIdRef.current));
                if (correct) triggerRpgHit("article", { weakGraduated: graduated });
              }}
              onFinish={({ cpm, accuracy }) => {
                const res = recordArticleRun(bests, { cpm, accuracy, date: localDate() });
                if (res.isNewBest) {
                  setBests(res.bests);
                  if (soundOn) playFanfareSound();
                }
              }}
              onActiveChange={handleActiveChange}
              onOpenSettings={() => undefined}
            />
          </Suspense>
        ) : null}

        {mode === "timed" ? (
          <section className="stage-card">
            {phase === "idle" ? (
              <div className="stage-center">
                <div className="stage-meta">60 秒限時挑戰</div>
                <p style={{ ...theme.font.body1, color: theme.text.secondary, margin: 0 }}>
                  60 秒限時，練教育部字頻前 {diff} 字。結束會看得分、正確率和每分鐘字數。
                </p>
                {curTimedBest ? (
                  <div className="timed-best-badge" data-testid="timed-best-badge">
                    🏆 個人最佳（前 {diff} 字）：{curTimedBest.score} 字／分（正確率 {pct(curTimedBest.score, curTimedBest.tried)}）
                  </div>
                ) : null}
                <Action label="開始挑戰" kbd="Enter" primary onClick={startTimed} />
              </div>
            ) : null}
            {phase === "run" && charQ ? (
              <div className="stage-center">
                <div className="timed-hud">
                  <div className="timed-hud-row">
                    <span
                      style={{
                        ...theme.font.heading3,
                        fontWeight: theme.weight.semibold,
                        color: left <= 10 ? theme.text.danger : theme.text.primary,
                      }}
                    >
                      剩餘 {left} 秒
                    </span>
                    <span style={{ ...theme.font.body1, color: theme.text.secondary }}>已答對 {tOk}</span>
                  </div>
                  <div className="timed-bar-track" aria-hidden="true">
                    <div
                      className={"timed-bar-fill" + (left <= 10 ? " is-urgent" : "")}
                      style={{ width: Math.max(0, Math.min(100, (left / 60) * 100)) + "%" }}
                    />
                  </div>
                </div>
                <div
                  key={verdict === "idle" ? "idle" : "v-" + animTick}
                  className={"glyph-stage" + (verdict === "ok" ? " is-ok" : verdict === "bad" ? " is-bad" : "")}
                >
                  {charQ.c}
                </div>
                <input
                  ref={inputRef}
                  value={typed}
                  onChange={(e) => {
                    const next = e.target.value;
                    if (soundOn && next.length > typed.length) playKeySound();
                    setTyped(next);
                  }}
                  aria-label="限時挑戰字碼"
                  autoCapitalize="none"
                  autoCorrect="off"
                  autoComplete="off"
                  spellCheck={false}
                  lang="en"
                  inputMode="text"
                  maxLength={6}
                  className={"code-input" + (verdict === "ok" ? " is-ok" : verdict === "bad" ? " is-bad" : "")}
                />
                <div style={{ display: "flex", flexWrap: "wrap", gap: 8, justifyContent: "center" }}>
                  <Action label="送出" kbd="Enter" primary onClick={() => submitChar(typed, true)} disabled={verdict !== "idle"} />
                  <Action label="提示" kbd="/" onClick={() => setHintOn(true)} disabled={verdict !== "idle"} />
                </div>
                {hintOn && verdict === "idle" ? (
                  <p style={{ ...theme.font.body1, color: theme.text.accent, margin: 0 }}>第一碼是 {hintOf(charQ)}</p>
                ) : null}
                {verdict === "ok" ? (
                  <p style={{ ...theme.font.body1, color: theme.text.success, margin: 0 }}>{charExplain}</p>
                ) : null}
                {verdict === "bad" ? (
                  <p style={{ ...theme.font.body1, color: theme.text.danger, margin: 0, textAlign: "center" }}>
                    {charExplain}字根：{breakdown(charQ.k[0])}
                  </p>
                ) : null}
              </div>
            ) : null}
            {phase === "over" ? (
              <div className="stage-center timed-result-card" data-testid="timed-result">
                <div className="timed-result-head">
                  {timedRunSummary?.isNewBest ? (
                    <span className="timed-new-best-badge" data-testid="timed-new-best">
                      🏆 破個人紀錄！
                    </span>
                  ) : null}
                  <h2 style={{ ...theme.font.heading2, margin: 0, fontWeight: theme.weight.semibold }}>時間到！</h2>
                </div>
                <p style={{ ...theme.font.body1, margin: 0 }}>
                  得分 {tOk} ，正確率 {pct(tOk, tTried)} ，{tOk} 字／分。
                </p>
                <div className="timed-result-grid">
                  <div className="timed-result-stat">
                    <span className="timed-result-label">得分</span>
                    <span className="timed-result-val">{tOk} 字/分</span>
                  </div>
                  <div className="timed-result-stat">
                    <span className="timed-result-label">正確率</span>
                    <span className="timed-result-val">{pct(tOk, tTried)}</span>
                  </div>
                  <div className="timed-result-stat">
                    <span className="timed-result-label">個人最佳</span>
                    <span className="timed-result-val">
                      {curTimedBest ? curTimedBest.score + " 字/分" : "—"}
                    </span>
                  </div>
                </div>
                {bests.timedRecent.length > 0 ? (
                  <div className="timed-recent-list">
                    {bests.timedRecent.slice(0, 5).map((r, i) => (
                      <span key={r.date + "-" + i} className="timed-recent-chip">
                        {r.date.slice(5)} · 前{r.diff} · {r.score} 字/分
                      </span>
                    ))}
                  </div>
                ) : null}
                <Action label="再來一次" kbd="Enter" primary onClick={startTimed} />
              </div>
            ) : null}
          </section>
        ) : null}

          </div>
        </div>

        {showDesktopTodayBar && showMissed && currentMissedCount > 0 ? (
          <section className="stage-card desktop-missed-panel" data-testid="desktop-missed-panel">
            <div className="desktop-missed-head">
              <h2 style={{ ...theme.font.heading3, margin: 0, fontWeight: theme.weight.semibold }}>這輪最常錯的</h2>
              <button
                type="button"
                className="desktop-today-cta is-subtle"
                onClick={() => setShowMissed(false)}
              >
                收起
              </button>
            </div>
            {mode === "roots" ? (
              <div className="missed-grid">
                {missedRootList.map((x) => {
                  const [k, g] = x.id.split(":");
                  return (
                    <div key={x.id} className="missed-card">
                      <span className="missed-card-glyph">{g}</span>
                      <span className="missed-card-code">{up(k)} 鍵</span>
                      <span className="missed-card-count">錯 {x.n} 次</span>
                    </div>
                  );
                })}
              </div>
            ) : mode === "short" ? (
              <div className="missed-grid">
                {missedShortList.map((x) => {
                  const item = CHARS.find((c) => c.c === x.id);
                  const sc = item ? fmtCodes(shortCodesOf(item)) : "";
                  const fc = item && fullCodesOf(item).length > 0 ? fmtCodes(fullCodesOf(item)) : "";
                  const starred = wordbookSet.has(x.id);
                  return (
                    <div key={x.id} className="missed-card is-interactive">
                      <button
                        type="button"
                        className={"missed-card-star" + (starred ? " is-starred" : "")}
                        data-testid="sidebar-missed-star"
                        data-char={x.id}
                        aria-pressed={starred}
                        aria-label={(starred ? "移出生字本：" : "加入生字本：") + x.id}
                        onClick={() => toggleWordbook(x.id)}
                      >
                        {starred ? "★" : "☆"}
                      </button>
                      <button
                        type="button"
                        className="missed-card-main"
                        data-testid="sidebar-missed-lookup"
                        data-char={x.id}
                        title={"查「" + x.id + "」字碼"}
                        onClick={() => openLookupFor(x.id)}
                      >
                        <span className="missed-card-glyph">{x.id}</span>
                        <span className="missed-card-code">簡碼 {sc}</span>
                        {fc ? <span className="missed-card-full">全碼 {fc}</span> : null}
                        <span className="missed-card-count">錯 {x.n} 次</span>
                      </button>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="missed-grid">
                {missedCharList.map((x) => {
                  const item = CHARS.find((c) => c.c === x.id);
                  const starred = wordbookSet.has(x.id);
                  return (
                    <div key={x.id} className="missed-card is-interactive">
                      <button
                        type="button"
                        className={"missed-card-star" + (starred ? " is-starred" : "")}
                        data-testid="sidebar-missed-star"
                        data-char={x.id}
                        aria-pressed={starred}
                        aria-label={(starred ? "移出生字本：" : "加入生字本：") + x.id}
                        onClick={() => toggleWordbook(x.id)}
                      >
                        {starred ? "★" : "☆"}
                      </button>
                      <button
                        type="button"
                        className="missed-card-main"
                        data-testid="sidebar-missed-lookup"
                        data-char={x.id}
                        title={"查「" + x.id + "」字碼"}
                        onClick={() => openLookupFor(x.id)}
                      >
                        <span className="missed-card-glyph">{x.id}</span>
                        <span className="missed-card-code">{item ? fmtCodes(item.k.slice(0, 2)) : ""}</span>
                        <span className="missed-card-count">錯 {x.n} 次</span>
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        ) : null}

        <footer className="footer-bar">
          <details className="sources-details">
            <summary>資料來源與授權說明</summary>
            <p className="sources-body">
              字根對照行易官網字根總表 boshiamy.com/image/root_all.jpg（並參考 boshiamy.then.tw/radical）。
              字碼取自 OpenVanilla 社群碼表 liu7.cin（github.com/rwu823/liu），並以 chinese-opendesktop/cin-tables 的 boshiamy.cin（liu57a）與維基百科「嘸蝦米輸入法」範例交叉核對。
              常用字依教育部《常用語詞調查報告書》「字頻總表」BIAU1（language.moe.gov.tw/001/Upload/files/SITE_CONTENT/M0001/PIN/biau1.htm）前 1000 字；預設完全隨機出題，並支援切換字頻加權模式（洗牌袋機制確保短時間內不重複，重開頁面可延續進度）。這不是行易官方商業碼表，少數字可能和官蝦版本不同；簡碼以空白鍵可直接出字的最短碼為準。查碼的繁簡對照取自 OpenCC（github.com/BYVoid/OpenCC）的 TSCharacters／STCharacters 字表，Apache-2.0 授權。
            </p>
          </details>
          <button type="button" className="ui-btn ui-btn-ghost" onClick={clearRecords}>
            清除紀錄
          </button>
        </footer>
      </div>
      {comboToastEl}
      {shortcutsOpen ? <ShortcutsDialog onClose={() => setShortcutsOpen(false)} /> : null}
      {showRpg ? (
        <Suspense fallback={null}>
          <RpgModal
            state={rpgState}
            soundOn={soundOn}
            onToggleSound={toggleSound}
            onClose={() => setShowRpg(false)}
            onDismissSession={() => commitRpg(clearSessionDelta(rpgRef.current))}
            onOpenChest={(tier: ChestTier) => {
              const res = openChest(rpgRef.current, tier);
              if (res.ok) commitRpg(res.state);
              return { ok: res.ok, error: res.error, item: res.item, gold: res.gold, dust: res.dust };
            }}
            onEquipItem={(id: string) => commitRpg(equipItem(rpgRef.current, id))}
            onEnhanceSlot={(slot: EquipSlot) => {
              const res = enhanceEquipped(rpgRef.current, slot);
              if (res.ok) commitRpg(res.state);
              return { ok: res.ok, error: res.error };
            }}
            onReforgeSlot={(slot: EquipSlot) => {
              const res = reforgeEquipped(rpgRef.current, slot);
              if (res.ok) commitRpg(res.state);
              return { ok: res.ok, error: res.error };
            }}
            onUpgradeForge={() => {
              const res = upgradeForge(rpgRef.current);
              if (res.ok) commitRpg(res.state);
              return { ok: res.ok, error: res.error };
            }}
            onTrainStat={(stat: TrainingStat) => {
              const res = trainStat(rpgRef.current, stat);
              if (res.ok) commitRpg(res.state);
              return { ok: res.ok, error: res.error };
            }}
            onSalvageItem={(id: string) => {
              const res = salvageItem(rpgRef.current, id);
              if (res.ok) commitRpg(res.state);
              return { ok: res.ok, dust: res.dust, gold: res.gold };
            }}
            onSalvageBulk={(maxRarity: "common" | "uncommon" | "rare") => {
              const res = salvageBulk(rpgRef.current, maxRarity);
              if (res.count > 0) commitRpg(res.state);
              return { count: res.count, dust: res.dust, gold: res.gold };
            }}
            onUpgradeSkill={(skillId) => {
              const res = upgradeSkill(rpgRef.current, skillId);
              if (res.ok) commitRpg(res.state);
              return { ok: res.ok, error: res.error };
            }}
            onToggleSkill={(skillId) => {
              const res = toggleEquipSkill(rpgRef.current, skillId);
              if (res.ok) commitRpg(res.state);
              return { ok: res.ok, error: res.error };
            }}
            onChallengeBoss={(): BossBattleResult => {
              const res = simulateBossBattle(rpgRef.current, "auto");
              commitRpg(res.state);
              pulseRpgCapsule();
              return res.result;
            }}
            onResetRpg={() => commitRpg(createInitialRpgState())}
          />
        </Suspense>
      ) : null}
    </div>
  );
}

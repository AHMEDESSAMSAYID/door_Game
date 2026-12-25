/** Every rejection the server can send, with the text players see. */
export const ERROR_TEXT = {
  BAD_REQUEST: 'الطلب غير صالح. حدّث الصفحة وحاول مرة أخرى.',
  RATE_LIMIT: 'محاولات كثيرة بسرعة. انتظر لحظة ثم حاول.',
  SERVER_FULL: 'الخادم ممتلئ الآن. حاول بعد قليل.',
  NO_ROOM: 'لا توجد غرفة بهذا الرمز. راجع الأرقام مع صاحب الغرفة.',
  BAD_TOKEN: 'انتهت جلستك في هذه الغرفة. ادخل من جديد بالرمز.',
  ROOM_FULL: 'الغرفة اكتملت: 16 لاعبًا.',
  ALREADY_STARTED: 'بدأت اللعبة في هذه الغرفة. انتظر نهايتها أو أنشئ غرفة جديدة.',
  BAD_NAME: 'اكتب اسمًا من حرف إلى 16 حرفًا.',
  NAME_TAKEN: 'هذا الاسم مستخدم في الغرفة. اختر اسمًا آخر.',
  HOST_ONLY: 'هذا الإجراء لصاحب الغرفة فقط.',
  NEED_PLAYERS: 'تحتاج اللعبة إلى 4 لاعبين على الأقل.',
  BAD_CONFIG: 'أحد الإعدادات خارج الحدود المسموحة.',
  CONFIG_KEYS: 'مفاتيح البداية لا تكفي رسوم الدخول لكل الجولات. زد المفاتيح أو قلّل الرسوم.',
  CONFIG_DECK: 'عدد بطاقات الأحداث أقل من عدد الأبواب. زد عدد البطاقات.',
  WRONG_PHASE: 'انتهى وقت هذا الإجراء.',
  NOT_YOUR_TURN: 'ليس دورك الآن.',
  STALE_TURN: 'تغيّر الدور قبل وصول طلبك.',
  BAD_DOOR: 'هذا الباب غير متاح.',
  DOOR_BLOCKED: 'هذا الباب محظور عليك في هذه الجولة.',
  SAME_DOOR: 'أنت أمام هذا الباب بالفعل.',
  NOT_ENOUGH_KEYS: 'مفاتيحك المتاحة لا تكفي. المفاتيح المحجوزة للجولات القادمة لا تُصرف.',
  BID_TOO_LOW: 'يجب أن يكون العرض الجديد أعلى من عرضك الحالي.',
  LEADER_LOCKED: 'لا يمكنك ترك الباب وعرضك هو الأعلى.',
  ALREADY_INSPECTED: 'رأيت بطاقة هذا الباب من قبل.',
  INSPECTION_USED: 'اشتريت معلومة في هذه الجولة بالفعل.',
  NO_SPECIAL: 'ليس معك هذا المفتاح الخاص.',
  BAD_TARGET: 'اختر لاعبًا آخر.',
  BLOCK_LAST_DOOR: 'لا يمكن حظر آخر باب متبقٍّ لهذا اللاعب.',
  ALREADY_BLOCKED: 'هذا الباب محظور على اللاعب بالفعل.',
  NO_BLOCK: 'لا يوجد حظر لإلغائه.',
  BAD_TRADE: 'يجب أن تشمل الصفقة مفتاحًا خاصًا واحدًا على الأقل.',
  TOO_MANY_TRADES: 'لديك 3 عروض معلّقة. ألغِ واحدًا أولًا.',
  TRADE_GONE: 'هذا العرض لم يعد قائمًا.',
  NOT_IN_GROUP: 'لست طرفًا في هذا التفاوض.',
  ALREADY_DECIDED: 'سجّلت قرارك ولا يمكن تغييره.',
} as const;

export type ErrorCode = keyof typeof ERROR_TEXT;

export class GameError extends Error {
  constructor(readonly code: ErrorCode) {
    super(code);
  }
}

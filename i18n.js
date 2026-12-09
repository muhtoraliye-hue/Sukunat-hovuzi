// SUKUNAT — tillar: O'zbek (asosiy) va Русский.
// Matnlar o'zbekcha yozilgan; rus tili tanlansa tr() ularni tarjima qiladi.
const tg = window.Telegram?.WebApp;
const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch {} },
};
const tgLang = tg?.initDataUnsafe?.user?.language_code || navigator.language || '';
export let LANG = store.get('sk_lang') || (/^(ru|uk|be|kk)/i.test(tgLang) ? 'ru' : 'uz');
if (LANG !== 'ru' && LANG !== 'uz') LANG = 'uz';
document.documentElement.lang = LANG;

export function setLang(l) {
  LANG = l === 'ru' ? 'ru' : 'uz';
  store.set('sk_lang', LANG);
}

const RU = {
  // ---- sahifa ----
  'SUKUNAT — Hovuz': 'SUKUNAT — Бассейн',
  'SAKRA': 'ПРЫЖОК', 'CHIQ': 'ВЫЛЕЗТИ', 'HUJUM': 'АТАКА',
  'Signal': 'Сигнал', 'Fonarik': 'Фонарик', 'Ratsiya': 'Рация', 'Chat': 'Чат',
  '👉 Bu yoqqa!': '👉 Сюда!', '👹 Monstr bor!': '👹 Здесь монстр!', '🤫 Jim turing!': '🤫 Тихо!', '🔑 Kalit shu yerda!': '🔑 Ключ здесь!',
  '🔒 KOD': '🔒 КОД', 'Chiqish': 'Выход', 'Sozlamalar': 'Настройки', 'Kumush kalit': 'Серебряный ключ', 'Tumor': 'Амулет',
  'SHOVQIN': 'ШУМ', 'FONARIK': 'ФОНАРИК',
  '👁 Kuzatilmoqda:': '👁 Вы смотрите за:',
  '🫥 YASHIRINDINGIZ · jim turing': '🫥 ВЫ СПРЯТАЛИСЬ · не шумите',
  '⚠ CHETDAN UZOQLASHING!': '⚠ ОТОЙДИТЕ ОТ КРАЯ!',
  'Odamlar yashirinmoqda...': 'Люди прячутся...',
  'ni qutqaryapsiz...': ' — спасаете...',
  '🎙 Gapiring...': '🎙 Говорите...',
  'WASD — yurish · Sichqoncha — qarash · Space — sakrash/chiqish · Shift — jim yurish · E — tosh · C — kamera · F — fonarik · V (bosib turing) — ratsiya · Enter — chat · 1–4 — signal':
    'WASD — ходьба · Мышь — обзор · Space — прыжок/вылезти · Shift — тихий шаг · E — камень · C — камера · F — фонарик · V (удерживать) — рация · Enter — чат · 1–4 — сигнал',
  "Ular ko'r. Lekin hammasini eshitadi.": 'Они слепы. Но слышат всё.',
  'online': 'онлайн', "o'ynayapti": 'играют', 'kishi kirgan': 'всего зашли',
  'Ismingiz': 'Ваше имя', 'Ism kiriting': 'Введите имя', 'Rolingiz': 'Ваша роль',
  '🩺 Medik': '🩺 Медик', '🔋 Elektrik': '🔋 Электрик', '🧭 Skaut': '🧭 Скаут', '🪨 Otuvchi': '🪨 Метатель',
  'Medik': 'Медик', 'Elektrik': 'Электрик', 'Skaut': 'Скаут', 'Otuvchi': 'Метатель',
  "Do'stlarni 2 baravar tez qutqaradi (0.5 soniya)": 'Спасает друзей в 2 раза быстрее (0.5 сек)',
  'Batareya 2 baravar uzoq yetadi, fonarik kuchliroq': 'Батарея держит в 2 раза дольше, фонарик ярче',
  "Kalitlar ustida oltin nur ko'radi — uzoqdan topadi": 'Видит золотой луч над ключами — находит издалека',
  '6 ta tosh bilan boshlaydi va uzoqroq otadi': 'Начинает с 6 камнями и бросает дальше',
  'Qiyinlik (monstr tezligi)': 'Сложность (скорость монстров)',
  '😌 Oson': '😌 Легко', '😐 Odatiy': '😐 Обычно', '😈 Dahshat': '😈 Кошмар',
  "⚡ Tezkor o'yin": '⚡ Быстрая игра', "➕ Do'stlar bilan xona": '➕ Комната с друзьями',
  'KOD': 'КОД', 'Kirish': 'Войти',
  "🕯 Yolg'iz o'ynash": '🕯 Играть одному', "📚 O'rganish (1 daqiqa)": '📚 Обучение (1 минута)',
  'Kiyimlar': 'Одежда', '🏆 Reyting': '🏆 Рейтинг', '⚙️ Sozlamalar': '⚙️ Настройки',
  "Qanday o'ynaladi?": 'Как играть?',
  'XONA KODI': 'КОД КОМНАТЫ', "📨 Do'stlarni chaqirish": '📨 Позвать друзей',
  '👥 Hamkorlik': '👥 Кооператив', "😈 Monstr o'yinchi": '😈 Игрок-монстр',
  "1 dan 4 kishigacha o'ynash mumkin": 'Играть можно от 1 до 4 человек',
  '▶ BOSHLASH': '▶ НАЧАТЬ', '← Chiqish': '← Выйти', 'Davom etish': 'Продолжить', 'Menyu': 'Меню',
  '🎩 KIYIMLAR': '🎩 ОДЕЖДА',
  "Yutuqlarni bajarib yangi kiyimlarni oching. Do'stlaringiz ham ko'radi!": 'Выполняйте достижения и открывайте новую одежду. Друзья тоже её увидят!',
  '← Orqaga': '← Назад',
  '🏆 REYTING': '🏆 РЕЙТИНГ', '📅 Shu hafta': '📅 Эта неделя', '♾ Umumiy': '♾ За всё время',
  'Ochko: bosqich → qiyinlik → 💀 Jimjitlik → vaqt': 'Очки: уровень → сложность → 💀 Тишина → время',
  'Grafika (telefon qotsa — "Past")': 'Графика (если телефон тормозит — «Низкая»)',
  '🔋 Past': '🔋 Низкая', "⚖️ O'rta": '⚖️ Средняя', '✨ Yuqori': '✨ Высокая',
  'Mening mikrofonim (ratsiya)': 'Мой микрофон (рация)', "Do'stlar ovozi": 'Голоса друзей', "O'yin ovozi:": 'Громкость игры:',
  'Tayyor': 'Готово', 'Xabar yozing...': 'Напишите сообщение...',
  '🙏 Qutqaringlar': '🙏 Спасите', '👹 Orqangda!': '👹 Сзади!', '🔑 Kalit': '🔑 Ключ', '🤫 Jim': '🤫 Тихо', '⬅️ Chapga': '⬅️ Налево', "➡️ O'ngga": '➡️ Направо',
  'Meni qutqaringlar! 🙏': 'Спасите меня! 🙏', 'Orqangda monstr! 👹': 'Сзади монстр! 👹', 'Kalit shu yerda 🔑': 'Ключ здесь 🔑',
  'Jim turinglar 🤫': 'Всем тихо 🤫', 'Chapga yur ⬅️': 'Иди налево ⬅️', "O'ngga yur ➡️": 'Иди направо ➡️',
  'Aloqa uzildi — qayta ulanmoqda...': 'Связь потеряна — переподключение...',
  'Ulanmoqda...': 'Подключение...', "O'yinga qaytilmoqda...": 'Возвращаемся в игру...', "To'lov tayyorlanmoqda...": 'Готовим оплату...',

  // ---- menyu / lobbi ----
  "bo'sh joy...": 'свободно...', '📡 uzildi': '📡 нет связи', '👑 host': '👑 хост', 'siz': 'вы', ' (siz)': ' (вы)', 'Siz': 'Вы',
  'Host boshlashini kuting...': 'Ждите, пока хост начнёт...',
  "Tezkor o'yin: boshqa o'yinchilar ham qo'shilishi mumkin": 'Быстрая игра: могут присоединиться и другие игроки',
  "Kodni do'stlaringizga yuboring · 1–4 kishi": 'Отправьте код друзьям · 1–4 игрока',
  "😈 Bittangiz monstr bo'lasiz (tasodifiy). U ko'r — faqat tovushni ko'radi. Odamlar kalitlarni yig'ib qochadi.":
    '😈 Один из вас станет монстром (случайно). Он слеп — видит только звук. Люди собирают ключи и убегают.',
  'Qiyinlikni siz tanlaysiz · 10 bosqich': 'Сложность выбираете вы · 10 уровней',
  'Qiyinlik: ': 'Сложность: ', ' · 10 bosqich': ' · 10 уровней',
  'Kamida 2 kishi kerak': 'Нужно минимум 2 игрока',
  "💀 Jimjitlik: YOQILGAN (bitta jon, HUD yo'q)": '💀 Тишина: ВКЛЮЧЕНА (одна жизнь, без HUD)',
  "💀 Jimjitlik rejimi: o'chiq": '💀 Режим «Тишина»: выкл',
  "💀 Jimjitlik: bitta jon, ekranda hech narsa yo'q, fonarik kuchsiz. Reytingda katta bonus!": '💀 Тишина: одна жизнь, на экране ничего, слабый фонарик. Большой бонус в рейтинге!',
  'Topilgan: ': 'Найдено: ', 'Raqamlar devorlarda — fonarik bilan qarang': 'Цифры на стенах — посветите фонариком',
  '🔢 4 ta raqam tering': '🔢 Наберите 4 цифры',
  'Server bilan aloqa uzildi': 'Связь с сервером потеряна',
  "Serverga ulanib bo'lmadi. Yolg'iz rejimda o'ynab ko'ring.": 'Не удалось подключиться к серверу. Попробуйте одиночную игру.',
  '✅ Qayta ulandingiz': '✅ Вы снова в сети',
  "O'yinga qaytib bo'lmadi — kutish vaqti tugagan": 'Вернуться в игру не удалось — время ожидания истекло',
  "Siz yo'qligingizda o'yin tugadi": 'Игра закончилась, пока вас не было',
  "O'yindan chiqasizmi?": 'Выйти из игры?',
  'Chiqish uchun ✕ ni yana bosing': 'Нажмите ✕ ещё раз, чтобы выйти',
  'Kod 4 ta harfdan iborat': 'Код состоит из 4 букв',
  "O'yin allaqachon boshlangan": 'Игра уже началась', "Xona to'la (4/4)": 'Комната заполнена (4/4)',
  'Monstr rejimi uchun kamida 2 kishi kerak': 'Для режима монстра нужно минимум 2 игрока',
  'Hovuz zali': 'Зал бассейна', "Yerto'la": 'Подвал', 'Kanalizatsiya tunneli': 'Канализационный туннель', 'Muz hovuz': 'Ледяной бассейн',
  "📚 O'RGANISH": '📚 ОБУЧЕНИЕ',
  "Yuqoridagi ko'rsatmalarga amal qiling. Monstr ushlasa — qaytadan boshlaysiz": 'Следуйте подсказкам сверху. Если монстр поймает — начнёте заново',
  '😈 SIZ — MONSTR': '😈 ВЫ — МОНСТР', '💀 JIMJITLIK': '💀 ТИШИНА', '10-BOSQICH': 'УРОВЕНЬ 10',
  "O'RGANISH TUGADI 🎓": 'ОБУЧЕНИЕ ЗАВЕРШЕНО 🎓', "O'RGANISH TO'XTADI": 'ОБУЧЕНИЕ ПРЕРВАНО',
  "Endi haqiqiy o'yinga tayyorsiz! Tezkor o'yin yoki do'stlar bilan xona oching.": 'Теперь вы готовы к настоящей игре! Откройте быструю игру или комнату с друзьями.',
  "Keyinroq yana urinib ko'ring": 'Попробуйте ещё раз позже',
  'MONSTR CHIQIB KETDI': 'МОНСТР ВЫШЕЛ', "MONSTR G'OLIB 😈": 'МОНСТР ПОБЕДИЛ 😈', 'ODAMLAR QOCHIB QUTULDI': 'ЛЮДИ СБЕЖАЛИ',
  'Siz hammasini tutdingiz!': 'Вы поймали всех!', 'Ular sizdan qochib ketdi...': 'Они от вас сбежали...',
  "Siz g'olib jamoadasiz!": 'Ваша команда победила!', 'Monstr sizlarni tutdi...': 'Монстр вас поймал...',
  "NURLI YO'L ✨": 'СВЕТЛЫЙ ПУТЬ ✨', 'QOCHIB QUTULDINGIZ': 'ВЫ СБЕЖАЛИ', 'HAMMA USHLANDI': 'ВСЕХ ПОЙМАЛИ',
  '😈 monstr': '😈 монстр', '🚪 qutuldi': '🚪 спасся', '💀 ushlandi': '💀 пойман',
  'Lobbiga qaytish': 'Вернуться в лобби', "Qayta o'ynash": 'Играть снова',
  '⭐ Faqat Telegram ichida': '⭐ Только в Telegram', '✅ Kiyilgan': '✅ Надето', 'Kiyish': 'Надеть',
  '🏅 Yutuqlar: ': '🏅 Достижения: ', '🔒 Ochish uchun: ': '🔒 Чтобы открыть: ', 'sizniki!': 'теперь ваше!',
  '🏅 Yutuq: ': '🏅 Достижение: ', 'ochildi!': 'открыто!',
  'Hech narsa': 'Ничего', 'Kepka': 'Кепка', 'Kaska': 'Каска', 'Quloqchin': 'Наушники', 'Gaz niqobi': 'Противогаз',
  'Shlyapa': 'Цилиндр', 'Quyon quloqlari': 'Заячьи уши', 'Niqob': 'Маска', 'Toj': 'Корона', 'Bosh suyagi': 'Череп',
  'Shayton shoxlari': 'Рожки дьявола', 'Nur halqasi': 'Нимб', 'Sham': 'Свеча',
  "O'rganishni tugating": 'Пройдите обучение', 'Birinchi marta eshikdan qochib chiqing': 'Впервые сбегите через дверь',
  'Kabinada yashiring': 'Спрячьтесь в кабинке', "Suvga bir marta ham tushmasdan bosqichni o'ting": 'Пройдите уровень, ни разу не упав в воду',
  "Do'stingizni qafasdan qutqaring": 'Спасите друга из клетки', '5-bosqichga yeting': 'Дойдите до 5 уровня',
  'Yashirin xonani oching': 'Откройте тайную комнату', "10 bosqichning hammasini o'ting": 'Пройдите все 10 уровней',
  "Monstr bo'lib g'alaba qiling": 'Победите, играя за монстра', "Devordagi 4 ta raqamning hammasini toping": 'Найдите все 4 цифры на стенах',
  "💀 Jimjitlik rejimida bosqichni o'ting": '💀 Пройдите уровень в режиме «Тишина»',
  'Stars bilan sotib olish faqat Telegram ichida ishlaydi': 'Покупка за Stars работает только в Telegram',
  "To'lov hozir ishlamayapti": 'Оплата сейчас не работает', "To'lov amalga oshmadi": 'Оплата не прошла', "Server bilan aloqa yo'q": 'Нет связи с сервером',
  '🎙 Yoqilgan': '🎙 Включён', "🔇 O'chirilgan": '🔇 Выключен', '🔊 Eshitaman': '🔊 Слышу',
  "🔋 Past grafika: keyingi bosqichdan yengilroq bo'ladi": '🔋 Низкая графика: со следующего уровня станет легче', 'Grafika saqlandi': 'Графика сохранена',
  'Havola nusxalandi': 'Ссылка скопирована', "🕯 SUKUNAT: men bilan o'yna! Xona kodi: ": '🕯 SUKUNAT: играй со мной! Код комнаты: ',
  'Yuklanmoqda...': 'Загрузка...', "Hali hech kim yo'q — birinchi bo'ling! 🕯": 'Пока никого нет — будьте первым! 🕯',
  "Bosqichdan o'ting — reytingga tushasiz": 'Пройдите уровень — попадёте в рейтинг',
  "🕯 Hovuz hozircha jim... Birinchi bo'lib kir va do'stlaringni chaqir!": '🕯 В бассейне пока тихо... Зайди первым и позови друзей!',
  'Salom, ': 'Привет, ', "o'yinchi": 'игрок',
  "Bu nusxada server yo'q — faqat yolg'iz rejim. Online uchun serverga joylang.": 'В этой копии нет сервера — только одиночный режим.',
  '· sichqoncha: keyingisi': '· мышь: следующий',

  // ---- o'yin ichida ----
  "👣 Yurish: ekranning chap tomonida barmog'ingizni suring (kompyuterda W A S D)": '👣 Ходьба: ведите пальцем в левой части экрана (на компьютере W A S D)',
  "👀 Qarash: ekranning o'ng tomonini suring (kompyuterda sichqoncha)": '👀 Обзор: ведите пальцем по правой части экрана (на компьютере — мышь)',
  "🔦 Fonarik: 🔦 tugmasini bosib o'chiring, keyin qayta yoqing (F)": '🔦 Фонарик: нажмите 🔦, чтобы выключить, потом снова включите (F)',
  "⬆️ Sakrash: nur ko'rsatgan platformaga sakrang (SAKRA / Space). Suvga tushmang!": '⬆️ Прыжок: прыгните на платформу, которую показывает луч (ПРЫЖОК / Space). Не падайте в воду!',
  "🔑 Kalit: oltin kalitni oling — nur ko'rsatib turibdi": '🔑 Ключ: возьмите золотой ключ — его показывает луч',
  '🫥 Yashirinish: kabinaga kiring — ichida monstr sizni sezmaydi': '🫥 Укрытие: зайдите в кабинку — внутри монстр вас не заметит',
  '🪨 Tosh: tosh oting (🪨 / E) — monstr tovush tomonga yuguradi': '🪨 Камень: бросьте камень (🪨 / E) — монстр побежит на звук',
  "🏁 Zo'r! Qolgan kalitlarni yig'ib, ochilgan eshikdan chiqing. Suvga tushsangiz — tezda CHIQ!": '🏁 Отлично! Соберите остальные ключи и выйдите в открытую дверь. Упали в воду — жмите ВЫЛЕЗТИ!',
  '👂 Ular eshitdi...': '👂 Они услышали...',
  'USHLANDINGIZ': 'ВАС ПОЙМАЛИ',
  "Jimjitlikda ikkinchi imkoniyat yo'q...": 'В «Тишине» второго шанса нет...',
  "Siz qafasdasiz. Do'stlaringiz qafasga yetib kelsa — qutqaradi!": 'Вы в клетке. Если друзья доберутся до неё — спасут!',
  "Ular ko'r edi... lekin siz shovqin qildingiz": 'Они слепы... но вы нашумели',
  'QOCHIB QUTULDINGIZ!': 'ВЫ СБЕЖАЛИ!', "Endi do'stlaringizni kuzating": 'Теперь наблюдайте за друзьями',
  'NUR OCHILDI': 'ПУТЬ ОТКРЫТ', "Yo'l yorishdi... Oxirgi marta yuguring!": 'Путь осветился... Бегите в последний раз!',
  'ESHIK OCHILDI': 'ДВЕРЬ ОТКРЫТА', 'Chiqishga yuguring! Ular ham eshitdi...': 'Бегите к выходу! Они тоже услышали...',
  '🪨 +2 tosh': '🪨 +2 камня', '🪨 +3 tosh': '🪨 +3 камня',
  '🗝 KUMUSH KALIT': '🗝 СЕРЕБРЯНЫЙ КЛЮЧ', 'Chap devordagi panjarali yashirin xonani toping': 'Найдите тайную комнату с решёткой у левой стены',
  '🗝 Kumush kalit joyiga qaytdi': '🗝 Серебряный ключ вернулся на место',
  'YASHIRIN XONA': 'ТАЙНАЯ КОМНАТА', 'Ichkariga chiqing: batareya, tosh va tumor 🧿': 'Заходите: батарейки, камни и амулет 🧿',
  '🧿 Tumor! Monstr ushlasa — bir marta qutqaradi': '🧿 Амулет! Спасёт один раз, если монстр поймает',
  'MONSTR USHLADI!': 'МОНСТР ПОЙМАЛ!', "O'rganishda qaytadan boshlaysiz. Haqiqiy o'yinda bu oxiri bo'lardi!": 'В обучении начнёте заново. В настоящей игре это был бы конец!',
  '🧿 TUMOR QUTQARDI': '🧿 АМУЛЕТ СПАС', "Siz boshlanish joyiga qaytdingiz. Endi tumor yo'q!": 'Вы вернулись на старт. Амулета больше нет!',
  'QUTQARILDINGIZ!': 'ВАС СПАСЛИ!',
  "👁 KO'RUVCHI sizni ko'rdi! Fonarikni o'chiring!": '👁 ЗРЯЧИЙ увидел вас! Выключите фонарик!',
  '🧊 MUZ SINDI!': '🧊 ЛЁД ПРОВАЛИЛСЯ!',
  '🔒 KODLI QULF': '🔒 КОДОВЫЙ ЗАМОК', "Eshik kod bilan qulflangan! Devorlardagi 4 ta raqamni fonarik bilan toping": 'Дверь заперта на код! Найдите фонариком 4 цифры на стенах',
  "Siz yo'qligingizda monstr topib oldi": 'Пока вас не было, монстр вас нашёл',
  "⚡ TOK O'CHDI! Fonariklar zo'rg'a yonadi...": '⚡ СВЕТ ОТКЛЮЧИЛИ! Фонарики еле горят...',
  "🌊 SUV KO'TARILDI! Har bir chayqalish uzoqqa eshitiladi": '🌊 ВОДА ПОДНЯЛАСЬ! Каждый всплеск слышно издалека',
  '📢 Sirena! Qizil nurga yuguring': '📢 Сирена! Бегите к красному лучу',
  '📢 SIRENA! Monstrlar ovozga yugurdi — fursatdan foydalaning!': '📢 СИРЕНА! Монстры побежали на звук — пользуйтесь моментом!',
  '🌋 ZILZILA! Yoriq platformalardan tushing!': '🌋 ЗЕМЛЕТРЯСЕНИЕ! Уходите с треснувших платформ!',
  '🔋 Batareya tugagan — platformalarda batareya qidiring': '🔋 Батарея села — ищите батарейки на платформах',
  "🔦 Fonarik o'chdi! Batareya kerak": '🔦 Фонарик погас! Нужна батарейка',
  "🎙 Mikrofon sozlamalarda o'chirilgan": '🎙 Микрофон выключен в настройках', '🎙 Mikrofonga ruxsat berilmadi': '🎙 Нет доступа к микрофону',
  '🎙 Juda qisqa — tugmani bosib turib gapiring': '🎙 Слишком коротко — удерживайте кнопку и говорите',
  '💦 SHOVQIN! Tezda chiqib ol!': '💦 ШУМ! Быстрее вылезай!',
  '🫥 Yashirindingiz — monstrlar sizni sezmaydi': '🫥 Вы спрятались — монстры вас не чувствуют',
  'Tosh qolmadi. Platformalarda tosh uyumlarini qidiring': 'Камни кончились. Ищите кучи камней на платформах',
  "✅ Kod to'g'ri!": '✅ Код верный!', "❌ Kod noto'g'ri! Qulf chinqirdi — ular eshitdi...": '❌ Неверный код! Замок завизжал — они услышали...',
  // devor yozuvlari
  'SUVGA TEGMA': 'НЕ ТРОГАЙ ВОДУ', 'ULAR ESHITADI': 'ОНИ СЛЫШАТ', 'QAYTIB KETING': 'УХОДИТЕ', 'U SIZNI ESHITYAPTI': 'ОН ТЕБЯ СЛЫШИТ',
  'YUGURMANG': 'НЕ БЕГИ', 'SUV ULARNIKI': 'ВОДА ИХ', 'HECH KIM CHIQMAGAN': 'НИКТО НЕ ВЫШЕЛ', 'NAFAS OLMANG': 'НЕ ДЫШИ',
  'ORQANGGA QARAMA': 'НЕ ОБОРАЧИВАЙСЯ', "BU YERDAN YO'L YO'Q": 'ОТСЮДА НЕТ ВЫХОДА', 'CHIQISH': 'ВЫХОД',
  // signal matnlari
  'Bu yoqqa!': 'Сюда!', 'Monstr bor!': 'Здесь монстр!', 'Jim turing!': 'Тихо!', 'Kalit shu yerda!': 'Ключ здесь!',
};

// O'zgaruvchan qismli matnlar
const RULES = [
  [/^⏱ O'yin (\d+) soniyada o'zi boshlanadi$/, (m) => `⏱ Игра начнётся сама через ${m[1]} сек`],
  [/^✅ (\d+)-BOSQICH O'TILDI$/, (m) => `✅ УРОВЕНЬ ${m[1]} ПРОЙДЕН`],
  [/^Keyingisi — oxirgi, eng dahshatli bosqich: (.+)\.\.\.$/, (m) => `Дальше — последний, самый страшный уровень: ${tr(m[1])}...`],
  [/^Tayyorlaning: (\d+)-bosqich — (.+)$/, (m) => `Приготовьтесь: уровень ${m[1]} — ${tr(m[2])}`],
  [/^(.+)\. Ko'rmaysiz — faqat tovush to'lqinlarini sezasiz\. Odamlarni suvda yoki platforma chetida ushlang!$/, (m) => `${m[1]}. Вы не видите — чувствуете только звуковые волны. Ловите людей в воде или на краю платформ!`],
  [/^😈 MONSTR — (.+)$/, (m) => `😈 МОНСТР — ${m[1]}`],
  [/^(.+)\. U ko'r, lekin har bir shovqinni ko'radi\. (\d+) ta kalitni yig'ib qoching!$/, (m) => `${m[1]}. Он слеп, но видит каждый шум. Соберите ключи (${m[2]}) и бегите!`],
  [/^(.+) · (.+) · Bitta jon\. Ekranda hech narsa yo'q\. Faqat siz va qorong'ilik\.\.\.$/, (m) => `${m[1]} · ${m[2]} · Одна жизнь. На экране ничего. Только вы и темнота...`],
  [/^1-bosqich · (.+) · (.+) · (\d+) ta kalitni toping$/, (m) => `Уровень 1 · ${m[1]} · ${m[2]} · найдите ключи: ${m[3]}`],
  [/^(.+)\. Oxirgi va eng dahshatlisi\. (\d+) ta monstr\.\.\.$/, (m) => `${m[1]}. Последний и самый страшный. Монстров: ${m[2]}...`],
  [/^(\d+)-BOSQICH · (.+)$/, (m) => `УРОВЕНЬ ${m[1]} · ${m[2]}`],
  [/^(.+) · (\d+) ta kalit · (\d+) ta monstr$/, (m) => `${m[1]} · ключей: ${m[2]} · монстров: ${m[3]}`],
  [/^10 bosqichning hammasidan o'tdingiz! · (.+) · Vaqt: (.+)$/, (m) => `Вы прошли все 10 уровней! · ${m[1]} · Время: ${m[2]}`],
  [/^(\d+)-bosqichgacha yetdingiz · (.+) · Vaqt: (.+)$/, (m) => `Вы дошли до уровня ${m[1]} · ${m[2]} · Время: ${m[3]}`],
  [/^(.+) · Vaqt: (\d+:\d+)$/, (m) => `${tr(m[1])} · Время: ${m[2]}`],
  [/^Sizning o'rningiz: (\d+)$/, (m) => `Ваше место: ${m[1]}`],
  [/^⚡ (\d+) kishi tezkor o'yinda sherik kutyapti — sen ham kir!$/, (m) => `⚡ ${m[1]} чел. ждут напарника в быстрой игре — заходи!`],
  [/^🎮 Hozir (\d+) kishi monstrlardan qochyapti\. Sen ham qo'shil!$/, (m) => `🎮 Сейчас ${m[1]} чел. убегают от монстров. Присоединяйся!`],
  [/^🟢 Sen bilan birga yana (\d+) kishi online\. Tezkor o'yinni bos!$/, (m) => `🟢 Вместе с тобой онлайн ещё ${m[1]} чел. Жми «Быстрая игра»!`],
  [/^👥 (\d+) kishi allaqachon hovuzga tushgan\. Sen-chi\? 😈$/, (m) => `👥 Уже ${m[1]} чел. спустились в бассейн. А ты? 😈`],
  [/^Xona topilmadi: (.+)$/, (m) => `Комната не найдена: ${m[1]}`],
  [/^(.+) sizni topdi\.\.\.$/, (m) => `${m[1]} нашёл вас...`],
  [/^😈 (.+)ni ushladingiz!$/, (m) => `😈 Вы поймали: ${m[1]}!`],
  [/^💀 (.+) ushlandi! Rangli nurga borib qutqaring 🔓$/, (m) => `💀 ${m[1]} пойман(а)! Бегите к цветному лучу и спасите 🔓`],
  [/^💀 (.+) ushlandi!$/, (m) => `💀 ${m[1]} пойман(а)!`],
  [/^🚪 (.+) qochib qutuldi!$/, (m) => `🚪 ${m[1]} сбежал(а)!`],
  [/^🔑 Kalit topdingiz \((\d+\/\d+)\)$/, (m) => `🔑 Вы нашли ключ (${m[1]})`],
  [/^🔑 (.+) kalit topdi \((\d+\/\d+)\)$/, (m) => `🔑 ${m[1]} нашёл ключ (${m[2]})`],
  [/^(\S+) (.+): (Bu yoqqa!|Monstr bor!|Jim turing!|Kalit shu yerda!)$/, (m) => `${m[1]} ${tr(m[2])}: ${tr(m[3])}`],
  [/^📡 (.+): aloqa uzildi\.\.\.$/, (m) => `📡 ${m[1]}: связь потеряна...`],
  [/^✅ (.+) qaytdi$/, (m) => `✅ ${m[1]} вернулся`],
  [/^🗝 (.+) kumush kalit topdi!$/, (m) => `🗝 ${m[1]} нашёл серебряный ключ!`],
  [/^🔓 (.+) yashirin xonani ochdi!$/, (m) => `🔓 ${tr(m[1])} открыл(а) тайную комнату!`],
  [/^🧿 (.+) tumorni oldi$/, (m) => `🧿 ${m[1]} взял(а) амулет`],
  [/^🧿 (.+)ni tumor qutqardi!$/, (m) => `🧿 Амулет спас: ${m[1]}!`],
  [/^(.+) sizni qafasdan chiqardi\. Ehtiyot bo'ling!$/, (m) => `${m[1]} вытащил(а) вас из клетки. Осторожно!`],
  [/^🎉 (Siz|\S+) (.+)ni qutqardi!$/, (m) => `🎉 ${tr(m[1])} спас(ла): ${m[2]}!`],
  [/^👁 Ko'ruvchi (.+)ni ko'rdi!$/, (m) => `👁 Зрячий увидел: ${m[1]}!`],
  [/^🔢 Raqam topdingiz: (#\d = \d)$/, (m) => `🔢 Вы нашли цифру: ${m[1]}`],
  [/^🔢 (.+) raqam topdi: (#\d = \d)$/, (m) => `🔢 ${tr(m[1])} нашёл цифру: ${m[2]}`],
  [/^✅ (.+) kodni to'g'ri terdi!$/, (m) => `✅ ${tr(m[1])}: код верный!`],
  [/^❌ (.+): kod noto'g'ri! Qulf chinqirdi — ular eshitdi\.\.\.$/, (m) => `❌ ${tr(m[1])}: неверный код! Замок завизжал — они услышали...`],
  [/^(.+) o'yindan chiqdi$/, (m) => `${m[1]} вышел(ла) из игры`],
  [/^🔋 \+(\d+)% quvvat$/, (m) => `🔋 +${m[1]}% заряда`],
  [/^🎙 (.+) gapiryapti\.\.\.$/, (m) => `🎙 ${m[1]} говорит...`],
];

export function tr(s) {
  if (LANG !== 'ru' || typeof s !== 'string' || !s) return s;
  const v = RU[s];
  if (v !== undefined) return v;
  const t = s.trim();
  if (t !== s && RU[t] !== undefined) return s.replace(t, RU[t]);
  for (const [re, f] of RULES) {
    const m = s.match(re);
    if (m) return f(m);
  }
  return s;
}

// "Qanday o'ynaladi?" ro'yxati rus tilida
const HOW_RU = `
<li>💧 Большой бассейн. Вода мелкая, но если её <b>коснуться</b> — монстры услышат.</li>
<li>👹 Монстры <b>слепые</b>. Бегут только на звук — быстрые, как ветер. В темноте видны лишь их <b>красные глаза</b>.</li>
<li>🔦 В зале темно — ходите с фонариком. Батарея садится: на платформах лежат 🔋 батарейки.</li>
<li>🚪 Зайдите в кабинку на платформе — вы <b>спрятались</b>: монстр вас не слышит и не ловит.</li>
<li>🗝 Найдите серебряный ключ и откройте <b>тайную комнату</b> с решёткой у левой стены: внутри батарейки, камни и 🧿 амулет (спасает один раз).</li>
<li>🧠 Монстры умные: предугадывают, куда вы бежите, обходят друг друга, устраивают засады у края платформ.</li>
<li>🎙 Рация: удерживайте кнопку и говорите — друзья услышат. Но и монстр рядом тоже!</li>
<li>🔓 Если друга поймали — он попадает в клетку. Подойдите к цветному лучу и постойте у клетки 1 секунду — он вернётся!</li>
<li>✏️ Чат: пойманные тоже пишут — наблюдайте и предупреждайте «сзади монстр!».</li>
<li>🗺 На каждом уровне новое место: большой Зал бассейна, низкий Подвал, узкий Канализационный туннель и скользкий Ледяной бассейн.</li>
<li>👁 С 4 уровня приходит <b>Зрячий</b>: он не слышит, но <b>видит луч фонарика</b>. Подошёл близко — выключите фонарик или отведите луч!</li>
<li>🎭 С 6 уровня приходит <b>Подражатель</b>: повторяет из темноты голос вашего друга из рации. Настоящая рация трещит и слышна одинаково везде — а голос Подражателя идёт <b>с одной стороны</b>!</li>
<li>🔢 На уровнях 3, 5, 7, 9 дверь с <b>кодовым замком</b>: найдите фонариком 4 цифры на стенах. Неверный код — замок завизжит!</li>
<li>🧊 <b>Ледяной бассейн</b>: вместо воды лёд. Бежите — лёд хрустит, тонкий (тёмный, с трещинами) лёд проваливается под ногами.</li>
<li>💀 Режим <b>«Тишина»</b>: одна жизнь, на экране ничего, слабый фонарик. Большой бонус в рейтинге!</li>
<li>🏆 Рейтинг: лучшие результаты недели и за всё время (уровень, сложность, время).</li>
<li>🎭 Роли: 🩺 Медик — быстро спасает, 🔋 Электрик — долгая батарея, 🧭 Скаут — видит ключи издалека, 🪨 Метатель — много камней.</li>
<li>⚡ Случайные события: отключается свет, воет сирена, трясёт землю, поднимается вода.</li>
<li>😈 Режим «Игрок-монстр»: выберите в лобби — один из вас станет монстром. Монстр слеп: видит только звуковые волны.</li>
<li>🎩 Одежда: выполняйте достижения и открывайте шапки и маски.</li>
<li>⬆️ Прыгайте с платформы на платформу. Упали в воду — сразу вылезайте на ближайшую платформу (кнопка <b>ВЫЛЕЗТИ</b>).</li>
<li>🔑 Найдите ключи — откроется дверь выхода. Когда дверь открывается, это очень громко!</li>
<li>🏁 10 уровней: если кто-то вышел через дверь — начинается следующий (пойманные тоже возвращаются). С каждым уровнем монстров больше и они быстрее. Прошли 10 уровней — светлый путь ✨</li>
<li>🪨 Бросайте камни — отвлекайте монстров в другую сторону. На платформах есть кучи камней.</li>
<li>💬 Сигналы: «Сюда!», «Здесь монстр!» — у друзей на экране появится метка.</li>
<li>⚠️ Треснувшие платформы тонут за 1.5 секунды.</li>
<li>🤫 Чуть сдвинули джойстик — идёте тихо. Бежите — ближайший монстр услышит.</li>
`;

// Sahifadagi tayyor matnlarni tarjima qilish
export function translateDom(root) {
  if (LANG !== 'ru' || !root) return;
  if (document.title) document.title = tr(document.title);
  const how = root.querySelector?.('#how-list');
  if (how) how.innerHTML = HOW_RU;
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes = [];
  while (walk.nextNode()) nodes.push(walk.currentNode);
  for (const n of nodes) {
    const p = n.parentNode;
    if (!p || p.closest?.('script,style')) continue;
    const raw = n.nodeValue;
    const t = raw.trim();
    if (!t || !/[A-Za-z]/.test(t)) continue;
    const v = tr(t);
    if (v !== t) n.nodeValue = raw.replace(t, v);
  }
  for (const el of root.querySelectorAll('[placeholder],[aria-label],[title],[data-say]')) {
    for (const a of ['placeholder', 'aria-label', 'title', 'data-say']) {
      const v = el.getAttribute(a);
      if (v) el.setAttribute(a, tr(v));
    }
  }
}

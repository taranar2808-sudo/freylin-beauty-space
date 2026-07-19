(() => {
  'use strict';

  /* ---------------------------------------
     Config
  --------------------------------------- */
  const CONFIG = window.FREYLIN_CONFIG;

  const MASTER_NAME_KEYS = {
    nails: 'master.nails.name',
    lashes: 'master.lashes.name',
  };

  // Maps the site's internal direction keys to the master values used in
  // the backend services table (and expected by its API).
  const MASTER_API_NAME = {
    nails: 'Antonina',
    lashes: 'Elena',
  };

  // Containers in the "Masters & services" section, one per master.
  const MASTER_SERVICES_CONTAINERS = {
    nails: 'services-antonina',
    lashes: 'services-elena',
  };

  // Rows in this Services category are price add-ons to another service,
  // not standalone services. Matched against the canonical category_ru
  // value, which is language-independent.
  const ADDONS_CATEGORY_RU = CONFIG.ADDONS_CATEGORY_RU || 'Доп. опции';

  /* ---------------------------------------
     Portfolio — backend data
  --------------------------------------- */
  // GET /portfolio answers with capitalized master labels ('Antonina');
  // the site's filter buttons use the internal direction keys.
  const MASTER_FILTER_KEY = { Antonina: 'nails', Elena: 'lashes' };

  // The API only ever returns active records, and image_url is
  // API-origin-relative, so both are normalized here once. Cached for the
  // page's lifetime: the gallery changes rarely and a language switch must
  // not re-download it.
  let portfolioCache = null;

  async function fetchPortfolio() {
    if (portfolioCache) return portfolioCache;
    const res = await fetch(CONFIG.PORTFOLIO_URL, {
      signal: AbortSignal.timeout(CONFIG.FETCH_TIMEOUT_MS || 12000),
    });
    if (!res.ok) throw new Error(`portfolio request failed: ${res.status}`);
    const records = await res.json();
    portfolioCache = records.map(record => ({
      id: record.id,
      imageUrl: `${CONFIG.API_BASE_URL}${record.image_url}`,
      master: MASTER_FILTER_KEY[record.master] || 'nails',
      caption: record.caption || '',
      active: true,
    }));
    return portfolioCache;
  }

  /* ---------------------------------------
     i18n
  --------------------------------------- */
  const LANG_HTML_MAP = { de: 'de', en: 'en', ua: 'uk', ru: 'ru' };

  const WEEKDAYS = {
    de: ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'],
    en: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
    ua: ['Нд', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'],
    ru: ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'],
  };

  const TRANSLATIONS = {
    de: {
      'meta.title': 'Freylin Beauty Space — Bremervörde',
      'nav.about': 'Über uns',
      'nav.masters': 'Leistungen',
      'nav.reviews': 'Bewertungen',
      'nav.faq': 'FAQ',
      'nav.contacts': 'Kontakt',
      'nav.bookNow': 'Termin buchen',

      'brand.tagline': 'beauty space',
      'accent.about': 'Atmosphäre',
      'accent.masters': 'unsere Meisterinnen',
      'accent.portfolio': 'unsere Arbeiten',
      'accent.reviews': 'liebe Worte',
      'accent.faq': 'Ihre Fragen',
      'accent.booking': 'willkommen',
      'master.nails.portrait': 'Porträt · Antonina',
      'master.lashes.portrait': 'Porträt · Elena',

      'hero.promise': 'Schönheit, zu der man gern zurückkehrt.<br>Ruhe, Privatsphäre und Liebe zum Detail —<br><em>ein Gast, ein Termin.</em>',
      'hero.cta': 'Termin buchen',
      'hero.ctaSecondary': 'Leistungen ansehen',
      'hero.stat1': 'Bewertung unserer Gäste',
      'hero.stat2': 'Jahre Erfahrung',
      'hero.stat3': 'Sterile Instrumente',
      'hero.stat4': 'Ein Gast — ein Termin',

      'about.title': 'Ein stiller Ort für Schönheit ohne Eile',
      'about.p1': 'Freylin Beauty Space befindet sich in einem historischen Gebäude im Herzen von Bremervörde. Keine Warteschlangen, keine Hektik — sanftes Licht, stille Eleganz und Zeit, die nur Ihnen gehört.',
      'about.p2': 'Jeder Besuch ist ein Ritual, keine Eile. Wir empfangen immer nur einen Gast — das Studio ist still und gehört ganz Ihnen.',
      'about.f1.title': 'Historisches Ambiente',
      'about.f1.text': 'Ein liebevoll restauriertes Gebäude mit Charakter — ruhig, warm und anders als ein gewöhnlicher Salon.',
      'about.f2.title': 'Volle Privatsphäre',
      'about.f2.text': 'Ein Gast — ein Termin. Ihre Zeit im Studio gehört ganz allein Ihnen.',
      'about.f3.title': 'Sterilität zuerst',
      'about.f3.text': 'Desinfektion auf medizinischem Niveau und versiegelte Instrumente bei jedem Besuch.',
      'about.f4.title': 'Bewusste Pflege',
      'about.f4.text': 'Wir nehmen uns Zeit zu verstehen, was zu Ihnen passt — keine Behandlungen im Akkord.',

      'masters.title': 'Meisterinnen &amp; Leistungen',
      'masters.bookWith': 'Termin buchen',
      'master.nails.name': 'Antonina',
      'master.nails.role': 'Nagelexpertin',
      'master.nails.desc': 'Spezialistin für Maniküre &amp; Pediküre mit einem präzisen, reduzierten Ansatz für langanhaltende Nagelpflege.',
      'master.lashes.name': 'Elena',
      'master.lashes.role': 'Wimpern- &amp; Augenbrauenstylistin',
      'master.lashes.desc': 'Expertin für Wimpern &amp; Augenbrauen, bekannt für sanftes, natürliches Volumen und perfekt gezeichnete Augenbrauen.',

      'portfolio.title': 'Portfolio',
      'portfolio.filterAll': 'Alle',
      'portfolio.filterNails': 'Antonina (Nägel)',
      'portfolio.filterLashes': 'Elena (Wimpern &amp; Brauen)',
      'portfolio.error': 'Portfolio konnte nicht geladen werden. Bitte versuchen Sie es später erneut.',
      'portfolio.empty': 'Neue Arbeitsfotos folgen in Kürze.',

      'reviews.title': 'Was unsere Gäste sagen',
      'reviews.ratingLabel': 'Durchschnittliche Bewertung',
      'reviews.r1.text': 'Endlich ein Ort, an dem niemand hetzt. Perfekte Maniküre und vollkommene Ruhe — ich gehe erholt nach Hause.',
      'reviews.r1.name': 'Anna M.',
      'reviews.r2.text': 'Das schönste Brauen-Styling, das ich je hatte. Sanft, natürlich, präzise — und das Studio selbst ist wunderschön.',
      'reviews.r2.name': 'Kateryna S.',
      'reviews.r3.text': 'Man ist wirklich der einzige Gast. Kein Lärm, kein Warten — nur eine Stunde, die einem selbst gehört.',
      'reviews.r3.name': 'Julia B.',

      'faq.title': 'Häufige Fragen',
      'faq.q1': 'Wie buche ich einen Termin?',
      'faq.a1': 'Über die Online-Buchung unten — wählen Sie Meisterin, Leistung, Datum und Uhrzeit. Es werden nur tatsächlich freie Zeiten angezeigt.',
      'faq.q2': 'Kann ich einen Termin verschieben oder absagen?',
      'faq.a2': 'Natürlich. Bitte geben Sie uns mindestens 24 Stunden vorher Bescheid, damit wir die Zeit einem anderen Gast anbieten können.',
      'faq.q3': 'Wie kann ich bezahlen?',
      'faq.a3': 'Bar oder mit Karte. Die Preise stehen bei jeder Leistung und werden vor Beginn bestätigt.',
      'faq.q4': 'Wie läuft ein Besuch ab?',
      'faq.a4': 'Sie sind der einzige Gast im Studio. Wir nehmen uns Zeit — ein Besuch bei Freylin ist ein Ritual, keine Eile.',

      'common.loading': 'Wird geladen…',
      'common.min': 'Min.',
      'common.retry': 'Erneut versuchen',
      'error.servicesLoad': 'Leistungen konnten nicht geladen werden.',
      'error.slotsLoad': 'Verfügbare Zeiten konnten nicht geladen werden.',
      'slots.empty': 'Für dieses Datum sind leider keine freien Zeiten verfügbar.',

      'booking.title': 'Termin buchen',
      'booking.lead': 'Wählen Sie Meisterin, Leistung und eine Zeit, die Ihnen passt.',
      'steps.master': 'Bereich',
      'steps.service': 'Leistung',
      'steps.dateTime': 'Datum &amp; Zeit',
      'steps.details': 'Daten',

      'common.back': '← Zurück',
      'view1.title': 'Wählen Sie einen Bereich',
      'choice.nails.title': 'Nägel',
      'choice.nails.sub': 'Antonina — Maniküre &amp; Pediküre',
      'choice.lashes.title': 'Wimpern &amp; Brauen',
      'choice.lashes.sub': 'Elena — Wimpern- &amp; Augenbrauenstylistin',

      'view2.title': 'Wählen Sie eine Kategorie',
      'view2b.title': 'Wählen Sie eine Leistung',
      'view2c.title': 'Zusätzliche Optionen',
      'addons.hint': 'Optional — wählen Sie beliebig viele oder keine.',
      'common.from': 'ab',
      'summary.addons': 'Optionen',
      'summary.total': 'Gesamt',

      'view3.title': 'Datum &amp; Uhrzeit wählen',
      'common.continue': 'Weiter',

      'view4.title': 'Ihre Angaben',
      'summary.master': 'Bereich',
      'summary.service': 'Leistung',
      'summary.date': 'Datum',
      'summary.time': 'Uhrzeit',
      'field.name': 'Name',
      'field.phone': 'Telefon',
      'placeholder.name': 'Max Mustermann',
      'placeholder.phone': '49 151 234 567',
      'common.confirmBooking': 'Termin bestätigen',
      'common.sending': 'Wird gesendet…',
      'consent.label': 'Ich stimme der Verarbeitung meiner personenbezogenen Daten zur Terminbuchung zu.',
      'booking.chooseAnotherTime': 'Andere Zeit wählen',
      'error.name': 'Bitte geben Sie Ihren Namen ein.',
      'error.phone': 'Bitte geben Sie eine gültige Telefonnummer beginnend mit 49 (Deutschland) ein.',
      'error.incomplete': 'Bitte schließen Sie alle Buchungsschritte ab.',
      'error.generic': 'Etwas ist schiefgelaufen. Bitte versuchen Sie es erneut oder kontaktieren Sie uns direkt.',

      'success.title': 'Buchung bestätigt',
      'success.text': 'Wir freuen uns auf Ihren Besuch. Eine Bestätigung wurde an unser Team gesendet.',
      'common.makeAnotherBooking': 'Weiteren Termin buchen',

      'contact.lead': 'Ein stilles Studio im Herzen von Bremervörde. Wir freuen uns auf Sie.',
      'contact.addressLabel': 'Adresse',
      'contact.hoursLabel': 'Öffnungszeiten',
      'contact.hours': 'Di–Sa, nach Vereinbarung',
      'footer.viewMap': 'Auf der Karte ansehen',
      'footer.follow': 'Folgen',
      'footer.legal': 'Rechtliches',
      'footer.copy': '© 2026 Freylin Beauty Space. Alle Rechte vorbehalten.',
    },

    en: {
      'meta.title': 'Freylin Beauty Space — Bremervörde',
      'nav.about': 'About',
      'nav.masters': 'Services',
      'nav.reviews': 'Reviews',
      'nav.faq': 'FAQ',
      'nav.contacts': 'Contact',
      'nav.bookNow': 'Book now',

      'brand.tagline': 'beauty space',
      'accent.about': 'atmosphere',
      'accent.masters': 'our masters',
      'accent.portfolio': 'our work',
      'accent.reviews': 'kind words',
      'accent.faq': 'questions',
      'accent.booking': 'welcome',
      'master.nails.portrait': 'Portrait · Antonina',
      'master.lashes.portrait': 'Portrait · Elena',

      'hero.promise': 'Beauty you’ll want to return to.<br>Quiet, privacy and attention to detail —<br><em>one guest, one appointment.</em>',
      'hero.cta': 'Book an appointment',
      'hero.ctaSecondary': 'View services',
      'hero.stat1': 'Client rating',
      'hero.stat2': 'Years of craft',
      'hero.stat3': 'Sterile instruments',
      'hero.stat4': 'One guest at a time',

      'about.title': 'A quiet place for unhurried beauty',
      'about.p1': 'Freylin Beauty Space is set in a historic building in the heart of Bremervörde. No queues, no rush — soft light, calm luxury and time that belongs to you alone.',
      'about.p2': 'Every visit here is a ritual, not a race. We book one guest at a time, so the studio is always quiet — and always yours.',
      'about.f1.title': 'Historic setting',
      'about.f1.text': 'A carefully restored building with character — calm, warm and unlike a typical salon.',
      'about.f2.title': 'Full privacy',
      'about.f2.text': 'One guest — one appointment. Your time in the studio is entirely your own.',
      'about.f3.title': 'Sterility first',
      'about.f3.text': 'Medical-grade disinfection and sealed instruments for every single visit.',
      'about.f4.title': 'Considered care',
      'about.f4.text': 'We take the time to understand what suits you — no conveyor-belt treatments.',

      'masters.title': 'Masters &amp; services',
      'masters.bookWith': 'Book an appointment',
      'master.nails.name': 'Antonina',
      'master.nails.role': 'Nail expert',
      'master.nails.desc': 'Manicure &amp; pedicure specialist with a precise, minimal-fuss approach to long-lasting nail care.',
      'master.lashes.name': 'Elena',
      'master.lashes.role': 'Lash &amp; brow stylist',
      'master.lashes.desc': 'Lashes &amp; brows artisan, known for soft, natural volume and perfectly mapped brow shaping.',

      'portfolio.title': 'Portfolio',
      'portfolio.filterAll': 'All',
      'portfolio.filterNails': 'Antonina (Nails)',
      'portfolio.filterLashes': 'Elena (Lashes &amp; Brows)',
      'portfolio.error': 'Could not load the portfolio. Please try again later.',
      'portfolio.empty': 'New work photos are coming soon.',

      'reviews.title': 'What our guests say',
      'reviews.ratingLabel': 'Average rating',
      'reviews.r1.text': 'Finally a place where nobody rushes. Flawless manicure and complete calm — I leave feeling like I actually rested.',
      'reviews.r1.name': 'Anna M.',
      'reviews.r2.text': 'The brow shaping is the best I’ve ever had. Soft, natural, precise — and the studio itself is simply beautiful.',
      'reviews.r2.name': 'Kateryna S.',
      'reviews.r3.text': 'You truly are the only guest. No noise, no waiting — just an hour that belongs entirely to you.',
      'reviews.r3.name': 'Julia B.',

      'faq.title': 'Frequently asked',
      'faq.q1': 'How do I book an appointment?',
      'faq.a1': 'Use the online booking below — choose your master, service, date and time. Only genuinely free slots are shown.',
      'faq.q2': 'Can I reschedule or cancel?',
      'faq.a2': 'Of course. Please let us know at least 24 hours in advance so we can offer your time to another guest.',
      'faq.q3': 'How can I pay?',
      'faq.a3': 'Cash and card are both welcome. Prices are listed next to each service and confirmed before we begin.',
      'faq.q4': 'What is a visit like?',
      'faq.a4': 'You are the only guest in the studio. We take our time — a visit at Freylin is a ritual, not a rush.',

      'common.loading': 'Loading…',
      'common.min': 'min',
      'common.retry': 'Retry',
      'error.servicesLoad': 'Failed to load services.',
      'error.slotsLoad': 'Failed to load available times.',
      'slots.empty': 'No free time slots on this date, sorry.',

      'booking.title': 'Book your appointment',
      'booking.lead': 'Choose a master, a service and a time that suits you.',
      'steps.master': 'Master',
      'steps.service': 'Service',
      'steps.dateTime': 'Date &amp; time',
      'steps.details': 'Details',

      'common.back': '← Back',
      'view1.title': 'Choose a direction',
      'choice.nails.title': 'Nails',
      'choice.nails.sub': 'Antonina — Manicure &amp; Pedicure',
      'choice.lashes.title': 'Lashes &amp; Brows',
      'choice.lashes.sub': 'Elena — Lash &amp; Brow Stylist',

      'view2.title': 'Choose a category',
      'view2b.title': 'Choose a service',
      'view2c.title': 'Additional options',
      'addons.hint': 'Optional — choose as many as you like, or none.',
      'common.from': 'from',
      'summary.addons': 'Extras',
      'summary.total': 'Total',

      'view3.title': 'Choose date &amp; time',
      'common.continue': 'Continue',

      'view4.title': 'Your details',
      'summary.master': 'Direction',
      'summary.service': 'Service',
      'summary.date': 'Date',
      'summary.time': 'Time',
      'field.name': 'Name',
      'field.phone': 'Phone',
      'placeholder.name': 'Jane Doe',
      'placeholder.phone': '49 151 234 567',
      'common.confirmBooking': 'Confirm booking',
      'common.sending': 'Sending…',
      'consent.label': 'I agree to the processing of my personal data for the purpose of this booking.',
      'booking.chooseAnotherTime': 'Choose another time',
      'error.name': 'Please enter your name.',
      'error.phone': 'Please enter a valid phone number starting with 49 (Germany).',
      'error.incomplete': 'Please complete all booking steps.',
      'error.generic': 'Something went wrong. Please try again or contact us directly.',

      'success.title': 'Booking confirmed',
      'success.text': 'We look forward to seeing you. A confirmation has been sent to our team.',
      'common.makeAnotherBooking': 'Make another booking',

      'contact.lead': 'A quiet studio in the heart of Bremervörde. We are waiting for you.',
      'contact.addressLabel': 'Address',
      'contact.hoursLabel': 'Hours',
      'contact.hours': 'Tue–Sat, by appointment',
      'footer.viewMap': 'View on map',
      'footer.follow': 'Follow',
      'footer.legal': 'Legal',
      'footer.copy': '© 2026 Freylin Beauty Space. All rights reserved.',
    },

    ua: {
      'meta.title': 'Freylin Beauty Space — Bremervörde',
      'nav.about': 'Про нас',
      'nav.masters': 'Послуги',
      'nav.reviews': 'Відгуки',
      'nav.faq': 'FAQ',
      'nav.contacts': 'Контакти',
      'nav.bookNow': 'Записатися',

      'brand.tagline': 'простір краси',
      'accent.about': 'атмосфера',
      'accent.masters': 'наші майстри',
      'accent.portfolio': 'наші роботи',
      'accent.reviews': 'теплі слова',
      'accent.faq': 'ваші питання',
      'accent.booking': 'ласкаво просимо',
      'master.nails.portrait': 'Портрет · Антоніна',
      'master.lashes.portrait': 'Портрет · Олена',

      'hero.promise': 'Краса, до якої хочеться повертатися.<br>Тиша, приватність і увага до деталей —<br><em>один гість — один час.</em>',
      'hero.cta': 'Записатися',
      'hero.ctaSecondary': 'Дивитися послуги',
      'hero.stat1': 'Оцінка гостей',
      'hero.stat2': 'Років досвіду',
      'hero.stat3': 'Стерильність інструментів',
      'hero.stat4': 'Один гість — один час',

      'about.title': 'Тихе місце для краси без поспіху',
      'about.p1': 'Freylin Beauty Space розташований в історичній будівлі в самому серці Бремерфьорде. Жодних черг і метушні — м’яке світло, спокійна розкіш і час, який належить лише вам.',
      'about.p2': 'Кожен візит тут — ритуал, а не поспіх. Ми приймаємо лише одного гостя за раз, тому в студії завжди тихо — і вона завжди ваша.',
      'about.f1.title': 'Історична будівля',
      'about.f1.text': 'Дбайливо відреставрований простір із характером — спокійний, теплий і не схожий на звичайний салон.',
      'about.f2.title': 'Повна приватність',
      'about.f2.text': 'Один гість — один час. Ваш час у студії належить лише вам.',
      'about.f3.title': 'Стерильність понад усе',
      'about.f3.text': 'Дезінфекція медичного рівня та запаковані інструменти для кожного візиту.',
      'about.f4.title': 'Уважний догляд',
      'about.f4.text': 'Ми знаходимо час зрозуміти, що пасує саме вам — жодного конвеєра.',

      'masters.title': 'Майстри та послуги',
      'masters.bookWith': 'Записатися',
      'master.nails.name': 'Антоніна',
      'master.nails.role': 'Майстер з нігтьового сервісу',
      'master.nails.desc': 'Спеціалістка з манікюру та педикюру з точним, мінімалістичним підходом до тривалого догляду за нігтями.',
      'master.lashes.name': 'Олена',
      'master.lashes.role': 'Леш- та бров-стиліст',
      'master.lashes.desc': 'Майстриня з вій та брів, відома м’яким, природним об’ємом та ідеально вималюваною формою брів.',

      'portfolio.title': 'Портфоліо',
      'portfolio.filterAll': 'Усі',
      'portfolio.filterNails': 'Антоніна (Нігті)',
      'portfolio.filterLashes': 'Олена (Вії та брови)',
      'portfolio.error': 'Не вдалося завантажити портфоліо. Спробуйте пізніше.',
      'portfolio.empty': 'Нові фото робіт зʼявляться незабаром.',

      'reviews.title': 'Що кажуть наші гості',
      'reviews.ratingLabel': 'Середня оцінка',
      'reviews.r1.text': 'Нарешті місце, де ніхто нікуди не поспішає. Бездоганний манікюр і цілковитий спокій — виходжу відпочилою.',
      'reviews.r1.name': 'Анна М.',
      'reviews.r2.text': 'Найкраще оформлення брів, яке я коли-небудь мала. М’яко, природно, точно — а сама студія просто прекрасна.',
      'reviews.r2.name': 'Катерина С.',
      'reviews.r3.text': 'Ти справді єдиний гість. Ані шуму, ані очікування — лише година, яка належить тільки тобі.',
      'reviews.r3.name': 'Юлія Б.',

      'faq.title': 'Часті запитання',
      'faq.q1': 'Як записатися?',
      'faq.a1': 'Через онлайн-запис нижче — оберіть майстра, послугу, дату й час. Показуємо лише справді вільні вікна.',
      'faq.q2': 'Чи можна перенести або скасувати візит?',
      'faq.a2': 'Звісно. Будь ласка, попередьте нас щонайменше за 24 години, щоб ми могли запропонувати ваш час іншому гостю.',
      'faq.q3': 'Як можна оплатити?',
      'faq.a3': 'Готівкою або карткою. Ціни вказані біля кожної послуги та підтверджуються перед початком.',
      'faq.q4': 'Як проходить візит?',
      'faq.a4': 'Ви — єдиний гість у студії. Ми не поспішаємо: візит у Freylin — це ритуал, а не гонитва.',

      'common.loading': 'Завантаження…',
      'common.min': 'хв',
      'common.retry': 'Спробувати ще раз',
      'error.servicesLoad': 'Не вдалося завантажити послуги.',
      'error.slotsLoad': 'Не вдалося завантажити доступний час.',
      'slots.empty': 'На цю дату немає вільних слотів.',

      'booking.title': 'Забронюйте візит',
      'booking.lead': 'Оберіть майстра, послугу та зручний для вас час.',
      'steps.master': 'Напрям',
      'steps.service': 'Послуга',
      'steps.dateTime': 'Дата й час',
      'steps.details': 'Дані',

      'common.back': '← Назад',
      'view1.title': 'Оберіть напрям',
      'choice.nails.title': 'Нігті',
      'choice.nails.sub': 'Антоніна — манікюр і педикюр',
      'choice.lashes.title': 'Вії та брови',
      'choice.lashes.sub': 'Олена — леш- та бров-стиліст',

      'view2.title': 'Оберіть категорію',
      'view2b.title': 'Оберіть послугу',
      'view2c.title': 'Додаткові опції',
      'addons.hint': 'Необов’язково — оберіть кілька або жодної.',
      'common.from': 'від',
      'summary.addons': 'Опції',
      'summary.total': 'Разом',

      'view3.title': 'Оберіть дату й час',
      'common.continue': 'Далі',

      'view4.title': 'Ваші дані',
      'summary.master': 'Напрям',
      'summary.service': 'Послуга',
      'summary.date': 'Дата',
      'summary.time': 'Час',
      'field.name': 'Ім’я',
      'field.phone': 'Телефон',
      'placeholder.name': 'Ірина Коваль',
      'placeholder.phone': '49 151 234 567',
      'common.confirmBooking': 'Підтвердити бронювання',
      'common.sending': 'Надсилання…',
      'consent.label': 'Я погоджуюся на обробку моїх персональних даних для оформлення запису.',
      'booking.chooseAnotherTime': 'Обрати інший час',
      'error.name': 'Будь ласка, введіть ваше ім’я.',
      'error.phone': 'Будь ласка, введіть дійсний номер телефону, що починається з 49 (Німеччина).',
      'error.incomplete': 'Будь ласка, завершіть усі кроки бронювання.',
      'error.generic': 'Щось пішло не так. Спробуйте ще раз або зв’яжіться з нами напряму.',

      'success.title': 'Бронювання підтверджено',
      'success.text': 'Ми з нетерпінням чекаємо на вашу зустріч. Підтвердження надіслано нашій команді.',
      'common.makeAnotherBooking': 'Забронювати ще раз',

      'contact.lead': 'Тиха студія в серці Бремерфьорде. Чекаємо саме на вас.',
      'contact.addressLabel': 'Адреса',
      'contact.hoursLabel': 'Години роботи',
      'contact.hours': 'Вт–Сб, за попереднім записом',
      'footer.viewMap': 'Показати на карті',
      'footer.follow': 'Стежте за нами',
      'footer.legal': 'Юридична інформація',
      'footer.copy': '© 2026 Freylin Beauty Space. Усі права захищено.',
    },

    ru: {
      'meta.title': 'Freylin Beauty Space — Bremervörde',
      'nav.about': 'О нас',
      'nav.masters': 'Услуги',
      'nav.reviews': 'Отзывы',
      'nav.faq': 'FAQ',
      'nav.contacts': 'Контакты',
      'nav.bookNow': 'Записаться',

      'brand.tagline': 'пространство красоты',
      'accent.about': 'атмосфера',
      'accent.masters': 'наши мастера',
      'accent.portfolio': 'наши работы',
      'accent.reviews': 'тёплые слова',
      'accent.faq': 'ваши вопросы',
      'accent.booking': 'добро пожаловать',
      'master.nails.portrait': 'Портрет · Антонина',
      'master.lashes.portrait': 'Портрет · Елена',

      'hero.promise': 'Красота, в которую хочется возвращаться.<br>Тишина, приватность и внимание к деталям —<br><em>один гость — одно время.</em>',
      'hero.cta': 'Записаться',
      'hero.ctaSecondary': 'Смотреть услуги',
      'hero.stat1': 'Оценка гостей',
      'hero.stat2': 'Лет опыта',
      'hero.stat3': 'Стерильность инструментов',
      'hero.stat4': 'Один гость — одно время',

      'about.title': 'Тихое место для красоты без спешки',
      'about.p1': 'Freylin Beauty Space расположен в историческом здании в самом сердце Бремерфёрде. Никаких очередей и суеты — мягкий свет, спокойная роскошь и время, которое принадлежит только вам.',
      'about.p2': 'Каждый визит здесь — ритуал, а не спешка. Мы принимаем одного гостя за раз, поэтому в студии всегда тихо — и она всегда ваша.',
      'about.f1.title': 'Историческое здание',
      'about.f1.text': 'Бережно отреставрированное пространство с характером — спокойное, тёплое и не похожее на обычный салон.',
      'about.f2.title': 'Полная приватность',
      'about.f2.text': 'Один гость — одно время. Ваше время в студии принадлежит только вам.',
      'about.f3.title': 'Стерильность прежде всего',
      'about.f3.text': 'Дезинфекция медицинского уровня и запечатанные инструменты для каждого визита.',
      'about.f4.title': 'Внимательный уход',
      'about.f4.text': 'Мы находим время понять, что подходит именно вам — никакого конвейера.',

      'masters.title': 'Мастера и услуги',
      'masters.bookWith': 'Записаться',
      'master.nails.name': 'Антонина',
      'master.nails.role': 'Мастер ногтевого сервиса',
      'master.nails.desc': 'Специалист по маникюру и педикюру с точным, минималистичным подходом к долговечному уходу за ногтями.',
      'master.lashes.name': 'Елена',
      'master.lashes.role': 'Лэш- и бровист',
      'master.lashes.desc': 'Мастер по ресницам и бровям, известна мягким, естественным объёмом и идеально прорисованной формой бровей.',

      'portfolio.title': 'Портфолио',
      'portfolio.filterAll': 'Все',
      'portfolio.filterNails': 'Антонина (Ногти)',
      'portfolio.filterLashes': 'Елена (Ресницы и брови)',
      'portfolio.error': 'Не удалось загрузить портфолио. Попробуйте позже.',
      'portfolio.empty': 'Новые фото работ скоро появятся.',

      'reviews.title': 'Что говорят наши гости',
      'reviews.ratingLabel': 'Средняя оценка',
      'reviews.r1.text': 'Наконец-то место, где никто никуда не торопится. Безупречный маникюр и полное спокойствие — ухожу отдохнувшей.',
      'reviews.r1.name': 'Анна М.',
      'reviews.r2.text': 'Лучшее оформление бровей, которое у меня когда-либо было. Мягко, естественно, точно — а сама студия просто прекрасна.',
      'reviews.r2.name': 'Катерина С.',
      'reviews.r3.text': 'Ты действительно единственный гость. Ни шума, ни ожидания — только час, который принадлежит только тебе.',
      'reviews.r3.name': 'Юлия Б.',

      'faq.title': 'Частые вопросы',
      'faq.q1': 'Как записаться?',
      'faq.a1': 'Через онлайн-запись ниже — выберите мастера, услугу, дату и время. Показываем только действительно свободные окна.',
      'faq.q2': 'Можно ли перенести или отменить визит?',
      'faq.a2': 'Конечно. Пожалуйста, предупредите нас минимум за 24 часа, чтобы мы могли предложить ваше время другому гостю.',
      'faq.q3': 'Как можно оплатить?',
      'faq.a3': 'Наличными или картой. Цены указаны рядом с каждой услугой и подтверждаются перед началом.',
      'faq.q4': 'Как проходит визит?',
      'faq.a4': 'Вы — единственный гость в студии. Мы не торопимся: визит во Freylin — это ритуал, а не гонка.',

      'common.loading': 'Загрузка…',
      'common.min': 'мин',
      'common.retry': 'Повторить',
      'error.servicesLoad': 'Не удалось загрузить услуги.',
      'error.slotsLoad': 'Не удалось загрузить доступное время.',
      'slots.empty': 'На эту дату нет свободных слотов.',

      'booking.title': 'Забронируйте визит',
      'booking.lead': 'Выберите мастера, услугу и удобное для вас время.',
      'steps.master': 'Направление',
      'steps.service': 'Услуга',
      'steps.dateTime': 'Дата и время',
      'steps.details': 'Данные',

      'common.back': '← Назад',
      'view1.title': 'Выберите направление',
      'choice.nails.title': 'Ногти',
      'choice.nails.sub': 'Антонина — маникюр и педикюр',
      'choice.lashes.title': 'Ресницы и брови',
      'choice.lashes.sub': 'Елена — лэш- и бровист',

      'view2.title': 'Выберите категорию',
      'view2b.title': 'Выберите услугу',
      'view2c.title': 'Дополнительные опции',
      'addons.hint': 'Необязательно — выберите несколько или ни одной.',
      'common.from': 'от',
      'summary.addons': 'Опции',
      'summary.total': 'Итого',

      'view3.title': 'Выберите дату и время',
      'common.continue': 'Далее',

      'view4.title': 'Ваши данные',
      'summary.master': 'Направление',
      'summary.service': 'Услуга',
      'summary.date': 'Дата',
      'summary.time': 'Время',
      'field.name': 'Имя',
      'field.phone': 'Телефон',
      'placeholder.name': 'Ирина Иванова',
      'placeholder.phone': '49 151 234 567',
      'common.confirmBooking': 'Подтвердить бронирование',
      'common.sending': 'Отправка…',
      'consent.label': 'Я согласен(на) на обработку моих персональных данных для оформления записи.',
      'booking.chooseAnotherTime': 'Выбрать другое время',
      'error.name': 'Пожалуйста, введите ваше имя.',
      'error.phone': 'Пожалуйста, введите корректный номер телефона, начинающийся с 49 (Германия).',
      'error.incomplete': 'Пожалуйста, завершите все шаги бронирования.',
      'error.generic': 'Что-то пошло не так. Попробуйте снова или свяжитесь с нами напрямую.',

      'success.title': 'Бронирование подтверждено',
      'success.text': 'Мы будем рады видеть вас. Подтверждение отправлено нашей команде.',
      'common.makeAnotherBooking': 'Забронировать ещё раз',

      'contact.lead': 'Тихая студия в сердце Бремерфёрде. Ждём именно вас.',
      'contact.addressLabel': 'Адрес',
      'contact.hoursLabel': 'Часы работы',
      'contact.hours': 'Вт–Сб, по предварительной записи',
      'footer.viewMap': 'Показать на карте',
      'footer.follow': 'Подписаться',
      'footer.legal': 'Юридическая информация',
      'footer.copy': '© 2026 Freylin Beauty Space. Все права защищены.',
    },
  };

  let currentLang = 'de';
  let lastErrorKey = null;

  function t(key) {
    return (TRANSLATIONS[currentLang] && TRANSLATIONS[currentLang][key]) || key;
  }

  /* ---------------------------------------
     State
  --------------------------------------- */
  const state = {
    master: null,          // 'nails' | 'lashes'
    categoryKey: null,     // canonical category_ru of the chosen category
    serviceId: null,       // services catalog id
    serviceDuration: null, // minutes, kept alongside serviceId per spec
    serviceRecord: null,   // full record, for display only (name/price) — never sent to the backend
    addonIds: [],          // catalog ids of chosen add-ons (may be empty)
    date: null,            // 'YYYY-MM-DD'
    time: null,            // 'HH:mm'
  };

  let portfolioItems = [];
  let currentPortfolioFilter = 'all';
  let allServices = [];

  /* ---------------------------------------
     DOM refs
  --------------------------------------- */
  const stepsEl = document.getElementById('booking-steps');
  const panelEl = document.getElementById('booking-panel');
  const views = panelEl.querySelectorAll('.booking-view');
  const stepItems = stepsEl.querySelectorAll('.booking-steps__item');

  const servicesLoadingEl = document.getElementById('services-loading');
  const servicesErrorEl = document.getElementById('services-error');
  const servicesRetryBtn = document.getElementById('services-retry');
  const portfolioFiltersEl = document.getElementById('portfolio-filters');
  const portfolioGridEl = document.getElementById('portfolio-grid');
  const portfolioLoadingEl = document.getElementById('portfolio-loading');
  const portfolioErrorEl = document.getElementById('portfolio-error');
  const portfolioEmptyEl = document.getElementById('portfolio-empty');
  const categoryGridEl = document.getElementById('category-grid');
  const serviceListEl = document.getElementById('service-list');
  const serviceListLoadingEl = document.getElementById('service-list-loading');
  const serviceListErrorEl = document.getElementById('service-list-error');
  const serviceListRetryBtn = document.getElementById('service-list-retry');
  const addonListEl = document.getElementById('addon-list');
  const toStep3Btn = document.getElementById('to-step-3');
  const step3BackBtn = document.getElementById('step3-back');
  const dateGridEl = document.getElementById('date-grid');
  const timeGridEl = document.getElementById('time-grid');
  const timeGridLoadingEl = document.getElementById('time-grid-loading');
  const timeGridErrorEl = document.getElementById('time-grid-error');
  const timeGridEmptyEl = document.getElementById('time-grid-empty');
  const timeGridRetryBtn = document.getElementById('time-grid-retry');
  const toStep4Btn = document.getElementById('to-step-4');
  const summaryEl = document.getElementById('booking-summary');
  const bookingForm = document.getElementById('booking-form');
  const nameInput = document.getElementById('input-name');
  const phoneInput = document.getElementById('input-phone');
  const consentInput = document.getElementById('input-consent');
  const formErrorEl = document.getElementById('form-error');
  const slotTakenNoticeEl = document.getElementById('slot-taken-notice');
  const slotTakenMessageEl = document.getElementById('slot-taken-message');
  const slotTakenRetryBtn = document.getElementById('slot-taken-retry');
  const successDetailsEl = document.getElementById('success-details');
  const submitBtn = document.getElementById('submit-btn');
  const restartBtn = document.getElementById('restart-btn');
  const langSwitcherEl = document.getElementById('lang-switcher');
  const faqListEl = document.getElementById('faq-list');

  /* ---------------------------------------
     i18n rendering
  --------------------------------------- */
  function applyStaticTranslations() {
    document.documentElement.lang = LANG_HTML_MAP[currentLang] || currentLang;
    document.title = t('meta.title');

    document.querySelectorAll('[data-i18n]').forEach(el => {
      el.innerHTML = t(el.dataset.i18n);
    });

    document.querySelectorAll('[data-i18n-placeholder]').forEach(el => {
      el.setAttribute('placeholder', t(el.dataset.i18nPlaceholder));
    });

    langSwitcherEl.querySelectorAll('.lang-switcher__btn').forEach(btn => {
      btn.classList.toggle('is-active', btn.dataset.lang === currentLang);
    });

    // The data-i18n loop above resets the button label; restore the
    // in-flight caption if a submit is running during the language switch.
    submitBtn.textContent = t(isSubmitting ? 'common.sending' : 'common.confirmBooking');

    if (lastErrorKey && !formErrorEl.hidden) {
      formErrorEl.textContent = t(lastErrorKey);
    }

    // The slot_taken message comes from the backend already localized to
    // the client's request context — it is intentionally NOT re-translated.
    if (lastBooking) renderSuccessDetails();
  }

  function setLanguage(lang) {
    if (!TRANSLATIONS[lang] || lang === currentLang) return;
    currentLang = lang;

    applyStaticTranslations();

    // Re-render from the already-cached records — a language switch never
    // re-triggers a network request, since every record already carries
    // all of its localized names.
    if (allServices.length) renderMasterServices(allServices);
    else loadAndRenderPriceList();

    if (state.master) {
      if (allServices.length) {
        renderCategoryTiles(allServices);
        if (state.categoryKey) renderServiceListMarkup(allServices);
        renderAddonList(allServices);
      } else {
        loadAndRenderCategories();
      }
    }
    // Date pill weekday labels are language-dependent; time slots are plain
    // HH:mm and backend-sourced, so they don't need to be re-fetched here.
    if (state.master && state.serviceId) renderDates();
    if (state.master && state.serviceId && state.date && state.time) renderSummary();

    // Re-render portfolio overlay names in place, keeping the active filter.
    if (portfolioItems.length) renderPortfolioGrid();
  }

  langSwitcherEl.addEventListener('click', e => {
    const btn = e.target.closest('[data-lang]');
    if (btn) setLanguage(btn.dataset.lang);
  });

  /* ---------------------------------------
     FAQ accordion — keep a single item open at a time
  --------------------------------------- */
  faqListEl.addEventListener('toggle', e => {
    if (!e.target.open) return;
    faqListEl.querySelectorAll('details[open]').forEach(item => {
      if (item !== e.target) item.open = false;
    });
  }, true);

  /* ---------------------------------------
     Portfolio: render + filter
  --------------------------------------- */
  function portfolioItemMatchesFilter(master) {
    return currentPortfolioFilter === 'all' || master === currentPortfolioFilter;
  }

  // Captions are typed by the masters in the admin panel — untrusted for
  // interpolation into HTML attributes, hence the escaping.
  function escapeHtml(value) {
    return String(value)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function renderPortfolioGrid() {
    const visibleRecords = portfolioItems.filter(item => item.active);

    portfolioGridEl.innerHTML = visibleRecords.map(item => {
      const hidden = !portfolioItemMatchesFilter(item.master);
      const masterName = t(MASTER_NAME_KEYS[item.master]);
      const alt = item.caption ? escapeHtml(item.caption) : masterName;
      return `
        <div class="portfolio-item${hidden ? ' is-hidden' : ''}" data-master="${item.master}" data-id="${item.id}"${hidden ? ' style="display:none;"' : ''}>
          <img src="${item.imageUrl}" alt="${alt}" loading="lazy">
          <div class="portfolio-item__overlay">
            <span class="portfolio-item__name">${masterName}</span>
          </div>
        </div>
      `;
    }).join('');
  }

  function setPortfolioFilter(filter) {
    if (filter === currentPortfolioFilter) return;
    currentPortfolioFilter = filter;

    portfolioFiltersEl.querySelectorAll('.filter-btn').forEach(btn =>
      btn.classList.toggle('is-active', btn.dataset.filter === filter)
    );

    portfolioGridEl.querySelectorAll('.portfolio-item').forEach(item => {
      const matches = portfolioItemMatchesFilter(item.dataset.master);

      if (matches) {
        item.style.display = '';
        requestAnimationFrame(() => item.classList.remove('is-hidden'));
      } else {
        item.classList.add('is-hidden');
        setTimeout(() => {
          if (item.classList.contains('is-hidden')) item.style.display = 'none';
        }, 400);
      }
    });
  }

  portfolioFiltersEl.addEventListener('click', e => {
    const btn = e.target.closest('[data-filter]');
    if (btn) setPortfolioFilter(btn.dataset.filter);
  });

  async function initPortfolio() {
    portfolioLoadingEl.hidden = false;
    portfolioErrorEl.hidden = true;
    portfolioEmptyEl.hidden = true;
    try {
      portfolioItems = await fetchPortfolio();
    } catch (err) {
      console.error('portfolio load failed', err);
      portfolioLoadingEl.hidden = true;
      portfolioErrorEl.hidden = false;
      return;
    }
    portfolioLoadingEl.hidden = true;
    portfolioEmptyEl.hidden = portfolioItems.length > 0;
    renderPortfolioGrid();
  }

  /* ---------------------------------------
     Services data layer (shared by the per-master price cards and the
     booking widget's step 2)
  --------------------------------------- */
  function formatPrice(service) {
    return service.priceTo ? `€${service.priceFrom}–${service.priceTo}` : `€${service.priceFrom}`;
  }

  // TODO: for the EN locale this falls back to DE, because name_en /
  // category_en fields don't exist in the backend services table or the
  // /services response (by design). Intentional temporary trade-off — see
  // the matching note in services.js normalizeRecord() for how to add real
  // English names later.
  function localizedName(service) {
    return service.name[currentLang] || service.name.de || service.name.ru;
  }

  // The price-list section and the booking widget both need the catalog;
  // sharing one in-flight promise guarantees a single GET to /services
  // even when both trigger before the first response lands.
  let servicesInFlight = null;

  async function loadServices(forceRefresh = false) {
    if (forceRefresh || !servicesInFlight) {
      servicesInFlight = Services.fetchServices({ forceRefresh }).catch(err => {
        servicesInFlight = null; // let the next call retry
        throw err;
      });
    }
    allServices = await servicesInFlight;
    return allServices;
  }

  /* ---------------------------------------
     Masters section: per-master service category cards.
     Data comes from the same backend catalog as the booking widget —
     nothing here is hardcoded.
  --------------------------------------- */
  function renderMasterServices(records) {
    Object.entries(MASTER_SERVICES_CONTAINERS).forEach(([masterKey, containerId]) => {
      const container = document.getElementById(containerId);
      if (!container) return;

      // Add-on rows are booking-widget-only; the public price list shows
      // real services exclusively.
      const list = Services.getServicesForMaster(records, MASTER_API_NAME[masterKey])
        .filter(record => !isAddonRecord(record));
      const groups = Services.groupByCategory(list, currentLang);

      container.innerHTML = groups.map(group => `
        <div class="service-card">
          <h4 class="service-card__title">${group.category}</h4>
          ${group.items.map(service => `
            <div class="service-card__row">
              <span class="service-card__name">${localizedName(service)}
                <span class="service-card__meta">· ${service.durationMinutes} ${t('common.min')}</span>
              </span>
              <span class="service-card__price">${formatPrice(service)}</span>
            </div>
          `).join('')}
        </div>
      `).join('');
    });
  }

  async function loadAndRenderPriceList(forceRefresh = false) {
    servicesErrorEl.hidden = true;
    servicesLoadingEl.hidden = false;

    try {
      const records = (allServices.length && !forceRefresh) ? allServices : await loadServices(forceRefresh);
      servicesLoadingEl.hidden = true;
      renderMasterServices(records);
    } catch (err) {
      servicesLoadingEl.hidden = true;
      servicesErrorEl.hidden = false;
    }
  }

  servicesRetryBtn.addEventListener('click', () => loadAndRenderPriceList(true));

  /* ---------------------------------------
     View / step navigation
  --------------------------------------- */
  function goToView(viewName) {
    views.forEach(v => v.classList.toggle('is-active', v.dataset.view === viewName));

    // parseInt maps sub-views ('2b', '2c') onto step 2 in the indicator.
    const stepNum = parseInt(viewName, 10);
    if (!Number.isNaN(stepNum)) {
      stepItems.forEach(item => {
        const itemStep = Number(item.dataset.step);
        item.classList.toggle('is-active', itemStep === stepNum);
        item.classList.toggle('is-done', itemStep < stepNum);
      });
    }
  }

  panelEl.addEventListener('click', e => {
    const backBtn = e.target.closest('[data-back]');
    if (backBtn) goToView(backBtn.dataset.back);
  });

  /* ---------------------------------------
     Step 1: master selection
  --------------------------------------- */
  document.querySelectorAll('.choice-card').forEach(card => {
    card.addEventListener('click', () => {
      state.master = card.dataset.master;
      state.categoryKey = null;
      state.serviceId = null;
      state.serviceDuration = null;
      state.serviceRecord = null;
      state.addonIds = [];

      document.querySelectorAll('.choice-card').forEach(c =>
        c.classList.toggle('is-selected', c === card)
      );

      loadAndRenderCategories();
      goToView('2');
    });
  });

  /* ---------------------------------------
     Step 2: category tiles → services in category → optional add-ons.
     Pure presentation-side grouping of the already-fetched catalog —
     the network layer in services.js is untouched.
  --------------------------------------- */
  function isAddonRecord(record) {
    return (record.category.ru || '') === ADDONS_CATEGORY_RU;
  }

  function localizedCategory(record) {
    // TODO: EN falls back to DE here too — see localizedName() above.
    return record.category[currentLang] || record.category.de || record.category.ru;
  }

  function masterRecords(records) {
    return Services.getServicesForMaster(records, MASTER_API_NAME[state.master]);
  }

  function getAddonsForMaster(records) {
    return masterRecords(records).filter(isAddonRecord);
  }

  /* Step 2a: category tiles */
  function renderCategoryTiles(records) {
    categoryGridEl.innerHTML = '';

    // Group by the canonical category_ru key so the selection survives a
    // language switch; the tile label itself is localized.
    const groups = new Map();
    masterRecords(records)
      .filter(record => !isAddonRecord(record))
      .forEach(record => {
        const key = record.category.ru;
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(record);
      });

    groups.forEach((items, key) => {
      const minPrice = Math.min(...items.map(r => r.priceFrom));
      const tile = document.createElement('button');
      tile.type = 'button';
      tile.className = 'category-tile' + (key === state.categoryKey ? ' is-selected' : '');
      tile.innerHTML = `
        <span class="category-tile__title">${localizedCategory(items[0])}</span>
        <span class="category-tile__sub">${t('common.from')} €${minPrice}</span>
      `;
      tile.addEventListener('click', () => {
        state.categoryKey = key;
        categoryGridEl.querySelectorAll('.category-tile').forEach(el =>
          el.classList.toggle('is-selected', el === tile)
        );
        renderServiceListMarkup(allServices);
        goToView('2b');
      });
      categoryGridEl.appendChild(tile);
    });
  }

  async function loadAndRenderCategories(forceRefresh = false) {
    serviceListErrorEl.hidden = true;
    serviceListLoadingEl.hidden = false;
    categoryGridEl.innerHTML = '';

    try {
      const records = (allServices.length && !forceRefresh) ? allServices : await loadServices(forceRefresh);
      serviceListLoadingEl.hidden = true;
      renderCategoryTiles(records);
    } catch (err) {
      serviceListLoadingEl.hidden = true;
      serviceListErrorEl.hidden = false;
    }
  }

  serviceListRetryBtn.addEventListener('click', () => loadAndRenderCategories(true));

  /* Step 2b: services within the chosen category */
  function renderServiceListMarkup(records) {
    serviceListEl.innerHTML = '';
    const list = masterRecords(records)
      .filter(record => !isAddonRecord(record) && record.category.ru === state.categoryKey);

    list.forEach(service => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'service-item' + (service.id === state.serviceId ? ' is-selected' : '');
      btn.dataset.serviceId = service.id;
      btn.innerHTML = `
        <span>
          <span class="service-item__name">${localizedName(service)}</span><br>
          <span class="service-item__meta">${service.durationMinutes} ${t('common.min')}</span>
        </span>
        <span class="service-item__price">${formatPrice(service)}</span>
      `;
      btn.addEventListener('click', () => {
        state.serviceId = service.id;
        state.serviceDuration = service.durationMinutes;
        state.serviceRecord = service;
        state.addonIds = [];
        state.date = null;
        state.time = null;

        serviceListEl.querySelectorAll('.service-item').forEach(el =>
          el.classList.toggle('is-selected', el === btn)
        );

        // Offer add-ons only when the master actually has them; otherwise
        // jump straight to date & time. Step 3's back button follows suit.
        if (getAddonsForMaster(records).length) {
          renderAddonList(records);
          step3BackBtn.dataset.back = '2c';
          goToView('2c');
        } else {
          step3BackBtn.dataset.back = '2b';
          renderDates();
          renderTimes();
          goToView('3');
        }
      });
      serviceListEl.appendChild(btn);
    });
  }

  /* Step 2c: optional add-on checkboxes */
  function renderAddonList(records) {
    addonListEl.innerHTML = '';

    getAddonsForMaster(records).forEach(addon => {
      const checked = state.addonIds.includes(addon.id);
      const item = document.createElement('label');
      item.className = 'addon-item' + (checked ? ' is-checked' : '');
      const duration = addon.durationMinutes
        ? `<span class="addon-item__meta">+${addon.durationMinutes} ${t('common.min')}</span>`
        : '';
      item.innerHTML = `
        <input type="checkbox" class="addon-item__check"${checked ? ' checked' : ''}>
        <span class="addon-item__name">${localizedName(addon)} ${duration}</span>
        <span class="addon-item__price">+${formatPrice(addon)}</span>
      `;
      item.querySelector('input').addEventListener('change', e => {
        if (e.target.checked) {
          if (!state.addonIds.includes(addon.id)) state.addonIds.push(addon.id);
        } else {
          state.addonIds = state.addonIds.filter(id => id !== addon.id);
        }
        item.classList.toggle('is-checked', e.target.checked);
      });
      addonListEl.appendChild(item);
    });
  }

  toStep3Btn.addEventListener('click', () => {
    renderDates();
    renderTimes();
    goToView('3');
  });

  /* ---------------------------------------
     Step 3: date & time selection
  --------------------------------------- */
  function toDateKey(d) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function renderDates() {
    dateGridEl.innerHTML = '';
    const today = new Date();
    if (!state.date) state.date = toDateKey(today);

    for (let i = 0; i < 7; i++) {
      const d = new Date(today);
      d.setDate(today.getDate() + i);
      const key = toDateKey(d);

      const pill = document.createElement('button');
      pill.type = 'button';
      pill.className = 'date-pill' + (key === state.date ? ' is-selected' : '');
      pill.dataset.date = key;
      pill.innerHTML = `
        <span class="date-pill__day">${WEEKDAYS[currentLang][d.getDay()]}</span>
        <span class="date-pill__num">${d.getDate()}</span>
      `;

      pill.addEventListener('click', () => {
        state.date = key;
        state.time = null;
        dateGridEl.querySelectorAll('.date-pill').forEach(el =>
          el.classList.toggle('is-selected', el === pill)
        );
        renderTimes();
        updateStep3Continue();
      });

      dateGridEl.appendChild(pill);
    }
  }

  // Available times are entirely backend-sourced: the frontend never
  // computes or filters slots itself, it just asks the backend for a
  // date/service/master combination and renders whatever comes back.
  //
  // Rapid date clicks fire overlapping requests; the token makes this
  // latest-wins — a stale response (even an error) from a date the user
  // has already left may not touch state or the DOM.
  let timesRequestToken = 0;

  async function renderTimes() {
    const token = ++timesRequestToken;
    timeGridErrorEl.hidden = true;
    timeGridEmptyEl.hidden = true;
    timeGridEl.innerHTML = '';
    timeGridLoadingEl.hidden = false;
    toStep4Btn.disabled = true;

    let slots;
    try {
      slots = await Services.fetchAvailability({
        master: MASTER_API_NAME[state.master],
        serviceId: state.serviceId,
        date: state.date,
      });
    } catch (err) {
      if (token !== timesRequestToken) return;
      timeGridLoadingEl.hidden = true;
      timeGridErrorEl.hidden = false;
      return;
    }
    if (token !== timesRequestToken) return;
    timeGridLoadingEl.hidden = true;

    // Drop a previously selected time slot if the backend no longer offers it.
    if (state.time && !slots.includes(state.time)) state.time = null;

    if (!slots.length) {
      timeGridEmptyEl.hidden = false;
      updateStep3Continue();
      return;
    }

    slots.forEach(slot => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'time-slot' + (slot === state.time ? ' is-selected' : '');
      btn.dataset.time = slot;
      btn.textContent = slot;

      btn.addEventListener('click', () => {
        state.time = slot;
        timeGridEl.querySelectorAll('.time-slot').forEach(el =>
          el.classList.toggle('is-selected', el === btn)
        );
        updateStep3Continue();
      });

      timeGridEl.appendChild(btn);
    });

    updateStep3Continue();
  }

  timeGridRetryBtn.addEventListener('click', () => renderTimes());

  function updateStep3Continue() {
    toStep4Btn.disabled = !(state.date && state.time);
  }

  toStep4Btn.addEventListener('click', () => {
    renderSummary();
    goToView('4');
  });

  /* ---------------------------------------
     Step 4: contact form
  --------------------------------------- */
  function selectedAddonRecords() {
    return allServices.filter(record => state.addonIds.includes(record.id));
  }

  function renderSummary() {
    const service = state.serviceRecord;
    const addons = selectedAddonRecords();

    // Displayed totals only — the backend re-derives real price/duration
    // from service_id + addon_ids, so nothing here is trusted by it.
    const addonPrice = addons.reduce((sum, a) => sum + (a.priceFrom || 0), 0);
    const addonMinutes = addons.reduce((sum, a) => sum + (a.durationMinutes || 0), 0);
    const totalMinutes = service.durationMinutes + addonMinutes;
    const totalPrice = service.priceTo
      ? `€${service.priceFrom + addonPrice}–${service.priceTo + addonPrice}`
      : `€${service.priceFrom + addonPrice}`;

    const addonLine = addons.length
      ? `<div><strong>${t('summary.addons')}:</strong> ${addons.map(a => localizedName(a)).join(', ')}</div>`
      : '';

    summaryEl.innerHTML = `
      <div><strong>${t('summary.master')}:</strong> ${t(MASTER_NAME_KEYS[state.master])}</div>
      <div><strong>${t('summary.service')}:</strong> ${localizedName(service)} (${formatPrice(service)})</div>
      ${addonLine}
      <div><strong>${t('summary.date')}:</strong> ${state.date}</div>
      <div><strong>${t('summary.time')}:</strong> ${state.time}</div>
      <div><strong>${t('summary.total')}:</strong> ${totalPrice} · ${totalMinutes} ${t('common.min')}</div>
    `;
  }

  /* ---------------------------------------
     Form gating: the submit button stays disabled until name, phone and
     the personal-data consent checkbox are all valid. Deliberately basic
     phone check (starts with 49, has enough digits) — full international
     validation is a separate topic.
  --------------------------------------- */
  let isSubmitting = false;
  let lastBooking = null; // {date, time, masterKey} of the confirmed booking

  function isFormComplete() {
    return !!nameInput.value.trim()
      && /^49\d{6,}$/.test(phoneInput.value.replace(/\D/g, ''))
      && consentInput.checked;
  }

  function updateSubmitEnabled() {
    if (isSubmitting) return; // never re-enable mid-flight
    submitBtn.disabled = !isFormComplete();
  }

  // Strict phone mask: digits only.
  phoneInput.addEventListener('input', () => {
    const digits = phoneInput.value.replace(/\D/g, '').slice(0, 15);
    phoneInput.value = digits;
    updateSubmitEnabled();
  });
  nameInput.addEventListener('input', updateSubmitEnabled);
  consentInput.addEventListener('change', updateSubmitEnabled);

  bookingForm.addEventListener('submit', e => {
    e.preventDefault();
    submitBooking();
  });

  restartBtn.addEventListener('click', () => {
    state.master = null;
    state.categoryKey = null;
    state.serviceId = null;
    state.serviceDuration = null;
    state.serviceRecord = null;
    state.addonIds = [];
    state.date = null;
    state.time = null;

    document.querySelectorAll('.choice-card, .category-tile, .service-item, .date-pill, .time-slot')
      .forEach(el => el.classList.remove('is-selected'));
    addonListEl.innerHTML = '';

    nameInput.value = '';
    phoneInput.value = '';
    consentInput.checked = false;
    formErrorEl.hidden = true;
    slotTakenNoticeEl.hidden = true;
    lastErrorKey = null;
    lastBooking = null;
    successDetailsEl.innerHTML = '';
    updateSubmitEnabled();

    goToView('1');
  });

  /* ---------------------------------------
     Submit booking → backend
  --------------------------------------- */
  function showFormError(key) {
    lastErrorKey = key;
    formErrorEl.textContent = t(key);
    formErrorEl.hidden = false;
  }

  function renderSuccessDetails() {
    if (!lastBooking) {
      successDetailsEl.innerHTML = '';
      return;
    }
    // booking_id from the response is intentionally not shown — it's an
    // internal backend identifier, meaningless to the client.
    successDetailsEl.innerHTML = `
      <div><strong>${t('summary.master')}:</strong> ${t(MASTER_NAME_KEYS[lastBooking.masterKey])}</div>
      <div><strong>${t('summary.date')}:</strong> ${lastBooking.date}</div>
      <div><strong>${t('summary.time')}:</strong> ${lastBooking.time}</div>
    `;
  }

  // slot_taken recovery: back to step 3 for a fresh slot list. Availability
  // is uncached, so renderTimes() is guaranteed to refetch — the just-taken
  // slot disappears and the stale selection is already cleared here.
  slotTakenRetryBtn.addEventListener('click', () => {
    slotTakenNoticeEl.hidden = true;
    state.time = null;
    renderTimes();
    goToView('3');
  });

  async function submitBooking() {
    // The disabled attribute is the primary double-submit lock, but Enter
    // in a text field can still fire a form submit — this flag closes that
    // path. Critical: the backend has no idempotency, a duplicate request
    // creates a duplicate booking.
    if (isSubmitting) return;

    formErrorEl.hidden = true;
    slotTakenNoticeEl.hidden = true;
    lastErrorKey = null;

    const name = nameInput.value.trim();
    const phoneDigits = phoneInput.value.replace(/\D/g, '');

    if (!name) {
      showFormError('error.name');
      return;
    }
    if (!/^49\d{6,}$/.test(phoneDigits)) {
      showFormError('error.phone');
      return;
    }
    if (!state.master || !state.serviceId || !state.date || !state.time) {
      showFormError('error.incomplete');
      return;
    }

    // Only identifiers and what the client typed go to the backend — price
    // and duration are re-derived there from service_id + addon_ids so a
    // client can't forge them. addon_ids may be empty (Antonina) — the
    // backend treats [] and an absent field identically.
    const payload = {
      master: MASTER_API_NAME[state.master],
      service_id: state.serviceId,
      addon_ids: [...state.addonIds],
      date: state.date,
      start_time: state.time,
      client_name: name,
      client_phone: phoneDigits,
    };

    // Lock synchronously, before the first await.
    isSubmitting = true;
    submitBtn.disabled = true;
    submitBtn.textContent = t('common.sending');

    const unlock = () => {
      isSubmitting = false;
      submitBtn.textContent = t('common.confirmBooking');
      updateSubmitEnabled();
    };

    // Outcome 1 of 3 — transport failure: network error, timeout, HTTP
    // error status, or a body without a success flag. Generic message,
    // button unlocked so the client can retry the same submission.
    let result;
    try {
      result = await Services.createBooking(payload);
    } catch (err) {
      unlock();
      showFormError('error.generic');
      return;
    }

    // Outcome 2 of 3 — confirmed. The button intentionally stays locked:
    // this exact submission must not be repeatable. The widget switches to
    // the confirmation screen; "Make another booking" resets everything.
    if (result.success === true) {
      isSubmitting = false;
      submitBtn.textContent = t('common.confirmBooking');
      lastBooking = {
        date: result.date || state.date,
        time: result.start_time || state.time,
        masterKey: state.master,
      };
      renderSuccessDetails();
      goToView('success');
      return;
    }

    // Outcome 3 of 3 — business rejection over HTTP 200. For slot_taken the
    // backend message is already a human-ready localized string: show it
    // verbatim (never re-translate or replace it) with a way back to the
    // time step. Anything else falls back to the generic error.
    unlock();
    if (result.error === 'slot_taken') {
      slotTakenMessageEl.textContent = result.message || t('error.generic');
      slotTakenNoticeEl.hidden = false;
    } else {
      showFormError('error.generic');
    }
  }

  /* ---------------------------------------
     Init
  --------------------------------------- */
  applyStaticTranslations();
  loadAndRenderPriceList();
  initPortfolio();
  goToView('1');
})();

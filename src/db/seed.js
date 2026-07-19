// npm run db:seed — fills services and schedule with the real salon catalog
// (transcribed from the Airtable export: 26 Antonina + 16 Elena services,
// of which 2 are Elena's add-ons), plus one synthetic inactive row that
// verifies the active=1 filter of GET /services.
// Idempotent: rows are upserted by their stable ids, so re-running refreshes
// the seed instead of duplicating it. Does not touch clients/bookings.
import db from './db.js';

// Category label sets reused across rows (ru is the canonical key the
// frontend groups and filters by — ADDONS_CATEGORY_RU must stay 'Модификаторы').
const CAT = {
  manicure: { ru: 'Маникюр', de: 'Maniküre', ua: 'Манікюр' },
  coating: { ru: 'Покрытие', de: 'Beschichtung', ua: 'Покриття' },
  design: { ru: 'Дизайн ногтей', de: 'Nageldesign', ua: 'Дизайн нігтів' },
  extras: { ru: 'Дополнительные услуги', de: 'Zusatzleistungen', ua: 'Додаткові послуги' },
  pedicure: { ru: 'Педикюр', de: 'Pediküre', ua: 'Педикюр' },
  extension: { ru: 'Наращивание ногтей', de: 'Nagelverlängerung', ua: 'Нарощування нігтів' },
  brows: { ru: 'Брови', de: 'Augenbrauen', ua: 'Брови' },
  lashes: { ru: 'Ресницы', de: 'Wimpern', ua: 'Вії' },
  addons: { ru: 'Модификаторы', de: 'Modifikatoren', ua: 'Модифікатори' },
};

const svc = (id, cat, name, priceFrom, priceTo, duration, master, sortOrder, isAddon = 0) => ({
  id,
  category_ru: cat.ru, category_de: cat.de, category_ua: cat.ua,
  name_ru: name.ru, name_de: name.de, name_ua: name.ua,
  price_from: priceFrom, price_to: priceTo,
  duration_minutes: duration, master, sort_order: sortOrder,
  active: 1, is_addon: isAddon,
});

const SERVICES = [
  // Antonina — 26 services, sort_order = position in the source table.
  svc('ant-001', CAT.manicure,
    { ru: 'Мужской маникюр (чистка)', de: 'Herren-Maniküre (Reinigung)', ua: 'Чоловічий манікюр (чистка)' },
    20, 25, 45, 'antonina', 1),
  svc('ant-002', CAT.manicure,
    { ru: 'Классический маникюр (чистка)', de: 'Klassische Maniküre (Reinigung)', ua: 'Класичний манікюр (чистка)' },
    20, 25, 45, 'antonina', 2),
  svc('ant-003', CAT.coating,
    { ru: 'Покрытие гель-лаком', de: 'Gellack-Beschichtung', ua: 'Покриття гель-лаком' },
    40, 45, 90, 'antonina', 3),
  svc('ant-004', CAT.design,
    { ru: 'Стемпинг', de: 'Stamping', ua: 'Стемпінг' },
    5, 15, 15, 'antonina', 4),
  svc('ant-005', CAT.extras,
    { ru: 'Парафинотерапия рук', de: 'Paraffintherapie für Hände', ua: 'Парафінотерапія рук' },
    10, 20, 20, 'antonina', 5),
  svc('ant-006', CAT.pedicure,
    { ru: 'Мужской педикюр (чистка)', de: 'Herren-Pediküre (Reinigung)', ua: 'Чоловічий педикюр (чистка)' },
    40, null, 60, 'antonina', 6),
  svc('ant-007', CAT.pedicure,
    { ru: 'Классический педикюр с покрытием', de: 'Klassische Pediküre mit Lack', ua: 'Класичний педикюр з покриттям' },
    45, null, 75, 'antonina', 7),
  svc('ant-008', CAT.pedicure,
    { ru: 'Классический педикюр (чистка)', de: 'Klassische Pediküre (Reinigung)', ua: 'Класичний педикюр (чистка)' },
    35, null, 60, 'antonina', 8),
  svc('ant-009', CAT.extension,
    { ru: 'Донаращивание 1 сломанного ногтя', de: 'Nachverlängerung eines gebrochenen Nagels', ua: 'Донарощування 1 зламаного нігтя' },
    5, 10, 15, 'antonina', 9),
  svc('ant-010', CAT.extension,
    { ru: 'Наращивание на нижние формы', de: 'Verlängerung auf Unterformen', ua: 'Нарощування на нижні форми' },
    45, null, 150, 'antonina', 10),
  svc('ant-011', CAT.coating,
    { ru: 'Снятие гель-лака', de: 'Entfernen von Gellack', ua: 'Зняття гель-лаку' },
    10, 20, 20, 'antonina', 11),
  svc('ant-012', CAT.design,
    { ru: 'Френч', de: 'French-Design', ua: 'Френч' },
    10, 15, 20, 'antonina', 12),
  svc('ant-013', CAT.design,
    { ru: 'Художественная роспись (за ноготь)', de: 'Freihandmalerei (pro Nagel)', ua: 'Художній розпис (за ніготь)' },
    10, 15, 15, 'antonina', 13),
  svc('ant-014', CAT.design,
    { ru: 'Стразы и декор (за дизайн)', de: 'Strasssteine und Dekor (pro Design)', ua: 'Стрази та декор (за дизайн)' },
    5, 15, 15, 'antonina', 14),
  svc('ant-015', CAT.coating,
    { ru: 'Покрытие лечебным лаком', de: 'Beschichtung mit Pflegelack', ua: 'Покриття лікувальним лаком' },
    10, 15, 20, 'antonina', 15),
  svc('ant-016', CAT.design,
    { ru: 'Сезонный дизайн', de: 'Saisonales Design', ua: 'Сезонний дизайн' },
    10, 20, 20, 'antonina', 16),
  svc('ant-017', CAT.coating,
    { ru: 'Ремонт 1 ногтя', de: 'Reparatur eines Nagels', ua: 'Ремонт 1 нігтя' },
    5, 7, 10, 'antonina', 17),
  svc('ant-018', CAT.design,
    { ru: 'Стразы и декор (за элемент)', de: 'Strasssteine und Dekor (pro Element)', ua: 'Стрази та декор (за елемент)' },
    0.5, 3, 5, 'antonina', 18),
  svc('ant-019', CAT.coating,
    { ru: 'Укрепление натуральных ногтей', de: 'Verstärkung der Naturnägel', ua: 'Зміцнення натуральних нігтів' },
    10, 20, 20, 'antonina', 19),
  svc('ant-020', CAT.extras,
    { ru: 'Массаж кистей и стоп', de: 'Hand- und Fußmassage', ua: 'Масаж кистей та стоп' },
    10, 20, 20, 'antonina', 20),
  svc('ant-021', CAT.design,
    { ru: 'Омбре', de: 'Ombre', ua: 'Омбре' },
    10, 20, 20, 'antonina', 21),
  svc('ant-022', CAT.extras,
    { ru: 'SPA-уход для рук', de: 'SPA-Handpflege', ua: 'SPA-догляд для рук' },
    10, 20, 30, 'antonina', 22),
  svc('ant-023', CAT.extras,
    { ru: 'Парафинотерапия ног', de: 'Paraffintherapie für Füße', ua: 'Парафінотерапія ніг' },
    15, 25, 25, 'antonina', 23),
  svc('ant-024', CAT.extras,
    { ru: 'SPA-уход для ног', de: 'SPA-Fußpflege', ua: 'SPA-догляд для ніг' },
    15, 25, 30, 'antonina', 24),
  svc('ant-025', CAT.extension,
    { ru: 'Коррекция наращенных ногтей', de: 'Korrektur der verlängerten Nägel', ua: 'Корекція нарощених нігтів' },
    45, null, 120, 'antonina', 25),
  svc('ant-026', CAT.design,
    { ru: 'Втирка', de: 'Chrome-Pigment', ua: 'Втирка' },
    5, 10, 10, 'antonina', 26),

  // Elena — 16 services, sort_order = position in the source table.
  // #9 and #10 are the add-ons (price modifiers, 0 minutes) — the frontend
  // detects them by category_ru and offers them as optional checkboxes.
  svc('elena-001', CAT.brows,
    { ru: 'Коррекция бровей (пинцет / воск)', de: 'Augenbrauenkorrektur (Pinzette / Wachs)', ua: 'Корекція брів (пінцет / віск)' },
    10, null, 20, 'elena', 1),
  svc('elena-002', CAT.brows,
    { ru: 'Коррекция + ламинирование + окрашивание', de: 'Korrektur + Lamination + Färben', ua: 'Корекція + ламінування + фарбування' },
    30, null, 45, 'elena', 2),
  svc('elena-003', CAT.lashes,
    { ru: 'Ламинирование ресниц', de: 'Wimpernlifting', ua: 'Ламінування вій' },
    40, null, 45, 'elena', 3),
  svc('elena-004', CAT.lashes,
    { ru: 'Коррекция (до 2 недель)', de: 'Korrektur (bis 2 Wochen)', ua: 'Корекція (до 2 тижнів)' },
    30, null, 60, 'elena', 4),
  svc('elena-005', CAT.brows,
    { ru: 'Коррекция бровей + ламинирование', de: 'Korrektur + Lamination der Augenbrauen', ua: 'Корекція брів + ламінування' },
    20, null, 40, 'elena', 5),
  svc('elena-006', CAT.lashes,
    { ru: 'Снятие наращённых ресниц', de: 'Entfernung der Wimpernverlängerung', ua: 'Зняття нарощених вій' },
    10, null, 20, 'elena', 6),
  svc('elena-007', CAT.lashes,
    { ru: 'Объём 4D', de: 'Volumen 4D', ua: 'Об’єм 4D' },
    60, null, 120, 'elena', 7),
  svc('elena-008', CAT.brows,
    { ru: 'Удаление нежелательных волос на лице', de: 'Entfernung unerwünschter Gesichtshaare', ua: 'Видалення небажаного волосся на обличчі' },
    5, null, 15, 'elena', 8),
  svc('elena-009', CAT.addons,
    { ru: 'Современные эффекты (лучи, цветные ресницы и др.)', de: 'Moderne Effekte (Strahlen, farbige Wimpern u.a.)', ua: 'Сучасні ефекти (промені, кольорові вії тощо)' },
    5, null, 0, 'elena', 9, 1),
  svc('elena-010', CAT.addons,
    { ru: 'Изгиб M / L', de: 'Biegung M / L', ua: 'Вигин M / L' },
    5, null, 0, 'elena', 10, 1),
  svc('elena-011', CAT.lashes,
    { ru: 'Объём 3D', de: 'Volumen 3D', ua: 'Об’єм 3D' },
    55, null, 110, 'elena', 11),
  svc('elena-012', CAT.lashes,
    { ru: 'Мокрый эффект 2-3D', de: 'Wet-Effekt 2-3D', ua: 'Мокрий ефект 2-3D' },
    55, null, 110, 'elena', 12),
  svc('elena-013', CAT.brows,
    { ru: 'Коррекция бровей + окрашивание', de: 'Korrektur + Färben der Augenbrauen', ua: 'Корекція брів + фарбування' },
    20, null, 30, 'elena', 13),
  svc('elena-014', CAT.lashes,
    { ru: 'Классическое наращивание (1:1)', de: 'Klassische Verlängerung (1:1)', ua: 'Класичне нарощування (1:1)' },
    45, null, 90, 'elena', 14),
  svc('elena-015', CAT.lashes,
    { ru: 'Объём 2D', de: 'Volumen 2D', ua: 'Об’єм 2D' },
    50, null, 100, 'elena', 15),
  svc('elena-016', CAT.lashes,
    { ru: 'Мокрый эффект 4-5D', de: 'Wet-Effekt 4-5D', ua: 'Мокрий ефект 4-5D' },
    60, null, 120, 'elena', 16),

  // Synthetic inactive row — NOT a real service. Verifies that the active=1
  // filter of GET /services keeps inactive rows out of the response.
  { ...svc('test-inactive-001', CAT.manicure,
    { ru: '[ТЕСТ] неактивная услуга', de: '[TEST] inaktive Leistung', ua: '[ТЕСТ] неактивна послуга' },
    1, null, 5, 'antonina', 999), active: 0 },
];

// Each master: Mon-Fri (ISO 1-5) 09:00-19:00. No Sat/Sun rows = closed.
const SCHEDULE = ['antonina', 'elena'].flatMap(master =>
  [1, 2, 3, 4, 5].map(day => ({ master, day_of_week: day, work_start: '09:00', work_end: '19:00' }))
);

const upsertService = db.prepare(`
  INSERT INTO services (id, category_ru, category_de, category_ua,
                        name_ru, name_de, name_ua,
                        price_from, price_to, duration_minutes,
                        master, sort_order, active, is_addon)
  VALUES (@id, @category_ru, @category_de, @category_ua,
          @name_ru, @name_de, @name_ua,
          @price_from, @price_to, @duration_minutes,
          @master, @sort_order, @active, @is_addon)
  ON CONFLICT(id) DO UPDATE SET
    category_ru = excluded.category_ru, category_de = excluded.category_de,
    category_ua = excluded.category_ua,
    name_ru = excluded.name_ru, name_de = excluded.name_de, name_ua = excluded.name_ua,
    price_from = excluded.price_from, price_to = excluded.price_to,
    duration_minutes = excluded.duration_minutes, master = excluded.master,
    sort_order = excluded.sort_order, active = excluded.active,
    is_addon = excluded.is_addon
`);

const upsertSchedule = db.prepare(`
  INSERT INTO schedule (master, day_of_week, work_start, work_end)
  VALUES (@master, @day_of_week, @work_start, @work_end)
  ON CONFLICT(master, day_of_week) DO UPDATE SET
    work_start = excluded.work_start, work_end = excluded.work_end
`);

db.transaction(() => {
  SERVICES.forEach(row => upsertService.run(row));
  SCHEDULE.forEach(row => upsertSchedule.run(row));
})();

console.log(`Seeded ${SERVICES.length} services and ${SCHEDULE.length} schedule rows.`);

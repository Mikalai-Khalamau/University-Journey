require('dotenv').config();
const mongoose = require('mongoose');
const { Branch, InsuranceProduct } = require('./models');

const branches = [
  { name: 'Центральный офис', city: 'Минск', address: 'пр-т Независимости, 18', phone: '+375 17 300-10-10', hours: 'Пн–Пт, 09:00–18:00' },
  { name: 'Филиал «Восточный»', city: 'Могилёв', address: 'ул. Первомайская, 42', phone: '+375 222 62-20-20', hours: 'Пн–Пт, 09:00–17:30' },
  { name: 'Филиал «Западный»', city: 'Брест', address: 'ул. Советская, 55', phone: '+375 162 25-30-30', hours: 'Пн–Пт, 09:00–17:30' },
  { name: 'Филиал «Северный»', city: 'Витебск', address: 'пр-т Черняховского, 12', phone: '+375 212 36-40-40', hours: 'Пн–Пт, 09:00–17:30' },
  { name: 'Филиал «Гродно»', city: 'Гродно', address: 'ул. Ожешко, 21', phone: '+375 152 72-50-50', hours: 'Пн–Пт, 09:00–17:30' },
  { name: 'Филиал «Гомель»', city: 'Гомель', address: 'ул. Советская, 29', phone: '+375 232 23-60-60', hours: 'Пн–Пт, 09:00–17:30' },
];

const products = [
  { name: 'Авто Защита', category: 'Авто', description: 'Защита автомобиля от ДТП, угона и непредвиденных расходов на дороге.', coverage: 50000, price: 240, termMonths: 12, accent: 'blue' },
  { name: 'КАСКО Комфорт', category: 'Авто', description: 'Расширенное страхование автомобиля с круглосуточной поддержкой и эвакуацией.', coverage: 80000, price: 420, termMonths: 12, accent: 'navy' },
  { name: 'Здоровье Плюс', category: 'Здоровье', description: 'Амбулаторное обслуживание, диагностика и консультации ведущих специалистов.', coverage: 20000, price: 180, termMonths: 12, accent: 'teal' },
  { name: 'Семейный доктор', category: 'Здоровье', description: 'Комплексная программа медицинской защиты для всей семьи.', coverage: 35000, price: 360, termMonths: 12, accent: 'green' },
  { name: 'Дом под защитой', category: 'Имущество', description: 'Страхование квартиры, отделки и домашнего имущества от основных рисков.', coverage: 100000, price: 150, termMonths: 12, accent: 'gold' },
  { name: 'Уютный дом', category: 'Имущество', description: 'Защита загородного дома и хозяйственных построек от пожара и стихийных бедствий.', coverage: 180000, price: 290, termMonths: 12, accent: 'orange' },
  { name: 'Путешествие без забот', category: 'Путешествия', description: 'Медицинская помощь за рубежом и поддержка в непредвиденных ситуациях.', coverage: 30000, price: 35, termMonths: 1, accent: 'violet' },
  { name: 'Частый путешественник', category: 'Путешествия', description: 'Годовая защита для тех, кто регулярно отправляется в поездки.', coverage: 50000, price: 210, termMonths: 12, accent: 'blue' },
  { name: 'Бизнес-партнёр', category: 'Бизнес', description: 'Защита офиса и оборудования малого бизнеса от основных имущественных рисков.', coverage: 250000, price: 520, termMonths: 12, accent: 'navy' },
  { name: 'Ответственность бизнеса', category: 'Бизнес', description: 'Страхование гражданской ответственности компании перед клиентами и партнёрами.', coverage: 150000, price: 390, termMonths: 12, accent: 'teal' },
];

async function seed() {
  try {
    await mongoose.connect(process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/insurance_company');
    await Promise.all([
      ...branches.map((branch) => Branch.updateOne(
        { name: branch.name, city: branch.city },
        { $setOnInsert: branch },
        { upsert: true }
      )),
      ...products.map((product) => InsuranceProduct.updateOne(
        { name: product.name },
        { $setOnInsert: product },
        { upsert: true }
      )),
    ]);
    console.log(`Демо-данные готовы: филиалов ${branches.length}; продуктов ${products.length}.`);
  } catch (error) {
    console.error('Не удалось загрузить демонстрационные данные:', error);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
}

seed();

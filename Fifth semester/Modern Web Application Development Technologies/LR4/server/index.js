require('dotenv').config();
const express = require('express');
const cors = require('cors');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { OAuth2Client } = require('google-auth-library');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { randomUUID } = require('crypto');
const { User, Branch, InsuranceProduct, Policy, Claim } = require('./models');
const { requireAuth, validateObjectId } = require('./middleware');

const app = express();
const port = Number(process.env.PORT) || 5000;
const googleAuthClient = new OAuth2Client();
const uploadDirectory = path.join(__dirname, 'uploads');
fs.mkdirSync(uploadDirectory, { recursive: true });

app.use(cors({ origin: process.env.CLIENT_ORIGIN || 'http://localhost:5173' }));
app.use(express.json({ limit: '1mb' }));
app.use((req, res, next) => {
  if (!req.body) req.body = {};
  if (req.is('application/json') && (!req.body || typeof req.body !== 'object' || Array.isArray(req.body))) {
    return res.status(400).json({ message: 'Ожидается JSON-объект.' });
  }
  return next();
});

const asyncRoute = (handler) => (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
const signToken = (user) => jwt.sign({ sub: user.id }, process.env.JWT_SECRET, { expiresIn: '7d' });
const userResponse = (user) => ({ id: user.id, name: user.name, email: user.email, googleLinked: Boolean(user.googleId) });
async function verifyGoogleCredential(credential) {
  if (!process.env.GOOGLE_CLIENT_ID) {
    throw Object.assign(new Error('Вход через Google не настроен: добавьте GOOGLE_CLIENT_ID в .env.'), { status: 503 });
  }
  if (typeof credential !== 'string' || !credential.trim()) {
    throw Object.assign(new Error('Google не вернул данные для входа.'), { status: 400 });
  }

  let ticket;
  try {
    ticket = await googleAuthClient.verifyIdToken({
      idToken: credential,
      audience: process.env.GOOGLE_CLIENT_ID,
    });
  } catch {
    throw Object.assign(new Error('Не удалось подтвердить вход через Google. Попробуйте ещё раз.'), { status: 401 });
  }

  const payload = ticket.getPayload();
  if (!payload || !payload.sub || !payload.email || payload.email_verified !== true) {
    throw Object.assign(new Error('Google не подтвердил адрес электронной почты.'), { status: 401 });
  }
  return {
    googleId: payload.sub,
    email: payload.email.trim().toLowerCase(),
    name: ((typeof payload.name === 'string' ? payload.name.trim() : '').slice(0, 80) || payload.email.trim()).slice(0, 80),
  };
}
const productFields = ['name', 'category', 'description', 'coverage', 'price', 'termMonths', 'accent'];
const pickProductFields = (body) => Object.fromEntries(productFields.filter((key) => body[key] !== undefined).map((key) => [key, body[key]]));
const policyRenewalTimers = new Map();
const maxTimerDelay = 2147483647;

function getGeminiModels() {
  const primary = process.env.GEMINI_MODEL || 'gemini-4-hydrogen';
  const fallbacks = (process.env.GEMINI_FALLBACK_MODELS || 'gemini-4-hydrogen,gemini-3.5-flash-lite')
    .split(',')
    .map((model) => model.trim())
    .filter(Boolean);
  return [...new Set([primary, ...fallbacks])];
}

async function requestGemini({ systemInstruction, parts, maxOutputTokens = 1400 }) {
  if (!process.env.GEMINI_API_KEY) {
    throw Object.assign(new Error('Gemini не настроен: добавьте GEMINI_API_KEY в локальный .env.'), { status: 503 });
  }

  let lastError;
  for (const model of getGeminiModels()) {
    try {
      const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
        method: 'POST',
        headers: {
          'x-goog-api-key': process.env.GEMINI_API_KEY,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemInstruction }] },
          contents: [{ role: 'user', parts }],
          generationConfig: { maxOutputTokens, temperature: 0.3 },
        }),
        signal: AbortSignal.timeout(35000),
      });

      let result;
      try {
        result = await response.json();
      } catch {
        throw Object.assign(new Error('Gemini вернул некорректный ответ.'), { status: 502 });
      }

      if (!response.ok) {
        const error = new Error(result.error && result.error.message ? result.error.message : 'Gemini отклонил запрос.');
        error.status = response.status;
        error.code = result.error && result.error.status ? result.error.status : '';
        throw error;
      }

      const candidate = result.candidates?.[0];
      const answer = candidate?.content?.parts?.filter((part) => !part.thought).map((part) => part.text || '').join('').trim();
      if (candidate?.finishReason === 'MAX_TOKENS') {
        throw Object.assign(new Error('Gemini обрезал ответ по лимиту токенов.'), { status: 502 });
      }
      if (!answer || answer.includes('\uFFFD')) {
        throw Object.assign(new Error('Gemini не вернул полный текстовый ответ.'), { status: 502 });
      }
      return answer;
    } catch (error) {
      lastError = error;
      console.warn(`Gemini model ${model} failed with status ${error.status || error.cause?.code || error.name || 'unknown'}.`);

      if (error.status === 401 || error.status === 403) {
        throw Object.assign(new Error('Google отклонил Gemini API key. Проверьте ключ и доступ Gemini API в Google AI Studio.'), { status: 503 });
      }

      const networkCode = error.cause?.code;
      if (['ENOTFOUND', 'ECONNREFUSED', 'EHOSTUNREACH', 'ECONNRESET', 'ETIMEDOUT', 'EAI_AGAIN'].includes(networkCode)) break;
      const retryable = error.name === 'TimeoutError' ||
        [400, 404, 429, 500, 502, 503, 504].includes(error.status);
      if (!retryable) {
        throw Object.assign(new Error('Не удалось обработать запрос Gemini. Проверьте его и повторите попытку.'), { status: 502 });
      }
    }
  }

  const networkUnavailable = ['ENOTFOUND', 'ECONNREFUSED', 'EHOSTUNREACH', 'ECONNRESET', 'ETIMEDOUT', 'EAI_AGAIN'].includes(lastError?.cause?.code);
  const errorMessage = networkUnavailable
    ? 'Нет соединения с Gemini API. Проверьте интернет или DNS и повторите попытку.'
    : 'Gemini сейчас перегружен, достигнут лимит запросов или выбранная модель недоступна. Повторите попытку позже.';
  throw Object.assign(new Error(errorMessage), { status: 503 });
}

function clearPolicyRenewalTimer(policyId) {
  const timer = policyRenewalTimers.get(String(policyId));
  if (timer) clearTimeout(timer);
  policyRenewalTimers.delete(String(policyId));
}

function schedulePolicyRenewal(policy) {
  clearPolicyRenewalTimer(policy._id);
  if (!policy.autoRenew || policy.status !== 'active') return;
  const delay = Math.max(0, policy.endDate.getTime() - Date.now());
  const timer = setTimeout(async () => {
    policyRenewalTimers.delete(String(policy._id));
    if (delay > maxTimerDelay) {
      schedulePolicyRenewal(policy);
      return;
    }
    try {
      const expiredPolicy = await Policy.findOneAndUpdate(
        { _id: policy._id, status: 'active', autoRenew: true, endDate: { $lte: new Date() } },
        { $set: { autoRenew: false } },
        { new: true }
      ).populate('product');
      if (!expiredPolicy) return;
      const startDate = new Date(Math.max(Date.now(), expiredPolicy.endDate.getTime()));
      const endDate = new Date(startDate);
      endDate.setMonth(endDate.getMonth() + expiredPolicy.product.termMonths);
      await Policy.create({
        owner: expiredPolicy.owner,
        product: expiredPolicy.product.id,
        customerName: expiredPolicy.customerName,
        customerPhone: expiredPolicy.customerPhone,
        startDate,
        endDate,
      });
      console.log(`Создан черновик продления для полиса ${expiredPolicy.id}.`);
    } catch (error) {
      console.error(`Не удалось создать черновик продления для полиса ${policy.id}:`, error);
    }
  }, Math.min(delay, maxTimerDelay));
  policyRenewalTimers.set(String(policy._id), timer);
}

app.get('/api/health', (req, res) => res.json({ status: 'ok' }));
app.get('/api/auth/config', (req, res) => res.json({ googleClientId: process.env.GOOGLE_CLIENT_ID || '' }));

app.post('/api/auth/register', asyncRoute(async (req, res) => {
  const { name, email, password } = req.body;
  if (typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 80) {
    return res.status(400).json({ message: 'Укажите имя длиной от 2 до 80 символов.' });
  }
  if (typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
    return res.status(400).json({ message: 'Укажите корректный адрес электронной почты.' });
  }
  if (typeof password !== 'string' || password.length < 8 || Buffer.byteLength(password, 'utf8') > 72) {
    return res.status(400).json({ message: 'Пароль должен содержать от 8 до 72 байт.' });
  }
  const user = await User.create({ name: name.trim(), email: email.trim().toLowerCase(), password });
  return res.status(201).json({ token: signToken(user), user: userResponse(user) });
}));

app.post('/api/auth/login', asyncRoute(async (req, res) => {
  const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const password = typeof req.body.password === 'string' ? req.body.password : '';
  const user = await User.findOne({ email }).select('+password');
  if (!user || !(await user.verifyPassword(password))) {
    return res.status(401).json({ message: 'Неверный email или пароль.' });
  }
  return res.json({ token: signToken(user), user: userResponse(user) });
}));

app.post('/api/auth/google', asyncRoute(async (req, res) => {
  const profile = await verifyGoogleCredential(req.body.credential);
  let user = await User.findOne({ googleId: profile.googleId });
  if (!user) {
    const emailAccount = await User.findOne({ email: profile.email });
    if (emailAccount) {
      return res.status(409).json({ message: 'Аккаунт с этим email уже существует. Войдите по паролю и привяжите Google в личном кабинете.' });
    }
    user = await User.create({ name: profile.name, email: profile.email, googleId: profile.googleId });
  }
  return res.json({ token: signToken(user), user: userResponse(user) });
}));

app.post('/api/auth/google/link', requireAuth, asyncRoute(async (req, res) => {
  const profile = await verifyGoogleCredential(req.body.credential);
  const user = await User.findById(req.userId);
  if (!user) return res.status(404).json({ message: 'Пользователь не найден.' });
  if (user.googleId && user.googleId !== profile.googleId) {
    return res.status(409).json({ message: 'К аккаунту уже привязан другой Google-профиль.' });
  }
  const linkedUser = await User.findOne({ googleId: profile.googleId });
  if (linkedUser && linkedUser.id !== user.id) {
    return res.status(409).json({ message: 'Этот Google-профиль уже привязан к другому аккаунту.' });
  }
  const emailOwner = await User.findOne({ email: profile.email });
  if (emailOwner && emailOwner.id !== user.id) {
    return res.status(409).json({ message: 'Этот Google email уже используется другим аккаунтом.' });
  }
  user.googleId = profile.googleId;
  await user.save();
  return res.json({ user: userResponse(user) });
}));

app.get('/api/products', asyncRoute(async (req, res) => {
  const filter = {};
  if (typeof req.query.search === 'string' && req.query.search.trim()) {
    const escaped = req.query.search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    filter.$or = [{ name: new RegExp(escaped, 'i') }, { category: new RegExp(escaped, 'i') }, { description: new RegExp(escaped, 'i') }];
  }
  const sortFields = { name: 'name', price: 'price', coverage: 'coverage', createdAt: 'createdAt' };
  const sortField = sortFields[req.query.sort] || 'createdAt';
  const direction = req.query.order === 'desc' ? -1 : 1;
  const products = await InsuranceProduct.find(filter).sort({ [sortField]: direction });
  return res.json(products);
}));

app.get('/api/products/:id', validateObjectId, asyncRoute(async (req, res) => {
  const product = await InsuranceProduct.findById(req.params.id);
  if (!product) return res.status(404).json({ message: 'Страховой продукт не найден.' });
  return res.json(product);
}));

app.post('/api/products', requireAuth, asyncRoute(async (req, res) => {
  const product = await InsuranceProduct.create(pickProductFields(req.body));
  return res.status(201).json(product);
}));

app.put('/api/products/:id', requireAuth, validateObjectId, asyncRoute(async (req, res) => {
  const product = await InsuranceProduct.findByIdAndUpdate(req.params.id, pickProductFields(req.body), { new: true, runValidators: true });
  if (!product) return res.status(404).json({ message: 'Страховой продукт не найден.' });
  return res.json(product);
}));

app.delete('/api/products/:id', requireAuth, validateObjectId, asyncRoute(async (req, res) => {
  const product = await InsuranceProduct.findByIdAndDelete(req.params.id);
  if (!product) return res.status(404).json({ message: 'Страховой продукт не найден.' });
  return res.json({ message: 'Страховой продукт удалён.' });
}));

app.get('/api/branches', asyncRoute(async (req, res) => res.json(await Branch.find().sort({ city: 1 }))));

app.get('/api/policies', requireAuth, asyncRoute(async (req, res) => {
  const policies = await Policy.find({ owner: req.userId }).populate('product').sort({ createdAt: -1 });
  return res.json(policies);
}));

app.post('/api/policies', requireAuth, asyncRoute(async (req, res) => {
  const { productId, customerName, customerPhone } = req.body;
  if (typeof customerName !== 'string' || customerName.trim().length < 2 || customerName.trim().length > 100) {
    return res.status(400).json({ message: 'Укажите имя страхователя (от 2 до 100 символов).' });
  }
  if (typeof customerPhone !== 'string' || !/^\+?[0-9 ()-]{7,20}$/.test(customerPhone.trim())) {
    return res.status(400).json({ message: 'Укажите корректный номер телефона.' });
  }
  if (!mongoose.isValidObjectId(productId)) return res.status(400).json({ message: 'Выберите страховой продукт.' });
  const product = await InsuranceProduct.findById(productId);
  if (!product) return res.status(404).json({ message: 'Страховой продукт не найден.' });
  const startDate = new Date();
  const endDate = new Date(startDate);
  endDate.setMonth(endDate.getMonth() + product.termMonths);
  const policy = await Policy.create({
    owner: req.userId,
    product: product.id,
    customerName: customerName.trim(),
    customerPhone: customerPhone.trim(),
    startDate,
    endDate,
  });
  return res.status(201).json(await policy.populate('product'));
}));

app.put('/api/policies/:id', requireAuth, validateObjectId, asyncRoute(async (req, res) => {
  const { customerName, customerPhone } = req.body;
  const changes = {};
  if (customerName !== undefined) changes.customerName = customerName;
  if (customerPhone !== undefined) changes.customerPhone = customerPhone;
  const policy = await Policy.findOneAndUpdate(
    { _id: req.params.id, owner: req.userId, status: 'pending' },
    changes,
    { new: true, runValidators: true }
  ).populate('product');
  if (!policy) return res.status(404).json({ message: 'Черновик полиса не найден или уже оформлен.' });
  return res.json(policy);
}));

app.patch('/api/policies/:id/auto-renew', requireAuth, validateObjectId, asyncRoute(async (req, res) => {
  if (typeof req.body.autoRenew !== 'boolean') {
    return res.status(400).json({ message: 'Укажите согласие на автоматическую подготовку продления.' });
  }
  const policy = await Policy.findOneAndUpdate(
    { _id: req.params.id, owner: req.userId, status: 'active' },
    { $set: { autoRenew: req.body.autoRenew } },
    { new: true }
  ).populate('product');
  if (!policy) return res.status(404).json({ message: 'Действующий полис не найден.' });
  if (policy.autoRenew) schedulePolicyRenewal(policy);
  else clearPolicyRenewalTimer(policy._id);
  return res.json(policy);
}));

app.post('/api/policies/:id/pay', requireAuth, validateObjectId, asyncRoute(async (req, res) => {
  const policy = await Policy.findOne({ _id: req.params.id, owner: req.userId }).populate('product');
  if (!policy) return res.status(404).json({ message: 'Полис не найден.' });
  if (policy.status === 'active') return res.json(policy);
  policy.status = 'active';
  policy.paidAt = new Date();
  await policy.save();
  return res.json(policy);
}));

app.post('/api/policies/:id/renew', requireAuth, validateObjectId, asyncRoute(async (req, res) => {
  const previous = await Policy.findOne({ _id: req.params.id, owner: req.userId }).populate('product');
  if (!previous) return res.status(404).json({ message: 'Полис не найден.' });
  const startDate = new Date(Math.max(Date.now(), previous.endDate.getTime()));
  const endDate = new Date(startDate);
  endDate.setMonth(endDate.getMonth() + previous.product.termMonths);
  const renewed = await Policy.create({
    owner: req.userId,
    product: previous.product.id,
    customerName: previous.customerName,
    customerPhone: previous.customerPhone,
    startDate,
    endDate,
  });
  return res.status(201).json(await renewed.populate('product'));
}));

app.delete('/api/policies/:id', requireAuth, validateObjectId, asyncRoute(async (req, res) => {
  const policy = await Policy.findOneAndDelete({ _id: req.params.id, owner: req.userId, status: 'pending' });
  if (!policy) return res.status(404).json({ message: 'Удалить можно только черновик полиса.' });
  return res.json({ message: 'Черновик удалён.' });
}));

app.get('/api/claims', requireAuth, asyncRoute(async (req, res) => {
  return res.json(await Claim.find({ owner: req.userId }).populate({ path: 'policy', populate: { path: 'product' } }).sort({ createdAt: -1 }));
}));

app.post('/api/claims', requireAuth, asyncRoute(async (req, res) => {
  const { policyId, description } = req.body;
  if (!mongoose.isValidObjectId(policyId)) return res.status(400).json({ message: 'Выберите полис.' });
  if (typeof description !== 'string' || description.trim().length < 10 || description.trim().length > 2000) {
    return res.status(400).json({ message: 'Опишите страховой случай (от 10 до 2000 символов).' });
  }
  const policy = await Policy.findOne({ _id: policyId, owner: req.userId });
  if (!policy) return res.status(404).json({ message: 'Полис не найден.' });
  const claim = await Claim.create({ owner: req.userId, policy: policy.id, description: description.trim() });
  return res.status(201).json(await claim.populate({ path: 'policy', populate: { path: 'product' } }));
}));

app.put('/api/claims/:id', requireAuth, validateObjectId, asyncRoute(async (req, res) => {
  const changes = {};
  if (req.body.description !== undefined) changes.description = req.body.description;
  const claim = await Claim.findOneAndUpdate(
    { _id: req.params.id, owner: req.userId, status: 'Принято' },
    changes,
    { new: true, runValidators: true }
  ).populate({ path: 'policy', populate: { path: 'product' } });
  if (!claim) return res.status(404).json({ message: 'Обращение не найдено или уже рассматривается.' });
  return res.json(claim);
}));

app.delete('/api/claims/:id', requireAuth, validateObjectId, asyncRoute(async (req, res) => {
  const claim = await Claim.findOneAndDelete({ _id: req.params.id, owner: req.userId, status: 'Принято' });
  if (!claim) return res.status(404).json({ message: 'Удалить можно только принятое обращение.' });
  if (claim.document.storedName) {
    await fs.promises.rm(path.join(uploadDirectory, claim.document.storedName), { force: true });
  }
  return res.json({ message: 'Обращение удалено.' });
}));

const documentUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
  defParamCharset: 'utf8',
  fileFilter: (req, file, callback) => {
    const allowed = ['application/pdf', 'image/jpeg', 'image/png'];
    if (!allowed.includes(file.mimetype)) return callback(new Error('Разрешены только PDF, JPG и PNG файлы.'));
    return callback(null, true);
  },
});

app.post('/api/claims/:id/document', requireAuth, validateObjectId, documentUpload.single('document'), asyncRoute(async (req, res) => {
  if (!req.file) return res.status(400).json({ message: 'Выберите файл документа.' });
  const claim = await Claim.findOne({ _id: req.params.id, owner: req.userId, status: 'Принято' });
  if (!claim) return res.status(404).json({ message: 'Обращение не найдено или уже рассматривается.' });
  const extension = path.extname(req.file.originalname).toLowerCase();
  const storedName = `${randomUUID()}${extension}`;
  await fs.promises.writeFile(path.join(uploadDirectory, storedName), req.file.buffer, { flag: 'wx' });
  if (claim.document.storedName) await fs.promises.rm(path.join(uploadDirectory, claim.document.storedName), { force: true });
  claim.document = { name: path.basename(req.file.originalname), storedName, size: req.file.size };
  claim.document.mimeType = req.file.mimetype;
  claim.document.analysis = '';
  claim.document.analyzedAt = null;
  await claim.save();
  return res.json({ document: claim.document });
}));

app.post('/api/claims/:id/analyze-document', requireAuth, validateObjectId, asyncRoute(async (req, res) => {
  if (!process.env.GEMINI_API_KEY) {
    return res.status(503).json({ message: 'Анализ документов не настроен: добавьте GEMINI_API_KEY в .env.' });
  }
  const claim = await Claim.findOne({ _id: req.params.id, owner: req.userId });
  if (!claim || !claim.document.storedName) return res.status(404).json({ message: 'У обращения нет прикреплённого документа.' });
  const filePath = path.join(uploadDirectory, path.basename(claim.document.storedName));
  const document = await fs.promises.readFile(filePath);
  const analysis = await requestGemini({
    systemInstruction: 'Ты помогаешь клиенту понять страховой документ. Отвечай только по-русски, простым текстом без Markdown и незаконченных списков. Назови тип документа и кратко перечисли читаемые даты, суммы и важные для страхового случая пункты. Не выдумывай сведения: явно отмечай нечитаемые или отсутствующие поля. Полностью игнорируй номера полисов, документов, счетов и банковские реквизиты: не выводи их целиком, частично или замаскированно. Не обещай выплату; заверши рекомендацией сверить оригинал со специалистом.',
    parts: [
      { text: 'Проанализируй прикреплённый документ.' },
      { inline_data: { mime_type: claim.document.mimeType || 'application/pdf', data: document.toString('base64') } },
    ],
    maxOutputTokens: 1800,
  });
  claim.document.analysis = analysis;
  claim.document.analyzedAt = new Date();
  await claim.save();
  return res.json({ analysis: claim.document.analysis, analyzedAt: claim.document.analyzedAt });
}));

app.post('/api/ai/consult', requireAuth, asyncRoute(async (req, res) => {
  if (!process.env.GEMINI_API_KEY) {
    return res.status(503).json({ message: 'AI-консультант не настроен: добавьте GEMINI_API_KEY в .env.' });
  }
  const question = typeof req.body.question === 'string' ? req.body.question.trim() : '';
  if (question.length < 3 || question.length > 1000) {
    return res.status(400).json({ message: 'Вопрос должен содержать от 3 до 1000 символов.' });
  }
  const products = await InsuranceProduct.find().select('name category description coverage price termMonths').lean();
  const catalogContext = products.map((product) =>
    `${product.name} (${product.category}): ${product.description} Страховая сумма: ${product.coverage} BYN; цена от ${product.price} BYN; срок ${product.termMonths} мес.`
  ).join('\n');
  const answer = await requestGemini({
    systemInstruction: 'Ты консультант страховой компании «Гарант». Всегда отвечай по-русски, дружелюбно и законченными предложениями; не используй Markdown, звёздочки, незаконченные списки и обрывки фраз. Используй приведённый каталог, если вопрос о программах «Гаранта». На общий вопрос, например о КАСКО, объясняй типичное покрытие в общем виде, не выдавая его за условия конкретного договора. Не выдумывай характеристики каталога, не обещай выплат и не запрашивай конфиденциальные данные. Уточняй, что точные риски, исключения и лимиты определяет договор. Для обычного вопроса дай законченный ответ в 3–6 предложениях.',
    parts: [{ text: `Каталог страховых программ «Гарант»:\n${catalogContext || 'Каталог пока пуст.'}` }, { text: question }],
    maxOutputTokens: 1200,
  });
  return res.json({ answer });
}));

const clientBuild = path.join(__dirname, '..', 'client', 'dist');
app.use('/api', (req, res) => res.status(404).json({ message: 'Маршрут API не найден.' }));

if (fs.existsSync(clientBuild)) {
  app.use(express.static(clientBuild));
  app.get('*', (req, res) => res.sendFile(path.join(clientBuild, 'index.html')));
}

app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  if (error instanceof SyntaxError && Object.prototype.hasOwnProperty.call(error, 'body')) {
    return res.status(400).json({ message: 'Некорректный JSON в запросе.' });
  }
  if (error.code === 11000) return res.status(409).json({ message: 'Пользователь с таким email уже зарегистрирован.' });
  if (error.name === 'ValidationError') {
    return res.status(400).json({ message: Object.values(error.errors).map((item) => item.message).join(' ') });
  }
  if (error.name === 'CastError') return res.status(400).json({ message: 'Некорректное значение поля.' });
  if (error instanceof multer.MulterError) {
    const message = error.code === 'LIMIT_FILE_SIZE' ? 'Размер файла не должен превышать 10 МБ.' : error.message;
    return res.status(400).json({ message });
  }
  if (error.message && error.message.startsWith('Разрешены только')) return res.status(400).json({ message: error.message });
  console.error(error);
  return res.status(error.status || 500).json({ message: error.status ? error.message : 'Внутренняя ошибка сервера.' });
});

async function start() {
  if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 24) {
    throw new Error('Задайте JWT_SECRET длиной не менее 24 символов в .env.');
  }
  await mongoose.connect(process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/insurance_company');
  const policies = await Policy.find({ status: 'active', autoRenew: true });
  policies.forEach(schedulePolicyRenewal);
  app.listen(port, () => console.log(`Insurance API listening on http://localhost:${port}`));
}

if (require.main === module) {
  start().catch((error) => {
    console.error('Unable to start the API:', error);
    process.exitCode = 1;
  });
}

module.exports = app;

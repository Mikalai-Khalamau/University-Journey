import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Link, Route, Routes, useNavigate, useParams } from 'react-router-dom';
import { api, formatDate, jsonRequest } from './api';
import {
  AIConsultant,
  ClaimProcessor,
  DateTimeNote,
  DocumentUploader,
  InsuranceApplication,
  PolicyManager,
  ProductCard,
  ProductManager,
  RiskCalculator,
} from './components';

const AuthContext = createContext(null);
let googleIdentityScriptPromise;

function readStoredUser() {
  try {
    return JSON.parse(localStorage.getItem('insurance-user') || 'null');
  } catch {
    localStorage.removeItem('insurance-user');
    return null;
  }
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(readStoredUser);

  async function authenticate(endpoint, values) {
    const result = await api(`/auth/${endpoint}`, jsonRequest('POST', values));
    localStorage.setItem('insurance-token', result.token);
    localStorage.setItem('insurance-user', JSON.stringify(result.user));
    setUser(result.user);
  }

  function logout() {
    localStorage.removeItem('insurance-token');
    localStorage.removeItem('insurance-user');
    setUser(null);
  }

  async function linkGoogle(credential) {
    const result = await api('/auth/google/link', jsonRequest('POST', { credential }));
    localStorage.setItem('insurance-user', JSON.stringify(result.user));
    setUser(result.user);
  }

  const value = useMemo(() => ({
    user,
    login: (values) => authenticate('login', values),
    register: (values) => authenticate('register', values),
    loginWithGoogle: (credential) => authenticate('google', { credential }),
    linkGoogle,
    logout,
  }), [user]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

const useAuth = () => useContext(AuthContext);

function useGoogleClientId() {
  const [googleClientId, setGoogleClientId] = useState('');
  const [googleConfigLoading, setGoogleConfigLoading] = useState(true);
  const [googleConfigError, setGoogleConfigError] = useState('');

  useEffect(() => {
    let active = true;
    api('/auth/config')
      .then((config) => {
        if (active) setGoogleClientId(config.googleClientId || '');
      })
      .catch((requestError) => {
        if (active) setGoogleConfigError(requestError.message);
      })
      .finally(() => {
        if (active) setGoogleConfigLoading(false);
      });
    return () => { active = false; };
  }, []);

  return { googleClientId, googleConfigLoading, googleConfigError };
}

function loadGoogleIdentityScript() {
  if (window.google?.accounts?.id) return Promise.resolve();
  if (!googleIdentityScriptPromise) {
    googleIdentityScriptPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://accounts.google.com/gsi/client';
      script.async = true;
      script.defer = true;
      script.onload = resolve;
      script.onerror = () => {
        googleIdentityScriptPromise = null;
        reject(new Error('Не удалось загрузить форму входа Google.'));
      };
      document.head.appendChild(script);
    });
  }
  return googleIdentityScriptPromise;
}

function GoogleCredentialButton({ clientId, onCredential, onLoadError }) {
  const buttonContainer = useRef(null);
  const credentialHandler = useRef(onCredential);
  const loadErrorHandler = useRef(onLoadError);

  useEffect(() => { credentialHandler.current = onCredential; }, [onCredential]);
  useEffect(() => { loadErrorHandler.current = onLoadError; }, [onLoadError]);

  useEffect(() => {
    let active = true;
    loadGoogleIdentityScript()
      .then(() => {
        if (!active || !buttonContainer.current || !window.google?.accounts?.id) return;
        window.google.accounts.id.initialize({
          client_id: clientId,
          callback: (response) => credentialHandler.current(response),
        });
        buttonContainer.current.replaceChildren();
        window.google.accounts.id.renderButton(buttonContainer.current, {
          theme: 'outline',
          size: 'large',
          text: 'continue_with',
          shape: 'rectangular',
          width: 300,
        });
      })
      .catch((loadError) => {
        if (active && loadErrorHandler.current) loadErrorHandler.current(loadError.message);
      });
    return () => {
      active = false;
      if (buttonContainer.current) buttonContainer.current.replaceChildren();
    };
  }, [clientId]);

  return <div className="google-signin"><div ref={buttonContainer} /></div>;
}

function useNotice() {
  const [notice, setNotice] = useState(() => {
    const expiresAt = Number(localStorage.getItem('insurance-notice-expires') || 0);
    const message = localStorage.getItem('insurance-notice') || '';
    if (expiresAt > Date.now() && message) return message;
    localStorage.removeItem('insurance-notice');
    localStorage.removeItem('insurance-notice-expires');
    return '';
  });

  useEffect(() => {
    if (!notice) return undefined;
    const expiresAt = Number(localStorage.getItem('insurance-notice-expires') || Date.now() + 5000);
    const timer = window.setTimeout(() => {
      setNotice('');
      localStorage.removeItem('insurance-notice');
      localStorage.removeItem('insurance-notice-expires');
    }, Math.max(0, expiresAt - Date.now()));
    return () => window.clearTimeout(timer);
  }, [notice]);

  function showNotice(message) {
    const expiresAt = Date.now() + 5000;
    localStorage.setItem('insurance-notice', message);
    localStorage.setItem('insurance-notice-expires', String(expiresAt));
    setNotice(message);
  }
  function dismissNotice() {
    setNotice('');
    localStorage.removeItem('insurance-notice');
    localStorage.removeItem('insurance-notice-expires');
  }
  return [notice, showNotice, dismissNotice];
}

function Header() {
  const { user, logout } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const closeMenu = () => setMenuOpen(false);

  return (
    <header className="site-header">
      <div className="header-inner">
        <Link className="brand" to="/" onClick={closeMenu}><span className="brand-mark">Г</span><span>ГАРАНТ<small>СТРАХОВАЯ КОМПАНИЯ</small></span></Link>
        <button className="mobile-menu" onClick={() => setMenuOpen((open) => !open)} aria-label="Открыть меню" aria-expanded={menuOpen}>{menuOpen ? '×' : '☰'}</button>
        <nav className={menuOpen ? 'main-nav nav-open' : 'main-nav'} aria-label="Основная навигация">
          <Link to="/catalog" onClick={closeMenu}>Страхование</Link>
          <Link to="/branches" onClick={closeMenu}>Филиалы</Link>
          <Link to="/contacts" onClick={closeMenu}>Контакты</Link>
          <Link to="/faq" onClick={closeMenu}>Вопросы</Link>
          {user ? <><Link className="nav-account" to="/account" onClick={closeMenu}>Кабинет</Link><button className="nav-logout" onClick={() => { logout(); closeMenu(); }}>Выйти</button></> : <Link className="button header-button" to="/account" onClick={closeMenu}>Войти</Link>}
        </nav>
      </div>
    </header>
  );
}

function Footer() {
  return (
    <footer className="site-footer">
      <div className="footer-main">
        <div><Link className="brand footer-brand" to="/"><span className="brand-mark">Г</span><span>ГАРАНТ<small>СТРАХОВАЯ КОМПАНИЯ</small></span></Link><p>Защищаем то, что действительно важно.</p></div>
        <div><span className="footer-label">РАЗДЕЛЫ</span><Link to="/catalog">Программы страхования</Link><Link to="/branches">Наши филиалы</Link><Link to="/faq">Частые вопросы</Link></div>
        <div><span className="footer-label">СВЯЖИТЕСЬ С НАМИ</span><a href="tel:+375173001010">+375 17 300-10-10</a><a href="mailto:hello@garant.example">hello@garant.example</a><span>Минск, пр-т Независимости, 18</span></div>
      </div>
      <div className="footer-bottom"><span>© {new Date().getFullYear()} «Гарант». Учебный проект.</span><span>Данные полисов отображаются по времени устройства и UTC.</span></div>
    </footer>
  );
}

function PageIntro({ eyebrow, title, description }) {
  return <div className="page-intro"><span className="eyebrow">{eyebrow}</span><h1>{title}</h1>{description && <p>{description}</p>}</div>;
}

function HomePage({ onApply }) {
  const [products, setProducts] = useState([]);
  const [error, setError] = useState('');
  useEffect(() => {
    api('/products?sort=createdAt&order=asc').then((items) => setProducts(items.slice(0, 3))).catch((requestError) => setError(requestError.message));
  }, []);

  return (
    <>
      <section className="hero">
        <div className="hero-copy"><span className="eyebrow hero-eyebrow">ВАША УВЕРЕННОСТЬ — НАША РАБОТА</span><h1>Спокойствие<br />в важных вещах</h1><p>Страховая защита для дома, здоровья, автомобиля и путешествий. Понятные условия, поддержка рядом.</p><div className="hero-actions"><Link className="button" to="/catalog">Выбрать страховку <span>→</span></Link><Link className="hero-secondary" to="/branches">Найти филиал</Link></div><div className="hero-proof"><span><strong>20+</strong> лет заботы</span><span><strong>6</strong> филиалов рядом</span><span><strong>24/7</strong> поддержка</span></div></div>
        <div className="hero-visual"><div className="hero-arch"><div className="hero-sun"></div><div className="hero-building"><span></span><span></span><span></span><span></span></div></div><div className="hero-note"><span className="hero-note-icon">✓</span><span><strong>Вы под защитой</strong><small>Пока мы рядом</small></span></div><div className="hero-caption">СТРАХОВАНИЕ С ЧЕЛОВЕЧЕСКИМ ОТНОШЕНИЕМ</div></div>
      </section>
      <section className="trust-strip"><span>НАДЁЖНАЯ ЗАЩИТА</span><span>ПОНЯТНЫЕ УСЛОВИЯ</span><span>ЛИЧНАЯ ПОДДЕРЖКА</span><span>РЕШЕНИЯ РЯДОМ</span></section>
      <section className="section-wrap">
        <div className="section-heading"><div><span className="eyebrow">НАШИ РЕШЕНИЯ</span><h2>Важное — под защитой</h2></div><Link className="section-link" to="/catalog">Все программы <span>→</span></Link></div>
        {error ? <div className="empty-state form-error">{error}</div> : <div className="product-grid">{products.map((product) => <ProductCard key={product._id} product={product} onApply={onApply} />)}</div>}
      </section>
      <section className="home-about"><div className="about-emblem">Г</div><div><span className="eyebrow">ПОЧЕМУ «ГАРАНТ»</span><h2>Заботимся о людях,<br />а не только о полисах</h2><p>Помогаем выбрать нужную защиту, остаёмся на связи и сопровождаем клиента в сложный момент. Наши специалисты работают в филиалах по всей стране.</p><Link className="button button-outline" to="/branches">Мы рядом <span>→</span></Link></div></section>
      <section className="section-wrap"><div className="section-heading"><div><span className="eyebrow">ЕСТЬ ВОПРОСЫ?</span><h2>Подскажем, с чего начать</h2></div></div><div className="cta-panel"><div><h3>Подберём программу вместе</h3><p>Посмотрите каталог или загляните в ближайший филиал.</p></div><Link className="button button-light" to="/catalog">Подобрать страховку <span>→</span></Link></div></section>
    </>
  );
}

function CatalogPage({ onApply }) {
  const [products, setProducts] = useState([]);
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState('createdAt');
  const [order, setOrder] = useState('asc');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    const query = new URLSearchParams({ search, sort, order });
    api(`/products?${query}`).then((items) => { if (active) { setProducts(items); setError(''); } })
      .catch((requestError) => { if (active) setError(requestError.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [search, sort, order]);

  return (
    <main className="page-shell">
      <PageIntro eyebrow="КАТАЛОГ ПРОГРАММ" title="Страхование для вашей жизни" description="Выберите подходящую защиту. Сравните условия и оформите полис онлайн." />
      <div className="catalog-tools"><label className="search-field"><span aria-hidden="true">⌕</span><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Найти программу" aria-label="Поиск программ" /></label><label className="sort-field">Сортировать<select value={`${sort}:${order}`} onChange={(event) => { const [nextSort, nextOrder] = event.target.value.split(':'); setSort(nextSort); setOrder(nextOrder); }}><option value="createdAt:asc">По умолчанию</option><option value="price:asc">Сначала дешевле</option><option value="price:desc">Сначала дороже</option><option value="coverage:desc">Максимальная защита</option><option value="name:asc">По названию</option></select></label></div>
      {loading ? <div className="empty-state">Загружаем программы…</div> : error ? <div className="empty-state form-error">{error}</div> : products.length ? <div className="product-grid">{products.map((product) => <ProductCard key={product._id} product={product} onApply={onApply} />)}</div> : <div className="empty-state">Ничего не найдено. Попробуйте изменить поисковый запрос.</div>}
      <div className="catalog-footnote">Цены указаны в BYN и приведены для ознакомления. Итоговый расчёт зависит от выбранных условий.</div>
    </main>
  );
}

function ProductDetailsPage({ onApply }) {
  const { id } = useParams();
  const [product, setProduct] = useState(null);
  const [error, setError] = useState('');
  const [calculation, setCalculation] = useState(null);

  useEffect(() => {
    setProduct(null);
    api(`/products/${id}`).then(setProduct).catch((requestError) => setError(requestError.message));
  }, [id]);

  if (error) return <main className="page-shell"><div className="empty-state form-error">{error}<p><Link to="/catalog">Вернуться в каталог</Link></p></div></main>;
  if (!product) return <main className="page-shell"><div className="empty-state">Загружаем программу…</div></main>;
  return (
    <main className="page-shell detail-page">
      <Link className="back-link" to="/catalog">← Все программы</Link>
      <div className="detail-layout"><div><span className="category-pill">{product.category}</span><h1>{product.name}</h1><p className="detail-description">{product.description}</p><div className="detail-stats"><div><span>Страховая защита</span><strong>{Number(product.coverage).toLocaleString('ru-RU')} BYN</strong></div><div><span>Срок договора</span><strong>{product.termMonths} мес.</strong></div><div><span>Стоимость от</span><strong>{Number(product.price).toLocaleString('ru-RU')} BYN</strong></div></div><ul className="check-list"><li>Понятные условия страхования</li><li>Поддержка специалистов «Гарант»</li><li>Обращение в одном из наших филиалов</li></ul><button className="button" onClick={() => onApply(product)}>Оформить полис <span>→</span></button></div><div className="detail-aside"><RiskCalculator price={product.price} coverage={product.coverage} onRiskCalculate={setCalculation} />{calculation && <p className="calculation-result">Расчёт: {calculation.premium.toLocaleString('ru-RU')} BYN за {calculation.termMonths} мес. Это предварительная оценка.</p>}</div></div>
    </main>
  );
}

function BranchesPage() {
  const [branches, setBranches] = useState([]);
  const [error, setError] = useState('');
  useEffect(() => { api('/branches').then(setBranches).catch((requestError) => setError(requestError.message)); }, []);

  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return <main className="page-shell"><PageIntro eyebrow="МЫ РЯДОМ" title="Филиалы по всей стране" description="Приходите за консультацией в удобный для вас офис." />{error ? <div className="empty-state form-error">{error}</div> : <div className="branch-grid">{branches.map((branch, index) => <article className="branch-card" key={branch._id}><span className="branch-number">{String(index + 1).padStart(2, '0')}</span><span className="eyebrow">{branch.city}</span><h2>{branch.name}</h2><p>{branch.address}</p><a href={`tel:${branch.phone.replace(/[^\d+]/g, '')}`}>{branch.phone}</a><span className="branch-hours">{branch.hours}</span><div className="branch-dates"><span>Добавлен: {formatDate(branch.createdAt, zone)} · {formatDate(branch.createdAt, 'UTC')} UTC</span><span>Изменён: {formatDate(branch.updatedAt, zone)} · {formatDate(branch.updatedAt, 'UTC')} UTC</span></div><a className="text-button" href={`https://maps.google.com/?q=${encodeURIComponent(`${branch.city} ${branch.address}`)}`} target="_blank" rel="noreferrer">Показать на карте →</a></article>)}</div>}</main>;
}

function ContactsPage() {
  return <main className="page-shell"><PageIntro eyebrow="НА СВЯЗИ" title="Мы готовы помочь" description="Выберите удобный способ связаться с нашей командой." /><div className="contact-grid"><article className="contact-card"><span className="contact-icon">☎</span><span className="eyebrow">ПОЗВОНИТЕ НАМ</span><h2><a href="tel:+375173001010">+375 17 300-10-10</a></h2><p>Ежедневно, с 08:00 до 20:00</p></article><article className="contact-card"><span className="contact-icon">✉</span><span className="eyebrow">НАПИШИТЕ НАМ</span><h2><a href="mailto:hello@garant.example">hello@garant.example</a></h2><p>Ответим в течение рабочего дня</p></article><article className="contact-card"><span className="contact-icon">⌖</span><span className="eyebrow">ЦЕНТРАЛЬНЫЙ ОФИС</span><h2>Минск</h2><p>пр-т Независимости, 18</p><Link className="text-button" to="/branches">Все филиалы →</Link></article></div><section className="contact-note"><span className="eyebrow">ПОМОЩЬ С ПОЛИСОМ</span><h2>Страховой случай?</h2><p>Войдите в личный кабинет, чтобы создать обращение и приложить документы.</p><Link className="button" to="/account">Личный кабинет</Link></section></main>;
}

const faqItems = [
  ['Как оформить полис?', 'Выберите программу в каталоге, нажмите «Оформить полис» и заполните данные страхователя. Черновик появится в личном кабинете.'],
  ['Как оплатить полис?', 'Войдите в кабинет и нажмите «Оплатить» у нужного черновика. В учебной версии это демонстрационная операция без списания средств.'],
  ['Как сообщить о страховом случае?', 'Создайте обращение в кабинете, выберите полис и опишите ситуацию. К обращению можно прикрепить PDF, JPG или PNG до 10 МБ.'],
  ['Где посмотреть срок действия?', 'В кабинете у каждого полиса указана дата окончания. Даты показаны в локальном часовом поясе устройства и дополнительно в UTC.'],
  ['Как получить помощь по выбору?', 'Посетите страницу программы и воспользуйтесь калькулятором, либо задайте вопрос AI-консультанту после входа в аккаунт. Для анализа прикреплённого скана нажмите соответствующую кнопку у обращения; перед передачей файла Google Gemini запросит подтверждение.'],
  ['Что делает автопродление?', 'Если включить его у действующего полиса, в дату окончания срока система автоматически создаст черновик продления. Списание денег не производится: черновик нужно оплатить вручную.'],
];

function FAQPage() {
  const [openQuestion, setOpenQuestion] = useState(0);
  return <main className="page-shell faq-page"><PageIntro eyebrow="ПОМОЩЬ И ОТВЕТЫ" title="Частые вопросы" description="Коротко рассказываем, как пользоваться сервисом «Гарант»." /><div className="faq-list">{faqItems.map(([question, answer], index) => <article className={`faq-item ${openQuestion === index ? 'faq-open' : ''}`} key={question}><button onClick={() => setOpenQuestion(openQuestion === index ? -1 : index)} aria-expanded={openQuestion === index}><span>{question}</span><span className="faq-toggle">{openQuestion === index ? '−' : '+'}</span></button>{openQuestion === index && <p>{answer}</p>}</article>)}</div></main>;
}

function AuthForm() {
  const { login, register, loginWithGoogle } = useAuth();
  const navigate = useNavigate();
  const { googleClientId, googleConfigLoading, googleConfigError } = useGoogleClientId();
  const [mode, setMode] = useState('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [googleLoadError, setGoogleLoadError] = useState('');
  const [loading, setLoading] = useState(false);
  const isRegister = mode === 'register';

  async function handleSubmit(event) {
    event.preventDefault();
    setLoading(true);
    setError('');
    try {
      await (isRegister ? register({ name, email, password }) : login({ email, password }));
      navigate('/account', { replace: true });
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }

  async function handleGoogleCredential(response) {
    setLoading(true);
    setError('');
    try {
      await loginWithGoogle(response.credential);
      navigate('/account', { replace: true });
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="auth-card">
      <span className="eyebrow">{isRegister ? 'СОЗДАЙТЕ АККАУНТ' : 'С ВОЗВРАЩЕНИЕМ'}</span>
      <h2>{isRegister ? 'Регистрация' : 'Войдите в кабинет'}</h2>
      <p>Просматривайте полисы и обращайтесь за помощью онлайн.</p>
      <form className="stack-form" onSubmit={handleSubmit}>
        {isRegister && <label>Имя<input value={name} onChange={(event) => setName(event.target.value)} minLength="2" maxLength="80" autoComplete="name" required /></label>}
        <label>Email<input type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" required /></label>
        <label>Пароль<input type="password" value={password} onChange={(event) => setPassword(event.target.value)} minLength="8" maxLength="72" autoComplete={isRegister ? 'new-password' : 'current-password'} required /></label>
        {error && <p className="form-error">{error}</p>}
        <button className="button" disabled={loading}>{loading ? 'Подождите…' : isRegister ? 'Создать аккаунт' : 'Войти'}</button>
      </form>
      <div className="google-auth-divider"><span>или</span></div>
      {googleConfigLoading ? <p className="google-config-note">Проверяем настройки входа Google…</p>
        : googleClientId ? <GoogleCredentialButton clientId={googleClientId} onCredential={handleGoogleCredential} onLoadError={setGoogleLoadError} />
          : <p className="google-config-note">{googleConfigError || 'Вход через Google появится после настройки GOOGLE_CLIENT_ID.'}</p>}
      {googleLoadError && <p className="form-error">{googleLoadError}</p>}
      <button className="text-button auth-switch" onClick={() => { setMode(isRegister ? 'login' : 'register'); setError(''); }}>{isRegister ? 'Уже есть аккаунт? Войти' : 'Впервые у нас? Создать аккаунт'}</button>
    </section>
  );
}

function Dashboard({ showNotice }) {
  const { user, linkGoogle } = useAuth();
  const { googleClientId, googleConfigLoading } = useGoogleClientId();
  const [policies, setPolicies] = useState([]);
  const [claims, setClaims] = useState([]);
  const [products, setProducts] = useState([]);
  const [claimPolicyId, setClaimPolicyId] = useState('');
  const [claimDescription, setClaimDescription] = useState('');
  const [error, setError] = useState('');
  const [googleLinkError, setGoogleLinkError] = useState('');
  const [googleLinking, setGoogleLinking] = useState(false);

  async function refresh() {
    const [nextPolicies, nextClaims, nextProducts] = await Promise.all([
      api('/policies'),
      api('/claims'),
      api('/products'),
    ]);
    setPolicies(nextPolicies);
    setClaims(nextClaims);
    setProducts(nextProducts);
  }

  useEffect(() => {
    refresh().catch((requestError) => setError(requestError.message));
  }, []);

  function onPaymentTrack(policy) {
    showNotice(`Демонстрационная оплата по полису «${policy.product?.name || 'Страхование'}» отмечена как успешная.`);
  }

  async function onRenewal(policy) {
    const renewed = await api(`/policies/${policy._id}/renew`, { method: 'POST' });
    showNotice(`Создан черновик продления для «${renewed.product.name}».`);
  }

  async function onPolicyManage(action, policy, changes) {
    try {
      if (action === 'update') await api(`/policies/${policy}`, jsonRequest('PUT', changes));
      if (action === 'autoRenew') {
        await api(`/policies/${policy._id}/auto-renew`, jsonRequest('PATCH', changes));
        showNotice(changes.autoRenew ? 'Согласие сохранено: по окончании срока будет создан черновик продления.' : 'Автоматическая подготовка продления отключена.');
      }
      if (action === 'delete') await api(`/policies/${policy._id}`, { method: 'DELETE' });
      if (action === 'pay') {
        await api(`/policies/${policy._id}/pay`, { method: 'POST' });
        onPaymentTrack(policy);
      }
      if (action === 'renew') {
        await onRenewal(policy);
      }
      await refresh();
      return true;
    } catch (requestError) {
      setError(requestError.message);
      return false;
    }
  }

  async function handleClaimSubmit(event) {
    event.preventDefault();
    try {
      await api('/claims', jsonRequest('POST', { policyId: claimPolicyId, description: claimDescription }));
      setClaimDescription('');
      await refresh();
      showNotice('Обращение зарегистрировано.');
    } catch (requestError) {
      setError(requestError.message);
    }
  }

  async function handleGoogleLink(response) {
    setGoogleLinkError('');
    setGoogleLinking(true);
    try {
      await linkGoogle(response.credential);
      showNotice('Google привязан к вашему аккаунту.');
    } catch (requestError) {
      setGoogleLinkError(requestError.message);
    } finally {
      setGoogleLinking(false);
    }
  }

  function onFraudDetect(claim) {
    const suspicious = claim.description.length < 25 || /(срочно|немедленно|гарантирую)/i.test(claim.description);
    showNotice(suspicious ? 'Система отметила обращение для дополнительной проверки специалистом.' : 'Автоматическая проверка не выявила очевидных несоответствий.');
  }

  async function onClaimProcess(action, claim, changes) {
    try {
      if (action === 'update') {
        await api(`/claims/${claim._id}`, jsonRequest('PUT', changes));
        showNotice('Обращение обновлено.');
      }
      if (action === 'delete') {
        await api(`/claims/${claim._id}`, { method: 'DELETE' });
        showNotice('Обращение удалено.');
      }
      if (action === 'fraud') {
        onFraudDetect(claim);
      }
      if (action === 'analyze') {
        const result = await api(`/claims/${claim._id}/analyze-document`, { method: 'POST' });
        showNotice('Анализ документа Gemini завершён.');
        await refresh();
        return result;
      }
      await refresh();
      return true;
    } catch (requestError) {
      setError(requestError.message);
      return false;
    }
  }

  async function onProductManage(action, productId, values) {
    try {
      if (action === 'create') await api('/products', jsonRequest('POST', values));
      if (action === 'update') await api(`/products/${productId}`, jsonRequest('PUT', values));
      if (action === 'delete') await api(`/products/${productId}`, { method: 'DELETE' });
      await refresh();
      showNotice(action === 'delete' ? 'Программа удалена из каталога.' : 'Каталог обновлён.');
      return true;
    } catch (requestError) {
      setError(requestError.message);
      return false;
    }
  }

  function handleDocumentAnalyze(resultType, payload) {
    if (resultType === 'success') {
      showNotice(`Документ «${payload.name}» прикреплён.`);
      refresh().catch((requestError) => setError(requestError.message));
    } else {
      setError(payload);
    }
  }

  const activePolicies = policies.filter((policy) => policy.status === 'active');
  const editableProducts = products;
  const [productId, setProductId] = useState('');

  useEffect(() => {
    if (!productId && editableProducts.length) setProductId(editableProducts[0]._id);
  }, [editableProducts, productId]);

  const createClaimForm = activePolicies.length > 0 ? (
    <form className="claim-form" onSubmit={handleClaimSubmit}>
      <div className="section-heading compact-heading"><div><span className="eyebrow">НУЖНА ПОМОЩЬ?</span><h3>Сообщить о страховом случае</h3></div></div>
      <label>Полис<select value={claimPolicyId} onChange={(event) => setClaimPolicyId(event.target.value)} required><option value="">Выберите полис</option>{activePolicies.map((policy) => <option key={policy._id} value={policy._id}>{policy.product?.name} · {formatDate(policy.endDate, 'UTC')} UTC</option>)}</select></label>
      <label>Что произошло?<textarea value={claimDescription} onChange={(event) => setClaimDescription(event.target.value)} minLength="10" maxLength="2000" rows="4" placeholder="Опишите обстоятельства страхового случая…" required /></label>
      <button className="button" type="submit">Зарегистрировать обращение</button>
    </form>
  ) : <div className="empty-state">Для нового обращения нужен действующий полис.</div>;

  return (
    <main className="page-shell dashboard">
      <div className="dashboard-welcome"><div><span className="eyebrow">ЛИЧНЫЙ КАБИНЕТ</span><h1>Здравствуйте, {user.name}</h1><p>Здесь собраны ваши договоры и обращения.</p></div><div className="dashboard-badge"><span>{policies.length}</span> полисов</div></div>
      <section className="google-link-card">
        <div><span className="eyebrow">ВХОД В АККАУНТ</span><p>{user.googleLinked ? 'Google привязан к этому аккаунту.' : 'Привяжите Google, чтобы в следующий раз входить без пароля.'}</p></div>
        <div className="google-link-action">
          {user.googleLinked ? <span className="google-config-note">Google подключён</span>
            : googleConfigLoading ? <span className="google-config-note">Проверяем настройки…</span>
              : googleClientId ? <GoogleCredentialButton clientId={googleClientId} onCredential={handleGoogleLink} onLoadError={setGoogleLinkError} />
                : <span className="google-config-note">Для включения входа настройте GOOGLE_CLIENT_ID.</span>}
          {googleLinking && <span className="google-config-note">Привязываем аккаунт…</span>}
          {googleLinkError && <p className="form-error">{googleLinkError}</p>}
        </div>
      </section>
      <DateTimeNote />
      {error && <div className="notice notice-error"><span>{error}</span><button onClick={() => setError('')} aria-label="Закрыть">×</button></div>}
      <section className="dashboard-section"><div className="section-heading"><div><span className="eyebrow">ВАША ЗАЩИТА</span><h2>Страховые полисы</h2></div><Link className="section-link" to="/catalog">Выбрать программу →</Link></div><PolicyManager policies={policies} onPolicyManage={onPolicyManage} /><p className="demo-payment-note">Оплата в учебном проекте демонстрационная: деньги не списываются. Автопродление по согласию автоматически создаёт черновик; оплатить его нужно отдельно.</p></section>
      <section className="dashboard-section"><div className="section-heading"><div><span className="eyebrow">ОБРАТНАЯ СВЯЗЬ</span><h2>Страховые обращения</h2></div></div>{createClaimForm}<ClaimProcessor claims={claims} onClaimProcess={onClaimProcess} />{claims.filter((claim) => claim.status === 'Принято').map((claim) => <DocumentUploader key={claim._id} claimId={claim._id} token={localStorage.getItem('insurance-token')} onDocumentAnalyze={handleDocumentAnalyze} />)}</section>
      <section className="dashboard-section"><AIConsultant /></section>
      <section className="dashboard-section"><div className="section-heading"><div><span className="eyebrow">ПОМОЩНИК</span><h2>Калькулятор риска</h2></div></div><RiskCalculator price={editableProducts.find((product) => product._id === productId)?.price || 100} coverage={editableProducts.find((product) => product._id === productId)?.coverage || 10000} onRiskCalculate={(result) => showNotice(`Предварительный расчёт: ${result.premium.toLocaleString('ru-RU')} BYN.`)} /><label className="calculator-product">Программа для расчёта<select value={productId} onChange={(event) => setProductId(event.target.value)}>{editableProducts.map((product) => <option key={product._id} value={product._id}>{product.name}</option>)}</select></label></section>
      <section className="dashboard-section"><ProductManager products={products} onProductManage={onProductManage} /></section>
    </main>
  );
}

function AccountPage({ showNotice }) {
  const { user } = useAuth();
  if (!user) return <main className="page-shell auth-page"><PageIntro eyebrow="ЛИЧНЫЙ КАБИНЕТ" title="Всё о вашей защите" description="Войдите, чтобы управлять полисами, подать обращение или задать вопрос AI-консультанту." /><AuthForm /></main>;
  return <Dashboard showNotice={showNotice} />;
}

function NotFoundPage() {
  return <main className="page-shell not-found"><span className="eyebrow">404</span><h1>Такой страницы нет</h1><p>Проверьте адрес или вернитесь на главную.</p><Link className="button" to="/">На главную</Link></main>;
}

export default function App() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [applicationProduct, setApplicationProduct] = useState(null);
  const [notice, showNotice, dismissNotice] = useNotice();

  useEffect(() => {
    if (!user && applicationProduct) setApplicationProduct(null);
  }, [user, applicationProduct]);

  function handleApply(product) {
    if (!user) {
      showNotice('Чтобы оформить полис, войдите или создайте аккаунт.');
      navigate('/account');
      return;
    }
    setApplicationProduct(product);
  }

  async function handleCreatePolicy(values) {
    const policy = await api('/policies', jsonRequest('POST', values));
    showNotice('Черновик полиса создан. Завершите оформление в личном кабинете.');
    navigate('/account');
    return policy;
  }

  return (
    <div className="app-shell">
      <Header />
      {notice && <div className="toast" role="status">{notice}<button onClick={dismissNotice} aria-label="Закрыть">×</button></div>}
      <Routes>
        <Route path="/" element={<HomePage onApply={handleApply} />} />
        <Route path="/catalog" element={<CatalogPage onApply={handleApply} />} />
        <Route path="/catalog/:id" element={<ProductDetailsPage onApply={handleApply} />} />
        <Route path="/branches" element={<BranchesPage />} />
        <Route path="/contacts" element={<ContactsPage />} />
        <Route path="/faq" element={<FAQPage />} />
        <Route path="/account" element={user ? <Dashboard showNotice={showNotice} /> : <AccountPage showNotice={showNotice} />} />
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
      <Footer />
      {applicationProduct && <InsuranceApplication product={applicationProduct} onApply={handleCreatePolicy} onClose={() => setApplicationProduct(null)} />}
    </div>
  );
}

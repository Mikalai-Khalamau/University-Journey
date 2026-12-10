import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { API_URL, api, formatDate, jsonRequest } from './api';

export function RiskCalculator({ price = 100, coverage = 10000, onRiskCalculate = () => {} }) {
  const [risk, setRisk] = useState('standard');
  const [term, setTerm] = useState(12);
  const premium = useMemo(() => {
    const factors = { standard: 1, increased: 1.35, reduced: 0.82 };
    return Math.round((Number(price) * Number(term) / 12) * factors[risk]);
  }, [price, term, risk]);

  function handleCalculate(event) {
    event.preventDefault();
    onRiskCalculate({ premium, risk, termMonths: Number(term), coverage });
  }

  return (
    <form className="calculator" onSubmit={handleCalculate}>
      <div className="section-heading compact-heading">
        <span className="eyebrow">ПЛАНИРОВАНИЕ</span>
        <h3>Рассчитайте стоимость</h3>
      </div>
      <label>Уровень риска
        <select value={risk} onChange={(event) => setRisk(event.target.value)}>
          <option value="reduced">Базовый</option>
          <option value="standard">Стандартный</option>
          <option value="increased">Расширенный</option>
        </select>
      </label>
      <label>Срок страхования
        <select value={term} onChange={(event) => setTerm(Number(event.target.value))}>
          <option value={6}>6 месяцев</option>
          <option value={12}>12 месяцев</option>
          <option value={24}>24 месяца</option>
        </select>
      </label>
      <div className="estimate"><span>Ориентировочная стоимость</span><strong>{premium.toLocaleString('ru-RU')} BYN</strong></div>
      <button className="button button-outline" type="submit">Рассчитать риск</button>
    </form>
  );
}

export class PolicyManager extends React.Component {
  static defaultProps = { policies: [], onPolicyManage: () => {} };

  state = { editingId: '', customerName: '', customerPhone: '' };

  componentDidUpdate(previousProps) {
    if (previousProps.policies !== this.props.policies && this.state.editingId &&
      !this.props.policies.some((policy) => policy._id === this.state.editingId)) {
      this.setState({ editingId: '', customerName: '', customerPhone: '' });
    }
  }

  handleEdit = (policy) => {
    this.setState({ editingId: policy._id, customerName: policy.customerName, customerPhone: policy.customerPhone });
    this.props.onPolicyManage('edit', policy);
  };

  handleChange = (event) => this.setState({ [event.target.name]: event.target.value });

  handleSave = async (event) => {
    event.preventDefault();
    const { editingId, customerName, customerPhone } = this.state;
    const saved = await this.props.onPolicyManage('update', editingId, { customerName, customerPhone });
    if (saved === false) return;
    this.setState({ editingId: '', customerName: '', customerPhone: '' });
  };

  handleAutoRenew = (policy, event) => {
    this.props.onPolicyManage('autoRenew', policy, { autoRenew: event.target.checked });
  };

  render() {
    const { policies, onPolicyManage } = this.props;
    if (!policies.length) return <div className="empty-state">У вас пока нет полисов. Выберите программу страхования в каталоге.</div>;
    return (
      <div className="record-list">
        {policies.map((policy) => (
          <article className="record-card" key={policy._id}>
            <div className="record-title">
              <div><span className="eyebrow">{policy.product?.category || 'СТРАХОВАНИЕ'}</span><h3>{policy.product?.name || 'Полис'}</h3></div>
              <span className={`status status-${policy.status}`}>{policy.status === 'active' ? 'Действует' : policy.status === 'pending' ? 'Черновик' : 'Завершён'}</span>
            </div>
            {this.state.editingId === policy._id ? (
              <form className="inline-edit" onSubmit={this.handleSave}>
                <input name="customerName" value={this.state.customerName} onChange={this.handleChange} minLength="2" maxLength="100" required aria-label="Имя страхователя" />
                <input name="customerPhone" value={this.state.customerPhone} onChange={this.handleChange} required aria-label="Телефон страхователя" />
                <button className="button button-small" type="submit">Сохранить</button>
                <button className="button button-small button-muted" type="button" onClick={() => this.setState({ editingId: '' })}>Отмена</button>
              </form>
            ) : (
              <>
                <p>{policy.customerName} · {policy.customerPhone}</p>
                <div className="record-meta">
                  <span>Действует до {formatDate(policy.endDate, Intl.DateTimeFormat().resolvedOptions().timeZone)}</span>
                  <span>Создан: {formatDate(policy.createdAt, Intl.DateTimeFormat().resolvedOptions().timeZone)}</span>
                  <span>Создан: {formatDate(policy.createdAt, 'UTC')} UTC</span>
                  <span>Изменён: {formatDate(policy.updatedAt, Intl.DateTimeFormat().resolvedOptions().timeZone)}</span>
                  <span>Изменён: {formatDate(policy.updatedAt, 'UTC')} UTC</span>
                </div>
                <div className="record-actions">
                  {policy.status === 'pending' && <>
                    <button className="button button-small" onClick={() => onPolicyManage('pay', policy)}>Оплатить</button>
                    <button className="button button-small button-muted" onClick={() => this.handleEdit(policy)}>Изменить</button>
                    <button className="text-button" onClick={() => onPolicyManage('delete', policy)}>Удалить черновик</button>
                  </>}
                  {policy.status === 'active' && <button className="button button-small button-outline" onClick={() => onPolicyManage('renew', policy)}>Продлить</button>}
                  {policy.status === 'active' && <label className="auto-renew-control"><input type="checkbox" checked={Boolean(policy.autoRenew)} onChange={(event) => this.handleAutoRenew(policy, event)} /> Автоматически подготовить черновик продления по окончании срока</label>}
                  <span className="record-date">Добавлен: {formatDate(policy.createdAt, Intl.DateTimeFormat().resolvedOptions().timeZone)}</span>
                </div>
              </>
            )}
          </article>
        ))}
      </div>
    );
  }
}

export const ClaimProcessor = ({ claims = [], onClaimProcess = () => {} }) => {
  const [editingId, setEditingId] = useState('');
  const [description, setDescription] = useState('');
  const [analyzingId, setAnalyzingId] = useState('');

  async function handleSave(event, claim) {
    event.preventDefault();
    const saved = await onClaimProcess('update', claim, { description });
    if (saved !== false) {
      setEditingId('');
      setDescription('');
    }
  }

  async function handleAnalyze(claim) {
    if (!window.confirm('Скан будет передан Google Gemini для анализа. Убедитесь, что у вас есть право отправлять этот документ. Продолжить?')) return;
    setAnalyzingId(claim._id);
    await onClaimProcess('analyze', claim);
    setAnalyzingId('');
  }

  if (!claims.length) return <div className="empty-state">Пока нет страховых обращений.</div>;
  return (
    <div className="record-list">
      {claims.map((claim) => (
        <article className="record-card" key={claim._id}>
          <div className="record-title">
            <div><span className="eyebrow">ОБРАЩЕНИЕ</span><h3>{claim.policy?.product?.name || 'Страховой случай'}</h3></div>
            <span className="status status-claim">{claim.status}</span>
          </div>
          {editingId === claim._id ? (
            <form className="claim-edit" onSubmit={(event) => handleSave(event, claim)}>
              <label>Описание страхового случая<textarea value={description} onChange={(event) => setDescription(event.target.value)} minLength="10" maxLength="2000" rows="4" required /></label>
              <button className="button button-small" type="submit">Сохранить</button>
              <button className="button button-small button-muted" type="button" onClick={() => setEditingId('')}>Отмена</button>
            </form>
          ) : <p>{claim.description}</p>}
          <div className="record-meta">
            <span>{claim.document?.name ? `Документ: ${claim.document.name}` : 'Документ не приложен'}</span>
            <span>Создано: {formatDate(claim.createdAt, Intl.DateTimeFormat().resolvedOptions().timeZone)}</span>
            <span>Создано: {formatDate(claim.createdAt, 'UTC')} UTC</span>
            <span>Изменено: {formatDate(claim.updatedAt, Intl.DateTimeFormat().resolvedOptions().timeZone)}</span>
            <span>Изменено: {formatDate(claim.updatedAt, 'UTC')} UTC</span>
          </div>
          {claim.document?.analysis && <div className="document-analysis"><strong>Результат анализа Gemini</strong><p>{claim.document.analysis}</p><small>Проанализировано: {formatDate(claim.document.analyzedAt, Intl.DateTimeFormat().resolvedOptions().timeZone)} · {formatDate(claim.document.analyzedAt, 'UTC')} UTC</small></div>}
          {claim.status === 'Принято' && <div className="record-actions">
            <button className="button button-small button-muted" onClick={() => { setEditingId(claim._id); setDescription(claim.description); }}>Изменить обращение</button>
            <button className="button button-small button-muted" onClick={() => onClaimProcess('fraud', claim)}>Проверить риски</button>
            <button className="text-button" onClick={() => onClaimProcess('delete', claim)}>Удалить обращение</button>
          </div>}
          {claim.document?.name && <button className="button button-small button-outline analyze-document" disabled={analyzingId === claim._id} onClick={() => handleAnalyze(claim)}>{analyzingId === claim._id ? 'Анализируем…' : 'Анализировать скан в Gemini'}</button>}
        </article>
      ))}
    </div>
  );
};

export class DocumentUploader extends React.Component {
  static defaultProps = { token: '', onDocumentAnalyze: () => {} };
  state = { progress: 0, uploading: false };

  componentDidMount() {
    this.active = true;
  }

  componentWillUnmount() {
    this.active = false;
    if (this.request) this.request.abort();
  }

  handleUpload = (event) => {
    const file = event.target.files && event.target.files[0];
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      this.props.onDocumentAnalyze('error', 'Размер файла не должен превышать 10 МБ.');
      event.target.value = '';
      return;
    }
    this.setState({ progress: 0, uploading: true });
    const formData = new FormData();
    formData.append('document', file);
    const request = new XMLHttpRequest();
    this.request = request;
    request.open('POST', `${API_URL}/api/claims/${this.props.claimId}/document`);
    request.setRequestHeader('Authorization', `Bearer ${this.props.token}`);
    request.upload.onprogress = (progressEvent) => {
      if (this.active && progressEvent.lengthComputable) this.setState({ progress: Math.round((progressEvent.loaded / progressEvent.total) * 100) });
    };
    request.onload = () => {
      if (!this.active) return;
      this.setState({ uploading: false });
      let result;
      try {
        result = JSON.parse(request.responseText || '{}');
      } catch {
        this.props.onDocumentAnalyze('error', 'Сервер вернул некорректный ответ при загрузке.');
        return;
      }
      if (request.status >= 200 && request.status < 300) this.props.onDocumentAnalyze('success', result.document);
      else this.props.onDocumentAnalyze('error', result.message || 'Не удалось загрузить документ.');
    };
    request.onerror = () => {
      if (!this.active) return;
      this.setState({ uploading: false });
      this.props.onDocumentAnalyze('error', 'Ошибка сети при загрузке документа.');
    };
    request.onabort = () => {
      if (this.active) this.setState({ uploading: false });
    };
    request.send(formData);
    event.target.value = '';
  };

  render() {
    return (
      <label className="upload-control">
        <span>{this.state.uploading ? `Загрузка ${this.state.progress}%` : 'Прикрепить скан'}</span>
        <input type="file" accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" disabled={this.state.uploading} onChange={this.handleUpload} />
      </label>
    );
  }
}

export function AIConsultant() {
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');
    setAnswer('');
    setLoading(true);
    try {
      const result = await api('/ai/consult', jsonRequest('POST', { question }));
      setAnswer(result.answer);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="ai-card">
      <div className="ai-mark">AI</div>
      <div className="ai-content">
        <span className="eyebrow">AI-КОНСУЛЬТАНТ</span>
        <h3>Поможем разобраться в страховании</h3>
        <form className="ai-form" onSubmit={handleSubmit}>
          <input value={question} onChange={(event) => setQuestion(event.target.value)} minLength="3" maxLength="1000" placeholder="Например: что покрывает КАСКО?" required />
          <button className="button" disabled={loading}>{loading ? 'Думаю…' : 'Спросить'}</button>
        </form>
        {answer && <p className="ai-answer">{answer}</p>}
        {error && <p className="form-error">{error}</p>}
        <small>Ответы AI носят информационный характер и не заменяют условия страхового договора.</small>
      </div>
    </section>
  );
}

const emptyProduct = {
  name: '',
  category: 'Авто',
  description: '',
  coverage: '',
  price: '',
  termMonths: 12,
  accent: 'blue',
};

export function ProductManager({ products = [], onProductManage = () => {} }) {
  const [form, setForm] = useState(emptyProduct);
  const [editingId, setEditingId] = useState('');
  const [error, setError] = useState('');
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;

  function handleChange(event) {
    setForm((current) => ({ ...current, [event.target.name]: event.target.value }));
  }

  function handleEdit(product) {
    setEditingId(product._id);
    setForm({
      name: product.name,
      category: product.category,
      description: product.description,
      coverage: product.coverage,
      price: product.price,
      termMonths: product.termMonths,
      accent: product.accent || 'blue',
    });
    setError('');
  }

  function resetForm() {
    setEditingId('');
    setForm(emptyProduct);
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');
    const result = await onProductManage(editingId ? 'update' : 'create', editingId, {
      ...form,
      coverage: Number(form.coverage),
      price: Number(form.price),
      termMonths: Number(form.termMonths),
    });
    if (result === false) {
      setError('Не удалось сохранить продукт. Проверьте сообщение вверху страницы.');
      return;
    }
    resetForm();
  }

  async function handleDelete(product) {
    if (!window.confirm(`Удалить программу «${product.name}» из каталога?`)) return;
    setError('');
    const result = await onProductManage('delete', product._id);
    if (result === false) setError('Не удалось удалить программу. Проверьте сообщение вверху страницы.');
    if (editingId === product._id) resetForm();
  }

  return (
    <div className="product-manager">
      <form className="product-editor" onSubmit={handleSubmit}>
        <div className="section-heading compact-heading"><div><span className="eyebrow">УПРАВЛЕНИЕ КАТАЛОГОМ</span><h3>{editingId ? 'Изменить программу' : 'Добавить программу'}</h3></div></div>
        <div className="product-editor-grid">
          <label>Название<input name="name" value={form.name} onChange={handleChange} minLength="3" maxLength="100" required /></label>
          <label>Категория<select name="category" value={form.category} onChange={handleChange}>{['Авто', 'Здоровье', 'Имущество', 'Путешествия', 'Бизнес'].map((category) => <option key={category}>{category}</option>)}</select></label>
          <label>Страховая сумма, BYN<input name="coverage" type="number" min="1000" step="1" value={form.coverage} onChange={handleChange} required /></label>
          <label>Цена, BYN<input name="price" type="number" min="1" step="0.01" value={form.price} onChange={handleChange} required /></label>
          <label>Срок, месяцев<input name="termMonths" type="number" min="1" max="120" step="1" value={form.termMonths} onChange={handleChange} required /></label>
          <label>Цвет карточки<select name="accent" value={form.accent} onChange={handleChange}>{['blue', 'navy', 'teal', 'green', 'gold', 'orange', 'violet'].map((accent) => <option key={accent} value={accent}>{accent}</option>)}</select></label>
          <label className="product-description-field">Описание<textarea name="description" value={form.description} onChange={handleChange} maxLength="1500" rows="3" required /></label>
        </div>
        {error && <p className="form-error">{error}</p>}
        <div className="product-editor-actions"><button className="button" type="submit">{editingId ? 'Сохранить изменения' : 'Добавить программу'}</button>{editingId && <button className="button button-muted" type="button" onClick={resetForm}>Отмена</button>}</div>
      </form>
      <div className="table-scroll"><table className="management-table">
        <thead><tr><th>Программа</th><th>Категория</th><th>Стоимость / защита</th><th>Создана</th><th>Изменена</th><th>Действия</th></tr></thead>
        <tbody>{products.map((product) => <tr key={product._id}>
          <td><strong>{product.name}</strong><small>{product.termMonths} мес.</small></td>
          <td>{product.category}</td>
          <td>{Number(product.price).toLocaleString('ru-RU')} / {Number(product.coverage).toLocaleString('ru-RU')} BYN</td>
          <td>{formatDate(product.createdAt, zone)}<small>{formatDate(product.createdAt, 'UTC')} UTC</small></td>
          <td>{formatDate(product.updatedAt, zone)}<small>{formatDate(product.updatedAt, 'UTC')} UTC</small></td>
          <td className="table-actions"><button className="text-button" type="button" onClick={() => handleEdit(product)}>Изменить</button><button className="text-button danger-link" type="button" onClick={() => handleDelete(product)}>Удалить</button></td>
        </tr>)}</tbody>
      </table></div>
    </div>
  );
}

export function DateTimeNote() {
  const [now, setNow] = useState(() => new Date());
  React.useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 60000);
    return () => window.clearInterval(timer);
  }, []);
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return <div className="time-note">Ваш часовой пояс: {zone} · {formatDate(now, zone)} <span>UTC: {formatDate(now, 'UTC')}</span></div>;
}

export function InsuranceApplication({ product, onApply, onClose }) {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [error, setError] = useState('');

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');
    try {
      await onApply({ customerName: name, customerPhone: phone, productId: product._id });
      onClose();
    } catch (requestError) {
      setError(requestError.message);
    }
  }

  return (
    <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section className="modal" role="dialog" aria-modal="true" aria-labelledby="application-title">
        <button className="modal-close" onClick={onClose} aria-label="Закрыть">×</button>
        <span className="eyebrow">ОФОРМЛЕНИЕ ПОЛИСА</span>
        <h2 id="application-title">{product.name}</h2>
        <p>Заполните данные страхователя, чтобы создать черновик полиса.</p>
        <form className="stack-form" onSubmit={handleSubmit}>
          <label>Имя и фамилия<input value={name} onChange={(event) => setName(event.target.value)} minLength="2" maxLength="100" autoComplete="name" required /></label>
          <label>Телефон<input value={phone} onChange={(event) => setPhone(event.target.value)} pattern="\+?[0-9 \(\)\-]{7,20}" autoComplete="tel" placeholder="+375 29 123-45-67" required /></label>
          {error && <p className="form-error">{error}</p>}
          <button className="button">Создать полис · {Number(product.price).toLocaleString('ru-RU')} BYN</button>
        </form>
      </section>
    </div>
  );
}

export function ProductCard({ product, onApply }) {
  return (
    <article className={`product-card accent-${product.accent || 'blue'}`}>
      <div className="product-card-top"><span className="category-pill">{product.category}</span><span className="product-symbol">✳</span></div>
      <h3>{product.name}</h3>
      <p>{product.description}</p>
      <div className="product-facts"><span>Защита до</span><strong>{Number(product.coverage).toLocaleString('ru-RU')} BYN</strong></div>
      <div className="product-bottom"><strong>от {Number(product.price).toLocaleString('ru-RU')} BYN <small>/ год</small></strong><div className="product-links"><Link className="text-button" to={`/catalog/${product._id}`}>Подробнее <span aria-hidden="true">→</span></Link><button className="text-button" onClick={() => onApply(product)}>Оформить</button></div></div>
    </article>
  );
}

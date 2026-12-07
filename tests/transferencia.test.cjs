const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const { webcrypto } = require('node:crypto');

// Exercita o script de produção com DOM e rede isolados. Nunca chama o webhook.
const source = fs.readFileSync(path.join(__dirname, '../transferencia-externa/script.js'), 'utf8');

class Element {
  constructor(id = '') { this.id = id; this.value = ''; this.textContent = ''; this.hidden = true; this.dataset = {}; this.listeners = {}; this.classList = { add() {}, remove() {} }; }
  addEventListener(event, handler) { (this.listeners[event] ||= []).push(handler); }
  async emit(event) { for (const handler of this.listeners[event] || []) await handler({ preventDefault() {}, target: this }); }
  setAttribute() {}
  removeAttribute() {}
  focus() {}
}

async function submit(ok) {
  const fields = { nome: new Element('nome-topo'), whatsapp: new Element('whatsapp-topo'), cpf: new Element('cpf-topo') };
  const parts = { '[type="submit"]': new Element(), '.form-status': new Element(), '.portal-link': new Element() };
  const form = new Element();
  form.dataset = { form: 'Formulário do topo' };
  form.querySelector = selector => parts[selector] || fields[selector.match(/name="(\w+)"/)[1]];
  const errors = {};
  const dialog = new Element();
  dialog.querySelector = () => new Element();
  const calls = [];
  const redirects = [];
  const pixels = [];
  const window = { dataLayer: [], fbq: (...args) => pixels.push(args), crypto: webcrypto, location: { href: 'http://localhost/transferencia-externa', assign: url => redirects.push(url) } };
  vm.runInNewContext(source, {
    window,
    document: {
      cookie: '', addEventListener() {}, querySelector: () => new Element(), body: new Element(),
      querySelectorAll: selector => (selector === '[data-form]' ? [form] : []),
      getElementById: id => (id === 'inscricao' ? dialog : id === 'cookie-banner' ? null : (errors[id] ||= new Element(id)))
    },
    setTimeout: (fn, delay) => { if (delay !== 15000) queueMicrotask(fn); return 1; }, clearTimeout() {},
    localStorage: { getItem: () => null, setItem() {} }, navigator: { userAgent: 'teste' }, crypto: webcrypto,
    TextEncoder, AbortController,
    fetch: async (url, options) => { calls.push({ url, body: JSON.parse(options.body) }); return { ok }; }
  });
  fields.nome.value = 'Pessoa Teste';
  fields.whatsapp.value = '(61) 99999-9999';
  fields.cpf.value = '529.982.247-25';
  await form.emit('submit');
  for (let i = 0; i < 2000 && parts['[type="submit"]'].disabled; i++) await new Promise(done => setImmediate(done));
  return { calls, redirects, pixels, events: window.dataLayer.map(e => e.event) };
}

test('envio confirmado usa o webhook da página principal, dispara lead_submit uma vez e segue ao portal', async () => {
  const r = await submit(true);
  assert.equal(r.calls[0].url, 'https://casa-oceano-n8n.cj1us3.easypanel.host/webhook/inscr_vest_euro_2026');
  assert.equal(r.calls[0].body.campanha, 'Transferência Externa Águas Claras');
  assert.equal(r.calls[0].body.whatsapp_limpo, '61999999999');
  assert.equal(r.calls[0].body.conversao_unica, true);
  assert.equal(r.pixels.length, 0); // O Pixel sai só pelo GTM; o código da página não chama fbq.
  assert.equal(r.events.filter(e => e === 'lead_submit').length, 1);
  assert.deepEqual(r.redirects, ['https://portal.apprbs.com.br/unieuro-grad']);
});

test('envio não confirmado não conta Lead nem redireciona', async () => {
  const r = await submit(false);
  assert.equal(r.pixels.length, 0);
  assert.ok(r.events.includes('lead_erro_envio'));
  assert.deepEqual(r.redirects, []);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ts = require('typescript');
const deferred = () => {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
};
const submit = { preventDefault() {} };
const source = fs.readFileSync(new URL('../src/features/blockchain-explorer/blockchain-explorer.tsx', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
}).outputText;

function harness() {
  let cursor = 0, writes = 0;
  const slots = [], effects = [], calls = [];
  const login = deferred(), overview = deferred(), evidence = [];
  const react = {
    useState(initial) {
      const i = cursor++;
      slots[i] ??= { value: initial };
      return [slots[i].value, (value) => { writes++; slots[i].value = value; }];
    },
    useRef(initial) { const i = cursor++; return slots[i] ??= { current: initial }; },
    useEffect(effect) { const i = cursor++; if (!slots[i]) { slots[i] = {}; effects.push(() => { slots[i].cleanup = effect(); }); } },
  };
  const exports = {};
  vm.runInNewContext(compiled, {
    exports, AbortController,
    require(id) {
      if (id === 'react') return react;
      if (id === 'react/jsx-runtime') return { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }), Fragment: 'fragment' };
      if (id === '@/services/api-transport') return { transportRequest(path, options) {
        calls.push({ path, options });
        if (path.endsWith('/overview')) return overview.promise;
        if (path.endsWith('/login')) return login.promise;
        if (path.endsWith('/logout')) return Promise.resolve();
        const result = deferred(); evidence.push(result); return result.promise;
      } };
      return new Proxy({}, { get: (_target, key) => String(key) });
    },
  });
  function render() { cursor = 0; return exports.BlockchainExplorer(); }
  function find(type) {
    const found = [];
    function walk(node) {
      if (Array.isArray(node)) return node.forEach(walk);
      if (!node || typeof node !== 'object') return;
      if (node.type === type) found.push(node);
      walk(node.props?.children);
    }
    walk(render()); return found;
  }
  render(); effects.forEach((effect) => effect());
  return {
    login, overview, evidence, calls, find,
    writes: () => writes,
    unmount() { slots.forEach((slot) => slot?.cleanup?.()); },
    async authenticate() {
      const pending = find('form')[0].props.onSubmit(submit);
      login.resolve({ accessToken: 'synthetic-access', refreshToken: 'synthetic-refresh' });
      await pending;
    },
  };
}

test('a late login response cannot write state after unmount', async () => {
  const h = harness();
  const pending = h.find('form')[0].props.onSubmit(submit);
  h.unmount(); const before = h.writes();
  h.login.resolve({ accessToken: 'synthetic-access', refreshToken: 'synthetic-refresh' });
  await pending;
  assert.equal(h.writes(), before);
});

test('a late overview response is ignored after cancellation', async () => {
  const h = harness(); h.unmount(); const before = h.writes();
  h.overview.resolve({ connection: 'DISABLED' });
  await Promise.resolve(); await Promise.resolve();
  assert.equal(h.writes(), before);
  assert.equal(h.calls[0].options.signal.aborted, true);
});

test('a late evidence response is ignored after unmount', async () => {
  const h = harness(); await h.authenticate();
  const pending = h.find('form')[0].props.onSubmit(submit);
  h.unmount(); const before = h.writes();
  h.evidence[0].resolve({ verification: 'LEDGER_MATCH' }); await pending;
  assert.equal(h.writes(), before);
});

test('logout invalidates pending evidence and uses the app-user endpoint without cookies', async () => {
  const h = harness(); await h.authenticate();
  const pending = h.find('form')[0].props.onSubmit(submit);
  await h.find('Button').find((node) => node.props.children === 'Đăng xuất').props.onClick();
  const before = h.writes();
  h.evidence[0].reject({ status: 401 }); await pending;
  assert.equal(h.writes(), before);
  const logout = h.calls.find((call) => call.path.endsWith('/logout'));
  assert.equal(logout.path, '/api/v1/auth/logout');
  assert.equal(logout.options.credentials, 'omit');
  assert.equal(h.find('form').length, 1);
});

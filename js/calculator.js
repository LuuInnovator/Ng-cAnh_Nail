App.calculator = {
  expr: '',
  justEvaluated: false,

  tokenize(expr) {
    const tokens = [];
    let i = 0;
    const s = expr.replace(/\s+/g, '');
    while (i < s.length) {
      const ch = s[i];
      if ((ch >= '0' && ch <= '9') || ch === '.') {
        let numStr = '';
        let dotSeen = false;
        while (i < s.length && ((s[i] >= '0' && s[i] <= '9') || s[i] === '.')) {
          if (s[i] === '.') {
            if (dotSeen) break;
            dotSeen = true;
          }
          numStr += s[i++];
        }
        const val = parseFloat(numStr);
        if (!Number.isFinite(val)) return null;
        let pct = false;
        if (i < s.length && s[i] === '%') {
          pct = true;
          i++;
        }
        tokens.push({ type: 'num', val, pct });
      } else if ('+-*/'.indexOf(ch) !== -1) {
        tokens.push({ type: 'op', val: ch });
        i++;
      } else {
        return null;
      }
    }
    return tokens;
  },

  evaluate(raw) {
    const cleaned = raw.replace(/[+\-*/]+$/, '').trim();
    if (!cleaned) return { ok: true, value: 0, empty: true };
    const tokens = this.tokenize(cleaned);
    if (!tokens || !tokens.length) return { ok: false, error: 'Sai cú pháp' };

    let pos = 0;
    const peek = () => tokens[pos];
    const next = () => tokens[pos++];

    function parsePrimary() {
      const t = peek();
      if (!t) throw new Error('syntax');
      if (t.type === 'op' && (t.val === '-' || t.val === '+')) {
        const sign = next().val === '-' ? -1 : 1;
        const p = parsePrimary();
        return { val: sign * p.val, pct: p.pct };
      }
      if (t.type === 'num') {
        next();
        return { val: t.val, pct: t.pct };
      }
      throw new Error('syntax');
    }

    function parseTerm() {
      let leftObj = parsePrimary();
      let leftVal = leftObj.pct ? leftObj.val / 100 : leftObj.val;
      while (peek() && peek().type === 'op' && (peek().val === '*' || peek().val === '/')) {
        const op = next().val;
        const rightObj = parsePrimary();
        const rightVal = rightObj.pct ? rightObj.val / 100 : rightObj.val;
        if (op === '*') leftVal *= rightVal;
        else {
          if (rightVal === 0) throw new Error('div0');
          leftVal /= rightVal;
        }
        leftObj = { val: leftVal, pct: false };
      }
      return leftVal;
    }

    function parseExpr() {
      let left = parseTerm();
      while (peek() && peek().type === 'op' && (peek().val === '+' || peek().val === '-')) {
        const op = next().val;
        const savedPos = pos;
        const first = peek();
        let rightVal;
        if (
          first && first.type === 'num' && first.pct &&
          (!tokens[pos + 1] || (tokens[pos + 1].type === 'op' && (tokens[pos + 1].val === '+' || tokens[pos + 1].val === '-')))
        ) {
          next();
          rightVal = left * (first.val / 100);
        } else {
          pos = savedPos;
          rightVal = parseTerm();
        }
        left = op === '+' ? left + rightVal : left - rightVal;
      }
      return left;
    }

    try {
      const result = parseExpr();
      if (pos !== tokens.length || !Number.isFinite(result)) return { ok: false, error: 'Lỗi' };
      return { ok: true, value: Math.round(result * 10000) / 10000 };
    } catch (err) {
      return { ok: false, error: err.message === 'div0' ? 'Không chia 0' : 'Sai cú pháp' };
    }
  },

  formatNum(num) {
    if (!Number.isFinite(num)) return '0';
    const neg = num < 0;
    const parts = String(Math.round(Math.abs(num) * 100) / 100).split('.');
    const intFmt = Number(parts[0]).toLocaleString('vi-VN');
    return (neg ? '-' : '') + (parts[1] ? `${intFmt},${parts[1]}` : intFmt);
  },

  prettyExpr(expr) {
    if (!expr) return '';
    return expr
      .replace(/\d+(\.\d*)?/g, (m) => {
        const p = m.split('.');
        const i = p[0] ? Number(p[0]).toLocaleString('vi-VN') : '0';
        return p.length > 1 ? `${i},${p[1]}` : i;
      })
      .replace(/\*/g, ' × ')
      .replace(/\//g, ' ÷ ')
      .replace(/\+/g, ' + ')
      .replace(/-/g, ' − ')
      .replace(/\s+/g, ' ')
      .trim();
  },

  getValue() {
    const res = this.evaluate(this.expr);
    return res.ok ? Math.max(0, Math.round(res.value)) : 0;
  },

  render() {
    const exprEl = document.getElementById('calcExprDisplay');
    const resEl = document.getElementById('calcResultDisplay');
    const prevEl = document.getElementById('calcPreviewDisplay');
    if (!exprEl || !resEl || !prevEl) return;

    if (!this.expr) {
      exprEl.innerHTML = '&nbsp;';
      resEl.textContent = '0';
      prevEl.innerHTML = '&nbsp;';
    } else {
      const pretty = this.prettyExpr(this.expr);
      const evalRes = this.evaluate(this.expr);
      if (this.justEvaluated && evalRes.ok) {
        exprEl.innerHTML = '&nbsp;';
        resEl.textContent = this.formatNum(evalRes.value);
        prevEl.innerHTML = '&nbsp;';
      } else {
        exprEl.textContent = pretty;
        if (evalRes.ok && !evalRes.empty) {
          resEl.textContent = pretty.split(' ').pop() || this.formatNum(evalRes.value);
          prevEl.textContent = /[+\-*/%]/.test(this.expr.slice(1)) ? '= ' + this.formatNum(evalRes.value) : '';
        } else if (!evalRes.ok) {
          resEl.textContent = pretty;
          prevEl.textContent = evalRes.error;
        } else {
          resEl.textContent = '0';
          prevEl.innerHTML = '&nbsp;';
        }
      }
    }

    const hist = Array.isArray(App.state.calcHistory) ? App.state.calcHistory : [];
    const clearBtn = document.getElementById('btnClearCalcHist');
    const histWrap = document.getElementById('calcHistoryWrap');
    const histList = document.getElementById('calcHistoryList');
    if (clearBtn) clearBtn.classList.toggle('hidden', hist.length === 0);
    if (histWrap) histWrap.classList.toggle('hidden', hist.length === 0);
    if (histList) {
      histList.innerHTML = hist.map((h, idx) => `
        <button type="button" class="calc-hist-item" data-hist-idx="${idx}">
          <span class="calc-hist-expr muted">${App.utils.escapeHtml(h.expr)}</span>
          <strong class="calc-hist-val">= ${App.utils.escapeHtml(this.formatNum(h.result))}</strong>
        </button>
      `).join('');
    }
  },

  pressKey(key) {
    if (key === 'AC') {
      this.expr = '';
      this.justEvaluated = false;
    } else if (key === 'BS') {
      this.expr = this.justEvaluated ? '' : this.expr.slice(0, -1);
      this.justEvaluated = false;
    } else if (key === '=') {
      if (!this.expr) return;
      const res = this.evaluate(this.expr);
      if (!res.ok) return App.utils.showToast(res.error);
      if (/[+\-*/%]/.test(this.expr.slice(1))) {
        App.state.calcHistory.unshift({ expr: this.prettyExpr(this.expr), result: res.value });
        App.state.calcHistory = App.state.calcHistory.slice(0, 8);
        App.storage.saveJSON(App.KEYS.calcHistory, App.state.calcHistory);
      }
      this.expr = String(res.value);
      this.justEvaluated = true;
    } else if (['+', '-', '*', '/'].indexOf(key) !== -1) {
      if (!this.expr) {
        if (key === '-') this.expr = '-';
      } else {
        this.expr = /[+\-*/]$/.test(this.expr) ? this.expr.slice(0, -1) + key : this.expr + key;
      }
      this.justEvaluated = false;
    } else if (key === '%') {
      if (!this.expr || /[+\-*/%]$/.test(this.expr)) return;
      this.expr += '%';
      this.justEvaluated = false;
    } else if (key === '.') {
      if (this.justEvaluated) {
        this.expr = '0.';
        this.justEvaluated = false;
      } else {
        const last = this.expr.split(/[+\-*/]/).pop() || '';
        if (last.indexOf('.') !== -1 || last.indexOf('%') !== -1) return;
        this.expr += last ? '.' : '0.';
      }
    } else {
      if (this.justEvaluated) {
        this.expr = key;
        this.justEvaluated = false;
      } else {
        this.expr += this.expr.slice(-1) === '%' ? '*' + key : key;
      }
    }
    this.render();
  },

  pressShortcut(short) {
    if (short === '000') {
      if (!this.expr || /[+\-*/%]$/.test(this.expr)) return;
      this.expr += '000';
    } else {
      const amount = short.replace('+', '');
      if (!this.expr || /[+\-*/]$/.test(this.expr)) this.expr += amount;
      else this.expr += '+' + amount;
    }
    this.justEvaluated = false;
    this.render();
  },

  bindEvents() {
    document.getElementById('calcKeys').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-key]');
      if (btn) this.pressKey(btn.dataset.key);
    });

    document.querySelectorAll('[data-calc-short]').forEach((btn) => {
      btn.addEventListener('click', () => this.pressShortcut(btn.dataset.calcShort));
    });

    document.getElementById('calcHistoryList').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-hist-idx]');
      if (!btn) return;
      const item = App.state.calcHistory[Number(btn.dataset.histIdx)];
      if (!item) return;
      this.expr = String(item.result);
      this.justEvaluated = true;
      this.render();
    });

    document.getElementById('btnClearCalcHist').addEventListener('click', () => {
      App.state.calcHistory = [];
      App.storage.saveJSON(App.KEYS.calcHistory, App.state.calcHistory);
      this.render();
    });

    document.addEventListener('keydown', (e) => {
      if (!App.state.isAdminUnlocked || App.state.activeAdminTab !== 'pricing') return;
      if (document.querySelector('.modal-backdrop.open')) return;
      const tag = (document.activeElement && document.activeElement.tagName) || '';
      if (['INPUT', 'TEXTAREA', 'SELECT'].indexOf(tag) !== -1) return;

      if ((e.key >= '0' && e.key <= '9') || ['+', '-', '*', '/', '%'].indexOf(e.key) !== -1) {
        e.preventDefault();
        this.pressKey(e.key);
      } else if (e.key === '.' || e.key === ',') {
        e.preventDefault();
        this.pressKey('.');
      } else if (e.key === 'Enter' || e.key === '=') {
        e.preventDefault();
        this.pressKey('=');
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        this.pressKey('BS');
      } else if (e.key === 'Escape' || e.key === 'c' || e.key === 'C') {
        e.preventDefault();
        this.pressKey('AC');
      }
    });
  }
};
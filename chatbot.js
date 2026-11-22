/* =========================================================
   한아름부동산 상담봇 (우측 하단)
   - 서버·API 키 없이 브라우저에서만 동작하는 FAQ 자동응답
   - 지식: faq-data.js (faq.md에서 생성), 중개보수 계산(서울시 조례 상한요율)
   - 사용법: </body> 앞에
       <script src="faq-data.js" defer></script>
       <script src="chatbot.js" defer></script>
   ========================================================= */
(function () {
  "use strict";

  const OFFICE = {
    name: "한아름부동산",
    tel: "02-703-7070",
    telHref: "tel:027037070",
    mobile: "010-3724-2670",
    smsHref: "sms:01037242670",
    avatar: "images/ceo-300x400.jpg"
  };
  const FAQ = Array.isArray(window.HB_FAQ) ? window.HB_FAQ : [];

  /* ---------- 처음 보여줄 빠른 질문 ---------- */
  const QUICK = [
    { label: "중개보수 계산", send: "중개보수 계산" },
    { label: "운영 시간", id: 3 },
    { label: "오시는 길", id: 1 },
    { label: "전세 계약 주의사항", id: 26 },
    { label: "재건축 조합원 지위", id: 73 },
    { label: "집 내놓기", id: 91 }
  ];

  /* ---------- 같은 뜻 다른 말 ---------- */
  const SYNONYMS = [
    [/복비|수수료|중개료|중개비/, " 중개보수 "],
    [/위치|주소|어디|찾아가|가는\s*길|오시는/, " 어디에 있나요 "],
    [/영업\s*시간|몇\s*시|문\s*(여|닫)|주말|일요일|토요일|휴무/, " 운영 시간 "],
    [/전화|번호|연락/, " 연락처 "],
    [/갭\s*투자|실거주\s*의무/, " 토지거래허가구역 "],
    [/입주권|새\s*아파트/, " 조합원 지위 승계 "],
    [/매도|팔고|팔려|내놓/, " 집을 팔려면 "],
    [/주차/, " 주차할 수 있나요 "],
    [/깡통|보증금\s*떼|사기/, " 전세 계약 전에 무엇을 확인 근저당 "],
    [/세금|취득세/, " 취득세 "],
    [/양도세/, " 양도소득세 "],
    [/대출|LTV|DSR/i, " 대출 "],
    [/공동\s*중개|부동산\s*끼리|중개사님/, " 공동중개 "]
  ];

  /* ---------- 질문 끝말 등 의미 없는 두 글자 ---------- */
  const STOP = new Set(["나요", "인가", "가요", "있나", "되나", "하나", "어떻", "떻게", "무엇", "엇인", "인지", "수있", "습니", "니까", "해요", "세요", "에서", "으로", "는데", "주세", "알려", "려주", "궁금", "금해", "한가", "하면", "면어", "게되", "되요", "이에", "은어", "는어", "을어", "를어"]);

  const norm = s => s.toLowerCase().replace(/[^0-9a-z가-힣]/g, "");
  function bigrams(s) {
    const t = norm(s), set = new Set();
    for (let i = 0; i < t.length - 1; i++) {
      const g = t.slice(i, i + 2);
      if (!STOP.has(g)) set.add(g);
    }
    return set;
  }
  const INDEX = FAQ.map(f => ({ f, q: bigrams(f.q), a: bigrams(f.a), c: bigrams(f.cat) }));

  function expand(text) {
    let extra = "";
    for (const [re, add] of SYNONYMS) if (re.test(text)) extra += add;
    return text + extra;
  }

  function search(text) {
    const qb = bigrams(expand(text));
    if (!qb.size) return [];
    return INDEX.map(it => {
      let hq = 0, ha = 0, hc = 0;
      qb.forEach(g => { if (it.q.has(g)) hq++; if (it.a.has(g)) ha++; if (it.c.has(g)) hc++; });
      const score = (hq + 0.35 * ha + 0.2 * hc) / qb.size + (hq / Math.max(it.q.size, 1)) * 0.25;
      return { f: it.f, score };
    }).sort((x, y) => y.score - x.score);
  }

  /* 〔확인〕이 남은 답변 처리: 확정된 문장까지만 쓰고 나머지는 사무소 문의로 안내 */
  function cleanAnswer(a) {
    const i = a.indexOf("〔확인");
    if (i < 0) return a;
    const head = a.slice(0, i).trim();
    const tailRemoved = a.slice(i).replace(/〔확인[^〕]*〕/g, "").trim();
    const lastEnd = head.lastIndexOf("다.");
    if (lastEnd < 0) return `이 내용은 사무소에서 직접 확인해 드립니다. ${OFFICE.tel}으로 문의해 주세요.`;
    const kept = head.slice(0, lastEnd + 2);
    const dropped = head.slice(lastEnd + 2).trim() || tailRemoved;
    return dropped ? `${kept} 자세한 내용은 사무소(${OFFICE.tel})로 확인해 주세요.` : kept;
  }

  /* ---------- 중개보수 계산 ---------- */
  const SALE = [[5e7, .006, 25e4], [2e8, .005, 80e4], [9e8, .004], [12e8, .005], [15e8, .006], [Infinity, .007]];
  const LEASE = [[5e7, .005, 20e4], [1e8, .004, 30e4], [6e8, .003], [12e8, .004], [15e8, .005], [Infinity, .006]];

  function parseAmounts(text) {
    const out = [];
    const re = /(\d+(?:\.\d+)?)\s*억(?:\s*(\d[\d,]*)\s*(천만|천|만)?)?|(\d[\d,]*)\s*(천만|천|만)|(\d[\d,]*)/g;
    let m;
    while ((m = re.exec(text))) {
      const n = s => parseFloat(String(s).replace(/,/g, ""));
      if (m[1]) {
        let v = n(m[1]) * 1e8;
        if (m[2]) v += n(m[2]) * (m[3] === "만" || !m[3] ? 1e4 : 1e7);
        out.push(v);
      } else if (m[4]) {
        out.push(n(m[4]) * (m[5] === "만" ? 1e4 : 1e7));
      } else if (m[6]) {
        out.push(n(m[6]) * 1e4); // 단위 없는 숫자는 '만 원'으로 봄
      }
    }
    return out.filter(v => v > 0);
  }
  const won = v => {
    v = Math.round(v);
    const eok = Math.floor(v / 1e8), man = Math.floor((v % 1e8) / 1e4), r = v % 1e4;
    const parts = [];
    if (eok) parts.push(eok + "억");
    if (man) parts.push(man.toLocaleString() + "만");
    if (r) parts.push(r.toLocaleString());
    return (parts.join(" ") || "0") + " 원";
  };
  function feeFor(type, base) {
    const row = (type === "sale" ? SALE : LEASE).find(r => base < r[0]);
    let fee = base * row[1];
    const capped = row[2] && fee > row[2];
    if (capped) fee = row[2];
    return { fee, rate: row[1], cap: row[2], capped };
  }
  function feeAnswer(text) {
    const isFeeQ = /중개보수|복비|수수료|중개료|중개비/.test(text);
    if (!isFeeQ) return null;
    const amts = parseAmounts(text.replace(/\d+(?:\.\d+)?\s*%/g, ""));
    if (!amts.length) {
      return { text: "거래 유형과 금액을 알려주시면 법정 상한 금액을 계산해 드립니다.\n예) \"매매 23억 중개보수\", \"전세 8억 복비\", \"월세 보증금 1000 월세 50 수수료\"", chips: ["매매 20억 중개보수", "전세 5억 중개보수", "월세 보증금 1000 월세 50 중개보수"] };
    }
    let type = "sale";
    if (/월세|반전세/.test(text)) type = "monthly";
    else if (/전세|임대|보증금/.test(text)) type = "jeonse";

    let base, how;
    if (type === "monthly") {
      if (amts.length < 2) return { text: "월세는 보증금과 월세를 함께 알려주세요.\n예) \"월세 보증금 1000 월세 50 중개보수\"" };
      const dep = amts[0], rent = amts[1];
      base = dep + rent * 100;
      how = `환산 보증금 = ${won(dep)} + ${won(rent)} × 100 = ${won(base)}`;
      if (base < 5e7) { base = dep + rent * 70; how += `\n5천만 원 미만이므로 ×70 적용 → ${won(base)}`; }
    } else {
      base = amts[0];
      how = `${type === "sale" ? "거래금액" : "보증금"} ${won(base)}`;
    }
    const r = feeFor(type === "sale" ? "sale" : "lease", base);
    const label = { sale: "매매", jeonse: "전세", monthly: "월세" }[type];
    return {
      text: `[${label}] 중개보수 상한 계산\n${how}\n× ${(r.rate * 100).toFixed(1)}%${r.cap ? ` (한도 ${won(r.cap)})` : ""}\n= 약 ${won(r.fee)}\n\n서울시 조례 상한 금액이며 부가가치세는 별도입니다. 실제 금액은 상한 안에서 계약 전에 협의하고, 매수·매도인(임차·임대인)이 각각 부담합니다.`,
      link: { href: "#fee", label: "요율표·계산기 보기" }
    };
  }

  /* ---------- 응답 만들기 ---------- */
  function reply(text) {
    const t = text.trim();
    if (/^(안녕|하이|hi|hello|반갑)/i.test(t)) {
      return { text: `안녕하세요, ${OFFICE.name} 상담봇입니다. 매매·전세·월세, 중개보수, 이촌동 재개발·재건축에 대해 물어보세요.`, chips: QUICK.map(q => q.label) };
    }
    if (/^(고마|감사|땡큐|thank)/i.test(t)) {
      return { text: "도움이 되었다니 다행입니다. 더 자세한 상담은 대표 공인중개사가 직접 도와드립니다.", contact: true };
    }
    if (/^중개보수\s*계산$/.test(t)) return feeAnswer("중개보수");
    if (/상담원|사람|대표.*(연결|통화)|직접\s*상담/.test(t)) {
      return { text: `대표 공인중개사와 바로 연결해 드립니다. 현장 안내 중이면 문자를 남겨 주세요. 운영 시간 내 문자는 당일 회신합니다.`, contact: true };
    }
    const fee = feeAnswer(t);
    if (fee) return fee;

    const res = search(t);
    const best = res[0];
    if (!best || best.score < 0.3) {
      return {
        text: "질문에 딱 맞는 답을 찾지 못했습니다. 아래 질문을 눌러 보시거나, 대표 공인중개사에게 바로 문의해 주세요.",
        chips: res.slice(0, 3).filter(r => r.score > 0.12).map(r => r.f.q),
        contact: true
      };
    }
    const related = res.slice(1, 4).filter(r => r.score > 0.3 && r.f.cat === best.f.cat).slice(0, 2).map(r => r.f.q);
    return { text: cleanAnswer(best.f.a), title: best.f.q, chips: related, contact: /확인해 주세요|문의해 주세요/.test(cleanAnswer(best.f.a)) };
  }

  /* ---------- 화면 ---------- */
  const css = `
  .hbc{--c-accent:var(--accent,#a8132b);--c-navy:var(--navy,#1b2540);--c-line:var(--line,#e3e1da);--c-soft:var(--bg-soft,#f6f4ef);--c-ink:var(--ink,#1d2230);--c-muted:var(--muted,#5d6473);font-family:inherit;color:var(--c-ink)}
  .hbc *{box-sizing:border-box}
  .hbc-fab{position:fixed;right:20px;bottom:20px;z-index:90;display:flex;align-items:center;gap:8px;height:56px;padding:0 20px 0 16px;border:0;border-radius:999px;background:var(--c-accent);color:#fff;font-family:inherit;font-weight:700;font-size:15px;line-height:1;cursor:pointer;box-shadow:0 10px 28px rgba(0,0,0,.22);transition:transform .15s}
  .hbc-fab:hover{transform:translateY(-2px)}
  .hbc-fab svg{width:24px;height:24px}
  .hbc-fab[aria-expanded="true"]{display:none}
  .hbc-panel{position:fixed;right:20px;bottom:20px;z-index:91;width:380px;height:min(600px,calc(100vh - 40px));background:#fff;border-radius:18px;box-shadow:0 24px 60px rgba(0,0,0,.25);display:flex;flex-direction:column;overflow:hidden;transform-origin:bottom right;animation:hbcIn .18s ease-out}
  .hbc-panel[hidden]{display:none}
  @keyframes hbcIn{from{opacity:0;transform:scale(.96) translateY(8px)}to{opacity:1;transform:none}}
  .hbc-head{display:flex;align-items:center;gap:12px;padding:14px 14px 14px 16px;background:var(--c-navy);color:#fff}
  .hbc-head img{width:40px;height:40px;border-radius:50%;object-fit:cover;object-position:50% 20%;border:2px solid rgba(255,255,255,.3)}
  .hbc-head b{display:block;font-size:15px}
  .hbc-head span{font-size:12px;color:#c7cedd}
  .hbc-x{margin-left:auto;background:none;border:0;color:#fff;font-size:22px;cursor:pointer;width:36px;height:36px;border-radius:50%}
  .hbc-x:hover{background:rgba(255,255,255,.12)}
  .hbc-log{flex:1;overflow-y:auto;padding:16px;background:var(--c-soft);display:flex;flex-direction:column;gap:10px}
  .hbc-msg{max-width:88%;padding:11px 14px;border-radius:14px;font-size:14px;line-height:1.6;white-space:pre-line;word-break:keep-all;overflow-wrap:anywhere}
  .hbc-bot{background:#fff;border:1px solid var(--c-line);border-top-left-radius:4px;align-self:flex-start}
  .hbc-me{background:var(--c-navy);color:#fff;border-top-right-radius:4px;align-self:flex-end}
  .hbc-msg .hbc-q{display:block;font-weight:700;color:var(--c-navy);margin-bottom:4px}
  .hbc-msg a{color:var(--c-accent);font-weight:700}
  .hbc-chips{display:flex;flex-wrap:wrap;gap:6px;align-self:flex-start;max-width:100%}
  .hbc-chip{border:1px solid var(--c-line);background:#fff;color:var(--c-ink);border-radius:999px;padding:7px 12px;font-size:13px;font-family:inherit;cursor:pointer;text-align:left}
  .hbc-chip:hover{border-color:var(--c-navy)}
  .hbc-cta{display:flex;gap:6px;align-self:flex-start}
  .hbc-cta a{display:inline-flex;align-items:center;gap:4px;padding:8px 14px;border-radius:999px;font-size:13px;font-weight:700;text-decoration:none}
  .hbc-cta .p{background:var(--c-accent);color:#fff}
  .hbc-cta .s{background:#fff;border:1px solid var(--c-line);color:var(--c-ink)}
  .hbc-typing{align-self:flex-start;background:#fff;border:1px solid var(--c-line);border-radius:14px;padding:12px 14px;display:flex;gap:4px}
  .hbc-typing i{width:6px;height:6px;border-radius:50%;background:#aab;animation:hbcDot 1s infinite}
  .hbc-typing i:nth-child(2){animation-delay:.15s}.hbc-typing i:nth-child(3){animation-delay:.3s}
  @keyframes hbcDot{0%,80%,100%{opacity:.3}40%{opacity:1}}
  .hbc-form{display:flex;gap:8px;padding:12px;border-top:1px solid var(--c-line);background:#fff}
  .hbc-form input{flex:1;min-width:0;border:1px solid var(--c-line);border-radius:999px;padding:11px 16px;font-size:15px;font-family:inherit;outline:none}
  .hbc-form input:focus{border-color:var(--c-navy)}
  .hbc-form button{border:0;background:var(--c-accent);color:#fff;border-radius:999px;padding:0 16px;font-weight:700;font-family:inherit;font-size:14px;cursor:pointer}
  .hbc-note{font-size:11px;color:var(--c-muted);text-align:center;padding:0 12px 10px;background:#fff}
  @media (max-width:720px){
    .hbc-fab{bottom:68px;right:14px;height:52px;padding:0 16px 0 14px}
    .hbc-panel{right:0;left:0;bottom:0;width:auto;height:min(88vh,calc(100vh - 20px));border-radius:18px 18px 0 0}
  }
  @media (prefers-reduced-motion:reduce){.hbc-panel{animation:none}.hbc-typing i{animation:none}}
  `;

  function el(tag, attrs, ...kids) {
    const n = document.createElement(tag);
    for (const k in attrs || {}) {
      if (k === "class") n.className = attrs[k];
      else if (k.startsWith("on")) n.addEventListener(k.slice(2), attrs[k]);
      else n.setAttribute(k, attrs[k]);
    }
    kids.flat().forEach(c => c != null && n.append(c));
    return n;
  }

  /* 전화번호·이메일만 링크로 바꿔서 안전하게 표시 */
  function richText(text) {
    const frag = document.createDocumentFragment();
    const re = /(0\d{1,2}-\d{3,4}-\d{4})|([\w.+-]+@[\w-]+\.[\w.]+)/g;
    let last = 0, m;
    while ((m = re.exec(text))) {
      frag.append(text.slice(last, m.index));
      const href = m[1] ? "tel:" + m[1].replace(/-/g, "") : "mailto:" + m[2];
      frag.append(el("a", { href }, m[0]));
      last = m.index + m[0].length;
    }
    frag.append(text.slice(last));
    return frag;
  }

  function build() {
    const style = el("style", {}, css);
    document.head.append(style);

    const root = el("div", { class: "hbc" });
    const icon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/><path d="M8.5 11h.01M12 11h.01M15.5 11h.01"/></svg>';
    const fab = el("button", { class: "hbc-fab", type: "button", "aria-expanded": "false", "aria-controls": "hbc-panel" });
    fab.innerHTML = icon + "<span>상담봇</span>";

    const log = el("div", { class: "hbc-log", role: "log", "aria-live": "polite" });
    const input = el("input", { type: "text", placeholder: "예) 전세 8억 중개보수", "aria-label": "질문 입력", maxlength: "200", autocomplete: "off" });
    const form = el("form", { class: "hbc-form" }, input, el("button", { type: "submit" }, "보내기"));
    const close = el("button", { class: "hbc-x", type: "button", "aria-label": "상담봇 닫기" }, "×");
    const avatar = el("img", { src: OFFICE.avatar, alt: "" });
    avatar.addEventListener("error", () => avatar.remove());

    const panel = el("div", { class: "hbc-panel", id: "hbc-panel", role: "dialog", "aria-label": `${OFFICE.name} 상담봇`, hidden: "" },
      el("div", { class: "hbc-head" }, avatar,
        el("div", {}, el("b", {}, `${OFFICE.name} 상담봇`), el("span", {}, "자동 응답 · 정확한 내용은 대표에게 확인")),
        close),
      log,
      form,
      el("div", { class: "hbc-note" }, "상담봇 답변은 일반 안내이며 법률·세무 자문이 아닙니다.")
    );
    root.append(fab, panel);
    document.body.append(root);

    const scroll = () => { log.scrollTop = log.scrollHeight; };

    function addMe(text) { log.append(el("div", { class: "hbc-msg hbc-me" }, text)); scroll(); }
    function addBot(r) {
      const msg = el("div", { class: "hbc-msg hbc-bot" });
      if (r.title) msg.append(el("span", { class: "hbc-q" }, "Q. " + r.title));
      msg.append(richText(r.text));
      if (r.link) msg.append("\n", el("a", { href: r.link.href, onclick: () => { if (matchMedia("(max-width:720px)").matches) toggle(false); } }, r.link.label + " →"));
      log.append(msg);
      if (r.chips && r.chips.length) {
        log.append(el("div", { class: "hbc-chips" }, r.chips.map(c => el("button", { class: "hbc-chip", type: "button", onclick: () => ask(c) }, c))));
      }
      if (r.contact) {
        log.append(el("div", { class: "hbc-cta" },
          el("a", { class: "p", href: OFFICE.telHref }, "☎ " + OFFICE.tel),
          el("a", { class: "s", href: OFFICE.smsHref }, "문자 상담")));
      }
      scroll();
    }

    function ask(text, fixedId) {
      text = String(text).trim();
      if (!text) return;
      addMe(text);
      const typing = el("div", { class: "hbc-typing", "aria-hidden": "true" }, el("i"), el("i"), el("i"));
      log.append(typing); scroll();
      setTimeout(() => {
        typing.remove();
        const f = fixedId && FAQ.find(x => x.id === fixedId);
        addBot(f ? { text: cleanAnswer(f.a), title: f.q, contact: /확인해 주세요|문의해 주세요/.test(cleanAnswer(f.a)) } : reply(text));
      }, 380);
    }

    let started = false;
    function toggle(open) {
      panel.hidden = !open;
      fab.setAttribute("aria-expanded", String(open));
      if (open) {
        if (!started) {
          started = true;
          addBot({ text: `안녕하세요, ${OFFICE.name} 상담봇입니다.\n매매·전세·월세, 중개보수, 이촌동 재개발·재건축에 대해 물어보세요. 금액을 넣으면 중개보수 상한도 계산해 드립니다.` });
          log.append(el("div", { class: "hbc-chips" }, QUICK.map(q => el("button", { class: "hbc-chip", type: "button", onclick: () => q.id ? ask(q.label, q.id) : ask(q.send) }, q.label))));
        }
        input.focus();
      } else fab.focus();
    }

    fab.addEventListener("click", () => toggle(true));
    close.addEventListener("click", () => toggle(false));
    document.addEventListener("keydown", e => { if (e.key === "Escape" && !panel.hidden) toggle(false); });
    form.addEventListener("submit", e => { e.preventDefault(); const v = input.value; input.value = ""; ask(v); });

    window.HBChat = { open: () => toggle(true), close: () => toggle(false), reply };
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", build);
  else build();
})();

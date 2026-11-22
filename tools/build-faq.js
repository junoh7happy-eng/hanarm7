// faq.md → faq-data.js 변환 스크립트
// faq.md를 고친 뒤 홈페이지 폴더에서 실행:  node tools/build-faq.js
const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
const md = fs.readFileSync(path.join(root, "faq.md"), "utf8").replace(/\r\n/g, "\n");

const items = [];
let cat = "";
let cur = null;

for (const line of md.split("\n")) {
  const h = line.match(/^##\s+\d+\.\s+(.+)$/);
  if (h) { cat = h[1].trim(); continue; }
  const q = line.match(/^\*\*Q(\d+)\.\s+(.+?)\*\*\s*$/);
  if (q) {
    cur = { id: +q[1], cat, q: q[2].trim(), a: "" };
    items.push(cur);
    continue;
  }
  if (!cur) continue;
  if (/^(---|##)/.test(line)) { cur = null; continue; }
  if (line.trim()) cur.a += (cur.a ? " " : "") + line.trim();
}

const out =
  "// 자동 생성 파일입니다. 직접 고치지 말고 faq.md를 고친 뒤 `node tools/build-faq.js`를 실행하세요.\n" +
  "window.HB_FAQ = " + JSON.stringify(items, null, 1) + ";\n";
fs.writeFileSync(path.join(root, "faq-data.js"), out, "utf8");

const pending = items.filter(i => i.a.includes("〔확인")).map(i => "Q" + i.id);
console.log(`질문 ${items.length}개 변환 완료 → faq-data.js`);
if (pending.length) console.log(`〔확인〕이 남은 답변 ${pending.length}개 (챗봇은 사무소 문의로 안내): ${pending.join(", ")}`);

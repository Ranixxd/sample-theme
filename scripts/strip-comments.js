/* 배포 결과물(_site)의 html·css·js·svg·xml·robots.txt에서 주석을 걷어낸다.
   브라우저 개발자 도구로 누구나 소스를 볼 수 있어서, 작업 메모·배포 방식·서버 구조가 새지 않게 한다.
   원본은 phase4/.github/scripts/strip-comments.js다. 소스의 주석은 레포(비공개)에만 남고 사이트에는 한 줄도 나가지 않는다.
   라이선스 주석(/*! … 와 @license)만 남긴다.

   JS는 acorn으로 읽어 주석 자리만 도려낸다. 도려낸 뒤 토큰 줄을 원본과 견줘 한 개라도 다르면 멈춘다.
   못 읽는 스크립트가 있어도 멈춘다. 주석이 남은 채로 배포되느니 배포가 안 되는 편이 낫다.

   실행: NODE_PATH=<acorn이 깔린 node_modules> node scripts/strip-comments.js <_site 폴더> */
const fs = require("fs"), path = require("path");
const acorn = require("acorn");

const 뿌리 = process.argv[2];
if (!뿌리) { console.error("쓰는 법: strip-comments.js <폴더>"); process.exit(1); }

const 남길것 = (본문) => /^\/\*!/.test(본문) || /@license/i.test(본문);

/* 구간 [시작, 끝)을 뒤에서부터 도려낸다. 주석만 있던 줄은 줄째 지운다 */
function 도려내기(s, 구간들) {
  const 차례 = [...구간들].sort((a, b) => b[0] - a[0]);
  for (const [시작, 끝] of 차례) {
    const 줄머리 = s.lastIndexOf("\n", 시작 - 1) + 1;
    let 줄끝 = s.indexOf("\n", 끝);
    if (줄끝 < 0) 줄끝 = s.length;
    const 앞 = s.slice(줄머리, 시작), 뒤 = s.slice(끝, 줄끝);
    if (/^[ \t]*$/.test(앞) && /^[ \t\r]*$/.test(뒤)) {
      s = s.slice(0, 줄머리) + s.slice(Math.min(줄끝 + 1, s.length));
    } else {
      const 가운데 = s.slice(시작, 끝);
      s = s.slice(0, 시작) + (가운데.includes("\n") ? "\n" : " ") + s.slice(끝);
    }
  }
  return s;
}

function 읽기(코드, 주석들) {
  const 공통 = { ecmaVersion: "latest", allowHashBang: true, allowAwaitOutsideFunction: true, onComment: 주석들 };
  try { return acorn.parse(코드, { ...공통, sourceType: "module" }); }
  catch (e1) {
    주석들.length = 0;
    return acorn.parse(코드, { ...공통, sourceType: "script", allowReturnOutsideFunction: true });
  }
}

function 토큰줄(코드) {
  const 공통 = { ecmaVersion: "latest", allowHashBang: true, allowAwaitOutsideFunction: true };
  const 모으기 = (sourceType) => {
    const 줄 = [];
    for (const t of acorn.tokenizer(코드, { ...공통, sourceType, allowReturnOutsideFunction: sourceType === "script" })) {
      줄.push(JSON.stringify([t.type.label, t.value === undefined ? null : String(t.value)]));
    }
    return 줄;
  };
  try { return 모으기("module"); } catch { return 모으기("script"); }
}

function js(코드, 어디) {
  if (!/\/[\/*]/.test(코드)) return { 코드, n: 0 };
  const 주석들 = [];
  try { 읽기(코드, 주석들); }
  catch (e) { throw new Error(어디 + ": 스크립트를 못 읽었다 (" + e.message + ")"); }
  const 구간 = 주석들
    .filter((c) => !남길것(c.type === "Block" ? "/*" + c.value + "*/" : "//" + c.value))
    .map((c) => [c.start, c.end]);
  if (!구간.length) return { 코드, n: 0 };
  const 결과 = 도려내기(코드, 구간);
  const 전 = 토큰줄(코드), 후 = 토큰줄(결과);
  if (전.length !== 후.length || 전.some((t, i) => t !== 후[i])) {
    throw new Error(어디 + ": 주석을 걷은 뒤 코드가 달라졌다. 손으로 확인할 것");
  }
  return { 코드: 결과, n: 구간.length };
}

function css(코드) {
  const 구간 = [];
  for (let i = 0; i < 코드.length; i++) {
    const c = 코드[i];
    if (c === '"' || c === "'") {
      for (i++; i < 코드.length && 코드[i] !== c; i++) if (코드[i] === "\\") i++;
    } else if (c === "/" && 코드[i + 1] === "*") {
      const 끝 = 코드.indexOf("*/", i + 2);
      const 닫힘 = 끝 < 0 ? 코드.length : 끝 + 2;
      if (!남길것(코드.slice(i, 닫힘))) 구간.push([i, 닫힘]);
      i = 닫힘 - 1;
    }
  }
  return { 코드: 구간.length ? 도려내기(코드, 구간) : 코드, n: 구간.length };
}

const JS_타입 = /^\s*(|text\/javascript|application\/javascript|module)\s*$/i;

function html(코드, 어디) {
  const 블록 = /(<(script|style)\b([^>]*)>)([\s\S]*?)(<\/\2\s*>)/gi;
  let 결과 = "", 지난 = 0, n = 0, m;
  const 겉 = (조각) => {
    const 구간 = [];
    const 틀 = /<!--(?!\[if)[\s\S]*?-->/g;
    let k;
    while ((k = 틀.exec(조각))) 구간.push([k.index, k.index + k[0].length]);
    n += 구간.length;
    return 구간.length ? 도려내기(조각, 구간) : 조각;
  };
  while ((m = 블록.exec(코드))) {
    결과 += 겉(코드.slice(지난, m.index));
    const [, 여는, 이름, 속성, 본문, 닫는] = m;
    let 새본문 = 본문;
    if (이름.toLowerCase() === "style") {
      const r = css(본문); 새본문 = r.코드; n += r.n;
    } else {
      const 타입 = (속성.match(/\btype\s*=\s*["']?([^"'\s>]*)/i) || [, ""])[1];
      if (JS_타입.test(타입) && 본문.trim()) {
        const r = js(본문, 어디 + " 안 <script>"); 새본문 = r.코드; n += r.n;
      }
    }
    결과 += 여는 + 새본문 + 닫는;
    지난 = m.index + m[0].length;
  }
  결과 += 겉(코드.slice(지난));
  return { 코드: 결과, n };
}

function 로봇(코드) {
  const 줄들 = 코드.split("\n");
  const 남은 = 줄들.filter((l) => !/^\s*#/.test(l));
  return { 코드: 남은.join("\n"), n: 줄들.length - 남은.length };
}

const 처리 = { ".html": html, ".htm": html, ".svg": html, ".xml": html, ".css": css, ".js": js, ".mjs": js };

let 파일수 = 0, 걷은수 = 0;
const 실패 = [];
(function 훑기(d) {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name);
    if (e.isDirectory()) { 훑기(p); continue; }
    const f = e.name === "robots.txt" ? 로봇 : 처리[path.extname(e.name).toLowerCase()];
    if (!f) continue;
    const 원본 = fs.readFileSync(p, "utf8");
    try {
      const { 코드, n } = f(원본, path.relative(뿌리, p));
      if (n) { fs.writeFileSync(p, 코드); 파일수++; 걷은수 += n; }
    } catch (err) {
      실패.push(err.message);
    }
  }
})(뿌리);

if (실패.length) {
  console.error("주석을 못 걷은 파일이 있다. 배포를 멈춘다:\n  " + 실패.join("\n  "));
  process.exit(1);
}
console.log("주석 " + 걷은수 + "개를 걷었다(파일 " + 파일수 + "개)");

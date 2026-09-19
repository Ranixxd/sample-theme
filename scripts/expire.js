/* 틱톡 속 그 테마에서 올린 지 14일이 지난 칸과 파일을 지운다.

   매일 깃허브 Actions가 돌린다(.github/workflows/deploy.yml).
   이 스크립트는 파일만 고치고 지운다. 커밋·push·사이트에 올리기는 워크플로가 한다.
   설계: 테마 메이커 레포 docs/design/2026-09-18-sample-theme-expiry.md, 옮긴 경위는 2026-09-20-sample-theme-own-site.md

   실행: node scripts/expire.js [--today 2026-09-18] [--dry-run]
         (레포 루트에서. --today는 시험용. 없으면 한국 시각 오늘) */
const fs = require("fs");

const 기간 = 14;                                  // 일. 바꾸면 페이지 안내 문구도 함께 고친다
const HTML = "index.html";
const DIR = "files";
const 시험 = process.argv.includes("--dry-run");
const 인자 = process.argv.indexOf("--today");
const 오늘 = 인자 > 0 ? process.argv[인자 + 1]
  : new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);   // 한국 시각
if (!/^\d{4}-\d{2}-\d{2}$/.test(오늘)) { console.error("오늘 날짜 꼴이 틀렸다: " + 오늘); process.exit(1); }

const 날수 = (a, b) => Math.round((Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z")) / 864e5);

const 원래 = fs.readFileSync(HTML, "utf8");
const 줄바꿈 = 원래.includes("\r\n") ? "\r\n" : "\n";
const 여는 = '<ul class="tt-list">';
const 시작 = 원래.indexOf(여는);
const 끝 = 원래.indexOf("</ul>", 시작);
if (시작 < 0 || 끝 < 0) { console.error("tt-list 목록을 못 찾았다"); process.exit(1); }

const 안 = 원래.slice(시작 + 여는.length, 끝);
const 칸들 = 안.split(/(?=[ \t]*<li class="tt-item")/).filter(t => t.includes('class="tt-item"'));
const 앞머리 = 안.slice(0, 안.indexOf(칸들[0] || ""));      // <ul> 바로 뒤 줄바꿈

const 지울것 = [], 남길것 = [], 날짜없음 = [];
칸들.forEach(칸 => {
  const 이름 = (/<p class="tt-name">([^<]*)<\/p>/.exec(칸) || [])[1] || "(이름 없음)";
  const 날 = (/data-uploaded="(\d{4}-\d{2}-\d{2})"/.exec(칸) || [])[1];
  if (!날) { 날짜없음.push(이름); 남길것.push(칸); return; }    // 날짜 없는 칸은 지우지 않는다
  if (날수(날, 오늘) >= 기간) {
    const 파일 = [...칸.matchAll(/href="files\/([^"]+)"/g)].map(m => DIR + "/" + decodeURIComponent(m[1]));
    /* 링크 꼴이 바뀌어 파일을 못 찾으면 칸만 지우고 파일은 남는다. 그러면 링크 없는 파일이
       사이트에 계속 떠 있으니 멈춘다(2026-09-20 옮기며 한 번 그렇게 샜다) */
    if (파일.length !== 2) { console.error("칸에서 파일 링크 두 개를 못 찾았다: " + 이름); process.exit(1); }
    지울것.push({ 이름, 날, 파일 });
  } else 남길것.push(칸);
});

console.log("오늘 " + 오늘 + " / 칸 " + 칸들.length + "개 / 지울 것 " + 지울것.length + "개 / 남는 것 " + 남길것.length + "개");
지울것.forEach(x => console.log("  지움  " + x.날 + "  " + x.이름));
if (날짜없음.length) console.log("  날짜가 없어 남겨둠: " + 날짜없음.join(", "));

if (!지울것.length) { 끝냄(""); process.exit(0); }

const 새안 = 앞머리 + 남길것.join("");
const 새 = 원래.slice(0, 시작 + 여는.length) + 새안 + 원래.slice(끝);

/* 내기 전에 잰다: 충돌 표시, 남은 칸이 부르는 파일이 다 있는지 */
if (/^(<<<<<<<|>>>>>>>|=======)/m.test(새)) { console.error("충돌 표시가 있다. 멈춘다"); process.exit(1); }
const 지울파일 = new Set(지울것.flatMap(x => x.파일));
const 남은참조 = [...새.matchAll(/href="files\/([^"]+)"/g)].map(m => DIR + "/" + decodeURIComponent(m[1]));
const 없음 = 남은참조.filter(p => !fs.existsSync(p) || 지울파일.has(p));
if (없음.length) { console.error("남은 칸이 없는 파일을 부른다: " + 없음.join(", ")); process.exit(1); }
const 남은칸 = (새.match(/class="tt-item"/g) || []).length;
if (남은칸 !== 남길것.length) { console.error("남은 칸 수가 안 맞는다: " + 남은칸 + " vs " + 남길것.length); process.exit(1); }

if (시험) { console.log("[시험] 파일을 고치지 않았다"); 끝냄(지울것.map(x => x.이름).join(" / ")); process.exit(0); }

fs.writeFileSync(HTML, 새);
지울것.forEach(x => x.파일.forEach(p => { if (fs.existsSync(p)) fs.rmSync(p); else console.log("  이미 없음: " + p); }));
끝냄(지울것.map(x => x.이름).join(" / "));

function 끝냄(목록) {
  if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, "removed=" + 목록 + "\n");
}

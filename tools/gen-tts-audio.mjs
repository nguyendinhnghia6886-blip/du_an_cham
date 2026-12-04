#!/usr/bin/env node
/**
 * Tạo sẵn MP3 tiếng Việt cho lời đọc cố định trong cả hai bản đồ và các học liệu khác.
 * Dùng khi trình duyệt không có giọng vi-VN (vd. Chrome trên Linux).
 *
 * Cách chạy (cần Internet, chạy lại mỗi khi sửa lời thuyết minh trong presets.js):
 *     node tools/gen-tts-audio.mjs
 *
 * Kết quả: audio/vi/<hash>.mp3 (mỗi câu 1 file) và js/tts-manifest.js (danh sách câu đã có file).
 * Giọng đọc lấy từ dịch vụ đọc của Google Dịch (không chính thức).
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DIR = path.join(ROOT, 'audio', 'vi');
const MANIFEST = path.join(ROOT, 'js', 'tts-manifest.js');

// Nạp presets.js và tts-shared.js trong môi trường giả lập "window"
const sandbox = { window: {}, TextEncoder };
sandbox.globalThis = sandbox;
vm.createContext(sandbox);
for (const f of ['js/tts-shared.js', 'js/presets.js', 'js/vn-map-data.js', 'js/vn-narration.js',
  'js/vn34-map-data.js', 'js/vn34-narration.js', 'js/vn-map.js']) {
  vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), sandbox, { filename: f });
}
const PRESETS = sandbox.window.TouchAudioPresets;
const { splitSentences, hashText, normalize } = sandbox.window.TouchAudioTtsShared;

// ---- Thu thập mọi đoạn văn tiếng Việt mà ứng dụng có thể đọc (xem các lệnh speakText trong js/main.js) ----
const texts = ['Đã chuyển sang giọng đọc Tiếng Việt.'];
texts.push(...sandbox.window.TouchAudioVnMap.speech());
for (const p of Object.values(PRESETS)) {
  if (p.a4) continue; // Hai học liệu bản đồ Việt Nam đã liệt kê ở trên.
  if (p.summary_vi) texts.push(p.summary_vi);
  const pois = p.pois || [];
  if (pois[0]) texts.push(`Đã nạp học liệu: ${p.title}. ${pois[0].description_vi}`);
  for (const poi of pois) if (poi.description_vi) texts.push(poi.description_vi);
}

const sentences = new Map();
for (const t of texts) for (const s of splitSentences(t)) sentences.set(hashText(s), s);

// Dịch vụ đọc giới hạn ~200 ký tự/lần -> cắt nhỏ câu dài rồi nối các đoạn MP3
function chunk(text, maxLen = 180) {
  const parts = [];
  let rest = normalize(text);
  while (rest.length > maxLen) {
    let cut = rest.lastIndexOf(', ', maxLen);
    if (cut <= 0) cut = rest.lastIndexOf(' ', maxLen);
    if (cut <= 0) cut = maxLen;
    parts.push(rest.slice(0, cut + 1).trim());
    rest = rest.slice(cut + 1).trim();
  }
  if (rest) parts.push(rest);
  return parts;
}

async function fetchMp3(text) {
  const url =
    'https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=vi&q=' + encodeURIComponent(text);
  for (let attempt = 1; attempt <= 3; attempt++) {
    const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } });
    const type = res.headers.get('content-type') || '';
    if (res.ok && type.includes('audio')) return Buffer.from(await res.arrayBuffer());
    await new Promise(r => setTimeout(r, 1500 * attempt));
  }
  throw new Error('Không tải được giọng đọc cho: ' + text);
}

fs.mkdirSync(OUT_DIR, { recursive: true });
const keep = new Set();
let created = 0;
for (const [key, sentence] of sentences) {
  keep.add(key);
  const file = path.join(OUT_DIR, `${key}.mp3`);
  if (fs.existsSync(file)) continue;
  const buffers = [];
  for (const part of chunk(sentence)) {
    buffers.push(await fetchMp3(part));
    await new Promise(r => setTimeout(r, 300));
  }
  fs.writeFileSync(file, Buffer.concat(buffers));
  created++;
  console.log(`+ ${key}.mp3  ${sentence.slice(0, 70)}`);
}

// Xóa file của những câu không còn dùng
for (const f of fs.readdirSync(OUT_DIR)) {
  if (f.endsWith('.mp3') && !keep.has(f.slice(0, -4))) fs.unlinkSync(path.join(OUT_DIR, f));
}

const entries = [...sentences].sort(([a], [b]) => a.localeCompare(b));
const body = entries.map(([k, s]) => `  '${k}': ${JSON.stringify(s)}`).join(',\n');
fs.writeFileSync(
  MANIFEST,
  `// TỰ ĐỘNG TẠO bởi tools/gen-tts-audio.mjs — không sửa tay.\n` +
    `// Mỗi khóa là tên file audio/vi/<khóa>.mp3, giá trị là câu được đọc.\n` +
    `window.TouchAudioTtsManifest = {\n${body}\n};\n`
);
console.log(`Xong: ${sentences.size} câu (${created} file mới) -> audio/vi/, js/tts-manifest.js`);

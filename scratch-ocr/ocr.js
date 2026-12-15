const { createWorker } = require('tesseract.js');
const fs = require('fs');
const path = require('path');

const dir = 'E:\\Downloads\\NexDesk\\Screenshots source files';
const files = fs.readdirSync(dir).filter(f => /\.(png|jpe?g|webp)$/i.test(f)).sort();

(async () => {
  const worker = await createWorker('eng', 1, {
    logger: m => { if (m.status === 'recognizing text') process.stdout.write(`\r${m.progress.toFixed(1)}%`); },
  });
  const out = [];
  for (const f of files) {
    const p = path.join(dir, f);
    process.stdout.write(`\n=== OCR ${f} ===\n`);
    const { data } = await worker.recognize(p);
    out.push(`\n\n########## FILE: ${f} ##########\n${data.text}`);
    process.stdout.write(`\n[${data.text.length} chars]\n`);
  }
  fs.writeFileSync(path.join(__dirname, 'ocr-results.txt'), out.join(''));
  await worker.terminate();
  process.stdout.write('\nDone. Results in scratch-ocr/ocr-results.txt\n');
})().catch(e => { console.error(e); process.exit(1); });

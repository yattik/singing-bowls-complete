#!/usr/bin/env node
/**
 * Normalise a batch of client-supplied product media into the shape the
 * catalogue expects, writing into `Singing bowls website/src/assets/Bowls data/`.
 *
 * Client media arrives straight off a phone: HEIC photos, QuickTime (.mov) video,
 * M4A audio, and ~40% of files with no extension at all. None of that is reliably
 * playable in a browser, and the importer's allow-list drops most of it. This script
 * fixes all of that in one pass:
 *
 *   - classifies every file by CONTENT (`file --mime-type`), never by filename, so
 *     mislabelled files (a .png that is really a QuickTime video) land correctly
 *   - HEIC -> JPEG (sips), M4A -> MP3 (ffmpeg), MOV -> MP4 H.264/AAC (ffmpeg)
 *   - PNG/JPEG/MP3/MP4 are passed through untouched, except oversized MP4s which
 *     are re-encoded so they stay under the upload cap
 *   - renames to a deterministic scheme: "<folder> photo N.jpg", "<folder>.mp3",
 *     "<folder>.mp4" (second video becomes "<folder> 2.mp4")
 *   - trims stray leading/trailing whitespace from folder names so the resulting
 *     media URLs / S3 keys are clean
 *
 * Photo order is preserved from the original "photo N" / "(N)" naming so the first
 * image stays the primary one.
 *
 * Non-destructive: reads SOURCE_DIR, writes DEST_DIR, never modifies the input.
 * Idempotent: an output file that is newer than its input is skipped unless --force.
 *
 * Usage:
 *   node scripts/normalize-new-product-media.js [--dry-run] [--force] [--jobs=4]
 *     [--source="<abs path>"] [--dest="<abs path>"]
 */

const fs = require('fs');
const path = require('path');
const { execFile, execFileSync } = require('child_process');

const REPO_ROOT = path.resolve(__dirname, '../..');
const args = process.argv.slice(2);
const flag = (name) => args.includes(`--${name}`);
const opt = (name, fallback) => {
  const hit = args.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : fallback;
};

const DRY_RUN = flag('dry-run');
const FORCE = flag('force');
const JOBS = Math.max(1, parseInt(opt('jobs', '4'), 10) || 4);
const SOURCE_DIR = opt('source', path.join(REPO_ROOT, 'New products/Bols for Go Live-2'));
const DEST_DIR = opt('dest', path.join(REPO_ROOT, 'Singing bowls website/src/assets/Bowls data'));

/** MP4s larger than this get re-encoded (admin upload cap defaults to 100 MB). */
const MP4_REENCODE_OVER_MB = 40;

/**
 * Longest edge, in pixels, for a published product photo. The client's phone photos
 * are 4032px / ~2 MB of HEIC, which decode to 3-4 MB of JPEG — far more than a web
 * gallery needs. 2200px still allows a sharp 2x-retina zoom while cutting each file
 * to a few hundred KB. Images already smaller than this are never upscaled.
 */
const IMAGE_MAX_EDGE = 2200;

/** JPEG quality for published photos. */
const IMAGE_QUALITY = 80;

/**
 * MP3 bitrate for the bowl sound samples. The source M4A files are ~68 kbps, so
 * 128 kbps is already transparent — encoding higher just inflates the file.
 */
const AUDIO_BITRATE = '128k';

// ─── helpers ────────────────────────────────────────────────────────────────

function mimeOf(file) {
  try {
    return execFileSync('file', ['-b', '--mime-type', file], { encoding: 'utf8' }).trim();
  } catch {
    return 'application/octet-stream';
  }
}

function kindOf(mime) {
  if (mime.startsWith('image/')) return 'image';
  if (mime.startsWith('audio/')) return 'audio';
  if (mime.startsWith('video/')) return 'video';
  return 'other';
}

/**
 * Sort key that recovers the intended photo order from the original filename.
 * "... photo 2" -> [2,0]; "... photo 1(3)" -> [1,3]; no "photo" at all -> [0,0]
 * so a folder-named cover image sorts first.
 */
function orderKey(name) {
  const lower = name.toLowerCase();
  const photo = lower.match(/photo\s*(\d+)/);
  const paren = lower.match(/\((\d+)\)/);
  return [photo ? parseInt(photo[1], 10) : 0, paren ? parseInt(paren[1], 10) : 0];
}

function bySortKey(a, b) {
  const ka = orderKey(a.name);
  const kb = orderKey(b.name);
  return ka[0] - kb[0] || ka[1] - kb[1] || a.name.localeCompare(b.name);
}

function run(cmd, cmdArgs) {
  return new Promise((resolve, reject) => {
    execFile(cmd, cmdArgs, { maxBuffer: 1 << 26 }, (err) => (err ? reject(err) : resolve()));
  });
}

function upToDate(src, dest) {
  if (FORCE || !fs.existsSync(dest)) return false;
  try {
    return fs.statSync(dest).mtimeMs >= fs.statSync(src).mtimeMs && fs.statSync(dest).size > 0;
  } catch {
    return false;
  }
}

const mb = (bytes) => +(bytes / 1048576).toFixed(2);

// ─── conversion tasks ───────────────────────────────────────────────────────

function longestEdge(file) {
  try {
    const out = execFileSync('sips', ['-g', 'pixelWidth', '-g', 'pixelHeight', file], { encoding: 'utf8' });
    const w = +(out.match(/pixelWidth:\s*(\d+)/) || [])[1] || 0;
    const h = +(out.match(/pixelHeight:\s*(\d+)/) || [])[1] || 0;
    return Math.max(w, h);
  } catch {
    return 0;
  }
}

/**
 * Every published photo becomes a JPEG so the catalogue has one uniform image
 * format, downscaled only if it exceeds IMAGE_MAX_EDGE.
 */
async function convertImage(src, dest, mime) {
  const edge = longestEdge(src);
  const resize = edge > IMAGE_MAX_EDGE ? ['-Z', String(IMAGE_MAX_EDGE)] : [];
  await run('sips', [
    '-s', 'format', 'jpeg',
    '-s', 'formatOptions', String(IMAGE_QUALITY),
    ...resize,
    src, '--out', dest,
  ]);
  const from = mime.replace('image/', '');
  return `${from}->jpg${resize.length ? ` @${IMAGE_MAX_EDGE}px` : ''}`;
}

async function convertAudio(src, dest, mime) {
  await run('ffmpeg', [
    '-y', '-loglevel', 'error', '-i', src,
    '-vn', '-c:a', 'libmp3lame', '-b:a', AUDIO_BITRATE,
    dest,
  ]);
  return mime === 'audio/mpeg' ? 'mp3->mp3' : 'audio->mp3';
}

async function convertVideo(src, dest, mime) {
  const sizeMb = mb(fs.statSync(src).size);
  if (mime === 'video/mp4' && sizeMb <= MP4_REENCODE_OVER_MB) {
    fs.copyFileSync(src, dest);
    return 'copy';
  }
  await run('ffmpeg', [
    '-y', '-loglevel', 'error',
    '-i', src,
    '-vf', "scale='min(1280,iw)':-2",
    '-c:v', 'libx264', '-crf', '25', '-preset', 'veryfast', '-pix_fmt', 'yuv420p',
    '-c:a', 'aac', '-b:a', '128k',
    '-movflags', '+faststart',
    dest,
  ]);
  return sizeMb > MP4_REENCODE_OVER_MB ? 'video->mp4 (compressed)' : 'video->mp4';
}

// ─── plan ───────────────────────────────────────────────────────────────────

function buildPlan() {
  if (!fs.existsSync(SOURCE_DIR)) {
    throw new Error(`Source folder not found: ${SOURCE_DIR}`);
  }
  const folders = fs
    .readdirSync(SOURCE_DIR, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name);

  const plan = [];
  const warnings = [];

  for (const folder of folders) {
    const base = folder.trim().replace(/\s+/g, ' ');
    if (base !== folder) warnings.push(`folder name normalised: ${JSON.stringify(folder)} -> ${JSON.stringify(base)}`);

    const srcDir = path.join(SOURCE_DIR, folder);
    const destDir = path.join(DEST_DIR, base);

    const files = fs
      .readdirSync(srcDir)
      .filter((n) => !n.startsWith('.'))
      .map((name) => {
        const full = path.join(srcDir, name);
        const mime = mimeOf(full);
        return { name, full, mime, kind: kindOf(mime), size: fs.statSync(full).size };
      });

    const other = files.filter((f) => f.kind === 'other');
    other.forEach((f) => warnings.push(`SKIPPED (not image/audio/video): ${base}/${f.name} [${f.mime}]`));

    // Flag files whose name disagrees with their content — they are handled
    // correctly (we classify by content) but worth surfacing.
    files.forEach((f) => {
      if (/photo/i.test(f.name) && f.kind !== 'image') {
        warnings.push(`name/content mismatch: ${base}/${f.name} is named "photo" but is ${f.mime} -> filed as ${f.kind}`);
      }
      const ext = path.extname(f.name).toLowerCase();
      if (['.png', '.jpg', '.jpeg'].includes(ext) && f.kind !== 'image') {
        warnings.push(`name/content mismatch: ${base}/${f.name} has ${ext} but is ${f.mime} -> filed as ${f.kind}`);
      }
      if (!ext) warnings.push(`no file extension: ${base}/${f.name} [${f.mime}] -> filed as ${f.kind}`);
    });

    const images = files.filter((f) => f.kind === 'image').sort(bySortKey);
    const audios = files.filter((f) => f.kind === 'audio').sort(bySortKey);
    const videos = files.filter((f) => f.kind === 'video').sort(bySortKey);

    if (!images.length) warnings.push(`NO IMAGES: ${base}`);
    if (!audios.length) warnings.push(`no audio: ${base}`);
    if (!videos.length) warnings.push(`no video: ${base}`);

    const tasks = [];
    images.forEach((f, i) => {
      tasks.push({ kind: 'image', src: f.full, srcName: f.name, mime: f.mime, size: f.size, out: `${base} photo ${i + 1}.jpg` });
    });
    audios.forEach((f, i) => {
      tasks.push({ kind: 'audio', src: f.full, srcName: f.name, mime: f.mime, size: f.size, out: `${base}${i === 0 ? '' : ` ${i + 1}`}.mp3` });
    });
    videos.forEach((f, i) => {
      tasks.push({ kind: 'video', src: f.full, srcName: f.name, mime: f.mime, size: f.size, out: `${base}${i === 0 ? '' : ` ${i + 1}`}.mp4` });
    });

    plan.push({ folder, base, destDir, tasks });
  }

  return { plan, warnings };
}

// ─── main ───────────────────────────────────────────────────────────────────

async function main() {
  console.log('Normalising product media');
  console.log(`  source: ${SOURCE_DIR}`);
  console.log(`  dest  : ${DEST_DIR}`);
  console.log(`  mode  : ${DRY_RUN ? 'DRY RUN (nothing written)' : 'WRITE'}${FORCE ? ' --force' : ''}  jobs=${JOBS}\n`);

  const { plan, warnings } = buildPlan();
  const allTasks = plan.flatMap((p) => p.tasks.map((t) => ({ ...t, destDir: p.destDir, base: p.base })));

  const counts = allTasks.reduce((acc, t) => ((acc[t.kind] = (acc[t.kind] || 0) + 1), acc), {});
  console.log(`${plan.length} folders, ${allTasks.length} files to process`);
  console.log(`  images=${counts.image || 0} audio=${counts.audio || 0} video=${counts.video || 0}\n`);

  if (warnings.length) {
    console.log(`--- ${warnings.length} notes -------------------------------------------`);
    warnings.forEach((w) => console.log(`  ${w}`));
    console.log('');
  }

  if (DRY_RUN) {
    for (const p of plan) {
      console.log(`[${p.base}]`);
      p.tasks.forEach((t) => console.log(`   ${t.kind.padEnd(5)} ${String(mb(t.size)).padStart(7)}MB  ${t.srcName}\n         -> ${t.out}`));
    }
    console.log('\nDry run complete. Re-run without --dry-run to write.');
    return;
  }

  plan.forEach((p) => fs.mkdirSync(p.destDir, { recursive: true }));

  let done = 0;
  let skipped = 0;
  let failed = 0;
  const started = Date.now();
  const queue = allTasks.slice();

  async function worker(id) {
    while (queue.length) {
      const t = queue.shift();
      const dest = path.join(t.destDir, t.out);
      const label = `${t.base}/${t.out}`;
      if (upToDate(t.src, dest)) {
        skipped++;
        done++;
        continue;
      }
      try {
        const tmp = `${dest}.tmp${path.extname(dest)}`;
        let how;
        if (t.kind === 'image') how = await convertImage(t.src, tmp, t.mime);
        else if (t.kind === 'audio') how = await convertAudio(t.src, tmp, t.mime);
        else how = await convertVideo(t.src, tmp, t.mime);
        fs.renameSync(tmp, dest);
        done++;
        const outMb = mb(fs.statSync(dest).size);
        console.log(`  [${String(done).padStart(3)}/${allTasks.length}] ${how.padEnd(24)} ${String(mb(t.size)).padStart(7)}MB -> ${String(outMb).padStart(7)}MB  ${label}`);
      } catch (err) {
        failed++;
        done++;
        console.error(`  [${String(done).padStart(3)}/${allTasks.length}] FAILED ${label}: ${err.message.split('\n')[0]}`);
      }
    }
  }

  await Promise.all(Array.from({ length: JOBS }, (_, i) => worker(i)));

  const elapsed = ((Date.now() - started) / 1000).toFixed(0);
  console.log(`\nDone in ${elapsed}s — ${allTasks.length - failed - skipped} converted, ${skipped} already up to date, ${failed} failed.`);

  let outBytes = 0;
  for (const p of plan) {
    if (!fs.existsSync(p.destDir)) continue;
    for (const f of fs.readdirSync(p.destDir)) {
      const fp = path.join(p.destDir, f);
      if (fs.statSync(fp).isFile()) outBytes += fs.statSync(fp).size;
    }
  }
  console.log(`Output size: ${(outBytes / 1073741824).toFixed(2)} GB across ${plan.length} folders.`);
  if (failed) process.exitCode = 1;
}

main().catch((err) => {
  console.error('normalize-new-product-media failed:', err.message);
  process.exit(1);
});

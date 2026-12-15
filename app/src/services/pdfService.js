const fs = require('fs/promises');
const path = require('path');
const { execFile } = require('child_process');
const { promisify } = require('util');
const { PDFDocument } = require('pdf-lib');
const env = require('../config/env');

const execFileAsync = promisify(execFile);

/**
 * Ejecuta Ghostscript con un perfil específico (/ebook o /screen).
 */
async function runGhostscript(inputPath, outputPath, preset) {
  await execFileAsync(
    env.gsBin,
    [
      '-sDEVICE=pdfwrite',
      '-dCompatibilityLevel=1.4',
      `-dPDFSETTINGS=${preset}`,
      '-dNOPAUSE',
      '-dQUIET',
      '-dBATCH',
      `-sOutputFile=${outputPath}`,
      inputPath
    ],
    { timeout: 60000 }
  );
  const stat = await fs.stat(outputPath);
  return stat.size;
}

/**
 * Optimiza un archivo PDF usando Ghostscript con argumentos seguros (sin shell).
 * Intenta primero /ebook (150 DPI); si sigue pesado (> 10 MB) o no redujo en PDFs > 5 MB,
 * intenta una segunda pasada con /screen (72 DPI). Conserva el original si ninguno es menor.
 */
async function optimizePdf(inputPath, docsDir, basePrefixedName) {
  const outputPath = path.join(docsDir, `${basePrefixedName}.pdf`);
  const tmpEbook = path.join(docsDir, `${basePrefixedName}.ebook.tmp.pdf`);
  const tmpScreen = path.join(docsDir, `${basePrefixedName}.screen.tmp.pdf`);

  const originalStat = await fs.stat(inputPath);
  let bestPath = null;
  let bestSize = originalStat.size;

  try {
    const skipEbook = originalStat.size > 12 * 1024 * 1024;

    if (!skipEbook) {
      try {
        const ebookSize = await runGhostscript(inputPath, tmpEbook, '/ebook');
        if (ebookSize > 0 && ebookSize < bestSize) {
          bestPath = tmpEbook;
          bestSize = ebookSize;
        }
      } catch (err) {
        console.warn(`[PDF] Ghostscript /ebook falló (${err.code || err.message}).`);
      }
    }

    const needsStrongerCompression =
      skipEbook ||
      bestSize > 10 * 1024 * 1024 ||
      (!bestPath && originalStat.size > 5 * 1024 * 1024);

    if (needsStrongerCompression) {
      try {
        const screenSize = await runGhostscript(inputPath, tmpScreen, '/screen');
        if (screenSize > 0 && screenSize < bestSize) {
          bestPath = tmpScreen;
          bestSize = screenSize;
        }
      } catch (err) {
        console.warn(`[PDF] Ghostscript /screen falló (${err.code || err.message}).`);
      }
    }

    if (bestPath) {
      await fs.rename(bestPath, outputPath);
    } else {
      await fs.copyFile(inputPath, outputPath);
    }
  } finally {
    await fs.unlink(tmpEbook).catch(() => {});
    await fs.unlink(tmpScreen).catch(() => {});
  }

  const finalStat = await fs.stat(outputPath);
  return {
    pdfPath: outputPath,
    optimizedBytes: finalStat.size
  };
}

/**
 * Une múltiples archivos PDF en el orden exacto entregado y guarda el resultado.
 */
async function mergePdfs(pdfAbsolutePaths, outputAbsolutePath) {
  const mergedPdf = await PDFDocument.create();

  for (const pdfPath of pdfAbsolutePaths) {
    const fileBytes = await fs.readFile(pdfPath);
    const sourcePdf = await PDFDocument.load(fileBytes, { ignoreEncryption: true });
    const indices = sourcePdf.getPageIndices();
    const copiedPages = await mergedPdf.copyPages(sourcePdf, indices);
    for (const page of copiedPages) {
      mergedPdf.addPage(page);
    }
  }

  const mergedBytes = await mergedPdf.save();
  await fs.writeFile(outputAbsolutePath, mergedBytes);
  const stat = await fs.stat(outputAbsolutePath);
  return stat.size;
}

/**
 * Ejecuta tareas asíncronas con un límite máximo de concurrencia.
 */
async function processWithConcurrency(items, concurrency, worker) {
  const results = new Array(items.length);
  let currentIndex = 0;

  async function runNext() {
    while (currentIndex < items.length) {
      const idx = currentIndex++;
      results[idx] = await worker(items[idx], idx);
    }
  }

  const workers = Array.from({ length: Math.min(concurrency, items.length) }, () => runNext());
  await Promise.all(workers);
  return results;
}

module.exports = {
  optimizePdf,
  mergePdfs,
  processWithConcurrency
};

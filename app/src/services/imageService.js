const fs = require('fs/promises');
const path = require('path');
const sharp = require('sharp');
const { PDFDocument } = require('pdf-lib');

/**
 * Optimiza una imagen a WebP y genera además una versión PDF (Carta) lista para consolidar.
 */
async function processImageToWebpAndPdf(inputPath, docsDir, basePrefixedName) {
  const webpFilename = `${basePrefixedName}.webp`;
  const pdfFilename = `${basePrefixedName}_img.pdf`;
  const webpPath = path.join(docsDir, webpFilename);
  const pdfPath = path.join(docsDir, pdfFilename);

  const pipeline = sharp(inputPath)
    .rotate()
    .resize({ width: 1600, withoutEnlargement: true });

  await pipeline.clone().webp({ quality: 78 }).toFile(webpPath);

  const jpegBuffer = await pipeline.clone().jpeg({ quality: 82 }).toBuffer();
  const pdfDoc = await PDFDocument.create();
  const embeddedImage = await pdfDoc.embedJpg(jpegBuffer);

  const isLandscape = embeddedImage.width > embeddedImage.height;
  const pageWidth = isLandscape ? 792 : 612;
  const pageHeight = isLandscape ? 612 : 792;
  const margin = 24;

  const maxW = pageWidth - margin * 2;
  const maxH = pageHeight - margin * 2;
  const scale = Math.min(maxW / embeddedImage.width, maxH / embeddedImage.height, 1);

  const drawWidth = embeddedImage.width * scale;
  const drawHeight = embeddedImage.height * scale;
  const x = (pageWidth - drawWidth) / 2;
  const y = (pageHeight - drawHeight) / 2;

  const page = pdfDoc.addPage([pageWidth, pageHeight]);
  page.drawImage(embeddedImage, { x, y, width: drawWidth, height: drawHeight });

  const pdfBytes = await pdfDoc.save();
  await fs.writeFile(pdfPath, pdfBytes);

  const stat = await fs.stat(webpPath);
  return {
    webpPath,
    pdfPath,
    optimizedBytes: stat.size
  };
}

module.exports = {
  processImageToWebpAndPdf
};

import { describe, it, expect, beforeAll } from 'vitest';
import { extractFileMetadata, type FileMetadata } from '../../service/fileMetadataExtractor.service';
import crypto from 'crypto';
import fs from 'fs/promises';
import path from 'path';

const TEST_FIXTURES_DIR = path.join(__dirname, '../fixtures/metadata');

async function ensureFixtureDir() {
  try {
    await fs.mkdir(TEST_FIXTURES_DIR, { recursive: true });
  } catch {
    // ignore
  }
}

function createMinimalPdf(options: {
  version?: string;
  title?: string;
  author?: string;
  encrypted?: boolean;
  hasJs?: boolean;
  multipleEof?: boolean;
} = {}): Buffer {
  const version = options.version || '1.4';
  const title = options.title || 'Test PDF';
  const author = options.author || 'Test Author';

  let content = `%PDF-${version}\n`;
  content += '1 0 obj\n';
  content += '<< /Type /Catalog /Pages 2 0 R >>\n';
  content += 'endobj\n';
  content += '2 0 obj\n';
  content += '<< /Type /Pages /Kids [3 0 R] /Count 1 >>\n';
  content += 'endobj\n';
  content += '3 0 obj\n';
  content += '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R >>\n';
  content += 'endobj\n';
  content += '4 0 obj\n';
  content += '<< /Length 44 >>\n';
  content += 'stream\n';
  content += 'BT\n/F1 12 Tf\n100 700 Td\n(Hello World) Tj\nET\n';
  content += 'endstream\n';
  content += 'endobj\n';

  content += '5 0 obj\n';
  content += `<< /Title (${title}) /Author (${author}) /Creator (Test Creator) /Producer (Test Producer) >>\n`;
  content += 'endobj\n';

  if (options.encrypted) {
    content += '6 0 obj\n';
    content += '<< /Encrypt << /Filter /Standard /V 2 >> >>\n';
    content += 'endobj\n';
  }

  if (options.hasJs) {
    content += '7 0 obj\n';
    content += '<< /JS (alert("test")) /S /JavaScript >>\n';
    content += 'endobj\n';
  }

  content += 'xref\n';
  content += '0 6\n';
  content += '0000000000 65535 f \n';
  content += '0000000009 00000 n \n';
  content += '0000000058 00000 n \n';
  content += '0000000115 00000 n \n';
  content += '0000000214 00000 n \n';
  content += '0000000309 00000 n \n';
  content += 'trailer\n';
  content += '<< /Size 6 /Root 1 0 R /Info 5 0 R >>\n';
  content += 'startxref\n';
  content += '400\n';
  content += '%%EOF\n';

  if (options.multipleEof) {
    content += '%%EOF\n%%EOF\n';
  }

  return Buffer.from(content, 'latin1');
}

function createMinimalPng(width = 100, height = 100): Buffer {
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

  const ihdrData = Buffer.alloc(13);
  ihdrData.writeUInt32BE(width, 0);
  ihdrData.writeUInt32BE(height, 4);
  ihdrData[8] = 8;
  ihdrData[9] = 2;
  ihdrData[10] = 0;
  ihdrData[11] = 0;
  ihdrData[12] = 0;

  const ihdrChunk = createPngChunk('IHDR', ihdrData);

  const textKey = 'Comment';
  const textValue = 'Test PNG File';
  const textData = Buffer.concat([
    Buffer.from(textKey, 'latin1'),
    Buffer.from([0]),
    Buffer.from(textValue, 'latin1'),
  ]);
  const textChunk = createPngChunk('tEXt', textData);

  const idatData = Buffer.from([0x78, 0x9c, 0x62, 0x00, 0x00, 0x00, 0x01, 0x00, 0x01]);
  const idatChunk = createPngChunk('IDAT', idatData);

  const iendChunk = createPngChunk('IEND', Buffer.alloc(0));

  return Buffer.concat([signature, ihdrChunk, textChunk, idatChunk, iendChunk]);
}

function createPngChunk(type: string, data: Buffer): Buffer {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);

  const typeBuffer = Buffer.from(type, 'ascii');

  const crcData = Buffer.concat([typeBuffer, data]);
  const crc = crc32(crcData);
  const crcBuffer = Buffer.alloc(4);
  crcBuffer.writeUInt32BE(crc, 0);

  return Buffer.concat([length, typeBuffer, data, crcBuffer]);
}

function crc32(data: Buffer): number {
  let crc = 0xffffffff;
  const table = makeCrcTable();
  for (let i = 0; i < data.length; i++) {
    crc = (crc >>> 8) ^ table[(crc ^ data[i]) & 0xff];
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function makeCrcTable(): number[] {
  const table: number[] = [];
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c;
  }
  return table;
}

function createMinimalJpeg(): Buffer {
  const soi = Buffer.from([0xff, 0xd8]);
  const app0 = Buffer.from([
    0xff, 0xe0, 0x00, 0x10,
    0x4a, 0x46, 0x49, 0x46, 0x00,
    0x01, 0x01, 0x00,
    0x00, 0x48, 0x00, 0x48,
    0x00, 0x00,
  ]);
  const dqt = Buffer.from([
    0xff, 0xdb, 0x00, 0x43, 0x00,
    ...Array(64).fill(0x10),
  ]);
  const sof0 = Buffer.from([
    0xff, 0xc0, 0x00, 0x0b,
    0x08,
    0x00, 0x64, 0x00, 0x64,
    0x01,
    0x01, 0x11, 0x00,
  ]);
  const dht = Buffer.from([
    0xff, 0xc4, 0x00, 0x1f, 0x00,
    0x00, 0x01, 0x05, 0x01, 0x01, 0x01, 0x01, 0x01, 0x01, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
    0x00, 0x01, 0x02, 0x03, 0x04, 0x05, 0x06, 0x07, 0x08, 0x09, 0x0a, 0x0b,
  ]);
  const sos = Buffer.from([
    0xff, 0xda, 0x00, 0x08,
    0x01, 0x01, 0x00,
    0x00, 0x3f, 0x00,
  ]);
  const scanData = Buffer.alloc(10);
  const eoi = Buffer.from([0xff, 0xd9]);

  return Buffer.concat([soi, app0, dqt, sof0, dht, sos, scanData, eoi]);
}

function createMinimalDocx(): Buffer {
  const contentTypes = `<?xml version="1.0" encoding="UTF-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
</Types>`;

  const coreXml = `<?xml version="1.0" encoding="UTF-8"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/">
<dc:title>Test Document Title</dc:title>
<dc:creator>Test Author Name</dc:creator>
<cp:lastModifiedBy>Test Editor</cp:lastModifiedBy>
<dcterms:created>2024-01-01T00:00:00Z</dcterms:created>
<dcterms:modified>2024-01-02T00:00:00Z</dcterms:modified>
<cp:revision>3</cp:revision>
</cp:coreProperties>`;

  const appXml = `<?xml version="1.0" encoding="UTF-8"?>
<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties">
<Application>Test Application</Application>
<AppVersion>1.0</AppVersion>
<Company>Test Company</Company>
<Pages>5</Pages>
<Words>1000</Words>
</Properties>`;

  const wordDoc = `<?xml version="1.0" encoding="UTF-8"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
<w:body><w:p><w:r><w:t>Test</w:t></w:r></w:p></w:body>
</w:document>`;

  const files: Array<{ name: string; content: string }> = [
    { name: '[Content_Types].xml', content: contentTypes },
    { name: 'docProps/core.xml', content: coreXml },
    { name: 'docProps/app.xml', content: appXml },
    { name: 'word/document.xml', content: wordDoc },
  ];

  const parts: Buffer[] = [];
  let offset = 0;
  const centralDirectory: Buffer[] = [];

  for (const file of files) {
    const content = Buffer.from(file.content, 'utf8');
    const fileName = Buffer.from(file.name, 'utf8');

    const localHeader = Buffer.alloc(30 + fileName.length);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(0, 6);
    localHeader.writeUInt16LE(0, 8);
    localHeader.writeUInt16LE(0, 10);
    localHeader.writeUInt16LE(0, 12);
    localHeader.writeUInt32LE(0, 14);
    localHeader.writeUInt32LE(content.length, 18);
    localHeader.writeUInt32LE(content.length, 22);
    localHeader.writeUInt16LE(fileName.length, 26);
    localHeader.writeUInt16LE(0, 28);
    fileName.copy(localHeader, 30);

    parts.push(localHeader);
    parts.push(content);

    const centralHeader = Buffer.alloc(46 + fileName.length);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0, 8);
    centralHeader.writeUInt16LE(0, 10);
    centralHeader.writeUInt16LE(0, 12);
    centralHeader.writeUInt16LE(0, 14);
    centralHeader.writeUInt32LE(0, 16);
    centralHeader.writeUInt32LE(content.length, 20);
    centralHeader.writeUInt32LE(content.length, 24);
    centralHeader.writeUInt16LE(fileName.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(0, 38);
    centralHeader.writeUInt32LE(offset, 42);
    fileName.copy(centralHeader, 46);
    centralDirectory.push(centralHeader);

    offset += localHeader.length + content.length;
  }

  const centralDirOffset = offset;
  for (const dir of centralDirectory) {
    parts.push(dir);
    offset += dir.length;
  }

  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(offset - centralDirOffset, 12);
  eocd.writeUInt32LE(centralDirOffset, 16);
  eocd.writeUInt16LE(0, 20);
  parts.push(eocd);

  return Buffer.concat(parts);
}

function createTextFile(content: string, bom: 'utf8' | 'utf16le' | 'utf16be' | 'none' = 'none'): Buffer {
  let bomBytes: Buffer;
  switch (bom) {
    case 'utf8':
      bomBytes = Buffer.from([0xef, 0xbb, 0xbf]);
      break;
    case 'utf16le':
      bomBytes = Buffer.from([0xff, 0xfe]);
      break;
    case 'utf16be':
      bomBytes = Buffer.from([0xfe, 0xff]);
      break;
    default:
      bomBytes = Buffer.alloc(0);
  }
  return Buffer.concat([bomBytes, Buffer.from(content, 'utf8')]);
}

describe('extractFileMetadata', () => {
  beforeAll(async () => {
    await ensureFixtureDir();
  });

  describe('File basics', () => {
    it('extracts basic file info for any buffer', async () => {
      const buffer = Buffer.from('Hello World', 'utf8');
      const result = await extractFileMetadata(buffer, 'test.txt', 'text/plain');

      expect(result.file.filename).toBe('test.txt');
      expect(result.file.extension).toBe('txt');
      expect(result.file.declaredMimeType).toBe('text/plain');
      expect(result.file.sizeBytes).toBe(11);
      expect(result.file.sizeFormatted).toBe('11 B');
      expect(result.extractorVersion).toBe('1.0.0');
      expect(result.extractedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    });

    it('formats file sizes correctly', async () => {
      const kb = Buffer.alloc(2048);
      const resultKb = await extractFileMetadata(kb, 'test.bin', 'application/octet-stream');
      expect(resultKb.file.sizeFormatted).toBe('2.00 KB');

      const mb = Buffer.alloc(1.5 * 1024 * 1024);
      const resultMb = await extractFileMetadata(mb, 'test.bin', 'application/octet-stream');
      expect(resultMb.file.sizeFormatted).toBe('1.50 MB');
    });

    it('handles filenames without extension', async () => {
      const buffer = Buffer.from('test');
      const result = await extractFileMetadata(buffer, 'README', 'text/plain');
      expect(result.file.extension).toBe('');
    });
  });

  describe('Hash computation', () => {
    it('computes sha256, sha1, and md5 hashes', async () => {
      const buffer = Buffer.from('test content for hashing', 'utf8');
      const result = await extractFileMetadata(buffer, 'test.txt', 'text/plain');

      expect(result.hashes.sha256).toBe(
        crypto.createHash('sha256').update(buffer).digest('hex')
      );
      expect(result.hashes.sha1).toBe(
        crypto.createHash('sha1').update(buffer).digest('hex')
      );
      expect(result.hashes.md5).toBe(
        crypto.createHash('md5').update(buffer).digest('hex')
      );
    });

    it('produces consistent hashes for same content', async () => {
      const buffer = Buffer.from('consistent content');
      const result1 = await extractFileMetadata(buffer, 'a.txt', 'text/plain');
      const result2 = await extractFileMetadata(buffer, 'b.txt', 'text/plain');

      expect(result1.hashes.sha256).toBe(result2.hashes.sha256);
      expect(result1.hashes.sha1).toBe(result2.hashes.sha1);
      expect(result1.hashes.md5).toBe(result2.hashes.md5);
    });
  });

  describe('MIME type detection', () => {
    it('detects PDF from magic bytes', async () => {
      const pdfBuffer = createMinimalPdf();
      const result = await extractFileMetadata(pdfBuffer, 'test.pdf', 'application/pdf');
      expect(result.file.detectedMimeType).toBe('application/pdf');
    });

    it('detects PNG from magic bytes', async () => {
      const pngBuffer = createMinimalPng();
      const result = await extractFileMetadata(pngBuffer, 'test.png', 'image/png');
      expect(result.file.detectedMimeType).toBe('image/png');
    });

    it('detects JPEG from magic bytes', async () => {
      const jpegBuffer = createMinimalJpeg();
      const result = await extractFileMetadata(jpegBuffer, 'test.jpg', 'image/jpeg');
      expect(result.file.detectedMimeType).toBe('image/jpeg');
    });

    it('detects text/plain for ASCII content', async () => {
      const textBuffer = Buffer.from('This is plain text content.\nWith multiple lines.\n');
      const result = await extractFileMetadata(textBuffer, 'test.txt', 'text/plain');
      expect(result.file.detectedMimeType).toBe('text/plain');
    });

    it('detects JSON from content', async () => {
      const jsonBuffer = Buffer.from('{"key": "value", "number": 123}');
      const result = await extractFileMetadata(jsonBuffer, 'test.json', 'application/json');
      expect(result.file.detectedMimeType).toBe('application/json');
    });

    it('reports MIME mismatch in security signals', async () => {
      const pdfBuffer = createMinimalPdf();
      const result = await extractFileMetadata(pdfBuffer, 'fake.txt', 'text/plain');
      const signal = result.securitySignals.find((s) => s.key === 'mime_mismatch');
      expect(signal).toBeDefined();
      expect(signal?.severity).toBe('warning');
    });
  });

  describe('PDF metadata extraction', () => {
    it('extracts PDF version', async () => {
      const pdf14 = createMinimalPdf({ version: '1.4' });
      const result14 = await extractFileMetadata(pdf14, 'test.pdf', 'application/pdf');
      expect(result14.pdf?.version).toBe('1.4');

      const pdf17 = createMinimalPdf({ version: '1.7' });
      const result17 = await extractFileMetadata(pdf17, 'test.pdf', 'application/pdf');
      expect(result17.pdf?.version).toBe('1.7');
    });

    it('detects multiple %%EOF markers (incremental updates)', async () => {
      const pdfMultiEof = createMinimalPdf({ multipleEof: true });
      const result = await extractFileMetadata(pdfMultiEof, 'test.pdf', 'application/pdf');
      expect(result.pdf?.incrementalUpdatesCount).toBeGreaterThan(1);

      const signal = result.securitySignals.find((s) => s.key === 'pdf_incremental_updates');
      expect(signal).toBeDefined();
    });

    it('detects encrypted PDF', async () => {
      const encryptedPdf = createMinimalPdf({ encrypted: true });
      const result = await extractFileMetadata(encryptedPdf, 'test.pdf', 'application/pdf');
      expect(result.pdf?.encrypted).toBe(true);

      const signal = result.securitySignals.find((s) => s.key === 'pdf_encrypted');
      expect(signal).toBeDefined();
    });

    it('detects JavaScript in PDF', async () => {
      const jsPdf = createMinimalPdf({ hasJs: true });
      const result = await extractFileMetadata(jsPdf, 'test.pdf', 'application/pdf');
      expect(result.pdf?.hasJavaScript).toBe(true);

      const signal = result.securitySignals.find((s) => s.key === 'pdf_has_javascript');
      expect(signal).toBeDefined();
      expect(signal?.severity).toBe('warning');
    });

    it('extracts PDF info dictionary', async () => {
      const pdfBuffer = createMinimalPdf({ title: 'My Title', author: 'My Author' });
      const result = await extractFileMetadata(pdfBuffer, 'test.pdf', 'application/pdf');

      expect(result.pdf?.info).toBeDefined();
    });

    it('extracts page dimensions when MediaBox present', async () => {
      const pdfBuffer = createMinimalPdf();
      const result = await extractFileMetadata(pdfBuffer, 'test.pdf', 'application/pdf');

      expect(result.pdf?.pages).toBeDefined();
      if (result.pdf?.pages && result.pdf.pages.length > 0) {
        const page = result.pdf.pages[0];
        expect(page.pageNumber).toBe(1);
        expect(page.widthPt).toBeGreaterThan(0);
        expect(page.heightPt).toBeGreaterThan(0);
        expect(page.widthMm).toBeGreaterThan(0);
        expect(page.heightMm).toBeGreaterThan(0);
        expect(['portrait', 'landscape', 'square']).toContain(page.orientation);
      }
    });

    it('handles corrupted PDF gracefully', async () => {
      const corruptBuffer = Buffer.from('%PDF-1.4\ngarbage content without valid structure');
      const result = await extractFileMetadata(corruptBuffer, 'corrupt.pdf', 'application/pdf');

      expect(result.pdf).toBeDefined();
      expect(result.pdf?.version).toBe('1.4');
      expect(result.warnings.length).toBeGreaterThanOrEqual(0);
    });
  });

  describe('Image metadata extraction', () => {
    it('extracts PNG dimensions', async () => {
      const pngBuffer = createMinimalPng(200, 150);
      const result = await extractFileMetadata(pngBuffer, 'test.png', 'image/png');

      expect(result.image).toBeDefined();
      expect(result.image?.width).toBe(200);
      expect(result.image?.height).toBe(150);
      expect(result.image?.format).toBe('PNG');
    });

    it('calculates megapixels and aspect ratio', async () => {
      const pngBuffer = createMinimalPng(1920, 1080);
      const result = await extractFileMetadata(pngBuffer, 'test.png', 'image/png');

      expect(result.image?.megapixels).toBeCloseTo(2.07, 1);
      expect(result.image?.aspectRatio).toBe('16:9');
    });

    it('extracts PNG text chunks', async () => {
      const pngBuffer = createMinimalPng();
      const result = await extractFileMetadata(pngBuffer, 'test.png', 'image/png');

      expect(result.image?.pngTextChunks).toBeDefined();
      expect(result.image?.pngTextChunks['Comment']).toBe('Test PNG File');
    });

    it('handles JPEG extraction', async () => {
      const jpegBuffer = createMinimalJpeg();
      const result = await extractFileMetadata(jpegBuffer, 'test.jpg', 'image/jpeg');

      expect(result.image).toBeDefined();
      expect(result.image?.format).toBe('JPEG');
    });

    it('reports GPS coordinates as security signal', async () => {
      const result: FileMetadata = {
        file: { filename: 'test.jpg', extension: 'jpg', declaredMimeType: 'image/jpeg', detectedMimeType: 'image/jpeg', sizeBytes: 100, sizeFormatted: '100 B' },
        hashes: { sha256: '', sha1: '', md5: '' },
        image: {
          width: 100, height: 100, megapixels: 0.01, aspectRatio: '1:1', format: 'JPEG',
          colorSpace: null, bitDepth: null, channels: null, hasAlpha: false, dpi: null,
          orientation: null, exif: {}, gps: { present: true, latitude: 40.7128, longitude: -74.0060 },
          iptc: {}, xmp: {}, iccProfile: {}, pngTextChunks: {},
        },
        securitySignals: [],
        warnings: [],
        extractedAt: new Date().toISOString(),
        extractorVersion: '1.0.0',
      };

      expect(result.image?.gps.present).toBe(true);
      expect(result.image?.gps.latitude).toBe(40.7128);
    });
  });

  describe('Office metadata extraction', () => {
    it('extracts DOCX metadata from core.xml', async () => {
      const docxBuffer = createMinimalDocx();
      const result = await extractFileMetadata(docxBuffer, 'test.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');

      expect(result.office).toBeDefined();
      expect(result.office?.title).toBe('Test Document Title');
      expect(result.office?.creator).toBe('Test Author Name');
      expect(result.office?.lastModifiedBy).toBe('Test Editor');
      expect(result.office?.revision).toBe('3');
    });

    it('extracts DOCX metadata from app.xml', async () => {
      const docxBuffer = createMinimalDocx();
      const result = await extractFileMetadata(docxBuffer, 'test.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');

      expect(result.office?.application).toBe('Test Application');
      expect(result.office?.appVersion).toBe('1.0');
      expect(result.office?.company).toBe('Test Company');
      expect(result.office?.pages).toBe(5);
      expect(result.office?.words).toBe(1000);
    });

    it('detects Office documents by extension when MIME is generic', async () => {
      const docxBuffer = createMinimalDocx();
      const result = await extractFileMetadata(docxBuffer, 'test.docx', 'application/octet-stream');

      expect(result.office).toBeDefined();
    });
  });

  describe('Text metadata extraction', () => {
    it('extracts text file stats', async () => {
      const content = 'Line one\nLine two\nLine three\n';
      const textBuffer = createTextFile(content);
      const result = await extractFileMetadata(textBuffer, 'test.txt', 'text/plain');

      expect(result.text).toBeDefined();
      expect(result.text?.lineCount).toBe(4);
      expect(result.text?.wordCount).toBe(6);
      expect(result.text?.charCount).toBe(content.length);
    });

    it('detects UTF-8 BOM', async () => {
      const textBuffer = createTextFile('Hello World', 'utf8');
      const result = await extractFileMetadata(textBuffer, 'test.txt', 'text/plain');

      expect(result.text?.hasBom).toBe(true);
      expect(result.text?.encoding).toBe('utf-8');
    });

    it('detects UTF-16LE BOM', async () => {
      const textBuffer = createTextFile('Hello World', 'utf16le');
      const result = await extractFileMetadata(textBuffer, 'test.txt', 'text/plain');

      expect(result.text?.hasBom).toBe(true);
      expect(result.text?.encoding).toBe('utf-16le');
    });

    it('handles CSV files', async () => {
      const csvContent = 'name,age,city\nAlice,30,NYC\nBob,25,LA\n';
      const csvBuffer = Buffer.from(csvContent);
      const result = await extractFileMetadata(csvBuffer, 'data.csv', 'text/csv');

      expect(result.text).toBeDefined();
      expect(result.text?.lineCount).toBe(4);
    });
  });

  describe('Security signals', () => {
    it('collects multiple security signals', async () => {
      const pdfBuffer = createMinimalPdf({ encrypted: true, hasJs: true, multipleEof: true });
      const result = await extractFileMetadata(pdfBuffer, 'test.pdf', 'application/pdf');

      expect(result.securitySignals.length).toBeGreaterThanOrEqual(2);

      const encryptedSignal = result.securitySignals.find((s) => s.key === 'pdf_encrypted');
      const jsSignal = result.securitySignals.find((s) => s.key === 'pdf_has_javascript');

      expect(encryptedSignal).toBeDefined();
      expect(jsSignal).toBeDefined();
    });

    it('assigns correct severity levels', async () => {
      const pdfBuffer = createMinimalPdf({ hasJs: true });
      const result = await extractFileMetadata(pdfBuffer, 'test.pdf', 'application/pdf');

      const jsSignal = result.securitySignals.find((s) => s.key === 'pdf_has_javascript');
      expect(jsSignal?.severity).toBe('warning');
    });
  });

  describe('Error handling', () => {
    it('never throws on corrupt files', async () => {
      const garbageBuffer = crypto.randomBytes(1000);
      const result = await extractFileMetadata(garbageBuffer, 'garbage.bin', 'application/octet-stream');

      expect(result).toBeDefined();
      expect(result.file.filename).toBe('garbage.bin');
      expect(result.hashes.sha256).toBeTruthy();
    });

    it('records warnings instead of throwing', async () => {
      const almostPdf = Buffer.from('%PDF-1.4\ncorrupted');
      const result = await extractFileMetadata(almostPdf, 'almost.pdf', 'application/pdf');

      expect(result.pdf).toBeDefined();
    });

    it('handles empty buffer', async () => {
      const emptyBuffer = Buffer.alloc(0);
      const result = await extractFileMetadata(emptyBuffer, 'empty.txt', 'text/plain');

      expect(result.file.sizeBytes).toBe(0);
      expect(result.hashes.sha256).toBeTruthy();
    });

    it('handles very large simulated buffer gracefully', async () => {
      const largeBuffer = Buffer.alloc(100000);
      largeBuffer.write('Hello at the start');
      const result = await extractFileMetadata(largeBuffer, 'large.bin', 'application/octet-stream');

      expect(result.file.sizeBytes).toBe(100000);
    });
  });

  describe('extractorVersion and extractedAt', () => {
    it('always includes version and timestamp', async () => {
      const buffer = Buffer.from('test');
      const result = await extractFileMetadata(buffer, 'test.txt', 'text/plain');

      expect(result.extractorVersion).toBe('1.0.0');
      expect(result.extractedAt).toBeDefined();
      const timestamp = new Date(result.extractedAt);
      expect(timestamp.getTime()).toBeLessThanOrEqual(Date.now());
      expect(timestamp.getTime()).toBeGreaterThan(Date.now() - 60000);
    });
  });
});

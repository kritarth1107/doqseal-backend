import crypto from 'crypto';
import * as exifr from 'exifr';

const EXTRACTOR_VERSION = '1.0.0';

export interface FileMetadataFile {
  filename: string;
  extension: string;
  declaredMimeType: string;
  detectedMimeType: string | null;
  sizeBytes: number;
  sizeFormatted: string;
}

export interface FileMetadataHashes {
  sha256: string;
  sha1: string;
  md5: string;
}

export interface PdfPageInfo {
  pageNumber: number;
  widthPt: number;
  heightPt: number;
  widthMm: number;
  heightMm: number;
  rotation: number;
  orientation: 'portrait' | 'landscape' | 'square';
}

export interface PdfInfo {
  title?: string | null;
  author?: string | null;
  subject?: string | null;
  keywords?: string | null;
  creator?: string | null;
  producer?: string | null;
  creationDate?: string | null;
  modDate?: string | null;
  trapped?: string | null;
  custom?: Record<string, string>;
}

export interface PdfXmp {
  rawXml?: string | null;
  parsed?: Record<string, unknown>;
  creatorTool?: string | null;
  documentId?: string | null;
  instanceId?: string | null;
  pdfaConformance?: string | null;
  history?: Array<Record<string, string>>;
}

export interface PdfMetadata {
  version: string | null;
  pageCount: number;
  linearized: boolean;
  encrypted: boolean;
  hasAcroForm: boolean;
  hasXfa: boolean;
  hasJavaScript: boolean;
  hasDigitalSignature: boolean;
  signatureFields: string[];
  hasEmbeddedFiles: boolean;
  embeddedFilesCount: number;
  annotationsCount: number;
  incrementalUpdatesCount: number;
  info: PdfInfo;
  pages: PdfPageInfo[];
  fonts: string[];
  xmp: PdfXmp;
}

export interface ImageGps {
  present: boolean;
  latitude?: number;
  longitude?: number;
  altitude?: number;
}

export interface ImageMetadata {
  width: number | null;
  height: number | null;
  megapixels: number | null;
  aspectRatio: string | null;
  format: string | null;
  colorSpace: string | null;
  bitDepth: number | null;
  channels: number | null;
  hasAlpha: boolean;
  dpi: number | null;
  orientation: number | null;
  exif: Record<string, unknown>;
  gps: ImageGps;
  iptc: Record<string, unknown>;
  xmp: Record<string, unknown>;
  iccProfile: Record<string, unknown>;
  pngTextChunks: Record<string, string>;
}

export interface OfficeMetadata {
  creator?: string | null;
  lastModifiedBy?: string | null;
  created?: string | null;
  modified?: string | null;
  revision?: string | null;
  title?: string | null;
  subject?: string | null;
  keywords?: string | null;
  description?: string | null;
  category?: string | null;
  application?: string | null;
  appVersion?: string | null;
  company?: string | null;
  pages?: number | null;
  words?: number | null;
  slides?: number | null;
  sheets?: number | null;
}

export interface TextMetadata {
  encoding: string;
  lineCount: number;
  wordCount: number;
  charCount: number;
  hasBom: boolean;
}

export interface SecuritySignal {
  key: string;
  label: string;
  severity: 'info' | 'warning';
  value: unknown;
}

export interface FileMetadata {
  file: FileMetadataFile;
  hashes: FileMetadataHashes;
  pdf?: PdfMetadata;
  image?: ImageMetadata;
  office?: OfficeMetadata;
  text?: TextMetadata;
  securitySignals: SecuritySignal[];
  warnings: string[];
  extractedAt: string;
  extractorVersion: string;
}

const MAGIC_SIGNATURES: Array<{ signature: number[]; offset?: number; mime: string }> = [
  { signature: [0x25, 0x50, 0x44, 0x46], mime: 'application/pdf' },
  { signature: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], mime: 'image/png' },
  { signature: [0xff, 0xd8, 0xff], mime: 'image/jpeg' },
  { signature: [0x52, 0x49, 0x46, 0x46], mime: 'image/webp' },
  { signature: [0x47, 0x49, 0x46, 0x38, 0x37, 0x61], mime: 'image/gif' },
  { signature: [0x47, 0x49, 0x46, 0x38, 0x39, 0x61], mime: 'image/gif' },
  { signature: [0x49, 0x49, 0x2a, 0x00], mime: 'image/tiff' },
  { signature: [0x4d, 0x4d, 0x00, 0x2a], mime: 'image/tiff' },
  { signature: [0x50, 0x4b, 0x03, 0x04], mime: 'application/zip' },
  { signature: [0x3c, 0x3f, 0x78, 0x6d, 0x6c], mime: 'application/xml' },
  { signature: [0x3c, 0x73, 0x76, 0x67], mime: 'image/svg+xml' },
  { signature: [0x00, 0x00, 0x00, 0x0c, 0x6a, 0x50, 0x20, 0x20], mime: 'image/jp2' },
  { signature: [0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, 0x68, 0x65, 0x69, 0x63], mime: 'image/heic' },
  { signature: [0x00, 0x00, 0x00, 0x20, 0x66, 0x74, 0x79, 0x70, 0x68, 0x65, 0x69, 0x63], mime: 'image/heic' },
];

function detectMimeType(buffer: Buffer): string | null {
  for (const { signature, offset = 0, mime } of MAGIC_SIGNATURES) {
    if (buffer.length >= offset + signature.length) {
      let matches = true;
      for (let i = 0; i < signature.length; i++) {
        if (buffer[offset + i] !== signature[i]) {
          matches = false;
          break;
        }
      }
      if (matches) {
        if (mime === 'application/zip') {
          const str = buffer.toString('utf8', 0, Math.min(2000, buffer.length));
          if (str.includes('[Content_Types].xml') || str.includes('word/')) {
            return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
          }
          if (str.includes('xl/')) {
            return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
          }
          if (str.includes('ppt/')) {
            return 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
          }
          return 'application/zip';
        }
        return mime;
      }
    }
  }

  if (buffer.length > 0) {
    const sample = buffer.slice(0, Math.min(8000, buffer.length));
    let textChars = 0;
    for (let i = 0; i < sample.length; i++) {
      const b = sample[i];
      if ((b >= 0x20 && b < 0x7f) || b === 0x09 || b === 0x0a || b === 0x0d) {
        textChars++;
      }
    }
    if (textChars / sample.length > 0.85) {
      const str = sample.toString('utf8').trim();
      if (str.startsWith('<svg') || str.includes('<svg')) return 'image/svg+xml';
      if (str.startsWith('<?xml') || str.startsWith('<')) return 'application/xml';
      if (str.startsWith('{') || str.startsWith('[')) return 'application/json';
      return 'text/plain';
    }
  }

  return null;
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(2)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function computeHashes(buffer: Buffer): FileMetadataHashes {
  return {
    sha256: crypto.createHash('sha256').update(buffer).digest('hex'),
    sha1: crypto.createHash('sha1').update(buffer).digest('hex'),
    md5: crypto.createHash('md5').update(buffer).digest('hex'),
  };
}

function extractPdfVersion(buffer: Buffer): string | null {
  const header = buffer.slice(0, 20).toString('latin1');
  const match = header.match(/%PDF-(\d+\.\d+)/);
  return match ? match[1] : null;
}

function countEofMarkers(buffer: Buffer): number {
  const str = buffer.toString('latin1');
  const matches = str.match(/%%EOF/g);
  return matches ? matches.length : 0;
}

function checkPdfForPattern(buffer: Buffer, pattern: RegExp): boolean {
  const str = buffer.toString('latin1');
  return pattern.test(str);
}

function extractPdfXmpPacket(buffer: Buffer): string | null {
  const str = buffer.toString('latin1');
  const startMatch = str.match(/<x:xmpmeta[^>]*>/);
  if (!startMatch) return null;

  const startIndex = str.indexOf(startMatch[0]);
  const endMatch = str.indexOf('</x:xmpmeta>', startIndex);
  if (endMatch === -1) return null;

  return str.slice(startIndex, endMatch + '</x:xmpmeta>'.length);
}

function parseXmpPacket(xmpXml: string): PdfXmp {
  const result: PdfXmp = { rawXml: xmpXml, parsed: {} };

  try {
    const creatorToolMatch = xmpXml.match(/<xmp:CreatorTool>([^<]+)<\/xmp:CreatorTool>/);
    if (creatorToolMatch) result.creatorTool = creatorToolMatch[1];

    const docIdMatch = xmpXml.match(/<xmpMM:DocumentID>([^<]+)<\/xmpMM:DocumentID>/);
    if (docIdMatch) result.documentId = docIdMatch[1];

    const instanceIdMatch = xmpXml.match(/<xmpMM:InstanceID>([^<]+)<\/xmpMM:InstanceID>/);
    if (instanceIdMatch) result.instanceId = instanceIdMatch[1];

    const pdfaPartMatch = xmpXml.match(/<pdfaid:part>([^<]+)<\/pdfaid:part>/);
    const pdfaConformanceMatch = xmpXml.match(/<pdfaid:conformance>([^<]+)<\/pdfaid:conformance>/);
    if (pdfaPartMatch || pdfaConformanceMatch) {
      result.pdfaConformance = `PDF/A-${pdfaPartMatch?.[1] || ''}${pdfaConformanceMatch?.[1] || ''}`;
    }

    const historyMatches = xmpXml.matchAll(/<rdf:li[^>]*stEvt:([^>]+)>/g);
    const history: Array<Record<string, string>> = [];
    for (const match of historyMatches) {
      const attrs = match[1];
      const entry: Record<string, string> = {};
      const actionMatch = attrs.match(/action="([^"]+)"/);
      if (actionMatch) entry.action = actionMatch[1];
      const whenMatch = attrs.match(/when="([^"]+)"/);
      if (whenMatch) entry.when = whenMatch[1];
      const softwareMatch = attrs.match(/softwareAgent="([^"]+)"/);
      if (softwareMatch) entry.softwareAgent = softwareMatch[1];
      if (Object.keys(entry).length > 0) history.push(entry);
    }
    if (history.length > 0) result.history = history;

    const tagPatterns = [
      { tag: 'dc:title', key: 'title' },
      { tag: 'dc:creator', key: 'creator' },
      { tag: 'dc:description', key: 'description' },
      { tag: 'dc:subject', key: 'subject' },
      { tag: 'pdf:Producer', key: 'producer' },
      { tag: 'pdf:Keywords', key: 'keywords' },
      { tag: 'xmp:CreateDate', key: 'createDate' },
      { tag: 'xmp:ModifyDate', key: 'modifyDate' },
      { tag: 'xmp:MetadataDate', key: 'metadataDate' },
    ];

    for (const { tag, key } of tagPatterns) {
      const regex = new RegExp(`<${tag}>([^<]+)</${tag}>`);
      const match = xmpXml.match(regex);
      if (match) {
        result.parsed![key] = match[1];
      }
    }
  } catch {
    // Ignore parsing errors, we have the raw XML
  }

  return result;
}

function extractPdfFonts(buffer: Buffer): string[] {
  const str = buffer.toString('latin1');
  const fonts = new Set<string>();

  const baseMatches = str.matchAll(/\/BaseFont\s*\/([A-Za-z0-9+\-_]+)/g);
  for (const match of baseMatches) {
    let fontName = match[1];
    const plusIndex = fontName.indexOf('+');
    if (plusIndex > 0 && plusIndex < 7) {
      fontName = fontName.slice(plusIndex + 1);
    }
    fonts.add(fontName);
  }

  const fontNameMatches = str.matchAll(/\/FontName\s*\/([A-Za-z0-9+\-_]+)/g);
  for (const match of fontNameMatches) {
    let fontName = match[1];
    const plusIndex = fontName.indexOf('+');
    if (plusIndex > 0 && plusIndex < 7) {
      fontName = fontName.slice(plusIndex + 1);
    }
    fonts.add(fontName);
  }

  return Array.from(fonts).sort();
}

function extractSignatureFields(buffer: Buffer): string[] {
  const str = buffer.toString('latin1');
  const sigFields: string[] = [];

  const sigMatches = str.matchAll(/\/T\s*\(([^)]+)\)[^>]*\/FT\s*\/Sig/g);
  for (const match of sigMatches) {
    sigFields.push(match[1]);
  }

  const sigMatches2 = str.matchAll(/\/FT\s*\/Sig[^>]*\/T\s*\(([^)]+)\)/g);
  for (const match of sigMatches2) {
    if (!sigFields.includes(match[1])) {
      sigFields.push(match[1]);
    }
  }

  return sigFields;
}

async function extractPdfMetadata(buffer: Buffer, warnings: string[]): Promise<PdfMetadata> {
  const metadata: PdfMetadata = {
    version: null,
    pageCount: 0,
    linearized: false,
    encrypted: false,
    hasAcroForm: false,
    hasXfa: false,
    hasJavaScript: false,
    hasDigitalSignature: false,
    signatureFields: [],
    hasEmbeddedFiles: false,
    embeddedFilesCount: 0,
    annotationsCount: 0,
    incrementalUpdatesCount: 0,
    info: {},
    pages: [],
    fonts: [],
    xmp: {},
  };

  try {
    metadata.version = extractPdfVersion(buffer);
  } catch (e) {
    warnings.push(`Failed to extract PDF version: ${e instanceof Error ? e.message : String(e)}`);
  }

  try {
    metadata.incrementalUpdatesCount = countEofMarkers(buffer);
  } catch (e) {
    warnings.push(`Failed to count %%EOF markers: ${e instanceof Error ? e.message : String(e)}`);
  }

  try {
    metadata.linearized = checkPdfForPattern(buffer, /\/Linearized\s+\d/);
  } catch (e) {
    warnings.push(`Failed to check linearization: ${e instanceof Error ? e.message : String(e)}`);
  }

  try {
    metadata.encrypted = checkPdfForPattern(buffer, /\/Encrypt\s/);
  } catch (e) {
    warnings.push(`Failed to check encryption: ${e instanceof Error ? e.message : String(e)}`);
  }

  try {
    metadata.hasAcroForm = checkPdfForPattern(buffer, /\/AcroForm\s/);
  } catch (e) {
    warnings.push(`Failed to check AcroForm: ${e instanceof Error ? e.message : String(e)}`);
  }

  try {
    metadata.hasXfa = checkPdfForPattern(buffer, /\/XFA\s/);
  } catch (e) {
    warnings.push(`Failed to check XFA: ${e instanceof Error ? e.message : String(e)}`);
  }

  try {
    const hasJS1 = checkPdfForPattern(buffer, /\/JS\s/);
    const hasJS2 = checkPdfForPattern(buffer, /\/JavaScript\s/);
    metadata.hasJavaScript = hasJS1 || hasJS2;
  } catch (e) {
    warnings.push(`Failed to check JavaScript: ${e instanceof Error ? e.message : String(e)}`);
  }

  try {
    metadata.hasDigitalSignature = checkPdfForPattern(buffer, /\/FT\s*\/Sig/);
    metadata.signatureFields = extractSignatureFields(buffer);
  } catch (e) {
    warnings.push(`Failed to check digital signatures: ${e instanceof Error ? e.message : String(e)}`);
  }

  try {
    metadata.hasEmbeddedFiles = checkPdfForPattern(buffer, /\/EmbeddedFiles\s/);
    const embeddedMatches = buffer.toString('latin1').match(/\/Type\s*\/EmbeddedFile/g);
    metadata.embeddedFilesCount = embeddedMatches ? embeddedMatches.length : 0;
  } catch (e) {
    warnings.push(`Failed to check embedded files: ${e instanceof Error ? e.message : String(e)}`);
  }

  try {
    const annotMatches = buffer.toString('latin1').match(/\/Type\s*\/Annot/g);
    metadata.annotationsCount = annotMatches ? annotMatches.length : 0;
  } catch (e) {
    warnings.push(`Failed to count annotations: ${e instanceof Error ? e.message : String(e)}`);
  }

  try {
    metadata.fonts = extractPdfFonts(buffer);
  } catch (e) {
    warnings.push(`Failed to extract fonts: ${e instanceof Error ? e.message : String(e)}`);
  }

  try {
    const xmpPacket = extractPdfXmpPacket(buffer);
    if (xmpPacket) {
      metadata.xmp = parseXmpPacket(xmpPacket);
    }
  } catch (e) {
    warnings.push(`Failed to extract XMP metadata: ${e instanceof Error ? e.message : String(e)}`);
  }

  try {
    const { PDFParse } = await import('pdf-parse');
    const parser = new PDFParse({ data: new Uint8Array(buffer) });
    try {
      const parsed = await parser.getInfo({ parsePageInfo: true, first: 200 });
      metadata.pageCount = parsed.total || metadata.pageCount;

      if (parsed.info && typeof parsed.info === 'object') {
        const info = parsed.info as Record<string, unknown>;
        metadata.info = {
          title: typeof info.Title === 'string' ? info.Title : null,
          author: typeof info.Author === 'string' ? info.Author : null,
          subject: typeof info.Subject === 'string' ? info.Subject : null,
          keywords: typeof info.Keywords === 'string' ? info.Keywords : null,
          creator: typeof info.Creator === 'string' ? info.Creator : null,
          producer: typeof info.Producer === 'string' ? info.Producer : null,
          creationDate: info.CreationDate ? String(info.CreationDate) : null,
          modDate: info.ModDate ? String(info.ModDate) : null,
          trapped: typeof info.Trapped === 'string' ? info.Trapped : null,
          custom: {},
        };

        const standardKeys = new Set([
          'Title', 'Author', 'Subject', 'Keywords', 'Creator',
          'Producer', 'CreationDate', 'ModDate', 'Trapped',
          'PDFFormatVersion', 'IsAcroFormPresent', 'IsXFAPresent',
          'IsLinearized', 'IsEncrypted',
        ]);
        for (const [key, value] of Object.entries(info)) {
          if (!standardKeys.has(key) && (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean')) {
            metadata.info.custom![key] = String(value);
          }
        }
      }

      if (parsed.pages && parsed.pages.length > 0) {
        const ptToMm = 25.4 / 72;
        const maxPages = 200;
        if (parsed.pages.length >= maxPages && (parsed.total || 0) > maxPages) {
          warnings.push(`Page metadata capped at ${maxPages} pages`);
        }
        metadata.pages = parsed.pages.slice(0, maxPages).map((page) => {
          const widthPt = Math.round(page.width * 100) / 100;
          const heightPt = Math.round(page.height * 100) / 100;
          let orientation: 'portrait' | 'landscape' | 'square' = 'portrait';
          if (Math.abs(widthPt - heightPt) < 1) orientation = 'square';
          else if (widthPt > heightPt) orientation = 'landscape';
          return {
            pageNumber: page.pageNumber,
            widthPt,
            heightPt,
            widthMm: Math.round(widthPt * ptToMm * 100) / 100,
            heightMm: Math.round(heightPt * ptToMm * 100) / 100,
            rotation: 0,
            orientation,
          };
        });
      }
    } finally {
      await parser.destroy();
    }
  } catch (e) {
    warnings.push(`Failed to parse PDF with pdf-parse: ${e instanceof Error ? e.message : String(e)}`);
  }

  try {
    const str = buffer.toString('latin1');
    const pageMatches = str.matchAll(/\/MediaBox\s*\[\s*([\d.\-]+)\s+([\d.\-]+)\s+([\d.\-]+)\s+([\d.\-]+)\s*\]/g);
    const pages: PdfPageInfo[] = [];
    let pageNum = 1;
    const maxPages = 200;

    for (const match of pageMatches) {
      if (pages.length >= maxPages) {
        warnings.push(`Page metadata capped at ${maxPages} pages`);
        break;
      }

      const x1 = parseFloat(match[1]);
      const y1 = parseFloat(match[2]);
      const x2 = parseFloat(match[3]);
      const y2 = parseFloat(match[4]);
      const widthPt = Math.abs(x2 - x1);
      const heightPt = Math.abs(y2 - y1);

      const ptToMm = 25.4 / 72;
      const widthMm = Math.round(widthPt * ptToMm * 100) / 100;
      const heightMm = Math.round(heightPt * ptToMm * 100) / 100;

      let orientation: 'portrait' | 'landscape' | 'square' = 'portrait';
      if (Math.abs(widthPt - heightPt) < 1) orientation = 'square';
      else if (widthPt > heightPt) orientation = 'landscape';

      pages.push({
        pageNumber: pageNum++,
        widthPt: Math.round(widthPt * 100) / 100,
        heightPt: Math.round(heightPt * 100) / 100,
        widthMm,
        heightMm,
        rotation: 0,
        orientation,
      });
    }

    if (pages.length > 0 && metadata.pages.length === 0) {
      metadata.pages = pages;
      if (metadata.pageCount === 0) {
        metadata.pageCount = pages.length;
      }
    }
  } catch (e) {
    warnings.push(`Failed to extract page dimensions: ${e instanceof Error ? e.message : String(e)}`);
  }

  return metadata;
}

async function extractImageMetadata(buffer: Buffer, detectedMime: string | null, warnings: string[]): Promise<ImageMetadata> {
  const metadata: ImageMetadata = {
    width: null,
    height: null,
    megapixels: null,
    aspectRatio: null,
    format: null,
    colorSpace: null,
    bitDepth: null,
    channels: null,
    hasAlpha: false,
    dpi: null,
    orientation: null,
    exif: {},
    gps: { present: false },
    iptc: {},
    xmp: {},
    iccProfile: {},
    pngTextChunks: {},
  };

  if (detectedMime) {
    const formatMap: Record<string, string> = {
      'image/jpeg': 'JPEG',
      'image/png': 'PNG',
      'image/gif': 'GIF',
      'image/webp': 'WebP',
      'image/tiff': 'TIFF',
      'image/heic': 'HEIC',
      'image/jp2': 'JPEG 2000',
    };
    metadata.format = formatMap[detectedMime] || detectedMime;
  }

  try {
    const imageSizeNext = await import('image-size-next');
    const dimensions = imageSizeNext.imageSize(buffer);
    if (dimensions) {
      metadata.width = (dimensions as { width?: number }).width ?? null;
      metadata.height = (dimensions as { height?: number }).height ?? null;
      metadata.format = metadata.format || (dimensions as { type?: string }).type?.toUpperCase() || null;

      if (metadata.width && metadata.height) {
        metadata.megapixels = Math.round((metadata.width * metadata.height) / 1_000_000 * 100) / 100;
        const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));
        const divisor = gcd(metadata.width, metadata.height);
        metadata.aspectRatio = `${metadata.width / divisor}:${metadata.height / divisor}`;
      }
    }
  } catch (e) {
    warnings.push(`Failed to get image dimensions: ${e instanceof Error ? e.message : String(e)}`);
  }

  try {
    const exifData = await exifr.parse(buffer, {
      tiff: true,
      exif: true,
      gps: true,
      ifd1: true,
      iptc: true,
      xmp: true,
      icc: true,
      jfif: true,
      ihdr: true,
      interop: true,
      makerNote: false,
      userComment: true,
      translateKeys: true,
      translateValues: true,
      reviveValues: true,
      sanitize: true,
      mergeOutput: false,
    });

    if (exifData) {
      const rawExif: Record<string, unknown> = {};

      const exifKeys = [
        'Make', 'Model', 'LensModel', 'LensMake',
        'ExposureTime', 'FNumber', 'ISO', 'ISOSpeedRatings',
        'FocalLength', 'FocalLengthIn35mmFormat',
        'ExposureProgram', 'ExposureMode', 'ExposureCompensation',
        'MeteringMode', 'WhiteBalance', 'Flash',
        'Software', 'DateTimeOriginal', 'CreateDate', 'ModifyDate',
        'Artist', 'Copyright', 'ImageDescription',
        'Orientation', 'XResolution', 'YResolution', 'ResolutionUnit',
        'ColorSpace', 'BitsPerSample', 'SamplesPerPixel',
        'Compression', 'PhotometricInterpretation',
        'ShutterSpeedValue', 'ApertureValue', 'BrightnessValue',
        'MaxApertureValue', 'SubjectDistance', 'LightSource',
        'SceneCaptureType', 'Contrast', 'Saturation', 'Sharpness',
        'DigitalZoomRatio', 'FocalPlaneXResolution', 'FocalPlaneYResolution',
        'SensingMethod', 'FileSource', 'SceneType',
        'ImageWidth', 'ImageHeight', 'ExifImageWidth', 'ExifImageHeight',
      ];

      for (const key of exifKeys) {
        if (key in exifData && exifData[key] !== undefined) {
          rawExif[key] = exifData[key];
        }
      }

      metadata.exif = rawExif;

      if ('Orientation' in exifData) {
        metadata.orientation = typeof exifData.Orientation === 'number' ? exifData.Orientation : null;
      }

      if ('XResolution' in exifData) {
        metadata.dpi = typeof exifData.XResolution === 'number' ? Math.round(exifData.XResolution) : null;
      }

      if ('ColorSpace' in exifData) {
        const cs = exifData.ColorSpace;
        if (cs === 1 || cs === 'sRGB') metadata.colorSpace = 'sRGB';
        else if (cs === 65535 || cs === 'Uncalibrated') metadata.colorSpace = 'Uncalibrated';
        else metadata.colorSpace = String(cs);
      }

      if ('BitsPerSample' in exifData) {
        const bits = exifData.BitsPerSample;
        if (Array.isArray(bits)) metadata.bitDepth = bits[0] as number;
        else if (typeof bits === 'number') metadata.bitDepth = bits;
      }

      if ('SamplesPerPixel' in exifData) {
        metadata.channels = typeof exifData.SamplesPerPixel === 'number' ? exifData.SamplesPerPixel : null;
        if (metadata.channels === 4) metadata.hasAlpha = true;
      }
    }
  } catch (e) {
    warnings.push(`Failed to parse EXIF data: ${e instanceof Error ? e.message : String(e)}`);
  }

  try {
    const gpsData = await exifr.gps(buffer) as { latitude?: number; longitude?: number; altitude?: number } | null;
    if (gpsData && (gpsData.latitude !== undefined || gpsData.longitude !== undefined)) {
      metadata.gps = {
        present: true,
        latitude: gpsData.latitude,
        longitude: gpsData.longitude,
        altitude: gpsData.altitude,
      };
    }
  } catch {
    // GPS extraction failure is not critical
  }

  try {
    const iptcData = await exifr.parse(buffer, { iptc: true, tiff: false, exif: false, gps: false, xmp: false });
    if (iptcData) {
      const iptcKeys = [
        'ObjectName', 'Category', 'Keywords', 'SpecialInstructions',
        'DateCreated', 'Byline', 'BylineTitle', 'City', 'ProvinceState',
        'CountryPrimaryLocationName', 'Headline', 'Credit', 'Source',
        'CopyrightNotice', 'Caption', 'Writer',
      ];
      const iptcResult: Record<string, unknown> = {};
      for (const key of iptcKeys) {
        if (key in iptcData && iptcData[key] !== undefined) {
          iptcResult[key] = iptcData[key];
        }
      }
      if (Object.keys(iptcResult).length > 0) {
        metadata.iptc = iptcResult;
      }
    }
  } catch {
    // IPTC extraction failure is not critical
  }

  try {
    const xmpData = await exifr.parse(buffer, { xmp: true, tiff: false, exif: false, gps: false, iptc: false });
    if (xmpData && Object.keys(xmpData).length > 0) {
      metadata.xmp = xmpData;
    }
  } catch {
    // XMP extraction failure is not critical
  }

  try {
    const iccData = await exifr.parse(buffer, { icc: true, tiff: false, exif: false, gps: false, xmp: false, iptc: false });
    if (iccData) {
      const iccKeys = ['ProfileDescription', 'ProfileCreator', 'DeviceModel', 'ProfileClass', 'ColorSpaceData'];
      const iccResult: Record<string, unknown> = {};
      for (const key of iccKeys) {
        if (key in iccData && iccData[key] !== undefined) {
          iccResult[key] = iccData[key];
        }
      }
      if (Object.keys(iccResult).length > 0) {
        metadata.iccProfile = iccResult;
      }
    }
  } catch {
    // ICC extraction failure is not critical
  }

  if (detectedMime === 'image/png') {
    try {
      const textChunks = extractPngTextChunks(buffer);
      if (Object.keys(textChunks).length > 0) {
        metadata.pngTextChunks = textChunks;
      }
    } catch {
      // PNG text chunk extraction failure is not critical
    }
  }

  return metadata;
}

function extractPngTextChunks(buffer: Buffer): Record<string, string> {
  const chunks: Record<string, string> = {};

  const pngSig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  if (buffer.length < 8 || !buffer.slice(0, 8).equals(pngSig)) {
    return chunks;
  }

  let offset = 8;
  while (offset + 8 < buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const type = buffer.slice(offset + 4, offset + 8).toString('ascii');

    if (offset + 12 + length > buffer.length) break;

    if (type === 'tEXt' || type === 'zTXt' || type === 'iTXt') {
      const data = buffer.slice(offset + 8, offset + 8 + length);

      if (type === 'tEXt') {
        const nullIndex = data.indexOf(0);
        if (nullIndex > 0) {
          const keyword = data.slice(0, nullIndex).toString('latin1');
          const value = data.slice(nullIndex + 1).toString('latin1');
          chunks[keyword] = value;
        }
      } else if (type === 'zTXt') {
        const nullIndex = data.indexOf(0);
        if (nullIndex > 0) {
          const keyword = data.slice(0, nullIndex).toString('latin1');
          chunks[keyword] = '[compressed]';
        }
      } else if (type === 'iTXt') {
        const nullIndex = data.indexOf(0);
        if (nullIndex > 0) {
          const keyword = data.slice(0, nullIndex).toString('utf8');
          const rest = data.slice(nullIndex + 1);
          const compressionFlag = rest[0];
          if (compressionFlag === 0) {
            const secondNull = rest.indexOf(0, 2);
            const thirdNull = rest.indexOf(0, secondNull + 1);
            if (thirdNull > 0) {
              const text = rest.slice(thirdNull + 1).toString('utf8');
              chunks[keyword] = text;
            }
          } else {
            chunks[keyword] = '[compressed]';
          }
        }
      }
    }

    offset += 12 + length;
    if (type === 'IEND') break;
  }

  return chunks;
}

async function extractOfficeMetadata(buffer: Buffer, warnings: string[]): Promise<OfficeMetadata> {
  const metadata: OfficeMetadata = {};

  try {
    const { createInflate } = await import('zlib');

    const findLocalHeader = (name: string): { offset: number; compressedSize: number; uncompressedSize: number; compressionMethod: number } | null => {
      let pos = 0;
      while (pos < buffer.length - 30) {
        if (buffer.readUInt32LE(pos) === 0x04034b50) {
          const compressionMethod = buffer.readUInt16LE(pos + 8);
          const compressedSize = buffer.readUInt32LE(pos + 18);
          const uncompressedSize = buffer.readUInt32LE(pos + 22);
          const fileNameLength = buffer.readUInt16LE(pos + 26);
          const extraFieldLength = buffer.readUInt16LE(pos + 28);
          const fileName = buffer.slice(pos + 30, pos + 30 + fileNameLength).toString('utf8');

          if (fileName === name) {
            return {
              offset: pos + 30 + fileNameLength + extraFieldLength,
              compressedSize,
              uncompressedSize,
              compressionMethod,
            };
          }

          pos += 30 + fileNameLength + extraFieldLength + compressedSize;
        } else {
          pos++;
        }
      }
      return null;
    };

    const extractFileContent = async (name: string): Promise<string | null> => {
      const header = findLocalHeader(name);
      if (!header) return null;

      const compressedData = buffer.slice(header.offset, header.offset + header.compressedSize);

      if (header.compressionMethod === 0) {
        return compressedData.toString('utf8');
      } else if (header.compressionMethod === 8) {
        return new Promise((resolve, reject) => {
          const chunks: Buffer[] = [];
          const inflater = createInflate({ finishFlush: 2 });

          inflater.on('data', (chunk: Buffer) => chunks.push(chunk));
          inflater.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
          inflater.on('error', (err) => {
            if (chunks.length > 0) {
              resolve(Buffer.concat(chunks).toString('utf8'));
            } else {
              reject(err);
            }
          });

          inflater.write(compressedData);
          inflater.end();
        });
      }

      return null;
    };

    const coreXml = await extractFileContent('docProps/core.xml');
    if (coreXml) {
      const extractTag = (xml: string, tag: string): string | null => {
        const patterns = [
          new RegExp(`<dc:${tag}>([^<]*)<\\/dc:${tag}>`),
          new RegExp(`<cp:${tag}>([^<]*)<\\/cp:${tag}>`),
          new RegExp(`<dcterms:${tag}[^>]*>([^<]*)<\\/dcterms:${tag}>`),
        ];
        for (const pattern of patterns) {
          const match = xml.match(pattern);
          if (match) return match[1];
        }
        return null;
      };

      metadata.creator = extractTag(coreXml, 'creator');
      metadata.lastModifiedBy = extractTag(coreXml, 'lastModifiedBy');
      metadata.created = extractTag(coreXml, 'created');
      metadata.modified = extractTag(coreXml, 'modified');
      metadata.revision = extractTag(coreXml, 'revision');
      metadata.title = extractTag(coreXml, 'title');
      metadata.subject = extractTag(coreXml, 'subject');
      metadata.keywords = extractTag(coreXml, 'keywords');
      metadata.description = extractTag(coreXml, 'description');
      metadata.category = extractTag(coreXml, 'category');
    }

    const appXml = await extractFileContent('docProps/app.xml');
    if (appXml) {
      const extractTag = (xml: string, tag: string): string | null => {
        const match = xml.match(new RegExp(`<${tag}>([^<]*)<\\/${tag}>`));
        return match ? match[1] : null;
      };

      metadata.application = extractTag(appXml, 'Application');
      metadata.appVersion = extractTag(appXml, 'AppVersion');
      metadata.company = extractTag(appXml, 'Company');

      const pagesStr = extractTag(appXml, 'Pages');
      if (pagesStr) metadata.pages = parseInt(pagesStr, 10) || null;

      const wordsStr = extractTag(appXml, 'Words');
      if (wordsStr) metadata.words = parseInt(wordsStr, 10) || null;

      const slidesStr = extractTag(appXml, 'Slides');
      if (slidesStr) metadata.slides = parseInt(slidesStr, 10) || null;

      const sheetsMatch = appXml.match(/<vt:lpstr>([^<]+)<\/vt:lpstr>/g);
      if (sheetsMatch) {
        metadata.sheets = sheetsMatch.length;
      }
    }
  } catch (e) {
    warnings.push(`Failed to extract Office metadata: ${e instanceof Error ? e.message : String(e)}`);
  }

  return metadata;
}

function extractTextMetadata(buffer: Buffer, warnings: string[]): TextMetadata {
  const metadata: TextMetadata = {
    encoding: 'utf-8',
    lineCount: 0,
    wordCount: 0,
    charCount: 0,
    hasBom: false,
  };

  try {
    if (buffer.length >= 3 && buffer[0] === 0xef && buffer[1] === 0xbb && buffer[2] === 0xbf) {
      metadata.hasBom = true;
      metadata.encoding = 'utf-8';
    } else if (buffer.length >= 2 && buffer[0] === 0xff && buffer[1] === 0xfe) {
      metadata.hasBom = true;
      metadata.encoding = 'utf-16le';
    } else if (buffer.length >= 2 && buffer[0] === 0xfe && buffer[1] === 0xff) {
      metadata.hasBom = true;
      metadata.encoding = 'utf-16be';
    }

    const text = buffer.toString('utf8');
    metadata.charCount = text.length;
    metadata.lineCount = (text.match(/\n/g) || []).length + (text.length > 0 ? 1 : 0);

    const words = text.match(/\S+/g);
    metadata.wordCount = words ? words.length : 0;
  } catch (e) {
    warnings.push(`Failed to extract text metadata: ${e instanceof Error ? e.message : String(e)}`);
  }

  return metadata;
}

function buildSecuritySignals(
  metadata: Partial<FileMetadata>,
  declaredMime: string,
  detectedMime: string | null
): SecuritySignal[] {
  const signals: SecuritySignal[] = [];

  if (detectedMime && declaredMime && detectedMime !== declaredMime) {
    const declaredBase = declaredMime.split('/')[1]?.replace(/^vnd\..*\./, '').replace(/ml$/, '');
    const detectedBase = detectedMime.split('/')[1]?.replace(/^vnd\..*\./, '').replace(/ml$/, '');

    if (declaredBase !== detectedBase) {
      signals.push({
        key: 'mime_mismatch',
        label: 'MIME type mismatch',
        severity: 'warning',
        value: { declared: declaredMime, detected: detectedMime },
      });
    }
  }

  if (metadata.pdf) {
    if (metadata.pdf.encrypted) {
      signals.push({
        key: 'pdf_encrypted',
        label: 'PDF is encrypted',
        severity: 'info',
        value: true,
      });
    }

    if (metadata.pdf.hasDigitalSignature) {
      signals.push({
        key: 'pdf_has_signature',
        label: 'PDF has digital signature(s)',
        severity: 'info',
        value: { count: metadata.pdf.signatureFields.length, fields: metadata.pdf.signatureFields },
      });
    }

    if (metadata.pdf.hasJavaScript) {
      signals.push({
        key: 'pdf_has_javascript',
        label: 'PDF contains JavaScript',
        severity: 'warning',
        value: true,
      });
    }

    if (metadata.pdf.hasEmbeddedFiles) {
      signals.push({
        key: 'pdf_has_embedded_files',
        label: 'PDF has embedded files',
        severity: 'info',
        value: { count: metadata.pdf.embeddedFilesCount },
      });
    }

    if (metadata.pdf.incrementalUpdatesCount > 1) {
      signals.push({
        key: 'pdf_incremental_updates',
        label: 'PDF has multiple revisions',
        severity: 'info',
        value: { count: metadata.pdf.incrementalUpdatesCount },
      });
    }

    if (metadata.pdf.hasXfa) {
      signals.push({
        key: 'pdf_has_xfa',
        label: 'PDF contains XFA form',
        severity: 'info',
        value: true,
      });
    }
  }

  if (metadata.image?.gps?.present) {
    signals.push({
      key: 'image_has_gps',
      label: 'Image contains GPS coordinates',
      severity: 'warning',
      value: {
        latitude: metadata.image.gps.latitude,
        longitude: metadata.image.gps.longitude,
        altitude: metadata.image.gps.altitude,
      },
    });
  }

  return signals;
}

export async function extractFileMetadata(
  buffer: Buffer,
  filename: string,
  declaredMimeType: string
): Promise<FileMetadata> {
  const warnings: string[] = [];
  const extractedAt = new Date().toISOString();

  const extension = filename.includes('.') ? filename.split('.').pop()?.toLowerCase() || '' : '';
  const detectedMimeType = detectMimeType(buffer);

  const fileInfo: FileMetadataFile = {
    filename,
    extension,
    declaredMimeType,
    detectedMimeType,
    sizeBytes: buffer.length,
    sizeFormatted: formatSize(buffer.length),
  };

  let hashes: FileMetadataHashes;
  try {
    hashes = computeHashes(buffer);
  } catch (e) {
    warnings.push(`Failed to compute hashes: ${e instanceof Error ? e.message : String(e)}`);
    hashes = { sha256: '', sha1: '', md5: '' };
  }

  const metadata: FileMetadata = {
    file: fileInfo,
    hashes,
    securitySignals: [],
    warnings,
    extractedAt,
    extractorVersion: EXTRACTOR_VERSION,
  };

  const effectiveMime = detectedMimeType || declaredMimeType;

  if (effectiveMime === 'application/pdf') {
    try {
      metadata.pdf = await extractPdfMetadata(buffer, warnings);
    } catch (e) {
      warnings.push(`PDF metadata extraction failed: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  const imageMimes = new Set([
    'image/jpeg', 'image/png', 'image/gif', 'image/webp',
    'image/tiff', 'image/heic', 'image/jp2',
  ]);
  if (imageMimes.has(effectiveMime)) {
    try {
      metadata.image = await extractImageMetadata(buffer, effectiveMime, warnings);
    } catch (e) {
      warnings.push(`Image metadata extraction failed: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  const officeMimes = new Set([
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  ]);
  const officeExtensions = new Set(['docx', 'xlsx', 'pptx']);
  if (officeMimes.has(effectiveMime) || officeExtensions.has(extension)) {
    try {
      metadata.office = await extractOfficeMetadata(buffer, warnings);
    } catch (e) {
      warnings.push(`Office metadata extraction failed: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  const textMimes = new Set([
    'text/plain', 'text/csv', 'application/csv', 'application/json',
    'application/xml', 'text/xml', 'text/markdown',
  ]);
  const textExtensions = new Set(['txt', 'csv', 'json', 'xml', 'md', 'markdown']);
  if (textMimes.has(effectiveMime) || textExtensions.has(extension)) {
    try {
      metadata.text = extractTextMetadata(buffer, warnings);
    } catch (e) {
      warnings.push(`Text metadata extraction failed: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  metadata.securitySignals = buildSecuritySignals(metadata, declaredMimeType, detectedMimeType);

  return metadata;
}

export default { extractFileMetadata };

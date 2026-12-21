import jsPDF from 'jspdf';
import QRCode from 'qrcode';
import { SchoolProfile, Student } from '../types/erapor';
import { getMerantiLogoDataUrl } from '../components/common/MerantiLogo';
import { getTutWuriHandayaniDataUrl } from '../components/common/TutWuriHandayaniLogo';
import {
  buildStudentCardQrPayload,
  CARDS_PER_A4_PAGE,
  chunkCardsIntoA4Pages,
  formatStudentShortTtl,
  getStudentInitials,
  hexToRgb,
  KartuPelajarTheme,
  normalizeKartuPelajarTheme,
  toTitleCaseName
} from '../utils/kartuPelajarHelper';

export interface GenerateKartuPelajarPDFOptions {
  school: SchoolProfile;
  students: Student[];
  theme: KartuPelajarTheme;
  filterLabel?: string;
  includeBackSheet?: boolean;
}

const CARD_W = 85.6;
const CARD_H = 54;
const PAGE_MARGIN_X = 10;
const PAGE_MARGIN_Y = 6;
const GRID_COLS = 2;
const COL_GAP = 18.8; // (210 - 20 - 2*85.6) = 18.8mm symmetric gap
const ROW_GAP = 3.2;  // 5*54 + 4*3.2 = 282.8mm <= 285mm printable height

interface LoadedPhoto {
  dataUrl: string;
  format: 'JPEG' | 'PNG';
}

async function loadStudentPhotoAsDataUrl(rawUrl?: string): Promise<LoadedPhoto | null> {
  const src = (rawUrl || '').trim();
  if (!src) return null;

  return new Promise((resolve) => {
    try {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        try {
          const targetW = 300;
          const targetH = 385;
          const canvas = document.createElement('canvas');
          canvas.width = targetW;
          canvas.height = targetH;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(null);
            return;
          }
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, targetW, targetH);

          const iw = img.naturalWidth || targetW;
          const ih = img.naturalHeight || targetH;
          const scale = Math.max(targetW / iw, targetH / ih);
          const sw = targetW / scale;
          const sh = targetH / scale;
          const sx = (iw - sw) / 2;
          const sy = (ih - sh) / 2;
          ctx.drawImage(img, sx, sy, sw, sh, 0, 0, targetW, targetH);

          const dataUrl = canvas.toDataURL('image/jpeg', 0.92);
          resolve({ dataUrl, format: 'JPEG' });
        } catch {
          resolve(null);
        }
      };
      img.onerror = () => resolve(null);
      img.src = src;
    } catch {
      resolve(null);
    }
  });
}

function sampleCubicBezier(
  p0: [number, number],
  p1: [number, number],
  p2: [number, number],
  p3: [number, number],
  steps = 24
): [number, number][] {
  const pts: [number, number][] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const u = 1 - t;
    const px =
      u * u * u * p0[0] +
      3 * u * u * t * p1[0] +
      3 * u * t * t * p2[0] +
      t * t * t * p3[0];
    const py =
      u * u * u * p0[1] +
      3 * u * u * t * p1[1] +
      3 * u * t * t * p2[1] +
      t * t * t * p3[1];
    pts.push([px, py]);
  }
  return pts;
}

function fillPolygonPoints(
  doc: jsPDF,
  offsetX: number,
  offsetY: number,
  points: [number, number][],
  rgb: { r: number; g: number; b: number }
) {
  if (points.length < 3) return;
  doc.setFillColor(rgb.r, rgb.g, rgb.b);
  const vectors: [number, number][] = [];
  for (let i = 1; i < points.length; i++) {
    vectors.push([points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]]);
  }
  doc.lines(vectors, offsetX + points[0][0], offsetY + points[0][1], [1, 1], 'F', true);
}

function drawCardSwooshes(
  doc: jsPDF,
  x: number,
  y: number,
  primaryRgb: { r: number; g: number; b: number },
  accentRgb: { r: number; g: number; b: number }
) {
  // Top-left accent ribbon + primary crescent
  const topAccentCurve = sampleCubicBezier([34, 0], [18, 1.8], [8, 7.2], [0, 14.5], 24);
  fillPolygonPoints(doc, x, y, [[0, 0], [34, 0], ...topAccentCurve], accentRgb);

  const topPrimaryCurve = sampleCubicBezier([28, 0], [14, 1.5], [6, 5.8], [0, 11.6], 24);
  fillPolygonPoints(doc, x, y, [[0, 0], [28, 0], ...topPrimaryCurve], primaryRgb);

  // Bottom smooth gold & primary wave
  const botAccentCurve = sampleCubicBezier(
    [0, 48.8],
    [24, 52.8],
    [62, 53.0],
    [CARD_W, 38.0],
    28
  );
  fillPolygonPoints(
    doc,
    x,
    y,
    [...botAccentCurve, [CARD_W, CARD_H], [0, CARD_H]],
    accentRgb
  );

  const botPrimaryCurve = sampleCubicBezier(
    [0, 51.0],
    [24, 53.6],
    [63, 53.6],
    [CARD_W, 42.0],
    28
  );
  fillPolygonPoints(
    doc,
    x,
    y,
    [...botPrimaryCurve, [CARD_W, CARD_H], [0, CARD_H]],
    primaryRgb
  );
}

function drawTransparentSchoolStamp(doc: jsPDF, centerX: number, centerY: number) {
  try {
    doc.saveGraphicsState();
    const GState = (doc as unknown as { GState?: new (opts: { opacity: number }) => unknown }).GState;
    if (GState) {
      doc.setGState(new GState({ opacity: 0.34 }));
    }

    doc.setDrawColor(30, 58, 138);
    doc.setTextColor(30, 58, 138);

    doc.setLineWidth(0.45);
    doc.circle(centerX, centerY, 5.8, 'S');
    doc.setLineWidth(0.2);
    doc.circle(centerX, centerY, 4.9, 'S');
    doc.circle(centerX, centerY, 3.0, 'S');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(3.2);
    doc.text('PEMERINTAH KAB.', centerX, centerY - 3.6, { align: 'center' });
    doc.text('KEP. MERANTI', centerX, centerY + 4.3, { align: 'center' });

    doc.setFontSize(3.6);
    doc.text('SMPN 1', centerX, centerY - 0.3, { align: 'center' });
    doc.setFontSize(3.1);
    doc.text('RANGSANG', centerX, centerY + 1.4, { align: 'center' });

    doc.restoreGraphicsState();
  } catch {
    // Fallback without opacity
  }
}

function drawDashedCutGuide(doc: jsPDF, x: number, y: number) {
  doc.saveGraphicsState();
  doc.setDrawColor(148, 163, 184);
  doc.setLineWidth(0.22);
  (doc as unknown as { setLineDashPattern: (p: number[], ph: number) => void }).setLineDashPattern(
    [1.6, 1.4],
    0
  );
  doc.rect(x, y, CARD_W, CARD_H, 'S');
  (doc as unknown as { setLineDashPattern: (p: number[], ph: number) => void }).setLineDashPattern(
    [],
    0
  );
  doc.restoreGraphicsState();
}

function drawQrCodeBox(
  doc: jsPDF,
  x: number,
  y: number,
  boxSize: number,
  payload: string
) {
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(30, 41, 59);
  doc.setLineWidth(0.24);
  doc.roundedRect(x, y, boxSize, boxSize, 0.7, 0.7, 'FD');

  try {
    const qr = QRCode.create(payload, { errorCorrectionLevel: 'M' });
    const count = qr.modules.size;
    const pad = 0.6;
    const innerSize = boxSize - pad * 2;
    const modSize = innerSize / count;
    doc.setFillColor(15, 23, 42);
    for (let r = 0; r < count; r++) {
      for (let c = 0; c < count; c++) {
        if (qr.modules.get(r, c)) {
          doc.rect(
            x + pad + c * modSize,
            y + pad + r * modSize,
            modSize + 0.025,
            modSize + 0.025,
            'F'
          );
        }
      }
    }
  } catch {
    // Skip QR modules gracefully
  }
}

function drawFrontCard(
  doc: jsPDF,
  x: number,
  y: number,
  student: Student,
  school: SchoolProfile,
  theme: KartuPelajarTheme,
  merantiLogoBase64: string,
  tutWuriLogoBase64: string,
  photo: LoadedPhoto | null
) {
  const primaryRgb = hexToRgb(theme.primaryColor);
  const accentRgb = hexToRgb(theme.accentColor);
  const headerTextRgb = hexToRgb(theme.headerTextColor);

  // White card base
  doc.setFillColor(255, 255, 255);
  doc.rect(x, y, CARD_W, CARD_H, 'F');

  // Curved corner swooshes (top-left + smooth bottom wave)
  drawCardSwooshes(doc, x, y, primaryRgb, accentRgb);

  // Header Logos: Meranti (left) + Tut Wuri Handayani (right)
  if (merantiLogoBase64) {
    try {
      doc.addImage(merantiLogoBase64, 'PNG', x + 5.0, y + 2.0, 10.0, 11.0);
    } catch {
      // Ignore logo failure
    }
  }

  if (tutWuriLogoBase64) {
    try {
      doc.addImage(tutWuriLogoBase64, 'PNG', x + CARD_W - 15.4, y + 2.0, 10.4, 11.0);
    } catch {
      // Ignore logo failure
    }
  }

  // Center Header Typography
  const schoolNameUpper = (school.name || 'SMP NEGERI 1 RANGSANG').toUpperCase();
  const kabupatenUpper = (school.kabupaten || 'KEPULAUAN MERANTI').toUpperCase();
  const provinsiUpper = (school.provinsi || 'RIAU').toUpperCase();
  const centerX = x + CARD_W / 2;

  doc.setTextColor(primaryRgb.r, primaryRgb.g, primaryRgb.b);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.1);
  doc.text(schoolNameUpper, centerX, y + 6.5, {
    align: 'center',
    maxWidth: 50
  });

  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(4.6);
  doc.text(
    `KABUPATEN ${kabupatenUpper} - PROVINSI ${provinsiUpper}`,
    centerX,
    y + 9.8,
    { align: 'center', maxWidth: 52 }
  );

  // Yellow/Accent horizontal rule under header text
  doc.setFillColor(accentRgb.r, accentRgb.g, accentRgb.b);
  doc.rect(centerX - 23.0, y + 11.3, 46, 0.68, 'F');

  // Full-width "KARTU PELAJAR" Banner Bar
  const bannerY = y + 15.2;
  const bannerH = 5.3;
  doc.setFillColor(primaryRgb.r, primaryRgb.g, primaryRgb.b);
  doc.rect(x, bannerY, CARD_W, bannerH, 'F');

  doc.setFillColor(accentRgb.r, accentRgb.g, accentRgb.b);
  doc.rect(x + 3.8, bannerY + 2.29, 16.5, 0.72, 'F');
  doc.rect(x + CARD_W - 20.3, bannerY + 2.29, 16.5, 0.72, 'F');

  doc.setTextColor(headerTextRgb.r, headerTextRgb.g, headerTextRgb.b);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.4);
  doc.text('KARTU PELAJAR', centerX, bannerY + 3.85, { align: 'center' });

  // Left: Rounded Student Photo (17.2mm x 22.2mm)
  const photoX = x + 4.6;
  const photoY = y + 22.3;
  const photoW = 17.2;
  const photoH = 22.2;

  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.28);
  doc.setFillColor(248, 250, 252);
  doc.roundedRect(photoX, photoY, photoW, photoH, 1.4, 1.4, 'FD');

  if (photo?.dataUrl) {
    try {
      doc.addImage(
        photo.dataUrl,
        photo.format,
        photoX + 0.25,
        photoY + 0.25,
        photoW - 0.5,
        photoH - 0.5
      );
    } catch {
      // Fallback handled below
    }
  } else {
    doc.setTextColor(primaryRgb.r, primaryRgb.g, primaryRgb.b);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12.0);
    doc.text(
      getStudentInitials(student.name),
      photoX + photoW / 2,
      photoY + photoH / 2 + 1.2,
      { align: 'center' }
    );
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(4.2);
    doc.setTextColor(100, 116, 139);
    doc.text('PAS FOTO 3x4', photoX + photoW / 2, photoY + photoH - 2.4, {
      align: 'center'
    });
  }

  // Center: Student Identity Rows (WITHOUT Kelas or Barcode)
  const labelX = x + 24.0;
  const colonX = x + 36.6;
  const valX = x + 38.4;
  const valMaxW = 28.4;
  let curY = y + 24.3;

  const formattedName = toTitleCaseName(student.name);
  const nisNisnText = `${student.nis || '-'} / ${student.nisn || '-'}`;
  const ttlText = formatStudentShortTtl(student.pob, student.dob);
  const addrText = (student.address || '-').trim();

  const drawRow = (
    label: string,
    value: string,
    options?: {
      boldValue?: boolean;
      maxLines?: number;
      valueFontSize?: number;
      lineHeight?: number;
    }
  ) => {
    const valueSize = options?.valueFontSize ?? 5.75;
    const lineHeight = options?.lineHeight ?? 2.75;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(5.75);
    doc.setTextColor(15, 23, 42);
    doc.text(label, labelX, curY);
    doc.text(':', colonX, curY);

    doc.setFont('helvetica', options?.boldValue ? 'bold' : 'normal');
    doc.setFontSize(valueSize);
    doc.setTextColor(15, 23, 42);
    const lines = (doc.splitTextToSize(value, valMaxW) as string[]).slice(
      0,
      options?.maxLines ?? 2
    );
    doc.text(lines, valX, curY);
    curY += Math.max(1, lines.length) * lineHeight + 0.65;
  };

  drawRow('Nama', formattedName, {
    boldValue: true,
    maxLines: 2,
    valueFontSize: 7.0,
    lineHeight: 2.95
  });
  drawRow('NIS / NISN', nisNisnText, { boldValue: true, maxLines: 1 });
  drawRow('TTL', ttlText, { maxLines: 1 });
  drawRow('Alamat', addrText, { maxLines: 2, lineHeight: 2.6 });

  // Right: QR Code Box (12.2mm x 12.2mm)
  const qrPayload = buildStudentCardQrPayload(student, school.name);
  drawQrCodeBox(doc, x + 68.8, y + 24.3, 12.2, qrPayload);

  // Status Aktif Badge cleanly aligned under biodata above the bottom wave
  const badgeX = x + 23.8;
  const badgeY = y + 43.2;
  const badgeW = 40.6;
  const badgeH = 3.5;
  const tintR = Math.round(255 - (255 - primaryRgb.r) * 0.08);
  const tintG = Math.round(255 - (255 - primaryRgb.g) * 0.08);
  const tintB = Math.round(255 - (255 - primaryRgb.b) * 0.08);
  const borderR = Math.round(255 - (255 - primaryRgb.r) * 0.35);
  const borderG = Math.round(255 - (255 - primaryRgb.g) * 0.35);
  const borderB = Math.round(255 - (255 - primaryRgb.b) * 0.35);

  doc.setFillColor(tintR, tintG, tintB);
  doc.setDrawColor(borderR, borderG, borderB);
  doc.setLineWidth(0.2);
  doc.roundedRect(badgeX, badgeY, badgeW, badgeH, 0.75, 0.75, 'FD');

  doc.setFillColor(primaryRgb.r, primaryRgb.g, primaryRgb.b);
  doc.circle(badgeX + 2.2, badgeY + badgeH / 2, 0.62, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(4.15);
  doc.setTextColor(primaryRgb.r, primaryRgb.g, primaryRgb.b);
  doc.text('STATUS AKTIF', badgeX + 3.8, badgeY + 2.3);
  const statusWordWidth = doc.getTextWidth('STATUS AKTIF');

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(3.95);
  doc.setTextColor(51, 65, 85);
  doc.text(' — Berlaku selama menjadi siswa', badgeX + 3.8 + statusWordWidth, badgeY + 2.3);

  // Dashed cut guide around CR80 rectangle
  drawDashedCutGuide(doc, x, y);
}

function drawBackCard(
  doc: jsPDF,
  x: number,
  y: number,
  school: SchoolProfile,
  theme: KartuPelajarTheme
) {
  const primaryRgb = hexToRgb(theme.primaryColor);
  const accentRgb = hexToRgb(theme.accentColor);
  const headerTextRgb = hexToRgb(theme.headerTextColor);

  doc.setFillColor(255, 255, 255);
  doc.rect(x, y, CARD_W, CARD_H, 'F');

  // Top narrow strip
  doc.setFillColor(primaryRgb.r, primaryRgb.g, primaryRgb.b);
  doc.rect(x, y, CARD_W, 8.2, 'F');
  doc.setFillColor(accentRgb.r, accentRgb.g, accentRgb.b);
  doc.rect(x, y + 8.2, CARD_W, 0.75, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.0);
  doc.setTextColor(headerTextRgb.r, headerTextRgb.g, headerTextRgb.b);
  doc.text('KETENTUAN & TATA TERTIB PEMEGANG KARTU', x + CARD_W / 2, y + 5.2, {
    align: 'center'
  });

  const rules = [
    '1. Kartu ini adalah identitas resmi peserta didik aktif sekolah.',
    '2. Wajib dibawa selama mengikuti kegiatan belajar & layanan sekolah.',
    '3. Kartu tidak boleh dipindahtangankan atau disalahgunakan.',
    '4. Apabila kartu hilang/rusak, segera laporkan ke Tata Usaha sekolah.',
    `5. Apabila ditemukan, harap dikembalikan ke ${school.name || 'SMP Negeri 1 Rangsang'}.`
  ];

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(5.0);
  doc.setTextColor(30, 41, 59);
  let ry = y + 13.0;
  rules.forEach((rule) => {
    const lines = doc.splitTextToSize(rule, CARD_W - 10) as string[];
    doc.text(lines, x + 5, ry);
    ry += lines.length * 2.8 + 0.9;
  });

  // Bottom-right Principal Signature + Transparent Stamp to the left of Principal name
  const signAreaCenterX = x + 65.5;
  const headmasterName =
    school.transcriptHeadmasterName || school.headmasterName || 'KAMARUDDIN, S.Pd';
  const headmasterNip = school.transcriptHeadmasterNip || school.headmasterNip || '-';
  const signPlace = school.reportPlace || 'Tanjungsamak';

  drawTransparentSchoolStamp(doc, x + 49.5, y + 43.2);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(4.4);
  doc.setTextColor(71, 85, 105);
  doc.text(`${signPlace}, Kepala Sekolah`, signAreaCenterX, y + 36.2, {
    align: 'center',
    maxWidth: 32
  });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(5.3);
  doc.setTextColor(15, 23, 42);
  doc.text(headmasterName, signAreaCenterX, y + 45.8, {
    align: 'center',
    maxWidth: 32
  });
  const hmWidth = Math.min(30, doc.getTextWidth(headmasterName));
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.2);
  doc.line(signAreaCenterX - hmWidth / 2, y + 46.4, signAreaCenterX + hmWidth / 2, y + 46.4);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(4.4);
  doc.setTextColor(71, 85, 105);
  doc.text(`NIP. ${headmasterNip}`, signAreaCenterX, y + 49.0, {
    align: 'center',
    maxWidth: 32
  });

  drawDashedCutGuide(doc, x, y);
}

export async function generateKartuPelajarPDF(opts: GenerateKartuPelajarPDFOptions): Promise<void> {
  const { school, students, theme, filterLabel, includeBackSheet = false } = opts;
  if (!students || students.length === 0) return;

  const normalizedTheme = normalizeKartuPelajarTheme(theme);
  const [merantiLogoBase64, tutWuriLogoBase64] = await Promise.all([
    getMerantiLogoDataUrl(school.schoolLogo).catch(() => ''),
    getTutWuriHandayaniDataUrl().catch(() => '')
  ]);

  const photoEntries = await Promise.all(
    students.map(async (st) => {
      const loaded = await loadStudentPhotoAsDataUrl(st.photoUrl);
      return [st.id, loaded] as const;
    })
  );
  const photoMap = new Map<string, LoadedPhoto | null>(photoEntries);

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4'
  });

  const pages = chunkCardsIntoA4Pages(students, CARDS_PER_A4_PAGE);

  pages.forEach((pageStudents, pageIdx) => {
    if (pageIdx > 0) {
      doc.addPage('a4', 'portrait');
    }

    pageStudents.forEach((student, idx) => {
      const col = idx % GRID_COLS;
      const row = Math.floor(idx / GRID_COLS);
      const x = PAGE_MARGIN_X + col * (CARD_W + COL_GAP);
      const y = PAGE_MARGIN_Y + row * (CARD_H + ROW_GAP);

      drawFrontCard(
        doc,
        x,
        y,
        student,
        school,
        normalizedTheme,
        merantiLogoBase64,
        tutWuriLogoBase64,
        photoMap.get(student.id) || null
      );
    });

    if (includeBackSheet) {
      doc.addPage('a4', 'portrait');
      pageStudents.forEach((_, idx) => {
        const frontCol = idx % GRID_COLS;
        const backCol = GRID_COLS - 1 - frontCol;
        const row = Math.floor(idx / GRID_COLS);
        const x = PAGE_MARGIN_X + backCol * (CARD_W + COL_GAP);
        const y = PAGE_MARGIN_Y + row * (CARD_H + ROW_GAP);
        drawBackCard(doc, x, y, school, normalizedTheme);
      });
    }
  });

  const suffix = (filterLabel || `${students.length}_Siswa`)
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  doc.save(`Kartu_Pelajar_${suffix || 'SMPN1_Rangsang'}.pdf`);
}

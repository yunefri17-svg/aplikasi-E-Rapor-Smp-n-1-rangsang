import React from 'react';

const DEFAULT_MERANTI_PNG = '/assets/aistudio/meranti_7ad5bd52.png';

export const MerantiLogo: React.FC<{
  customSrc?: string;
  className?: string;
}> = ({ customSrc, className = 'w-16 h-16' }) => {
  const src = customSrc && customSrc.trim() ? customSrc : DEFAULT_MERANTI_PNG;
  return (
    <img
      src={src}
      alt="Logo Kabupaten Kepulauan Meranti"
      referrerPolicy="no-referrer"
      className={`${className} object-contain select-none`}
      loading="eager"
    />
  );
};

let cachedMerantiPng: string | null = null;

export const getMerantiLogoDataUrl = async (customSrc?: string): Promise<string> => {
  if (customSrc && customSrc.startsWith('data:image/png')) return customSrc;
  if (!customSrc && cachedMerantiPng) return cachedMerantiPng;

  const targetSrc = customSrc && customSrc.trim() ? customSrc : DEFAULT_MERANTI_PNG;
  return new Promise((resolve) => {
    try {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth || 240;
        canvas.height = img.naturalHeight || 272;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          const png = canvas.toDataURL('image/png');
          if (!customSrc) cachedMerantiPng = png;
          resolve(png);
        } else {
          resolve('');
        }
      };
      img.onerror = () => resolve('');
      img.src = targetSrc;
    } catch {
      resolve('');
    }
  });
};


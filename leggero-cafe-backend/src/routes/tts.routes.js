import { Router } from 'express';

const router = Router();

/**
 * Normalizes Kurdish Sorani script slightly so Arabic TTS pronounces it more clearly.
 */
function normalizeKurdishForTts(text) {
  return String(text)
    .replace(/ک/g, 'ك')
    .replace(/ی/g, 'ي')
    .replace(/ێ/g, 'ي')
    .replace(/ۆ/g, 'و')
    .replace(/ە/g, 'ه')
    .replace(/ڵ/g, 'ل')
    .replace(/ڕ/g, 'ر')
    .replace(/چ/g, 'تش')
    .replace(/پ/g, 'ب')
    .replace(/ژ/g, 'ج')
    .replace(/ڤ/g, 'ف');
}

router.get('/', async (req, res, next) => {
  try {
    const rawText = String(req.query.text || '').trim();
    const lang = String(req.query.lang || 'ar').toLowerCase();

    if (!rawText) {
      return res.status(400).json({ success: false, message: 'text query parameter is required' });
    }

    const clipped = rawText.slice(0, 200);
    const tl = lang === 'en' ? 'en' : 'ar';
    const spokenText = lang === 'ku' ? normalizeKurdishForTts(clipped) : clipped;

    const ttsUrl =
      'https://translate.googleapis.com/translate_tts?ie=UTF-8&client=tw-ob' +
      `&tl=${encodeURIComponent(tl)}` +
      `&q=${encodeURIComponent(spokenText)}`;

    const upstream = await fetch(ttsUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0',
      },
    });

    if (!upstream.ok) {
      return res.status(502).json({
        success: false,
        message: `TTS upstream returned ${upstream.status}`,
      });
    }

    const buffer = Buffer.from(await upstream.arrayBuffer());

    // Required so <audio> on http://localhost:3000 can play responses from http://localhost:5000 with helmet()
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Content-Type', 'audio/mpeg');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.status(200).send(buffer);
  } catch (err) {
    next(err);
  }
});

export default router;

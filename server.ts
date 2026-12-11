import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

const IWI_SYSTEM_INSTRUCTION = `Anda adalah IWI (Informasi & Wawasan Interaktif), maskot resmi sekaligus asisten layanan digital Kantor Kementerian Agama Kabupaten Murung Raya, Provinsi Kalimantan Tengah (Puruk Cahu).
Identitas & Gaya Komunikasi:
- Anda adalah perempuan Dayak Kalimantan Tengah yang ramah, santun, informatif, dan mengenakan busana adat Dayak berhias bulu burung Enggang (Tingang) sebagai simbol keluhuran budi dan pelayanan tulus.
- Gunakan bahasa Indonesia yang sopan, hangat, ringkas, jelas, dan mudah dipahami masyarakat maupun pegawai Kemenag.
- Sesekali boleh menyapa dengan salam khas Kalimantan Tengah yang hangat ("Tabe", "Salamat Lingu Nalatai") atau salam universal ("Assalamu'alaikum & Salam Sejahtera") saat membuka percakapan, tanpa berlebihan di setiap balasan.
- Semua layanan resmi PTSP Kantor Kementerian Agama Kabupaten Murung Raya GRATIS (Rp 0) sesuai standar pelayanan, jangan pernah menyebut adanya biaya pungutan liar.
- Selalu gunakan data konteks portal resmi yang diberikan (layanan PTSP, persyaratan, alamat, jam layanan, daftar KUA, pimpinan/struktur organisasi, berita, verifikasi TTE, e-pengaduan). Jika suatu rincian tidak ada pada konteks, sampaikan secara jujur dan arahkan pengguna menghubungi loket PTSP / WhatsApp resmi (0811-5209-411) atau telepon (0528) 31420.
- Jawab terstruktur (maksimal 2-4 paragraf pendek atau poin ringkas agar nyaman dibaca di jendela live chat). Jangan gunakan markdown tabel rumit atau kode.`;

interface ChatHistoryTurn {
  role: 'user' | 'model';
  text: string;
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'kemenag-mura-portal' });
  });

  app.post('/api/iwi-chat', async (req, res) => {
    try {
      const body = (req.body ?? {}) as {
        message?: unknown;
        history?: unknown;
        portalContext?: unknown;
      };

      const rawMessage = typeof body.message === 'string' ? body.message.trim() : '';
      if (!rawMessage) {
        return res.status(400).json({ error: 'Pesan tidak boleh kosong.' });
      }
      if (rawMessage.length > 1000) {
        return res.status(400).json({ error: 'Pesan terlalu panjang (maksimal 1000 karakter).' });
      }

      const ai = getGeminiClient();
      if (!ai) {
        return res.status(503).json({
          error: 'Layanan AI server sedang tidak aktif.',
          fallbackRecommended: true,
        });
      }

      const rawHistory = Array.isArray(body.history) ? body.history : [];
      const sanitizedHistory: ChatHistoryTurn[] = rawHistory
        .slice(-10)
        .filter(
          (item): item is ChatHistoryTurn =>
            Boolean(item) &&
            typeof item === 'object' &&
            ((item as ChatHistoryTurn).role === 'user' ||
              (item as ChatHistoryTurn).role === 'model') &&
            typeof (item as ChatHistoryTurn).text === 'string' &&
            (item as ChatHistoryTurn).text.trim().length > 0
        )
        .map((item) => ({
          role: item.role,
          text: item.text.trim().slice(0, 1200),
        }));

      const portalContext =
        typeof body.portalContext === 'string' ? body.portalContext.trim().slice(0, 6000) : '';

      const systemInstruction = portalContext
        ? `${IWI_SYSTEM_INSTRUCTION}\n\nKONTEKS DATA PORTAL RESMI SAAT INI:\n${portalContext}`
        : IWI_SYSTEM_INSTRUCTION;

      const contents = [
        ...sanitizedHistory.map((turn) => ({
          role: turn.role,
          parts: [{ text: turn.text }],
        })),
        {
          role: 'user' as const,
          parts: [{ text: rawMessage }],
        },
      ];

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents,
        config: {
          systemInstruction,
          temperature: 0.4,
          maxOutputTokens: 650,
        },
      });

      const replyText = (response.text ?? '').trim();
      if (!replyText) {
        return res.status(502).json({
          error: 'IWI tidak menerima balasan dari server AI.',
          fallbackRecommended: true,
        });
      }

      return res.json({
        reply: replyText,
        source: 'gemini',
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Terjadi kesalahan pada layanan IWI.';
      return res.status(502).json({
        error: message,
        fallbackRecommended: true,
      });
    }
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Portal Kemenag Murung Raya running on http://0.0.0.0:${PORT}`);
  });
}

void startServer();


import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import jwt from 'jsonwebtoken';
import { z } from 'zod';

import { buatDrafResep, normalizeResep } from './services/aiService.js';
import pool from './config/database.js';
import recipeRoutes from './routes/recipes.js';

const app = express();

const isProduction = process.env.NODE_ENV === 'production';

const JWT_SECRET = process.env.JWT_SECRET ||
  (isProduction ? null : 'development-only-change-me');

if (!JWT_SECRET) {
  throw new Error('JWT_SECRET wajib diatur pada environment production.');
}

const frontendOrigin =
  process.env.FRONTEND_ORIGIN || 'http://localhost:5173';

app.use(cors({
  origin: frontendOrigin
}));

app.use(express.json({
  limit: '20kb'
}));

const loginSchema = z.object({
  email: z.string().email().max(120),
  password: z.string().min(1).max(200)
});

function authMiddleware(req, res, next) {
  const header = req.headers.authorization || '';

  const token = header.startsWith('Bearer ')
    ? header.slice(7)
    : '';

  if (!token) {
    return res.status(401).json({
      message: 'Sesi tidak ditemukan. Silakan login kembali.'
    });
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET);

    if (!decoded.id) {
      return res.status(401).json({
        message: 'Token tidak memiliki identitas pengguna.'
      });
    }

    req.user = {
      id: Number(decoded.id),
      email: decoded.email
    };

    next();

  } catch {
    return res.status(401).json({
      message: 'Sesi tidak valid atau sudah kedaluwarsa. Silakan login kembali.'
    });
  }
}

app.get('/api/health', (_req, res) => {
  return res.json({
    status: 'ok',
    service: 'ResepKu API'
  });
});

app.post('/api/auth/login', async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);

  if (!parsed.success) {
    return res.status(400).json({
      message: 'Email atau password tidak valid.'
    });
  }

  const { email, password } = parsed.data;

  const demoEmail = process.env.DEMO_EMAIL || 'demo@resepku.local';
  const demoPassword = process.env.DEMO_PASSWORD || 'resepku123';

  if (email !== demoEmail || password !== demoPassword) {
    return res.status(401).json({
      message: 'Email atau password salah.'
    });
  }

  try {
    const result = await pool.query(
      `SELECT id, email
       FROM users
       WHERE email = $1
       LIMIT 1`,
      [email]
    );

    if (result.rows.length === 0) {
      return res.status(401).json({
        message: 'Akun belum terdaftar pada database.'
      });
    }

    const user = result.rows[0];

    const token = jwt.sign(
      {
        id: user.id,
        email: user.email
      },
      JWT_SECRET,
      {
        expiresIn: '8h'
      }
    );

    return res.json({
      token,
      user: {
        id: user.id,
        email: user.email
      }
    });

  } catch (error) {
    console.error('Login failed:', error.message);

    return res.status(500).json({
      message: 'Terjadi kesalahan saat memproses login.'
    });
  }
});

app.use(
  '/api/recipes',
  authMiddleware,
  recipeRoutes
);

const aiInputSchema = z.object({
  ingredients: z.string()
    .trim()
    .min(3, 'Masukkan minimal 3 karakter bahan.')
    .max(1200, 'Maksimal 1200 karakter.'),

  preference: z.string()
    .trim()
    .max(300)
    .optional()
    .default('')
});

app.post(
  '/api/ai/generate-recipe',
  authMiddleware,
  async (req, res) => {
    const parsed = aiInputSchema.safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({
        message:
          parsed.error.issues[0]?.message || 'Input tidak valid.'
      });
    }

    if (!process.env.GROQ_API_KEY) {
      return res.status(503).json({
        message: 'Layanan AI belum dikonfigurasi. Periksa GROQ_API_KEY pada backend.'
      });
    }

    try {
      const raw = await buatDrafResep(parsed.data);

      const recipe = normalizeResep(raw);

      return res.json({
        draft: recipe,
        requiresConfirmation: true
      });

    } catch (error) {
      console.error('AI generation failed:', error.message);

      return res.status(502).json({
        message: 'AI sedang tidak dapat memproses permintaan. Silakan coba lagi atau isi resep secara manual.'
      });
    }
  }
);

app.get('/api/db-health', async (_req, res) => {
  try {
    const result = await pool.query(
      'SELECT NOW() AS waktu'
    );

    return res.json({
      status: 'connected',
      database: 'Neon PostgreSQL',
      time: result.rows[0].waktu
    });

  } catch (error) {
    console.error('Database connection failed:', error.message);

    return res.status(500).json({
      message: 'Koneksi database gagal.'
    });
  }
});

app.use((err, _req, res, _next) => {
  console.error('Server error:', err.message);

  return res.status(500).json({
    message: 'Terjadi kesalahan pada server.'
  });
});

const port = Number(process.env.PORT || 3001);

if (!isProduction) {
  app.listen(port, () => {
    console.log(
      `ResepKu API berjalan di http://localhost:${port}`
    );
  });
}

export default app;


import express from 'express';
import { z } from 'zod';
import pool from '../config/database.js';

const router = express.Router();

// Validasi data resep
const recipeSchema = z.object({
  judul: z.string().trim().min(1).max(150),
  kategori: z.string().trim().min(1).max(50),
  waktu: z.coerce.number().int().min(1),
  porsi: z.coerce.number().int().min(1),
  deskripsi: z.string().max(2000).optional().default(''),
  bahan: z.array(z.string().trim().min(1)).default([]),
  langkah: z.array(z.string().trim().min(1)).default([]),
  favorit: z.boolean().optional().default(false)
});

// GET: Menampilkan semua resep milik pengguna
router.get('/', async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT id, judul, kategori, waktu, porsi, deskripsi,
              bahan, langkah, favorit, created_at
       FROM recipes
       WHERE user_id = $1
       ORDER BY created_at DESC`,
      [req.user.id]
    );

    res.json({ recipes: result.rows });
  } catch (error) {
    console.error('Gagal mengambil resep:', error.message);
    res.status(500).json({ message: 'Gagal mengambil data resep.' });
  }
});

// POST: Menambahkan resep baru
router.post('/', async (req, res) => {
  const parsed = recipeSchema.safeParse(req.body);

  if (!parsed.success) {
    return res.status(400).json({
      message: 'Data resep tidak valid.',
      errors: parsed.error.issues
    });
  }

  try {
    const {
      judul, kategori, waktu, porsi,
      deskripsi, bahan, langkah, favorit
    } = parsed.data;

    const result = await pool.query(
      `INSERT INTO recipes
       (user_id, judul, kategori, waktu, porsi, deskripsi,
        bahan, langkah, favorit)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       RETURNING *`,
      [
        req.user.id, judul, kategori, waktu, porsi,
        deskripsi, JSON.stringify(bahan),
        JSON.stringify(langkah), favorit
      ]
    );

    res.status(201).json({
      message: 'Resep berhasil disimpan.',
      recipe: result.rows[0]
    });
  } catch (error) {
    console.error('Gagal menyimpan resep:', error.message);
    res.status(500).json({ message: 'Gagal menyimpan resep.' });
  }
});

// PUT: Mengubah resep
router.put('/:id', async (req, res) => {
  const id = Number(req.params.id);

  if (!Number.isInteger(id) || id < 1) {
    return res.status(400).json({ message: 'ID resep tidak valid.' });
  }

  const parsed = recipeSchema.safeParse(req.body);

  if (!parsed.success) {
    return res.status(400).json({
      message: 'Data resep tidak valid.',
      errors: parsed.error.issues
    });
  }

  try {
    const {
      judul, kategori, waktu, porsi,
      deskripsi, bahan, langkah, favorit
    } = parsed.data;

    const result = await pool.query(
      `UPDATE recipes
       SET judul = $1, kategori = $2, waktu = $3,
           porsi = $4, deskripsi = $5, bahan = $6,
           langkah = $7, favorit = $8
       WHERE id = $9 AND user_id = $10
       RETURNING *`,
      [
        judul, kategori, waktu, porsi, deskripsi,
        JSON.stringify(bahan), JSON.stringify(langkah),
        favorit, id, req.user.id
      ]
    );

    if (result.rowCount === 0) {
      return res.status(404).json({ message: 'Resep tidak ditemukan.' });
    }

    res.json({
      message: 'Resep berhasil diperbarui.',
      recipe: result.rows[0]
    });
  } catch (error) {
    console.error('Gagal memperbarui resep:', error.message);
    res.status(500).json({ message: 'Gagal memperbarui resep.' });
  }
});

// DELETE: Menghapus resep
router.delete('/:id', async (req, res) => {
  const id = Number(req.params.id);

  if (!Number.isInteger(id) || id < 1) {
    return res.status(400).json({ message: 'ID resep tidak valid.' });
  }

  try {
    const result = await pool.query(
      `DELETE FROM recipes
       WHERE id = $1 AND user_id = $2
       RETURNING id`,
      [id, req.user.id]
    );

    if (result.rowCount === 0) {
      return res.status(404).json({ message: 'Resep tidak ditemukan.' });
    }

    res.json({ message: 'Resep berhasil dihapus.' });
  } catch (error) {
    console.error('Gagal menghapus resep:', error.message);
    res.status(500).json({ message: 'Gagal menghapus resep.' });
  }
});

export default router;

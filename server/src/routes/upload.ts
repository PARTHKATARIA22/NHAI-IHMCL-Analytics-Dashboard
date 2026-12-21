import { Router, type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';
import { getPool } from '../db/pool.js';
import { requireAuth, requireRole, requireVerified } from '../middleware/auth.js';
import { ingestTollWorkbook } from '../services/excelIngestion.js';

export const uploadRouter = Router();

const uploadMiddleware = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 25 * 1024 * 1024, // 25 MB limit
  },
  fileFilter: (_req, file, cb) => {
    const lower = file.originalname.toLowerCase();
    if (lower.endsWith('.xlsx') || lower.endsWith('.xls')) {
      cb(null, true);
    } else {
      cb(new Error('Only .xlsx and .xls Excel files are supported.'));
    }
  },
});

uploadRouter.use(requireAuth, requireVerified);

function handleSingleUpload(req: Request, res: Response, next: NextFunction) {
  uploadMiddleware.single('file')(req, res, (err) => {
    if (err) {
      res.status(400).json({
        status: 'error',
        message: err instanceof Error ? err.message : 'File upload failed.',
      });
      return;
    }
    next();
  });
}

uploadRouter.post(
  '/',
  requireRole('admin', 'ihmcl'),
  handleSingleUpload,
  async (req: Request, res: Response) => {
    if (!req.file) {
      res.status(400).json({
        status: 'error',
        message: 'Please attach an Excel file (.xls or .xlsx) under the "file" field.',
      });
      return;
    }

    try {
      const summary = await ingestTollWorkbook(
        req.file.buffer,
        req.file.originalname,
        req.user!.id
      );

      res.status(201).json({
        status: 'ok',
        message: `Ingested ${summary.aggregatedRowCount} unique rows (${summary.duplicatesMerged} duplicate keys merged).`,
        summary,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Excel ingestion failed.';
      const status =
        message.startsWith('Row ') || message.startsWith('Could not find') ? 400 : 500;
      res.status(status).json({ status: 'error', message });
    }
  }
);

uploadRouter.get(
  '/batches',
  requireRole('admin', 'ihmcl'),
  async (_req: Request, res: Response) => {
    try {
      const db = getPool();
      const result = await db.query<{
        id: string;
        file_name: string;
        row_count: number;
        status: string;
        uploaded_at: Date;
        uploaded_by: string;
        uploader_email: string | null;
        uploader_name: string | null;
        active_txn_rows: string;
      }>(
        `SELECT
           ub.id,
           ub.file_name,
           ub.row_count,
           ub.status,
           ub.uploaded_at,
           ub.uploaded_by,
           up.email AS uploader_email,
           up.full_name AS uploader_name,
           COUNT(tt.id)::text AS active_txn_rows
         FROM upload_batches ub
         LEFT JOIN user_profiles up ON up.id = ub.uploaded_by
         LEFT JOIN toll_transactions tt ON tt.batch_id = ub.id
         GROUP BY ub.id, up.email, up.full_name
         ORDER BY ub.uploaded_at DESC`
      );

      res.json({
        status: 'ok',
        batches: result.rows.map((r) => ({
          id: r.id,
          fileName: r.file_name,
          rowCount: r.row_count,
          activeTxnRows: Number(r.active_txn_rows),
          status: r.status,
          uploadedAt: r.uploaded_at.toISOString(),
          uploadedBy: {
            id: r.uploaded_by,
            email: r.uploader_email,
            fullName: r.uploader_name,
          },
        })),
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to load upload batches.';
      res.status(500).json({ status: 'error', message });
    }
  }
);

uploadRouter.delete(
  '/batches/:id',
  requireRole('admin'),
  async (req: Request, res: Response) => {
    const batchId = req.params.id;
    const db = getPool();
    const client = await db.connect();

    try {
      await client.query('BEGIN');

      const existing = await client.query<{ id: string }>(
        `SELECT id FROM upload_batches WHERE id = $1`,
        [batchId]
      );
      if (existing.rows.length === 0) {
        await client.query('ROLLBACK');
        res.status(404).json({ status: 'error', message: 'Upload batch not found.' });
        return;
      }

      const deletedTxns = await client.query(
        `DELETE FROM toll_transactions WHERE batch_id = $1`,
        [batchId]
      );

      await client.query(`DELETE FROM upload_batches WHERE id = $1`, [batchId]);
      await client.query('COMMIT');

      res.json({
        status: 'ok',
        deletedBatchId: batchId,
        deletedTransactionRows: deletedTxns.rowCount ?? 0,
      });
    } catch (err) {
      await client.query('ROLLBACK');
      const message = err instanceof Error ? err.message : 'Unable to rollback upload batch.';
      res.status(500).json({ status: 'error', message });
    } finally {
      client.release();
    }
  }
);

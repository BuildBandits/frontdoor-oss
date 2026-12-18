import express from 'express';
import { authenticate, isAdminEditor } from '../middleware/auth.js';
import { getUpdateNotice } from '../services/releaseCheck.js';

const router = express.Router();

// New Frontdoor release, for owners and admins only: read-only admins and users cannot act on an upgrade.
router.get('/', authenticate, isAdminEditor, async (req, res) => {
  res.json({ update: await getUpdateNotice() });
});

export default router;

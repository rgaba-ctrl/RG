const express = require("express");
const multer  = require("multer");
const fetch   = require("node-fetch");
const cors    = require("cors");

const app    = express();
const upload = multer({ storage: multer.memoryStorage() });
const PORT   = process.env.PORT || 3000;

// Allow requests from any origin (Cloud Pages is on a *.exacttarget.com or custom domain)
app.use(cors());

// Health check — Render uses this to confirm the service is up
app.get("/", (req, res) => res.json({ status: "ok", service: "waba-media-proxy" }));

/**
 * POST /upload
 * Body (multipart/form-data):
 *   file        — the media file
 *   app_id      — Meta App ID
 *   access_token — Meta access token
 *
 * Returns: { handle: "4:abc123…" } on success
 *          { error: "…" }          on failure
 */
app.post("/upload", upload.single("file"), async (req, res) => {
  const { app_id, access_token } = req.body;
  const file = req.file;

  if (!file)         return res.status(400).json({ error: "No file provided" });
  if (!app_id)       return res.status(400).json({ error: "app_id is required" });
  if (!access_token) return res.status(400).json({ error: "access_token is required" });

  try {
    // ── Step 1: create upload session ────────────────────────────
    const sessionUrl =
      `https://graph.facebook.com/v19.0/${encodeURIComponent(app_id)}/uploads` +
      `?file_name=${encodeURIComponent(file.originalname)}` +
      `&file_length=${file.size}` +
      `&file_type=${encodeURIComponent(file.mimetype)}` +
      `&access_token=${encodeURIComponent(access_token)}`;

    const sessionRes  = await fetch(sessionUrl, { method: "POST" });
    const sessionData = await sessionRes.json();

    if (!sessionData.id) {
      const msg = sessionData.error
        ? `${sessionData.error.message} (code ${sessionData.error.code})`
        : "Failed to create upload session";
      return res.status(502).json({ error: msg });
    }

    // ── Step 2: upload the file bytes ─────────────────────────────
    const uploadRes  = await fetch(`https://graph.facebook.com/v19.0/${sessionData.id}`, {
      method:  "POST",
      headers: {
        "Authorization": `OAuth ${access_token}`,
        "file_offset":   "0",
        "Content-Type":  file.mimetype
      },
      body: file.buffer
    });

    const uploadData = await uploadRes.json();

    if (!uploadData.h) {
      const msg = uploadData.error
        ? `${uploadData.error.message} (code ${uploadData.error.code})`
        : "Upload succeeded but no handle was returned";
      return res.status(502).json({ error: msg });
    }

    return res.json({ handle: uploadData.h });

  } catch (err) {
    return res.status(500).json({ error: `Proxy error: ${err.message}` });
  }
});

app.listen(PORT, () => console.log(`waba-media-proxy listening on port ${PORT}`));

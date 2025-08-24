// backend/index.js
require('dotenv').config();
const express = require('express');
const cors = require('cors');
const OpenAI = require('openai');

const app = express();
app.use(cors());
app.use(express.json());

// Healthcheck
app.get('/', (_req, res) => {
  res.send('EasyJourney backend up ✅');
});

// Cliente OpenAI (SDK v4/v5)
const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
});

// Endpoint de onboarding con reintentos y manejo de 429
app.post('/api/onboarding', async (req, res) => {
  const { messages } = req.body;
  if (!Array.isArray(messages)) {
    return res.status(400).json({ error: '`messages` debe ser un array' });
  }

  const maxRetries = 3;
  const baseDelayMs = 800;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const completion = await openai.chat.completions.create({
        model: 'gpt-4o-mini',
        messages,
      });

      const msg = completion.choices?.[0]?.message;
      return res.json(msg || { role: 'assistant', content: 'Sin respuesta' });
    } catch (err) {
      const status = err?.status || err?.response?.status;
      const detail = err?.response?.data?.error?.message || err?.message || 'Error';
      console.error('OpenAI error:', status, detail);

      // Reintentos con backoff si es 429 (cuota/rate limit)
      if (status === 429 && attempt < maxRetries) {
        const retryAfterHeader = err?.response?.headers?.['retry-after'];
        const retryAfterMs = retryAfterHeader ? Number(retryAfterHeader) * 1000 : null;
        const backoff = retryAfterMs || baseDelayMs * Math.pow(2, attempt);
        await new Promise(r => setTimeout(r, backoff));
        continue;
      }

      if (status === 429) {
        return res.status(429).json({
          error: 'Límite de cuota o de velocidad alcanzado. Revisa tu plan/billing o reduce la frecuencia.',
        });
      }
      return res.status(500).json({ error: 'Algo salió mal con OpenAI' });
    }
  }
});

const PORT = process.env.PORT || 3001;
app.listen(PORT, () => {
  console.log(`🚀 Backend corriendo en http://localhost:${PORT}`);
});

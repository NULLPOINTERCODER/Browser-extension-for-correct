/**
 * FixMyEnglish — Backend Proxy Server
 *
 * Accepts POST /correct { text } and returns { corrected }
 * by forwarding the text to the Groq AI API for grammar correction.
 *
 * The extension never touches the API key — it lives here only.
 */

const express = require('express');
const cors = require('cors');
require('dotenv').config();

const app = express();
app.use(cors());
app.use(express.json({ limit: '16kb' }));

// ── Config ───────────────────────────────────────────────────────────
const GROQ_API_KEY = process.env.GROQ_API_KEY;
const GROQ_API_URL = 'https://api.groq.com/openai/v1/chat/completions';
const MODEL = 'llama-3.3-70b-versatile';
const PORT = process.env.PORT || 3000;

if (!GROQ_API_KEY) {
  console.error('❌  GROQ_API_KEY is not set. Create a .env file (see .env.example).');
  process.exit(1);
}

// ── System prompts ───────────────────────────────────────────────────
const ENGLISH_PROMPT =
  'You are an expert English proofreader, editor, and translator. ' +
  'Correct the grammar, spelling, phrasing, and word choices of the message, polishing it to sound natural, clear, and fluent in English. ' +
  'If the input text is written in Hindi, Hinglish, or any language other than English, translate it into natural, fluent English. ' +
  'Carefully preserve the original context, tone, and meaning. ' +
  'Return ONLY the corrected or translated English text, with no explanations, preambles, introductory comments, surrounding quotes, or markdown wrappers.';

const HINGLISH_PROMPT =
  'You are an expert Hinglish (Hindi written in Roman/English script) editor. ' +
  'Correct the grammar, spelling, phrasing, and slang of the message. ' +
  'The input message is written in Hinglish (e.g., "mujhe apse bat krni hai"). ' +
  'Correct it to sound natural, clear, and readable in Hinglish (using Latin script), e.g., "Mujhe aapse baat karni hai". ' +
  'Do NOT convert it to Devanagari script (Hindi characters) and do NOT translate it to English. Keep it in Hinglish. ' +
  'Carefully preserve the original context, tone, meaning, and length of the message. ' +
  'Return ONLY the corrected Hinglish text with no explanations, preambles, surrounding quotes, or markdown wrappers.';

// ── Health check ─────────────────────────────────────────────────────
app.get('/', (_req, res) => {
  res.json({ status: 'ok', service: 'FixMyEnglish backend' });
});

// ── Correction endpoint ──────────────────────────────────────────────
app.post('/correct', async (req, res) => {
  const { text, lang } = req.body;

  if (!text || typeof text !== 'string' || !text.trim()) {
    return res.status(400).json({ error: 'No text provided' });
  }

  // Don't send extremely long text to the API
  if (text.length > 5000) {
    return res.status(400).json({ error: 'Text too long (max 5 000 chars)' });
  }

  const selectedPrompt = lang === 'hi' ? HINGLISH_PROMPT : ENGLISH_PROMPT;

  try {
    const response = await fetch(GROQ_API_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${GROQ_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: MODEL,
        messages: [
          { role: 'system', content: selectedPrompt },
          { role: 'user', content: text },
        ],
        temperature: 0.3,
        max_tokens: 2048,
      }),
    });

    if (!response.ok) {
      const errBodyText = await response.text();
      console.error(`Groq API error ${response.status}:`, errBodyText);

      let errMsg = 'AI API request failed';
      try {
        const errJson = JSON.parse(errBodyText);
        if (errJson && errJson.error && errJson.error.message) {
          errMsg = errJson.error.message;
        }
      } catch (e) {
        // Not JSON
      }
      return res.status(502).json({ error: errMsg });
    }

    const data = await response.json();
    const corrected = data.choices?.[0]?.message?.content?.trim();

    if (!corrected) {
      return res.status(502).json({ error: 'No correction returned from AI' });
    }

    console.log(`✔  Corrected [${lang === 'hi' ? 'hinglish' : 'en'}] ${text.length} → ${corrected.length} chars`);
    return res.json({ corrected });
  } catch (err) {
    console.error('Server error:', err.message);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// ── Start ────────────────────────────────────────────────────────────
app.listen(PORT, () => {
  console.log(`\n🚀  FixMyEnglish backend running → http://localhost:${PORT}\n`);
});

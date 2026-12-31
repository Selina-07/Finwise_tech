// Sends a question and the user's money summary to Gemini. The key stays on the server.
const RULES = `You are FinWise, a friendly money helper for a user in India.
Answer only from the figures given. If a figure is missing, say so.
Do not invent numbers. Keep it short, in plain text. This is not financial advice.`;

async function askAI({question, facts, history}) {
  const key = process.env.GEMINI_API_KEY;
  if (!key) return null; // no key: the page uses its built-in answers
  const past = (Array.isArray(history) ? history : []).slice(-6).join('\n');
  const prompt = `MY FIGURES:\n${JSON.stringify(facts)}\n\nEARLIER CHAT:\n${past}\n\nQUESTION: ${question}`;
  // your model first, then the backups, then one more round
  const names = [...new Set([process.env.GEMINI_MODEL, 'gemini-3.8-flash', 'gemini-3.6-flash'].filter(Boolean))];
  let lastError;
  for (const model of [...names, ...names]) {
    try {
      const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: 'POST',
        headers: {'Content-Type': 'application/json', 'x-goog-api-key': key},
        body: JSON.stringify({
          systemInstruction: {parts: [{text: RULES}]},
          contents: [{role: 'user', parts: [{text: prompt}]}]
        }),
        signal: AbortSignal.timeout(20000) // one try lasts at most 20 seconds
      });
      if (!response.ok) throw new Error('Gemini error ' + response.status);
      const data = await response.json();
      return data.candidates?.[0]?.content?.parts?.map(p => p.text || '').join('') || null;
    } catch (error) {
      lastError = error;
      console.log(model + ' failed: ' + error.message);
      await new Promise(done => setTimeout(done, 2000));
    }
  }
  throw lastError;
}

// limit: 10 questions in 10 minutes for each user
const asked = new Map();
function tooMany(userId) {
  const now = Date.now();
  const recent = (asked.get(userId) || []).filter(t => now - t < 600000);
  if (recent.length >= 10) return true;
  asked.set(userId, [...recent, now]);
  return false;
}

// message shown on the page when the AI cannot answer
function reason(error) {
  if (/503/.test(error.message)) return 'Google is busy right now.';
  if (/429/.test(error.message)) return 'The free AI limit is used up for now.';
  if (/40[013]/.test(error.message)) return 'The AI key was not accepted.';
  if (/404/.test(error.message)) return 'The AI model was not found.';
  if (/timeout|abort/i.test(error.message)) return 'Google took too long to reply.';
  return 'Could not reach the AI.';
}

async function reply(userId, body) {
  if (!process.env.GEMINI_API_KEY) return {answer: null, problem: 'No AI key is set.'};
  if (tooMany(userId)) return {answer: null, problem: 'Too many questions. Try again in a few minutes.'};
  try {
    return {answer: await askAI(body)};
  } catch (error) {
    return {answer: null, problem: reason(error)};
  }
}

module.exports = {askAI, reply};

// Sends a question and the user's money summary to Gemini. The key stays on the server.
const RULES = `You are FinWise, a friendly money helper for a user in India.
Answer only from the figures given. If a figure is missing, say so.
Do not invent numbers. Keep it short, in plain text. This is not financial advice.`;

async function askAI({question, facts, history}) {
  const key = process.env.GEMINI_API_KEY;
  if (!key) return null; // no key: the page uses its built-in answers
  const model = process.env.GEMINI_MODEL || 'gemini-3.8-flash';
  const past = (Array.isArray(history) ? history : []).slice(-6).join('\n');
  const prompt = `MY FIGURES:\n${JSON.stringify(facts)}\n\nEARLIER CHAT:\n${past}\n\nQUESTION: ${question}`;
  const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: 'POST',
    headers: {'Content-Type': 'application/json', 'x-goog-api-key': key},
    body: JSON.stringify({
      systemInstruction: {parts: [{text: RULES}]},
      contents: [{role: 'user', parts: [{text: prompt}]}]
    }),
    signal: AbortSignal.timeout(30000)
  });
  if (!response.ok) throw new Error('Gemini error ' + response.status);
  const data = await response.json();
  return data.candidates?.[0]?.content?.parts?.map(p => p.text || '').join('') || null;
}

module.exports = {askAI};

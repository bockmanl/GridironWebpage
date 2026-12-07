async function postJson(url, options, provider) {
  let response
  try {
    response = await fetch(url, {
      ...options,
      signal: AbortSignal.timeout(15000),
    })
  } catch {
    throw new Error(`${provider} request could not be completed.`)
  }

  if (!response.ok) {
    throw new Error(`${provider} returned HTTP ${response.status}.`)
  }

  try {
    return await response.json()
  } catch {
    throw new Error(`${provider} returned an invalid response.`)
  }
}

function parseJson(text, provider) {
  if (typeof text !== 'string' || !text.trim()) {
    throw new Error(`${provider} returned no structured response.`)
  }

  try {
    const parsed = JSON.parse(text)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('Expected a JSON object.')
    }
    return parsed
  } catch {
    throw new Error(`${provider} returned invalid JSON.`)
  }
}

export async function generateStructuredJson({
  systemPrompt,
  userPrompt,
  responseSchema,
}) {
  const geminiKey = process.env.GEMINI_API_KEY?.trim()
  if (geminiKey) {
    const model = process.env.GEMINI_MODEL?.trim() || 'gemini-3.5-flash-lite'
    const result = await postJson(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(geminiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          system_instruction: { parts: [{ text: systemPrompt }] },
          contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
          generationConfig: {
            responseMimeType: 'application/json',
            responseSchema,
          },
        }),
      },
      'Gemini',
    )
    const text = result.candidates?.[0]?.content?.parts
      ?.map((part) => part.text ?? '')
      .join('')
    return parseJson(text, 'Gemini')
  }

  const openAiKey = process.env.OPENAI_API_KEY?.trim()
  if (openAiKey) {
    const model = process.env.OPENAI_MODEL?.trim() || 'gpt-4o-mini'
    const result = await postJson(
      'https://api.openai.com/v1/chat/completions',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${openAiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt },
          ],
          response_format: { type: 'json_object' },
        }),
      },
      'OpenAI',
    )
    return parseJson(result.choices?.[0]?.message?.content, 'OpenAI')
  }

  return null
}

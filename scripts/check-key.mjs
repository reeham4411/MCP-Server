// Checks that the Gemini key in .env works. It only looks up the model, so it uses no tokens.
const key = process.env.GEMINI_API_KEY?.trim();
const model = process.env.GEMINI_MODEL?.trim() || 'gemini-3.8-flash';

if (!key) {
  console.error('No key found. Put it in the .env file, after GEMINI_API_KEY=, and save the file.');
  process.exitCode = 1;
} else {
  try {
    // Sent as a header, not in the address, so it cannot end up in logs.
    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}`, {
      headers: { 'x-goog-api-key': key },
      signal: AbortSignal.timeout(20_000),
    });
    if (response.ok) console.log(`Your key works and can see ${model}.`);
    else {
      const message = (await response.json().catch(() => undefined))?.error?.message ?? response.statusText;
      console.error(`Google did not accept this (HTTP ${response.status}): ${message.replaceAll(key, '[key]')}`);
      process.exitCode = 1;
    }
  } catch (error) {
    console.error(`Could not reach Google: ${error.cause?.message ?? error.message}`);
    process.exitCode = 1;
  }
}

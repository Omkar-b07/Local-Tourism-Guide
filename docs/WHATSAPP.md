# WhatsApp and Make integration

For the direct WhatsApp test-number integration without LeminAI, see [the student guide](NO-COST.md). The instructions below refer only to the separate Make route.

## Choose a provider

The poster shows LeminAI between WhatsApp and Make. If the institute provides that account, use its inbound webhook and outbound reply action. Provider-specific field names and credentials must come from the account’s actual event payload. Alternatively use [Make's WhatsApp Business Cloud modules](https://apps.make.com/whatsapp-business-cloud) with an authorised test number.

This project supplies the HTTP endpoint and adapter contract. Make handles WhatsApp delivery. You must connect and test the provider and Make scenario in your own accounts. The endpoint expects normalised JSON. It is not a direct Meta webhook callback.

## Build the scenario

1. Choose a provider trigger for incoming messages. For the Business Cloud integration use **Watch Events**. Filter out outgoing echoes, status receipts and duplicate message IDs to avoid loops and repeated charges. For LeminAI, use a Make custom webhook and map a captured test message.
2. Save the incoming sender and message ID inside Make for routing. Download image or voice attachments with the provider's authenticated media module. Restrict accepted sizes before base64 encoding. Do not pass remote media URLs to the backend.
3. Use **JSON → Create JSON** or the HTTP module's structured JSON editor. Map the inbound fields to the contract below. Omit fields that are not present. Do not manually concatenate unescaped message text into JSON.
4. Add **HTTP → Make a request**. POST to the **Webhook** stack output. Set `Content-Type: application/json` and `Authorization: Bearer YOUR_WEBHOOK_SECRET` using private connection settings. Enable response parsing.
5. Use the provider’s **Send a Message** action to send the returned `text` to the original sender. If `imagePath` is present, combine the website origin with that path using a single slash, fetch the image, upload it using the provider’s media module and send it separately. If `audioBase64` exists, decode it as MP3, upload it and send an audio message. Use the provider's allowed media formats and reply rules.
6. Test with your own opted-in number. Check both Make history and the phone. Configure limited retries for transient failures. Keep payload retention short and avoid exposing incoming media, location and secrets in Make logs.

## Request contract

| Field | Meaning |
| --- | --- |
| `from` | Required sender identifier, string up to 128 characters. The application uses an HMAC for short-lived context. |
| `text` | The question or media caption. Up to 600 characters. |
| `lang` | Optional `en`, `hi` or `mr`. Devanagari text can also trigger language detection. |
| `location` | Optional numeric pair in latitude, longitude order. |
| `days` | Optional itinerary length of 1 or 2. |
| `media` | Optional object with `mime` and raw base64 `data`. No data URL prefix. Maximum 1,500,000 bytes decoded. |
| `voice` | Boolean. Set to true for an optional English or Hindi MP3 reply when Polly is enabled. |

Supply at least a question, a location, a day count or a supported file. Valid MIME types are `image/jpeg`, `image/png`, `audio/ogg`, `audio/mpeg`, `audio/wav` and `audio/mp4`. Check provider codec support before presenting. Voice notes need Gemini. Marathi receives text and can use an installed browser voice in the web app.

```json
{
  "from": "demo-visitor",
  "text": "Suggest places to visit in Pune this weekend",
  "lang": "en",
  "voice": false
}
```

Send `{"from":"demo-visitor","text":"Tell me about Sinhagad Fort"}` followed by `{"from":"demo-visitor","text":"Show nearby hotels and restaurants"}`. The response should link to searches around Sinhagad. A location-only example is `{"from":"demo-visitor","location":[18.5195,73.8553]}`.

The response contains `text`, `lang`, `engine`, `imagePath` and optional `audioBase64`. The engine can be `local`, `gemini` or `rekognition`. The HTTP adapter does not send anything externally on its own.

## Local checks

- `npm run demo` runs the poster’s example conversation against the server handler in an isolated local simulation. No external delivery takes place.
- For an HTTP test, set a strong `WEBHOOK_SECRET` inside the ignored `.env` file and run `npm start`. In Postman, POST the sample JSON to `http://127.0.0.1:3000/api/whatsapp` with a Bearer token matching that value. Make cannot access this loopback URL.
- A missing or incorrect key returns 401. Invalid JSON or unsupported attachments return 400. Oversize request bodies return 413. A non-JSON content type returns 415. A provider failure can still return a useful text fallback with HTTP 200.

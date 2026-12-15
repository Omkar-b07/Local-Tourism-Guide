# Three-minute demonstration

For the signed Meta webhook exercise and test-number instructions, see [the student setup guide](NO-COST.md).

## 0:00–0:30 • Explain the problem

“A tourist has one weekend in Pune and keeps switching between travel blogs, maps and messaging apps. Pune Trails lets them ask for places, plan the visit and open routes from the same conversation.”

Start the app with `npm start`. Open [the local guide](http://127.0.0.1:3000/) and show the illustrated catalogue. Keep your terminal and admin key off the shared screen.

## 0:30–1:15 • Find a place

1. Ask **Suggest places to visit in Pune this weekend**.
2. Select **Sinhagad Fort**. Point out the recommended time, straight-line distance and food tip. Save it with the heart and close the details.
3. Ask **Show me nearby hotels and restaurants**. Open a Maps link if connected. The previous stop gives the follow-up its context.
4. Switch to Marathi and ask **मला पुण्यात किल्ले दाखवा**. Return to English.

## 1:15–2:00 • Plan a trip

Open **Trip planner**, choose **Two days** and **Highlights**, then **Create itinerary**. Explain that the old-city stops are grouped together to avoid travelling across Pune for every stop. Use **Copy** for a shareable route. Open **Saved** to find the fort again.

For a no-key image example, open the camera button, download the sample and select the same file. Explain that this matches the bundled artwork byte for byte. Cloud inference is required to suggest a landmark from an unfamiliar photo.

## 2:00–2:35 • Show the WhatsApp contract

In a second terminal run `npm run demo`. Show the weekend request, Sinhagad follow-up and Marathi plan. These are real calls to the same request handler in a local simulation. For connected WhatsApp, use the test number and verify the reply on a phone before presenting.

## 2:35–3:00 • Show the architecture and results

Open the four-square dashboard icon and use the admin key privately. Show the recent **web** requests. Simulation activity uses an isolated folder. Edit an English tip, verify the detail page, then restore the original. Finish with the diagram in the README.

### Questions a reviewer might ask

- **Where is the AI?** When enabled, Gemini interprets text, voice or photos and selects known place IDs. Rekognition provides scene labels. The route schedule, distances and map links come from code.
- **Why is a local mode useful?** It lets the basic guide answer without network calls, paid keys or model availability. Describe the mode actually running.
- **How do you avoid a fabricated route?** The server validates the model’s IDs against the catalogue and builds directions from stored coordinates. Free-form AI explanations still need checking.
- **How do you protect personal data?** The guide stores coarse analytics. For WhatsApp follow-ups, an HMAC of the sender ID keys a 30-minute context containing the last place. The provider and Make have their own retention settings.
- **What would you improve?** Add verified opening-hours feeds, road travel times, more languages and more cities. Measure results against a labelled set of tourist questions and landmark photographs.

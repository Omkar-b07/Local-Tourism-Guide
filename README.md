# Pune Trails · Local Tourism Guide

**AWS Batch Hackathon • Project 3**

**[Open the AWS demo](https://r22y7vy3qb.execute-api.ap-south-1.amazonaws.com/)** · Mumbai region · [Presentation guide](docs/DEMO.md)

Try **Plan a two-day trip in Pune**, select **Sinhagad Fort**, then ask **Show nearby hotels and restaurants**. The web demo uses the local catalogue on AWS Lambda. WhatsApp and cloud AI require separate setup. If the temporary demo is offline, follow [Run in under a minute](#run-in-under-a-minute).

![Illustrated gateway and hills of Pune](web/images/pune.jpg)

A visitor asks *“Suggest places to visit in Pune this weekend.”* Pune Trails recommends stops, shows suggested visit windows and opens directions. A follow-up such as *“Hotels and restaurants nearby”* uses the last selected landmark. The same guide powers the web app and a WhatsApp webhook.

## WhatsApp test number and AWS Free plan

[Follow the student setup guide](docs/NO-COST.md) to verify a Free plan, test a signed webhook offline and set up a Meta test number without LeminAI. Run `npm run whatsapp:demo` for a simulation with no network requests. The direct `/whatsapp` callback supports incoming text and location with replies to one verified test sender. The separate `/api/whatsapp` adapter supports the Make workflow and optional media processing.

## Run in under a minute

Use [Node.js 24 LTS](https://nodejs.org/). The local app uses built-in Node modules. There is no dependency installation, database setup or cloud account required for the catalogue demo.

1. Clone or download this repository and open its root folder in a terminal.
2. Run `npm start` or double-click `Start-Windows.cmd` on Windows.
3. Open [http://127.0.0.1:3000](http://127.0.0.1:3000). Leave the terminal open. Its temporary admin key unlocks the grid icon in the header.
4. Run `npm test` and `npm run demo` in a second terminal. The demo runs a four-message WhatsApp simulation without contacting a phone or a paid service.

**[Three-minute presentation](docs/DEMO.md)** · **[AWS deployment](docs/DEPLOY.md)** · **[WhatsApp and Make setup](docs/WHATSAPP.md)**

## What works

| Feature | Local mode | Configured cloud mode |
| --- | --- | --- |
| Discovery | Nine illustrated Pune stops, search, filters, favourites and map links | Same catalogue with S3 image overrides and DynamoDB edits |
| Conversation | English, Marathi and Hindi keyword matching, location ranking and follow-ups | Gemini can interpret natural language and select verified catalogue IDs |
| Itinerary | One or two days, grouped routes and copyable directions | Gemini can choose a starting attraction, then the route planner groups stops |
| Image | Exact file matching for guide illustrations in the browser | Rekognition scene labels and optional Gemini image interpretation |
| Audio | Browser dictation and read-aloud where supported | Gemini accepts voice notes. Polly reads English and Hindi replies. Marathi uses browser speech or text |
| WhatsApp | Local simulation and authenticated HTTP endpoint | Use a Meta test number directly or connect a WhatsApp provider through Make |
| Dashboard | Change tips, fees, suggested times and images. View anonymous activity | Same interface via Lambda with private S3 and DynamoDB storage |

The public AWS API defaults to catalogue mode for web visitors. See deployment instructions to opt into paid inference. No cloud services, provider accounts or credentials are bundled with the repository.

## Architecture

```mermaid
flowchart TD
    W["WhatsApp user"] <--> P["WhatsApp provider"]
    P <--> M["Make scenario"]
    M <-->|JSON and media| G["API Gateway HTTP API"]
    X["Meta test number • optional direct mode"] -->|Signed callback| G
    B["Web guide and admin dashboard"] <--> G
    G <--> L["AWS Lambda • Node.js"]
    L -->|Direct test reply| X
    L --> R["Guide rules and route planner"]
    L <-->|Selection and multimodal input| A["Google Gemini"]
    L <--> D["DynamoDB • edits, activity and context"]
    L <--> S["S3 • place illustrations"]
    L --> V["Rekognition • scene labels"]
    L --> T["Polly • MP3 speech"]
    L --> K["SSM Parameter Store • secrets"]
```

The Lambda function serves the web app and API at the same origin. This keeps the dashboard serverless. The deployment does not need EC2 or the optional RDS database. A Make scenario translates the messaging provider’s event into the contract documented in [WHATSAPP.md](docs/WHATSAPP.md).

## Try these prompts

| Prompt | Expected behaviour in catalogue mode |
| --- | --- |
| Suggest places to visit in Pune this weekend | Three starting points including Sinhagad |
| Plan a two-day trip in Pune | An old-city route and a second day around Sinhagad |
| Tell me about Aga Khan Palace | One place with a description, visit window and map |
| Show nearby hotels and restaurants | Maps searches around the last place |
| मला पुण्यात किल्ले दाखवा | Fort recommendations in Marathi |
| मुझे मंदिर दिखाओ | Temple recommendations in Hindi |

## Engineering notes

- `web/places.mjs` holds translated descriptions, point coordinates, approximate visit durations, interests and aliases. `web/guide.mjs` scores matches and uses the Haversine formula to rank by straight-line distance. The starting point is Pune Junction unless a visitor shares a location.
- `server/api.mjs` validates JSON, limits media size, checks separate access keys and formats responses. `server/ai.mjs` rejects model-supplied IDs outside the catalogue and falls back to the local guide.
- `server/local.mjs` binds to loopback. `server/lambda.mjs` adapts the same API to API Gateway payload v2. `template.yaml` describes the AWS infrastructure.
- `test/guide.test.mjs` tests routing, translations, privacy, authentication, webhook context, file validation and provider fallbacks. Cloud tests use stubs. Live AWS, Gemini and WhatsApp verification are separate deployment steps.
- Bookmarks and the latest plan stay in the browser. Analytics store intent, time, response engine, language, channel and place IDs. The application excludes raw questions, sender IDs, uploaded query media and GPS coordinates from analytics. Configured third-party services receive the inputs needed to process requests.

## Limits and sources

The catalogue is a curated prototype for Pune. The illustrations are AI-generated artwork, not reference photographs. Visit windows are suggestions, and fee categories are indicative. Confirm current entry rules, opening hours and prices with the venue. Nearby hotels and restaurants open Google Maps searches. There is no live booking, traffic, weather or event feed. Photo suggestions can be wrong. Voice availability depends on language, browser and permissions.

Background references include [Pune District’s Shaniwar Wada page](https://pune.gov.in/en/tourist-place/shaniwarwada/), [Maharashtra Tourism’s Pune guide](https://maharashtratourism.gov.in/districts/pune/), [Maharashtra Tourism’s fort guide](https://www.maharashtratourism.gov.in/wp-content/uploads/2024/08/MH-Leaflet-Forts-Slides.pdf) and the [Dagdusheth temple schedule](https://www.dagdushethganpati.com/temple-schedule).

## Publishing a fresh ZIP to GitHub

If you already cloned the repository, use your normal Git workflow. For a fresh ZIP export, install Git, Node.js and [GitHub CLI](https://cli.github.com/). Run `npm run publish:github` or double-click `Publish-GitHub.cmd`. Check which account is shown before typing `y`. The script creates a **public** repository named `Local-Tourism-Guide`, pushes only the listed project files and checks the remote commit before printing the submission URL. It never force-pushes. If a repository already exists, inspect it before doing anything else.

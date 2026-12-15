# Deploying the AWS version

If you need to avoid paid plans, use [the Free plan check and student demo](NO-COST.md) first. The general deployment steps below do not enforce Free plan eligibility.

The local server requires no AWS setup. Use this guide only when you have permission to create resources in an AWS account. API Gateway, Lambda, S3, DynamoDB, CloudWatch, Rekognition, Polly and Gemini may incur charges. Review the SAM template, set a budget alert and check service availability for your chosen region before starting.

## 1. Prepare the account

Install Node.js 24, the [AWS CLI](https://docs.aws.amazon.com/cli/latest/userguide/getting-started-install.html) and the [AWS SAM CLI](https://docs.aws.amazon.com/serverless-application-model/latest/developerguide/install-sam-cli.html). Use your AWS lab or a named profile. Keep AWS credentials outside this project.

```sh
aws sts get-caller-identity
npm test
npm run package:aws
sam validate --template-file template.yaml --region ap-south-1
sam deploy --template-file template.yaml --guided --stack-name pune-trails --region ap-south-1
```

The packaging script rebuilds the generated `runtime/` folder from an explicit list. It excludes local settings, tests and logs. The deployment uses the AWS SDK v3 modules included with the managed Node.js 24 runtime. Use the template directly. Review the changeset and IAM roles before confirming. If a training account does not allow role creation, ask the lab administrator to supply an appropriate execution role.

The public routes serve the catalogue and accept questions. The dashboard and WhatsApp endpoint require separate bearer secrets. Public cloud inference is off until explicitly enabled. Throttling limits traffic but does not guarantee a spending cap. Only use a public endpoint for a controlled demonstration. Add user authentication, per-user quotas, provider budgets and monitoring before broader use.

## 2. Check stack outputs

```sh
aws cloudformation describe-stacks --stack-name pune-trails --region ap-south-1 --query "Stacks[0].Outputs" --output table
```

Open the **Website** URL and append `api/health` to check the health route. The **Webhook** URL is the HTTP destination for Make. Keep the **ImageBucket** private. The function serves bundled images when a key has no override. Saving an image on the dashboard stores the override under `images/<place-id>.jpg` with the detected MIME type. Restoring the original removes that override. The starter art does not require a bucket upload.

## 3. Configure secrets privately

In AWS Systems Manager Parameter Store, create a **SecureString** using the default AWS-managed key. Use the exact name from the **ConfigParameter** stack output, typically `/pune-trails/config`. Generate two different long random keys with a password manager. Store a JSON object in the console with these field names and your own values. Do not use the placeholders or save real values in Git.

```json
{
  "adminToken": "REPLACE_WITH_RANDOM_ADMIN_SECRET",
  "webhookSecret": "REPLACE_WITH_DIFFERENT_RANDOM_SECRET",
  "geminiKey": "REPLACE_WITH_GEMINI_API_KEY",
  "model": "gemini-3.5-flash-lite",
  "publicAI": false
}
```

Omit `geminiKey` to keep catalogue-only text matching. Use a multimodal model available to your account that supports the [Gemini generateContent API](https://ai.google.dev/api/generate-content) and JSON output. The Lambda function refreshes settings after a minute per warm instance. If the parameter is missing, the app disables admin access, the messaging bridge and Gemini.

- **publicAI false** enables the configured providers only on the authenticated WhatsApp route. Website users still get local recommendations and device speech.
- **publicAI true** also lets visitors call provider-backed web features at the account owner’s expense. Enable it only for a supervised test with appropriate access controls.
- The website's admin icon accepts `adminToken`. Make uses `webhookSecret`. Never put either value in browser source, URLs or screenshots.
- To try Gemini on your own computer, copy `.env.example` to `.env` and set `GEMINI_API_KEY`. Restart the local app. The desktop server binds only to `127.0.0.1`. Missing admin credentials generate a temporary key on startup.

## 4. Verify before presenting

1. Open the site, inspect a place and try a two-day itinerary.
2. Edit a tip in the dashboard, check the public result, then restore it. Confirm the activity in DynamoDB and an image replacement in S3.
3. Test authenticated messaging using [WHATSAPP.md](WHATSAPP.md). Check that the response says `gemini` when a valid key and a supported prompt are used. A `local` result means the rules answered.
4. Test a JPEG, then an English or Hindi voice request. Inspect the returned engine and audio field. Rekognition labels are generic scene cues. They cannot uniquely establish a landmark.
5. Review costs and logs. Never display actual secrets, message contents or private identifiers in the submission.

The activity partition has a 30-day DynamoDB TTL. Context records expire after 30 minutes and are ignored immediately on expiry. TTL deletion itself is asynchronous. Restoring the dashboard clears only the selected place's overrides.

## 5. Clean up

Disconnect the Make scenario first. Back up any edited images you want to keep and empty the stack’s image bucket after checking its name. Run `sam delete --stack-name pune-trails --region ap-south-1` and review the confirmation carefully. Remove the separately created parameter, any unused provider keys and any remaining log groups or deployment artifacts you no longer need. Review billing in the AWS console.

### References

[AWS Lambda with Node.js](https://docs.aws.amazon.com/lambda/latest/dg/lambda-nodejs.html) · [SAM deploy](https://docs.aws.amazon.com/serverless-application-model/latest/developerguide/sam-cli-command-reference-sam-deploy.html) · [Rekognition DetectLabels](https://docs.aws.amazon.com/rekognition/latest/APIReference/API_DetectLabels.html) · [Polly voices](https://docs.aws.amazon.com/polly/latest/dg/standard-voices.html) · [Gemini models](https://ai.google.dev/gemini-api/docs/models)

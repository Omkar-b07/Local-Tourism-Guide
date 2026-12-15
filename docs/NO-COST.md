# Student demo with no paid plan

Start with the offline checks. The optional cloud and phone paths need separate accounts and must be verified before presenting. Never upgrade your plan, enable paid templates or enter payment information for this exercise. The AWS and Meta accounts and their limits belong to the person running the demo.

## 1. Run locally

Install Node.js 24 and run these commands from the extracted project.

```sh
npm test
npm run whatsapp:demo
npm run whatsapp:demo -- "Two days in Pune"
```

The last two commands use synthetic signed WhatsApp events and a mock transport. They never send a message, contact a paid service or require a token. The original `npm run demo` exercises the separate Make endpoint. The web UI runs with `npm start`.

## 2. Optional AWS Free plan in Mumbai

AWS credits can be consumed. A credit balance by itself cannot establish your plan type or your invoice amount. Check [Billing](https://console.aws.amazon.com/billing/home#/bills) and [Free Tier](https://aws.amazon.com/free/free-tier-faqs/). If your plan is paid, expired or unknown, keep using the local demo.

In [AWS CloudShell in Mumbai](https://ap-south-1.console.aws.amazon.com/cloudshell/home?region=ap-south-1), use a fresh directory. Inspect the scripts before deploying.

```sh
git clone https://github.com/Omkar-b07/Local-Tourism-Guide.git
cd Local-Tourism-Guide
bash scripts/aws-demo.sh --check
```

This reads the [AWS plan state](https://docs.aws.amazon.com/cli/latest/reference/freetier/get-account-plan-state.html) and validates the packaged SAM application. It requires the AWS CLI, Node.js, Python 3 and SAM. The check stops on a paid plan, unknown status, missing balance or expiry. A current local AWS CLI can also read plan details with `npm run aws:check`. Never share credentials or the full command output publicly.

For a supervised **public** demonstration using eligible credits, run `bash scripts/aws-demo.sh --deploy`. It checks the plan again and requests a stack changeset review. Confirm only if the account, region, permissions and resource list are correct. The script creates a new `pune-trails-demo` stack and leaves any existing stack untouched. SAM can create a managed packaging bucket. A check at launch cannot enforce a future spending cap. Do not switch to Paid, join an organisation or enable paid services. Monitor your remaining balance, expiry and Bills page.

The initial stack has public catalogue and chat routes, a private image bucket and anonymous DynamoDB activity. Public AI, the admin login and WhatsApp callbacks are disabled without configuration. Open the **Website** stack output, ask for a day plan and confirm a valid response. **MetaTestCallback** ends in `/whatsapp`. **Webhook** ends in `/api/whatsapp` and is for [Make](WHATSAPP.md). Choose one WhatsApp route for each demo.

## 3. Get a Meta test number

1. Open [Meta for Developers](https://developers.facebook.com/apps/). Register as a developer if prompted. Create an app with the WhatsApp use case for messaging customers. Follow the [official quickstart](https://developers.facebook.com/documentation/business-messaging/whatsapp/get-started).
2. Under **Connect on WhatsApp**, open **Basic setup → Step 1. Try it out** or **API Setup**. Select the Meta-provided **test** phone number under **From**. Add and verify your own WhatsApp number under **To**. Do not migrate your personal WhatsApp number into a business sender account.
3. Find the test **Phone Number ID** and generate a temporary access token. The **App Secret** is in the app's basic settings. Keep all secrets private. Use the Graph API version supported by your app.
4. The CloudShell helper below creates a separate verification token for you. For manual setup only, generate your own webhook verification token locally with `node -e "console.log(require('node:crypto').randomBytes(24).toString('hex'))"`. Treat the result as a secret. Never post credentials in chat, GitHub, slides or screenshots.
5. If a test number is unavailable or a payment method is required, stop and use the offline simulator.

## 4. Connect the test callback

Use only your own opted-in test number. The direct callback accepts text and location and answers with text and Maps links. It uses no Gemini, Rekognition or Polly calls. It ignores receipts, old messages, unapproved senders and unsupported media. No outbound templates, campaigns or scheduled messages are implemented. [Meta service pricing](https://business.whatsapp.com/products/platform-pricing) covers user-initiated service replies within the 24-hour window. This adapter only responds to fresh messages up to five minutes old.

### Option A • Lambda

For the deployed demo, run this in a private Mumbai CloudShell session from your existing clone. Check the script before pasting any secrets.

```sh
cd ~/Local-Tourism-Guide && git pull --ff-only && python3 scripts/setup-whatsapp.py
```

The helper checks the Free plan and stack, then prompts for the test **Phone Number ID**, verified recipient (country code and digits), Graph API version shown in the Meta request URL, App Secret and temporary access token. Type or paste one value at a time. Hidden input is intentional. Use only the Meta test number. The script creates one encrypted Standard parameter with public AI off, checks the Lambda verification challenge, then shows a private screen with the two fields to copy into Meta. No message goes to a phone during the check. Press Enter again to hide the fields. Rerun the command to recheck an existing setup. The helper never overwrites a parameter.

**Manual setup or renewal**

For an expired access token, edit only `whatsappTest.WA_ACCESS_TOKEN` in the existing encrypted parameter using the private AWS console. Preserve the rest of the JSON. Refresh any other incorrect settings there as needed. Do not paste secret values in shell commands.

For manual first-time setup, create a **Standard SecureString** in Systems Manager Parameter Store in Mumbai. Use the default AWS-managed key and the **ConfigParameter** name from the stack, normally `/pune-trails-demo/config`. Fill in the values privately in the console. If the parameter already exists, merge the new object into the existing settings instead of overwriting secrets. Keep `publicAI` false.

```json
{
  "publicAI": false,
  "whatsappTest": {
    "WA_TEST_MODE": "yes",
    "WA_PHONE_NUMBER_ID": "TEST_PHONE_NUMBER_ID",
    "WA_TEST_SENDER": "YOUR_VERIFIED_NUMBER_WITH_COUNTRY_CODE_DIGITS_ONLY",
    "WA_APP_SECRET": "META_APP_SECRET",
    "WA_ACCESS_TOKEN": "TEMPORARY_ACCESS_TOKEN",
    "WA_VERIFY_TOKEN": "YOUR_RANDOM_VERIFICATION_TOKEN",
    "WA_GRAPH_VERSION": "v25.0"
  }
}
```

Change the example Graph version to match the Meta dashboard as needed. For India, use `91` followed by your ten digits, with no plus sign or spaces. Allow a minute for the settings cache to refresh. Use **MetaTestCallback** as your callback URL. AWS stores a short-lived digest for duplicate prevention, a last-stop record and anonymous activity.

### Option B • Laptop only

Copy `.env.example` to `.env`. Set the same seven `WA_` fields in the ignored file. Keep the AI key blank. Run `npm run whatsapp:test` in one terminal. In another terminal, with [cloudflared](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/) installed, run `cloudflared tunnel --url http://127.0.0.1:8787`. Use the temporary HTTPS address followed by `/whatsapp`. The tunnel makes this isolated callback public. Only expose port 8787. The main app and admin dashboard use a different port. The local context expires after 30 minutes and clears on restart.

### Finish in Meta

Under **Basic setup → Step 2. Production setup → Configure Webhooks** (or **WhatsApp → Configuration**), enter your callback URL and the same `WA_VERIFY_TOKEN`. Select **Verify and save**, subscribe to the **messages** field and confirm the test WhatsApp account is connected to your app. See [Meta webhook verification](https://developers.facebook.com/documentation/business-messaging/whatsapp/webhooks/create-webhook-endpoint/).

Check the warning on your Meta dashboard. If the unpublished app is restricted to dashboard test webhooks, use the **messages** field’s test action. Sample events with a different sender or test number ID are acknowledged without a reply. An outbound test template, callback verification and dashboard tests each demonstrate a separate step. The offline demo shows a signed two-turn conversation. Keep the app unpublished for this exercise.

Only if Meta permits inbound test-number events, use the verified handset to message the test number **Tell me about Sinhagad Fort**. Then send **Hotels nearby**. Expect a Maps link for hotels near the fort. A successful callback verification alone does not prove delivery. Test both directions on the handset. Check token expiry, webhook subscription, the test sender ID and the phone number if no reply arrives.

### If the dashboard succeeds but your phone gets no reply

First check that **messages** shows **Subscribed**. The dashboard can send a sample event even if real incoming traffic is restricted. Keep the app unpublished and do not register a business number or add payment details for this check.

In your private Mumbai CloudShell terminal, from the existing clone, run the following command.

```sh
cd ~/Local-Tourism-Guide && git pull --ff-only && python3 scripts/setup-whatsapp.py --check
```

The check verifies the Free plan, uses read-only AWS calls and makes no changes to existing settings. Normal AWS usage can consume credits. Enter your verified personal number with country code, then the **test Phone Number ID** displayed by Meta. The optional WhatsApp Business Account ID enables read-only [phone number](https://developers.facebook.com/docs/graph-api/reference/whats-app-business-account/phone_numbers/) and [subscription](https://developers.facebook.com/docs/graph-api/reference/whats-app-business-account/subscribed_apps) checks with Meta using the saved token. If prompted, use the app ID to check which app is subscribed. Press Enter to skip optional IDs. Keep credentials private.

Close other tabs using the demo, wait for the prompt, then send **Tell me about Sinhagad Fort** from your verified handset to the Meta test chat. Press Enter in CloudShell. The helper sends no WhatsApp messages itself. The bot can respond if Meta forwards your message. The check reads only the conversation expiry time from DynamoDB. It uses a separate HTTPS callback challenge and checks Lambda invocation logs if the time did not advance.

| Result | What to do |
| --- | --- |
| `SENDER_MISMATCH` or `PHONE_ID_MISMATCH` | Compare the Step 1 numbers with the corresponding saved values. The sender is your verified personal number. The Phone Number ID belongs to Meta’s test number. |
| `TOKEN_REJECTED` | Renew the temporary access token as described above. |
| `ACCOUNT_MISMATCH`, `NO_SUBSCRIBED_APP` or `APP_NOT_LISTED` | Check that the selected test account and the Pune Trails app are linked. |
| `NO_RUN_SEEN` | The later callback reached Lambda, but no invocation was seen during the phone test. Check Meta’s delivery restrictions and subscriptions. Logs can be delayed. |
| `AWS_ACTIVITY` | The same function also serves the site. An invocation alone cannot establish that Meta sent a message. |
| `REPLY_ACCEPTED` | The last-place timestamp advanced after Meta accepted a reply. Confirm delivery on the handset. |
| `INCONCLUSIVE` or `CALLBACK_FAILED` | Check AWS access, log delivery and webhook configuration. Retry later if needed. |

For an offline presentation use `npm run whatsapp:demo` and describe it as a simulation. Run the offline diagnostic tests with `python3 test/test_whatsapp_check.py`.

## 5. End the demo

Disable the webhook subscription, revoke the temporary token and stop any local tunnel. Remove the test credentials. For AWS, save any work, empty only your demo image bucket after reviewing its contents and run `sam delete --stack-name pune-trails-demo --region ap-south-1`. Review the prompts. Remove any separately created demo parameter and check remaining log groups, packaging artifacts and billing. Never delete shared resources or unrelated stacks.

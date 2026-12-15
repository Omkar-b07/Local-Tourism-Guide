#!/usr/bin/env bash
# Run from the project root in AWS CloudShell. Default mode only checks and stages files.
set -euo pipefail
export AWS_PAGER="" SAM_CLI_TELEMETRY=0
region=ap-south-1
stack=pune-trails-demo
mode=${1:---check}
if [[ "$mode" != "--deploy" && "$mode" != "--check" ]]; then
  echo 'Use --check or --deploy.' >&2
  exit 2
fi
cd "$(dirname "$0")/.."
for cli in aws sam python3 node; do
  command -v "$cli" >/dev/null || { echo "Missing $cli. Use an up-to-date AWS CloudShell." >&2; exit 1; }
done

check_plan() {
  aws freetier get-account-plan-state --region us-east-1 --output json | python3 -c '
import json,sys,datetime
try:
    p=json.load(sys.stdin)
    if p["accountPlanType"]!="FREE" or p["accountPlanStatus"]!="ACTIVE": raise ValueError()
    c=p["accountPlanRemainingCredits"]
    if c["unit"]!="USD" or not float(c["amount"])>0: raise ValueError()
    expiry=datetime.datetime.fromisoformat(str(p["accountPlanExpirationDate"]).replace("Z","+00:00"))
    if expiry <= datetime.datetime.now(datetime.timezone.utc): raise ValueError()
except Exception:
    sys.exit("STOP. Cannot verify an active AWS Free plan with remaining credits and time. No deployment.")
print("Active AWS Free plan verified. Expiry (UTC)", expiry.astimezone(datetime.timezone.utc).isoformat())
'
}
check_plan
node scripts/stage.mjs
sam validate --template-file template.yaml --region "$region"
if [[ "$mode" == "--check" ]]; then
  echo 'Validation complete. No stack was deployed.'
  exit 0
fi
# Only create a new stack. Existing stacks and ambiguous access errors require review.
if output=$(aws cloudformation describe-stacks --stack-name "$stack" --region "$region" 2>&1); then
  echo "Stack $stack already exists. Leaving it unchanged."
  aws cloudformation describe-stacks --stack-name "$stack" --region "$region" --query 'Stacks[0].Outputs' --output table
  exit 0
elif [[ "$output" != *"does not exist"* || "$output" != *"ValidationError"* ]]; then
  echo 'Could not confirm that the stack name is unused. Stopping.' >&2
  exit 1
fi
check_plan
sam deploy --template-file template.yaml --stack-name "$stack" --region "$region" \
  --resolve-s3 --capabilities CAPABILITY_IAM --confirm-changeset --no-fail-on-empty-changeset
aws cloudformation describe-stacks --stack-name "$stack" --region "$region" --query 'Stacks[0].Outputs' --output table

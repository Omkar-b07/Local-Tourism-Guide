"""Private setup and read-only diagnostics for the Pune Trails test webhook in AWS CloudShell."""
from datetime import datetime, timezone
from getpass import getpass, GetPassWarning
from http.client import HTTPSConnection, HTTPException
import json
import re
import secrets
import subprocess
import sys
import time
import warnings

import boto3
from botocore.exceptions import ClientError

REGION = "ap-south-1"
STACK = "pune-trails-demo"
NAME = f"/{STACK}/config"


def check_plan():
    try:
        plan = json.loads(subprocess.check_output([
            "aws", "freetier", "get-account-plan-state", "--region", "us-east-1",
            "--output", "json", "--no-cli-pager"
        ], stderr=subprocess.DEVNULL))
        balance = plan["accountPlanRemainingCredits"]
        expiry = datetime.fromisoformat(plan["accountPlanExpirationDate"].replace("Z", "+00:00"))
        if (plan["accountPlanType"] == "FREE" and plan["accountPlanStatus"] == "ACTIVE"
                and balance["unit"] == "USD" and float(balance["amount"]) > 0
                and expiry > datetime.now(timezone.utc)):
            return
    except (OSError, subprocess.CalledProcessError, KeyError, TypeError, ValueError):
        pass
    sys.exit("Stopped. Could not confirm an active AWS Free plan with credits and time left.")


def callback_host():
    cf = boto3.client("cloudformation", region_name=REGION)
    stack = cf.describe_stacks(StackName=STACK)["Stacks"][0]
    outputs = {item["OutputKey"]: item["OutputValue"] for item in stack["Outputs"]}
    match = re.fullmatch(r"https://([a-z0-9]+\.execute-api\.ap-south-1\.amazonaws\.com)/whatsapp",
                         outputs.get("MetaTestCallback", ""))
    if not match or outputs.get("ConfigParameter") != NAME:
        sys.exit("Stopped. The stack outputs do not match the Pune Trails test callback.")
    return match.group(1)


def field(label, pattern):
    while True:
        value = getpass(label + " (hidden): ").strip()
        if re.fullmatch(pattern, value):
            return value
        print("Check the format and try again.")


def new_config():
    print("Paste one value at a time. Press Enter after each. Input stays hidden.")
    values = {
        "WA_TEST_MODE": "yes",
        "WA_PHONE_NUMBER_ID": field("Meta test Phone Number ID, digits only", r"[0-9]{5,30}"),
        "WA_TEST_SENDER": field("Your verified To number, e.g. 91 then ten digits", r"[1-9][0-9]{6,14}"),
        "WA_GRAPH_VERSION": field("Graph version from Meta, e.g. v25.0", r"v[0-9]{1,2}\.[0-9]"),
        "WA_APP_SECRET": field("Meta App Secret from App settings > Basic", r"\S{16,}"),
        "WA_ACCESS_TOKEN": field("Temporary WhatsApp access token, omit Bearer", r"\S{20,}"),
        "WA_VERIFY_TOKEN": secrets.token_hex(24),
    }
    if values["WA_APP_SECRET"] == values["WA_ACCESS_TOKEN"]:
        sys.exit("Stopped. The App Secret and access token must be different.")
    return {"publicAI": False, "whatsappTest": values}


def configure(ssm):
    try:
        current = ssm.get_parameter(Name=NAME, WithDecryption=True)["Parameter"]
    except ssm.exceptions.ParameterNotFound:
        config = new_config()
        encoded = json.dumps(config)
        if len(encoded.encode()) > 4096:
            sys.exit("Stopped. Check the pasted fields. Standard parameter size exceeded.")
        check_plan()
        ssm.put_parameter(Name=NAME, Type="SecureString", Tier="Standard",
                          Value=encoded, Overwrite=False)
        print("Saved encrypted test settings in", NAME)
        return config["whatsappTest"]["WA_VERIFY_TOKEN"]

    print("Existing settings left unchanged. Rechecking the saved callback.")
    if current["Type"] == "SecureString":
        config = json.loads(current["Value"])
        test = config.get("whatsappTest", {})
        token = test.get("WA_VERIFY_TOKEN", "")
        if test.get("WA_TEST_MODE") == "yes" and re.fullmatch(r"[A-Za-z0-9_-]{20,128}", token):
            return token
    sys.exit("This parameter already exists. Follow the manual merge steps in docs/NO-COST.md.")


def probe(host, token):
    # No redirects, no phone messages. Check the same GET challenge Meta uses.
    challenge = str(secrets.randbelow(10**12))
    url = f"/whatsapp?hub.mode=subscribe&hub.challenge={challenge}&hub.verify_token={token}"
    connection = HTTPSConnection(host, timeout=10)
    try:
        connection.request("GET", url)
        response = connection.getresponse()
        return response.status == 200 and response.read(32) == challenge.encode()
    except (OSError, HTTPException):
        return False
    finally:
        connection.close()


def graph_ids(test, account, edge):
    """Read one page of object IDs. Never follow a paging URL or print provider errors."""
    version = test["WA_GRAPH_VERSION"]
    if (not re.fullmatch(r"v[0-9]{1,2}\.[0-9]", version)
            or not re.fullmatch(r"[0-9]{5,30}", account)
            or edge not in ("phone_numbers", "subscribed_apps")):
        raise ValueError("Invalid Graph lookup")
    url = f"/{version}/{account}/{edge}"
    if edge == "phone_numbers":
        url += "?fields=id"
    conn = HTTPSConnection("graph.facebook.com", timeout=10)
    try:
        conn.request("GET", url, headers={"Authorization": "Bearer " + test["WA_ACCESS_TOKEN"]})
        response = conn.getresponse()
        payload = json.loads(response.read(131072))
        if response.status != 200:
            if payload.get("error", {}).get("code") == 190:
                sys.exit("RESULT: TOKEN_REJECTED. Renew the temporary access token in Parameter Store.")
            return None, False
        ids = {str(item.get("whatsapp_business_api_data", item)["id"]) for item in payload["data"]}
        return ids, not payload.get("paging", {}).get("next")
    except (OSError, HTTPException, ValueError, KeyError, TypeError, AttributeError):
        return None, False
    finally:
        conn.close()


def check_meta(test):
    print("Use the verified WhatsApp account that sent your message. Never paste a token here.")
    sender = field("Your WhatsApp number with country code, digits only", r"[1-9][0-9]{6,14}")
    if sender != test["WA_TEST_SENDER"]:
        sys.exit("RESULT: SENDER_MISMATCH. Check WA_TEST_SENDER in Parameter Store.")
    phone = field("Step 1: test Phone Number ID, digits only", r"[0-9]{5,30}")
    if phone != test["WA_PHONE_NUMBER_ID"]:
        sys.exit("RESULT: PHONE_ID_MISMATCH. Check WA_PHONE_NUMBER_ID in Parameter Store.")
    print("CHECK: Saved sender and test Phone Number ID match your inputs.")
    account = field("Optional: WhatsApp Business Account ID (Enter to skip)", r"(?:[0-9]{5,30})?")
    if not account:
        print("CHECK: Meta account lookup skipped.")
        return
    numbers, complete = graph_ids(test, account, "phone_numbers")
    if numbers is None:
        print("CHECK: Account lookup inconclusive. Check account ID and read permissions.")
    elif phone not in numbers and complete:
        sys.exit("RESULT: ACCOUNT_MISMATCH. Check the test WhatsApp Business Account ID.")
    elif phone in numbers:
        print("CHECK: Meta lists this test number on the account.")
    apps, complete = graph_ids(test, account, "subscribed_apps")
    if apps is None or (not apps and not complete):
        print("CHECK: Cannot verify the account subscription. Check it in Meta.")
    elif not apps:
        sys.exit("RESULT: NO_SUBSCRIBED_APP. Check the test account subscription in Meta.")
    else:
        app = field("Optional: Pune Trails App ID, digits only (Enter to skip)", r"(?:[0-9]{5,30})?")
        if app in apps:
            print("CHECK: Meta lists the Pune Trails app subscription. Also check the messages field.")
        elif app and complete:
            sys.exit("RESULT: APP_NOT_LISTED. Check the app and test account subscription in Meta.")
        else:
            print("CHECK: Specific app subscription unconfirmed.")


def recent_runs(logs, group, start, end):
    # This Lambda handles the website too. START records alone cannot identify a webhook.
    try:
        result = logs.filter_log_events(logGroupName=group, startTime=start, endTime=end,
                                        filterPattern='"START RequestId:"', limit=50)
        if result.get("nextToken") and not result["events"]:
            return None
        return any(e["message"].startswith("START RequestId:") for e in result["events"])
    except ClientError:
        return None


def diagnose(host, ssm):
    import hmac
    param = ssm.get_parameter(Name=NAME, WithDecryption=True)["Parameter"]
    test = json.loads(param["Value"]).get("whatsappTest", {})
    if param["Type"] != "SecureString" or test.get("WA_TEST_MODE") != "yes":
        sys.exit("RESULT: TEST_DISABLED. Review the private WhatsApp configuration.")
    check_meta(test)
    cf = boto3.client("cloudformation", region_name=REGION)

    def physical(name):
        info = cf.describe_stack_resource(StackName=STACK, LogicalResourceId=name)
        return info["StackResourceDetail"]["PhysicalResourceId"]

    group = "/aws/lambda/" + physical("GuideFunction")
    table = physical("Data")
    db = boto3.client("dynamodb", region_name=REGION)
    logs = boto3.client("logs", region_name=REGION)
    contact = hmac.digest(test["WA_APP_SECRET"].encode(),
                          ("sender/" + test["WA_TEST_SENDER"]).encode(), "sha256").hex()

    def expiry():
        # Lambda advances this timestamp after Meta accepts a reply with a place.
        reply = db.get_item(TableName=table, ConsistentRead=True, ProjectionExpression="expiresAt",
                            Key={"pk": {"S": "conversation"}, "sk": {"S": contact}})
        return int(reply.get("Item", {}).get("expiresAt", {}).get("N", 0))

    previous = expiry()
    print("Keep the demo website closed. Do not use the Meta dashboard Test button now.")
    start = int(time.time() * 1000)
    input("Send 'Tell me about Sinhagad Fort' to the Meta test chat on your phone NOW. Then press Enter.")
    print("Waiting for delivery and checking AWS activity. Allow about 35 seconds.")
    time.sleep(18)
    if expiry() > previous:
        print("RESULT: REPLY_ACCEPTED. Meta accepted a guide reply. Handset delivery is unconfirmed.")
        return
    end = int(time.time() * 1000)
    time.sleep(2)
    control = int(time.time() * 1000)
    if not probe(host, test["WA_VERIFY_TOKEN"]):
        sys.exit("RESULT: CALLBACK_FAILED. Recheck the AWS callback before testing the phone.")
    time.sleep(15)
    if expiry() > previous:
        print("RESULT: REPLY_ACCEPTED. Meta accepted a guide reply. Handset delivery is unconfirmed.")
        return
    seen = recent_runs(logs, group, start, end)
    if seen:
        print("RESULT: AWS_ACTIVITY. Shared Lambda ran. Source and reply acceptance unconfirmed.")
    elif seen is False and recent_runs(logs, group, control, int(time.time() * 1000)):
        print("RESULT: NO_RUN_SEEN. Only the later control was observed. Check Meta delivery restrictions.")
    else:
        print("RESULT: INCONCLUSIVE. Callback passed but logs were unavailable or delayed.")


def main():
    if not all(stream.isatty() for stream in (sys.stdin, sys.stdout, sys.stderr)):
        sys.exit("Open an interactive AWS CloudShell terminal without redirection.")
    warnings.simplefilter("error", GetPassWarning)
    check_plan()
    host = callback_host()
    if sys.argv[1:] == ["--check"]:
        return diagnose(host, boto3.client("ssm", region_name=REGION))
    if len(sys.argv) != 1:
        sys.exit("Use --check for diagnostics or no arguments for setup.")
    print("Pune Trails in Mumbai. Checking", NAME)
    token = configure(boto3.client("ssm", region_name=REGION))
    if not probe(host, token):
        print("Waiting 65 seconds for Lambda to refresh its settings...")
        time.sleep(65)
        if not probe(host, token):
            sys.exit("Callback check failed. Check Lambda settings and rerun to retry.")
    print("AWS callback check passed. Keep the next screen private.")
    input("Open Meta > Configure Webhooks, then press Enter to show the fields here.")
    # Use the terminal's alternate screen to keep the token out of ordinary scrollback.
    try:
        print("\033[?1049h\033[2J\033[HCopy these fields into Meta. Do not share this screen.")
        print(f"Callback URL: https://{host}/whatsapp")
        print("Verify token:", token)
        input("Choose Verify and save in Meta. Press Enter here to hide the fields.")
    finally:
        print("\033[2J\033[H\033[?1049l", end="", flush=True)
    print("After Meta verifies the URL, subscribe to messages and use the dashboard test.")
    print("A callback check alone does not confirm live WhatsApp replies.")


if __name__ == "__main__":
    try:
        main()
    except (KeyboardInterrupt, EOFError):
        sys.exit("Stopped.")
    except ClientError as exc:
        sys.exit("AWS error: " + exc.response["Error"]["Code"] + ". Check the stack and permissions.")
    except Exception as exc:
        sys.exit("Setup stopped (" + type(exc).__name__ + "). Check CloudShell and the saved settings.")
